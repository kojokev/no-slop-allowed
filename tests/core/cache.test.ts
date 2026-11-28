import { describe, expect, test } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createCache, stableHash } from "../../src/core/cache";

describe("stableHash", () => {
  test("is independent of key order", () => {
    expect(stableHash({ b: 1, a: 2 })).toBe(stableHash({ a: 2, b: 1 }));
  });

  test("differs when values differ", () => {
    expect(stableHash({ a: 1 })).not.toBe(stableHash({ a: 2 }));
  });

  test("handles nested objects and arrays with key order independence", () => {
    expect(stableHash({ x: [{ q: 1, p: 2 }], y: { d: 1, c: 2 } })).toBe(
      stableHash({ y: { c: 2, d: 1 }, x: [{ p: 2, q: 1 }] }),
    );
  });
});

describe("createCache", () => {
  test("set then get round-trips a value", async () => {
    const cache = createCache(mkdtempSync(join(tmpdir(), "cache-")));
    await cache.set("k1", { url: "https://x", n: 3 });
    expect(await cache.get("k1")).toEqual({ url: "https://x", n: 3 });
  });

  test("get on a missing key returns undefined", async () => {
    const cache = createCache(mkdtempSync(join(tmpdir(), "cache-")));
    expect(await cache.get("missing")).toBeUndefined();
  });
});
