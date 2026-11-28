/** P3 Deliver (spec §7): videos in rank order, summary.json, traces.json, history. */
import { copyFile, mkdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { runPaths, writeJson } from "../core/runfs";
import type { Tracer } from "../core/trace";
import { type BranchResult, type Concept, Summary } from "../core/types";
import { appendHistory, bumpStyleCounts } from "../history/history";

const MAX_BYTES = 100 * 1024 * 1024;

export async function deliver(
  ordered: BranchResult[],
  topPick: number,
  o: { runDir: string; runId: string; briefSlug: string; tracer: Tracer; concepts: Concept[]; historyDir: string },
): Promise<Summary> {
  const paths = runPaths(o.runDir);
  await mkdir(paths.videos, { recursive: true });
  const videos = await Promise.all(
    ordered.map(async (r, i) => {
      const path = join(paths.videos, `${String(i + 1).padStart(2, "0")}-${r.format}-${r.style}.mp4`);
      await copyFile(r.finalPath, path);
      const { size } = await stat(path);
      if (size >= MAX_BYTES) throw new Error(`${path} is ${(size / 1e6).toFixed(0)} MB; GitHub limit is 100 MB`);
      return { rank: i + 1, branch: r.branch, path, idea: r.idea, format: r.format, style: r.style, score: r.score, top_pick: r.branch === topPick };
    }),
  );
  const summary: Summary = { briefSlug: o.briefSlug, runId: o.runId, topPick, videos };
  await writeJson(paths.file("summary.json"), Summary, summary);
  await o.tracer.finish({ output_videos: videos, output_video: videos.find((v) => v.top_pick)?.path ?? null });
  await appendHistory(o.briefSlug, { runId: o.runId, at: new Date().toISOString(), concepts: o.concepts.map((c) => ({ idea: c.idea, tags: c.tags })) }, o.historyDir);
  await bumpStyleCounts(o.concepts.map((c) => c.tags.style), o.historyDir);
  return summary;
}
