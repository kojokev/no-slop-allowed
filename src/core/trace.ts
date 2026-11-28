import { mkdir, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";

type Stage = "shared" | "branch" | "portfolio";

type ToolCall = { tool: string; arguments: unknown; result: unknown; duration_ms: number; status: "running" | "done" | "error"; started_at: string };

type StepRecord = {
  id: string;
  name: string;
  stage: Stage;
  branch?: number;
  attempt?: number;
  model: string | null;
  inputs: unknown;
  prompt: string | null;
  tool_calls: ToolCall[];
  outputs: unknown;
  scores?: unknown;
  decision?: string;
  cost_usd?: number;
  started_at: string;
  ended_at?: string;
  status: "running" | "done";
  duration_ms: number;
};

type TraceMeta = { brief: string; run_id: string; config: Record<string, unknown> };

const MAX_INLINE = 4096;
const SECRET_KEYS = /^(authorization|fal_key|api_key|apikey|x-api-key)$/i;
const SECRET_VALUE = /fal_sk_[A-Za-z0-9:_-]+/g;

/** Deep-copies a value with credentials removed. */
function sanitize(value: unknown): unknown {
  if (typeof value === "string") return value.replace(SECRET_VALUE, "[redacted]");
  if (Array.isArray(value)) return value.map(sanitize);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, SECRET_KEYS.test(k) ? "[redacted]" : sanitize(v)]),
    );
  }
  return value;
}

/** Keeps the trace readable: large payloads (base64 images, page text) become a truncated summary. */
function compact(value: unknown): unknown {
  const json = JSON.stringify(value) ?? "null";
  if (json.length <= MAX_INLINE) return value;
  return { summary: `${json.slice(0, MAX_INLINE - 96)}…`, bytes: json.length };
}

export class StepHandle {
  private readonly t0 = Date.now();
  constructor(
    private readonly record: StepRecord,
    private readonly onChange: () => void,
  ) {}

  async call<T>(tool: string, args: unknown, fn: () => Promise<T>): Promise<T> {
    const t = Date.now();
    const entry: ToolCall = { tool, arguments: compact(sanitize(args)), result: null, duration_ms: 0, status: "running", started_at: new Date().toISOString() };
    this.record.tool_calls.push(entry);
    this.onChange(); // in-flight calls are visible (the UI shows what is waiting on fal)
    try {
      const result = await fn();
      entry.result = compact(sanitize(result));
      entry.status = "done";
      return result;
    } catch (err) {
      entry.result = { error: err instanceof Error ? err.message : String(err) };
      entry.status = "error";
      throw err;
    } finally {
      entry.duration_ms = Date.now() - t;
      this.onChange();
    }
  }

  set(fields: Partial<Pick<StepRecord, "inputs" | "prompt" | "outputs" | "scores" | "decision" | "cost_usd" | "model">>): void {
    for (const [k, v] of Object.entries(fields)) {
      (this.record as Record<string, unknown>)[k] = k === "prompt" ? v : compact(sanitize(v));
    }
    this.onChange();
  }

  addCost(usd: number): void {
    this.record.cost_usd = (this.record.cost_usd ?? 0) + usd;
  }

  end(): void {
    this.record.duration_ms = Date.now() - this.t0;
    this.record.status = "done";
    this.record.ended_at = new Date().toISOString();
    this.onChange();
  }
}

/** Writes traces.json in the README's shape, incrementally (≤1/s) so a crash still leaves a trace. */
export class Tracer {
  private readonly steps: StepRecord[] = [];
  private readonly startedAt = new Date().toISOString();
  private timer: NodeJS.Timeout | null = null;
  private chain: Promise<void> = Promise.resolve();
  private finishedAt: string | null = null;
  private outputs: { output_videos: unknown[]; output_video: string | null } = { output_videos: [], output_video: null };

  constructor(
    private readonly runDir: string,
    private readonly meta: TraceMeta,
  ) {}

  step(name: string, opts: { stage: Stage; branch?: number; attempt?: number; model?: string }): StepHandle {
    const record: StepRecord = {
      id: `step-${this.steps.length + 1}`,
      name,
      stage: opts.stage,
      ...(opts.branch !== undefined ? { branch: opts.branch } : {}),
      ...(opts.attempt !== undefined ? { attempt: opts.attempt } : {}),
      model: opts.model ?? null,
      inputs: {},
      prompt: null,
      tool_calls: [],
      outputs: {},
      started_at: new Date().toISOString(),
      status: "running",
      duration_ms: 0,
    };
    this.steps.push(record);
    this.schedule();
    return new StepHandle(record, () => this.schedule());
  }

  private schedule(): void {
    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.enqueue();
    }, 1000);
    this.timer.unref();
  }

  /** Writes are serialised so an older snapshot can never land after a newer one. */
  private enqueue(): Promise<void> {
    this.chain = this.chain.then(() => this.write()).catch(() => undefined);
    return this.chain;
  }

  private async write(): Promise<void> {
    await mkdir(this.runDir, { recursive: true });
    const body = {
      brief: this.meta.brief,
      run_id: this.meta.run_id,
      config: this.meta.config,
      started_at: this.startedAt,
      finished_at: this.finishedAt,
      output_video: this.outputs.output_video,
      output_videos: this.outputs.output_videos,
      steps: this.steps,
    };
    const path = join(this.runDir, "traces.json");
    const tmp = `${path}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
    await writeFile(tmp, JSON.stringify(body, null, 2));
    await rename(tmp, path);
  }

  async finish(outputs: { output_videos: unknown[]; output_video: string | null }): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.outputs = outputs;
    this.finishedAt = new Date().toISOString();
    await this.enqueue();
  }
}
