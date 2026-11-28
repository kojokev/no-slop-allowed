import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { fal } from "@fal-ai/client";
import type { Config } from "../config";
import { ASPECT_SIZE, type Aspect } from "../core/types";
import { falCache, falCall, falLimiter, setFalLimit } from "./fal";
import { createLlm } from "./llm";
import type { Media, MediaOut, Providers, StepCtx } from "./types";

type Role = Config["models"]["clip"]["primary"];

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

const EXT_BY_TYPE: Record<string, string> = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/webp": ".webp",
  "video/mp4": ".mp4",
  "audio/mpeg": ".mp3",
  "audio/wav": ".wav",
};

/** Fetches a fal output URL into the run's work dir so later steps (ffmpeg, judges) can read it locally. */
export async function download(url: string, workDir: string): Promise<string> {
  const dir = join(workDir, "media");
  await mkdir(dir, { recursive: true });
  const res = await fetch(url, { signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw Object.assign(new Error(`download HTTP ${res.status}`), { status: res.status });
  const urlExt = extname(new URL(url).pathname);
  const ext = urlExt || EXT_BY_TYPE[res.headers.get("content-type")?.split(";")[0] ?? ""] || ".bin";
  const path = join(dir, `${createHash("sha256").update(url).digest("hex").slice(0, 24)}${ext}`);
  await writeFile(path, Buffer.from(await res.arrayBuffer()));
  return path;
}

type FalFile = { url: string };

const out = async (url: string, ctx: StepCtx): Promise<MediaOut> => ({ url, path: await download(url, ctx.workDir) });

/**
 * Per-call inputs that each endpoint family names differently. Everything static (resolution, format,
 * voice…) comes from the role's `params` in config, which override these but never the per-call fields.
 */
function stillCall(role: Role, r: { prompt: string; aspect: Aspect; refs?: string[]; count?: number }) {
  if (role.endpoint.startsWith("google/nano-banana")) {
    return { ...role.params, num_images: clamp(r.count ?? 1, 1, 4), prompt: r.prompt, image_urls: r.refs ?? [], aspect_ratio: r.aspect };
  }
  // Seedream: exact pixel size; all four aspects fall inside its 0.92–4.6 MP window.
  return {
    num_images: clamp(r.count ?? 1, 1, 6),
    ...role.params,
    prompt: r.prompt,
    image_size: ASPECT_SIZE[r.aspect],
    ...(r.refs?.length ? { image_urls: r.refs } : {}),
  };
}

function clipCall(role: Role, r: { imageUrl: string; prompt: string; aspect: Aspect; durationSec: number }) {
  const seconds = Math.ceil(r.durationSec);
  const vertical = r.aspect === "16:9" ? "16:9" : "9:16";
  if (role.endpoint.startsWith("kling/")) {
    // Kling has no aspect input: the output follows the start image.
    return { ...role.params, start_image_url: r.imageUrl, prompt: r.prompt, duration: clamp(seconds, 3, 30) };
  }
  if (role.endpoint.startsWith("google/gemini-omni-flash")) {
    return { ...role.params, image_url: r.imageUrl, prompt: r.prompt, aspect_ratio: vertical, duration: clamp(seconds, 3, 15) };
  }
  if (role.endpoint.includes("veo")) {
    return { ...role.params, image_url: r.imageUrl, prompt: r.prompt, aspect_ratio: vertical };
  }
  throw new Error(`no clip adapter for ${role.endpoint}; add one in src/providers/media.ts`);
}

function multiClipCall(role: Role, r: { frames: string[]; segments: number[]; prompt: string; perShot: string[]; aspect: Aspect }) {
  const total = r.segments.reduce((a, b) => a + b, 0);
  const vertical = r.aspect === "16:9" ? "16:9" : "9:16";
  if (role.endpoint.startsWith("kling/")) {
    // Native multi-shot: the first frame starts the clip, the rest are ordered keyframes, one prompt per shot.
    return {
      ...role.params,
      start_image_url: r.frames[0],
      ...(r.frames.length > 1 ? { middle_image_urls: r.frames.slice(1, 9) } : {}),
      multi_prompt: r.perShot.map((prompt, i) => ({ duration: r.segments[i], prompt })),
    };
  }
  if (role.endpoint.includes("seedance")) {
    return { ...role.params, image_urls: r.frames.slice(0, 10), prompt: r.prompt, duration: String(Math.min(30, Math.max(4, total))), aspect_ratio: vertical, generate_audio: false };
  }
  // Reference-to-video (Gemini Omni Flash and similar): frames as references, the full timed prompt.
  return { ...role.params, image_urls: r.frames.slice(0, 10), prompt: r.prompt, duration: Math.min(15, Math.max(3, total)), aspect_ratio: vertical };
}

export function createMedia(config: Config): Media {
  const m = config.models;
  return {
    async still(r, ctx) {
      const role = r.refs?.length ? (r.tier === "redo" ? m.still.redo : m.still.draft) : m.still.t2i;
      const data = await falCall<{ images: FalFile[] }>(role.endpoint, stillCall(role, r), ctx, { salt: r.salt, timeoutMs: role.timeoutMs });
      const url = data.images?.[0]?.url;
      if (!url) throw new Error(`${role.endpoint} returned no image`);
      return out(url, ctx);
    },

    async stills(r, ctx) {
      const role = r.refs?.length ? (r.tier === "redo" ? m.still.redo : m.still.draft) : m.still.t2i;
      const data = await falCall<{ images: FalFile[] }>(role.endpoint, stillCall(role, r), ctx, { salt: r.salt, timeoutMs: role.timeoutMs });
      const urls = (data.images ?? []).map((i) => i.url).filter(Boolean);
      if (urls.length === 0) throw new Error(`${role.endpoint} returned no image`);
      return Promise.all(urls.map((u) => out(u, ctx)));
    },

    async clip(r, ctx) {
      const role = r.tier === "primary" ? m.clip.primary : m.clip.alternate;
      const data = await falCall<{ video: FalFile }>(role.endpoint, clipCall(role, r), ctx, { salt: r.salt, timeoutMs: role.timeoutMs });
      if (!data.video?.url) throw new Error(`${role.endpoint} returned no video`);
      return out(data.video.url, ctx);
    },

    async multiClip(r, ctx) {
      const role = m.multiclip.primary;
      const data = await falCall<{ video: FalFile }>(role.endpoint, multiClipCall(role, r), ctx, { salt: r.salt, timeoutMs: role.timeoutMs });
      if (!data.video?.url) throw new Error(`${role.endpoint} returned no video`);
      return out(data.video.url, ctx);
    },

    async music(r, ctx) {
      const role = m.music.primary;
      const input = { ...role.params, prompt: r.prompt, music_length_ms: clamp(Math.round(r.lengthSec * 1000), 3000, 600_000) };
      const data = await falCall<{ audio: FalFile }>(role.endpoint, input, ctx, { timeoutMs: role.timeoutMs });
      if (!data.audio?.url) throw new Error(`${role.endpoint} returned no audio`);
      return out(data.audio.url, ctx);
    },

    async tts(r, ctx) {
      const role = m.tts.primary;
      const data = await falCall<{ audio: FalFile }>(role.endpoint, { ...role.params, text: r.text }, ctx, { salt: r.salt, timeoutMs: role.timeoutMs });
      if (!data.audio?.url) throw new Error(`${role.endpoint} returned no audio`);
      return out(data.audio.url, ctx);
    },

    async stt(r, ctx) {
      const role = m.stt.primary;
      const data = await falCall<{ text: string; words: { type?: string; text: string; start: number; end: number }[] }>(
        role.endpoint,
        { ...role.params, audio_url: r.audioUrl },
        ctx,
        { timeoutMs: role.timeoutMs },
      );
      const words = (data.words ?? []).filter((w) => (w.type ?? "word") === "word").map(({ text, start, end }) => ({ text, start, end }));
      return { text: data.text ?? "", words };
    },

    async upload(path) {
      const buf = await readFile(path);
      const key = `upload-${createHash("sha256").update(buf).digest("hex")}`;
      const hit = await falCache().get<string>(key);
      if (hit) return hit;
      const type = Object.entries(EXT_BY_TYPE).find(([, e]) => e === extname(path).toLowerCase())?.[0] ?? "application/octet-stream";
      const url = await falLimiter()(() => fal.storage.upload(new Blob([buf], { type })));
      await falCache().set(key, url);
      return url;
    },
  };
}

/** The real providers, wired to one config (models, params, concurrency). */
export function createProviders(config: Config): Providers {
  setFalLimit(config.limits.fal);
  return { llm: createLlm(config), media: createMedia(config) };
}
