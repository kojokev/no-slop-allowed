import { beforeAll, describe, expect, test } from "vitest";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { contactSheet, frameAt, loudnorm, probe, sampleFrames } from "../../src/media/ffmpeg";

let dir: string;
let video: string;
let tone: string;

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "ff-"));
  video = join(dir, "test.mp4");
  tone = join(dir, "tone.mp4");
  execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "testsrc=duration=3:size=320x240:rate=30", "-pix_fmt", "yuv420p", video]);
  execFileSync("ffmpeg", [
    "-v", "error", "-f", "lavfi", "-i", "testsrc=duration=2:size=320x240:rate=30",
    "-f", "lavfi", "-i", "sine=frequency=440:duration=2", "-shortest", "-pix_fmt", "yuv420p", tone,
  ]);
});

describe("ffmpeg helpers", () => {
  test("probe reports duration, size and audio presence", async () => {
    const p = await probe(video);
    expect(p.durationSec).toBeCloseTo(3, 1);
    expect(p.width).toBe(320);
    expect(p.height).toBe(240);
    expect(p.hasAudio).toBe(false);
    expect(p.sizeBytes).toBeGreaterThan(0);
    expect((await probe(tone)).hasAudio).toBe(true);
  });

  test("frameAt writes one image", async () => {
    const out = await frameAt(video, 1.5, join(dir, "f.png"));
    expect(existsSync(out)).toBe(true);
  });

  test("sampleFrames returns the requested number of frames", async () => {
    const frames = await sampleFrames(video, 3, join(dir, "frames"));
    expect(frames).toHaveLength(3);
    for (const f of frames) expect(existsSync(f)).toBe(true);
  });

  test("contactSheet tiles images into one wider PNG", async () => {
    const frames = await sampleFrames(video, 3, join(dir, "frames2"));
    const sheet = await contactSheet(frames, join(dir, "sheet.png"), { cols: 3, tileWidth: 200 });
    const p = await probe(sheet);
    expect(p.width).toBe(600);
  });

  test("loudnorm writes a file that keeps its audio", async () => {
    const out = await loudnorm(tone, join(dir, "norm.mp4"), { I: -14, TP: -1.5, LRA: 11 });
    const p = await probe(out);
    expect(p.hasAudio).toBe(true);
    expect(p.durationSec).toBeCloseTo(2, 0);
  });
});

describe("contactSheet with portrait frames", () => {
  test("tiles 1080x1920 frames at a width that does not divide evenly", async () => {
    const tall = join(dir, "tall.png");
    execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=c=red:s=1080x1920", "-frames:v", "1", tall]);
    const sheet = await contactSheet([tall, tall, tall], join(dir, "tall-sheet.png"), { cols: 3, tileWidth: 300 });
    const p = await probe(sheet);
    expect(p.width).toBe(900);
    expect(p.height).toBeGreaterThanOrEqual(533);
  });
});

describe("ffmpeg last-resort video (no Remotion)", () => {
  test("a slideshow of storyboard frames at the right size and length", async () => {
    const { fallbackVideo } = await import("../../src/media/ffmpeg");
    const f1 = join(dir, "f1.png");
    execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=c=red:s=640x480", "-frames:v", "1", f1]);
    const out = await fallbackVideo([f1, f1], "9:16", 6, "#112233", join(dir, "fb.mp4"));
    const p = await probe(out);
    expect(p.width).toBe(1080);
    expect(p.height).toBe(1920);
    expect(p.durationSec).toBeCloseTo(6, 0);
  });

  test("with no frames at all it is a plain brand-colour card", async () => {
    const { fallbackVideo } = await import("../../src/media/ffmpeg");
    const out = await fallbackVideo([], "16:9", 4, "#ff5a1f", join(dir, "fb2.mp4"));
    const p = await probe(out);
    expect(p.width).toBe(1920);
    expect(p.durationSec).toBeCloseTo(4, 0);
  });
});
