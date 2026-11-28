/** S3 Concept pool (spec §7, §8): seeded slots force spread across formats and styles; a 3-persona panel scores. */
import { z } from "zod";
import type { FormatCard, StyleCard } from "../cards/load";
import type { Config } from "../config";
import { type Rng, sample, shuffle } from "../core/rng";
import { type Angle, type Brief, Concept, ConceptTags, type Dossier, type FormatId, type ScoredConcept, type StyleId } from "../core/types";
import type { HistoryRun } from "../history/history";
import { meanScore, rubricText } from "../judges/rubrics";
import { judgmentFor } from "../judges/schemas";
import { dossierBlock } from "../prompts/angles";
import { CONCEPTS_SYSTEM, conceptsUser, PERSONAS, panelUser } from "../prompts/concepts";
import type { Providers, StepCtx } from "../providers/types";

export type Cards = { formats: Record<FormatId, FormatCard>; styles: Record<StyleId, StyleCard> };
export type Slot = { format: FormatId; style: StyleId };

const hasAsset = (d: Dossier, kind: "product" | "ui") => d.assets.some((a) => a.kind === kind && a.usableAsReference);

/** Styles whose needs the dossier can meet and that at least one format suits (or the locked format). */
export function eligibleStyles(cards: Cards, d: Dossier, lockedFormat?: FormatId): StyleId[] {
  const suited = new Set(lockedFormat ? cards.formats[lockedFormat].suitedStyles : Object.values(cards.formats).flatMap((f) => f.suitedStyles));
  return (Object.keys(cards.styles) as StyleId[]).filter((s) => {
    if (!suited.has(s)) return false;
    const needs = cards.styles[s].needs;
    if (needs.includes("product_photo") && !hasAsset(d, "product")) return false;
    if (needs.includes("ui_screenshot") && !hasAsset(d, "ui")) return false;
    return true;
  });
}

/**
 * Style first (least-used across recent history and global counts first, seeded tie-break), then the
 * least-used format that suits it. No style repeats until every eligible style has had a slot.
 */
export function planSlots(
  n: number,
  brief: Brief,
  cards: Cards,
  history: HistoryRun[],
  styleCounts: Partial<Record<StyleId, number>>,
  d: Dossier,
  rng: Rng,
  poolMin = 6,
): Slot[] {
  const count = Math.max(poolMin, 2 * n + 2);
  const locked = brief.constraints.format;
  const recent = history.slice(-2).flatMap((r) => r.concepts.map((c) => c.tags.style));
  const usage = (s: StyleId) => recent.filter((x) => x === s).length + 0.5 * (styleCounts[s] ?? 0);
  const styles = shuffle(eligibleStyles(cards, d, locked), rng).sort((a, b) => usage(a) - usage(b));
  if (styles.length === 0) throw new Error("no eligible styles for this brief");
  const formats = shuffle(locked ? [locked] : (Object.keys(cards.formats) as FormatId[]), rng);
  const formatUse = new Map<FormatId, number>(formats.map((f) => [f, 0]));
  const slots: Slot[] = [];
  for (let i = 0; i < count; i++) {
    const style = styles[i % styles.length];
    const options = formats.filter((f) => cards.formats[f].suitedStyles.includes(style));
    const format = options.sort((a, b) => (formatUse.get(a) ?? 0) - (formatUse.get(b) ?? 0))[0] ?? formats[0];
    formatUse.set(format, (formatUse.get(format) ?? 0) + 1);
    slots.push({ format, style });
  }
  return slots;
}

const Draft = Concept.omit({ id: true, provocations: true }).extend({ tags: ConceptTags.partial().extend({ angle: z.string() }) });
const Drafts = z.object({ concepts: z.array(Draft) });
const Panel = z.object({ judgments: z.array(judgmentFor("concept").extend({ conceptId: z.string() })) });
const CombinedPanel = z.object({ panels: z.array(Panel.extend({ persona: z.enum(["strategist", "editor", "art_director"]) })) });

/** Used when concept generation fails twice for a group: a plain concept built from the slot and an angle. */
function fallbackConcept(slot: Slot, angle: Angle | undefined, d: Dossier): z.infer<typeof Draft> {
  const truth = angle?.truth ?? d.product.what;
  return {
    idea: truth,
    hook: d.product.distinctive[0] ?? truth,
    structure: ["hook: the distinctive detail", "show it in use", "brand line"],
    whyThisBrand: angle?.evidence ?? d.product.what,
    needs: [],
    risks: ["fallback concept (generation failed)"],
    tags: { angle: angle?.id ?? "a1", structure: "montage", tone: "earnest", audio: "music_only", modality: slot.style === "kinetic_type" || slot.style === "ui_led" ? "code" : "hybrid" },
  };
}

type PoolOpts = { cards: Cards; provocations: string[]; history: HistoryRun[]; rng: Rng; config: Config; idOffset?: number };

export async function conceptPool(slots: Slot[], angles: Angle[], d: Dossier, b: Brief, p: Providers, ctx: StepCtx, o: PoolOpts): Promise<ScoredConcept[]> {
  const dossierText = dossierBlock(d, b);
  const alreadyMade = o.history.slice(-2).flatMap((r) => r.concepts.map((c) => `${c.idea} [${c.tags.style}/${c.tags.format}]`));
  const per = o.config.loops.conceptsPerCall;
  const groups: { slots: Slot[]; provocations: (string | undefined)[] }[] = [];
  for (let i = 0; i < slots.length; i += per) {
    const group = slots.slice(i, i + per);
    const draws = sample(o.provocations, o.config.loops.provocationsPerCall, o.rng);
    groups.push({ slots: group, provocations: group.map((_, j) => ((i + j) % 2 === 0 ? draws[j % Math.max(1, draws.length)] : undefined)) });
  }

  const drafted = await Promise.all(
    groups.map(async (g) => {
      const call = () => p.llm.json(
        {
          system: CONCEPTS_SYSTEM,
          user: conceptsUser(
            dossierText,
            angles,
            g.slots.map((s, j) => ({ format: o.cards.formats[s.format], style: o.cards.styles[s.style], provocation: g.provocations[j] })),
            alreadyMade,
          ),
          schema: Drafts,
          schemaName: "concepts_draft",
        },
        ctx,
      );
      const res = await call().catch(() => call()).catch(() => null);
      return g.slots.map((slot, j) => ({ c: res?.concepts[j] ?? fallbackConcept(slot, angles[j % Math.max(1, angles.length)], d), slot, provocation: g.provocations[j] }));
    }),
  );

  const angleIds = new Set(angles.map((a) => a.id));
  const concepts: Concept[] = drafted.flat().map(({ c, slot, provocation }, i) =>
    Concept.parse({
      ...c,
      id: `c${(o.idOffset ?? 0) + i + 1}`,
      provocations: provocation ? [provocation] : [],
      tags: {
        angle: angleIds.has(c.tags.angle) ? c.tags.angle : angles[0]?.id ?? "a1",
        format: slot.format,
        style: slot.style,
        structure: c.tags.structure ?? "narrative",
        tone: c.tags.tone ?? "earnest",
        audio: c.tags.audio ?? "music_only",
        modality: c.tags.modality ?? "hybrid",
      },
    }),
  );

  const rubric = rubricText("concept");
  const panels =
    o.config.loops.panelMode === "combined"
      ? await p.llm
          .json(
            {
              system: `You are a panel of three judges, each scoring independently from their own point of view:\n${PERSONAS.map((x) => `- ${x.id}: ${x.system}`).join("\n")}`,
              user: `${panelUser(concepts, rubric, dossierText)}\n\nReturn one panel per judge (strategist, editor, art_director), each with one judgment per concept id. Judges may disagree.`,
              schema: CombinedPanel,
              schemaName: "concepts_panel_combined",
              role: "judge",
            },
            ctx,
          )
          .then((r) => r.panels.map((panel) => ({ persona: panel.persona, byId: new Map(panel.judgments.map((j) => [j.conceptId, j])) })))
          .catch(() => [] as { persona: string; byId: Map<string, z.infer<typeof Panel>["judgments"][number]> }[])
      : await Promise.all(
          PERSONAS.map((persona) =>
            p.llm
              .json({ system: persona.system, user: panelUser(concepts, rubric, dossierText), schema: Panel, schemaName: "concepts_panel", role: "judge" }, ctx)
              .then((r) => ({ persona: persona.id, byId: new Map(r.judgments.map((j) => [j.conceptId, j])) }))
              .catch(() => null),
          ),
        );
  const valid = panels.filter((x): x is NonNullable<typeof x> => !!x);

  const scored = concepts.map((c) => {
    const js = valid.flatMap((v) => {
      const j = v.byId.get(c.id);
      return j ? [j] : [];
    });
    const criteria = [...new Set(js.flatMap((j) => Object.keys(j.scores)))];
    const scores = Object.fromEntries(criteria.map((k) => [k, avg(js.map((j) => j.scores[k]?.score).filter((x): x is number => x !== undefined))]));
    return {
      ...c,
      // If no persona answered at all, stay neutral so selection still works on difference.
      quality: js.length ? avg(js.map(meanScore)) : valid.length ? 0 : 3,
      scores,
      // A hard fail counts only when a majority of the personas that answered flag it (one strict judge shouldn't veto).
      hardFails: [...new Set(js.flatMap((j) => j.hardFails))].filter((f) => js.filter((j) => j.hardFails.includes(f)).length >= Math.floor(js.length / 2) + 1),
      fixes: js.flatMap((j) => j.fixes),
    } satisfies ScoredConcept;
  });
  ctx.step.set({
    outputs: scored.map((c) => ({ id: c.id, idea: c.idea, tags: c.tags, quality: c.quality, hardFails: c.hardFails })),
    decision: `${scored.length} concepts, ${valid.length}/3 personas`,
  });
  return scored;
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
