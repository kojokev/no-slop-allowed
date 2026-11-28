import type { BudgetKey, Budgets } from "../config/budgets";

type ClockOpts = {
  budgets: Budgets;
  targetMs: number;
  hardCapMs: number;
  now?: () => number;
};

/**
 * Tracks the run against its step budgets (spec §6 "Run clock").
 * A step should fall back when its own budget is spent, or when the run is so far
 * along that the steps not yet started can no longer fit before the hard cap.
 */
export class RunClock {
  readonly budgets: Budgets;
  readonly targetMs: number;
  readonly hardCapMs: number;
  private readonly now: () => number;
  private readonly start: number;
  private readonly stepStarts: Map<BudgetKey, number>;

  constructor(opts: ClockOpts, inherited?: { start: number; stepStarts: Map<BudgetKey, number> }) {
    this.budgets = opts.budgets;
    this.targetMs = opts.targetMs;
    this.hardCapMs = opts.hardCapMs;
    this.now = opts.now ?? Date.now;
    this.start = inherited?.start ?? this.now();
    this.stepStarts = new Map(inherited?.stepStarts ?? []);
  }

  /** Same run start and steps-so-far, but its own step timers: one per branch. */
  fork(): RunClock {
    return new RunClock(
      { budgets: this.budgets, targetMs: this.targetMs, hardCapMs: this.hardCapMs, now: this.now },
      { start: this.start, stepStarts: this.stepStarts },
    );
  }

  elapsed(): number {
    return this.now() - this.start;
  }

  startStep(key: BudgetKey): void {
    this.stepStarts.set(key, this.now());
  }

  /** Starts a budget the first time only (several steps can share one budget, e.g. S2–S4 share "concepts"). */
  ensureStarted(key: BudgetKey): void {
    if (!this.stepStarts.has(key)) this.startStep(key);
  }

  /** Milliseconds left before the hard cap (negative once past it). */
  remaining(): number {
    return this.hardCapMs - this.elapsed();
  }

  stepRemaining(key: BudgetKey): number {
    const budget = this.budgets[key] ?? 0;
    const started = this.stepStarts.get(key);
    return started === undefined ? budget : budget - (this.now() - started);
  }

  shouldFallback(key: BudgetKey): boolean {
    if (this.pastHardCap()) return true;
    if (this.stepStarts.has(key) && this.stepRemaining(key) <= 0) return true;
    const unstarted = (Object.keys(this.budgets) as BudgetKey[])
      .filter((k) => !this.stepStarts.has(k))
      .reduce((sum, k) => sum + (this.budgets[k] ?? 0), 0);
    return this.elapsed() > this.hardCapMs - unstarted;
  }

  pastHardCap(): boolean {
    return this.elapsed() > this.hardCapMs;
  }
}
