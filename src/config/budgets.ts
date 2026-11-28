/** Time budgets, concurrency limits and judging thresholds (spec §6, §8, §9, §11). */

export const BUDGETS = {
  research: 120_000,
  concepts: 90_000,
  script: 60_000,
  storyboard: 150_000,
  animatic: 30_000,
  production: 240_000,
  edit: 30_000,
  review: 60_000,
} as const;

export type BudgetKey = keyof typeof BUDGETS;
export type Budgets = Readonly<Partial<Record<BudgetKey, number>>>;

export const RUN_TARGET_MS = 720_000;
export const RUN_HARD_CAP_MS = 900_000;

/** Shared across every brief in a batch. */
export const LIMITS = { fal: 8, llm: 6, render: 2 } as const;

export const THRESHOLDS = {
  /** A judge result passes when there are no hard fails and every criterion is at least this. */
  pass: 4,
  /** Concepts below this panel mean are never selected… */
  floor: 3.5,
  /** …until the floor is relaxed once, to this. */
  floorRelaxed: 3.0,
  /** Cross-storyboard similarity at or above this triggers a restyle. */
  similarity: 4,
  wQuality: 0.5,
  wDifference: 0.5,
} as const;
