import type { z } from "zod";
import type { RunClock } from "../core/clock";
import type { StepHandle } from "../core/trace";
import type { Aspect } from "../core/types";

/** Everything a step needs to call a model: where to trace, the clock, the seed, scratch space. */
export type StepCtx = {
  step: StepHandle;
  clock: RunClock;
  seed: number;
  workDir: string;
  dev: boolean;
};

export type ImageInput = { url: string } | { path: string };

export type LlmJsonRequest<T> = {
  system: string;
  user: string;
  schema: z.ZodType<T>;
  schemaName: string;
  images?: ImageInput[];
  webSearch?: boolean;
  maxTokens?: number;
  /** "judge" calls use config models.llm.judge; everything else uses models.llm.main. */
  role?: "main" | "judge";
};

export type LlmVideoRequest<T> = {
  videoUrls: string[];
  system: string;
  prompt: string;
  schema: z.ZodType<T>;
};

export interface Llm {
  json<T>(r: LlmJsonRequest<T>, ctx: StepCtx): Promise<T>;
  watchVideo<T>(r: LlmVideoRequest<T>, ctx: StepCtx): Promise<T>;
}

export type MediaOut = { url: string; path: string };

export type SttWord = { text: string; start: number; end: number };

export interface Media {
  still(r: { prompt: string; aspect: Aspect; refs?: string[]; tier: "draft" | "redo"; salt?: string }, ctx: StepCtx): Promise<MediaOut>;
  /** Several candidates from ONE request (the model's num_images): one account slot instead of `count`. */
  stills(r: { prompt: string; aspect: Aspect; refs?: string[]; tier: "draft" | "redo"; salt?: string; count: number }, ctx: StepCtx): Promise<MediaOut[]>;
  clip(
    r: { imageUrl: string; prompt: string; aspect: Aspect; durationSec: number; tier: "primary" | "alternate"; salt?: string },
    ctx: StepCtx,
  ): Promise<MediaOut>;
  /** One clip covering several shots (spec §4.1): frames are the shots' storyboard frames in order. */
  multiClip(
    r: { frames: string[]; segments: number[]; prompt: string; perShot: string[]; aspect: Aspect; salt?: string },
    ctx: StepCtx,
  ): Promise<MediaOut>;
  music(r: { prompt: string; lengthSec: number }, ctx: StepCtx): Promise<MediaOut>;
  tts(r: { text: string; salt?: string }, ctx: StepCtx): Promise<MediaOut>;
  stt(r: { audioUrl: string }, ctx: StepCtx): Promise<{ text: string; words: SttWord[] }>;
  upload(path: string): Promise<string>;
}

export type Providers = { llm: Llm; media: Media };

/** The model's reply could not be parsed into the schema, even after a retry. Loops treat it as a failed attempt. */
export class LlmJsonError extends Error {
  constructor(
    message: string,
    readonly raw?: string,
  ) {
    super(message);
    this.name = "LlmJsonError";
  }
}
