import { describe, expect, test } from "vitest";
import { contrast, legiblePalette } from "../src/timeline/legible";

describe("contrast", () => {
  test("black on white is 21:1 and a colour on itself is 1:1", () => {
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 0);
    expect(contrast("#336699", "#336699")).toBeCloseTo(1, 5);
  });
});

describe("legiblePalette", () => {
  test("a readable palette is left alone", () => {
    const p = { bg: "#111111", fg: "#f5f0e6", accent: "#ff5a1f" };
    expect(legiblePalette(p)).toEqual(p);
  });

  test("text too close to the background becomes white or near-black, whichever reads", () => {
    expect(legiblePalette({ bg: "#111111", fg: "#1a1a1a", accent: "#ff5a1f" }).fg).toBe("#ffffff");
    expect(legiblePalette({ bg: "#f5f0e6", fg: "#eeeeee", accent: "#d02020" }).fg).toBe("#111111");
  });

  test("an accent that fails 3:1 on the background falls back to the text colour", () => {
    const p = legiblePalette({ bg: "#111111", fg: "#ffffff", accent: "#222222" });
    expect(p.accent).toBe("#ffffff");
  });

  test("short hex and junk values are handled", () => {
    const p = legiblePalette({ bg: "#000", fg: "not-a-colour", accent: "#fff" });
    expect(p.fg).toBe("#ffffff");
    expect(p.bg).toBe("#000000");
  });
});
