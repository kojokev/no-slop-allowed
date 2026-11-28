/** Fake providers for step and pipeline tests: canned LLM replies by schema name, local media files. */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { vi } from "vitest";
import type { LlmJsonRequest, LlmVideoRequest, Media, Providers } from "../src/providers/types";

const FIX = join(tmpdir(), "nsa-fixtures");

/** A small PNG and a 3s mp4 (with audio), generated once per machine. */
export function fixtureMedia() {
  mkdirSync(FIX, { recursive: true });
  const png = join(FIX, "still.png");
  const mp4 = join(FIX, "clip.mp4");
  const mp3 = join(FIX, "audio.mp3");
  if (!existsSync(png)) execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=c=0x334455:s=540x960", "-frames:v", "1", png]);
  if (!existsSync(mp4))
    execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc=duration=3:size=540x960:rate=30", "-f", "lavfi", "-i", "sine=frequency=330:duration=3", "-shortest", "-pix_fmt", "yuv420p", mp4]);
  if (!existsSync(mp3)) execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "sine=frequency=220:duration=4", mp3]);
  return { png, mp4, mp3 };
}

type JsonHandler = (r: LlmJsonRequest<unknown>) => unknown;

export function fakeProviders(handlers: Record<string, JsonHandler> = {}, opts: { media?: Partial<Media>; video?: (r: LlmVideoRequest<unknown>) => unknown } = {}): Providers & {
  calls: { json: string[]; video: number };
} {
  const f = fixtureMedia();
  const calls = { json: [] as string[], video: 0 };
  const media: Media = {
    still: vi.fn(async () => ({ url: "https://example.invalid/still.png", path: f.png })),
    // Delegates to still() (as overridden) so per-call recorders keep working; tests can supply their own.
    stills: vi.fn(async (r, ctx) => Promise.all(Array.from({ length: r.count }, (_, i) => media.still({ ...r, salt: `${r.salt ?? ""}-${i}` }, ctx)))),
    clip: vi.fn(async () => ({ url: "https://example.invalid/clip.mp4", path: f.mp4 })),
    multiClip: vi.fn(async () => ({ url: "https://example.invalid/group.mp4", path: f.mp4 })),
    music: vi.fn(async () => ({ url: "https://example.invalid/music.mp3", path: f.mp3 })),
    tts: vi.fn(async () => ({ url: "https://example.invalid/vo.mp3", path: f.mp3 })),
    stt: vi.fn(async () => ({ text: "", words: [] })),
    upload: vi.fn(async (p: string) => `https://example.invalid/up/${p.split("/").pop()}`),
    ...opts.media,
  };
  return {
    calls,
    llm: {
      async json<T>(r: LlmJsonRequest<T>): Promise<T> {
        calls.json.push(r.schemaName);
        const h = handlers[r.schemaName];
        if (!h) throw new Error(`fake llm: no handler for schema "${r.schemaName}"`);
        return r.schema.parse(h(r as LlmJsonRequest<unknown>));
      },
      async watchVideo<T>(r: LlmVideoRequest<T>): Promise<T> {
        calls.video++;
        if (!opts.video) throw new Error("fake llm: no video handler");
        return r.schema.parse(opts.video(r as LlmVideoRequest<unknown>));
      },
    },
    media,
  };
}
