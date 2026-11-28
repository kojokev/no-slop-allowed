/**
 * Loads config/harness.json, then a profile from config/profiles/, then an override file.
 * Objects deep-merge, arrays replace. The result is validated, so a typo fails at startup, not mid-run.
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
export const CONFIG_DIR = join(ROOT, "config");

const Role = z.object({
  endpoint: z.string(),
  params: z.record(z.string(), z.unknown()),
  timeoutMs: z.number().int().positive(),
});

const Ms = z.number().int().positive();

export const ConfigSchema = z.object({
  run: z.object({
    defaultCount: z.number().int().min(1),
    targetMs: Ms,
    hardCapMs: Ms,
    watchdogMs: Ms,
    fps: z.literal(30),
    /** Every video's length in seconds (B1–B6 spec run-wide constraint); null lets the format cards decide. */
    lengthSec: z.tuple([z.number().positive(), z.number().positive()]).nullable(),
  }),
  budgets: z.object({
    research: Ms,
    concepts: Ms,
    script: Ms,
    storyboard: Ms,
    animatic: Ms,
    production: Ms,
    edit: Ms,
    review: Ms,
  }),
  limits: z.object({ fal: z.number().int().min(1), render: z.number().int().min(1) }),
  thresholds: z.object({
    pass: z.number(),
    floor: z.number(),
    floorRelaxed: z.number(),
    similarity: z.number(),
    wQuality: z.number(),
    wDifference: z.number(),
    voWerMax: z.number(),
    acceptFloor: z.number(),
  }),
  loops: z.object({
    anglesGenerated: z.number().int().min(1),
    anglesKeptMin: z.number().int().min(1),
    poolMin: z.number().int().min(1),
    conceptsPerCall: z.number().int().min(1),
    provocationsPerCall: z.number().int().min(0),
    maxPools: z.number().int().min(1),
    scriptRevisions: z.number().int().min(0),
    stillCandidates: z.number().int().min(1),
    stillCandidatesMax: z.number().int().min(1),
    boardRedos: z.number().int().min(0),
    clipAttempts: z.array(z.enum(["primary", "alternate"])),
    ttsRetries: z.number().int().min(0),
    reviewEditPasses: z.number().int().min(0),
    secondCut: z.boolean(),
    treatment: z.boolean(),
    /** "combined": one call where all three personas judge (fewer calls under the account limit); "separate": one call each. */
    panelMode: z.enum(["combined", "separate"]),
    /** Hero frame options for the payoff shot (spec §3.2 says 3–4; 2 under the fal account limit); 0 turns the step off. */
    heroOptions: z.number().int().min(0),
    /** One checked product reference sheet per brief (spec §3.1). */
    productSheet: z.boolean(),
    multiShot: z.boolean(),
    clipGroupMaxSec: z.number().int().min(3),
    clipGroupMaxShots: z.number().int().min(1),
  }),
  models: z.object({
    llm: z.object({
      chatUrl: z.string(),
      videoEndpoint: z.string(),
      main: z.string(),
      judge: z.string(),
      video: z.string(),
      maxTokens: z.number().int().min(4000),
      webSearchResults: z.number().int().min(1),
      retries: z.number().int().min(0),
      timeoutMs: Ms,
    }),
    still: z.object({ draft: Role, t2i: Role, redo: Role }),
    clip: z.object({ primary: Role, alternate: Role }),
    multiclip: z.object({ primary: Role }),
    music: z.object({ primary: Role }),
    tts: z.object({ primary: Role }),
    stt: z.object({ primary: Role }),
  }),
  render: z.object({
    animaticScale: z.number().positive().max(1),
    endCardSec: z.number().positive(),
    loudness: z.object({ I: z.number(), TP: z.number(), LRA: z.number() }),
    musicVolume: z.number().min(0).max(1),
    musicDuckedVolume: z.number().min(0).max(1),
  }),
});

export type Config = z.infer<typeof ConfigSchema>;

type Json = Record<string, unknown>;

const isObj = (v: unknown): v is Json => !!v && typeof v === "object" && !Array.isArray(v);

export function deepMerge(base: Json, over: Json): Json {
  const out: Json = { ...base };
  for (const [k, v] of Object.entries(over)) {
    if (k === "$comment") continue;
    out[k] = isObj(v) && isObj(base[k]) ? deepMerge(base[k] as Json, v) : v;
  }
  return out;
}

const readJsonFile = (path: string): Json => JSON.parse(readFileSync(path, "utf8")) as Json;

export type LoadOpts = { profile?: string; overridePath?: string };

export function loadConfig(opts: LoadOpts = {}): Config {
  let merged = readJsonFile(join(CONFIG_DIR, "harness.json"));
  if (opts.profile) {
    const p = join(CONFIG_DIR, "profiles", `${opts.profile}.json`);
    if (!existsSync(p)) throw new Error(`unknown config profile "${opts.profile}" (no ${p})`);
    merged = deepMerge(merged, readJsonFile(p));
  }
  if (opts.overridePath) merged = deepMerge(merged, readJsonFile(resolve(opts.overridePath)));
  delete merged.$comment;
  const parsed = ConfigSchema.safeParse(merged);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`invalid harness config: ${issues}`);
  }
  return parsed.data;
}
