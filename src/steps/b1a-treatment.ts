/** B1a Director's treatment (spec §2.1): one call per branch that sets the film's core image, motifs and rhythm. */
import { z } from "zod";
import { formatCardText, styleCardText } from "../cards/load";
import { type Persona, personaText } from "../cards/personas";
import type { Config } from "../config";
import type { Brief, Concept, Dossier } from "../core/types";
import { dossierBlock } from "../prompts/angles";
import { antiSlopBlock, HOUSE_RULES } from "../prompts/common";
import type { Providers, StepCtx } from "../providers/types";
import type { Cards } from "./s3-concepts";

export const Treatment = z.object({
  core_image: z.string(),
  motifs: z.array(z.string()),
  rhythm: z.string(),
  never_show: z.array(z.string()),
  opening_image: z.string(),
  ending_image: z.string(),
  light: z.string(),
  type_treatment: z.enum(["kinetic", "editorial", "label", "handwritten"]),
});
export type Treatment = z.infer<typeof Treatment>;

/** Used when the treatment call fails or is switched off: the concept itself, with the category clichés banned. */
export function plainTreatment(c: Concept, d: Dossier): Treatment {
  return {
    core_image: c.idea,
    motifs: c.structure.slice(0, 2),
    rhythm: "steady, cut on the beat",
    never_show: d.categoryCliches.slice(0, 3),
    opening_image: c.hook || c.idea,
    ending_image: "the product and the brand line",
    light: "consistent with the style",
    type_treatment: "kinetic",
  };
}

export async function writeTreatment(c: Concept, persona: Persona, d: Dossier, b: Brief, cards: Cards, p: Providers, ctx: StepCtx, config: Config): Promise<Treatment> {
  if (!config.loops.treatment) return plainTreatment(c, d);
  const t = await p.llm
    .json(
      {
        system: `You are the director of this one film. ${personaText(persona)}
${antiSlopBlock()}
${HOUSE_RULES}`,
        user: `${dossierBlock(d, b)}

CONCEPT: ${c.idea}
HOOK: ${c.hook}
BEATS: ${c.structure.join(" → ")}
WHY THIS BRAND: ${c.whyThisBrand}
PROVOCATION: ${c.provocations.join("; ") || "none"}

${formatCardText(cards.formats[c.tags.format])}

${styleCardText(cards.styles[c.tags.style])}

Write the director's treatment for this film as JSON:
- core_image: the single image this film is about
- motifs: 2–3 visual or sound motifs that repeat
- rhythm: one phrase for the pacing
- never_show: exactly 3 things this film will not show (include the category clichés from the dossier)
- opening_image and ending_image
- light: direction and quality, right for this style
- type_treatment: kinetic | editorial | label | handwritten
No slow motion. No real identifiable people.`,
        schema: Treatment,
        schemaName: "treatment",
      },
      ctx,
    )
    .catch(() => null);
  const out = t ?? plainTreatment(c, d);
  ctx.step.set({ outputs: out, decision: t ? `treatment by ${persona.name}` : "fallback: plain treatment" });
  return out;
}
