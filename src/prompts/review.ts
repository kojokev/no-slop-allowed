import type { Script } from "../core/types";
import { scriptText } from "./script";

export const REVIEW_SYSTEM = "You are a ruthless creative director reviewing a finished promo video before it ships. Judge what is actually on screen and in the audio, not what was intended.";

export function reviewPrompt(s: Script, rubric: string, withEdits: boolean): string {
  return `${s.persona ? `Director persona: ${s.persona.replace(/_/g, " ")}.\n` : ""}${s.neverShow?.length ? `It must never show: ${s.neverShow.join("; ")}.\n` : ""}The video was made from this script:
${scriptText(s)}

${rubric}
${
  withEdits
    ? `
You may also propose edits (at most 3) that fix real problems without regenerating footage:
- {"op":"trim","shotId":"s3","durationSec":1.5}   shorten a shot that drags
- {"op":"reorder","order":["s2","s1","s3"]}        reorder shots (all ids)
- {"op":"swap_fallback","shotId":"s4"}             replace a broken clip (artifacts, morphing) with its still frame
- {"op":"text","shotId":"s1","overlay":"New line"} change an on-screen line (≤ 60 chars)
Return an empty edits list if nothing needs changing.`
    : ""
}`;
}
