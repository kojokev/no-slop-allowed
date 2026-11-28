import { describe, expect, test } from "vitest";
import { loadConfig } from "../../src/config";
import { RunClock } from "../../src/core/clock";
import { bestOfN, critiqueRevise, rankScore, retryThenFallback } from "../../src/core/loop";

const jr = (score: number, hardFails: string[] = []) => ({ scores: { a: { score, reason: "" }, b: { score, reason: "" } }, hardFails, fixes: [`fix@${score}`] });
const clock = () => new RunClock({ budgets: loadConfig().budgets, targetMs: 1e9, hardCapMs: 1e9 });
const behind = () => {
  let t = 0;
  const c = new RunClock({ budgets: { script: 10 }, targetMs: 10, hardCapMs: 10, now: () => t });
  c.startStep("script");
  t = 100;
  return c;
};

describe("rankScore", () => {
  test("a hard fail ranks below any clean result", () => {
    expect(rankScore(jr(5, ["logo_swap"]))).toBeLessThan(rankScore(jr(1)));
  });
});

describe("critiqueRevise", () => {
  test("stops as soon as a revision passes", async () => {
    const scores = [3, 4.5];
    let revisions = 0;
    const out = await critiqueRevise({
      initial: async () => "v0",
      judge: async () => jr(scores.shift()!),
      revise: async () => `v${++revisions}`,
      maxRevisions: 2,
      clock: clock(),
      budgetKey: "script",
    });
    expect(out.exit).toBe("pass");
    expect(out.attempts).toBe(2);
    expect(out.best).toBe("v1");
  });

  test("keeps the best attempt, not the last, when rounds run out", async () => {
    const scores = [3.8, 3.2, 3.5];
    let i = 0;
    const out = await critiqueRevise({
      initial: async () => "v0",
      judge: async () => jr(scores.shift()!),
      revise: async () => `v${++i}`,
      maxRevisions: 2,
      clock: clock(),
      budgetKey: "script",
    });
    expect(out.exit).toBe("rounds");
    expect(out.attempts).toBe(3);
    expect(out.best).toBe("v0");
  });

  test("makes no revision when the clock says fall back", async () => {
    let revised = 0;
    const out = await critiqueRevise({
      initial: async () => "v0",
      judge: async () => jr(3),
      revise: async () => `v${++revised}`,
      maxRevisions: 2,
      clock: behind(),
      budgetKey: "script",
    });
    expect(revised).toBe(0);
    expect(out.exit).toBe("clock");
  });

  test("a revision that throws counts as a failed attempt", async () => {
    const out = await critiqueRevise({
      initial: async () => "v0",
      judge: async () => jr(3),
      revise: async () => {
        throw new Error("llm down");
      },
      maxRevisions: 1,
      clock: clock(),
      budgetKey: "script",
    });
    expect(out.best).toBe("v0");
    expect(out.exit).toBe("rounds");
  });
});

describe("bestOfN", () => {
  test("picks the highest-ranked candidate", async () => {
    const scores: Record<string, number> = { x: 3, y: 4.5, z: 4 };
    const out = await bestOfN(["x", "y", "z"], async (c) => jr(scores[c]));
    expect(out.best).toBe("y");
    expect(out.results).toHaveLength(3);
  });
});

describe("retryThenFallback", () => {
  test("two throwing attempts give the fallback", async () => {
    const out = await retryThenFallback({
      attempts: [async () => { throw new Error("a"); }, async () => { throw new Error("b"); }],
      check: async () => jr(5),
      fallback: async () => "still",
      clock: clock(),
      budgetKey: "production",
    });
    expect(out).toMatchObject({ result: "still", usedFallback: true });
  });

  test("the first passing attempt wins and the previous check is passed to the next attempt", async () => {
    const seen: unknown[] = [];
    const checks = [jr(2), jr(4.5)];
    const out = await retryThenFallback({
      attempts: [async () => "clip1", async (prev) => { seen.push(prev); return "clip2"; }],
      check: async () => checks.shift()!,
      fallback: async () => "still",
      clock: clock(),
      budgetKey: "production",
    });
    expect(out).toMatchObject({ result: "clip2", usedFallback: false, exit: "pass" });
    expect((seen[0] as { fixes: string[] }).fixes).toEqual(["fix@2"]);
  });

  test("a failing but acceptable best attempt is kept over the fallback when acceptFloor allows", async () => {
    const out = await retryThenFallback({
      attempts: [async () => "ok-ish"],
      check: async () => jr(3.8),
      fallback: async () => "still",
      clock: clock(),
      budgetKey: "production",
      acceptFloor: 3.5,
    });
    expect(out).toMatchObject({ result: "ok-ish", usedFallback: false, exit: "accepted" });
  });
});

describe("retryThenFallback when the judge is unavailable", () => {
  test("accepts the first result unjudged instead of paying for more attempts", async () => {
    let attempts = 0;
    const out = await retryThenFallback({
      attempts: [async () => `clip${++attempts}`, async () => `clip${++attempts}`],
      check: async () => {
        throw new Error("gemini down");
      },
      fallback: async () => "still",
      clock: clock(),
      budgetKey: "production",
    });
    expect(out).toMatchObject({ result: "clip1", usedFallback: false, exit: "accepted:unjudged" });
    expect(attempts).toBe(1);
  });
});
