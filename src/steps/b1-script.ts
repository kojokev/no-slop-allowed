/** B1 Script + shot list (spec §7): draft → mechanical checks + judge → revise (≤ config.loops.scriptRevisions). */
import { z } from "zod";
import type { Config } from "../config";
import { FONT_FAMILIES } from "../core/fonts";
import { critiqueRevise } from "../core/loop";
import { type Brief, CODE_COMPONENTS, type Concept, type Dossier, type JudgeResult, Script, Shot } from "../core/types";
import { rubricText } from "../judges/rubrics";
import { judgmentFor } from "../judges/schemas";
import { dossierBlock } from "../prompts/angles";
import { SCRIPT_SYSTEM, scriptText, scriptUser } from "../prompts/script";
import type { Providers, StepCtx } from "../providers/types";
import { checkScript, scriptTotalSec } from "../script/checks";
import type { Cards } from "./s3-concepts";

/** LLM-facing code scene: explicit fields (a free-form props record comes back empty). */
const CodeSceneDraft = z.object({
  component: z.enum(CODE_COMPONENTS),
  lines: z.array(z.string()),
  title: z.string().optional(),
  highlight: z.number().int().optional(),
  align: z.enum(["left", "center"]).optional(),
});
const ShotDraft = Shot.omit({ codeScene: true }).extend({ codeScene: CodeSceneDraft.optional() });
const Draft = Script.omit({ conceptId: true, format: true, aspect: true, durationSec: true, shots: true }).extend({
  fontFamily: z.enum(FONT_FAMILIES),
  shots: z.array(ShotDraft),
});
type Draft = z.infer<typeof Draft>;

export async function writeScript(
  concept: Concept,
  d: Dossier,
  b: Brief,
  p: Providers,
  ctx: StepCtx,
  deps: { config: Config; cards: Cards },
): Promise<{ script: Script; result: JudgeResult; exit: string }> {
  const format = deps.cards.formats[concept.tags.format];
  const style = deps.cards.styles[concept.tags.style];
  const endCardSec = deps.config.render.endCardSec;
  const targetSec = b.constraints.lengthSec ?? format.lengthSec[0];
  const dossierText = dossierBlock(d, b);
  const brief = scriptUser(concept, d, dossierText, format, style, targetSec, endCardSec);

  const toScript = (x: Draft): Script => {
    const shots = x.shots.map(({ codeScene, ...shot }) => {
      if (!codeScene) return shot;
      const { component, ...fields } = codeScene;
      const props = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined));
      return { ...shot, codeScene: { component, props } };
    });
    const s = Script.parse({ ...x, shots, conceptId: concept.id, format: format.id, aspect: format.aspect, durationSec: 0 });
    return { ...s, durationSec: scriptTotalSec(s, endCardSec) };
  };

  const judge = async (s: Script): Promise<JudgeResult> => {
    const problems = checkScript(s, format, d, b.name, { endCardSec, targetSec });
    const j = await p.llm.json(
      {
        system: "You are a demanding creative director reviewing a shot list before production.",
        user: `${dossierText}\n\nCONCEPT: ${concept.idea}\nHOOK: ${concept.hook}\n\n${scriptText(s)}\n\n${rubricText("script")}`,
        schema: judgmentFor("script"),
        schemaName: "script_judge",
        role: "judge",
      },
      ctx,
    );
    return problems.length ? { ...j, hardFails: [...j.hardFails, "mechanical_checks"], fixes: [...problems, ...j.fixes] } : j;
  };

  const out = await critiqueRevise<Script>({
    initial: async () => toScript(await p.llm.json({ system: SCRIPT_SYSTEM, user: brief, schema: Draft, schemaName: "script_draft" }, ctx)),
    judge,
    revise: async (s, r) =>
      toScript(
        await p.llm.json(
          {
            system: SCRIPT_SYSTEM,
            user: `${brief}\n\nPREVIOUS SCRIPT:\n${scriptText(s)}\n\nFIX THESE (keep what works):\n${r.fixes.map((f) => `- ${f}`).join("\n")}`,
            schema: Draft,
            schemaName: "script_revise",
          },
          ctx,
        ),
      ),
    maxRevisions: deps.config.loops.scriptRevisions,
    clock: ctx.clock,
    budgetKey: "script",
    threshold: deps.config.thresholds.pass,
  });
  ctx.step.set({ outputs: { shots: out.best.shots.length, durationSec: out.best.durationSec }, scores: out.bestResult.scores, decision: `${out.exit} after ${out.attempts}` });
  return { script: out.best, result: out.bestResult, exit: out.exit };
}
