/** B2 Storyboard frames (spec §7): candidates per shot → frame judge picks → board judge → redo failing shots → switch method. */
import { join } from "node:path";
import { z } from "zod";
import type { Config } from "../config";
import { rankScore } from "../core/loop";
import { type Dossier, type JudgeResult, Script, type Shot, type StyleId } from "../core/types";
import { judgePass, meanScore, rubricText } from "../judges/rubrics";
import { judgmentFor } from "../judges/schemas";
import { contactSheet } from "../media/ffmpeg";
import type { Renderer } from "../pipeline/render";
import { boardJudgeUser, frameJudgeUser, stillPrompt } from "../prompts/storyboard";
import type { Providers, StepCtx } from "../providers/types";
import { buildTimeline } from "../timeline/build";
import { personaById } from "../cards/personas";
import type { Cards } from "./s3-concepts";

export const Frame = z.object({ url: z.string().optional(), path: z.string() });
export type Frame = z.infer<typeof Frame>;

export const StoryboardResult = z.object({
  script: Script,
  frames: z.record(z.string(), Frame),
  boardPath: z.string(),
  boardScore: z.number(),
  switched: z.array(z.string()),
  decision: z.string(),
});
export type StoryboardResult = z.infer<typeof StoryboardResult>;

const FrameJudged = z.object({ candidates: z.array(judgmentFor("frame").extend({ index: z.number().int() })) });
const BoardJudged = judgmentFor("board").extend({ failingShots: z.array(z.string()) });
const FramesJudged = z.object({
  shots: z.array(z.object({ shotId: z.string(), candidates: z.array(judgmentFor("frame").extend({ index: z.number().int() })) })),
});

type Deps = { config: Config; cards: Cards; render: Renderer; branchDir: string; styleId: StyleId };

export async function storyboard(inputScript: Script, d: Dossier, p: Providers, ctx: StepCtx, deps: Deps): Promise<StoryboardResult> {
  const { config, cards, render, branchDir } = deps;
  let script = inputScript;
  const style = cards.styles[deps.styleId];
  const fallback = ctx.clock.shouldFallback("storyboard");
  const product = d.assets.filter((a) => a.kind === "product" && a.usableAsReference && a.url);
  const refs = product.map((a) => a.url as string).slice(0, 2);
  const refPath = product[0]?.path;
  const frames: Record<string, Frame> = {};
  const results: Record<string, JudgeResult> = {};

  const judgeFrames = async (shot: Shot, cands: Frame[]): Promise<{ i: number; r: JudgeResult }> => {
    const withRef = shot.showsProduct && !!refPath;
    const res = await p.llm.json(
      {
        system: "You are an exacting art director choosing storyboard frames.",
        user: frameJudgeUser(shot, script, cands.length, withRef, rubricText("frame")),
        schema: FrameJudged,
        schemaName: "frame_judge",
        role: "judge",
        images: [...cands.map((c) => ({ path: c.path })), ...(withRef && refPath ? [{ path: refPath }] : [])],
      },
      ctx,
    );
    let best = { i: 0, r: res.candidates[0] ?? { scores: {}, hardFails: ["judge_failed"], fixes: [] } };
    for (const c of res.candidates) if (cands[c.index] && rankScore(c) > rankScore(best.r)) best = { i: c.index, r: c };
    return best;
  };

  const generate = async (shot: Shot, n: number, tier: "draft" | "redo", fixes: string[] = []) => {
    const prompt = stillPrompt(shot, script, style, d, fixes);
    const settled = await Promise.allSettled(
      Array.from({ length: n }, (_, i) =>
        p.media.still({ prompt, aspect: script.aspect, refs: shot.showsProduct && refs.length ? refs : undefined, tier, salt: `${shot.id}-${tier}-${i}-${fixes.length}` }, ctx),
      ),
    );
    return settled.flatMap((s) => (s.status === "fulfilled" ? [s.value] : []));
  };

  /** One call scores every shot's candidates (calls are the bottleneck under the account concurrency limit). */
  const judgeAll = async (byShot: Map<string, Frame[]>) => {
    const order = script.shots.filter((s) => (byShot.get(s.id)?.length ?? 0) > 1);
    if (order.length === 0) return;
    const images: { path: string }[] = [];
    const lines: string[] = [];
    for (const s of order) {
      const cands = byShot.get(s.id)!;
      lines.push(`${s.id} (images ${images.length + 1}–${images.length + cands.length}, candidate index 0–${cands.length - 1}): ${s.see} | camera: ${s.camera}${s.showsProduct ? " | shows the product" : ""}`);
      images.push(...cands.map((c) => ({ path: c.path })));
    }
    const withRef = order.some((s) => s.showsProduct) && !!refPath;
    if (withRef && refPath) images.push({ path: refPath });
    const res = await p.llm
      .json(
        {
          system: "You are an exacting art director choosing storyboard frames.",
          user: `Style rules: ${JSON.stringify(script.styleRules)}\n\nImages, in order:\n${lines.join("\n")}${withRef ? `\nImage ${images.length}: the real product reference photo.` : ""}\n\n${rubricText("frame")}\n\nFor every shot, return one judgment per candidate (index from 0).`,
          schema: FramesJudged,
          schemaName: "frames_judge",
          role: "judge",
          images,
        },
        ctx,
      )
      .catch(() => null);
    for (const s of order) {
      const cands = byShot.get(s.id)!;
      const judged = res?.shots.find((x) => x.shotId === s.id)?.candidates ?? [];
      let best: { i: number; r?: JudgeResult } = { i: 0 };
      for (const c of judged) if (cands[c.index] && (!best.r || rankScore(c) > rankScore(best.r))) best = { i: c.index, r: c };
      frames[s.id] = cands[best.i];
      if (best.r) results[s.id] = best.r;
    }
  };

  const drafts = new Map<string, Frame[]>();
  await Promise.all(
    script.shots.map(async (shot) => {
      if (shot.method === "real_asset") {
        const a = d.assets.find((x) => x.path === shot.assetRef);
        if (a) frames[shot.id] = { url: a.url, path: a.path };
        return;
      }
      if (shot.method === "code_scene") {
        const t = buildTimeline({ ...script, shots: [shot] }, { frames: {} }, {}, config);
        frames[shot.id] = { path: await render.renderFrame(t, Math.round((shot.durationSec * 30) / 2), join(branchDir, "board", `${shot.id}.png`)) };
        return;
      }
      const cands = await generate(shot, fallback ? 1 : config.loops.stillCandidates, "draft");
      if (cands.length === 0) return;
      frames[shot.id] = cands[0];
      if (!fallback && cands.length > 1) drafts.set(shot.id, cands);
    }),
  );
  if (drafts.size) await judgeAll(drafts);

  // Shots that got no frame at all (e.g. a stills outage) switch now, so the board can always be built.
  const switched: string[] = [];
  const switchShot = (shot: Shot): Shot => {
    switched.push(shot.id);
    const photo = shot.showsProduct ? product[0] : undefined;
    if (photo) {
      frames[shot.id] = { url: photo.url, path: photo.path };
      return { ...shot, method: "real_asset" as const, assetRef: photo.path };
    }
    delete frames[shot.id];
    // With on-screen copy, show it as type; otherwise leave the shot frameless so the edit holds a neighbouring frame.
    if (!shot.overlay) return shot;
    return { ...shot, method: "code_scene" as const, codeScene: { component: "kinetic_type" as const, props: { lines: [shot.overlay] } } };
  };
  const renderCode = async (shot: Shot) => {
    const t = buildTimeline({ ...script, shots: [shot] }, { frames: {} }, {}, config);
    frames[shot.id] = { path: await render.renderFrame(t, Math.round((shot.durationSec * 30) / 2), join(branchDir, "board", `${shot.id}.png`)) };
  };
  script = { ...script, shots: await Promise.all(script.shots.map(async (shot) => {
    if (shot.method !== "ai_video" || frames[shot.id]) return shot;
    const next = switchShot(shot);
    if (next.method === "code_scene") await renderCode(next).catch(() => undefined);
    return next;
  })) };

  const sheet = () => contactSheet(script.shots.map((s) => frames[s.id]?.path).filter((x): x is string => !!x), join(branchDir, "storyboard.png"), { cols: 4, tileWidth: 320 });
  let boardPath = await sheet();
  let boardScore = 0;
  let redos = 0;

  if (!fallback) {
    const board = await p.llm
      .json(
        {
          system: "You are an exacting art director reviewing a storyboard before animation.",
          user: boardJudgeUser(script, rubricText("board"), script.persona ? `Director persona: ${personaById(script.persona)?.name ?? script.persona}.` : ""),
          schema: BoardJudged,
          schemaName: "board_judge",
          role: "judge",
          images: [{ path: boardPath }],
        },
        ctx,
      )
      .catch(() => null);
    boardScore = board ? meanScore(board) : 0;
    let failing = new Set([
      ...(board?.failingShots ?? []),
      ...Object.entries(results).filter(([, r]) => r.hardFails.length > 0).map(([id]) => id),
    ]);
    for (let round = 0; round < config.loops.boardRedos && failing.size && !ctx.clock.shouldFallback("storyboard"); round++) {
      redos++;
      const next = new Set<string>();
      await Promise.all(
        script.shots
          .filter((s) => failing.has(s.id) && s.method === "ai_video")
          .map(async (shot) => {
            const fixes = [...(results[shot.id]?.fixes ?? []), ...(board?.fixes ?? [])].slice(0, 4);
            const [cand] = await generate(shot, 1, "redo", fixes);
            if (!cand) return next.add(shot.id);
            const judged = await judgeFrames(shot, [cand]).catch(() => null);
            if (judged && (!results[shot.id] || rankScore(judged.r) > rankScore(results[shot.id]))) {
              frames[shot.id] = cand;
              results[shot.id] = judged.r;
            }
            if (!judged || !judgePass(judged.r, config.thresholds.pass)) next.add(shot.id);
          }),
      );
      failing = next;
    }
    if (redos) boardPath = await sheet();
  }

  // Shots still hard-failing after redos: switch to a real photo or a type card (spec §7 B2 fallback).
  const before = switched.length;
  const shots = await Promise.all(
    script.shots.map(async (shot) => {
      if (!(shot.method === "ai_video" && (results[shot.id]?.hardFails.length ?? 0) > 0)) return shot;
      const next = switchShot(shot);
      if (next.method === "code_scene") await renderCode(next).catch(() => undefined);
      return next;
    }),
  );
  if (switched.length > before) boardPath = await sheet().catch(() => boardPath);

  const decision = fallback ? "fallback:clock" : `board ${boardScore.toFixed(2)}; redo rounds ${redos}; switched ${switched.join(",") || "none"}`;
  ctx.step.set({ outputs: { frames: Object.keys(frames).length, boardPath }, decision });
  return { script: { ...script, shots }, frames, boardPath, boardScore, switched, decision };
}
