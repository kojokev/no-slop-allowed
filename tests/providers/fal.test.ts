import { beforeEach, describe, expect, test, vi } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const { subscribe } = vi.hoisted(() => ({ subscribe: vi.fn() }));
vi.mock("@fal-ai/client", () => ({ fal: { subscribe, config: vi.fn(), storage: { upload: vi.fn() } } }));

import { falCall, setFalBackoff, setFalCache } from "../../src/providers/fal";
import { createCache } from "../../src/core/cache";
import { testCtx } from "../helpers/ctx";

const httpError = (status: number) => Object.assign(new Error(`HTTP ${status}`), { status });

beforeEach(() => {
  subscribe.mockReset();
  setFalCache(createCache(mkdtempSync(join(tmpdir(), "c-"))));
  setFalBackoff([1, 1]);
});

describe("falCall", () => {
  test("retries a 503 and returns the data", async () => {
    subscribe.mockRejectedValueOnce(httpError(503)).mockResolvedValueOnce({ data: { ok: true } });
    expect(await falCall("m/x", { p: 1 }, testCtx())).toEqual({ ok: true });
    expect(subscribe).toHaveBeenCalledTimes(2);
  });

  test("rejects after three failures", async () => {
    subscribe.mockRejectedValue(httpError(500));
    await expect(falCall("m/x", { p: 2 }, testCtx())).rejects.toThrow("HTTP 500");
    expect(subscribe).toHaveBeenCalledTimes(3);
  });

  test("does not retry a 422 validation error", async () => {
    subscribe.mockRejectedValue(httpError(422));
    await expect(falCall("m/x", { p: 3 }, testCtx())).rejects.toThrow("HTTP 422");
    expect(subscribe).toHaveBeenCalledTimes(1);
  });

  test("serves an identical call from the cache", async () => {
    subscribe.mockResolvedValue({ data: { n: 1 } });
    const ctx = testCtx();
    await falCall("m/x", { p: 4 }, ctx);
    expect(await falCall("m/x", { p: 4 }, ctx)).toEqual({ n: 1 });
    expect(subscribe).toHaveBeenCalledTimes(1);
  });

  test("a different cache salt makes a fresh call", async () => {
    subscribe.mockResolvedValue({ data: { n: 2 } });
    const ctx = testCtx();
    await falCall("m/x", { p: 5 }, ctx, { salt: "a" });
    await falCall("m/x", { p: 5 }, ctx, { salt: "b" });
    expect(subscribe).toHaveBeenCalledTimes(2);
  });

  test("times out a hung call and retries", async () => {
    subscribe.mockImplementationOnce(() => new Promise(() => {})).mockResolvedValueOnce({ data: { late: 1 } });
    expect(await falCall("m/x", { p: 6 }, testCtx(), { timeoutMs: 20, minTimeoutMs: 10 })).toEqual({ late: 1 });
  });
});

describe("falCall respects the run deadline", () => {
  test("a hung call near the hard cap times out early and is not retried", async () => {
    const { RunClock } = await import("../../src/core/clock");
    const { loadConfig } = await import("../../src/config");
    let t = 0;
    const clock = new RunClock({ budgets: loadConfig().budgets, targetMs: 1000, hardCapMs: 1000, now: () => t + Date.now() * 0 });
    t = 990; // 10ms left before the hard cap
    subscribe.mockImplementation(() => new Promise(() => {}));
    const started = Date.now();
    await expect(falCall("m/x", { p: 7 }, testCtx({ clock }), { timeoutMs: 60_000, minTimeoutMs: 50 })).rejects.toThrow(/timed out/);
    expect(Date.now() - started).toBeLessThan(2000);
    expect(subscribe).toHaveBeenCalledTimes(1);
  });
});
