import type { Timeline } from "../core/types";

/** The Remotion renderer, injectable so pipeline tests don't spin up Chrome. */
export type Renderer = {
  renderTimeline(t: Timeline, outPath: string, opts?: { scale?: number }): Promise<string>;
  renderFrame(t: Timeline, frame: number, outPath: string): Promise<string>;
};

export async function remotionRenderer(renderLimit: number): Promise<Renderer> {
  const r = await import("../../remotion/render");
  r.setRenderLimit(renderLimit);
  // Bundle now, so the run renders the source as it was when it started (edits mid-run can't change it).
  void r.bundleOnce().catch(() => undefined);
  return { renderTimeline: r.renderTimeline, renderFrame: r.renderFrame };
}
