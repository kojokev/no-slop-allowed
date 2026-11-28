import { describe, expect, test } from "vitest";
import { loadPromptRules, rulesFor } from "../src/cards/rules";

describe("prompt rules card (spec §4.3)", () => {
  test("loads opening lines, rules, avoid list and per-style lighting", () => {
    const r = loadPromptRules();
    expect(r.avoid.length).toBeGreaterThan(4);
    expect(r.rules.join(" ")).toMatch(/slow motion/i);
    expect(r.lighting.cinematic).toMatch(/rim|back/i);
    expect(r.lighting.product_studio).not.toMatch(/never front/i);
  });

  test("live-action styles get the skin realism line; stylised ones don't", () => {
    expect(rulesFor("cinematic").join(" ")).toMatch(/pores/);
    expect(rulesFor("illustrated_2d").join(" ")).not.toMatch(/pores/);
    expect(rulesFor("illustrated_2d")[0]).not.toMatch(/live action/i);
  });
});
