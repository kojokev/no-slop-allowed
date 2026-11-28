import type { Concept } from "../core/types";
import { antiSlopBlock, HOUSE_RULES } from "./common";

export const SAME_IDEA_SYSTEM = "You are a creative director reviewing a set of video concepts that must be clearly different from each other.";

export function sameIdeaUser(concepts: Concept[]): string {
  return `Would a viewer who saw these videos back to back say any two are "the same idea" (same core premise or same scene, even if styled differently)? Only flag real overlaps.

${concepts.map((c) => `${c.id} [${c.tags.format}/${c.tags.style}]: ${c.idea} — hook: ${c.hook}`).join("\n")}

Return the overlapping pairs (by id) with a short reason; return an empty list if none.`;
}

export const SHARPEN_SYSTEM = `You are an award-winning creative director sharpening one video concept before production. Keep its format, style and core premise; make it more specific, more surprising and more makeable. Apply the panel's notes where they help.
${antiSlopBlock()}
${HOUSE_RULES}`;

export function sharpenUser(c: Concept, fixes: string[], dossierText: string): string {
  return `${dossierText}

CONCEPT ${c.id} [${c.tags.format} / ${c.tags.style} / ${c.tags.structure} / ${c.tags.tone}]
IDEA: ${c.idea}
HOOK: ${c.hook}
BEATS: ${c.structure.join(" → ")}
WHY THIS BRAND: ${c.whyThisBrand}

PANEL NOTES:
${fixes.length ? fixes.map((f) => `- ${f}`).join("\n") : "- (none)"}

Return the sharpened idea, hook, beats, whyThisBrand, needs and risks.`;
}
