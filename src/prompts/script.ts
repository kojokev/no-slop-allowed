import { type FormatCard, formatCardText, type StyleCard, styleCardText } from "../cards/load";
import { type Persona, personaText } from "../cards/personas";
import { FONT_FAMILIES } from "../core/fonts";
import type { Treatment } from "../steps/b1a-treatment";
import type { Concept, Dossier, Script } from "../core/types";
import { antiSlopBlock, HOUSE_RULES } from "./common";

export const SCRIPT_SYSTEM = `You are a director writing a shot-by-shot script for a short promo video that will be made with AI image-to-video shots, code-rendered scenes and real product photos.
Rules for shots:
- Each ai_video shot shows ONE subject doing ONE simple action, described concretely so an image model can draw its first frame and a video model can animate it. No text, letters or logos inside these shots.
- Every ai_video shot fills its full shot row: framing (macro insert | close-up | mid | wide | OTS), camera (move), blocking (who/what is where: left/centre/right, foreground/background, facing), acting (emotion scaled to framing, or "no people"), background (what is behind), focus (background in focus | background soft), light (direction and quality), worldMovement (what moves on its own: steam, curtains, passers-by), sfx (the sound of this shot), locationId (a short id; shots in the same place share it).
- The script states cameraRule (one rule for the whole film, e.g. "window always frame-left") and fixedPositions (where people and the product sit and face, kept across shots).
- Prefer consecutive shots in the same location: they will be generated together as one continuous clip.
- Set showsProduct=true when the product is visible, so its real photo is used as a reference.
- code_scene shots use one component from the catalogue below, with its props.
- real_asset shots show a real photo; assetRef must be one of the listed asset paths.
- Overlays are short on-screen lines (≤ 60 chars), added in the edit, never inside the image.
- Voiceover (optional) sounds like a person, not an ad. Max 2.6 words per second of video.
- The end card is added automatically after the last shot; don't make an end card shot.
${antiSlopBlock()}
${HOUSE_RULES}`;

export const CODE_CATALOGUE = `CODE SCENE CATALOGUE (method "code_scene"; fill codeScene {component, lines, title?, highlight?, align?}):
- kinetic_type: lines = 1–4 short lines (each ≤ 14 chars) of big brand-font type, last line in the accent colour; align "left" or "center". Put the words in lines, not in overlay.
- ui_mock: title = window title; lines = 2–6 lines of realistic in-product text that type themselves; highlight = index of the line that lights up.`;

export function treatmentText(t: Treatment): string {
  return `TREATMENT: core image: ${t.core_image}. Motifs: ${t.motifs.join("; ")}. Rhythm: ${t.rhythm}. Opening: ${t.opening_image}. Ending: ${t.ending_image}. Light: ${t.light}. Type treatment: ${t.type_treatment}. NEVER SHOW: ${t.never_show.join("; ")}.`;
}

export function scriptUser(
  c: Concept,
  d: Dossier,
  dossierText: string,
  format: FormatCard,
  style: StyleCard,
  targetSec: number,
  endCardSec: number,
  direction?: { persona?: Persona; treatment?: Treatment },
): string {
  const assets = d.assets.filter((a) => a.usableAsReference);
  return `${dossierText}

${direction?.persona ? personaText(direction.persona) : ""}
${direction?.treatment ? treatmentText(direction.treatment) : ""}

CONCEPT ${c.id}: ${c.idea}
Hook: ${c.hook}
Beats: ${c.structure.join(" → ")}
Why this brand: ${c.whyThisBrand}
Tags: ${JSON.stringify(c.tags)}${c.provocations.length ? `\nProvocation: ${c.provocations.join("; ")}` : ""}

${formatCardText(format)}

${styleCardText(style)}

${CODE_CATALOGUE}

USABLE REAL ASSETS (for real_asset shots and product references):
${assets.length ? assets.map((a) => `- ${a.path} (${a.kind}): ${a.description}`).join("\n") : "- none"}

TIMING: shots must add up to ${(targetSec - endCardSec).toFixed(1)}s (the ${endCardSec}s end card makes ${targetSec}s total). Each shot 0.8–${format.maxShotSec}s.
FONT: choose fontFamily from ${FONT_FAMILIES.join(", ")} (closest to the brand's fonts: ${d.brand.fonts.join(", ") || "unknown"}).
PALETTE: styleRules.palette {bg, fg, accent} as hex, from the brand palette ${d.brand.palette.join(" ")} (fg must be readable on bg).
MUSIC: an instrumental brief (mood, bpm, lengthSec = ${targetSec + 1}).
Pick altHookShotId: the shot that would make the strongest alternative opening.

Write the script: beats, vo (optional), music, styleRules, fontFamily, shots (ids s1, s2, …), altHookShotId, endCard {line (short, includes the brand or product name), cta (optional)}.`;
}

export function scriptText(s: Script): string {
  return `FORMAT ${s.format} ${s.aspect}, ${s.durationSec.toFixed(1)}s, font ${s.fontFamily}, palette ${JSON.stringify(s.styleRules.palette)}
STYLE RULES: lighting ${s.styleRules.lighting}; lens ${s.styleRules.lens}; texture ${s.styleRules.texture}; type ${s.styleRules.typeTreatment}
VO: ${s.vo ?? "(none)"}
MUSIC: ${s.music.mood}, ${s.music.bpm} bpm
SHOTS:
${s.shots.map((x) => `${x.id} ${x.durationSec}s [${x.method}${x.showsProduct ? ", product" : ""}] ${x.see} | camera: ${x.camera}${x.overlay ? ` | overlay: "${x.overlay}"` : ""}${x.codeScene ? ` | ${x.codeScene.component} ${JSON.stringify(x.codeScene.props)}` : ""}`).join("\n")}
END CARD: ${s.endCard.line}${s.endCard.cta ? ` / ${s.endCard.cta}` : ""}
ALT HOOK: ${s.altHookShotId}`;
}
