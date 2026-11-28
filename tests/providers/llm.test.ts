import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";

const { subscribe } = vi.hoisted(() => ({ subscribe: vi.fn() }));
vi.mock("@fal-ai/client", () => ({ fal: { subscribe, config: vi.fn(), storage: { upload: vi.fn() } } }));

import { createLlm } from "../../src/providers/llm";
import { setFalCache, setFalBackoff } from "../../src/providers/fal";
import { createCache } from "../../src/core/cache";
import { LlmJsonError } from "../../src/providers/types";
import { loadConfig } from "../../src/config";
import { testCtx } from "../helpers/ctx";

const Schema = z.object({ a: z.number() });

function reply(content: string, finish = "stop") {
  return new Response(
    JSON.stringify({ choices: [{ message: { content }, finish_reason: finish }], usage: { cost: 0.01 } }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
}

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  process.env.FAL_KEY = "test-key";
  setFalCache(createCache(mkdtempSync(join(tmpdir(), "c-"))));
  setFalBackoff([1, 1]);
  subscribe.mockReset();
});
afterEach(() => vi.unstubAllGlobals());

describe("llm.json", () => {
  test("sends the main model, a generous max_tokens and a JSON schema built from the zod schema", async () => {
    fetchMock.mockResolvedValueOnce(reply('{"a":1}'));
    const llm = createLlm(loadConfig());
    const out = await llm.json({ system: "s", user: "u", schema: Schema, schemaName: "thing" }, testCtx());
    expect(out).toEqual({ a: 1 });
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(fetchMock.mock.calls[0][0]).toBe("https://fal.run/openrouter/router/openai/v1/chat/completions");
    expect(body.model).toBe("anthropic/claude-opus-5.5");
    expect(body.max_tokens).toBeGreaterThanOrEqual(4000);
    expect(body.response_format.type).toBe("json_schema");
    expect(body.response_format.json_schema.schema.properties).toEqual(
      (z.toJSONSchema(Schema) as { properties: unknown }).properties,
    );
  });

  test("turns a local image path into a data URI image part", async () => {
    fetchMock.mockResolvedValueOnce(reply('{"a":2}'));
    const dir = mkdtempSync(join(tmpdir(), "img-"));
    const png = join(dir, "x.png");
    writeFileSync(png, Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    const llm = createLlm(loadConfig());
    await llm.json({ system: "s", user: "u", schema: Schema, schemaName: "t", images: [{ path: png }] }, testCtx());
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    const parts = body.messages[1].content;
    const img = parts.find((p: { type: string }) => p.type === "image_url");
    expect(img.image_url.url.startsWith("data:image/png;base64,")).toBe(true);
  });

  test("retries a truncated reply once with double max_tokens", async () => {
    fetchMock.mockResolvedValueOnce(reply('{"a":', "length")).mockResolvedValueOnce(reply('{"a":3}'));
    const llm = createLlm(loadConfig());
    const out = await llm.json({ system: "s", user: "u", schema: Schema, schemaName: "t" }, testCtx());
    expect(out).toEqual({ a: 3 });
    const first = JSON.parse(fetchMock.mock.calls[0][1].body).max_tokens;
    const second = JSON.parse(fetchMock.mock.calls[1][1].body).max_tokens;
    expect(second).toBe(first * 2);
  });

  test("throws LlmJsonError after two schema-invalid replies", async () => {
    fetchMock.mockResolvedValueOnce(reply('{"a":"x"}')).mockResolvedValueOnce(reply("not json"));
    const llm = createLlm(loadConfig());
    await expect(
      llm.json({ system: "s", user: "u", schema: Schema, schemaName: "t" }, testCtx()),
    ).rejects.toBeInstanceOf(LlmJsonError);
  });
});

describe("llm.watchVideo", () => {
  test("extracts JSON from a prose reply", async () => {
    subscribe.mockResolvedValueOnce({ data: { output: 'Sure.\n```json\n{"a":4}\n```' } });
    const llm = createLlm(loadConfig({ profile: "dev" }));
    const out = await llm.watchVideo({ videoUrls: ["https://v/x.mp4"], system: "s", prompt: "p", schema: Schema }, testCtx());
    expect(out).toEqual({ a: 4 });
    expect(subscribe.mock.calls[0][0]).toBe("openrouter/router/video");
    expect(subscribe.mock.calls[0][1].input.model).toBe("google/gemini-3.8-flash");
  });

  test("throws LlmJsonError after two invalid replies", async () => {
    subscribe.mockResolvedValue({ data: { output: "no json here" } });
    const llm = createLlm(loadConfig({ profile: "dev" }));
    await expect(
      llm.watchVideo({ videoUrls: ["https://v/x.mp4"], system: "s", prompt: "p", schema: Schema }, testCtx({ seed: 99 })),
    ).rejects.toBeInstanceOf(LlmJsonError);
  });
});

describe("llm.json concurrency limit", () => {
  test("waits out repeated 429 concurrency errors and then succeeds", async () => {
    const limited = () => new Response(JSON.stringify({ detail: "Reached concurrent requests limit of 2" }), { status: 429 });
    fetchMock
      .mockResolvedValueOnce(limited())
      .mockResolvedValueOnce(limited())
      .mockResolvedValueOnce(limited())
      .mockResolvedValueOnce(reply('{"a":5}'));
    const llm = createLlm(loadConfig());
    expect(await llm.json({ system: "s", user: "u", schema: Schema, schemaName: "t" }, testCtx())).toEqual({ a: 5 });
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });
});

describe("jsonSchemaFor", () => {
  test("strips keywords Anthropic structured outputs reject, at any depth", async () => {
    const { jsonSchemaFor } = await import("../../src/providers/llm");
    const s = z.object({
      scores: z.record(z.string(), z.object({ score: z.number().min(1).max(5), reason: z.string().max(200) })),
      pair: z.array(z.number().int()).length(2),
    });
    const json = JSON.stringify(jsonSchemaFor(s));
    for (const k of ["propertyNames", "minimum", "maximum", "maxLength", "minLength", "maxItems", "$schema"]) expect(json).not.toContain(`"${k}"`);
    expect(json).not.toMatch(/"minItems":\s*[2-9]/);
    expect(json).toContain('"additionalProperties"');
  });
});

describe("llm.json roles", () => {
  test("judge calls use the configured judge model", async () => {
    fetchMock.mockResolvedValueOnce(reply('{"a":1}'));
    const { deepMerge } = await import("../../src/config");
    const cfg = deepMerge(loadConfig() as never, { models: { llm: { judge: "anthropic/claude-sonnet-5.5" } } }) as never;
    await createLlm(cfg).json({ system: "s", user: "u", schema: Schema, schemaName: "t", role: "judge" }, testCtx());
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).model).toBe("anthropic/claude-sonnet-5.5");
  });
});

describe("one queue for every fal request", () => {
  test("LLM chat calls go through the shared fal limiter", async () => {
    const { falLimiter } = await import("../../src/providers/fal");
    let active = 0;
    let peak = 0;
    fetchMock.mockImplementation(async () => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 15));
      active--;
      return reply('{"a":1}');
    });
    const { setFalLimit } = await import("../../src/providers/fal");
    setFalLimit(1);
    const llm = createLlm(loadConfig());
    await Promise.all([1, 2, 3].map(() => llm.json({ system: "s", user: "u", schema: Schema, schemaName: "t" }, testCtx())));
    expect(peak).toBe(1);
    expect(typeof falLimiter()).toBe("function");
    setFalLimit(8);
  });
});

describe("image payloads", () => {
  test("a large local image is sent as a downscaled JPEG", async () => {
    const { execFileSync } = await import("node:child_process");
    const dir = mkdtempSync(join(tmpdir(), "big-"));
    const big = join(dir, "big.png");
    execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=size=3000x2000", "-frames:v", "1", big]);
    fetchMock.mockResolvedValueOnce(reply('{"a":1}'));
    await createLlm(loadConfig()).json({ system: "s", user: "u", schema: Schema, schemaName: "t", images: [{ path: big }] }, testCtx());
    const url: string = JSON.parse(fetchMock.mock.calls[0][1].body).messages[1].content[1].image_url.url;
    expect(url.startsWith("data:image/jpeg;base64,")).toBe(true);
    expect(url.length).toBeLessThan(900_000);
  });
});

describe("account concurrency 429s are retried while the clock allows", () => {
  test("ten concurrency rejections in a row still end in success (more than the retry count)", async () => {
    const limited = () => new Response(JSON.stringify({ detail: "Reached concurrent requests limit of 2", type: "concurrent_requests_limit" }), { status: 429 });
    for (let i = 0; i < 10; i++) fetchMock.mockResolvedValueOnce(limited());
    fetchMock.mockResolvedValueOnce(reply('{"a":7}'));
    const llm = createLlm(loadConfig());
    expect(await llm.json({ system: "s", user: "u", schema: Schema, schemaName: "t" }, testCtx())).toEqual({ a: 7 });
    expect(fetchMock).toHaveBeenCalledTimes(11);
  });

  test("an ordinary server error still stops at the retry count", async () => {
    fetchMock.mockImplementation(async () => new Response("boom", { status: 500 }));
    const llm = createLlm(loadConfig());
    await expect(llm.json({ system: "s", user: "u", schema: Schema, schemaName: "t" }, testCtx())).rejects.toThrow(/500/);
    expect(fetchMock.mock.calls.length).toBe(loadConfig().models.llm.retries + 1);
  });
});
