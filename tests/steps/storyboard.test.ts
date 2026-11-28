import { describe, expect, test, vi } from "vitest";
import { copyFileSync, mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { loadConfig } from "../../src/config";
import { loadFormatCards, loadStyleCards } from "../../src/cards/load";
import type { Script } from "../../src/core/types";
import { storyboard } from "../../src/steps/b2-storyboard";
import { fakeProviders, fixtureMedia } from "../fakes";
import { testCtx } from "../helpers/ctx";
import { dossier } from "../helpers/dossier";
import { fullJudgment } from "../helpers/judge";

const shot = (id: string) => ({ id, durationSec: 2, see: `scene ${id}`, camera: "static", method: "ai_video" as const, showsProduct: id === "s1", transition: "cut" });
const script: Script = {
  conceptId: "c1", format: "tiktok", aspect: "9:16", durationSec: 8, beats: [], music: { mood: "m", bpm: 90, lengthSec: 9 },
  styleRules: { palette: { bg: "#111111", fg: "#ffffff", accent: "#ff5a1f" }, lighting: "", lens: "", texture: "", typeTreatment: "" },
  fontFamily: "Inter", shots: [shot("s1"), shot("s2"), shot("s3")], altHookShotId: "s2", endCard: { line: "Pocket" },
};
const render = { renderTimeline: vi.fn(), renderFrame: vi.fn(async (_t: unknown, _f: number, out: string) => { mkdirSync(dirname(out), { recursive: true }); copyFileSync(fixtureMedia().png, out); return out; }) };

describe("storyboard", () => {
  test("judges every shot's candidates in one call and keeps each shot's best", async () => {
    let n = 0;
    const still = vi.fn(async () => ({ url: `https://s/${++n}.png`, path: fixtureMedia().png }));
    const p = fakeProviders(
      {
        frames_judge: (r) => {
          expect(r.images).toHaveLength(7); // 3 shots × 2 candidates + product reference
          return {
            shots: ["s1", "s2", "s3"].map((shotId) => ({
              shotId,
              candidates: [0, 1].map((index) => ({ index, ...fullJudgment("frame", index === 1 ? 5 : 3) })),
            })),
          };
        },
        board_judge: () => ({ ...fullJudgment("board", 4), failingShots: [] }),
      },
      { media: { still } },
    );
    const out = await storyboard(script, dossier(), p, testCtx(), {
      config: loadConfig(), cards: { formats: loadFormatCards(), styles: loadStyleCards() }, render, branchDir: mkdtempSync(join(tmpdir(), "sb-")), styleId: "ugc",
    });
    expect(p.calls.json.filter((x) => x === "frames_judge")).toHaveLength(1);
    expect(p.calls.json).not.toContain("frame_judge");
    expect(Object.values(out.frames).map((f) => f.url).every((u) => Number(u?.match(/(\d+)\.png/)?.[1]) % 2 === 0)).toBe(true);
    expect(out.switched).toEqual([]);
  });
});

describe("prompts built from shot rows", () => {
  test("a still prompt carries blocking, background, focus and light, and never asks for text", async () => {
    const { stillPrompt } = await import("../../src/prompts/storyboard");
    const { loadStyleCards } = await import("../../src/cards/load");
    const shotRow = { ...shot("s1"), framing: "macro insert", blocking: "device centre, foreground, display facing camera", acting: "", background: "kitchen counter", focus: "background soft", light: "rim light from back-left", worldMovement: "steam drifts", sfx: "click", locationId: "kitchen" };
    const p = stillPrompt(shotRow, { ...script, cameraRule: "window frame-left", fixedPositions: "device centre" }, loadStyleCards().cinematic, dossier());
    for (const part of ["macro insert", "device centre, foreground", "kitchen counter", "background soft", "rim light from back-left", "window frame-left"]) expect(p).toContain(part);
    expect(p).toMatch(/no text/i);
  });
});

describe("never-show list in prompts", () => {
  test("still and clip prompts put the treatment's never-show items in their avoid lists", async () => {
    const { stillPrompt } = await import("../../src/prompts/storyboard");
    const { clipPrompt } = await import("../../src/prompts/production");
    const { loadStyleCards } = await import("../../src/cards/load");
    const s = { ...script, neverShow: ["rooftop producer", "neon studio"] };
    expect(stillPrompt(shot("s1"), s, loadStyleCards().cinematic, dossier())).toContain("rooftop producer");
    expect(clipPrompt(shot("s1"), s, [], "cinematic")).toContain("neon studio");
  });
});
