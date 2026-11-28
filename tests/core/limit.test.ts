import { expect, test } from "vitest";
import { createLimiter } from "../../src/core/limit";

test("never runs more than n tasks at once and runs them all", async () => {
  const limit = createLimiter(2);
  let active = 0;
  let peak = 0;
  const task = () =>
    limit(async () => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 10));
      active--;
      return 1;
    });
  const results = await Promise.all(Array.from({ length: 6 }, task));
  expect(results).toEqual([1, 1, 1, 1, 1, 1]);
  expect(peak).toBe(2);
});

test("a rejected task frees its slot", async () => {
  const limit = createLimiter(1);
  await expect(limit(async () => { throw new Error("x"); })).rejects.toThrow("x");
  expect(await limit(async () => "ok")).toBe("ok");
});
