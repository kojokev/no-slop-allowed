/** B5 Edit (spec §7): cut A (script order) and cut B (alternate hook first, 10% tighter), loudness-normalised. */
import { join } from "node:path";
import type { Config } from "../config";
import type { Dossier, Script } from "../core/types";
import { loudnorm } from "../media/ffmpeg";
import type { Renderer } from "../pipeline/render";
import type { StepCtx } from "../providers/types";
import { buildTimeline } from "../timeline/build";
import { brandLogo } from "./b3-animatic";
import type { Production } from "./b4-production";

export function altCut(s: Script): Script {
  const first = s.shots.find((x) => x.id === s.altHookShotId);
  const rest = s.shots.filter((x) => x.id !== s.altHookShotId);
  return { ...s, shots: (first ? [first, ...rest] : s.shots).map((x) => ({ ...x, durationSec: Math.max(0.8, x.durationSec * 0.9) })) };
}

export async function edit(
  s: Script,
  prod: Pick<Production, "clips" | "musicUrl" | "voUrl" | "voDurationSec" | "captions">,
  frames: Record<string, { url?: string; path: string }>,
  ctx: StepCtx,
  deps: { config: Config; render: Renderer; dossier: Dossier; dir: string },
): Promise<{ cutA: string; cutB?: string }> {
  const media = { frames, ...prod };
  const logo = { logoUrl: brandLogo(deps.dossier) };
  const cut = async (script: Script, name: string) => {
    const raw = await deps.render.renderTimeline(buildTimeline(script, media, logo, deps.config), join(deps.dir, `${name}.raw.mp4`));
    return loudnorm(raw, join(deps.dir, `${name}.mp4`), deps.config.render.loudness);
  };
  const cutA = await cut(s, "cutA");
  const cutB = deps.config.loops.secondCut && !ctx.clock.shouldFallback("edit") ? await cut(altCut(s), "cutB") : undefined;
  ctx.step.set({ outputs: { cutA, cutB }, decision: cutB ? "two cuts" : "one cut (clock or config)" });
  return { cutA, cutB };
}
