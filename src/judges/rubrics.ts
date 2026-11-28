/** Rubrics for every judged stage (spec §7, §9). Each criterion anchors what a 2 and a 5 look like. */
import type { JudgeResult } from "../core/types";

export type Criterion = { id: string; two: string; five: string };
export type Rubric = { criteria: Criterion[]; hardFails: string[] };
export type Stage = "angle" | "concept" | "script" | "frame" | "board" | "clip" | "final";

const SHARED_FAILS = ["logo_swap", "anti_slop", "real_person", "factual_error"];

export const RUBRICS: Record<Stage, Rubric> = {
  angle: {
    criteria: [
      { id: "specificity", two: "Could describe any product in the category.", five: "Only true of this product; names a concrete detail." },
      { id: "truth", two: "Not supported by the dossier, or stretched.", five: "Directly traceable to a dossier fact or real user voice." },
      { id: "resonance", two: "A feature, not a feeling; nobody would care.", five: "Names a moment or tension the audience instantly recognises." },
    ],
    hardFails: SHARED_FAILS,
  },
  concept: {
    criteria: [
      { id: "hook", two: "First 2 seconds are an establishing shot or a logo.", five: "First 2 seconds show something surprising and specific that demands the next second." },
      { id: "specificity", two: "Generic category ad; works for any brand.", five: "The idea only works for this product; built on a real detail." },
      { id: "surprise", two: "The first idea anyone would have.", five: "An unexpected angle or form that still feels inevitable once seen." },
      { id: "format_fit", two: "Ignores how the format is watched (pace, sound, aspect).", five: "Designed for the format: pacing, sound-off reading, hook rule all respected." },
      { id: "makeability", two: "Needs lip-sync, readable text in footage, or exact product detail without a reference.", five: "Every shot is achievable with image/video models, code scenes or real assets." },
    ],
    hardFails: [...SHARED_FAILS, "needs_lipsync", "needs_text_in_footage", "needs_missing_asset"],
  },
  script: {
    criteria: [
      { id: "hook", two: "Hook lands after 2 seconds or is vague.", five: "Hook lands within 0–2 s and is concrete." },
      { id: "one_message", two: "Several competing messages.", five: "One clear message, reinforced by every beat." },
      { id: "shot_economy", two: "Shots repeat or pad; some do nothing.", five: "Every shot earns its place and moves the idea forward." },
      { id: "concept_match", two: "Drifts from the chosen concept.", five: "Faithfully executes and sharpens the concept." },
      { id: "brand_presence", two: "Brand missing or forced in awkwardly.", five: "Brand present in a way that fits the format's branding rule." },
      { id: "copy", two: "Clichés, slogans, filler.", five: "Short, specific, witty or vivid lines a person would actually say." },
      { id: "persona_fit", two: "Could have been made by anyone; ignores the director persona.", five: "Unmistakably this persona: pacing, framing, type and sound all match." },
      { id: "treatment_fit", two: "Drifts from the treatment or shows something on its never-show list.", five: "Builds the treatment's core image, motifs and rhythm; never shows the banned items." },
    ],
    hardFails: SHARED_FAILS,
  },
  frame: {
    criteria: [
      { id: "shot_match", two: "Doesn't show what the shot describes.", five: "Exactly the described subject, framing and action." },
      { id: "product_fidelity", two: "Product details wrong vs. the reference photo.", five: "Product matches the reference (shape, layout, colour, materials). Score 5 if no product is in shot." },
      { id: "artifact_free", two: "Garbled text, extra fingers, melted geometry.", five: "Clean: no artifacts, no stray text." },
      { id: "on_style", two: "Ignores the style rules.", five: "Matches palette, lighting, lens and texture of the style rules." },
    ],
    hardFails: [...SHARED_FAILS, "text_in_image", "deformed_anatomy"],
  },
  board: {
    criteria: [
      { id: "consistency", two: "Frames look like different films.", five: "One coherent look across every frame." },
      { id: "variety", two: "Same shot size and angle repeated.", five: "Varied shot sizes and angles that build rhythm." },
      { id: "story", two: "Order doesn't read as a sequence.", five: "Reads as a clear story from hook to payoff." },
      { id: "persona_fit", two: "Generic look with no point of view.", five: "Feels like the branch's director persona made it." },
    ],
    hardFails: SHARED_FAILS,
  },
  clip: {
    criteria: [
      { id: "motion_quality", two: "Jittery, morphing, or physically wrong motion.", five: "Smooth, plausible, intentional motion." },
      { id: "product_fidelity", two: "Product drifts or warps during the clip.", five: "Product stays faithful throughout. Score 5 if no product is in shot." },
      { id: "artifact_free", two: "Flicker, extra limbs, melting, text artifacts.", five: "No visible artifacts." },
      { id: "shot_match", two: "Action differs from the shot description.", five: "Does what the shot describes." },
    ],
    hardFails: [...SHARED_FAILS, "deformed_anatomy", "text_in_image"],
  },
  final: {
    criteria: [
      { id: "hook", two: "Nothing compelling in the first 2 seconds.", five: "First 2 seconds would stop a scroll." },
      { id: "clarity", two: "Unclear what is promoted or why it matters.", five: "One message, instantly understood." },
      { id: "brand", two: "Brand forgettable or off-tone.", five: "Brand memorable and on-tone, placed per the format." },
      { id: "polish", two: "Visible artifacts, bad text, jarring cuts or audio.", five: "Clean frames, crisp type, cuts on rhythm, balanced audio." },
      { id: "format_fit", two: "Wrong pacing or unreadable on mute.", five: "Built for its format and viewing context." },
      { id: "persona_fit", two: "Generic; no directorial point of view.", five: "Unmistakably the branch's director persona." },
    ],
    hardFails: SHARED_FAILS,
  },
};

export function meanScore(r: JudgeResult): number {
  const scores = Object.values(r.scores).map((s) => s.score);
  return scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : 0;
}

/** Computed in code, never by the model (spec §9). */
export function judgePass(r: JudgeResult, threshold = 4): boolean {
  const scores = Object.values(r.scores);
  return scores.length > 0 && r.hardFails.length === 0 && scores.every((s) => s.score >= threshold);
}

export function rubricText(stage: Stage): string {
  const r = RUBRICS[stage];
  const lines = r.criteria.map((c) => `- ${c.id}: 2 = ${c.two} | 5 = ${c.five}`);
  return `Score each criterion 1–5 (use the anchors; 3 = acceptable but unremarkable):\n${lines.join("\n")}\nHard fails (list any that apply, by id): ${r.hardFails.join(", ")}.\nFixes must be specific and actionable (what to change, to what).`;
}
