import { describe, expect, test } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { appendHistory, bumpStyleCounts, readHistory, readStyleCounts } from "../src/history/history";

const tags = { angle: "a1", format: "tiktok", style: "ugc", structure: "demo", tone: "playful", audio: "vo_led", modality: "ai_video" } as const;

describe("history", () => {
  test("reading a brief with no history gives an empty list", async () => {
    expect(await readHistory("nope", mkdtempSync(join(tmpdir(), "h-")))).toEqual([]);
  });

  test("two concurrent appends both persist", async () => {
    const dir = mkdtempSync(join(tmpdir(), "h-"));
    await Promise.all([
      appendHistory("ep", { runId: "r1", at: "t1", concepts: [{ idea: "one", tags }] }, dir),
      appendHistory("ep", { runId: "r2", at: "t2", concepts: [{ idea: "two", tags }] }, dir),
    ]);
    const runs = await readHistory("ep", dir);
    expect(runs.map((r) => r.runId).sort()).toEqual(["r1", "r2"]);
  });

  test("style counts accumulate across bumps", async () => {
    const dir = mkdtempSync(join(tmpdir(), "h-"));
    await bumpStyleCounts(["ugc", "cinematic"], dir);
    await bumpStyleCounts(["ugc"], dir);
    const counts = await readStyleCounts(dir);
    expect(counts.ugc).toBe(2);
    expect(counts.cinematic).toBe(1);
    expect(counts.documentary ?? 0).toBe(0);
  });
});
