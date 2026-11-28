import { describe, expect, test } from "vitest";
import { loadConfig } from "../../src/config";
import { loadFormatCards, loadStyleCards } from "../../src/cards/load";
import { loadPersonas } from "../../src/cards/personas";
import type { Concept } from "../../src/core/types";
import { writeTreatment } from "../../src/steps/b1a-treatment";
import { scriptUser } from "../../src/prompts/script";
import { fakeProviders } from "../fakes";
import { testCtx } from "../helpers/ctx";
import { brief, dossier } from "../helpers/dossier";

const concept: Concept = {
  id: "c1", idea: "The bus is a studio", hook: "h", structure: ["a", "b"], whyThisBrand: "w", needs: [], risks: [], provocations: ["Tell it in one continuous shot."],
  tags: { angle: "a1", format: "tiktok", style: "ugc", structure: "demo", tone: "playful", audio: "vo_led", modality: "ai_video" },
};
const cards = { formats: loadFormatCards(), styles: loadStyleCards() };
const persona = loadPersonas()[0];
const treatment = {
  core_image: "a thumb on a pad as the bus brakes", motifs: ["brake lights", "pad glow"], rhythm: "stop-start like a bus",
  never_show: ["neon studio", "producer on a rooftop", "slow-motion knobs"], opening_image: "thumb", ending_image: "bus doors",
  light: "rim light from the window", type_treatment: "label" as const,
};

describe("director's treatment (spec §2.1)", () => {
  test("writes a treatment from concept, persona, angle and cards", async () => {
    const p = fakeProviders({ treatment: (r) => { expect(r.system).toContain(persona.name); expect(r.user).toContain("one continuous shot"); return treatment; } });
    const t = await writeTreatment(concept, persona, dossier(), brief(), cards, p, testCtx(), loadConfig());
    expect(t.never_show).toHaveLength(3);
  });

  test("falls back to a plain treatment when the call fails, with the category clichés as never_show", async () => {
    const p = fakeProviders({ treatment: () => { throw new Error("429"); } });
    const t = await writeTreatment(concept, persona, dossier(), brief(), cards, p, testCtx(), loadConfig());
    expect(t.never_show).toContain("neon studio");
    expect(t.core_image.length).toBeGreaterThan(3);
  });

  test("the script prompt carries the persona and the treatment's never-show list", () => {
    const u = scriptUser(concept, dossier(), "DOSSIER", cards.formats.tiktok, cards.styles.ugc, 30, 2, { persona, treatment });
    expect(u).toContain(persona.name);
    expect(u).toContain("producer on a rooftop");
    expect(u).toContain("stop-start like a bus");
  });
});
