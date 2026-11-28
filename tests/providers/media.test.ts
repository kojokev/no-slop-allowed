import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const { subscribe } = vi.hoisted(() => ({ subscribe: vi.fn() }));
vi.mock("@fal-ai/client", () => ({ fal: { subscribe, config: vi.fn(), storage: { upload: vi.fn() } } }));

import { createMedia } from "../../src/providers/media";
import { setFalBackoff, setFalCache } from "../../src/providers/fal";
import { createCache } from "../../src/core/cache";
import { deepMerge, loadConfig, type Config } from "../../src/config";
import { testCtx } from "../helpers/ctx";

beforeEach(() => {
  subscribe.mockReset();
  setFalCache(createCache(mkdtempSync(join(tmpdir(), "c-"))));
  setFalBackoff([1, 1]);
  vi.stubGlobal("fetch", vi.fn(async () => new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "video/mp4" } })));
});
afterEach(() => vi.unstubAllGlobals());

describe("media adapters read endpoints and params from config", () => {
  test("a primary clip goes to Kling with a start image, a clamped duration and the config resolution", async () => {
    subscribe.mockResolvedValueOnce({ data: { video: { url: "https://cdn/x.mp4" } } });
    const media = createMedia(loadConfig());
    const out = await media.clip({ imageUrl: "https://cdn/s.png", prompt: "push in", aspect: "9:16", durationSec: 1.5, tier: "primary" }, testCtx());
    const [endpoint, { input }] = subscribe.mock.calls[0];
    expect(endpoint).toBe("kling/v4/image-to-video");
    expect(input).toMatchObject({ start_image_url: "https://cdn/s.png", prompt: "push in", duration: 3, resolution: "1080p" });
    expect(out.url).toBe("https://cdn/x.mp4");
  });

  test("a config override of a role's params reaches the fal input", async () => {
    subscribe.mockResolvedValueOnce({ data: { video: { url: "https://cdn/y.mp4" } } });
    const cfg = deepMerge(loadConfig() as never, { models: { clip: { primary: { params: { resolution: "4k" } } } } }) as Config;
    await createMedia(cfg).clip({ imageUrl: "https://cdn/s.png", prompt: "p", aspect: "16:9", durationSec: 6, tier: "primary" }, testCtx());
    expect(subscribe.mock.calls[0][1].input).toMatchObject({ resolution: "4k", duration: 6 });
  });

  test("a still with references uses the draft endpoint at the aspect's exact pixel size", async () => {
    subscribe.mockResolvedValueOnce({ data: { images: [{ url: "https://cdn/a.png" }] } });
    await createMedia(loadConfig()).still({ prompt: "macro", aspect: "4:5", refs: ["https://cdn/ref.png"], tier: "draft" }, testCtx());
    const [endpoint, { input }] = subscribe.mock.calls[0];
    expect(endpoint).toBe("bytedance/seedream/v5.5/edit");
    expect(input).toMatchObject({ image_urls: ["https://cdn/ref.png"], image_size: { width: 1080, height: 1350 }, output_format: "png" });
  });

  test("a still with no references uses the text-to-image endpoint", async () => {
    subscribe.mockResolvedValueOnce({ data: { images: [{ url: "https://cdn/b.png" }] } });
    await createMedia(loadConfig()).still({ prompt: "x", aspect: "9:16", tier: "draft" }, testCtx());
    expect(subscribe.mock.calls[0][0]).toBe("bytedance/seedream/v5.5/text-to-image");
  });

  test("music is instrumental and sized in milliseconds", async () => {
    subscribe.mockResolvedValueOnce({ data: { audio: { url: "https://cdn/m.mp3" } } });
    await createMedia(loadConfig()).music({ prompt: "warm", lengthSec: 16 }, testCtx());
    expect(subscribe.mock.calls[0][1].input).toMatchObject({ prompt: "warm", music_length_ms: 16000, force_instrumental: true });
  });

  test("stt keeps only word tokens", async () => {
    subscribe.mockResolvedValueOnce({
      data: { text: "Hey this", words: [{ type: "word", text: "Hey", start: 0, end: 0.5 }, { type: "spacing", text: " ", start: 0.5, end: 0.6 }, { type: "word", text: "this", start: 0.6, end: 0.9 }] },
    });
    const r = await createMedia(loadConfig()).stt({ audioUrl: "https://cdn/v.mp3" }, testCtx());
    expect(r.words.map((w) => w.text)).toEqual(["Hey", "this"]);
  });
});

describe("multiClip (spec §4.1)", () => {
  const req = { frames: ["https://f/1.png", "https://f/2.png", "https://f/3.png"], segments: [3, 3, 3], prompt: "FULL", perShot: ["p1", "p2", "p3"], aspect: "9:16" as const, salt: "g1" };

  test("Kling gets the first frame as start, the rest as ordered keyframes, and one prompt per shot", async () => {
    subscribe.mockResolvedValueOnce({ data: { video: { url: "https://cdn/g.mp4" } } });
    await createMedia(loadConfig()).multiClip(req, testCtx());
    const [endpoint, { input }] = subscribe.mock.calls[0];
    expect(endpoint).toBe("kling/v4/image-to-video");
    expect(input).toMatchObject({ start_image_url: "https://f/1.png", middle_image_urls: ["https://f/2.png", "https://f/3.png"], multi_prompt: [{ duration: 3, prompt: "p1" }, { duration: 3, prompt: "p2" }, { duration: 3, prompt: "p3" }] });
    expect(input.duration).toBeUndefined();
  });

  test("dev models use reference-to-video with every frame as a reference and the full timed prompt", async () => {
    subscribe.mockResolvedValueOnce({ data: { video: { url: "https://cdn/g.mp4" } } });
    await createMedia(loadConfig({ profile: "dev" })).multiClip(req, testCtx());
    const [endpoint, { input }] = subscribe.mock.calls[0];
    expect(endpoint).toBe("google/gemini-omni-flash/v1.2/reference-to-video");
    expect(input).toMatchObject({ image_urls: req.frames, prompt: "FULL", duration: 9, aspect_ratio: "9:16" });
  });
});

describe("stills: several candidates from one request", () => {
  test("one fal call with num_images, every returned image downloaded", async () => {
    subscribe.mockResolvedValueOnce({ data: { images: [{ url: "https://cdn/a.png" }, { url: "https://cdn/b.png" }] } });
    const outs = await createMedia(loadConfig()).stills({ prompt: "p", aspect: "9:16", tier: "draft", count: 2 }, testCtx());
    expect(subscribe).toHaveBeenCalledTimes(1);
    expect(subscribe.mock.calls[0][1].input.num_images).toBe(2);
    expect(outs.map((o) => o.url)).toEqual(["https://cdn/a.png", "https://cdn/b.png"]);
  });
});
