import { describe, expect, test } from "vitest";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadConfig } from "../src/config";

function overrideFile(obj: unknown) {
  const p = join(mkdtempSync(join(tmpdir(), "cfg-")), "o.json");
  writeFileSync(p, JSON.stringify(obj));
  return p;
}

describe("loadConfig", () => {
  test("base config routes clips to Kling and the main LLM to Claude Opus 5.5", () => {
    const c = loadConfig();
    expect(c.models.clip.primary.endpoint).toBe("kling/v4/image-to-video");
    expect(c.models.llm.main).toBe("anthropic/claude-opus-5.5");
    expect(c.models.llm.judge).toBe("anthropic/claude-sonnet-5.5");
    expect(c.budgets.production).toBe(240_000);
    expect(c.thresholds.pass).toBe(4);
  });

  test("the dev profile swaps expensive models and leaves budgets alone", () => {
    const c = loadConfig({ profile: "dev" });
    expect(c.models.clip.primary.endpoint).toBe("google/gemini-omni-flash/v1.2/image-to-video");
    expect(c.models.llm.video).toBe("google/gemini-3.8-flash");
    expect(c.budgets.production).toBe(240_000);
  });

  test("an override file changes one key and keeps its siblings", () => {
    const c = loadConfig({ overridePath: overrideFile({ loops: { stillCandidates: 4 } }) });
    expect(c.loops.stillCandidates).toBe(4);
    expect(c.loops.scriptRevisions).toBe(2);
  });

  test("override params merge into a model role", () => {
    const c = loadConfig({ overridePath: overrideFile({ models: { clip: { primary: { params: { resolution: "4k" } } } } }) });
    expect(c.models.clip.primary.params.resolution).toBe("4k");
    expect(c.models.clip.primary.endpoint).toBe("kling/v4/image-to-video");
  });

  test("arrays in an override replace the base array", () => {
    const c = loadConfig({ overridePath: overrideFile({ loops: { clipAttempts: ["alternate"] } }) });
    expect(c.loops.clipAttempts).toEqual(["alternate"]);
  });

  test("an invalid override is rejected with the offending path", () => {
    expect(() => loadConfig({ overridePath: overrideFile({ loops: { stillCandidates: "four" } }) })).toThrow(/stillCandidates/);
  });

  test("an unknown profile is rejected", () => {
    expect(() => loadConfig({ profile: "nope" })).toThrow(/profile/);
  });
});
