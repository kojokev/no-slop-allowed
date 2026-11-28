/**
 * Multi-shot clips (B1–B6 spec §3.5, §4.1, §8.3): consecutive ai_video shots in the same location become one
 * clip, so a 30–45 s video is 2–4 model calls instead of one per shot.
 */
import { rulesFor } from "../cards/rules";
import type { Script, Shot, StyleId } from "../core/types";

export type Segment = { shotId: string; sec: number; startSec: number };
export type ShotGroup = { id: string; shots: Shot[]; segments: Segment[]; totalSec: number };

/** Each shot gets a whole-second segment that covers it (models take integer durations). */
const segSec = (d: number) => Math.max(1, Math.ceil(d - 0.001));

export function groupShots(
  s: Script,
  frames: Record<string, { url?: string } | undefined>,
  o: { maxSec: number; maxShots: number },
): ShotGroup[] {
  const groups: ShotGroup[] = [];
  let cur: Shot[] = [];
  const flush = () => {
    if (!cur.length) return;
    let start = 0;
    const segments = cur.map((x) => {
      const sec = segSec(x.durationSec);
      const seg = { shotId: x.id, sec, startSec: start };
      start += sec;
      return seg;
    });
    groups.push({ id: `g${groups.length + 1}`, shots: cur, segments, totalSec: start });
    cur = [];
  };
  for (const shot of s.shots) {
    const eligible = shot.method === "ai_video" && !!frames[shot.id]?.url;
    if (!eligible) {
      flush();
      continue;
    }
    const prev = cur[cur.length - 1];
    const total = cur.reduce((a, x) => a + segSec(x.durationSec), 0) + segSec(shot.durationSec);
    if (prev && ((prev.locationId ?? "") !== (shot.locationId ?? "") || cur.length >= o.maxShots || total > o.maxSec)) flush();
    cur.push(shot);
  }
  flush();
  return groups;
}

function shotLine(shot: Shot, seg: Segment): string {
  return [
    `${seg.startSec}–${seg.startSec + seg.sec}s (Shot ${shot.id}): ${shot.see}.`,
    shot.blocking ? `BLOCKING: ${shot.blocking}.` : "",
    `${shot.framing ?? "mid"}, ${shot.camera}.`,
    shot.acting && !/^no people$/i.test(shot.acting) ? `Acting: ${shot.acting}.` : "",
    shot.background ? `Background: ${shot.background}${shot.focus ? `, ${shot.focus}` : ""}.` : "",
    shot.light ? `Light: ${shot.light}.` : "",
    shot.worldMovement ? `World: ${shot.worldMovement}.` : "",
    shot.sfx ? `SFX: ${shot.sfx} (no music).` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

/**
 * The §8.3 prompt, built in code from the shot rows. `full` is the whole timed prompt (reference-to-video models);
 * `perShot` are ≤512-char per-shot prompts for models with native multi-shot input (Kling multi_prompt).
 */
export function multiShotPrompt(g: ShotGroup, s: Script, style: StyleId, continuesFrom?: string): { full: string; perShot: string[] } {
  const rules = rulesFor(style);
  const opening = rules[0] ?? "";
  const global = [
    `${opening} ${s.styleRules.lens}; ${s.styleRules.texture}.`,
    `The reference images are the storyboard frames for these shots, in order; match their composition, subjects and look. Never render them as a grid.`,
    s.cameraRule ? `CAMERA RULE: ${s.cameraRule}.` : "",
    s.fixedPositions ? `FIXED POSITIONS: ${s.fixedPositions}.` : "",
    continuesFrom ? `Continues from: ${continuesFrom}.` : "",
  ].filter(Boolean);
  const shots = g.shots.map((shot, i) => shotLine(shot, g.segments[i]));
  const tail = [...rules.slice(1), "Natural micro-movement only. No slow motion. No on-screen text, captions, logos or watermarks. No music.", s.neverShow?.length ? `Never show: ${s.neverShow.join(", ")}.` : ""].filter(Boolean);
  const full = [...global, "", ...shots, "", ...tail].join("\n");
  const brief = `${opening} ${s.cameraRule ? `Camera rule: ${s.cameraRule}. ` : ""}${s.fixedPositions ? `Fixed: ${s.fixedPositions}. ` : ""}No text, no music, no slow motion.`;
  const perShot = g.shots.map((shot, i) => `${shotLine(shot, g.segments[i]).replace(/^\d+–\d+s \(Shot [^)]+\): /, "")} ${brief}`.slice(0, 512));
  return { full, perShot };
}
