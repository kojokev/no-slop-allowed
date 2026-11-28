import { describe, expect, test } from "vitest";
import { mkdirSync, mkdtempSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { listRuns, readRun, resolveFile } from "../../src/ui/data";

function fixture() {
  const out = mkdtempSync(join(tmpdir(), "ui-"));
  const run = join(out, "01-ep-133", "2026-11-28T12-56-27-s1");
  mkdirSync(join(run, "branches", "1-ugc"), { recursive: true });
  writeFileSync(join(run, "run.json"), JSON.stringify({ brief: "briefs/01-ep-133.md", seed: 1, count: 2, dev: true, startedAt: "2026-11-28T12:56:27Z" }));
  writeFileSync(join(run, "brief.json"), JSON.stringify({ name: "EP-133", description: "d" }));
  writeFileSync(
    join(run, "traces.json"),
    JSON.stringify({
      started_at: "2026-11-28T12:56:27Z",
      finished_at: null,
      steps: [
        { name: "S1.research", stage: "shared", status: "done", started_at: "2026-11-28T12:56:28Z", duration_ms: 25000, decision: "complete", tool_calls: [{ tool: "llm.json", status: "done", duration_ms: 20000, started_at: "2026-11-28T12:56:28Z", result: { big: "x".repeat(5000) } }] },
        { name: "B2.storyboard", stage: "branch", branch: 1, status: "running", started_at: "2026-11-28T12:58:00Z", duration_ms: 0, tool_calls: [{ tool: "fal:bytedance/seedream/v5.5/edit", status: "running", duration_ms: 0, started_at: "2026-11-28T12:58:01Z", result: null }, { tool: "llm.json", status: "error", duration_ms: 46000, started_at: "2026-11-28T12:58:01Z", result: { error: "LLM HTTP 429" } }] },
      ],
    }),
  );
  writeFileSync(join(run, "concepts.json"), JSON.stringify([{ id: "c1", idea: "i", tags: { style: "ugc", format: "tiktok" }, quality: 4.2, hardFails: [] }]));
  writeFileSync(join(run, "selected.json"), JSON.stringify([{ id: "c1", idea: "i", tags: { style: "ugc", format: "tiktok" } }]));
  writeFileSync(join(run, "branches", "1-ugc", "concept.json"), JSON.stringify({ id: "c1", idea: "i", hook: "h", tags: { style: "ugc", format: "tiktok" } }));
  writeFileSync(join(run, "branches", "1-ugc", "storyboard.png"), "png");
  return { out, run };
}

describe("ui data", () => {
  test("lists a run with its brief, status and counts", () => {
    const { out } = fixture();
    const runs = listRuns(out);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ brief: "01-ep-133", runId: "2026-11-28T12-56-27-s1", status: "running", count: 2, videos: 0 });
  });

  test("a run with no recent trace update and no summary is stopped", () => {
    const { out, run } = fixture();
    const old = new Date(Date.now() - 10 * 60_000);
    utimesSync(join(run, "traces.json"), old, old);
    expect(listRuns(out)[0].status).toBe("stopped");
  });

  test("a run with summary.json is done", () => {
    const { out, run } = fixture();
    writeFileSync(join(run, "summary.json"), JSON.stringify({ topPick: 1, videos: [{ rank: 1, branch: 1, path: join(run, "videos", "01.mp4") }] }));
    const r = listRuns(out)[0];
    expect(r.status).toBe("done");
    expect(r.videos).toBe(1);
  });

  test("readRun aggregates steps (slimmed), in-flight calls, concepts and branch files", () => {
    const { out } = fixture();
    const r = readRun(out, "01-ep-133/2026-11-28T12-56-27-s1");
    expect(r.steps).toHaveLength(2);
    expect(JSON.stringify(r.steps).length).toBeLessThan(3000);
    expect(r.inFlight).toEqual([expect.objectContaining({ step: "B2.storyboard", branch: 1, tool: "fal:bytedance/seedream/v5.5/edit" })]);
    expect(r.errors[0]).toMatchObject({ step: "B2.storyboard", error: "LLM HTTP 429" });
    expect(r.concepts[0]).toMatchObject({ id: "c1", selected: true });
    expect(r.branches[0]).toMatchObject({ n: 1, style: "ugc", files: { storyboard: "01-ep-133/2026-11-28T12-56-27-s1/branches/1-ugc/storyboard.png" } });
  });

  test("resolveFile refuses paths outside the outputs folder", () => {
    const { out } = fixture();
    expect(resolveFile(out, "01-ep-133/2026-11-28T12-56-27-s1/branches/1-ugc/storyboard.png")).not.toBeNull();
    expect(resolveFile(out, "../.env")).toBeNull();
    expect(resolveFile(out, "/etc/passwd")).toBeNull();
  });
});

describe("ui data: rendered outputs", () => {
  function rich() {
    const { out, run } = fixture();
    const media = join(run, "work", "media");
    mkdirSync(media, { recursive: true });
    mkdirSync(join(run, "assets"), { recursive: true });
    writeFileSync(join(run, "assets", "p.png"), "png");
    writeFileSync(join(media, "a.png"), "png");
    writeFileSync(join(media, "b.mp4"), "mp4");
    writeFileSync(join(media, "c.mp3"), "mp3");
    writeFileSync(
      join(run, "dossier.json"),
      JSON.stringify({
        product: { what: "w", features: ["f1"], numbers: ["16mm"], distinctive: ["d1"] },
        audience: { who: "producers", moments: ["bus"] },
        voices: [{ quote: "q", source: "https://x" }],
        brand: { palette: ["#ff5a1f"], fonts: ["Space Grotesk"], tone: ["playful"], copySamples: ["c"] },
        categoryCliches: ["neon"],
        assets: [{ path: join(run, "assets", "p.png"), kind: "product", description: "front", usableAsReference: true }],
        gaps: [],
      }),
    );
    const bd = join(run, "branches", "1-ugc");
    writeFileSync(join(bd, "storyboard.json"), JSON.stringify({ boardScore: 4, switched: [], decision: "ok", frames: { s1: { url: "https://f", path: join(media, "a.png") } }, script: { shots: [] } }));
    writeFileSync(join(bd, "production.json"), JSON.stringify({ clips: { s1: { url: "https://c", path: join(media, "b.mp4") }, s2: null }, musicPath: join(media, "c.mp3"), notes: ["s1:pass"] }));
    writeFileSync(join(bd, "review.json"), JSON.stringify({ picked: "cutA.mp4", result: { scores: { hook: { score: 4, reason: "r" } }, hardFails: [], fixes: [] }, edits: [] }));
    return { out, run };
  }

  test("the dossier comes back in full, with asset images as servable paths", () => {
    const { out } = rich();
    const r = readRun(out, "01-ep-133/2026-11-28T12-56-27-s1");
    expect(r.dossier?.voices[0]).toEqual({ quote: "q", source: "https://x" });
    expect(r.dossier?.assets[0]).toMatchObject({ kind: "product", usable: true, file: "01-ep-133/2026-11-28T12-56-27-s1/assets/p.png" });
  });

  test("a branch exposes its frames, clips, audio and review", () => {
    const { out } = rich();
    const b = readRun(out, "01-ep-133/2026-11-28T12-56-27-s1").branches[0];
    expect(b.frames).toEqual({ s1: "01-ep-133/2026-11-28T12-56-27-s1/work/media/a.png" });
    expect(b.production?.clips).toEqual({ s1: "01-ep-133/2026-11-28T12-56-27-s1/work/media/b.mp4", s2: null });
    expect(b.production?.music).toBe("01-ep-133/2026-11-28T12-56-27-s1/work/media/c.mp3");
    expect(b.review?.picked).toBe("cutA.mp4");
  });

  test("the media feed lists every generated file, newest first, by kind", () => {
    const { out } = rich();
    const feed = readRun(out, "01-ep-133/2026-11-28T12-56-27-s1").media;
    expect(feed.map((m) => m.kind).sort()).toEqual(["audio", "image", "video"]);
    expect(feed[0].file.startsWith("01-ep-133/")).toBe(true);
  });
});

describe("ui data: finished runs", () => {
  test("in a run that is not running, no step or call counts as running (old traces had no status field)", () => {
    const { out, run } = fixture();
    writeFileSync(join(run, "summary.json"), JSON.stringify({ topPick: 1, videos: [] }));
    const r = readRun(out, "01-ep-133/2026-11-28T12-56-27-s1");
    expect(r.status).toBe("done");
    expect(r.steps.every((s) => s.status === "done")).toBe(true);
    expect(r.inFlight).toEqual([]);
  });
});

describe("ui data: direction", () => {
  test("a branch shows its persona name and treatment", () => {
    const { out, run } = fixture();
    const bd = join(run, "branches", "1-ugc");
    writeFileSync(join(bd, "concept.json"), JSON.stringify({ id: "c1", idea: "i", hook: "h", tags: { style: "ugc", format: "tiktok" }, persona: "deadpan_observer" }));
    writeFileSync(join(bd, "treatment.json"), JSON.stringify({ core_image: "a thumb on a pad", rhythm: "stop-start", never_show: ["neon studio"], motifs: [] }));
    const b = readRun(out, "01-ep-133/2026-11-28T12-56-27-s1").branches[0];
    expect(b.persona).toBe("Deadpan observer");
    expect(b.treatment).toMatchObject({ coreImage: "a thumb on a pad", rhythm: "stop-start", neverShow: ["neon studio"] });
  });
});

describe("ui data: reference sheet and hero frame", () => {
  test("a branch exposes its hero frame and the run exposes the product sheet", () => {
    const { out, run } = fixture();
    mkdirSync(join(run, "branches", "1-ugc", "board"), { recursive: true });
    writeFileSync(join(run, "branches", "1-ugc", "board", "hero.png"), "png");
    mkdirSync(join(run, "refs"), { recursive: true });
    writeFileSync(join(run, "refs", "product_sheet.png"), "png");
    const r = readRun(out, "01-ep-133/2026-11-28T12-56-27-s1");
    expect(r.branches[0].hero).toBe("01-ep-133/2026-11-28T12-56-27-s1/branches/1-ugc/board/hero.png");
    expect(r.productSheet).toBe("01-ep-133/2026-11-28T12-56-27-s1/refs/product_sheet.png");
  });

  test("without them, both are absent", () => {
    const { out } = fixture();
    const r = readRun(out, "01-ep-133/2026-11-28T12-56-27-s1");
    expect(r.branches[0].hero).toBeUndefined();
    expect(r.productSheet).toBeUndefined();
  });
});
