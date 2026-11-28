/** B6 Final review (spec §7): Gemini watches each cut, Claude reads its frames; pick the better cut; one edit pass. */
import { join } from "node:path";
import { z } from "zod";
import type { Config } from "../config";
import { rankScore } from "../core/loop";
import type { Dossier, JudgeResult, Script } from "../core/types";
import { rubricText } from "../judges/rubrics";
import { judgmentFor } from "../judges/schemas";
import { contactSheet, loudnorm, probe, sampleFrames } from "../media/ffmpeg";
import type { Renderer } from "../pipeline/render";
import { REVIEW_SYSTEM, reviewPrompt } from "../prompts/review";
import type { Providers, StepCtx } from "../providers/types";
import { buildTimeline } from "../timeline/build";
import { brandLogo } from "./b3-animatic";
import type { Production } from "./b4-production";
import { altCut } from "./b5-edit";

export const EditOp = z.discriminatedUnion("op", [
  z.object({ op: z.literal("trim"), shotId: z.string(), durationSec: z.number() }),
  z.object({ op: z.literal("reorder"), order: z.array(z.string()) }),
  z.object({ op: z.literal("swap_fallback"), shotId: z.string() }),
  z.object({ op: z.literal("text"), shotId: z.string(), overlay: z.string() }),
]);
export type EditOp = z.infer<typeof EditOp>;

const Watched = judgmentFor("final").extend({ edits: z.array(EditOp) });

export function applyEdits(s: Script, ops: EditOp[]): { script: Script; dropClips: string[] } {
  let shots = [...s.shots];
  const dropClips: string[] = [];
  for (const op of ops) {
    if (op.op === "trim") shots = shots.map((x) => (x.id === op.shotId ? { ...x, durationSec: Math.max(0.8, Math.min(x.durationSec, op.durationSec)) } : x));
    if (op.op === "text") shots = shots.map((x) => (x.id === op.shotId ? { ...x, overlay: op.overlay.slice(0, 60) } : x));
    if (op.op === "swap_fallback" && shots.some((x) => x.id === op.shotId)) dropClips.push(op.shotId);
    if (op.op === "reorder") {
      const byId = new Map(shots.map((x) => [x.id, x]));
      const ordered = op.order.flatMap((id) => (byId.has(id) ? [byId.get(id)!] : []));
      shots = [...ordered, ...shots.filter((x) => !op.order.includes(x.id))];
    }
  }
  return { script: { ...s, shots }, dropClips };
}

function average(a: JudgeResult, b: JudgeResult | null): JudgeResult {
  if (!b) return a;
  const keys = new Set([...Object.keys(a.scores), ...Object.keys(b.scores)]);
  const scores = Object.fromEntries(
    [...keys].map((k) => {
      const xs = [a.scores[k]?.score, b.scores[k]?.score].filter((x): x is number => x !== undefined);
      return [k, { score: xs.reduce((s, x) => s + x, 0) / xs.length, reason: [a.scores[k]?.reason, b.scores[k]?.reason].filter(Boolean).join(" | ") }];
    }),
  );
  return { scores, hardFails: [...new Set([...a.hardFails, ...b.hardFails])], fixes: [...a.fixes, ...b.fixes] };
}

export async function review(
  cuts: { cutA: string; cutB?: string },
  s: Script,
  prod: Pick<Production, "clips" | "musicUrl" | "voUrl" | "voDurationSec" | "captions">,
  frames: Record<string, { url?: string; path: string }>,
  p: Providers,
  ctx: StepCtx,
  deps: { config: Config; render: Renderer; dossier: Dossier; dir: string },
): Promise<{ finalPath: string; result: JudgeResult; edits: EditOp[] }> {
  const rubric = rubricText("final");
  const judgeCut = async (path: string, script: Script) => {
    const watched = await p.media
      .upload(path)
      .then((url) => p.llm.watchVideo({ videoUrls: [url], system: REVIEW_SYSTEM, prompt: reviewPrompt(script, rubric, true), schema: Watched }, ctx))
      .catch(() => null);
    const sheet = await sampleFrames(path, Math.max(4, Math.min(12, Math.round((await probe(path)).durationSec))), join(deps.dir, "review", path.split("/").pop() ?? "cut"))
      .then((f) => contactSheet(f, join(deps.dir, "review", `${path.split("/").pop()}.png`), { cols: 4, tileWidth: 240 }))
      .catch(() => null);
    const read = sheet
      ? await p.llm
          .json({ system: REVIEW_SYSTEM, user: `${reviewPrompt(script, rubric, false)}\n\nThe image is a contact sheet of the finished video, one frame per second.`, schema: judgmentFor("final"), schemaName: "final_sheet", role: "judge", images: [{ path: sheet }] }, ctx)
          .catch(() => null)
      : null;
    const base: JudgeResult = watched ? { scores: watched.scores, hardFails: watched.hardFails, fixes: watched.fixes } : (read ?? { scores: {}, hardFails: ["review_failed"], fixes: [] });
    return { path, script, result: watched && read ? average(base, read) : base, edits: watched?.edits ?? [] };
  };

  const judged = await Promise.all([judgeCut(cuts.cutA, s), ...(cuts.cutB ? [judgeCut(cuts.cutB, altCut(s))] : [])]);
  const best = judged.reduce((a, b) => (rankScore(b.result) > rankScore(a.result) ? b : a));
  const edits = best.edits.slice(0, 3);
  if (!edits.length || deps.config.loops.reviewEditPasses < 1 || ctx.clock.shouldFallback("review")) {
    ctx.step.set({ scores: best.result.scores, decision: `picked ${best.path.split("/").pop()}${edits.length ? " (edits skipped: clock/config)" : ""}` });
    return { finalPath: best.path, result: best.result, edits: [] };
  }
  const { script, dropClips } = applyEdits(best.script, edits);
  const clips = { ...prod.clips, ...Object.fromEntries(dropClips.map((id) => [id, null])) };
  const t = buildTimeline(script, { frames, ...prod, clips }, { logoUrl: brandLogo(deps.dossier) }, deps.config);
  const raw = await deps.render.renderTimeline(t, join(deps.dir, "final.raw.mp4"));
  const finalPath = await loudnorm(raw, join(deps.dir, "final.mp4"), deps.config.render.loudness);
  ctx.step.set({ scores: best.result.scores, outputs: { edits }, decision: `picked ${best.path.split("/").pop()}; applied ${edits.map((e) => e.op).join(",")}` });
  return { finalPath, result: best.result, edits };
}
