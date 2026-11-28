/**
 * Model routing table (spec §13). Every model is reached through fal with FAL_KEY.
 * Swap models here, not in step code.
 */

export const LLM_CHAT_URL = "https://fal.run/openrouter/router/openai/v1/chat/completions";
export const LLM_VIDEO_ENDPOINT = "openrouter/router/video";

export const MODELS = {
  llm: {
    main: "anthropic/claude-opus-5.5",
    video: "google/gemini-3.1-pro-preview",
  },
  still: {
    /** Reference-guided stills. */
    draft: "bytedance/seedream/v5.5/edit",
    /** Stills with no reference image. */
    t2i: "bytedance/seedream/v5.5/text-to-image",
    /** Stronger reference fidelity, ~$1/image: redos only. */
    redo: "google/nano-banana-2.1/edit",
  },
  clip: {
    primary: "kling/v4/image-to-video",
    alternate: "google/gemini-omni-flash/v1.2/image-to-video",
  },
  music: {
    primary: "elevenlabs/music/v2.5",
    alternate: "google/lyria-3.5",
  },
  tts: { primary: "elevenlabs/tts/eleven-v4" },
  stt: { primary: "fal-ai/elevenlabs/speech-to-text/scribe-v2" },
} as const;

export type Models = {
  llm: { main: string; video: string };
  still: { draft: string; t2i: string; redo: string };
  clip: { primary: string; alternate: string };
  music: { primary: string; alternate: string };
  tts: { primary: string };
  stt: { primary: string };
};

/** `--dev` swaps every expensive role for its cheaper model. */
export function modelsFor(dev: boolean): Models {
  if (!dev) return structuredClone(MODELS) as Models;
  return {
    ...structuredClone(MODELS),
    llm: { main: MODELS.llm.main, video: "google/gemini-3.8-flash" },
    still: { ...MODELS.still, redo: MODELS.still.draft },
    clip: { primary: MODELS.clip.alternate, alternate: MODELS.clip.alternate },
  } as Models;
}
