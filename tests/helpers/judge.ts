import { RUBRICS, type Stage } from "../../src/judges/rubrics";

/** A judgment scoring every criterion of a stage (what the strict per-stage schema requires). */
export const fullJudgment = (stage: Stage, score: number, hardFails: string[] = [], fixes: string[] = []) => ({
  scores: Object.fromEntries(RUBRICS[stage].criteria.map((c) => [c.id, { score, reason: "" }])),
  hardFails,
  fixes,
});
