import { describe, expect, test } from "vitest";
import { COMPANY_FACTS_SYSTEM, COMPANY_VOICES_SYSTEM, companyAbout, companyFactsUser, companyVoicesUser } from "../src/prompts/research";
import { brief } from "./helpers/dossier";

describe("company-level research prompts", () => {
  const b = brief({ name: "Nike", url: "https://www.nike.com/gb/black-friday", description: "Nike UK Black Friday sale, up to 40% off." });

  test("both system prompts scope research to the company, not one product or promotion", () => {
    for (const s of [COMPANY_FACTS_SYSTEM, COMPANY_VOICES_SYSTEM]) {
      expect(s).toContain("research the company itself, not a single product");
      expect(s).toMatch(/sale.*temporary noise/s);
    }
  });

  test("context names the company website (origin) and marks the brief as context only", () => {
    const about = companyAbout(b);
    expect(about).toContain("Website: https://www.nike.com (page given: https://www.nike.com/gb/black-friday)");
    expect(about).toContain("context only");
  });

  test("asks for company-level facts and quotes from several sites", () => {
    const facts = companyFactsUser(b, { ok: true, text: "x", images: [], colors: ["#111111"], fonts: [] });
    expect(facts).toContain("founded year");
    expect(facts).toContain("not sale or promo accents");
    const voices = companyVoicesUser(b);
    expect(voices).toContain("at least 3 different websites");
    expect(voices).toContain("no more than 2 quotes from any one site");
  });
});
