/** B3 Animatic (spec §7): the approved frames on the script's timing — the branch's guaranteed fallback video. */
import type { Config } from "../config";
import type { Dossier } from "../core/types";
import type { Renderer } from "../pipeline/render";
import { buildTimeline } from "../timeline/build";
import type { StoryboardResult } from "./b2-storyboard";

export function brandLogo(d: Dossier): string | undefined {
  return d.assets.find((a) => a.kind === "logo" && a.usableAsReference && a.url)?.url;
}

export async function animatic(sb: StoryboardResult, d: Dossier, config: Config, render: Renderer, outPath: string): Promise<string> {
  const t = buildTimeline(sb.script, { frames: sb.frames }, { logoUrl: brandLogo(d) }, config);
  return render.renderTimeline(t, outPath, { scale: config.render.animaticScale });
}
