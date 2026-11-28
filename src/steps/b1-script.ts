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
import { checkScript, repairScript, scriptTotalSec, targetFor } from "../script/checks";
import { wrapLines } from "../timeline/build";
import type { Cards } from "./s3-concepts";
import type { Persona } from "../cards/personas";
import { personaText } from "../cards/personas";
import type { Treatment } from "./b1a-treatment";
import { treatmentText } from "../prompts/script";

/** LLM-facing code scene: explicit fields (a free-form props record comes back empty). */
const CodeSceneDraft = z.object({
  component: z.enum(CODE_COMPONENTS),
  lines: z.array(z.string()),
  title: z.string().optional(),
  highlight: z.number().int().optional(),
  align: z.enum(["left", "center"]).optional(),
});
/** Every shot row field is required from the model (empty strings are caught by the mechanical check). */
const ShotDraft = Shot.omit({ codeScene: true }).extend({
  codeScene: CodeSceneDraft.optional(),
  framing: z.string(),
  blocking: z.string(),
  acting: z.string(),
  background: z.string(),
  focus: z.string(),
  light: z.string(),
  worldMovement: z.string(),
  sfx: z.string(),
  locationId: z.string(),
});
const Draft = Script.omit({ conceptId: true, format: true, aspect: true, durationSec: true, shots: true, cameraRule: true, fixedPositions: true }).extend({
  fontFamily: z.enum(FONT_FAMILIES),
  shots: z.array(ShotDraft),
  cameraRule: z.string(),
  fixedPositions: z.string(),
});
type Draft = z.infer<typeof Draft>;

/** Last-resort script: the concept's beats as kinetic type in the brand palette (code-rendered, always makeable). */
export function typeOnlyScript(c: Concept, d: Dossier, b: Brief, format: Cards["formats"][keyof Cards["formats"]], endCardSec: number, targetSec: number): Script {
  // On-screen lines come from the brand's own copy and facts, never from the concept's production notes.
  const copy = [d.brand.tagline, ...d.brand.copySamples, ...d.product.distinctive, b.name].filter((x): x is string => !!x && x.length <= 60);
  const beats = copy.length ? copy : [b.name];
  const shotsSec = targetSec - endCardSec;
  const n = Math.max(beats.length, Math.ceil(shotsSec / format.maxShotSec));
  const pal = d.brand.palette;
  const shots = Array.from({ length: n }, (_, i) => ({
    id: `s${i + 1}`,
    durationSec: shotsSec / n,
    see: beats[i % beats.length],
    camera: "static",
    method: "code_scene" as const,
    showsProduct: false,
    transition: "cut",
    codeScene: { component: "kinetic_type" as const, props: { lines: wrapLines([beats[i % beats.length]]).slice(0, 4) } },
  }));
  return {
    conceptId: c.id,
    format: format.id,
    aspect: format.aspect,
    durationSec: targetSec,
    beats: beats.map((t, i) => ({ label: `beat ${i + 1}`, text: t })),
    // (type-only fallback: built from brand copy)
    music: { mood: "minimal, confident, modern", bpm: 100, lengthSec: targetSec + 1 },
    styleRules: { palette: { bg: pal[1] ?? "#111111", fg: pal[2] ?? "#f5f0e6", accent: pal[0] ?? "#ff5a1f" }, lighting: "n/a", lens: "n/a", texture: "flat", typeTreatment: "kinetic" },
    fontFamily: "Inter",
    shots,
    altHookShotId: shots[1]?.id ?? shots[0].id,
    endCard: { line: b.name, ...(b.constraints.cta ? { cta: b.constraints.cta } : {}) },
  };
}

export async function writeScript(
  concept: Concept,
  d: Dossier,
  b: Brief,
  p: Providers,
  ctx: StepCtx,
  deps: { config: Config; cards: Cards; persona?: Persona; treatment?: Treatment },
): Promise<{ script: Script; result: JudgeResult; exit: string }> {
  const format = deps.cards.formats[concept.tags.format];
  const style = deps.cards.styles[concept.tags.style];
  const endCardSec = deps.config.render.endCardSec;
  const range = deps.config.run.lengthSec;
  const targetSec = targetFor(format, b.constraints.lengthSec, range);
  const dossierText = dossierBlock(d, b);
  const brief = scriptUser(concept, d, dossierText, format, style, targetSec, endCardSec, { persona: deps.persona, treatment: deps.treatment });
  const direction = [deps.persona ? personaText(deps.persona) : "", deps.treatment ? treatmentText(deps.treatment) : ""].filter(Boolean).join("\n");

  const toScript = (x: Draft): Script => {
    const shots = x.shots.map(({ codeScene, ...shot }) => {
      if (!codeScene) return shot;
      const { component, ...fields } = codeScene;
      const props = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined));
      return { ...shot, codeScene: { component, props } };
    });
    const endCard = b.constraints.cta ? { ...x.endCard, cta: b.constraints.cta } : x.endCard;
    const s = Script.parse({
      ...x,
      endCard,
      shots,
      conceptId: concept.id,
      format: format.id,
      aspect: format.aspect,
      durationSec: 0,
      ...(deps.treatment ? { neverShow: deps.treatment.never_show } : {}),
      ...(deps.persona ? { persona: deps.persona.id } : {}),
    });
    return { ...s, durationSec: scriptTotalSec(s, endCardSec) };
  };

  const judge = async (s: Script): Promise<JudgeResult> => {
    const problems = checkScript(s, format, d, b.name, { endCardSec, targetSec, lengthRange: range });
    const j = await p.llm.json(
      {
        system: "You are a demanding creative director reviewing a shot list before production.",
        user: `${dossierText}\n\nCONCEPT: ${concept.idea}\nHOOK: ${concept.hook}\n${direction}\n\n${scriptText(s)}\n\n${rubricText("script")}`,
        schema: judgmentFor("script"),
        schemaName: "script_judge",
        role: "judge",
      },
      ctx,
    );
    return problems.length ? { ...j, hardFails: [...j.hardFails, "mechanical_checks"], fixes: [...problems, ...j.fixes] } : j;
  };

  let typeOnly = false;
  const draft = () => p.llm.json({ system: SCRIPT_SYSTEM, user: brief, schema: Draft, schemaName: "script_draft" }, ctx).then(toScript);
  const out = await critiqueRevise<Script>({
    // Retry a failed draft once, then fall back to a type-only script built from the concept's beats.
    initial: () =>
      draft()
        .catch(() => draft())
        .catch(() => {
          typeOnly = true;
          return { ...typeOnlyScript(concept, d, b, format, endCardSec, targetSec), ...(deps.treatment ? { neverShow: deps.treatment.never_show } : {}), ...(deps.persona ? { persona: deps.persona.id } : {}) };
        }),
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
  // The loop may end (rounds or clock) with mechanical problems left: repair them deterministically.
  const problems = checkScript(out.best, format, d, b.name, { endCardSec, targetSec, lengthRange: range });
  const script = problems.length ? repairScript(out.best, format, d, b.name, { endCardSec, targetSec }) : out.best;
  const decision = [typeOnly ? "type-only script (draft failed)" : "", `${out.exit} after ${out.attempts}`, problems.length ? `repaired: ${problems.length} problems` : ""].filter(Boolean).join("; ");
  ctx.step.set({ outputs: { shots: script.shots.length, durationSec: script.durationSec }, scores: out.bestResult.scores, decision });
  return { script, result: out.bestResult, exit: out.exit };
}
