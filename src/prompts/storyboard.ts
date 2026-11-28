import type { StyleCard } from "../cards/load";
import type { Dossier, Script, Shot } from "../core/types";
import { ANTI_SLOP } from "./common";

/** Image prompt for one shot's first frame: subject + framing + the branch's style rules; never text. */
export function stillPrompt(shot: Shot, s: Script, style: StyleCard, d: Dossier, fixes: string[] = []): string {
  const r = s.styleRules;
  return [
    shot.see,
    `Camera: ${shot.camera}.`,
    shot.showsProduct ? `The product is exactly as in the reference image (${d.product.what}); keep its shape, layout, colours and details faithful.` : "",
    `Look: ${style.vocabulary}. Lighting: ${r.lighting}. Lens: ${r.lens}. Texture: ${r.texture}. Colour palette: ${r.palette.bg}, ${r.palette.fg}, ${r.palette.accent}.`,
    fixes.length ? `Fix: ${fixes.join("; ")}.` : "",
    `No text, letters, numbers, logos, watermarks or captions anywhere in the image. Avoid: ${[...style.banned, ...ANTI_SLOP.visuals.slice(0, 5)].join(", ")}.`,
  ]
    .filter(Boolean)
    .join(" ");
}

export function frameJudgeUser(shot: Shot, s: Script, candidates: number, hasReference: boolean, rubric: string): string {
  return `Shot ${shot.id}: ${shot.see}
Camera: ${shot.camera}
Style rules: ${JSON.stringify(s.styleRules)}
${hasReference ? `The LAST image is the real product reference photo; the first ${candidates} images are candidates.` : `The ${candidates} images are candidates.`}

${rubric}

Return one judgment per candidate (index from 0, in order).`;
}

export function boardJudgeUser(s: Script, rubric: string): string {
  return `This contact sheet shows the storyboard frames in order (left to right, top to bottom):
${s.shots.map((x, i) => `${i + 1}. ${x.id} — ${x.see}`).join("\n")}

${rubric}

Also list failingShots: ids of individual frames that break consistency, show artifacts or misrepresent the shot.`;
}
