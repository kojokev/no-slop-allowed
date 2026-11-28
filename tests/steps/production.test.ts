import { describe, expect, test, vi } from "vitest";
import { copyFileSync, mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { loadConfig } from "../../src/config";
import { RunClock } from "../../src/core/clock";
import type { Script } from "../../src/core/types";
import { edit } from "../../src/steps/b5-edit";
import { captionsFrom, produce, wer } from "../../src/steps/b4-production";
import { buildTimeline } from "../../src/timeline/build";
import { fakeProviders, fixtureMedia } from "../fakes";
import { testCtx } from "../helpers/ctx";
import { dossier } from "../helpers/dossier";
import { fullJudgment } from "../helpers/judge";

const script: Script = {
  conceptId: "c1", format: "tiktok", aspect: "9:16", durationSec: 8,
  beats: [], vo: "Make a beat on the bus", music: { mood: "lofi", bpm: 90, lengthSec: 9 },
  styleRules: { palette: { bg: "#111111", fg: "#ffffff", accent: "#ff5a1f" }, lighting: "", lens: "", texture: "", typeTreatment: "" },
  fontFamily: "Inter",
  shots: [
    { id: "s1", durationSec: 3, see: "pads", camera: "push in", method: "ai_video", showsProduct: false, transition: "cut" },
    { id: "s2", durationSec: 3, see: "bus", camera: "pan left", method: "ai_video", showsProduct: false, transition: "cut" },
  ],
  altHookShotId: "s2",
  endCard: { line: "Pocket" },
};
const frames = { s1: { url: "https://f/1.png", path: fixtureMedia().png }, s2: { url: "https://f/2.png", path: fixtureMedia().png } };
const pass = fullJudgment("clip", 5);
const fail = fullJudgment("clip", 2, ["deformed_anatomy"], ["hands melt; keep hands still"]);
const words = (text: string) => text.split(" ").map((w, i) => ({ text: w, start: i * 0.4, end: i * 0.4 + 0.35 }));

describe("wer", () => {
  test("is word edits over reference length, ignoring case and punctuation", () => {
    expect(wer("Hello, world", "hello word")).toBe(0.5);
    expect(wer("a b c", "A B C.")).toBe(0);
  });
});

describe("captionsFrom", () => {
  test("groups words into short cues offset by the voiceover start", () => {
    const cues = captionsFrom(words("one two three four five six seven"), 0.3, 4);
    expect(cues[0]).toMatchObject({ text: "one two three four", startSec: 0.3 });
    expect(cues[1].text).toBe("five six seven");
  });
});

describe("produce", () => {
  test("a clip model that always fails leaves the shot as an animated still", async () => {
    const p = fakeProviders({}, { media: { clip: vi.fn(async () => { throw new Error("fal down"); }), stt: vi.fn(async () => ({ text: script.vo!, words: words(script.vo!) })) }, video: () => pass });
    const out = await produce(script, frames, dossier(), p, testCtx(), { config: loadConfig() });
    expect(out.clips.s1).toBeNull();
    const t = buildTimeline(script, { frames, clips: out.clips }, {}, loadConfig());
    expect(t.shots[0].kind).toBe("still");
  });

  test("a failed clip check retries and keeps the passing clip", async () => {
    let n = 0;
    const clip = vi.fn(async () => ({ url: `https://c/${++n}.mp4`, path: fixtureMedia().mp4 }));
    const checks = [fail, pass, pass];
    const p = fakeProviders({}, { media: { clip, stt: vi.fn(async () => ({ text: script.vo!, words: words(script.vo!) })) }, video: () => checks.shift() ?? pass });
    const one = { ...script, shots: [script.shots[0]] };
    const out = await produce(one, frames, dossier(), p, testCtx(), { config: loadConfig() });
    expect(clip).toHaveBeenCalledTimes(2);
    expect(out.clips.s1?.url).toBe("https://c/2.mp4");
  });

  test("a voiceover with WER above the limit is regenerated once", async () => {
    const stt = vi.fn().mockResolvedValueOnce({ text: "make a bee on the boss", words: words("make a bee on the boss") }).mockResolvedValue({ text: script.vo!, words: words(script.vo!) });
    const p = fakeProviders({}, { media: { stt }, video: () => pass });
    const out = await produce({ ...script, shots: [] }, frames, dossier(), p, testCtx(), { config: loadConfig() });
    expect(p.media.tts).toHaveBeenCalledTimes(2);
    expect(out.voUrl).toBeDefined();
    expect(out.captions?.length).toBeGreaterThan(0);
  });
});

describe("edit", () => {
  const render = {
    renderTimeline: vi.fn(async (_t: unknown, out: string) => {
      mkdirSync(dirname(out), { recursive: true });
      copyFileSync(fixtureMedia().mp4, out);
      return out;
    }),
    renderFrame: vi.fn(),
  };

  test("renders two loudness-normalised cuts, the second opening on the alternate hook", async () => {
    const dir = mkdtempSync(join(tmpdir(), "ed-"));
    const out = await edit(script, { clips: {}, musicUrl: "https://m.mp3" }, frames, testCtx(), { config: loadConfig(), render, dossier: dossier(), dir });
    expect(out.cutA).toBe(join(dir, "cutA.mp4"));
    expect(out.cutB).toBe(join(dir, "cutB.mp4"));
    const tB = render.renderTimeline.mock.calls.at(-1)![0] as { shots: { id: string; durationSec: number }[] };
    expect(tB.shots[0].id).toBe("s2");
    expect(tB.shots[0].durationSec).toBeCloseTo(2.7, 5);
  });

  test("when the clock is behind, only cut A is rendered", async () => {
    let t = 0;
    const clock = new RunClock({ budgets: { edit: 1 }, targetMs: 1, hardCapMs: 1, now: () => t });
    clock.startStep("edit");
    t = 10;
    const out = await edit(script, { clips: {} }, frames, testCtx({ clock }), { config: loadConfig(), render, dossier: dossier(), dir: mkdtempSync(join(tmpdir(), "ed-")) });
    expect(out.cutB).toBeUndefined();
  });
});
