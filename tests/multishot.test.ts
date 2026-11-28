import { describe, expect, test } from "vitest";
import { loadConfig } from "../src/config";
import type { Script, Shot } from "../src/core/types";
import { groupShots, multiShotPrompt } from "../src/production/multishot";
import { buildTimeline } from "../src/timeline/build";

const row = { framing: "mid", blocking: "device centre, foreground", acting: "no people", background: "kitchen", focus: "background soft", light: "rim from window", worldMovement: "steam drifts", sfx: "click" };
const ai = (id: string, durationSec: number, locationId: string, extra: Partial<Shot> = {}): Shot => ({
  id, durationSec, see: `scene ${id}`, camera: "slow push-in", method: "ai_video", showsProduct: false, transition: "cut", ...row, locationId, ...extra,
});
const script = (shots: Shot[]): Script => ({
  conceptId: "c", format: "tiktok", aspect: "9:16", durationSec: 30, beats: [], music: { mood: "m", bpm: 90, lengthSec: 31 },
  styleRules: { palette: { bg: "#111111", fg: "#ffffff", accent: "#ff5a1f" }, lighting: "rim", lens: "35mm", texture: "grain", typeTreatment: "bold" },
  fontFamily: "Inter", shots, altHookShotId: shots[0].id, endCard: { line: "Brand" }, cameraRule: "window frame-left", fixedPositions: "device centre",
});
const frames = (ids: string[]) => Object.fromEntries(ids.map((id) => [id, { url: `https://f/${id}.png`, path: `/${id}.png` }]));

describe("groupShots (spec §4.1)", () => {
  test("five consecutive same-location shots become one clip with whole-second segments", () => {
    const s = script([1, 2, 3, 4, 5].map((i) => ai(`s${i}`, 2.4, "kitchen")));
    const g = groupShots(s, frames(["s1", "s2", "s3", "s4", "s5"]), { maxSec: 15, maxShots: 6 });
    expect(g).toHaveLength(1);
    expect(g[0].shots.map((x) => x.id)).toEqual(["s1", "s2", "s3", "s4", "s5"]);
    expect(g[0].segments.map((x) => x.sec)).toEqual([3, 3, 3, 3, 3]);
    expect(g[0].segments.map((x) => x.startSec)).toEqual([0, 3, 6, 9, 12]);
    expect(g[0].totalSec).toBe(15);
  });

  test("a location change, a code scene or a frameless shot starts a new group", () => {
    const s = script([ai("a", 2, "kitchen"), ai("b", 2, "street"), { ...ai("c", 2, "street"), method: "code_scene" }, ai("d", 2, "street"), ai("e", 2, "street")]);
    const g = groupShots(s, frames(["a", "b", "d"]), { maxSec: 15, maxShots: 6 });
    expect(g.map((x) => x.shots.map((y) => y.id))).toEqual([["a"], ["b"], ["d"]]);
  });

  test("a group never exceeds the model's maximum length or shot count", () => {
    const s = script([1, 2, 3, 4, 5, 6, 7, 8].map((i) => ai(`s${i}`, 2.9, "kitchen")));
    const g = groupShots(s, frames([1, 2, 3, 4, 5, 6, 7, 8].map((i) => `s${i}`)), { maxSec: 10, maxShots: 6 });
    for (const x of g) {
      expect(x.totalSec).toBeLessThanOrEqual(10);
      expect(x.shots.length).toBeLessThanOrEqual(6);
    }
    expect(g.flatMap((x) => x.shots.map((y) => y.id))).toHaveLength(8);
  });
});

describe("multiShotPrompt (spec §8.3)", () => {
  test("states timings, blocking, camera rule, fixed positions and never asks for text or music", () => {
    const s = script([ai("s1", 2.4, "kitchen"), ai("s2", 2.4, "kitchen")]);
    const g = groupShots(s, frames(["s1", "s2"]), { maxSec: 15, maxShots: 6 })[0];
    const p = multiShotPrompt(g, s, "cinematic", "the hand lifts off the pads");
    for (const part of ["0–3s", "3–6s", "BLOCKING: device centre, foreground", "CAMERA RULE: window frame-left", "FIXED POSITIONS: device centre", "Continues from: the hand lifts off the pads"]) expect(p.full).toContain(part);
    expect(p.full).toMatch(/no on-screen text/i);
    expect(p.full).toMatch(/no music/i);
    for (const shotPrompt of p.perShot) expect(shotPrompt.length).toBeLessThanOrEqual(512);
  });
});

describe("timeline plays a group clip from each shot's offset", () => {
  test("a shot that is a segment of a group clip carries its start offset", () => {
    const s = script([ai("s1", 2.4, "kitchen"), ai("s2", 2.4, "kitchen")]);
    const clip = { url: "https://c/g1.mp4", path: "/g1.mp4" };
    const t = buildTimeline(s, { frames: frames(["s1", "s2"]), clips: { s1: { ...clip, startSec: 0 }, s2: { ...clip, startSec: 3 } } }, {}, loadConfig());
    expect(t.shots[1]).toMatchObject({ kind: "clip", src: "https://c/g1.mp4", clipStartSec: 3 });
  });
});
