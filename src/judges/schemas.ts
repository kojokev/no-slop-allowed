import { z } from "zod";
import { RUBRICS, type Stage } from "./rubrics";

const Score = z.object({ score: z.number().min(1).max(5), reason: z.string() });

/**
 * A judgment whose criteria are explicit, required keys. A free-form record lets the model return
 * `scores: {}`; naming each criterion makes it score every one.
 */
export function judgmentSchema(criteria: readonly string[]) {
  return z.object({
    scores: z.object(Object.fromEntries(criteria.map((c) => [c, Score])) as Record<string, typeof Score>),
    hardFails: z.array(z.string()),
    fixes: z.array(z.string()),
  });
}

export function judgmentFor(stage: Stage) {
  return judgmentSchema(RUBRICS[stage].criteria.map((c) => c.id));
}

/** Loose shape for stored results (any criteria). */
export const Judgment = z.object({
  scores: z.record(z.string(), Score),
  hardFails: z.array(z.string()),
  fixes: z.array(z.string()),
});
export type Judgment = z.infer<typeof Judgment>;
