import { describe, expect, test, vi } from "vitest";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { deepMerge, loadConfig, type Config } from "../../src/config";
import { runBrief } from "../../src/pipeline/run";
import { fakeProviders, fixtureMedia } from "../fakes";

const STYLES_BY_SLOT = ["kinetic_type", "ugc", "cinematic", "illustrated_2d", "stylised_3d", "documentary", "product_studio", "ui_led"];

function handlers() {
  const judge = (keys: string[], score = 5) => ({ scores: Object.fromEntries(keys.map((k) => [k, { score, reason: "" }])), hardFails: [], fixes: [] });
  return {
    product_brand: () => ({
      product: { what: "A pocket sampler", features: ["pads", "mic", "speaker", "battery", "fx"], numbers: ["16mm"], distinctive: ["calculator body"] },
      brand: { palette: ["#ff5a1f", "#111111", "#f5f0e6"], fonts: ["Space Grotesk"], tone: ["playful"], copySamples: ["make a beat"] },
    }),
    audience_voices: () => ({ audience: { who: "producers", moments: ["bus"] }, voices: [1, 2, 3].map((i) => ({ quote: `q${i}`, source: "https://x" })), categoryCliches: ["neon"] }),
    angles_draft: () => ({ angles: [1, 2, 3, 4, 5].map((i) => ({ id: `a${i}`, truth: `t${i}`, audience: "x", emotion: "y", evidence: "z" })) }),
    angles_judge: () => ({ judgments: [1, 2, 3, 4, 5].map((i) => ({ angleId: `a${i}`, ...judge(["specificity", "truth", "resonance"]) })) }),
    concepts_draft: (r: { user: string }) => ({
      concepts: (r.user.match(/SLOT \d+/g) ?? []).map((_, i) => ({
        idea: `idea ${i} ${Math.random()}`, hook: "h", structure: ["b"], whyThisBrand: "w", needs: [], risks: [],
        tags: { angle: `a${(i % 3) + 1}`, structure: (["demo", "list", "montage"] as const)[i % 3], tone: "playful", audio: "vo_led", modality: "hybrid" },
      })),
    }),
    concepts_panel: (r: { user: string }) => ({
      judgments: [...r.user.matchAll(/^(c\d+) \[/gm)].map((m) => ({ conceptId: m[1], ...judge(["hook", "specificity", "surprise", "format_fit", "makeability"], 4) })),
    }),
    concepts_panel_combined: (r: { user: string }) => ({
      panels: ["strategist", "editor", "art_director"].map((persona) => ({
        persona,
        judgments: [...r.user.matchAll(/^(c\d+) \[/gm)].map((m) => ({ conceptId: m[1], ...judge(["hook", "specificity", "surprise", "format_fit", "makeability"], 4) })),
      })),
    }),
    same_idea: () => ({ pairs: [] }),
    sharpen: () => ({ idea: "sharp idea", hook: "h", structure: ["b"], whyThisBrand: "w", needs: [], risks: [] }),
    script_draft: () => ({
      beats: [{ label: "hook", text: "x" }], vo: "Pocket Sampler makes beats.",
      music: { mood: "lofi", bpm: 90, lengthSec: 16 },
      styleRules: { palette: { bg: "#111111", fg: "#f5f0e6", accent: "#ff5a1f" }, lighting: "l", lens: "l", texture: "t", typeTreatment: "t" },
      fontFamily: "Inter",
      shots: [
        { id: "s1", durationSec: 3, see: "pads", camera: "push in", method: "ai_video", showsProduct: true, transition: "cut", framing: "mid", blocking: "subject centre", acting: "natural", background: "wall", focus: "background soft", light: "soft key", worldMovement: "dust", sfx: "room tone", locationId: "room" },
        { id: "s2", durationSec: 3, see: "bus", camera: "pan left", method: "ai_video", showsProduct: false, transition: "cut", framing: "mid", blocking: "subject centre", acting: "natural", background: "wall", focus: "background soft", light: "soft key", worldMovement: "dust", sfx: "room tone", locationId: "room" },
        { id: "s3", durationSec: 3, see: "type", camera: "static", method: "code_scene", showsProduct: false, transition: "cut", codeScene: { component: "kinetic_type", lines: ["Pocket", "Sampler"] }, framing: "mid", blocking: "subject centre", acting: "natural", background: "wall", focus: "background soft", light: "soft key", worldMovement: "dust", sfx: "room tone", locationId: "room" },
        { id: "s4", durationSec: 2.5, see: "hands", camera: "static", method: "ai_video", showsProduct: false, transition: "cut", framing: "mid", blocking: "subject centre", acting: "natural", background: "wall", focus: "background soft", light: "soft key", worldMovement: "dust", sfx: "room tone", locationId: "room" },
        { id: "s5", durationSec: 1.5, see: "end", camera: "static", method: "ai_video", showsProduct: false, transition: "cut", framing: "mid", blocking: "subject centre", acting: "natural", background: "wall", focus: "background soft", light: "soft key", worldMovement: "dust", sfx: "room tone", locationId: "room" },
      ],
      altHookShotId: "s2",
      cameraRule: "bus window frame-left",
      fixedPositions: "device centre",
      endCard: { line: "Pocket Sampler" },
    }),
    script_judge: () => judge(["hook", "one_message", "shot_economy", "concept_match", "brand_presence", "copy", "persona_fit", "treatment_fit"]),
    script_revise: () => { throw new Error("should not revise"); },
    frame_judge: (r: { images?: unknown[] }) => ({ candidates: (r.images ?? []).map((_, i) => ({ index: i, ...judge(["shot_match", "product_fidelity", "artifact_free", "on_style"]) })) }),
    frames_judge: (r: { user: string }) => ({
      shots: [...r.user.matchAll(/^(s\d+) \(images/gm)].map((m) => ({ shotId: m[1], candidates: [0, 1].map((index) => ({ index, ...judge(["shot_match", "product_fidelity", "artifact_free", "on_style"]) })) })),
    }),
    board_judge: () => ({ ...judge(["consistency", "variety", "story", "persona_fit"]), failingShots: [] }),
    cross_board: () => ({ mostAlike: [1, 2], similarity: 2, reason: "different" }),
    rank_pick: () => ({ topPick: 2, reason: "stronger hook" }),
    treatment: () => ({ core_image: "a thumb on a pad", motifs: ["brake lights"], rhythm: "stop-start", never_show: ["neon studio", "rooftop producer", "slow-mo knobs"], opening_image: "thumb", ending_image: "doors", light: "rim", type_treatment: "label" }),
  };
}

const render = {
  renderTimeline: vi.fn(async (_t: unknown, out: string) => {
    mkdirSync(dirname(out), { recursive: true });
    copyFileSync(fixtureMedia().mp4, out);
    return out;
  }),
  renderFrame: vi.fn(async (_t: unknown, _f: number, out: string) => {
    mkdirSync(dirname(out), { recursive: true });
    copyFileSync(fixtureMedia().png, out);
    return out;
  }),
};

function opts(over: Partial<Parameters<typeof runBrief>[1]> = {}, config: Config = loadConfig({ profile: "dev" })) {
  const outputs = mkdtempSync(join(tmpdir(), "out-"));
  const p = fakeProviders(handlers() as never);
  return { p, o: { count: 2, seed: 7, dev: true, outputsDir: outputs, historyDir: join(outputs, ".history"), providers: p, render, config, ...over } };
}

describe("runBrief", () => {
  test("produces N ranked videos and a trace in the README's shape", async () => {
    const { o } = opts();
    const summary = await runBrief("tests/fixtures/brief-nourl.md", o);
    expect(summary.videos).toHaveLength(2);
    for (const v of summary.videos) expect(existsSync(v.path)).toBe(true);
    const runDir = dirname(dirname(summary.videos[0].path));
    const trace = JSON.parse(readFileSync(join(runDir, "traces.json"), "utf8"));
    expect(trace.output_videos).toHaveLength(2);
    expect(trace.output_video).toBe(summary.videos.find((v) => v.top_pick)?.path);
    expect(summary.videos[0].top_pick).toBe(true);
    expect(summary.videos[0].branch).toBe(2);
    const branches = new Set(trace.steps.filter((s: { stage: string }) => s.stage === "branch").map((s: { branch: number }) => s.branch));
    expect([...branches].sort()).toEqual([1, 2]);
    expect(new Set(summary.videos.map((v) => v.style)).size).toBe(2);
  });

  test("with 1ms budgets the run still delivers N videos via fallbacks", async () => {
    const base = loadConfig({ profile: "dev" });
    const tiny = deepMerge(base as never, { budgets: Object.fromEntries(Object.keys(base.budgets).map((k) => [k, 1])), run: { targetMs: 1, hardCapMs: 1 } }) as Config;
    const { o } = opts({}, tiny);
    const summary = await runBrief("tests/fixtures/brief-nourl.md", o);
    expect(summary.videos).toHaveLength(2);
    const runDir = dirname(dirname(summary.videos[0].path));
    const trace = JSON.parse(readFileSync(join(runDir, "traces.json"), "utf8"));
    expect(trace.steps.some((s: { decision?: string }) => s.decision?.startsWith("fallback:clock"))).toBe(true);
  });

  test("resume skips the shared steps that already validate", async () => {
    const { o } = opts();
    const summary = await runBrief("tests/fixtures/brief-nourl.md", o);
    const runDir = dirname(dirname(summary.videos[0].path));
    const p2 = fakeProviders(handlers() as never);
    await runBrief("tests/fixtures/brief-nourl.md", { ...o, providers: p2, resume: runDir });
    const shared = ["product_brand", "audience_voices", "angles_draft", "concepts_draft", "concepts_panel", "same_idea", "sharpen"];
    expect(p2.calls.json.filter((n) => shared.includes(n))).toEqual([]);
  });
});

void STYLES_BY_SLOT;

describe("trace hygiene", () => {
  test("each portfolio step appears once", async () => {
    const { o } = opts();
    const summary = await runBrief("tests/fixtures/brief-nourl.md", o);
    const trace = JSON.parse(readFileSync(join(dirname(dirname(summary.videos[0].path)), "traces.json"), "utf8"));
    const names = trace.steps.map((s: { name: string }) => s.name);
    expect(names.filter((n: string) => n === "P2.rank")).toHaveLength(1);
    expect(names.filter((n: string) => n === "P1.cross_board").length).toBeLessThanOrEqual(1);
    expect(trace.steps.find((s: { name: string }) => s.name === "P2.rank").stage).toBe("portfolio");
  });
});

describe("branch resilience", () => {
  test("a script writer that always fails still yields every video (type-only script, not an emergency card)", async () => {
    const h = { ...handlers(), script_draft: () => { throw new Error("429"); } };
    const { o } = opts();
    const summary = await runBrief("tests/fixtures/brief-nourl.md", { ...o, providers: fakeProviders(h as never) });
    expect(summary.videos).toHaveLength(2);
    const trace = JSON.parse(readFileSync(join(dirname(dirname(summary.videos[0].path)), "traces.json"), "utf8"));
    expect(trace.steps.some((s: { name: string }) => s.name === "branch.emergency")).toBe(false);
    expect(trace.steps.some((s: { decision?: string }) => s.decision?.includes("type-only script"))).toBe(true);
  });

  test("a failing edit render ships the stills cut instead of failing the branch", async () => {
    const failingCut = {
      ...render,
      renderTimeline: vi.fn(async (t: unknown, out: string) => {
        if (out.endsWith("cutA.raw.mp4")) throw new Error("chrome crashed");
        return render.renderTimeline(t, out);
      }),
    };
    const { o } = opts({ render: failingCut });
    const summary = await runBrief("tests/fixtures/brief-nourl.md", o);
    expect(summary.videos).toHaveLength(2);
    const trace = JSON.parse(readFileSync(join(dirname(dirname(summary.videos[0].path)), "traces.json"), "utf8"));
    expect(trace.steps.some((s: { name: string }) => s.name === "branch.emergency")).toBe(false);
  });

  test("the watchdog delivers N videos when branches hang", async () => {
    const base = loadConfig({ profile: "dev" });
    const cfg = deepMerge(base as never, { run: { watchdogMs: 2500 } }) as Config;
    const hanging = fakeProviders(handlers() as never, { media: { still: vi.fn(() => new Promise<never>(() => {})) } });
    const { o } = opts({ providers: hanging }, cfg);
    const t0 = Date.now();
    const summary = await runBrief("tests/fixtures/brief-nourl.md", o);
    expect(summary.videos).toHaveLength(2);
    expect(Date.now() - t0).toBeLessThan(30_000);
    const trace = JSON.parse(readFileSync(join(dirname(dirname(summary.videos[0].path)), "traces.json"), "utf8"));
    expect(trace.steps.some((s: { decision?: string }) => s.decision?.startsWith("watchdog"))).toBe(true);
  });
});

describe("renderer outage", () => {
  test("when every Remotion render fails, each branch still ships an ffmpeg fallback video", async () => {
    const broken = { renderTimeline: vi.fn(async () => { throw new Error("Failed to load font"); }), renderFrame: vi.fn(async () => { throw new Error("Failed to load font"); }) };
    const { o } = opts({ render: broken });
    const summary = await runBrief("tests/fixtures/brief-nourl.md", o);
    expect(summary.videos).toHaveLength(2);
    for (const v of summary.videos) expect(existsSync(v.path)).toBe(true);
  });
});

describe("personas and treatments in a run", () => {
  test("every branch gets a distinct persona and a treatment; the never-show list reaches the script", async () => {
    const { o } = opts();
    const summary = await runBrief("tests/fixtures/brief-nourl.md", o);
    const runDir = dirname(dirname(summary.videos[0].path));
    const selected = JSON.parse(readFileSync(join(runDir, "selected.json"), "utf8")) as { persona?: string }[];
    expect(selected.every((c) => !!c.persona)).toBe(true);
    expect(new Set(selected.map((c) => c.persona)).size).toBe(selected.length);
    const { readdirSync } = await import("node:fs");
    for (const b of readdirSync(join(runDir, "branches"))) {
      const t = JSON.parse(readFileSync(join(runDir, "branches", b, "treatment.json"), "utf8"));
      expect(t.never_show).toContain("neon studio");
      const s = JSON.parse(readFileSync(join(runDir, "branches", b, "script.json"), "utf8"));
      expect(s.neverShow).toContain("neon studio");
      expect(s.persona).toBeTruthy();
    }
  });
});

describe("reference sheets and hero frames in a run (spec §3.1–3.2)", () => {
  test("one checked product sheet per brief, used by every branch; each branch saves a hero frame; P1 sees the heroes", async () => {
    const { o } = opts();
    const first = await runBrief("tests/fixtures/brief-nourl.md", o);
    const runDir = dirname(dirname(first.videos[0].path));
    // Give the brief a usable product photo, then rerun the branches from the saved shared steps.
    const { rmSync, writeFileSync, readdirSync } = await import("node:fs");
    const dossier = JSON.parse(readFileSync(join(runDir, "dossier.json"), "utf8"));
    dossier.assets = [{ path: fixtureMedia().png, url: "https://cdn/photo.png", kind: "product", description: "front", usableAsReference: true }];
    writeFileSync(join(runDir, "dossier.json"), JSON.stringify(dossier));
    rmSync(join(runDir, "branches"), { recursive: true, force: true });
    rmSync(join(runDir, "product_sheet.json"), { force: true });

    let n = 0;
    const still = vi.fn(async (r: { salt?: string }) => ({ url: r.salt === "product-sheet" ? "https://s/sheet.png" : `https://s/${++n}.png`, path: fixtureMedia().png }));
    const h = handlers();
    let p1Images = 0;
    const p2 = fakeProviders(
      {
        ...h,
        product_sheet_judge: () => ({ scores: { product_fidelity: { score: 5, reason: "" } }, hardFails: [], fixes: [] }),
        hero_judge: () => ({ candidates: [0, 1].map((index) => ({ index, scores: {}, hardFails: [], fixes: [] })) }),
        cross_board: (r: { images?: unknown[] }) => { p1Images = r.images?.length ?? 0; return h.cross_board(); },
      } as never,
      { media: { still } },
    );
    await runBrief("tests/fixtures/brief-nourl.md", { ...o, providers: p2, resume: runDir });

    expect(still.mock.calls.filter((c) => c[0].salt === "product-sheet")).toHaveLength(1);
    expect(p2.calls.json.filter((x) => x === "product_sheet_judge")).toHaveLength(1);
    expect(existsSync(join(runDir, "refs", "product_sheet.png"))).toBe(true);
    const withSheet = still.mock.calls.filter((c) => (c[0] as { refs?: string[] }).refs?.includes("https://s/sheet.png"));
    expect(withSheet.length).toBeGreaterThanOrEqual(2);
    for (const b of readdirSync(join(runDir, "branches"))) {
      expect(existsSync(join(runDir, "branches", b, "board", "hero.png")), b).toBe(true);
    }
    expect(p1Images).toBe(4); // two boards + two hero frames
  });
});
