import type { FormatCard, StyleCard } from "../cards/load";
import { formatCardText, styleCardText } from "../cards/load";
import type { Angle, ScoredConcept } from "../core/types";
import { antiSlopBlock, HOUSE_RULES } from "./common";

export const CONCEPTS_SYSTEM = `You are an award-winning creative director. You write video concepts that stop people scrolling because they are specific, surprising and true to the product, never generic category ads.
Each concept must be makeable with: AI image-to-video shots (no lip-synced dialogue, no readable text inside footage), code-rendered type and UI scenes, and real product photos.
${antiSlopBlock()}
${HOUSE_RULES}`;

export type SlotPrompt = { format: FormatCard; style: StyleCard; provocation?: string };

export function conceptsUser(dossierText: string, angles: Angle[], slots: SlotPrompt[], alreadyMade: string[]): string {
  const slotText = slots
    .map(
      (s, i) => `SLOT ${i + 1}
${formatCardText(s.format)}
${styleCardText(s.style)}${s.provocation ? `\nPROVOCATION (take this constraint on): ${s.provocation}` : ""}`,
    )
    .join("\n\n");
  return `${dossierText}

ANGLES (pick the one that best fits each slot, by id):
${angles.map((a) => `${a.id}: ${a.truth} — for ${a.audience}; feeling: ${a.emotion}; evidence: ${a.evidence}`).join("\n")}

${alreadyMade.length ? `ALREADY MADE IN EARLIER RUNS (do something clearly different):\n${alreadyMade.map((x) => `- ${x}`).join("\n")}\n\n` : ""}Write exactly one concept per slot, in slot order, each built for its slot's format and style.
For each: idea (one vivid sentence), hook (exactly what happens in the first 2 seconds), structure (3–6 beats), whyThisBrand (why it only works for this product), needs (assets/model types), risks, and tags {angle (an angle id), format, style (as given by the slot), structure (${["narrative", "demo", "montage", "single_take", "list", "mock_genre", "before_after"].join("|")}), tone (${["playful", "earnest", "deadpan", "epic", "intimate", "rebellious"].join("|")}), audio (${["vo_led", "music_only", "sound_design", "text_led"].join("|")}), modality (${["ai_video", "code", "hybrid", "real_asset"].join("|")})}.

${slotText}`;
}

export const PERSONAS = [
  { id: "strategist", system: "You are a sharp brand strategist. You reward ideas built on a real, specific product truth and punish anything that could be any brand's ad." },
  { id: "editor", system: "You are a short-form video editor who has cut thousands of viral videos. You judge hooks, pacing and whether people will watch to the end, especially on mute." },
  { id: "art_director", system: "You are an art director. You judge visual originality, whether the style serves the idea, and whether AI video and code can actually make it look great." },
];

export function panelUser(concepts: ScoredConcept[] | { id: string; idea: string; hook: string; structure: string[]; whyThisBrand: string; tags: { format: string; style: string } }[], rubric: string, dossierText: string): string {
  return `${dossierText}

Judge every concept below independently. ${rubric}

${concepts.map((c) => `${c.id} [${c.tags.format} / ${c.tags.style}]: ${c.idea}\nHook: ${c.hook}\nBeats: ${c.structure.join(" → ")}\nWhy this brand: ${c.whyThisBrand}`).join("\n\n")}

Return one judgment per concept id.`;
}
