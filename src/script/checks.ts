/** Mechanical script checks (spec §7 B1): run before the judge; any problem forces a revision. */
import type { FormatCard } from "../cards/load";
import type { Dossier, Script } from "../core/types";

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

export function checkScript(s: Script, card: FormatCard, d: Dossier, brandName: string, o: { endCardSec: number; targetSec?: number }): string[] {
  const problems: string[] = [];
  const total = scriptTotalSec(s, o.endCardSec);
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
  return problems;
}
