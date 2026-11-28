import { describe, expect, test } from "vitest";
import { RunClock } from "../../src/core/clock";

function fakeNow(start = 0) {
  let t = start;
  return { now: () => t, advance: (ms: number) => (t += ms) };
}

describe("RunClock", () => {
  const budgets = { research: 100, concepts: 100 } as const;

  test("a step is not over budget before its budget is spent", () => {
    const f = fakeNow();
    const clock = new RunClock({ budgets, targetMs: 200, hardCapMs: 300, now: f.now });
    clock.startStep("research");
    f.advance(50);
    expect(clock.shouldFallback("research")).toBe(false);
  });

  test("a step falls back once its own budget is spent", () => {
    const f = fakeNow();
    const clock = new RunClock({ budgets, targetMs: 200, hardCapMs: 300, now: f.now });
    clock.startStep("research");
    f.advance(150);
    expect(clock.shouldFallback("research")).toBe(true);
  });

  test("an unstarted step falls back when the run is behind the hard cap", () => {
    const f = fakeNow();
    const clock = new RunClock({ budgets, targetMs: 200, hardCapMs: 300, now: f.now });
    clock.startStep("research");
    f.advance(250);
    // remaining unstarted budget is 100 (concepts); 250 > 300 - 100
    expect(clock.shouldFallback("concepts")).toBe(true);
  });

  test("an unstarted step does not fall back when the run is on time", () => {
    const f = fakeNow();
    const clock = new RunClock({ budgets, targetMs: 200, hardCapMs: 300, now: f.now });
    clock.startStep("research");
    f.advance(90);
    expect(clock.shouldFallback("concepts")).toBe(false);
  });

  test("pastHardCap and elapsed track the run", () => {
    const f = fakeNow();
    const clock = new RunClock({ budgets, targetMs: 200, hardCapMs: 300, now: f.now });
    f.advance(301);
    expect(clock.elapsed()).toBe(301);
    expect(clock.pastHardCap()).toBe(true);
  });

  test("stepRemaining counts down from the step budget", () => {
    const f = fakeNow();
    const clock = new RunClock({ budgets, targetMs: 200, hardCapMs: 300, now: f.now });
    clock.startStep("concepts");
    f.advance(30);
    expect(clock.stepRemaining("concepts")).toBe(70);
  });
});

describe("RunClock.fork", () => {
  test("a fork shares the run start but times its own steps", () => {
    let t = 0;
    const clock = new RunClock({ budgets: { research: 100, script: 100 }, targetMs: 200, hardCapMs: 300, now: () => t });
    clock.startStep("research");
    t = 50;
    const a = clock.fork();
    const b = clock.fork();
    a.startStep("script");
    t = 120;
    expect(a.stepRemaining("script")).toBe(30);
    expect(b.stepRemaining("script")).toBe(100);
    expect(b.elapsed()).toBe(120);
  });
});

describe("RunClock deadline helpers", () => {
  test("remaining counts down to the hard cap", () => {
    let t = 0;
    const c = new RunClock({ budgets: { research: 100 }, targetMs: 200, hardCapMs: 300, now: () => t });
    t = 120;
    expect(c.remaining()).toBe(180);
  });

  test("ensureStarted starts a step budget only once", () => {
    let t = 0;
    const c = new RunClock({ budgets: { concepts: 100 }, targetMs: 200, hardCapMs: 300, now: () => t });
    c.ensureStarted("concepts");
    t = 60;
    c.ensureStarted("concepts");
    expect(c.stepRemaining("concepts")).toBe(40);
  });
});
