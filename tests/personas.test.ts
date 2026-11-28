import { describe, expect, test } from "vitest";
import { assignPersonas, loadPersonas } from "../src/cards/personas";
import { makeRng } from "../src/core/rng";

describe("personas (spec §2.2)", () => {
  test("the deck has at least 8 personas, each with taste for pacing, framing, type and sound", () => {
    const deck = loadPersonas();
    expect(deck.length).toBeGreaterThanOrEqual(8);
    for (const p of deck) {
      expect(p.id).toMatch(/^[a-z_]+$/);
      for (const k of ["pacing", "framing", "type", "sound"] as const) expect(p.taste[k].length).toBeGreaterThan(5);
    }
  });

  test("N branches get N different personas, the same for the same seed", () => {
    const a = assignPersonas(5, makeRng(11));
    expect(new Set(a.map((p) => p.id)).size).toBe(5);
    expect(assignPersonas(5, makeRng(11)).map((p) => p.id)).toEqual(a.map((p) => p.id));
  });

  test("a new seed changes the assignment", () => {
    const seen = new Set([1, 2, 3, 4, 5, 6].map((s) => assignPersonas(3, makeRng(s)).map((p) => p.id).join(",")));
    expect(seen.size).toBeGreaterThan(1);
  });

  test("more branches than personas still assigns every branch", () => {
    expect(assignPersonas(10, makeRng(1))).toHaveLength(10);
  });
});
