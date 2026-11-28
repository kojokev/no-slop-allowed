/** Several briefs in parallel; concurrency limits are process-wide so briefs share them (spec §11). */
import type { Summary } from "../core/types";
import { type RunOpts, runBrief } from "./run";

export type BatchResult = { brief: string; summary?: Summary; error?: string; seconds: number };

export async function runBatch(briefs: string[], o: Omit<RunOpts, "resume">): Promise<BatchResult[]> {
  return Promise.all(
    briefs.map(async (brief, i) => {
      const t0 = Date.now();
      try {
        const summary = await runBrief(brief, { ...o, seed: o.seed !== undefined ? o.seed + i : undefined });
        return { brief, summary, seconds: (Date.now() - t0) / 1000 };
      } catch (err) {
        return { brief, error: err instanceof Error ? (err.stack ?? err.message) : String(err), seconds: (Date.now() - t0) / 1000 };
      }
    }),
  );
}
