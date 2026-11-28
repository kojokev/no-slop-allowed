import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { z } from "zod";
import type { Config } from "../config";
import { backoffMs, deadlineMs, falCall, falLimiter, isRetryable, sleep } from "./fal";
import { type ImageInput, type Llm, LlmJsonError, type LlmJsonRequest, type LlmVideoRequest, type StepCtx } from "./types";

const MIME: Record<string, string> = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif" };

const run = promisify(execFile);
const IMG_CACHE = join(tmpdir(), "nsa-img");

/**
 * Local images go to the model as JPEGs no larger than 1568 px on the long side: full-size stills
 * (3–5 MB PNG each) push a multi-image judge call over the provider's request size limit.
 */
export async function prepareImage(path: string, maxSide = 1568): Promise<string> {
  const st = await stat(path);
  const out = join(IMG_CACHE, `${createHash("sha256").update(`${path}:${st.mtimeMs}:${st.size}:${maxSide}`).digest("hex").slice(0, 24)}.jpg`);
  try {
    await stat(out);
  } catch {
    await mkdir(IMG_CACHE, { recursive: true });
    await run("ffmpeg", ["-v", "error", "-y", "-i", path, "-vf", `scale='min(${maxSide},iw)':'min(${maxSide},ih)':force_original_aspect_ratio=decrease`, "-frames:v", "1", "-q:v", "4", out]);
  }
  return out;
}

async function imagePart(img: ImageInput) {
  if ("url" in img) return { type: "image_url", image_url: { url: img.url } };
  const jpg = await prepareImage(img.path).catch(() => null);
  const b64 = (await readFile(jpg ?? img.path)).toString("base64");
  const mime = jpg ? "image/jpeg" : (MIME[img.path.slice(img.path.lastIndexOf(".")).toLowerCase()] ?? "image/png");
  return { type: "image_url", image_url: { url: `data:${mime};base64,${b64}` } };
}

/** Keywords Anthropic structured outputs reject; zod still enforces them when the reply is parsed. */
const UNSUPPORTED = new Set(["$schema", "propertyNames", "minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum", "multipleOf", "minLength", "maxLength", "maxItems", "pattern"]);

function stripUnsupported(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(stripUnsupported);
  if (!node || typeof node !== "object") return node;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
    if (UNSUPPORTED.has(k)) continue;
    if (k === "minItems" && typeof v === "number" && v > 1) continue;
    out[k] = stripUnsupported(v);
  }
  return out;
}

/** JSON Schema for response_format, reduced to what the provider accepts. */
export function jsonSchemaFor(schema: z.ZodType<unknown>): Record<string, unknown> {
  return stripUnsupported(z.toJSONSchema(schema)) as Record<string, unknown>;
}

/** Pulls the first JSON object or array out of a prose or fenced reply. */
export function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = fenced ? fenced[1] : text;
  const start = candidate.search(/[[{]/);
  if (start < 0) throw new Error("no JSON found");
  const close = candidate[start] === "{" ? "}" : "]";
  const end = candidate.lastIndexOf(close);
  if (end <= start) throw new Error("unterminated JSON");
  return JSON.parse(candidate.slice(start, end + 1));
}

type ChatReply = {
  choices?: { message?: { content?: string | null }; finish_reason?: string }[];
  usage?: { cost?: number };
};

/** 429s here are usually the account concurrency limit, so retries are patient (config.models.llm.retries). */
/** fal rejects with this when the account's concurrency limit is full (possibly by another process on the same key). */
const isConcurrencyLimit = (err: unknown) => (err as { status?: number })?.status === 429 && /concurrent/i.test(String((err as Error)?.message));
const MAX_CONCURRENCY_WAITS = 60;

async function postChat(url: string, body: Record<string, unknown>, timeoutMs: number, retries: number, ctx: StepCtx): Promise<ChatReply> {
  let lastErr: unknown;
  let waits = 0;
  for (let attempt = 0; attempt <= retries; ) {
    try {
      // One account-wide queue: chat calls share the fal limiter with media jobs (the account limit covers both).
      return await falLimiter()(async () => {
        const res = await fetch(url, {
          method: "POST",
          headers: { Authorization: `Key ${process.env.FAL_KEY ?? ""}`, "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(deadlineMs(ctx, timeoutMs)),
        });
        if (!res.ok) throw Object.assign(new Error(`LLM HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`), { status: res.status });
        return (await res.json()) as ChatReply;
      });
    } catch (err) {
      lastErr = err;
      // A full account is a wait, not a failure: keep waiting while the run has time (doesn't use up retries).
      if (isConcurrencyLimit(err) && waits < MAX_CONCURRENCY_WAITS && ctx.clock.remaining() > 20_000) {
        await sleep(backoffMs(Math.min(waits++, 3)));
        continue;
      }
      if (!isRetryable(err) || attempt === retries || ctx.clock.remaining() < 15_000) break;
      await sleep(backoffMs(attempt));
      attempt++;
    }
  }
  throw lastErr;
}

export function createLlm(config: Config): Llm {
  const m = config.models.llm;
  return {
    async json<T>(r: LlmJsonRequest<T>, ctx: StepCtx): Promise<T> {
      const images = await Promise.all((r.images ?? []).map(imagePart));
      const messages = [
        { role: "system", content: r.system },
        { role: "user", content: [{ type: "text", text: r.user }, ...images] },
      ];
      const schema = jsonSchemaFor(r.schema as z.ZodType<unknown>);
      let maxTokens = Math.max(4000, r.maxTokens ?? m.maxTokens);
      const model = r.role === "judge" ? m.judge : m.main;
      let lastRaw = "";
      return ctx.step.call(
        "llm.json",
        { model, schemaName: r.schemaName, system: r.system, user: r.user, images: images.length, webSearch: !!r.webSearch },
        async () => {
            for (let attempt = 0; attempt < 2; attempt++) {
              const body: Record<string, unknown> = {
                model,
                max_tokens: maxTokens,
                messages,
                response_format: { type: "json_schema", json_schema: { name: r.schemaName, strict: false, schema } },
              };
              if (r.webSearch) body.plugins = [{ id: "web", max_results: m.webSearchResults }];
              const reply = await postChat(m.chatUrl, body, m.timeoutMs, m.retries, ctx);
              if (reply.usage?.cost) ctx.step.addCost(reply.usage.cost);
              const choice = reply.choices?.[0];
              lastRaw = choice?.message?.content ?? "";
              if (choice?.finish_reason !== "length" && lastRaw) {
                try {
                  const parsed = r.schema.safeParse(extractJson(lastRaw));
                  if (parsed.success) return parsed.data;
                } catch {
                  /* retry below */
                }
              }
              maxTokens *= 2;
            }
            throw new LlmJsonError(`${r.schemaName}: no schema-valid reply after 2 attempts`, lastRaw.slice(0, 2000));
        },
      );
    },

    async watchVideo<T>(r: LlmVideoRequest<T>, ctx: StepCtx): Promise<T> {
      const schemaText = JSON.stringify(jsonSchemaFor(r.schema as z.ZodType<unknown>));
      const prompt = `${r.prompt}\n\nReply with ONLY a JSON object matching this JSON Schema:\n${schemaText}`;
      let lastRaw = "";
      for (let attempt = 0; attempt < 2; attempt++) {
        const data = await falCall<{ output: string; usage?: { cost?: number } }>(
          m.videoEndpoint,
          { model: m.video, system_prompt: r.system, prompt, video_urls: r.videoUrls, max_tokens: m.maxTokens },
          ctx,
          { salt: `watch-${attempt}`, cache: attempt === 0, timeoutMs: m.timeoutMs },
        );
        if (data.usage?.cost) ctx.step.addCost(data.usage.cost);
        lastRaw = data.output ?? "";
        try {
          const parsed = r.schema.safeParse(extractJson(lastRaw));
          if (parsed.success) return parsed.data;
        } catch {
          /* retry */
        }
      }
      throw new LlmJsonError("watchVideo: no schema-valid reply after 2 attempts", lastRaw.slice(0, 2000));
    },
  };
}
