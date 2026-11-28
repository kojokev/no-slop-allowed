import { describe, expect, test } from "vitest";
import { loadConfig } from "../src/config";
import type { Script } from "../src/core/types";
import { buildTimeline, motionFor } from "../src/timeline/build";

const script: Script = {
  conceptId: "c1", format: "tiktok", aspect: "9:16", durationSec: 9,
  beats: [], vo: "hi", music: { mood: "m", bpm: 90, lengthSec: 10 },
  styleRules: { palette: { bg: "#111111", fg: "#ffffff", accent: "#ff5a1f" }, lighting: "", lens: "", texture: "", typeTreatment: "" },
  fontFamily: "Inter",
  shots: [
    { id: "s1", durationSec: 2, see: "a", camera: "slow push in", method: "ai_video", showsProduct: true, transition: "cut", overlay: "Tap." },
    { id: "s2", durationSec: 2, see: "b", camera: "pan right", method: "ai_video", showsProduct: false, transition: "cut" },
    { id: "s3", durationSec: 3, see: "c", camera: "static", method: "code_scene", showsProduct: false, transition: "cut", codeScene: { component: "kinetic_type", props: { lines: ["hi"] } } },
  ],
  altHookShotId: "s2",
  endCard: { line: "Pocket", cta: "pocket.example" },
};

describe("buildTimeline", () => {
  const frames = { s1: { url: "https://f/1.png", path: "/1.png" }, s2: { url: "https://f/2.png", path: "/2.png" } };

  test("a shot with a clip plays the clip; a shot with only a still gets camera motion", () => {
    const t = buildTimeline(script, { frames, clips: { s1: { url: "https://c/1.mp4", path: "/1.mp4" } } }, { logoUrl: "https://l.png" }, loadConfig());
    expect(t.shots[0]).toMatchObject({ id: "s1", kind: "clip", src: "https://c/1.mp4", overlay: "Tap." });
    expect(t.shots[1]).toMatchObject({ id: "s2", kind: "still", src: "https://f/2.png", motion: "pan_right" });
    expect(t.shots[2]).toMatchObject({ id: "s3", kind: "code" });
    expect(t.endCard).toMatchObject({ line: "Pocket", logoUrl: "https://l.png", durationSec: 2 });
    expect(t.palette.accent).toBe("#ff5a1f");
  });

  test("motionFor reads the camera direction", () => {
    expect(motionFor("dolly in slowly", 0)).toBe("push_in");
    expect(motionFor("pull back", 0)).toBe("pull_out");
    expect(motionFor("track left", 0)).toBe("pan_left");
    expect(["push_in", "pan_left", "pan_right", "pull_out"]).toContain(motionFor("static", 3));
  });
});

describe("kinetic type safety net", () => {
  test("an empty kinetic_type scene takes its overlay as big wrapped lines and drops the duplicate overlay", () => {
    const s = { ...script, shots: [{ id: "k1", durationSec: 2, see: "x", camera: "static", method: "code_scene" as const, showsProduct: false, transition: "cut", overlay: "the problem isn't ideas. it's endings.", codeScene: { component: "kinetic_type" as const, props: {} } }] };
    const t = buildTimeline(s, { frames: {} }, {}, loadConfig());
    expect(t.shots[0].code?.props.lines).toEqual(["the problem", "isn't ideas.", "it's endings."]);
    expect(t.shots[0].overlay).toBeUndefined();
  });
});

describe("wrapLines", () => {
  test("wraps at word boundaries to a max width and keeps existing short lines", async () => {
    const { wrapLines } = await import("../src/timeline/build");
    expect(wrapLines(["loops: 347  songs: 0"], 14)).toEqual(["loops: 347", "songs: 0"]);
    expect(wrapLines(["Pocket", "sampler"], 14)).toEqual(["Pocket", "sampler"]);
  });
});

describe("legibility and fallback text", () => {
  test("buildTimeline always ships a legible palette", () => {
    const s = { ...script, styleRules: { ...script.styleRules, palette: { bg: "#101010", fg: "#151515", accent: "#191919" } } };
    const t = buildTimeline(s, { frames: {} }, {}, loadConfig());
    expect(t.palette.fg).toBe("#ffffff");
    expect(t.palette.accent).toBe("#ffffff");
  });

  test("a shot with no media and no overlay repeats its neighbour's frame instead of printing camera notes", () => {
    const s = {
      ...script,
      shots: [
        { id: "a", durationSec: 2, see: "Wide shot of a commuter", camera: "static", method: "ai_video" as const, showsProduct: false, transition: "cut" },
        { id: "b", durationSec: 2, see: "Black screen, slow fade", camera: "static", method: "ai_video" as const, showsProduct: false, transition: "cut" },
      ],
    };
    const t = buildTimeline(s, { frames: { a: { url: "https://f/a.png", path: "/a.png" } } }, {}, loadConfig());
    expect(t.shots[1]).toMatchObject({ kind: "still", src: "https://f/a.png" });
    expect(JSON.stringify(t)).not.toContain("Black screen");
  });

  test("a type card whose lines repeat the overlay drops the overlay", () => {
    const s = {
      ...script,
      shots: [{ id: "k", durationSec: 2, see: "x", camera: "static", method: "code_scene" as const, showsProduct: false, transition: "cut", overlay: "Make a beat", codeScene: { component: "kinetic_type" as const, props: { lines: ["Make a beat"] } } }],
    };
    const t = buildTimeline(s, { frames: {} }, {}, loadConfig());
    expect(t.shots[0].overlay).toBeUndefined();
  });
});
