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

describe("parseBrief edge cases", () => {
  test("markdown emphasis around a key still binds the channel", async () => {
    const { parseBrief } = await import("../../src/steps/s0-intake");
    expect(parseBrief("# X\n\n**Objective:** Launch video for LinkedIn\n\nText.").constraints.format).toBe("linkedin");
  });

  test("generic words do not pick a format", async () => {
    const { parseBrief } = await import("../../src/steps/s0-intake");
    expect(parseBrief("# X\n\nObjective: A short, punchy promo\n\nText.").constraints.format).toBeUndefined();
    expect(parseBrief("# X\n\nObjective: show how it works\n\nText.").constraints.format).toBeUndefined();
    expect(parseBrief("# X\n\nObjective: a showreel for investors\n\nText.").constraints.format).toBeUndefined();
  });

  test("the first URL anywhere is taken, without trailing punctuation", async () => {
    const { parseBrief } = await import("../../src/steps/s0-intake");
    expect(parseBrief("# X\n\nWebsite: https://x.example/a\n\nText.").url).toBe("https://x.example/a");
    expect(parseBrief("# X\n\nSee <https://y.example>.\n").url).toBe("https://y.example");
  });

  test("a platform named in prose sends the brief through extraction instead of the fast path", async () => {
    const { parseBrief } = await import("../../src/steps/s0-intake");
    expect(parseBrief("# X\n\nURL: https://x.example\n\nWe want a TikTok campaign for students.").simple).toBe(false);
    expect(parseBrief("# X\n\nURL: https://x.example\n\nA calm notes app.").simple).toBe(true);
  });
});
