import type { StyleCard } from "../cards/load";
import type { Dossier, Script, Shot } from "../core/types";
import { rulesFor } from "../cards/rules";
import { ANTI_SLOP } from "./common";

/** The shot row as prompt lines (spec §2.4): blocking, background, focus, light, world movement. */
export function rowLines(shot: Shot, s: Script): string[] {
  return [
    shot.framing ? `Framing: ${shot.framing}.` : "",
    shot.blocking ? `BLOCKING: ${shot.blocking}.` : "",
    s.fixedPositions ? `FIXED POSITIONS: ${s.fixedPositions}.` : "",
    s.cameraRule ? `CAMERA RULE: ${s.cameraRule}.` : "",
    shot.acting && !/^no people$/i.test(shot.acting) ? `Acting: ${shot.acting}.` : "",
    shot.background ? `Background: ${shot.background}${shot.focus ? `, ${shot.focus}` : ""}.` : "",
    shot.light ? `Light: ${shot.light}.` : "",
  ].filter(Boolean);
}

/** Image prompt for one shot's first frame: the style's rules block, the shot row, the style rules; never text. */
export function stillPrompt(shot: Shot, s: Script, style: StyleCard, d: Dossier, fixes: string[] = []): string {
  const r = s.styleRules;
  return [
    rulesFor(style.id)[0] ?? "",
    shot.see,
    `Camera: ${shot.camera}.`,
    ...rowLines(shot, s),
    shot.showsProduct ? `The product is exactly as in the reference image (${d.product.what}); keep its shape, layout, colours and details faithful.` : "",
    `Look: ${style.vocabulary}. Lighting: ${r.lighting}. Lens: ${r.lens}. Texture: ${r.texture}. Colour palette: ${r.palette.bg}, ${r.palette.fg}, ${r.palette.accent}.`,
    fixes.length ? `Fix: ${fixes.join("; ")}.` : "",
    ...rulesFor(style.id).slice(1).filter((x) => !/^Avoid:/.test(x) && !/micro-movement|slow motion|Clothing and hair/.test(x)),
    `No text, letters, numbers, logos, watermarks or captions anywhere in the image. Avoid: ${[...(s.neverShow ?? []), ...style.banned, ...ANTI_SLOP.visuals.slice(0, 5)].join(", ")}.`,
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

export function boardJudgeUser(s: Script, rubric: string, personaLine = ""): string {
  return `${personaLine}${s.neverShow?.length ? `\nThis film must never show: ${s.neverShow.join("; ")} (hard fail anti_slop if it does).\n` : ""}
This contact sheet shows the storyboard frames in order (left to right, top to bottom):
${s.shots.map((x, i) => `${i + 1}. ${x.id} — ${x.see}`).join("\n")}

${rubric}

Also list failingShots: ids of individual frames that break consistency, show artifacts or misrepresent the shot.`;
}
