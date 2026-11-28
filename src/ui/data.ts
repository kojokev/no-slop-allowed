/** Reads run folders for the live dashboard. Read-only; never touches anything outside the outputs folder. */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { isAbsolute, join, relative, resolve } from "node:path";
import { personaById } from "../cards/personas";

const RECENT_MS = 3 * 60_000;

function json<T = unknown>(path: string): T | undefined {
  try {
    return JSON.parse(readFileSync(path, "utf8")) as T;
  } catch {
    return undefined;
  }
}

const isDir = (p: string) => {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
};

const mtime = (p: string) => {
  try {
    return statSync(p).mtimeMs;
  } catch {
    return 0;
  }
};

export type RunStatus = "running" | "done" | "stopped";

export type RunListItem = {
  path: string;
  brief: string;
  runId: string;
  name: string;
  status: RunStatus;
  startedAt?: string;
  updatedAt: number;
  count?: number;
  dev?: boolean;
  videos: number;
};

function statusOf(dir: string): RunStatus {
  if (existsSync(join(dir, "summary.json"))) return "done";
  return Date.now() - mtime(join(dir, "traces.json")) < RECENT_MS ? "running" : "stopped";
}

export function listRuns(outputsDir: string): RunListItem[] {
  if (!isDir(outputsDir)) return [];
  const runs: RunListItem[] = [];
  for (const brief of readdirSync(outputsDir)) {
    const briefDir = join(outputsDir, brief);
    if (brief.startsWith(".") || !isDir(briefDir)) continue;
    for (const runId of readdirSync(briefDir)) {
      const dir = join(briefDir, runId);
      if (!isDir(dir) || !existsSync(join(dir, "run.json"))) continue;
      const meta = json<{ startedAt?: string; count?: number; dev?: boolean }>(join(dir, "run.json"));
      const summary = json<{ videos?: unknown[] }>(join(dir, "summary.json"));
      const b = json<{ name?: string }>(join(dir, "brief.json"));
      runs.push({
        path: `${brief}/${runId}`,
        brief,
        runId,
        name: b?.name ?? brief,
        status: statusOf(dir),
        startedAt: meta?.startedAt,
        updatedAt: Math.max(mtime(join(dir, "traces.json")), mtime(join(dir, "run.json"))),
        count: meta?.count,
        dev: meta?.dev,
        videos: summary?.videos?.length ?? 0,
      });
    }
  }
  return runs.sort((a, b) => b.updatedAt - a.updatedAt);
}

/** A path inside the outputs folder, or null (no traversal, no absolute paths). */
export function resolveFile(outputsDir: string, rel: string): string | null {
  if (!rel || isAbsolute(rel)) return null;
  const root = resolve(outputsDir);
  const full = resolve(root, rel);
  const r = relative(root, full);
  if (r.startsWith("..") || isAbsolute(r)) return null;
  return existsSync(full) ? full : null;
}

type RawCall = { tool: string; status?: string; started_at?: string; duration_ms?: number; result?: unknown };
type RawStep = {
  name: string;
  stage: string;
  branch?: number;
  status?: string;
  started_at?: string;
  ended_at?: string;
  duration_ms?: number;
  decision?: string;
  cost_usd?: number;
  model?: string;
  tool_calls?: RawCall[];
};

const errorOf = (c: RawCall): string | undefined => {
  const r = c.result as { error?: unknown } | null | undefined;
  return r && typeof r === "object" && "error" in r ? String(r.error) : undefined;
};

const FILES = ["storyboard.png", "animatic.mp4", "final.mp4", "cutA.mp4", "cutB.mp4", "rescue.mp4"] as const;

const MEDIA_KIND: Record<string, "image" | "video" | "audio"> = { ".png": "image", ".jpg": "image", ".jpeg": "image", ".webp": "image", ".mp4": "video", ".mp3": "audio", ".wav": "audio" };

export function readRun(outputsDir: string, runPath: string) {
  const dir = resolveFile(outputsDir, runPath);
  if (!dir || !isDir(dir)) throw new Error(`no run at ${runPath}`);
  const rel = (p: string) => relative(resolve(outputsDir), p).split("\\").join("/");
  /** A servable path for a file inside the outputs folder (absolute or cwd-relative), else undefined. */
  const servable = (p: string | undefined | null) => {
    if (!p) return undefined;
    const r = rel(resolve(p));
    return r.startsWith("..") || isAbsolute(r) || !existsSync(resolve(p)) ? undefined : r;
  };
  const trace = json<{ started_at?: string; finished_at?: string | null; steps?: RawStep[]; output_video?: string | null }>(join(dir, "traces.json"));
  const raw = trace?.steps ?? [];
  const live = statusOf(dir) === "running";
  // Only a live run has running work; old traces (no status field) and finished runs are all done.
  const stepStatus = (s: RawStep) => (!live ? "done" : (s.status ?? (s.duration_ms || s.decision ? "done" : "running")));
  const callStatus = (c: RawCall) => (errorOf(c) ? "error" : !live ? "done" : (c.status ?? "done"));

  const steps = raw.map((s) => ({
    name: s.name,
    stage: s.stage,
    branch: s.branch,
    status: stepStatus(s),
    startedAt: s.started_at,
    endedAt: s.ended_at,
    durationMs: s.duration_ms ?? 0,
    decision: s.decision,
    costUsd: s.cost_usd,
    calls: (s.tool_calls ?? []).map((c) => ({ tool: c.tool, status: callStatus(c), startedAt: c.started_at, durationMs: c.duration_ms ?? 0, error: errorOf(c)?.slice(0, 240) })),
  }));

  const inFlight = steps.flatMap((s) => s.calls.filter((c) => c.status === "running").map((c) => ({ step: s.name, branch: s.branch, tool: c.tool, startedAt: c.startedAt })));
  const errors = steps.flatMap((s) => s.calls.filter((c) => c.error).map((c) => ({ step: s.name, branch: s.branch, tool: c.tool, error: c.error as string, at: c.startedAt })));

  const selected = new Set((json<{ id: string }[]>(join(dir, "selected.json")) ?? []).map((c) => c.id));
  const concepts = (json<{ id: string; idea: string; hook?: string; tags: Record<string, string>; quality?: number; hardFails?: string[] }[]>(join(dir, "concepts.json")) ?? []).map((c) => ({
    id: c.id,
    idea: c.idea,
    hook: c.hook,
    tags: c.tags,
    quality: c.quality,
    hardFails: c.hardFails ?? [],
    selected: selected.has(c.id),
  }));

  const branchesDir = join(dir, "branches");
  const branches = (isDir(branchesDir) ? readdirSync(branchesDir) : [])
    .filter((d) => /^\d+-/.test(d) && isDir(join(branchesDir, d)))
    .sort((a, b) => Number.parseInt(a) - Number.parseInt(b))
    .map((d) => {
      const bd = join(branchesDir, d);
      const concept = json<{ id: string; idea: string; hook?: string; tags: Record<string, string>; persona?: string }>(join(bd, "concept.json"));
      const treatment = json<{ core_image?: string; rhythm?: string; never_show?: string[] }>(join(bd, "treatment.json"));
      const script = json<{ durationSec?: number; vo?: string; shots?: { id: string; durationSec: number; method: string; see: string; overlay?: string }[] }>(join(bd, "script.json"));
      const sb = json<{ boardScore?: number; switched?: string[]; decision?: string }>(join(bd, "storyboard.json"));
      const result = json<{ score?: number; usedFallbacks?: string[] }>(join(bd, "result.json"));
      const sbFull = json<{ frames?: Record<string, { path: string }> }>(join(bd, "storyboard.json"));
      const prod = json<{ clips?: Record<string, { path: string } | null>; musicPath?: string; voPath?: string; vo?: string; notes?: string[] }>(join(bd, "production.json"));
      const review = json<{ picked?: string; result?: { scores?: Record<string, { score: number; reason: string }>; hardFails?: string[]; fixes?: string[] }; edits?: unknown[] }>(join(bd, "review.json"));
      const files: Record<string, string> = {};
      for (const f of FILES) if (existsSync(join(bd, f))) files[f.replace(/\.(png|mp4)$/, "")] = rel(join(bd, f));
      return {
        n: Number.parseInt(d),
        dir: rel(bd),
        style: concept?.tags.style ?? d.replace(/^\d+-/, ""),
        format: concept?.tags.format,
        idea: concept?.idea,
        hook: concept?.hook,
        persona: concept?.persona ? (personaById(concept.persona)?.name ?? concept.persona) : undefined,
        treatment: treatment ? { coreImage: treatment.core_image, rhythm: treatment.rhythm, neverShow: treatment.never_show ?? [] } : undefined,
        script: script ? { durationSec: script.durationSec, vo: script.vo, shots: (script.shots ?? []).map((s) => ({ id: s.id, durationSec: s.durationSec, method: s.method, see: s.see, overlay: s.overlay })) } : undefined,
        storyboard: sb ? { score: sb.boardScore, switched: sb.switched ?? [], decision: sb.decision } : undefined,
        result: result ? { score: result.score, fallbacks: result.usedFallbacks ?? [] } : undefined,
        frames: Object.fromEntries(Object.entries(sbFull?.frames ?? {}).flatMap(([id, f]) => { const s = servable(f.path); return s ? [[id, s]] : []; })),
        hero: servable(join(bd, "board", "hero.png")),
        production: prod
          ? {
              clips: Object.fromEntries(Object.entries(prod.clips ?? {}).map(([id, c]) => [id, c ? (servable(c.path) ?? null) : null])),
              music: servable(prod.musicPath),
              vo: servable(prod.voPath),
              notes: prod.notes ?? [],
            }
          : undefined,
        review: review ? { picked: review.picked, scores: review.result?.scores ?? {}, hardFails: review.result?.hardFails ?? [], fixes: review.result?.fixes ?? [], edits: review.edits ?? [] } : undefined,
        files,
      };
    });

  const summary = json<{ topPick: number; videos: { rank: number; branch: number; path: string; idea: string; format: string; style: string; score: number; top_pick: boolean }[] }>(join(dir, "summary.json"));
  type RawDossier = {
    product?: { what?: string; features?: string[]; numbers?: string[]; distinctive?: string[]; price?: string };
    audience?: { who?: string; moments?: string[] };
    voices?: { quote: string; source: string }[];
    brand?: { palette?: string[]; fonts?: string[]; tagline?: string; tone?: string[]; copySamples?: string[]; logoUrl?: string };
    categoryCliches?: string[];
    gaps?: string[];
    assets?: { kind: string; usableAsReference: boolean; path: string; description: string }[];
  };
  const dossier = json<RawDossier>(join(dir, "dossier.json"));
  const meta = json<{ brief?: string; seed?: number; count?: number; dev?: boolean; startedAt?: string }>(join(dir, "run.json"));
  const startedAt = trace?.started_at ?? meta?.startedAt;

  return {
    path: runPath,
    status: statusOf(dir),
    meta,
    brief: json<{ name?: string; description?: string; objective?: string; constraints?: Record<string, unknown> }>(join(dir, "brief.json")),
    productSheet: servable(join(dir, "refs", "product_sheet.png")),
    dossier: dossier
      ? {
          what: dossier.product?.what,
          features: dossier.product?.features ?? [],
          numbers: dossier.product?.numbers ?? [],
          distinctive: dossier.product?.distinctive ?? [],
          price: dossier.product?.price,
          audience: dossier.audience?.who,
          moments: dossier.audience?.moments ?? [],
          voices: dossier.voices ?? [],
          palette: dossier.brand?.palette ?? [],
          fonts: dossier.brand?.fonts ?? [],
          tagline: dossier.brand?.tagline,
          tone: dossier.brand?.tone ?? [],
          copySamples: dossier.brand?.copySamples ?? [],
          cliches: dossier.categoryCliches ?? [],
          gaps: dossier.gaps ?? [],
          references: (dossier.assets ?? []).filter((a) => a.usableAsReference).length,
          assets: (dossier.assets ?? []).map((a) => ({ kind: a.kind, description: a.description, usable: a.usableAsReference, file: servable(a.path) })),
        }
      : undefined,
    angles: json<{ id: string; truth: string }[]>(join(dir, "angles.json")) ?? [],
    concepts,
    branches,
    steps,
    inFlight,
    errors,
    costUsd: steps.reduce((a, s) => a + (s.costUsd ?? 0), 0),
    startedAt,
    finishedAt: trace?.finished_at ?? null,
    media: listMedia(join(dir, "work", "media")).map((m) => ({ ...m, file: rel(m.full) })).map(({ full: _f, ...m }) => m),
    summary: summary ? { topPick: summary.topPick, videos: summary.videos.map((v) => ({ ...v, path: rel(v.path) })) } : undefined,
    now: new Date().toISOString(),
  };
}

function listMedia(dir: string) {
  if (!isDir(dir)) return [];
  return readdirSync(dir)
    .map((f) => ({ f, kind: MEDIA_KIND[f.slice(f.lastIndexOf(".")).toLowerCase()] }))
    .filter((x): x is { f: string; kind: "image" | "video" | "audio" } => !!x.kind)
    .map(({ f, kind }) => ({ full: join(dir, f), kind, at: mtime(join(dir, f)) }))
    .sort((a, b) => b.at - a.at)
    .slice(0, 80);
}

export type RunView = ReturnType<typeof readRun>;
