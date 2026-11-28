/** S2 Angles (spec §7): write several candidate truths, judge them, keep the best 3–5. */
import { z } from "zod";
import type { Config } from "../config";
import { Angle, type Brief, type Dossier } from "../core/types";
import { judgePass, meanScore, rubricText } from "../judges/rubrics";
import { judgmentFor } from "../judges/schemas";
import { ANGLES_SYSTEM, anglesUser, dossierBlock } from "../prompts/angles";
import type { Providers, StepCtx } from "../providers/types";

const Drafts = z.object({ angles: z.array(Angle) });
const Judged = z.object({ judgments: z.array(judgmentFor("angle").extend({ angleId: z.string() })) });

/** Fallback when the draft call fails: angles straight from the dossier's distinctive facts. */
export function dossierAngles(d: Dossier, b: Brief, k: number): Angle[] {
  const facts = [...d.product.distinctive, ...d.product.features, ...d.voices.map((v) => v.quote), b.description].filter(Boolean);
  return facts.slice(0, Math.max(1, k)).map((f, i) => ({
    id: `a${i + 1}`,
    truth: f,
    audience: d.audience.who || b.constraints.audience || "people who would use it",
    emotion: "recognition",
    evidence: f,
  }));
}

export async function angles(d: Dossier, b: Brief, p: Providers, ctx: StepCtx, config: Config): Promise<Angle[]> {
  const n = config.loops.anglesGenerated;
  const k = config.loops.anglesKeptMin;
  const drafts = await p.llm.json({ system: ANGLES_SYSTEM, user: anglesUser(d, b, n), schema: Drafts, schemaName: "angles_draft" }, ctx).catch(() => null);
  if (!drafts?.angles.length) {
    const out = dossierAngles(d, b, k);
    ctx.step.set({ outputs: out, decision: "fallback: angles from dossier facts" });
    return out;
  }
  const judged = await p.llm.json(
    {
      system: "You are a demanding creative strategist judging candidate angles for a video.",
      user: `${dossierBlock(d, b)}\n\n${rubricText("angle")}\n\nAngles:\n${drafts.angles.map((a) => `${a.id}: ${a.truth} (evidence: ${a.evidence})`).join("\n")}\n\nReturn one judgment per angleId.`,
      schema: Judged,
      schemaName: "angles_judge",
      role: "judge",
    },
    ctx,
  ).catch(() => null);
  if (!judged) {
    const out = drafts.angles.slice(0, k);
    ctx.step.set({ outputs: out, decision: "fallback: judge failed, kept first drafts" });
    return out;
  }
  const byId = new Map(judged.judgments.map((j) => [j.angleId, j]));
  const scored = drafts.angles
    .flatMap((a) => {
      const j = byId.get(a.id);
      return j ? [{ a, mean: meanScore(j), pass: judgePass(j, config.thresholds.pass), hard: j.hardFails.length > 0 }] : [];
    })
    .sort((x, y) => y.mean - x.mean);
  const passing = scored.filter((s) => s.pass);
  const keep = passing.length >= config.loops.anglesKeptMin ? passing : scored.filter((s) => !s.hard).slice(0, config.loops.anglesKeptMin);
  const out = (keep.length ? keep : scored.slice(0, config.loops.anglesKeptMin)).map((s) => s.a);
  ctx.step.set({ outputs: out, scores: scored.map((s) => ({ id: s.a.id, mean: s.mean, pass: s.pass })), decision: `kept ${out.length}/${drafts.angles.length}` });
  return out;
}
