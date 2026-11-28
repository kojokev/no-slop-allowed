import { describe, expect, test } from "vitest";
import { selectConcepts, tagDifference } from "../../src/select/diversity";
import type { ConceptTags, ScoredConcept } from "../../src/core/types";

const STYLES = ["cinematic", "ugc", "product_studio", "stylised_3d", "illustrated_2d", "kinetic_type", "ui_led", "documentary"] as const;
const FORMATS = ["tiktok", "linkedin", "explainer", "brand_film", "teaser"] as const;

let n = 0;
function c(quality: number, tags: Partial<ConceptTags> = {}, extra: Partial<ScoredConcept> = {}): ScoredConcept {
  n++;
  return {
    id: `c${n}`,
    idea: `idea ${n}`,
    hook: "h",
    structure: ["b"],
    whyThisBrand: "w",
    needs: [],
    risks: [],
    provocations: [],
    tags: { angle: "a1", format: "tiktok", style: "ugc", structure: "demo", tone: "playful", audio: "vo_led", modality: "ai_video", ...tags },
    quality,
    scores: {},
    hardFails: [],
    fixes: [],
    ...extra,
  };
}

const varied = () =>
  STYLES.map((style, i) =>
    c(4.0 + i * 0.1, { style, format: FORMATS[i % FORMATS.length], angle: `a${(i % 3) + 1}`, structure: (["demo", "narrative", "montage"] as const)[i % 3] }),
  );

describe("tagDifference", () => {
  test("is the share of the 7 tags that differ", () => {
    const a = c(4).tags;
    expect(tagDifference(a, a)).toBe(0);
    expect(tagDifference(a, { ...a, style: "cinematic", format: "linkedin" })).toBeCloseTo(2 / 7, 5);
  });
});

describe("selectConcepts", () => {
  test("eight distinct styles, n=3 → three styles, ≥2 formats, ≥2 angles, no relaxations", () => {
    const r = selectConcepts(varied(), 3, { history: [] });
    expect(r.selected).toHaveLength(3);
    expect(new Set(r.selected.map((s) => s.tags.style)).size).toBe(3);
    expect(new Set(r.selected.map((s) => s.tags.format)).size).toBeGreaterThanOrEqual(2);
    expect(new Set(r.selected.map((s) => s.tags.angle)).size).toBeGreaterThanOrEqual(2);
    expect(r.relaxations).toEqual([]);
    expect(r.short).toBe(0);
  });

  test("the first pick is the highest-quality concept", () => {
    const pool = varied();
    const best = pool.reduce((a, b) => (b.quality > a.quality ? b : a));
    expect(selectConcepts(pool, 3, { history: [] }).selected[0].id).toBe(best.id);
  });

  test("a near-duplicate of the first pick loses to a weaker but different concept", () => {
    const first = c(5, { style: "cinematic", format: "brand_film", angle: "a1", structure: "narrative", tone: "epic", audio: "music_only", modality: "ai_video" });
    const nearDup = c(4.9, { ...first.tags, style: "documentary" });
    const different = c(4.2, { style: "kinetic_type", format: "tiktok", angle: "a2", structure: "list", tone: "playful", audio: "text_led", modality: "code" });
    const r = selectConcepts([first, nearDup, different], 2, { history: [] });
    expect(r.selected.map((s) => s.id)).toEqual([first.id, different.id]);
  });

  test("never picks a concept below the floor while a valid one exists", () => {
    const pool = [c(4.5, { style: "ugc" }), c(3.2, { style: "cinematic", format: "linkedin", angle: "a2" }), c(3.9, { style: "kinetic_type", format: "explainer", angle: "a3" })];
    const r = selectConcepts(pool, 2, { history: [] });
    expect(r.selected.map((s) => s.quality)).toEqual([4.5, 3.9]);
  });

  test("never picks a concept with a hard fail", () => {
    const pool = [c(4.5, { style: "ugc" }), c(4.9, { style: "cinematic" }, { hardFails: ["logo_swap"] }), c(4, { style: "kinetic_type", format: "linkedin" })];
    const r = selectConcepts(pool, 2, { history: [] });
    expect(r.selected.map((s) => s.tags.style)).not.toContain("cinematic");
  });

  test("only two styles available at n=3 → relaxes in order and repeats a style that differs in format, structure and angle", () => {
    const pool = [
      c(4.8, { style: "ugc", format: "tiktok", structure: "demo", angle: "a1" }),
      c(4.6, { style: "kinetic_type", format: "linkedin", structure: "list", angle: "a2" }),
      c(4.4, { style: "ugc", format: "tiktok", structure: "demo", angle: "a1" }),
      c(4.2, { style: "ugc", format: "explainer", structure: "narrative", angle: "a3" }),
    ];
    const r = selectConcepts(pool, 3, { history: [] });
    expect(r.selected).toHaveLength(3);
    expect(r.relaxations.at(-1)).toBe("repeat_style");
    const ugc = r.selected.filter((s) => s.tags.style === "ugc");
    expect(ugc).toHaveLength(2);
    expect(ugc[0].tags.format).not.toBe(ugc[1].tags.format);
    expect(ugc[0].tags.structure).not.toBe(ugc[1].tags.structure);
    expect(ugc[0].tags.angle).not.toBe(ugc[1].tags.angle);
  });

  test("a locked format keeps only that format and skips the format-spread rule", () => {
    const pool = [
      c(4.5, { style: "ugc", format: "linkedin", angle: "a1" }),
      c(4.4, { style: "kinetic_type", format: "linkedin", angle: "a2" }),
      c(4.9, { style: "cinematic", format: "tiktok", angle: "a3" }),
      c(4.3, { style: "documentary", format: "linkedin", angle: "a3" }),
    ];
    const r = selectConcepts(pool, 3, { history: [], lockedFormat: "linkedin" });
    expect(r.selected.every((s) => s.tags.format === "linkedin")).toBe(true);
    expect(r.relaxations).toEqual([]);
  });

  test("history makes a repeat of last run's tags rank below an otherwise equal concept", () => {
    const first = c(5, { style: "cinematic", format: "brand_film", angle: "a1" });
    const seen = c(4.2, { style: "ugc", format: "tiktok", angle: "a2", structure: "list" });
    const fresh = c(4.2, { style: "illustrated_2d", format: "tiktok", angle: "a2", structure: "list" });
    const r = selectConcepts([first, seen, fresh], 2, { history: [seen.tags] });
    expect(r.selected[1].id).toBe(fresh.id);
  });

  test("short is reported when no relaxation can reach n", () => {
    const r = selectConcepts([c(4.5, { style: "ugc" })], 3, { history: [] });
    expect(r.short).toBe(2);
  });

  test("with relax:false it reports unmet rules instead of relaxing", () => {
    const pool = [c(4.8, { style: "ugc" }), c(4.6, { style: "kinetic_type" })];
    const r = selectConcepts(pool, 3, { history: [], relax: false });
    expect(r.relaxations).toEqual([]);
    expect(r.short).toBe(1);
  });
});

describe("selectConcepts always reaches n when the pool has n concepts", () => {
  test("fills below the floor, then from hard-failed concepts, logging each fill", () => {
    const pool = [
      c(4.2, { style: "ugc" }),
      c(2.5, { style: "cinematic", format: "linkedin", angle: "a2" }),
      c(3.9, { style: "documentary", format: "explainer", angle: "a3" }, { hardFails: ["factual_error"] }),
    ];
    const r = selectConcepts(pool, 3, { history: [] });
    expect(r.selected).toHaveLength(3);
    expect(r.short).toBe(0);
    expect(r.relaxations).toContain("fill:below_floor");
    expect(r.relaxations).toContain("fill:hard_fail");
  });
});

describe("repeat_style under a locked format", () => {
  test("only structure and angle must differ when the format is locked", () => {
    const pool = [
      c(4.5, { style: "ugc", format: "linkedin", structure: "demo", angle: "a1" }),
      c(4.4, { style: "kinetic_type", format: "linkedin", structure: "list", angle: "a2" }),
      c(4.3, { style: "ugc", format: "linkedin", structure: "narrative", angle: "a3" }),
    ];
    const r = selectConcepts(pool, 3, { history: [], lockedFormat: "linkedin" });
    expect(r.selected).toHaveLength(3);
    expect(r.relaxations).toContain("repeat_style");
    expect(r.relaxations).not.toContain("fill:below_floor");
  });
});
