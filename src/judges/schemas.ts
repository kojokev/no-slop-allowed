import { z } from "zod";

/** What a judge model returns for one item: per-criterion scores, hard fails, actionable fixes. */
export const Judgment = z.object({
  scores: z.record(z.string(), z.object({ score: z.number().min(1).max(5), reason: z.string() })),
  hardFails: z.array(z.string()),
  fixes: z.array(z.string()),
});
export type Judgment = z.infer<typeof Judgment>;
