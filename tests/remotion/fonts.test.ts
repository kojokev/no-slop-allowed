import { describe, expect, test } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { FONT_FAMILIES } from "../../src/core/fonts";

const PUB = join("remotion", "public");

describe("vendored fonts", () => {
  test("every font a script can pick has local woff2 files, so renders never need the network", () => {
    const manifest = JSON.parse(readFileSync(join(PUB, "fonts", "manifest.json"), "utf8")) as Record<string, { weight: string; file: string }[]>;
    for (const family of FONT_FAMILIES) {
      expect(manifest[family]?.length, family).toBeGreaterThan(0);
      for (const f of manifest[family]) expect(existsSync(join(PUB, f.file)), f.file).toBe(true);
    }
  });

  test("the renderer no longer loads fonts from Google at render time", () => {
    expect(readFileSync("remotion/fonts.ts", "utf8")).not.toContain("@remotion/google-fonts");
  });
});
