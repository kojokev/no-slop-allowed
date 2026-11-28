/** Script + media → Remotion Timeline. Clips win over stills; stills get a camera move; code scenes render in code. */
import type { Config } from "../config";
import type { CaptionCue, Script, Timeline } from "../core/types";
import type { MediaOut } from "../providers/types";

type Motion = NonNullable<Timeline["shots"][number]["motion"]>;
const CYCLE: Motion[] = ["push_in", "pan_left", "pull_out", "pan_right"];

export function motionFor(camera: string, index: number): Motion {
  const c = camera.toLowerCase();
  if (/pull|zoom out|dolly out|reveal wide/.test(c)) return "pull_out";
  if (/(pan|track|truck|slide)\s*(to the\s*)?left/.test(c)) return "pan_left";
  if (/(pan|track|truck|slide)\s*(to the\s*)?right/.test(c)) return "pan_right";
  if (/push|zoom in|dolly in|close in|creep/.test(c)) return "push_in";
  return CYCLE[index % CYCLE.length];
}

/** Greedy word wrap so kinetic type stays big: each line at most `max` chars (a longer single word stays whole). */
export function wrapLines(lines: string[], max = 14): string[] {
  return lines.flatMap((line) => {
    const words = line.trim().split(/\s+/).filter(Boolean);
    const out: string[] = [];
    let cur = "";
    for (const w of words) {
      if (cur && `${cur} ${w}`.length > max) {
        out.push(cur);
        cur = w;
      } else cur = cur ? `${cur} ${w}` : w;
    }
    if (cur) out.push(cur);
    return out;
  });
}

const asLines = (v: unknown): string[] => (Array.isArray(v) ? v.map(String).filter(Boolean) : typeof v === "string" && v ? [v] : []);

export type TimelineMedia = {
  frames: Record<string, { url?: string; path: string }>;
  clips?: Record<string, MediaOut | null>;
  musicUrl?: string;
  voUrl?: string;
  voDurationSec?: number;
  captions?: CaptionCue[];
};

export function buildTimeline(s: Script, m: TimelineMedia, brand: { logoUrl?: string }, config: Config): Timeline {
  return {
    aspect: s.aspect,
    fps: 30,
    fontFamily: s.fontFamily,
    palette: s.styleRules.palette,
    shots: s.shots.map((shot, i) => {
      const base = { id: shot.id, durationSec: shot.durationSec, ...(shot.overlay ? { overlay: shot.overlay } : {}) };
      const clip = m.clips?.[shot.id];
      if (clip) return { ...base, kind: "clip" as const, src: clip.url };
      if (shot.method === "code_scene" && shot.codeScene) {
        if (shot.codeScene.component !== "kinetic_type") return { ...base, kind: "code" as const, code: shot.codeScene };
        // Safety net: a type scene with no lines takes its overlay (and then doesn't repeat it as an overlay).
        const own = asLines(shot.codeScene.props.lines);
        const lines = wrapLines(own.length ? own : [shot.overlay ?? shot.see.split(/[.,;]/)[0]]);
        const { overlay: _drop, ...rest } = base as typeof base & { overlay?: string };
        return { ...(own.length ? base : rest), kind: "code" as const, code: { ...shot.codeScene, props: { ...shot.codeScene.props, lines } } };
      }
      const frame = m.frames[shot.id];
      if (frame?.url) return { ...base, kind: "still" as const, src: frame.url, motion: motionFor(shot.camera, i) };
      // Nothing usable: a type card carrying the shot's overlay (or a short description) keeps the cut intact.
      return { ...base, kind: "code" as const, code: { component: "kinetic_type" as const, props: { lines: [shot.overlay ?? shot.see.split(/[.,;]/)[0].slice(0, 36)] } } };
    }),
    ...(m.captions?.length ? { captions: m.captions } : {}),
    ...(m.musicUrl ? { musicUrl: m.musicUrl } : {}),
    ...(m.voUrl ? { voUrl: m.voUrl, voStartSec: 0.3, ...(m.voDurationSec ? { voDurationSec: m.voDurationSec } : {}) } : {}),
    mix: { musicVolume: config.render.musicVolume, duckedVolume: config.render.musicDuckedVolume },
    endCard: { line: s.endCard.line, ...(s.endCard.cta ? { cta: s.endCard.cta } : {}), ...(brand.logoUrl ? { logoUrl: brand.logoUrl } : {}), durationSec: config.render.endCardSec },
  };
}
