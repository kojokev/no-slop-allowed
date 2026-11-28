/**
 * S4 core (spec §8): choose N concepts that are both good and different.
 * value = wQ·quality + wD·difference, where difference counts tags against the picks so far
 * (and, at half weight, against recent history). Rules relax in a fixed order when N can't be met.
 */
import type { ConceptTags, FormatId, ScoredConcept } from "../core/types";

const TAG_KEYS: (keyof ConceptTags)[] = ["angle", "format", "style", "structure", "tone", "audio", "modality"];

export function tagDifference(a: ConceptTags, b: ConceptTags): number {
  return TAG_KEYS.filter((k) => a[k] !== b[k]).length / TAG_KEYS.length;
}

export type Relaxation = "angles" | "formats" | "floor:3.0" | "repeat_style" | "fill:below_floor" | "fill:hard_fail";
const ORDER: Relaxation[] = ["angles", "formats", "floor:3.0", "repeat_style"];

export type SelectOpts = {
  history: ConceptTags[];
  lockedFormat?: FormatId;
  floor?: number;
  floorRelaxed?: number;
  wQuality?: number;
  wDifference?: number;
  /** false: report shortfall/unmet rules instead of relaxing (so the caller can try a second pool first). */
  relax?: boolean;
};

export type SelectResult = { selected: ScoredConcept[]; relaxations: Relaxation[]; short: number; unmet: string[] };

type Rules = { angles: boolean; formats: boolean; floor: number; repeatStyle: boolean };

const distinct = (xs: ScoredConcept[], k: keyof ConceptTags) => new Set(xs.map((x) => x.tags[k])).size;

function pick(pool: ScoredConcept[], n: number, o: SelectOpts, rules: Rules): { selected: ScoredConcept[]; unmet: string[] } {
  const wQ = o.wQuality ?? 0.5;
  const wD = o.wDifference ?? 0.5;
  const candidates = pool.filter((c) => c.hardFails.length === 0 && c.quality >= rules.floor && (!o.lockedFormat || c.tags.format === o.lockedFormat));
  const selected: ScoredConcept[] = [];
  if (candidates.length === 0) return { selected, unmet: [] };

  const value = (c: ScoredConcept) => {
    const dSel = selected.length ? Math.min(...selected.map((s) => tagDifference(c.tags, s.tags))) : 1;
    const dHist = o.history.length ? Math.min(...o.history.map((h) => tagDifference(c.tags, h))) : 1;
    return wQ * ((c.quality - 1) / 4) + wD * ((2 * dSel + dHist) / 3);
  };
  const spread = n >= 3;
  const needFormats = () => rules.formats && spread && !o.lockedFormat && distinct(selected, "format") < 2;
  const needAngles = () => rules.angles && spread && distinct(selected, "angle") < 2;

  selected.push(candidates.reduce((a, b) => (b.quality > a.quality ? b : a)));
  while (selected.length < n) {
    const remaining = candidates.filter((c) => !selected.includes(c));
    let allowed = remaining.filter((c) => !selected.some((s) => s.tags.style === c.tags.style));
    if (allowed.length === 0 && rules.repeatStyle) {
      allowed = remaining.filter((c) =>
        selected
          .filter((s) => s.tags.style === c.tags.style)
          // Under a locked format every concept shares the format, so only structure and angle must differ.
          .every((s) => (o.lockedFormat || s.tags.format !== c.tags.format) && s.tags.structure !== c.tags.structure && s.tags.angle !== c.tags.angle),
      );
    }
    if (allowed.length === 0) break;
    if (n - selected.length === 1) {
      // Last slot: if a spread rule is unmet, prefer candidates that fix the most unmet rules.
      const fixes = (c: ScoredConcept) =>
        (needFormats() && !selected.some((s) => s.tags.format === c.tags.format) ? 1 : 0) +
        (needAngles() && !selected.some((s) => s.tags.angle === c.tags.angle) ? 1 : 0);
      const best = Math.max(...allowed.map(fixes));
      if (best > 0) allowed = allowed.filter((c) => fixes(c) === best);
    }
    selected.push(allowed.reduce((a, b) => (value(b) > value(a) ? b : a)));
  }
  const unmet = [...(needFormats() ? ["formats"] : []), ...(needAngles() ? ["angles"] : [])];
  return { selected, unmet };
}

export function selectConcepts(pool: ScoredConcept[], n: number, o: SelectOpts): SelectResult {
  const rules: Rules = { angles: true, formats: true, floor: o.floor ?? 3.5, repeatStyle: false };
  let res = pick(pool, n, o, rules);
  const relaxations: Relaxation[] = [];
  if (o.relax !== false) {
    for (const step of ORDER) {
      if (res.selected.length >= n && res.unmet.length === 0) break;
      relaxations.push(step);
      if (step === "angles") rules.angles = false;
      if (step === "formats") rules.formats = false;
      if (step === "floor:3.0") rules.floor = o.floorRelaxed ?? 3.0;
      if (step === "repeat_style") rules.repeatStyle = true;
      res = pick(pool, n, o, rules);
    }
    // Terminal fill (spec: a run always delivers N): below-floor concepts first, then hard-failed ones, best first.
    const remaining = pool.filter((c) => !res.selected.includes(c) && (!o.lockedFormat || c.tags.format === o.lockedFormat)).sort((a, b) => b.quality - a.quality);
    for (const [kind, group] of [
      ["fill:below_floor", remaining.filter((c) => c.hardFails.length === 0)],
      ["fill:hard_fail", remaining.filter((c) => c.hardFails.length > 0)],
    ] as const) {
      if (res.selected.length >= n || group.length === 0) continue;
      res.selected.push(...group.slice(0, n - res.selected.length));
      relaxations.push(kind);
    }
  }
  return { selected: res.selected, relaxations, short: Math.max(0, n - res.selected.length), unmet: res.unmet };
}
