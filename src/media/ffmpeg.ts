import { execFile } from "node:child_process";
import { mkdir, stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);

async function ffmpeg(args: string[]): Promise<void> {
  await run("ffmpeg", ["-v", "error", "-y", ...args], { maxBuffer: 64 * 1024 * 1024 });
}

export type ProbeResult = { durationSec: number; width: number; height: number; hasAudio: boolean; sizeBytes: number };

export async function probe(path: string): Promise<ProbeResult> {
  const { stdout } = await run("ffprobe", ["-v", "error", "-show_entries", "format=duration:stream=codec_type,width,height", "-of", "json", path]);
  const j = JSON.parse(stdout) as { format?: { duration?: string }; streams?: { codec_type: string; width?: number; height?: number }[] };
  const video = j.streams?.find((s) => s.codec_type === "video");
  return {
    durationSec: Number(j.format?.duration ?? 0),
    width: video?.width ?? 0,
    height: video?.height ?? 0,
    hasAudio: !!j.streams?.some((s) => s.codec_type === "audio"),
    sizeBytes: (await stat(path)).size,
  };
}

export async function frameAt(video: string, sec: number, out: string): Promise<string> {
  await mkdir(dirname(out), { recursive: true });
  await ffmpeg(["-ss", String(Math.max(0, sec)), "-i", video, "-frames:v", "1", out]);
  return out;
}

/** `count` frames evenly spaced through the video (at segment midpoints, so never the black first/last frame). */
export async function sampleFrames(video: string, count: number, outDir: string): Promise<string[]> {
  const { durationSec } = await probe(video);
  await mkdir(outDir, { recursive: true });
  const times = Array.from({ length: count }, (_, i) => ((i + 0.5) * durationSec) / count);
  return Promise.all(times.map((t, i) => frameAt(video, t, join(outDir, `frame-${String(i).padStart(3, "0")}.png`))));
}

/** Tiles images into a grid (each scaled to tileWidth, padded to a common height) for judges to read in one image. */
export async function contactSheet(images: string[], out: string, { cols = 4, tileWidth = 360 } = {}): Promise<string> {
  if (images.length === 0) throw new Error("contactSheet needs at least one image");
  await mkdir(dirname(out), { recursive: true });
  const c = Math.min(cols, images.length);
  const rows = Math.ceil(images.length / c);
  const sizes = await Promise.all(images.map(probe));
  const tallest = Math.max(...sizes.map((s) => Math.ceil((s.height * tileWidth) / Math.max(1, s.width))));
  const tileHeight = tallest + (tallest % 2);
  const inputs = images.flatMap((p) => ["-i", p]);
  const scaled = images
    .map(
      (_, i) =>
        `[${i}:v]scale=${tileWidth}:${tileHeight}:force_original_aspect_ratio=decrease,pad=${tileWidth}:${tileHeight}:(ow-iw)/2:(oh-ih)/2:color=black[t${i}]`,
    )
    .join(";");
  const blanks = rows * c - images.length;
  const padTiles = Array.from({ length: blanks }, (_, i) => `color=black:s=${tileWidth}x${tileHeight}:d=1[b${i}]`).join(";");
  const labels = [...images.map((_, i) => `[t${i}]`), ...Array.from({ length: blanks }, (_, i) => `[b${i}]`)].join("");
  const layout = Array.from({ length: rows * c }, (_, i) => `${(i % c) * tileWidth}_${Math.floor(i / c) * tileHeight}`).join("|");
  const graph = [scaled, padTiles, `${labels}xstack=inputs=${rows * c}:layout=${layout}[out]`].filter(Boolean).join(";");
  await ffmpeg([...inputs, "-filter_complex", graph, "-map", "[out]", "-frames:v", "1", out]);
  return out;
}

/** Single-pass EBU R128 loudness normalisation; video is copied untouched. */
export async function loudnorm(inPath: string, outPath: string, target: { I: number; TP: number; LRA: number }): Promise<string> {
  await mkdir(dirname(outPath), { recursive: true });
  const { hasAudio } = await probe(inPath);
  if (!hasAudio) {
    await ffmpeg(["-i", inPath, "-c", "copy", outPath]);
    return outPath;
  }
  await ffmpeg([
    "-i", inPath,
    "-af", `loudnorm=I=${target.I}:TP=${target.TP}:LRA=${target.LRA}`,
    "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ar", "48000",
    outPath,
  ]);
  return outPath;
}

const SIZES: Record<string, { width: number; height: number }> = {
  "9:16": { width: 1080, height: 1920 },
  "1:1": { width: 1080, height: 1080 },
  "4:5": { width: 1080, height: 1350 },
  "16:9": { width: 1920, height: 1080 },
};

/**
 * The video of last resort, made without Remotion: a slideshow of whatever frames exist (or a plain
 * brand-colour card). Used only when the renderer itself is failing, so a brief never ends empty.
 */
export async function fallbackVideo(frames: string[], aspect: string, durationSec: number, bg: string, out: string): Promise<string> {
  await mkdir(dirname(out), { recursive: true });
  const { width: w, height: h } = SIZES[aspect] ?? SIZES["9:16"];
  const color = /^#[0-9a-f]{6}$/i.test(bg) ? `0x${bg.slice(1)}` : "black";
  const enc = ["-c:v", "libx264", "-pix_fmt", "yuv420p", "-r", "30", "-movflags", "+faststart", out];
  if (frames.length === 0) {
    await ffmpeg(["-f", "lavfi", "-i", `color=c=${color}:s=${w}x${h}:d=${durationSec}:r=30`, ...enc]);
    return out;
  }
  const each = durationSec / frames.length;
  const inputs = frames.flatMap((f) => ["-loop", "1", "-t", each.toFixed(3), "-i", f]);
  const scaled = frames.map((_, i) => `[${i}:v]scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2:color=${color},setsar=1,fps=30[v${i}]`).join(";");
  const graph = `${scaled};${frames.map((_, i) => `[v${i}]`).join("")}concat=n=${frames.length}:v=1:a=0[out]`;
  await ffmpeg([...inputs, "-filter_complex", graph, "-map", "[out]", ...enc]);
  return out;
}
