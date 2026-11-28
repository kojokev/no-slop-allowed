import { fal } from "@fal-ai/client";
import { type Cache, createCache, stableHash } from "../core/cache";
import { createLimiter, type Limiter } from "../core/limit";
import type { StepCtx } from "./types";

/** Shared across every brief in the process (spec §11 concurrency). Limits come from config via setFalLimit. */
const state = {
  cache: createCache(process.env.NSA_CACHE_DIR ?? ".cache") as Cache,
  limit: createLimiter(8) as Limiter,
  backoffMs: [2000, 8000] as number[],
};

export function setFalLimit(n: number): void {
  state.limit = createLimiter(n);
}

export function setFalCache(cache: Cache): void {
  state.cache = cache;
}

export function setFalBackoff(ms: number[]): void {
  state.backoffMs = ms;
}

/** Backoff before retry number `attempt` (0-based); the last entry repeats. */
export function backoffMs(attempt: number): number {
  return state.backoffMs[Math.min(attempt, state.backoffMs.length - 1)] ?? 1000;
}

export function falLimiter() {
  return state.limit;
}

export function falCache() {
  return state.cache;
}

class TimeoutError extends Error {
  constructor(ms: number) {
    super(`timed out after ${ms}ms`);
    this.name = "TimeoutError";
  }
}

/** 429, 5xx, timeouts and network errors (no status) are worth retrying; other 4xx are not. */
export function isRetryable(err: unknown): boolean {
  if (err instanceof TimeoutError) return true;
  const status = (err as { status?: number })?.status;
  return status === undefined || status === 429 || status >= 500;
}

export function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new TimeoutError(ms)), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type FalOpts = { timeoutMs?: number; retries?: number; salt?: string; cache?: boolean; minTimeoutMs?: number };

/** A call never waits past the run's hard cap (but always gets at least minTimeoutMs). */
export function deadlineMs(ctx: StepCtx, timeoutMs: number, minTimeoutMs = 15_000): number {
  return Math.max(minTimeoutMs, Math.min(timeoutMs, ctx.clock.remaining()));
}

/**
 * One fal queue call: cached by (endpoint, input, seed, salt), limited, retried with backoff, traced.
 * `salt` separates calls whose inputs are identical but should differ (e.g. two candidates of one shot).
 */
export async function falCall<T>(endpoint: string, input: Record<string, unknown>, ctx: StepCtx, opts: FalOpts = {}): Promise<T> {
  const { timeoutMs = 300_000, retries = 2, salt = "", cache = true, minTimeoutMs = 15_000 } = opts;
  const key = stableHash({ endpoint, input, seed: ctx.seed, salt });
  if (cache) {
    const hit = await state.cache.get<T>(key);
    if (hit !== undefined) return ctx.step.call(`fal:${endpoint}`, { input, cached: true }, async () => hit);
  }
  return ctx.step.call(`fal:${endpoint}`, { input }, async () => {
    let lastErr: unknown;
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        let requestId: string | undefined;
        const res = await state.limit(() =>
          withTimeout(
            fal.subscribe(endpoint, { input, logs: false, onEnqueue: (id: string) => void (requestId = id) }),
            deadlineMs(ctx, timeoutMs, minTimeoutMs),
          ).catch((e) => {
            // A timed-out job still holds an account slot at fal: cancel it.
            if (e instanceof TimeoutError && requestId) void (fal as { queue?: { cancel?: (e: string, o: { requestId: string }) => Promise<unknown> } }).queue?.cancel?.(endpoint, { requestId })?.catch(() => undefined);
            throw e;
          }),
        );
        const data = (res as { data: T }).data;
        if (cache) await state.cache.set(key, data);
        return data;
      } catch (err) {
        lastErr = err;
        if (!isRetryable(err) || attempt === retries || ctx.clock.remaining() < minTimeoutMs) break;
        await sleep(state.backoffMs[Math.min(attempt, state.backoffMs.length - 1)] ?? 1000);
      }
    }
    throw lastErr;
  });
}
