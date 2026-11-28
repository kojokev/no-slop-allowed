/** S2 Angles (spec §7): write several candidate truths, judge them, keep the best 3–5. */
import { z } from "zod";
import type { Config } from "../config";
import { Angle, type Brief, type Dossier } from "../core/types";
import { judgePass, meanScore, rubricText } from "../judges/rubrics";
import { Judgment } from "../judges/schemas";
import { ANGLES_SYSTEM, anglesUser, dossierBlock } from "../prompts/angles";
import type { Providers, StepCtx } from "../providers/types";

const Drafts = z.object({ angles: z.array(Angle) });
const Judged = z.object({ judgments: z.array(Judgment.extend({ angleId: z.string() })) });

export async function angles(d: Dossier, b: Brief, p: Providers, ctx: StepCtx, config: Config): Promise<Angle[]> {
  const n = config.loops.anglesGenerated;
  const drafts = await p.llm.json({ system: ANGLES_SYSTEM, user: anglesUser(d, b, n), schema: Drafts, schemaName: "angles_draft" }, ctx);
  const judged = await p.llm.json(
    {
      system: "You are a demanding creative strategist judging candidate angles for a video.",
      user: `${dossierBlock(d, b)}\n\n${rubricText("angle")}\n\nAngles:\n${drafts.angles.map((a) => `${a.id}: ${a.truth} (evidence: ${a.evidence})`).join("\n")}\n\nReturn one judgment per angleId.`,
      schema: Judged,
      schemaName: "angles_judge",
    },
    ctx,
  );
  const byId = new Map(judged.judgments.map((j) => [j.angleId, j]));
  const scored = drafts.angles
    .map((a) => ({ a, j: byId.get(a.id) }))
    .filter((x): x is { a: Angle; j: z.infer<typeof Judgment> } => !!x.j)
    .map(({ a, j }) => ({ a, mean: meanScore(j), pass: judgePass(j, config.thresholds.pass), hard: j.hardFails.length > 0 }))
    .sort((x, y) => y.mean - x.mean);
  const passing = scored.filter((s) => s.pass);
  const keep = passing.length >= config.loops.anglesKeptMin ? passing : scored.filter((s) => !s.hard).slice(0, config.loops.anglesKeptMin);
  const out = (keep.length ? keep : scored.slice(0, config.loops.anglesKeptMin)).map((s) => s.a);
  ctx.step.set({ outputs: out, scores: scored.map((s) => ({ id: s.a.id, mean: s.mean, pass: s.pass })), decision: `kept ${out.length}/${drafts.angles.length}` });
  return out;
}
