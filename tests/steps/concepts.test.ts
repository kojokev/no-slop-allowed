import { describe, expect, test } from "vitest";
import { loadConfig } from "../../src/config";
import { loadFormatCards, loadProvocations, loadStyleCards } from "../../src/cards/load";
import { makeRng } from "../../src/core/rng";
import { STYLE_IDS } from "../../src/core/types";
import { angles } from "../../src/steps/s2-angles";
import { conceptPool, eligibleStyles, planSlots } from "../../src/steps/s3-concepts";
import { fakeProviders } from "../fakes";
import { testCtx } from "../helpers/ctx";
import { brief, dossier } from "../helpers/dossier";

const cards = { formats: loadFormatCards(), styles: loadStyleCards() };
const tags = (style: string) => ({ angle: "a1", format: "tiktok", style, structure: "demo", tone: "playful", audio: "vo_led", modality: "ai_video" }) as never;

describe("planSlots", () => {
  test("gives max(poolMin, 2n+2) slots over at least two formats, no style repeated before all are used", () => {
    const d = dossier();
    const slots = planSlots(3, brief(), cards, [], {}, d, makeRng(7));
    expect(slots).toHaveLength(8);
    expect(new Set(slots.map((s) => s.format)).size).toBeGreaterThanOrEqual(2);
    const k = eligibleStyles(cards, d).length;
    const firstK = slots.slice(0, k).map((s) => s.style);
    expect(new Set(firstK).size).toBe(firstK.length);
    for (const s of slots) expect(cards.formats[s.format].suitedStyles).toContain(s.style);
  });

  test("a brief that names LinkedIn gets only LinkedIn slots", () => {
    const slots = planSlots(3, brief({ constraints: { format: "linkedin" } }), cards, [], {}, dossier(), makeRng(1));
    expect(slots.every((s) => s.format === "linkedin")).toBe(true);
  });

  test("no usable product photo rules out product_studio", () => {
    const d = dossier({ assets: [], gaps: ["product_photo"] });
    const slots = planSlots(4, brief(), cards, [], {}, d, makeRng(3));
    expect(slots.some((s) => s.style === "product_studio")).toBe(false);
  });

  test("a style used in the last run comes later than one that was not", () => {
    const history = [{ runId: "r0", at: "t", concepts: [{ idea: "x", tags: tags("kinetic_type") }] }];
    for (const seed of [1, 2, 3, 4, 5]) {
      const slots = planSlots(3, brief(), cards, history, {}, dossier(), makeRng(seed));
      const order = slots.map((s) => s.style);
      const k = order.indexOf("kinetic_type");
      expect(k).toBe(eligibleStyles(cards, dossier()).length - 1);
    }
  });

  test("the same seed gives the same slots; another seed changes them", () => {
    const a = planSlots(3, brief(), cards, [], {}, dossier(), makeRng(42));
    const b = planSlots(3, brief(), cards, [], {}, dossier(), makeRng(42));
    const c = planSlots(3, brief(), cards, [], {}, dossier(), makeRng(43));
    expect(a).toEqual(b);
    expect(c).not.toEqual(a);
  });
});

describe("angles", () => {
  test("keeps the passing angles, and at least 3", async () => {
    const p = fakeProviders({
      angles_draft: () => ({ angles: [1, 2, 3, 4, 5].map((i) => ({ id: `a${i}`, truth: `t${i}`, audience: "x", emotion: "y", evidence: "z" })) }),
      angles_judge: () => ({
        judgments: [1, 2, 3, 4, 5].map((i) => ({
          angleId: `a${i}`,
          scores: { specificity: { score: i >= 4 ? 5 : i, reason: "" }, truth: { score: 5, reason: "" }, resonance: { score: 5, reason: "" } },
          hardFails: [],
          fixes: [],
        })),
      }),
    });
    const out = await angles(dossier(), brief(), p, testCtx(), loadConfig());
    expect(out.map((a) => a.id)).toEqual(["a4", "a5", "a3"]);
  });
});

describe("conceptPool", () => {
  test("averages the three personas; a single persona's hard fail does not count", async () => {
    const slots = [
      { format: "tiktok" as const, style: "ugc" as const },
      { format: "linkedin" as const, style: "kinetic_type" as const },
    ];
    const concept = (i: number) => ({
      idea: `idea ${i}`, hook: "h", structure: ["b"], whyThisBrand: "w", needs: [], risks: [],
      tags: { angle: "a1", format: "brand_film", style: "cinematic", structure: "demo", tone: "playful", audio: "vo_led", modality: "ai_video" },
    });
    let persona = 0;
    const p = fakeProviders({
      concepts_draft: (r) => ({ concepts: (r.user.match(/SLOT \d+/g) ?? []).map((_, i) => concept(i)) }),
      concepts_panel: () => {
        persona++;
        const s = persona + 2; // personas score 3, 4, 5
        return {
          judgments: ["c1", "c2"].map((id) => ({
            conceptId: id,
            scores: Object.fromEntries(["hook", "specificity", "surprise", "format_fit", "makeability"].map((k) => [k, { score: s, reason: "" }])),
            hardFails: id === "c2" && s === 4 ? ["logo_swap"] : [],
            fixes: [`fix from ${s}`],
          })),
        };
      },
    });
    const pool = await conceptPool(slots, [{ id: "a1", truth: "t", audience: "x", emotion: "y", evidence: "z" }], dossier(), brief(), p, testCtx(), {
      cards, provocations: loadProvocations(), history: [], rng: makeRng(1), config: { ...loadConfig(), loops: { ...loadConfig().loops, panelMode: "separate" as const } },
    });
    expect(pool).toHaveLength(2);
    expect(pool[0].tags.format).toBe("tiktok");
    expect(pool[0].tags.style).toBe("ugc");
    expect(pool[0].quality).toBeCloseTo((3 + 4 + 5) / 3, 5);
    expect(pool[1].hardFails).toEqual([]);
    expect(pool[0].fixes.length).toBe(3);
    expect(p.calls.json.filter((n) => n === "concepts_panel")).toHaveLength(3);
  });
});

test("STYLE_IDS covers every style card", () => {
  expect(Object.keys(cards.styles).sort()).toEqual([...STYLE_IDS].sort());
});

describe("panel hard fails need a majority", () => {
  test("a hard fail flagged by only one of three personas does not exclude the concept", async () => {
    const slots = [{ format: "tiktok" as const, style: "ugc" as const }];
    let persona = 0;
    const p = fakeProviders({
      concepts_draft: () => ({ concepts: [{ idea: "x", hook: "h", structure: ["b"], whyThisBrand: "w", needs: [], risks: [], tags: { angle: "a1" } }] }),
      concepts_panel: () => {
        persona++;
        return {
          judgments: [{
            conceptId: "c1",
            scores: Object.fromEntries(["hook", "specificity", "surprise", "format_fit", "makeability"].map((k) => [k, { score: 4, reason: "" }])),
            hardFails: persona === 1 ? ["needs_missing_asset"] : persona === 2 ? ["logo_swap"] : persona === 3 ? ["logo_swap"] : [],
            fixes: [],
          }],
        };
      },
    });
    const pool = await conceptPool(slots, [{ id: "a1", truth: "t", audience: "x", emotion: "y", evidence: "z" }], dossier(), brief(), p, testCtx(), {
      cards, provocations: loadProvocations(), history: [], rng: makeRng(1), config: { ...loadConfig(), loops: { ...loadConfig().loops, panelMode: "separate" as const } },
    });
    expect(pool[0].hardFails).toEqual(["logo_swap"]);
  });
});

describe("shared-step resilience", () => {
  test("angles: a failed draft call derives angles from the dossier", async () => {
    const p = fakeProviders({ angles_draft: () => { throw new Error("429"); }, angles_judge: () => { throw new Error("429"); } });
    const out = await angles(dossier(), brief(), p, testCtx(), loadConfig());
    expect(out.length).toBeGreaterThanOrEqual(3);
    expect(out[0].truth.length).toBeGreaterThan(3);
  });

  test("angles: a failed judge keeps the first drafts", async () => {
    const p = fakeProviders({
      angles_draft: () => ({ angles: [1, 2, 3, 4, 5].map((i) => ({ id: `a${i}`, truth: `t${i}`, audience: "x", emotion: "y", evidence: "z" })) }),
      angles_judge: () => { throw new Error("429"); },
    });
    const out = await angles(dossier(), brief(), p, testCtx(), loadConfig());
    expect(out.map((a) => a.id)).toEqual(["a1", "a2", "a3"]);
  });

  test("conceptPool: draft failures are retried once, then the slots get fallback concepts", async () => {
    const slots = [{ format: "tiktok" as const, style: "ugc" as const }, { format: "linkedin" as const, style: "kinetic_type" as const }];
    const p = fakeProviders({ concepts_draft: () => { throw new Error("429"); }, concepts_panel: () => { throw new Error("429"); } });
    const pool = await conceptPool(slots, [{ id: "a1", truth: "Fits in a pocket", audience: "x", emotion: "y", evidence: "z" }], dossier(), brief(), p, testCtx(), {
      cards, provocations: loadProvocations(), history: [], rng: makeRng(1), config: loadConfig(),
    });
    expect(p.calls.json.filter((n) => n === "concepts_draft")).toHaveLength(2);
    expect(pool).toHaveLength(2);
    expect(pool.map((c) => c.tags.style)).toEqual(["ugc", "kinetic_type"]);
    expect(pool[0].hardFails).toEqual([]);
  });
});

describe("combined panel (config loops.panelMode)", () => {
  test("combined mode scores all three personas in one call, with the same averaging and majority rule", async () => {
    const slots = [{ format: "tiktok" as const, style: "ugc" as const }, { format: "linkedin" as const, style: "kinetic_type" as const }];
    const crit = ["hook", "specificity", "surprise", "format_fit", "makeability"];
    const p = fakeProviders({
      concepts_draft: (r) => ({ concepts: (r.user.match(/SLOT \d+/g) ?? []).map((_, i) => ({ idea: `i${i}`, hook: "h", structure: ["b"], whyThisBrand: "w", needs: [], risks: [], tags: { angle: "a1" } })) }),
      concepts_panel_combined: () => ({
        panels: ["strategist", "editor", "art_director"].map((persona, k) => ({
          persona,
          judgments: ["c1", "c2"].map((conceptId) => ({
            conceptId,
            scores: Object.fromEntries(crit.map((c) => [c, { score: 3 + k, reason: "" }])),
            hardFails: conceptId === "c2" && k > 0 ? ["logo_swap"] : [],
            fixes: [],
          })),
        })),
      }),
    });
    const base = loadConfig();
    const pool = await conceptPool(slots, [{ id: "a1", truth: "t", audience: "x", emotion: "y", evidence: "z" }], dossier(), brief(), p, testCtx(), {
      cards, provocations: loadProvocations(), history: [], rng: makeRng(1), config: { ...base, loops: { ...base.loops, panelMode: "combined" } },
    });
    expect(p.calls.json.filter((n) => n.startsWith("concepts_panel"))).toEqual(["concepts_panel_combined"]);
    expect(pool[0].quality).toBeCloseTo(4, 5);
    expect(pool[1].hardFails).toEqual(["logo_swap"]);
  });
});
