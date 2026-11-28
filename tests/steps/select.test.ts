import { describe, expect, test } from "vitest";
import { loadConfig } from "../../src/config";
import { loadFormatCards, loadProvocations, loadStyleCards } from "../../src/cards/load";
import { makeRng } from "../../src/core/rng";
import type { ScoredConcept } from "../../src/core/types";
import { selectStep } from "../../src/steps/s4-select";
import { fakeProviders } from "../fakes";
import { testCtx } from "../helpers/ctx";
import { brief, dossier } from "../helpers/dossier";
import { fullJudgment } from "../helpers/judge";

const sc = (id: string, quality: number, style: string, format: string, angle: string): ScoredConcept => ({
  id, idea: `idea ${id}`, hook: "h", structure: ["b"], whyThisBrand: "w", needs: [], risks: [], provocations: [],
  tags: { angle, format, style, structure: "demo", tone: "playful", audio: "vo_led", modality: "ai_video" } as never,
  quality, scores: {}, hardFails: [], fixes: ["make the hook a macro shot"],
});

const deps = (p: ReturnType<typeof fakeProviders>) => ({
  p, brief: brief(), dossier: dossier(), angles: [{ id: "a1", truth: "t", audience: "x", emotion: "y", evidence: "z" }],
  history: [], cards: { formats: loadFormatCards(), styles: loadStyleCards() }, provocations: loadProvocations(), rng: makeRng(1), config: loadConfig(),
});

describe("selectStep", () => {
  test("drops the weaker of a same-idea pair, refills, and sharpens every pick", async () => {
    const pool = [
      sc("c1", 4.8, "ugc", "tiktok", "a1"),
      sc("c2", 4.6, "kinetic_type", "linkedin", "a2"),
      sc("c3", 4.4, "cinematic", "brand_film", "a3"),
      sc("c4", 4.1, "documentary", "linkedin", "a3"),
    ];
    const p = fakeProviders({
      same_idea: () => ({ pairs: [{ a: "c1", b: "c3", reason: "both are the morning ritual" }] }),
      sharpen: (r) => ({ idea: `sharpened: ${r.user.match(/IDEA: (.*)/)?.[1]}`, hook: "h2", structure: ["b2"], whyThisBrand: "w2", needs: [], risks: [] }),
    });
    const out = await selectStep(pool, 3, testCtx(), deps(p));
    expect(out.selected.map((c) => c.id).sort()).toEqual(["c1", "c2", "c4"]);
    expect(out.selected.every((c) => c.idea.startsWith("sharpened: idea"))).toBe(true);
    expect(p.calls.json.filter((x) => x === "concepts_draft")).toHaveLength(0);
  });

  test("a short pool triggers a second, targeted pool before relaxing", async () => {
    const pool = [sc("c1", 4.8, "ugc", "tiktok", "a1"), sc("c2", 4.6, "kinetic_type", "linkedin", "a2")];
    const p = fakeProviders({
      concepts_draft: (r) => ({
        concepts: (r.user.match(/SLOT \d+/g) ?? []).map(() => ({
          idea: "new", hook: "h", structure: ["b"], whyThisBrand: "w", needs: [], risks: [],
          tags: { angle: "a1", structure: "list", tone: "deadpan", audio: "text_led", modality: "code" },
        })),
      }),
      concepts_panel: (r) => ({
        judgments: [...r.user.matchAll(/^(c\d+) \[/gm)].map((m) => ({
          conceptId: m[1],
          ...fullJudgment("concept", 4),
        })),
      }),
      same_idea: () => ({ pairs: [] }),
      sharpen: () => ({ idea: "s", hook: "h", structure: ["b"], whyThisBrand: "w", needs: [], risks: [] }),
    });
    const out = await selectStep(pool, 3, testCtx(), deps(p));
    expect(p.calls.json.filter((x) => x === "concepts_draft").length).toBeGreaterThan(0);
    expect(out.selected).toHaveLength(3);
    expect(new Set(out.selected.map((c) => c.tags.style)).size).toBe(3);
  });
});

describe("selectStep never delivers fewer than n", () => {
  test("a same-idea drop that would leave fewer than n keeps the dropped concept", async () => {
    const pool = [sc("c1", 4.8, "ugc", "tiktok", "a1"), sc("c2", 4.6, "kinetic_type", "linkedin", "a2")];
    const p = fakeProviders({
      same_idea: () => ({ pairs: [{ a: "c1", b: "c2", reason: "same" }] }),
      sharpen: () => ({ idea: "s", hook: "h", structure: ["b"], whyThisBrand: "w", needs: [], risks: [] }),
    });
    const d = deps(p);
    const out = await selectStep(pool, 2, testCtx(), { ...d, config: { ...d.config, loops: { ...d.config.loops, maxPools: 1 } } });
    expect(out.selected).toHaveLength(2);
  });

  test("a pool smaller than n is topped up with kinetic-type clones of the best concepts", async () => {
    const pool = [sc("c1", 4.8, "ugc", "tiktok", "a1")];
    const p = fakeProviders({
      same_idea: () => ({ pairs: [] }),
      sharpen: () => ({ idea: "s", hook: "h", structure: ["b"], whyThisBrand: "w", needs: [], risks: [] }),
    });
    const d = deps(p);
    const out = await selectStep(pool, 3, testCtx(), { ...d, config: { ...d.config, loops: { ...d.config.loops, maxPools: 1 } } });
    expect(out.selected).toHaveLength(3);
    expect(new Set(out.selected.map((c) => c.id)).size).toBe(3);
    expect(out.selected.filter((c) => c.tags.style === "kinetic_type").length).toBeGreaterThanOrEqual(2);
  });
});
