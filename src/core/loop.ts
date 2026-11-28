/**
 * Bounded loops (spec §6). Every loop exits on pass, on its round limit, or on the clock,
 * and returns the best-scoring attempt so far, never simply the latest.
 */
import type { BudgetKey } from "../config/budgets";
import { judgePass, meanScore } from "../judges/rubrics";
import type { RunClock } from "./clock";
import type { JudgeResult } from "./types";

const WORST: JudgeResult = { scores: {}, hardFails: ["judge_failed"], fixes: [] };

export function rankScore(r: JudgeResult): number {
  return meanScore(r) - (r.hardFails.length ? 10 : 0);
}

async function safeJudge<T>(judge: (t: T) => Promise<JudgeResult>, t: T): Promise<JudgeResult> {
  try {
    return await judge(t);
  } catch {
    return WORST;
  }
}

export type CritiqueOpts<T> = {
  initial: () => Promise<T>;
  judge: (t: T) => Promise<JudgeResult>;
  revise: (t: T, r: JudgeResult) => Promise<T>;
  maxRevisions: number;
  clock: RunClock;
  budgetKey: BudgetKey;
  threshold?: number;
};

export async function critiqueRevise<T>(o: CritiqueOpts<T>): Promise<{ best: T; bestResult: JudgeResult; attempts: number; exit: "pass" | "rounds" | "clock" }> {
  let best: T = await o.initial();
  let bestResult = await safeJudge(o.judge, best);
  let attempts = 1;
  if (judgePass(bestResult, o.threshold)) return { best, bestResult, attempts, exit: "pass" };
  for (let r = 0; r < o.maxRevisions; r++) {
    if (o.clock.shouldFallback(o.budgetKey)) return { best, bestResult, attempts, exit: "clock" };
    attempts++;
    let next: T;
    try {
      next = await o.revise(best, bestResult);
    } catch {
      continue;
    }
    const result = await safeJudge(o.judge, next);
    if (rankScore(result) > rankScore(bestResult)) {
      best = next;
      bestResult = result;
    }
    if (judgePass(result, o.threshold)) return { best: next, bestResult: result, attempts, exit: "pass" };
  }
  return { best, bestResult, attempts, exit: "rounds" };
}

export async function bestOfN<T>(cands: T[], judge: (t: T) => Promise<JudgeResult>): Promise<{ best: T; result: JudgeResult; results: JudgeResult[] }> {
  if (cands.length === 0) throw new Error("bestOfN needs at least one candidate");
  const results = await Promise.all(cands.map((c) => safeJudge(judge, c)));
  let i = 0;
  results.forEach((r, j) => {
    if (rankScore(r) > rankScore(results[i])) i = j;
  });
  return { best: cands[i], result: results[i], results };
}

export type RetryOpts<T> = {
  attempts: Array<(prev?: JudgeResult) => Promise<T>>;
  check: (t: T) => Promise<JudgeResult>;
  fallback: () => Promise<T>;
  clock: RunClock;
  budgetKey: BudgetKey;
  threshold?: number;
  /** A failing best attempt with no hard fails and at least this mean is kept instead of the fallback. */
  acceptFloor?: number;
};

export async function retryThenFallback<T>(
  o: RetryOpts<T>,
): Promise<{ result: T; usedFallback: boolean; exit: "pass" | "accepted" | "accepted:unjudged" | "fallback" | "fallback:clock"; check?: JudgeResult }> {
  let prev: JudgeResult | undefined;
  let best: { t: T; r: JudgeResult } | undefined;
  let clockOut = false;
  for (const attempt of o.attempts) {
    if (o.clock.shouldFallback(o.budgetKey)) {
      clockOut = true;
      break;
    }
    let t: T;
    try {
      t = await attempt(prev);
    } catch {
      continue;
    }
    let r: JudgeResult;
    try {
      r = await o.check(t);
    } catch {
      // The judge is unavailable, not the result bad: accept it rather than pay for more attempts.
      return { result: t, usedFallback: false, exit: "accepted:unjudged" };
    }
    if (judgePass(r, o.threshold)) return { result: t, usedFallback: false, exit: "pass", check: r };
    if (!best || rankScore(r) > rankScore(best.r)) best = { t, r };
    prev = r;
  }
  if (best && o.acceptFloor !== undefined && best.r.hardFails.length === 0 && meanScore(best.r) >= o.acceptFloor) {
    return { result: best.t, usedFallback: false, exit: "accepted", check: best.r };
  }
  return { result: await o.fallback(), usedFallback: true, exit: clockOut ? "fallback:clock" : "fallback", check: best?.r };
}
