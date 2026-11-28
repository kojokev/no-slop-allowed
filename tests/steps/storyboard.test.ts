import { describe, expect, test, vi } from "vitest";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync } from "node:fs";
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
    const base = loadConfig();
    const out = await storyboard(script, dossier(), p, testCtx(), {
      config: { ...base, loops: { ...base.loops, heroOptions: 0 } }, cards: { formats: loadFormatCards(), styles: loadStyleCards() }, render, branchDir: mkdtempSync(join(tmpdir(), "sb-")), styleId: "ugc",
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

describe("hero frame (spec §3.2)", () => {
  const cards = { formats: loadFormatCards(), styles: loadStyleCards() };
  const recorder = () => {
    let n = 0;
    const calls: { prompt: string; refs?: string[] }[] = [];
    const still = vi.fn(async (r: { prompt: string; refs?: string[] }) => {
      calls.push(r);
      return { url: `https://s/${++n}.png`, path: fixtureMedia().png };
    });
    return { still, calls };
  };
  const judges = {
    hero_judge: () => ({ candidates: [{ index: 0, ...fullJudgment("frame", 3) }, { index: 1, ...fullJudgment("frame", 5) }] }),
    frames_judge: () => ({ shots: [] }),
    board_judge: () => ({ ...fullJudgment("board", 4), failingShots: [] }),
  };

  test("the payoff shot is drawn first; the chosen hero is the style reference for every other frame", async () => {
    const { still, calls } = recorder();
    const p = fakeProviders(judges, { media: { still } });
    const dir = mkdtempSync(join(tmpdir(), "sb-"));
    const out = await storyboard(script, dossier(), p, testCtx(), { config: loadConfig(), cards, render, branchDir: dir, styleId: "cinematic" });
    const heroCount = loadConfig().loops.heroOptions;
    expect(calls.slice(0, heroCount).every((c) => c.prompt.includes("scene s3"))).toBe(true);
    expect(out.hero?.url).toBe("https://s/2.png");
    expect(out.frames.s3.url).toBe("https://s/2.png");
    expect(existsSync(join(dir, "board", "hero.png"))).toBe(true);
    const rest = calls.slice(heroCount);
    expect(rest.length).toBeGreaterThan(0);
    for (const c of rest) {
      expect(c.refs?.[0]).toBe("https://s/2.png");
      expect(c.prompt).toMatch(/style reference/i);
    }
  });

  test("product shots also get the checked product sheet as a reference", async () => {
    const { still, calls } = recorder();
    const p = fakeProviders(judges, { media: { still } });
    await storyboard(script, dossier(), p, testCtx(), {
      config: loadConfig(), cards, render, branchDir: mkdtempSync(join(tmpdir(), "sb-")), styleId: "cinematic",
      productSheet: { url: "https://s/sheet.png", path: fixtureMedia().png },
    });
    const s1 = calls.filter((c) => c.prompt.includes("scene s1"));
    expect(s1.length).toBeGreaterThan(0);
    for (const c of s1) expect(c.refs).toContain("https://s/sheet.png");
  });

  test("with heroOptions 0 there is no hero step and no style reference", async () => {
    const { still, calls } = recorder();
    const p = fakeProviders(judges, { media: { still } });
    const base = loadConfig();
    const out = await storyboard(script, dossier(), p, testCtx(), {
      config: { ...base, loops: { ...base.loops, heroOptions: 0 } }, cards, render, branchDir: mkdtempSync(join(tmpdir(), "sb-")), styleId: "cinematic",
    });
    expect(p.calls.json).not.toContain("hero_judge");
    expect(out.hero).toBeUndefined();
    expect(calls.filter((c) => c.prompt.includes("scene s2")).every((c) => !c.refs)).toBe(true);
  });
});

describe("candidates share one request (fal account limit)", () => {
  test("each shot's draft candidates come from a single stills call", async () => {
    let n = 0;
    const stills = vi.fn(async (r: { count: number }) => Array.from({ length: r.count }, () => ({ url: `https://s/${++n}.png`, path: fixtureMedia().png })));
    const still = vi.fn(async () => ({ url: `https://s/${++n}.png`, path: fixtureMedia().png }));
    const p = fakeProviders(
      {
        hero_judge: () => ({ candidates: [{ index: 0, ...fullJudgment("frame", 5) }] }),
        frames_judge: () => ({ shots: [] }),
        board_judge: () => ({ ...fullJudgment("board", 4), failingShots: [] }),
      },
      { media: { still, stills } },
    );
    const config = loadConfig();
    await storyboard(script, dossier(), p, testCtx(), { config, cards: { formats: loadFormatCards(), styles: loadStyleCards() }, render, branchDir: mkdtempSync(join(tmpdir(), "sb-")), styleId: "cinematic" });
    expect(stills).toHaveBeenCalledTimes(3); // hero (s3) + s1 + s2
    expect(stills.mock.calls.map((c) => c[0].count)).toEqual([config.loops.heroOptions, config.loops.stillCandidates, config.loops.stillCandidates]);
    expect(still).not.toHaveBeenCalled();
  });
});
