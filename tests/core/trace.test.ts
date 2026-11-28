import { describe, expect, test } from "vitest";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Tracer } from "../../src/core/trace";

function newRunDir() {
  return mkdtempSync(join(tmpdir(), "run-"));
}

describe("Tracer", () => {
  test("records a step with its tool call and writes traces.json on finish", async () => {
    const dir = newRunDir();
    const tracer = new Tracer(dir, { brief: "briefs/x.md", run_id: "r1", config: { count: 1, seed: 7 } });
    const step = tracer.step("S1.research", { stage: "shared", model: "anthropic/claude-opus-5.5" });
    const result = await step.call("llm.json", { k: 1 }, async () => ({ ok: 1 }));
    step.set({ outputs: { n: 1 }, decision: "pass" });
    step.end();
    await tracer.finish({ output_videos: [], output_video: null });

    expect(result).toEqual({ ok: 1 });
    const trace = JSON.parse(readFileSync(join(dir, "traces.json"), "utf8"));
    expect(trace.brief).toBe("briefs/x.md");
    expect(trace.run_id).toBe("r1");
    expect(trace.steps[0].name).toBe("S1.research");
    expect(trace.steps[0].stage).toBe("shared");
    expect(trace.steps[0].tool_calls[0].tool).toBe("llm.json");
    expect(trace.steps[0].tool_calls[0].result).toEqual({ ok: 1 });
    expect(trace.steps[0].duration_ms).toBeGreaterThanOrEqual(0);
    expect(trace.steps[0].decision).toBe("pass");
    expect(typeof trace.started_at).toBe("string");
    expect(typeof trace.finished_at).toBe("string");
  });

  test("never writes the fal key into the trace", async () => {
    const dir = newRunDir();
    const tracer = new Tracer(dir, { brief: "b", run_id: "r", config: {} });
    const step = tracer.step("x", { stage: "shared" });
    await step.call("fal", { headers: { Authorization: "Key fal_sk_abc:def" } }, async () => "ok");
    step.end();
    await tracer.finish({ output_videos: [], output_video: null });
    const raw = readFileSync(join(dir, "traces.json"), "utf8");
    expect(raw).not.toMatch(/fal_sk_|Key /);
  });

  test("records a thrown tool call as an error and rethrows", async () => {
    const dir = newRunDir();
    const tracer = new Tracer(dir, { brief: "b", run_id: "r", config: {} });
    const step = tracer.step("x", { stage: "branch", branch: 2, attempt: 1 });
    await expect(step.call("clip", {}, async () => { throw new Error("boom"); })).rejects.toThrow("boom");
    step.end();
    await tracer.finish({ output_videos: [], output_video: null });
    const trace = JSON.parse(readFileSync(join(dir, "traces.json"), "utf8"));
    expect(trace.steps[0].branch).toBe(2);
    expect(trace.steps[0].tool_calls[0].result).toEqual({ error: "boom" });
  });
});

describe("Tracer write ordering", () => {
  test("a step ending after finish never erases finished_at", async () => {
    const dir = newRunDir();
    const tracer = new Tracer(dir, { brief: "b", run_id: "r", config: {} });
    const late = tracer.step("late", { stage: "branch", branch: 1 });
    await tracer.finish({ output_videos: [1], output_video: "v.mp4" });
    late.end();
    await new Promise((r) => setTimeout(r, 1300));
    const trace = JSON.parse(readFileSync(join(dir, "traces.json"), "utf8"));
    expect(trace.finished_at).not.toBeNull();
    expect(trace.output_video).toBe("v.mp4");
  });
});

describe("Tracer live status", () => {
  test("a step is running until it ends, and an in-flight tool call is visible before it returns", async () => {
    const dir = newRunDir();
    const tracer = new Tracer(dir, { brief: "b", run_id: "r", config: {} });
    const step = tracer.step("B2.storyboard", { stage: "branch", branch: 1 });
    let release!: () => void;
    const pending = step.call("fal:seedream", { p: 1 }, () => new Promise<string>((r) => (release = () => r("ok"))));
    await new Promise((r) => setTimeout(r, 1300));
    const mid = JSON.parse(readFileSync(join(dir, "traces.json"), "utf8"));
    expect(mid.steps[0].status).toBe("running");
    expect(mid.steps[0].tool_calls[0].status).toBe("running");
    expect(typeof mid.steps[0].tool_calls[0].started_at).toBe("string");
    release();
    await pending;
    step.end();
    await tracer.finish({ output_videos: [], output_video: null });
    const end = JSON.parse(readFileSync(join(dir, "traces.json"), "utf8"));
    expect(end.steps[0].status).toBe("done");
    expect(typeof end.steps[0].ended_at).toBe("string");
    expect(end.steps[0].tool_calls[0].status).toBe("done");
  });
});
