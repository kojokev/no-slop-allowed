import { describe, expect, test } from "vitest";
import { antiSlopBlock, ANTI_SLOP } from "../src/prompts/common";
import { judgePass, meanScore, RUBRICS } from "../src/judges/rubrics";

const r = (scores: Record<string, number>, hardFails: string[] = []) => ({
  scores: Object.fromEntries(Object.entries(scores).map(([k, score]) => [k, { score, reason: "" }])),
  hardFails,
  fixes: [],
});

describe("judgePass", () => {
  test("passes when every score is at least the threshold and nothing hard-failed", () => {
    expect(judgePass(r({ a: 4, b: 5 }))).toBe(true);
  });
  test("fails on any score below the threshold", () => {
    expect(judgePass(r({ a: 3, b: 5 }))).toBe(false);
  });
  test("fails on a hard fail even with top scores", () => {
    expect(judgePass(r({ a: 5 }, ["logo_swap"]))).toBe(false);
  });
  test("respects a configured threshold", () => {
    expect(judgePass(r({ a: 4 }), 4.5)).toBe(false);
  });
  test("an empty score set does not pass", () => {
    expect(judgePass(r({}))).toBe(false);
  });
});

describe("meanScore", () => {
  test("averages criterion scores", () => {
    expect(meanScore(r({ a: 3, b: 5 }))).toBe(4);
  });
});

describe("RUBRICS", () => {
  test("every stage has criteria with 2 and 5 anchors and the shared hard fails", () => {
    for (const stage of ["angle", "concept", "script", "frame", "board", "clip", "final"] as const) {
      const rubric = RUBRICS[stage];
      expect(rubric.criteria.length).toBeGreaterThan(1);
      for (const c of rubric.criteria) {
        expect(c.two.length).toBeGreaterThan(10);
        expect(c.five.length).toBeGreaterThan(10);
      }
      expect(rubric.hardFails).toContain("logo_swap");
      expect(rubric.hardFails).toContain("anti_slop");
    }
  });
});

describe("anti-slop", () => {
  test("the block lists banned visuals and copy", () => {
    expect(ANTI_SLOP.visuals.length).toBeGreaterThan(3);
    expect(ANTI_SLOP.copy).toContain("unlock");
    const block = antiSlopBlock();
    for (const w of ANTI_SLOP.copy) expect(block).toContain(w);
  });
});

describe("judgmentFor", () => {
  test("names every rubric criterion as a required key so the model must score each one", async () => {
    const { judgmentFor } = await import("../src/judges/schemas");
    const { jsonSchemaFor } = await import("../src/providers/llm");
    const json = jsonSchemaFor(judgmentFor("script")) as { properties: { scores: { properties: Record<string, unknown>; required: string[] } } };
    const keys = RUBRICS.script.criteria.map((c) => c.id);
    expect(Object.keys(json.properties.scores.properties).sort()).toEqual([...keys].sort());
    expect([...json.properties.scores.required].sort()).toEqual([...keys].sort());
  });

  test("rejects a judgment that leaves a criterion out", async () => {
    const { judgmentFor } = await import("../src/judges/schemas");
    const partial = { scores: { hook: { score: 4, reason: "" } }, hardFails: [], fixes: [] };
    expect(judgmentFor("script").safeParse(partial).success).toBe(false);
  });

  test("accepts custom criteria lists", async () => {
    const { judgmentSchema } = await import("../src/judges/schemas");
    const ok = judgmentSchema(["product_fidelity"]).safeParse({ scores: { product_fidelity: { score: 5, reason: "same" } }, hardFails: [], fixes: [] });
    expect(ok.success).toBe(true);
  });
});
