/** Mechanical script checks (spec §7 B1): run before the judge; any problem forces a revision. */
import type { FormatCard } from "../cards/load";
import { type Dossier, ROW_FIELDS, type Script } from "../core/types";

const GENERIC = new Set(["the", "and", "for", "inc", "ltd", "app", "co"]);

/** Distinctive tokens of a brand name ("Teenage Engineering EP-133 K.O. II" → teenage, engineering, ep-133). */
export function brandTokens(name: string): string[] {
  return name
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.replace(/[^\p{L}\p{N}-]/gu, ""))
    .filter((t) => t.length >= 3 && !GENERIC.has(t));
}

export function scriptTotalSec(s: Script, endCardSec: number): number {
  return s.shots.reduce((a, x) => a + x.durationSec, 0) + endCardSec;
}

/** The length a script aims for: the brief's stated length, else the format's low end clamped into the run range. */
export function targetFor(card: FormatCard, briefLengthSec: number | undefined, range: readonly [number, number] | null | undefined): number {
  if (briefLengthSec) return briefLengthSec;
  const base = card.lengthSec[0];
  return range ? Math.min(range[1], Math.max(range[0], base)) : base;
}

export function checkScript(
  s: Script,
  card: FormatCard,
  d: Dossier,
  brandName: string,
  o: { endCardSec: number; targetSec?: number; lengthRange?: readonly [number, number] | null },
): string[] {
  const problems: string[] = [];
  const total = scriptTotalSec(s, o.endCardSec);
  if (o.lengthRange && (total < o.lengthRange[0] - 0.05 || total > o.lengthRange[1] + 0.05)) {
    problems.push(`duration: ${total.toFixed(1)}s is outside ${o.lengthRange[0]}–${o.lengthRange[1]}s (every video must be in this range)`);
  }
  const target = o.targetSec ?? card.lengthSec[0];
  if (Math.abs(total - target) > target * 0.1) {
    problems.push(`duration: shots + end card = ${total.toFixed(1)}s, target ${target}s (±10%); adjust shot durations`);
  }
  for (const shot of s.shots) {
    if (shot.durationSec < 0.8 || shot.durationSec > card.maxShotSec) {
      problems.push(`maxShotSec: shot ${shot.id} is ${shot.durationSec}s; ${card.id} shots must be 0.8–${card.maxShotSec}s`);
    }
    if (shot.method === "code_scene" && !shot.codeScene) problems.push(`code_scene: shot ${shot.id} is a code scene but has no codeScene component`);
    if (shot.method === "real_asset" && !d.assets.some((a) => a.path === shot.assetRef && a.usableAsReference)) {
      problems.push(`real_asset: shot ${shot.id} references "${shot.assetRef}", which is not a usable asset; use one of the listed asset paths`);
    }
    if (shot.overlay && shot.overlay.length > 60) problems.push(`overlay: shot ${shot.id} overlay is ${shot.overlay.length} chars; max 60`);
  }
  if (s.vo) {
    const words = s.vo.trim().split(/\s+/).length;
    if (words > 2.6 * total) problems.push(`vo: ${words} words is too many for ${total.toFixed(0)}s (max ${Math.floor(2.6 * total)})`);
  }
  const text = [s.vo ?? "", ...s.shots.map((x) => x.overlay ?? ""), s.endCard.line, s.endCard.cta ?? ""].join(" ").toLowerCase();
  if (!brandTokens(brandName).some((t) => text.includes(t))) problems.push(`brand: "${brandName}" never appears in voiceover, overlays or end card`);
  if (!s.shots.some((x) => x.id === s.altHookShotId)) problems.push(`altHookShotId: "${s.altHookShotId}" is not a shot id`);
  for (const shot of s.shots.filter((x) => x.method === "ai_video")) {
    const missing = ROW_FIELDS.filter((f) => !shot[f]?.trim());
    if (missing.length) problems.push(`shot_rows: ${shot.id} missing ${missing.join(", ")}`);
  }
  if (!s.cameraRule?.trim()) problems.push("camera_rule: the script needs one camera rule that holds for the whole film");
  if (!s.fixedPositions?.trim()) problems.push("fixed_positions: the script needs fixed positions for people and the product");
  return problems;
}

const truncateWords = (text: string, max: number) => {
  if (text.length <= max) return text;
  const cut = text.slice(0, max + 1);
  const at = cut.lastIndexOf(" ");
  return (at > max * 0.5 ? cut.slice(0, at) : text.slice(0, max)).trim();
};

/**
 * Deterministic repair for a script the critique loop couldn't fix in time (spec §7 B1 gate):
 * fixes every mechanical problem checkScript reports, without another model call.
 */
export function repairScript(s: Script, card: FormatCard, d: Dossier, brandName: string, o: { endCardSec: number; targetSec?: number }): Script {
  const target = (o.targetSec ?? card.lengthSec[0]) - o.endCardSec;
  const clamp = (x: number) => Math.min(card.maxShotSec, Math.max(0.8, x));
  let shots = s.shots.map((x) => {
    let shot = { ...x, ...(x.overlay ? { overlay: truncateWords(x.overlay, 60) } : {}) };
    if (shot.method === "real_asset" && !d.assets.some((a) => a.path === shot.assetRef && a.usableAsReference)) {
      const { assetRef: _drop, ...rest } = shot;
      shot = { ...rest, method: "ai_video" as const };
    }
    if (shot.method === "code_scene" && !shot.codeScene) {
      shot = { ...shot, codeScene: { component: "kinetic_type" as const, props: { lines: [shot.overlay ?? s.endCard.line] } } };
    }
    return { ...shot, durationSec: clamp(shot.durationSec) };
  });
  // Scale to the target, re-clamp, then pad with type shots or trim from the end until it fits.
  for (let i = 0; i < 3; i++) {
    const sum = shots.reduce((a, x) => a + x.durationSec, 0);
    shots = shots.map((x) => ({ ...x, durationSec: clamp((x.durationSec * target) / sum) }));
  }
  let sum = shots.reduce((a, x) => a + x.durationSec, 0);
  let k = 1;
  while (target - sum > 0.05) {
    const dur = Math.max(0.8, Math.min(card.maxShotSec, target - sum));
    shots.push({ id: `fill${k++}`, durationSec: dur, see: "brand line", camera: "static", method: "code_scene", showsProduct: false, transition: "cut", codeScene: { component: "kinetic_type", props: { lines: [s.endCard.line] } } });
    sum += dur;
  }
  while (sum - target > target * 0.1 && shots.length > 1) sum -= shots.pop()!.durationSec;
  const total = shots.reduce((a, x) => a + x.durationSec, 0) + o.endCardSec;
  const maxWords = Math.floor(2.6 * total);
  const vo = s.vo ? s.vo.trim().split(/\s+/).slice(0, maxWords).join(" ") : undefined;
  const text = [vo ?? "", ...shots.map((x) => x.overlay ?? ""), s.endCard.line, s.endCard.cta ?? ""].join(" ").toLowerCase();
  const endCard = brandTokens(brandName).some((t) => text.includes(t)) ? s.endCard : { ...s.endCard, line: brandName };
  const altHookShotId = shots.some((x) => x.id === s.altHookShotId) ? s.altHookShotId : (shots[1] ?? shots[0]).id;
  // Empty shot-row fields get conservative defaults from the style rules.
  const defaults: Record<(typeof ROW_FIELDS)[number], string> = {
    framing: "mid",
    blocking: "subject centre frame",
    acting: "natural, minimal",
    background: "simple, uncluttered",
    focus: "background soft",
    light: s.styleRules.lighting,
    worldMovement: "subtle ambient movement",
    sfx: "room tone",
    locationId: "main",
  };
  const rowed = shots.map((x) => (x.method === "ai_video" ? { ...x, ...Object.fromEntries(ROW_FIELDS.map((f) => [f, x[f]?.trim() ? x[f] : defaults[f]])) } : x));
  return {
    ...s,
    shots: rowed,
    vo,
    endCard,
    altHookShotId,
    durationSec: total,
    cameraRule: s.cameraRule?.trim() || "keep screen direction consistent; never cross the line",
    fixedPositions: s.fixedPositions?.trim() || rowed.find((x) => x.blocking)?.blocking || "subject centre frame",
  };
}
