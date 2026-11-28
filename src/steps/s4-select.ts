/** S4 (spec §7, §8): pick N for difference; second targeted pool if short; same-idea swap; sharpen each pick. */
import { z } from "zod";
import type { Config } from "../config";
import type { Rng } from "../core/rng";
import { type Angle, type Brief, Concept, type Dossier, type ScoredConcept } from "../core/types";
import type { HistoryRun } from "../history/history";
import { dossierBlock } from "../prompts/angles";
import { SAME_IDEA_SYSTEM, SHARPEN_SYSTEM, sameIdeaUser, sharpenUser } from "../prompts/select";
import type { Providers, StepCtx } from "../providers/types";
import { selectConcepts, type SelectOpts } from "../select/diversity";
import { type Cards, conceptPool, eligibleStyles, type Slot } from "./s3-concepts";

export type SelectDeps = {
  p: Providers;
  brief: Brief;
  dossier: Dossier;
  angles: Angle[];
  history: HistoryRun[];
  cards: Cards;
  provocations: string[];
  rng: Rng;
  config: Config;
};

const SameIdea = z.object({ pairs: z.array(z.object({ a: z.string(), b: z.string(), reason: z.string() })) });
const Sharpened = Concept.pick({ idea: true, hook: true, structure: true, whyThisBrand: true, needs: true, risks: true });

/** Slots aimed at eligible styles the good part of the pool doesn't cover yet. */
function missingSlots(pool: ScoredConcept[], d: SelectDeps, n: number): Slot[] {
  const t = d.config.thresholds;
  const locked = d.brief.constraints.format;
  const covered = new Set(pool.filter((c) => c.hardFails.length === 0 && c.quality >= t.floor).map((c) => c.tags.style));
  const missing = eligibleStyles(d.cards, d.dossier, locked).filter((s) => !covered.has(s));
  const styles = missing.length ? missing : eligibleStyles(d.cards, d.dossier, locked);
  const formats = locked ? [locked] : (Object.keys(d.cards.formats) as Slot["format"][]);
  return styles.slice(0, Math.max(n + 1, 3)).map((style, i) => {
    const suits = formats.filter((f) => d.cards.formats[f].suitedStyles.includes(style));
    return { style, format: suits[i % Math.max(1, suits.length)] ?? formats[0] };
  });
}

export async function selectStep(
  initialPool: ScoredConcept[],
  n: number,
  ctx: StepCtx,
  d: SelectDeps,
): Promise<{ selected: Concept[]; pool: ScoredConcept[]; relaxations: string[] }> {
  const t = d.config.thresholds;
  const opts: SelectOpts = {
    history: d.history.slice(-2).flatMap((r) => r.concepts.map((c) => c.tags)),
    lockedFormat: d.brief.constraints.format,
    floor: t.floor,
    floorRelaxed: t.floorRelaxed,
    wQuality: t.wQuality,
    wDifference: t.wDifference,
  };
  let pool = initialPool;
  let pools = 1;
  let first = selectConcepts(pool, n, { ...opts, relax: false });
  while ((first.short > 0 || first.unmet.length > 0) && pools < d.config.loops.maxPools && !ctx.clock.shouldFallback("concepts")) {
    const more = await conceptPool(missingSlots(pool, d, n), d.angles, d.dossier, d.brief, d.p, ctx, {
      cards: d.cards,
      provocations: d.provocations,
      history: d.history,
      rng: d.rng,
      config: d.config,
      idOffset: pool.length,
    });
    pool = [...pool, ...more];
    pools++;
    first = selectConcepts(pool, n, { ...opts, relax: false });
  }
  let res = selectConcepts(pool, n, opts);

  if (res.selected.length > 1) {
    const overlap = await d.p.llm
      .json({ system: SAME_IDEA_SYSTEM, user: sameIdeaUser(res.selected), schema: SameIdea, schemaName: "same_idea", role: "judge" }, ctx)
      .catch(() => ({ pairs: [] }));
    const byId = new Map(pool.map((c) => [c.id, c]));
    const drop = new Set(
      overlap.pairs.flatMap(({ a, b }) => {
        const ca = byId.get(a);
        const cb = byId.get(b);
        if (!ca || !cb) return [];
        return [ca.quality < cb.quality ? a : b];
      }),
    );
    if (drop.size) {
      const without = selectConcepts(pool.filter((c) => !drop.has(c.id)), n, opts);
      // A near-duplicate beats a missing video.
      if (without.selected.length >= res.selected.length) res = without;
    }
  }

  // Last resort: top up with kinetic-type versions of the best picks (code-rendered, so always makeable).
  const picked = [...res.selected];
  for (let i = 0; picked.length < n && res.selected.length > 0; i++) {
    const src = res.selected[i % res.selected.length];
    const locked = d.brief.constraints.format;
    const format = locked ?? (d.cards.formats[src.tags.format].suitedStyles.includes("kinetic_type") ? src.tags.format : "linkedin");
    picked.push({ ...src, id: `${src.id}-k${i + 1}`, tags: { ...src.tags, style: "kinetic_type", format, modality: "code" } });
  }
  if (picked.length > res.selected.length) res = { ...res, selected: picked, relaxations: [...res.relaxations, "fill:hard_fail"] };

  const dossierText = dossierBlock(d.dossier, d.brief);
  const selected = await Promise.all(
    res.selected.map(async (c) => {
      const s = await d.p.llm
        .json({ system: SHARPEN_SYSTEM, user: sharpenUser(c, c.fixes.slice(0, 8), dossierText), schema: Sharpened, schemaName: "sharpen" }, ctx)
        .catch(() => null);
      const { quality: _q, scores: _s, hardFails: _h, fixes: _f, ...base } = c;
      return Concept.parse(s ? { ...base, ...s } : base);
    }),
  );
  ctx.step.set({
    outputs: selected.map((c) => ({ id: c.id, idea: c.idea, tags: c.tags })),
    decision: `${selected.length}/${n} selected from ${pool.length} (${pools} pool${pools > 1 ? "s" : ""})${res.relaxations.length ? `; relaxed: ${res.relaxations.join(",")}` : ""}`,
  });
  return { selected, pool, relaxations: res.relaxations };
}
