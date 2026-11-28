/** One brief → N ranked videos + traces.json (spec §5): shared steps, N parallel branches, portfolio steps. */
import { existsSync } from "node:fs";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { z } from "zod";
import { loadFormatCards, loadProvocations, loadStyleCards } from "../cards/load";
import { type Config, loadConfig } from "../config";
import type { BudgetKey } from "../config/budgets";
import { Barrier } from "../core/barrier";
import { RunClock } from "../core/clock";
import { makeRng } from "../core/rng";
import { readJson, runPaths, writeJson } from "../core/runfs";
import { Tracer } from "../core/trace";
import { Angle, Brief, Concept, Dossier, ScoredConcept, type Summary } from "../core/types";
import { HISTORY_DIR, readHistory, readStyleCounts } from "../history/history";
import { createProviders } from "../providers/media";
import type { Providers, StepCtx } from "../providers/types";
import { deliver } from "../steps/p3-deliver";
import { rank } from "../steps/p2-rank";
import { type Board, crossBoardCheck } from "../steps/p1-diversity";
import { productSheet } from "../steps/b2a-refs";
import { Frame } from "../steps/b2-storyboard";
import { intake } from "../steps/s0-intake";
import { research } from "../steps/s1-research";
import { angles as writeAngles } from "../steps/s2-angles";
import { conceptPool, planSlots } from "../steps/s3-concepts";
import { assignPersonas } from "../cards/personas";
import { selectStep } from "../steps/s4-select";
import { type BranchDeps, rescueBranch, runBranch } from "./branch";
import { type Renderer, remotionRenderer } from "./render";

export type RunOpts = {
  count: number;
  seed?: number;
  dev?: boolean;
  configPath?: string;
  config?: Config;
  resume?: string;
  outputsDir?: string;
  historyDir?: string;
  providers?: Providers;
  render?: Renderer;
  finish?: BranchDeps["finish"];
};

const RunMeta = z.object({ brief: z.string(), seed: z.number(), count: z.number(), dev: z.boolean(), startedAt: z.string() });

export async function runBrief(briefPath: string, o: RunOpts): Promise<Summary> {
  const meta = o.resume ? await readJson(join(o.resume, "run.json"), RunMeta) : undefined;
  const seed = meta?.seed ?? o.seed ?? Math.floor(Math.random() * 2 ** 31);
  const count = meta?.count ?? o.count;
  const dev = meta?.dev ?? !!o.dev;
  const config = o.config ?? loadConfig({ profile: dev ? "dev" : undefined, overridePath: o.configPath });
  const slug = basename(briefPath).replace(/\.md$/i, "");
  const runId = o.resume ? basename(o.resume) : `${new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19)}-s${seed}`;
  const runDir = o.resume ?? join(o.outputsDir ?? "outputs", slug, runId);
  const paths = runPaths(runDir);
  const historyDir = o.historyDir ?? HISTORY_DIR;
  await mkdir(paths.work, { recursive: true });
  if (!meta) await writeFile(paths.file("run.json"), JSON.stringify({ brief: briefPath, seed, count, dev, startedAt: new Date().toISOString() }, null, 2));

  const p = o.providers ?? createProviders(config);
  const render = o.render ?? (await remotionRenderer(config.limits.render));
  const tracer = new Tracer(runDir, { brief: briefPath, run_id: runId, config: { count, seed, dev, profile: dev ? "dev" : "base", resumed: !!o.resume } });
  const clock = new RunClock({ budgets: config.budgets, targetMs: config.run.targetMs, hardCapMs: config.run.hardCapMs });
  const ctx = (name: string, stage: "shared" | "portfolio" = "shared"): StepCtx => ({ step: tracer.step(name, { stage }), clock, seed, workDir: paths.work, dev });
  const cards = { formats: loadFormatCards(), styles: loadStyleCards() };
  const rng = makeRng(seed);

  /** Reuse a step's validated output on resume; otherwise compute, persist and trace it. */
  async function cached<T>(file: string, schema: z.ZodType<T>, name: string, budget: BudgetKey | null, fn: (c: StepCtx) => Promise<T>): Promise<T> {
    const hit = await readJson(paths.file(file), schema);
    const c = ctx(name);
    if (hit !== undefined) {
      c.step.set({ decision: "resumed" });
      c.step.end();
      return hit;
    }
    if (budget) clock.ensureStarted(budget);
    const out = await fn(c);
    await writeJson(paths.file(file), schema, out);
    c.step.end();
    return out;
  }

  const brief = await cached("brief.json", Brief, "S0.intake", null, (c) => intake(briefPath, p, c));
  const dossier = await cached("dossier.json", Dossier, "S1.research", "research", (c) => research(brief, p, c, { assetsDir: join(runDir, "assets") }));
  // B2a product sheet (spec §3.1): one per brief, made while angles and concepts are written; every branch waits for it.
  const SheetFile = z.object({ sheet: Frame.nullable() });
  const sheetP: Promise<Frame | null> = !config.loops.productSheet
    ? Promise.resolve(null)
    : (async () => {
        const hit = await readJson(paths.file("product_sheet.json"), SheetFile);
        if (hit) return hit.sheet;
        const c = ctx("B2a.product_sheet");
        const sheet = await productSheet(dossier, p, c, config.thresholds.pass).catch(() => null);
        if (sheet) {
          await mkdir(join(runDir, "refs"), { recursive: true });
          await copyFile(sheet.path, join(runDir, "refs", "product_sheet.png")).catch(() => undefined);
        }
        await writeJson(paths.file("product_sheet.json"), SheetFile, { sheet });
        c.step.end();
        return sheet;
      })().catch(() => null);
  const history = await readHistory(slug, historyDir);
  const styleCounts = await readStyleCounts(historyDir);
  const angleList = await cached("angles.json", z.array(Angle), "S2.angles", "concepts", (c) => writeAngles(dossier, brief, p, c, config));
  const provocations = loadProvocations();
  const pool = await cached("concepts.json", z.array(ScoredConcept), "S3.concepts", "concepts", (c) =>
    conceptPool(planSlots(count, brief, cards, history, styleCounts, dossier, rng, config.loops.poolMin), angleList, dossier, brief, p, c, { cards, provocations, history, rng, config }),
  );
  const selected = await cached("selected.json", z.array(Concept), "S4.select", "concepts", async (c) => {
    const picks = (await selectStep(pool, count, c, { p, brief, dossier, angles: angleList, history, cards, provocations, rng, config })).selected;
    // One director persona per branch, distinct within the run (spec §2.2).
    const personas = assignPersonas(picks.length, rng);
    return picks.map((concept, i) => ({ ...concept, persona: personas[i].id }));
  });

  const barrier = new Barrier<Board>(selected.length, Math.round(config.budgets.storyboard * 0.5));
  let check: Promise<{ restyle: number | null; reason: string }> | null = null;
  const crossCheck = (boards: Map<number, Board>) => {
    check ??= (async () => {
      const c = ctx("P1.cross_board", "portfolio");
      const r = await crossBoardCheck(boards, p, c, config).catch(() => ({ restyle: null, reason: "check failed" }));
      c.step.end();
      return r;
    })();
    return check;
  };

  const deps: BranchDeps = { p, config, cards, render, tracer, clock, seed, workDir: paths.work, dev, runRoot: runDir, brief, dossier, barrier, crossCheck, productSheet: sheetP, finish: o.finish };
  // Branches settle independently; a watchdog rescues whatever hasn't finished by config.run.watchdogMs.
  const finished = new Map<number, Awaited<ReturnType<typeof runBranch>>>();
  const branches = selected.map((concept, i) => runBranch(i + 1, concept, deps).then((r) => (finished.set(i + 1, r), r)));
  const watchdogIn = Math.max(0, config.run.watchdogMs - clock.elapsed());
  let timer: NodeJS.Timeout | undefined;
  const fired = await Promise.race([
    Promise.allSettled(branches).then(() => false),
    new Promise<boolean>((r) => {
      timer = setTimeout(() => r(true), watchdogIn);
    }),
  ]);
  if (timer) clearTimeout(timer);
  if (fired) {
    const w = ctx("watchdog", "portfolio");
    w.step.set({ decision: `watchdog: ${selected.length - finished.size} of ${selected.length} branches unfinished at ${Math.round(clock.elapsed() / 1000)}s` });
    w.step.end();
  }
  const results = (
    await Promise.all(
      selected.map((concept, i) => finished.get(i + 1) ?? rescueBranch(i + 1, concept, deps, fired ? "watchdog" : "branch_failed").catch(() => null)),
    )
  ).filter((r): r is NonNullable<typeof r> => !!r);

  const rc = ctx("P2.rank", "portfolio");
  const ranked = await rank(results, p, rc, paths.work, { judge: !fired && !clock.pastHardCap() });
  rc.step.end();
  return deliver(ranked.ordered, ranked.topPick, { runDir, runId, briefSlug: slug, tracer, concepts: selected, historyDir });
}

export async function readRunMeta(runDir: string) {
  return existsSync(join(runDir, "run.json")) ? RunMeta.parse(JSON.parse(await readFile(join(runDir, "run.json"), "utf8"))) : undefined;
}
