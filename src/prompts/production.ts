import type { Dossier, Script, Shot } from "../core/types";

/** Image-to-video prompt: the motion only (the first frame already sets the look); never text. */
export function clipPrompt(shot: Shot, s: Script, fixes: string[] = []): string {
  return [
    `${shot.see}.`,
    `Camera: ${shot.camera}.`,
    `Keep the scene, subject, lighting (${s.styleRules.lighting}) and colours of the first frame; natural, physically plausible motion; one simple action.`,
    shot.showsProduct ? "The product keeps its exact shape, buttons and colours throughout; do not morph it." : "",
    fixes.length ? `Avoid: ${fixes.join("; ")}.` : "",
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
