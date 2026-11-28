import { mkdir } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { bundle } from "@remotion/bundler";
import { renderMedia, renderStill, selectComposition } from "@remotion/renderer";
import { createLimiter, type Limiter } from "../src/core/limit";
import type { Timeline } from "../src/core/types";

const ENTRY = join(dirname(fileURLToPath(import.meta.url)), "index.ts");

let serveUrl: Promise<string> | null = null;
let limit: Limiter = createLimiter(2);

/** Renders are CPU-bound: cap how many run at once (config.limits.render). */
export function setRenderLimit(n: number): void {
  limit = createLimiter(n);
}

/** One webpack bundle per process; every render reuses it (media are https URLs, so no per-run public dir). */
export function bundleOnce(): Promise<string> {
  serveUrl ??= bundle({ entryPoint: resolve(ENTRY), publicDir: join(dirname(fileURLToPath(import.meta.url)), "public"), onProgress: () => undefined });
  return serveUrl;
}

export function timelineDurationSec(t: Timeline): number {
  return t.shots.reduce((sum, s) => sum + s.durationSec, 0) + t.endCard.durationSec;
}

async function composition(t: Timeline) {
  const url = await bundleOnce();
  const comp = await selectComposition({ serveUrl: url, id: "Video", inputProps: t as unknown as Record<string, unknown>, logLevel: "error" });
  return { url, comp };
}

export function renderTimeline(t: Timeline, outPath: string, { scale = 1 }: { scale?: number } = {}): Promise<string> {
  return limit(async () => {
    await mkdir(dirname(outPath), { recursive: true });
    const { url, comp } = await composition(t);
    await renderMedia({
      composition: comp,
      serveUrl: url,
      codec: "h264",
      audioCodec: "aac",
      outputLocation: outPath,
      inputProps: t as unknown as Record<string, unknown>,
      scale,
      logLevel: "error",
    });
    return outPath;
  });
}

export function renderFrame(t: Timeline, frame: number, outPath: string): Promise<string> {
  return limit(async () => {
    await mkdir(dirname(outPath), { recursive: true });
    const { url, comp } = await composition(t);
    await renderStill({ composition: comp, serveUrl: url, output: outPath, frame, inputProps: t as unknown as Record<string, unknown>, logLevel: "error" });
    return outPath;
  });
}
