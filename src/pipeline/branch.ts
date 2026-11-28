/** One video, end to end (spec §5 branches): script → storyboard → P1 → animatic → production → edit → review. */
import { existsSync } from "node:fs";
import { fallbackVideo } from "../media/ffmpeg";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import type { Config } from "../config";
import type { Barrier } from "../core/barrier";
import type { Board } from "../steps/p1-diversity";
import type { Frame } from "../steps/b2-storyboard";
import type { RunClock } from "../core/clock";
import { readJson, writeJson } from "../core/runfs";
import type { Tracer } from "../core/trace";
import { type Brief, type BranchResult, BranchResult as BranchResultSchema, type Concept, type Dossier, Script, type StyleId, type Timeline } from "../core/types";
import type { Providers, StepCtx } from "../providers/types";
import { writeScript } from "../steps/b1-script";
import { Treatment, writeTreatment } from "../steps/b1a-treatment";
import { loadPersonas, personaById } from "../cards/personas";
import { storyboard, StoryboardResult } from "../steps/b2-storyboard";
import { animatic, brandLogo } from "../steps/b3-animatic";
import { restyle } from "../steps/p1-diversity";
import type { Cards } from "../steps/s3-concepts";
import { buildTimeline } from "../timeline/build";
import { productionFinish } from "./finish";
import type { Renderer } from "./render";

export type BranchDeps = {
  p: Providers;
  config: Config;
  cards: Cards;
  render: Renderer;
  tracer: Tracer;
  clock: RunClock;
  seed: number;
  workDir: string;
  dev: boolean;
  runRoot: string;
  brief: Brief;
  dossier: Dossier;
  barrier: Barrier<Board>;
  crossCheck: (boards: Map<number, Board>) => Promise<{ restyle: number | null; reason: string }>;
  /** The brief's checked product sheet, shared by every branch (spec §3.1); null when there is none. */
  productSheet?: Promise<Frame | null>;
  /** Production + edit + review (Tasks 10–11). Returns the final path, its score and fallbacks used. */
  finish?: (a: FinishArgs) => Promise<{ finalPath: string; score: number; result: BranchResult["result"]; usedFallbacks: string[] }>;
};

export type FinishArgs = { n: number; script: Script; sb: StoryboardResult; dir: string; ctx: (name: string) => StepCtx; animaticPath: string; deps: BranchDeps; style: StyleId };

export async function runBranch(n: number, concept: Concept, deps: BranchDeps): Promise<BranchResult> {
  const dir = join(deps.runRoot, "branches", `${n}-${concept.tags.style}`);
  const done = await readJson(join(dir, "result.json"), BranchResultSchema);
  if (done) {
    deps.barrier.withdraw();
    return done;
  }
  await mkdir(dir, { recursive: true });
  const clock = deps.clock.fork();
  const ctx = (name: string): StepCtx => ({ step: deps.tracer.step(name, { stage: "branch", branch: n }), clock, seed: deps.seed + n, workDir: deps.workDir, dev: deps.dev });
  let arrived = false;
  try {
    await writeJson(join(dir, "concept.json"), (await import("../core/types")).Concept, concept);

    clock.startStep("script");
    const persona = personaById(concept.persona) ?? loadPersonas()[(n - 1) % loadPersonas().length];
    const treatment =
      (await readJson(join(dir, "treatment.json"), Treatment)) ??
      (await (async () => {
        const c = ctx("B1a.treatment");
        const t = await writeTreatment(concept, persona, deps.dossier, deps.brief, deps.cards, deps.p, c, deps.config);
        c.step.end();
        await writeJson(join(dir, "treatment.json"), Treatment, t);
        return t;
      })());
    let script =
      (await readJson(join(dir, "script.json"), Script)) ??
      (await (async () => {
        const c = ctx("B1.script");
        const s = (await writeScript(concept, deps.dossier, deps.brief, deps.p, c, { config: deps.config, cards: deps.cards, persona, treatment })).script;
        c.step.end();
        await writeJson(join(dir, "script.json"), Script, s);
        return s;
      })());

    clock.startStep("storyboard");
    const board = async (s: Script, name: string) => {
      const c = ctx(name);
      const sheet = deps.productSheet ? await deps.productSheet.catch(() => null) : null;
      const r = await storyboard(s, deps.dossier, deps.p, c, { config: deps.config, cards: deps.cards, render: deps.render, branchDir: dir, styleId: concept.tags.style, productSheet: sheet, treatment });
      c.step.end();
      await writeJson(join(dir, "storyboard.json"), StoryboardResult, r);
      return r;
    };
    let sb = (await readJson(join(dir, "storyboard.json"), StoryboardResult)) ?? (await board(script, "B2.storyboard"));

    arrived = true;
    const heroPath = join(dir, "board", "hero.png");
    const boards = await deps.barrier.arrive(n, { boardPath: sb.boardPath, ...(sb.hero && existsSync(heroPath) ? { heroPath } : {}) });
    const verdict = await deps.crossCheck(boards).catch(() => ({ restyle: null, reason: "" }));
    if (verdict.restyle === n && !clock.shouldFallback("storyboard")) {
      const c = ctx("P1.restyle");
      script = await restyle(script, verdict.reason, deps.p, c).catch(() => script);
      c.step.set({ decision: "restyled after cross-board check" });
      c.step.end();
      await writeJson(join(dir, "script.json"), Script, script);
      sb = await board(script, "B2.storyboard.restyled");
    }

    clock.startStep("animatic");
    const a = ctx("B3.animatic");
    const animaticPath = await animatic(sb, deps.dossier, deps.config, deps.render, join(dir, "animatic.mp4"));
    a.step.set({ outputs: { animaticPath } });
    a.step.end();

    const fin = await (deps.finish ?? productionFinish)({ n, script: sb.script, sb, dir, ctx, animaticPath, deps, style: concept.tags.style });
    const result: BranchResult = {
      branch: n,
      conceptId: concept.id,
      slug: concept.tags.style,
      idea: concept.idea,
      format: concept.tags.format,
      style: concept.tags.style,
      finalPath: fin.finalPath,
      animaticPath,
      storyboardPath: sb.boardPath,
      score: fin.score,
      result: fin.result,
      usedFallbacks: [...(sb.switched.length ? [`switched:${sb.switched.join(",")}`] : []), ...fin.usedFallbacks],
    };
    await writeJson(join(dir, "result.json"), BranchResultSchema, result);
    return result;
  } catch (err) {
    if (!arrived) deps.barrier.withdraw();
    const rescued = await rescueBranch(n, concept, deps, `error: ${err instanceof Error ? err.message : String(err)}`.slice(0, 200)).catch(() => null);
    if (rescued) return rescued;
    return emergency(n, concept, dir, deps, ctx, err);
  }
}

/** Best artifact already on disk for a branch: finished result > storyboard stills > animatic. */
export async function rescueBranch(n: number, concept: Concept, deps: BranchDeps, why: string): Promise<BranchResult> {
  const dir = join(deps.runRoot, "branches", `${n}-${concept.tags.style}`);
  const done = await readJson(join(dir, "result.json"), BranchResultSchema);
  if (done) return done;
  const c = deps.tracer.step("branch.rescue", { stage: "branch", branch: n });
  const base = { branch: n, conceptId: concept.id, slug: concept.tags.style, idea: concept.idea, format: concept.tags.format, style: concept.tags.style, result: null };
  const sb = await readJson(join(dir, "storyboard.json"), StoryboardResult);
  if (sb) {
    try {
      const t = buildTimeline(sb.script, { frames: sb.frames }, { logoUrl: brandLogo(deps.dossier) }, deps.config);
      const finalPath = await deps.render.renderTimeline(t, join(dir, "rescue.mp4"));
      c.set({ decision: `${why}: stills from storyboard` });
      c.end();
      return { ...base, finalPath, storyboardPath: sb.boardPath, score: sb.boardScore, usedFallbacks: [`${why}:stills`] };
    } catch {
      /* fall through */
    }
  }
  if (existsSync(join(dir, "animatic.mp4"))) {
    c.set({ decision: `${why}: animatic` });
    c.end();
    return { ...base, finalPath: join(dir, "animatic.mp4"), score: sb?.boardScore ?? 0, usedFallbacks: [`${why}:animatic`] };
  }
  c.set({ decision: `${why}: emergency type card` });
  c.end();
  return emergency(n, concept, dir, deps, (name) => ({ step: deps.tracer.step(name, { stage: "branch", branch: n }), clock: deps.clock, seed: deps.seed, workDir: deps.workDir, dev: deps.dev }), new Error(why));
}

/** Last resort so a run always delivers N videos: the concept's hook as kinetic type plus the end card. */
async function emergency(n: number, concept: Concept, dir: string, deps: BranchDeps, ctx: (n: string) => StepCtx, err: unknown): Promise<BranchResult> {
  const c = ctx("branch.emergency");
  c.step.set({ decision: `emergency: ${err instanceof Error ? err.message : String(err)}`.slice(0, 500) });
  // Brand copy, never the concept's production notes.
  const lines = [deps.brief.name, deps.dossier.brand.tagline].filter((x): x is string => !!x);
  const pal = deps.dossier.brand.palette;
  const t: Timeline = {
    aspect: deps.cards.formats[concept.tags.format].aspect,
    fps: 30,
    fontFamily: "Inter",
    palette: { bg: pal[1] ?? "#111111", fg: pal[2] ?? "#f5f0e6", accent: pal[0] ?? "#ff5a1f" },
    shots: [{ id: "e1", durationSec: 4, kind: "code", code: { component: "kinetic_type", props: { lines } } }],
    endCard: { line: deps.brief.name, durationSec: deps.config.render.endCardSec },
  };
  await mkdir(dir, { recursive: true });
  let finalPath: string;
  try {
    finalPath = await deps.render.renderTimeline(t, join(dir, "final.mp4"));
  } catch (renderErr) {
    // The renderer itself is failing: an ffmpeg slideshow of any storyboard frames (or a brand-colour card).
    const sb = await readJson(join(dir, "storyboard.json"), StoryboardResult);
    const frames = Object.values(sb?.frames ?? {}).map((f) => f.path).filter((p) => existsSync(p));
    finalPath = await fallbackVideo(frames, t.aspect, sb?.script.durationSec ?? 6, t.palette.bg, join(dir, "final.mp4"));
    c.step.set({ decision: `emergency: ffmpeg fallback (${frames.length} frames) after renderer error: ${renderErr instanceof Error ? renderErr.message : String(renderErr)}`.slice(0, 400) });
  }
  c.step.end();
  const result: BranchResult = {
    branch: n, conceptId: concept.id, slug: concept.tags.style, idea: concept.idea, format: concept.tags.format, style: concept.tags.style,
    finalPath, score: 0, result: null, usedFallbacks: ["emergency"],
  };
  await writeJson(join(dir, "result.json"), BranchResultSchema, result).catch(() => undefined);
  return result;
}

