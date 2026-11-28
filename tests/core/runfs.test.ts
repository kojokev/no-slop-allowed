import { describe, expect, test } from "vitest";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { readJson, runPaths, writeJson } from "../../src/core/runfs";

const Schema = z.object({ a: z.number() });

describe("runfs", () => {
  test("writeJson then readJson round-trips a valid value", async () => {
    const dir = mkdtempSync(join(tmpdir(), "rfs-"));
    const p = join(dir, "x.json");
    await writeJson(p, Schema, { a: 1 });
    expect(await readJson(p, Schema)).toEqual({ a: 1 });
  });

  test("readJson returns undefined for a file that fails the schema", async () => {
    const dir = mkdtempSync(join(tmpdir(), "rfs-"));
    const p = join(dir, "bad.json");
    writeFileSync(p, JSON.stringify({ a: "not a number" }));
    expect(await readJson(p, Schema)).toBeUndefined();
  });

  test("readJson returns undefined for a missing file", async () => {
    expect(await readJson("/nonexistent/x.json", Schema)).toBeUndefined();
  });

  test("writeJson refuses an invalid value", async () => {
    const dir = mkdtempSync(join(tmpdir(), "rfs-"));
    await expect(writeJson(join(dir, "y.json"), Schema, { a: "no" } as never)).rejects.toThrow();
  });

  test("runPaths builds branch and work paths under the run root", () => {
    const p = runPaths("/tmp/run1");
    expect(p.work).toBe("/tmp/run1/work");
    expect(p.branch(2, "pads")).toBe("/tmp/run1/branches/2-pads");
    expect(p.videos).toBe("/tmp/run1/videos");
    expect(p.file("dossier.json")).toBe("/tmp/run1/dossier.json");
  });
});
