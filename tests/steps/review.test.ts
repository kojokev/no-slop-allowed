import { describe, expect, test, vi } from "vitest";
import { copyFileSync, mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { loadConfig } from "../../src/config";
import { RunClock } from "../../src/core/clock";
import type { Script, Timeline } from "../../src/core/types";
import { applyEdits, review } from "../../src/steps/b6-review";
import { fakeProviders, fixtureMedia } from "../fakes";
import { testCtx } from "../helpers/ctx";
import { dossier } from "../helpers/dossier";
import { fullJudgment } from "../helpers/judge";

const script: Script = {
  conceptId: "c1", format: "tiktok", aspect: "9:16", durationSec: 8,
  beats: [], music: { mood: "m", bpm: 90, lengthSec: 9 },
  styleRules: { palette: { bg: "#111111", fg: "#ffffff", accent: "#ff5a1f" }, lighting: "", lens: "", texture: "", typeTreatment: "" },
  fontFamily: "Inter",
  shots: [
    { id: "s1", durationSec: 3, see: "a", camera: "push in", method: "ai_video", showsProduct: false, transition: "cut" },
    { id: "s2", durationSec: 3, see: "b", camera: "pan left", method: "ai_video", showsProduct: false, transition: "cut" },
  ],
  altHookShotId: "s2",
  endCard: { line: "Pocket" },
};
const frames = { s1: { url: "https://f/1.png", path: fixtureMedia().png }, s2: { url: "https://f/2.png", path: fixtureMedia().png } };
const prod = { clips: { s1: { url: "https://c/1.mp4", path: fixtureMedia().mp4 }, s2: { url: "https://c/2.mp4", path: fixtureMedia().mp4 } } };

function renderSpy() {
  return {
    renderTimeline: vi.fn(async (_t: Timeline, out: string) => {
      mkdirSync(dirname(out), { recursive: true });
      copyFileSync(fixtureMedia().mp4, out);
      return out;
    }),
    renderFrame: vi.fn(),
  };
}

function cuts() {
  const dir = mkdtempSync(join(tmpdir(), "rv-"));
  const a = join(dir, "cutA.mp4");
  const b = join(dir, "cutB.mp4");
  copyFileSync(fixtureMedia().mp4, a);
  copyFileSync(fixtureMedia().mp4, b);
  return { dir, cutA: a, cutB: b };
}

describe("applyEdits", () => {
  test("trim, reorder, text and swap_fallback change the script and the clip set", () => {
    const out = applyEdits(script, [
      { op: "trim", shotId: "s1", durationSec: 2 },
      { op: "reorder", order: ["s2", "s1"] },
      { op: "text", shotId: "s2", overlay: "Tap. Loop." },
      { op: "swap_fallback", shotId: "s1" },
    ]);
    expect(out.script.shots.map((s) => s.id)).toEqual(["s2", "s1"]);
    expect(out.script.shots[1].durationSec).toBe(2);
    expect(out.script.shots[0].overlay).toBe("Tap. Loop.");
    expect(out.dropClips).toEqual(["s1"]);
  });
});

describe("review", () => {
  test("picks the higher-scoring cut", async () => {
    const c = cuts();
    let i = 0;
    const p = fakeProviders(
      { final_sheet: () => fullJudgment("final", 4) },
      { video: () => ({ ...fullJudgment("final", i++ === 0 ? 3.8 : 4.8), edits: [] }) },
    );
    const out = await review({ cutA: c.cutA, cutB: c.cutB }, script, prod, frames, p, testCtx(), { config: loadConfig(), render: renderSpy(), dossier: dossier(), dir: c.dir });
    expect(out.finalPath).toBe(c.cutB);
    expect(out.edits).toEqual([]);
  });

  test("a swap_fallback edit re-renders that shot as a still", async () => {
    const c = cuts();
    const render = renderSpy();
    const p = fakeProviders(
      { final_sheet: () => fullJudgment("final", 4) },
      { video: () => ({ ...fullJudgment("final", 4), edits: [{ op: "swap_fallback", shotId: "s2" }] }) },
    );
    const out = await review({ cutA: c.cutA }, script, prod, frames, p, testCtx(), { config: loadConfig(), render, dossier: dossier(), dir: c.dir });
    expect(render.renderTimeline).toHaveBeenCalledTimes(1);
    const t = render.renderTimeline.mock.calls[0][0];
    expect(t.shots.find((s) => s.id === "s2")?.kind).toBe("still");
    expect(out.finalPath).toBe(join(c.dir, "final.mp4"));
  });

  test("when the clock is behind, the picked cut is used as is", async () => {
    const c = cuts();
    const render = renderSpy();
    let t = 0;
    const clock = new RunClock({ budgets: { review: 1 }, targetMs: 1, hardCapMs: 1, now: () => t });
    clock.startStep("review");
    t = 10;
    const p = fakeProviders(
      { final_sheet: () => fullJudgment("final", 4) },
      { video: () => ({ ...fullJudgment("final", 4), edits: [{ op: "swap_fallback", shotId: "s2" }] }) },
    );
    const out = await review({ cutA: c.cutA }, script, prod, frames, p, testCtx({ clock }), { config: loadConfig(), render, dossier: dossier(), dir: c.dir });
    expect(render.renderTimeline).toHaveBeenCalledTimes(0);
    expect(out.finalPath).toBe(c.cutA);
  });
});
