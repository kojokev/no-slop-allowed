/** P2 Rank (spec §7): order by final score; one judge call over all finals names the top pick. */
import { join } from "node:path";
import { z } from "zod";
import type { BranchResult } from "../core/types";
import { contactSheet, sampleFrames } from "../media/ffmpeg";
import type { Providers, StepCtx } from "../providers/types";

const Pick = z.object({ topPick: z.number().int(), reason: z.string() });

export async function rank(
  results: BranchResult[],
  p: Providers,
  ctx: StepCtx,
  workDir: string,
  opts: { judge?: boolean } = {},
): Promise<{ ordered: BranchResult[]; topPick: number; reason: string }> {
  const ordered = [...results].sort((a, b) => b.score - a.score);
  if (ordered.length < 2) return { ordered, topPick: ordered[0]?.branch ?? 1, reason: "single video" };
  if (opts.judge === false) {
    ctx.step.set({ decision: "ranked by score only (past the deadline)" });
    return { ordered, topPick: ordered[0].branch, reason: "highest score (no time for a judge)" };
  }
  const sheets = await Promise.all(
    ordered.map(async (r) => contactSheet(await sampleFrames(r.finalPath, 8, join(workDir, "rank", `${r.branch}`)), join(workDir, "rank", `${r.branch}.png`), { cols: 4, tileWidth: 240 })),
  ).catch(() => null);
  let topPick = ordered[0].branch;
  let reason = "highest final score";
  if (sheets) {
    const r = await p.llm
      .json(
        {
          system: "You are the creative director picking the single strongest video from a set to show a client first.",
          user: `Each image is a contact sheet (8 frames) of one finished video. In order they are videos ${ordered.map((o) => `${o.branch} (${o.format}/${o.style}: ${o.idea})`).join("; ")}. Which one video is strongest overall (hook, clarity, craft, brand)? Return its number.`,
          schema: Pick,
          schemaName: "rank_pick",
          role: "judge",
          images: sheets.map((path) => ({ path })),
        },
        ctx,
      )
      .catch(() => null);
    if (r && ordered.some((o) => o.branch === r.topPick)) ({ topPick, reason } = r);
  }
  const final = [...ordered.filter((o) => o.branch === topPick), ...ordered.filter((o) => o.branch !== topPick)];
  ctx.step.set({ outputs: final.map((o) => ({ branch: o.branch, score: o.score })), decision: `top pick ${topPick}: ${reason}` });
  return { ordered: final, topPick, reason };
}
