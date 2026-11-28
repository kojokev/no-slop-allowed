import { describe, expect, test } from "vitest";
import { loadConfig } from "../../src/config";
import { loadFormatCards, loadStyleCards } from "../../src/cards/load";
import type { Concept } from "../../src/core/types";
import { writeScript } from "../../src/steps/b1-script";
import { fakeProviders } from "../fakes";
import { testCtx } from "../helpers/ctx";
import { brief, dossier } from "../helpers/dossier";

const concept: Concept = {
  id: "c1", idea: "The bus is a studio", hook: "A thumb taps a pad and the bus brakes on the beat", structure: ["hook", "build", "payoff"],
  whyThisBrand: "battery + speaker", needs: [], risks: [], provocations: [],
  tags: { angle: "a1", format: "tiktok", style: "ugc", structure: "demo", tone: "playful", audio: "vo_led", modality: "ai_video" },
};

const draft = (endLine: string) => ({
  beats: [{ label: "hook", text: "tap" }],
  vo: "Make a beat on the bus.",
  music: { mood: "lofi", bpm: 90, lengthSec: 16 },
  styleRules: { palette: { bg: "#111111", fg: "#f5f0e6", accent: "#ff5a1f" }, lighting: "window", lens: "phone", texture: "grain", typeTreatment: "bold" },
  fontFamily: "Space Grotesk",
  shots: [1, 2, 3, 4, 5].map((i) => ({ id: `s${i}`, durationSec: 2.6, see: "x", camera: "handheld", method: "ai_video", showsProduct: i === 1, transition: "cut", framing: "mid", blocking: "subject centre", acting: "natural", background: "wall", focus: "background soft", light: "soft key", worldMovement: "dust", sfx: "room tone", locationId: "room" })),
  altHookShotId: "s2",
  cameraRule: "window frame-left",
  fixedPositions: "device centre",
  endCard: { line: endLine },
});

const pass = () => ({
  scores: Object.fromEntries(["hook", "one_message", "shot_economy", "concept_match", "brand_presence", "copy"].map((k) => [k, { score: 5, reason: "" }])),
  hardFails: [],
  fixes: [],
});

describe("writeScript", () => {
  test("a mechanical problem forces a revision even when the judge is happy", async () => {
    const p = fakeProviders({
      script_draft: () => draft("Make noise."),
      script_judge: pass,
      script_revise: (r) => {
        expect(r.user).toContain("brand:");
        return draft("EP-133 K.O. II");
      },
    });
    const out = await writeScript(concept, dossier(), brief(), p, testCtx(), {
      config: loadConfig(),
      cards: { formats: loadFormatCards(), styles: loadStyleCards() },
    });
    expect(out.exit).toBe("pass");
    expect(out.script.endCard.line).toBe("EP-133 K.O. II");
    expect(out.script.format).toBe("tiktok");
    expect(out.script.aspect).toBe("9:16");
    expect(out.script.durationSec).toBeCloseTo(15, 5);
    expect(p.calls.json.filter((x) => x === "script_revise")).toHaveLength(1);
  });
});

describe("code scene fields", () => {
  test("explicit kinetic_type lines from the model land in codeScene.props", async () => {
    const d = draft("EP-133 K.O. II");
    d.shots[2] = { ...d.shots[2], method: "code_scene", codeScene: { component: "kinetic_type", lines: ["loops: 347", "songs: 0"] } } as never;
    const p = fakeProviders({ script_draft: () => d, script_judge: pass });
    const out = await writeScript(concept, dossier(), brief(), p, testCtx(), { config: loadConfig(), cards: { formats: loadFormatCards(), styles: loadStyleCards() } });
    expect(out.script.shots[2].codeScene).toEqual({ component: "kinetic_type", props: { lines: ["loops: 347", "songs: 0"] } });
  });
});

describe("brief call to action", () => {
  test("a CTA stated in the brief always reaches the end card", async () => {
    const p = fakeProviders({ script_draft: () => draft("EP-133 K.O. II"), script_judge: pass });
    const out = await writeScript(concept, dossier(), brief({ constraints: { cta: "Pre-order at teenage.engineering" } }), p, testCtx(), {
      config: loadConfig(),
      cards: { formats: loadFormatCards(), styles: loadStyleCards() },
    });
    expect(out.script.endCard.cta).toBe("Pre-order at teenage.engineering");
  });
});
