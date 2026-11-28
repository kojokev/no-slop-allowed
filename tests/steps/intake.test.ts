import { describe, expect, test } from "vitest";
import { intake } from "../../src/steps/s0-intake";
import { fakeProviders } from "../fakes";
import { testCtx } from "../helpers/ctx";

describe("intake", () => {
  test.each([
    ["briefs/01-ep-133.md", "Teenage Engineering EP-133 K.O. II", "ep-133"],
    ["briefs/02-nike.md", "Nike", "nike"],
    ["briefs/03-minor-figures.md", "Minor Figures", "minor"],
    ["briefs/04-granola.md", "Granola", "granola"],
  ])("parses %s without an LLM call", async (path, name, inSlug) => {
    const p = fakeProviders();
    const b = await intake(path, p, testCtx());
    expect(b.name).toBe(name);
    expect(b.url?.startsWith("https://")).toBe(true);
    expect(b.slug).toContain(inSlug);
    expect(b.description.length).toBeGreaterThan(40);
    expect(p.calls.json).toEqual([]);
  });

  test("a brief naming LinkedIn in its objective binds the format", async () => {
    const p = fakeProviders({
      brief_extract: () => ({ description: "A notes app for field engineers that works offline. They just raised a Series A.", constraints: {} }),
    });
    const b = await intake("tests/fixtures/brief-objective.md", p, testCtx());
    expect(b.constraints.format).toBe("linkedin");
    expect(b.objective).toBe("launch video for LinkedIn");
    expect(b.constraints.audience).toBe("maintenance leads at manufacturing plants");
    expect(b.url).toBe("https://acme.example");
  });
});

describe("intake resilience", () => {
  test("an LLM failure falls back to the regex parse", async () => {
    const p = fakeProviders({ brief_extract: () => { throw new Error("429"); } });
    const b = await intake("tests/fixtures/brief-objective.md", p, testCtx());
    expect(b.constraints.format).toBe("linkedin");
    expect(b.description).toContain("field engineers");
  });
});
