import { rulesFor } from "../cards/rules";
import type { Dossier, Script, Shot, StyleId } from "../core/types";
import { rowLines } from "./storyboard";

/** Image-to-video prompt: the shot row plus the style's rules block (spec §4.3); never text, never music. */
export function clipPrompt(shot: Shot, s: Script, fixes: string[] = [], style?: StyleId): string {
  const rules = style ? rulesFor(style) : [];
  return [
    rules[0] ?? "",
    `${shot.see}.`,
    `Camera: ${shot.camera}.`,
    ...rowLines(shot, s),
    shot.worldMovement ? `WORLD MOVEMENT: ${shot.worldMovement}.` : "",
    ...rules.slice(1),
    `Keep the scene, subject, lighting (${s.styleRules.lighting}) and colours of the first frame; natural, physically plausible motion; one simple action.`,
    shot.showsProduct ? "The product keeps its exact shape, buttons and colours throughout; do not morph it." : "",
    fixes.length || s.neverShow?.length ? `Avoid: ${[...(s.neverShow ?? []), ...fixes].join("; ")}.` : "",
    "No text, captions, logos or watermarks.",
  ]
    .filter(Boolean)
    .join(" ");
}

export function clipJudgePrompt(shot: Shot, d: Dossier, rubric: string): string {
  return `Watch this short generated clip. It should show: ${shot.see} (camera: ${shot.camera}).${shot.showsProduct ? ` The product is: ${d.product.what}; distinctive details: ${d.product.distinctive.join("; ")}.` : ""}

${rubric}`;
}

export function musicPrompt(s: Script): string {
  return `${s.music.mood}. ${s.music.bpm} BPM. Instrumental only, no vocals. Clear rhythmic pulse for cutting to; builds slightly toward the end; ends cleanly.`;
}
