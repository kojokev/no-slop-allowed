import type { Config } from "./index";

/** Step names that carry a time budget (values live in config/harness.json → budgets). */
export type BudgetKey = keyof Config["budgets"];
export type Budgets = Readonly<Partial<Record<BudgetKey, number>>>;
