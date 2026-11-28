import { describe, expect, test } from "vitest";
import { loadFormatCards } from "../../src/cards/load";
import type { Script } from "../../src/core/types";
import { checkScript } from "../../src/script/checks";
import { dossier } from "../helpers/dossier";

const card = loadFormatCards().tiktok;
const fullRow = { framing: "mid", blocking: "subject centre", acting: "natural", background: "studio wall", focus: "background soft", light: "soft key", worldMovement: "dust drifts", sfx: "room tone", locationId: "studio" };
const blankRow = { framing: "", blocking: "", acting: "", background: "", focus: "", light: "", worldMovement: "", sfx: "", locationId: "" };
const shot = (id: string, durationSec: number, extra: Partial<Script["shots"][number]> = {}) => ({
  id, durationSec, see: "x", camera: "static", method: "ai_video" as const, showsProduct: false, transition: "cut", ...fullRow, ...extra,
});
const script = (over: Partial<Script> = {}): Script => ({
  conceptId: "c1", format: "tiktok", aspect: "9:16", durationSec: 15,
  beats: [{ label: "hook", text: "x" }], vo: "Meet the EP-133. Make a beat on the bus.",
  music: { mood: "lofi", bpm: 90, lengthSec: 16 },
  styleRules: { palette: { bg: "#111", fg: "#fff", accent: "#f50" }, lighting: "x", lens: "x", texture: "x", typeTreatment: "x" },
  fontFamily: "Inter",
  shots: [shot("s1", 2), shot("s2", 3), shot("s3", 3), shot("s4", 2.5), shot("s5", 2.5)],
  altHookShotId: "s2",
  endCard: { line: "EP-133 K.O. II", cta: "teenage.engineering" },
  cameraRule: "window frame-left",
  fixedPositions: "device centre",
  ...over,
});
const opts = { endCardSec: 2 };

describe("checkScript", () => {
  test("a valid script has no problems", () => {
    expect(checkScript(script(), card, dossier(), "EP-133 K.O. II", opts)).toEqual([]);
  });

  test("a 30s tiktok against a 15s target flags duration", () => {
    const s = script({ shots: Array.from({ length: 10 }, (_, i) => shot(`s${i}`, 2.8)), altHookShotId: "s1" });
    expect(checkScript(s, card, dossier(), "EP-133 K.O. II", opts).join(" ")).toContain("duration");
  });

  test("a 4s shot in tiktok flags maxShotSec", () => {
    const s = script({ shots: [shot("s1", 4), shot("s2", 3), shot("s3", 3), shot("s4", 3)], altHookShotId: "s2" });
    expect(checkScript(s, card, dossier(), "EP-133 K.O. II", opts).join(" ")).toContain("maxShotSec");
  });

  test("a missing brand flags brand", () => {
    const s = script({ vo: "Make a beat on the bus.", endCard: { line: "Make noise." } });
    expect(checkScript(s, card, dossier(), "EP-133 K.O. II", opts).join(" ")).toContain("brand");
  });

  test("a code scene without its component flags code_scene; a real_asset without a usable asset flags real_asset", () => {
    const s = script({ shots: [shot("s1", 2, { method: "code_scene" }), shot("s2", 3, { method: "real_asset", assetRef: "/nope.png" }), shot("s3", 3), shot("s4", 3), shot("s5", 2)] });
    const problems = checkScript(s, card, dossier(), "EP-133 K.O. II", opts).join(" ");
    expect(problems).toContain("code_scene");
    expect(problems).toContain("real_asset");
  });

  test("too many voiceover words for the length flags vo", () => {
    const s = script({ vo: `EP-133 ${"word ".repeat(60)}` });
    expect(checkScript(s, card, dossier(), "EP-133 K.O. II", opts).join(" ")).toContain("vo");
  });

  test("an unknown altHookShotId is flagged", () => {
    expect(checkScript(script({ altHookShotId: "zz" }), card, dossier(), "EP-133 K.O. II", opts).join(" ")).toContain("altHookShotId");
  });
});

describe("repairScript", () => {
  test("turns a script that fails every mechanical check into one that passes", async () => {
    const { repairScript } = await import("../../src/script/checks");
    const bad = script({
      vo: `make a beat ${"word ".repeat(80)}`,
      shots: [
        shot("s1", 6, { overlay: "x".repeat(90) }),
        shot("s2", 9, { method: "real_asset", assetRef: "/nope.png" }),
        shot("s3", 0.3, { method: "code_scene" }),
        shot("s4", 7),
      ],
      altHookShotId: "zz",
      endCard: { line: "Make noise." },
    });
    expect(checkScript(bad, card, dossier(), "EP-133 K.O. II", opts).length).toBeGreaterThan(3);
    const fixed = repairScript(bad, card, dossier(), "EP-133 K.O. II", opts);
    expect(checkScript(fixed, card, dossier(), "EP-133 K.O. II", opts)).toEqual([]);
  });
});

describe("shot rows (spec §2.4)", () => {
  const row = { framing: "close-up", blocking: "product centre, foreground", acting: "still hands", background: "window", focus: "background soft", light: "rim light from back-left", worldMovement: "steam drifts", sfx: "click", locationId: "desk" };
  test("an ai_video shot with an empty row field fails the check, naming the fields", () => {
    const s = script({ shots: [shot("s1", 2.6, { ...row, background: "" }), shot("s2", 2.6, row), shot("s3", 2.6, row), shot("s4", 2.6, row), shot("s5", 2.6, row)], cameraRule: "window frame-left", fixedPositions: "device centre" });
    expect(checkScript(s, card, dossier(), "EP-133 K.O. II", opts).join(" ")).toMatch(/shot_rows: s1 missing background/);
  });

  test("a script without a camera rule or fixed positions fails", () => {
    const s = script({ shots: [1, 2, 3, 4, 5].map((i) => shot(`s${i}`, 2.6, row)), cameraRule: "" });
    expect(checkScript(s, card, dossier(), "EP-133 K.O. II", opts).join(" ")).toMatch(/camera_rule/);
  });

  test("repair fills missing row fields from the style rules", async () => {
    const { repairScript } = await import("../../src/script/checks");
    const s = script({ shots: [1, 2, 3, 4, 5].map((i) => shot(`s${i}`, 2.6, blankRow)), cameraRule: "", fixedPositions: "" });
    const fixed = repairScript(s, card, dossier(), "EP-133 K.O. II", opts);
    expect(checkScript(fixed, card, dossier(), "EP-133 K.O. II", opts)).toEqual([]);
    expect(fixed.shots[0].light).toBe(s.styleRules.lighting);
  });
});

describe("run-wide length range (spec: 30–45 s, config run.lengthSec)", () => {
  test("a script inside ±10% of its target but under 30 s fails the range check", () => {
    const s = script({ shots: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((i) => shot(`s${i}`, 2.6)) }); // 26 + 2 = 28 s
    const problems = checkScript(s, card, dossier(), "EP-133 K.O. II", { endCardSec: 2, targetSec: 30, lengthRange: [30, 45] }).join(" ");
    expect(problems).toMatch(/outside 30–45/);
  });

  test("targetFor clamps a format's length into the run range", async () => {
    const { targetFor } = await import("../../src/script/checks");
    expect(targetFor(card, undefined, [30, 45])).toBe(30); // tiktok card says 15
    expect(targetFor(loadFormatCards().explainer, undefined, [30, 45])).toBe(45);
    expect(targetFor(card, undefined, null)).toBe(15);
    expect(targetFor(card, 20, [30, 45])).toBe(20); // a length stated in the brief wins
  });
});
