/** B4 → B5 (→ B6 in review.ts): the default way a branch turns its storyboard into a finished video. */
import { copyFile, writeFile } from "node:fs/promises";
import { meanScore } from "../judges/rubrics";
import { review } from "../steps/b6-review";
import { join } from "node:path";
import { produce } from "../steps/b4-production";
import { edit } from "../steps/b5-edit";
import { brandLogo } from "../steps/b3-animatic";
import { buildTimeline } from "../timeline/build";
import type { FinishArgs } from "./branch";

/** The animatic's timeline at full resolution: what a branch ships when production can't run. */
export async function stillsFinal(a: FinishArgs, why: string) {
  const { deps, sb, dir } = a;
  const t = buildTimeline(sb.script, { frames: sb.frames }, { logoUrl: brandLogo(deps.dossier) }, deps.config);
  return { finalPath: await deps.render.renderTimeline(t, join(dir, "final.mp4")), score: sb.boardScore, result: null, usedFallbacks: [`stills_only:${why}`] };
}

export async function productionFinish(a: FinishArgs) {
  try {
    return await produceEditReview(a);
  } catch (err) {
    const c = a.ctx("B5.fallback");
    c.step.set({ decision: `fallback: stills final after ${err instanceof Error ? err.message : String(err)}`.slice(0, 400) });
    c.step.end();
    return stillsFinal(a, "production_failed");
  }
}

async function produceEditReview(a: FinishArgs) {
  const { deps, sb, dir } = a;
  const c = a.ctx("B4.production");
  c.clock.startStep("production");
  if (c.clock.shouldFallback("production")) {
    c.step.set({ decision: "fallback:clock — stills final" });
    c.step.end();
    return stillsFinal(a, "clock");
  }
  const prod = await produce(sb.script, sb.frames, deps.dossier, deps.p, c, { config: deps.config, captions: deps.cards.formats[sb.script.format].captions, style: a.style });
  c.step.end();
  await writeFile(join(dir, "production.json"), JSON.stringify(prod, null, 2)).catch(() => undefined);

  const e = a.ctx("B5.edit");
  e.clock.startStep("edit");
  const cuts = await edit(sb.script, prod, sb.frames, e, { config: deps.config, render: deps.render, dossier: deps.dossier, dir });
  e.step.end();

  const r = a.ctx("B6.review");
  r.clock.startStep("review");
  const rv = await review(cuts, sb.script, prod, sb.frames, deps.p, r, { config: deps.config, render: deps.render, dossier: deps.dossier, dir }).catch(() => null);
  r.step.end();
  if (rv) await writeFile(join(dir, "review.json"), JSON.stringify({ picked: rv.finalPath.split("/").pop(), result: rv.result, edits: rv.edits }, null, 2)).catch(() => undefined);

  const finalPath = join(dir, "final.mp4");
  const picked = rv?.finalPath ?? cuts.cutA;
  if (picked !== finalPath) await copyFile(picked, finalPath);
  const stills = Object.entries(prod.clips).filter(([, v]) => v === null).map(([k]) => `still:${k}`);
  return {
    finalPath,
    score: rv ? meanScore(rv.result) : sb.boardScore,
    result: rv?.result ?? null,
    usedFallbacks: [...stills, ...(prod.musicUrl ? [] : ["no_music"]), ...(rv ? [] : ["review_failed"])],
  };
}
