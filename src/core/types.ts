/** Zod schemas for every artifact a run writes (spec §7, §12). */
import { z } from "zod";

export const FORMAT_IDS = ["tiktok", "linkedin", "explainer", "brand_film", "teaser"] as const;
export const STYLE_IDS = [
  "cinematic",
  "ugc",
  "product_studio",
  "stylised_3d",
  "illustrated_2d",
  "kinetic_type",
  "ui_led",
  "documentary",
] as const;
export const STRUCTURE_IDS = ["narrative", "demo", "montage", "single_take", "list", "mock_genre", "before_after"] as const;
export const TONE_IDS = ["playful", "earnest", "deadpan", "epic", "intimate", "rebellious"] as const;
export const AUDIO_IDS = ["vo_led", "music_only", "sound_design", "text_led"] as const;
export const MODALITY_IDS = ["ai_video", "code", "hybrid", "real_asset"] as const;
export const ASPECTS = ["9:16", "1:1", "4:5", "16:9"] as const;
export const SHOT_METHODS = ["ai_video", "code_scene", "real_asset"] as const;
export const CODE_COMPONENTS = ["kinetic_type", "ui_mock", "end_card"] as const;
export const MOTIONS = ["push_in", "pull_out", "pan_left", "pan_right"] as const;

export const FormatId = z.enum(FORMAT_IDS);
export const StyleId = z.enum(STYLE_IDS);
export const Aspect = z.enum(ASPECTS);
export type FormatId = z.infer<typeof FormatId>;
export type StyleId = z.infer<typeof StyleId>;
export type Aspect = z.infer<typeof Aspect>;

export const ASPECT_SIZE: Record<Aspect, { width: number; height: number }> = {
  "9:16": { width: 1080, height: 1920 },
  "1:1": { width: 1080, height: 1080 },
  "4:5": { width: 1080, height: 1350 },
  "16:9": { width: 1920, height: 1080 },
};

export const Brief = z.object({
  slug: z.string(),
  path: z.string(),
  name: z.string(),
  url: z.string().optional(),
  description: z.string(),
  objective: z.string().optional(),
  constraints: z.object({
    format: FormatId.optional(),
    lengthSec: z.number().optional(),
    cta: z.string().optional(),
    audience: z.string().optional(),
  }),
});
export type Brief = z.infer<typeof Brief>;

export const Asset = z.object({
  path: z.string(),
  url: z.string().optional(),
  kind: z.enum(["product", "ui", "logo", "other"]),
  description: z.string(),
  usableAsReference: z.boolean(),
});
export type Asset = z.infer<typeof Asset>;

export const Dossier = z.object({
  product: z.object({
    what: z.string(),
    features: z.array(z.string()),
    numbers: z.array(z.string()),
    distinctive: z.array(z.string()),
    price: z.string().optional(),
  }),
  audience: z.object({ who: z.string(), moments: z.array(z.string()) }),
  voices: z.array(z.object({ quote: z.string(), source: z.string() })),
  brand: z.object({
    palette: z.array(z.string()),
    fonts: z.array(z.string()),
    logoUrl: z.string().optional(),
    tagline: z.string().optional(),
    tone: z.array(z.string()),
    copySamples: z.array(z.string()),
  }),
  categoryCliches: z.array(z.string()),
  assets: z.array(Asset),
  gaps: z.array(z.string()),
});
export type Dossier = z.infer<typeof Dossier>;

export const Angle = z.object({
  id: z.string(),
  truth: z.string(),
  audience: z.string(),
  emotion: z.string(),
  evidence: z.string(),
});
export type Angle = z.infer<typeof Angle>;

export const ConceptTags = z.object({
  angle: z.string(),
  format: FormatId,
  style: StyleId,
  structure: z.enum(STRUCTURE_IDS),
  tone: z.enum(TONE_IDS),
  audio: z.enum(AUDIO_IDS),
  modality: z.enum(MODALITY_IDS),
});
export type ConceptTags = z.infer<typeof ConceptTags>;

export const Concept = z.object({
  id: z.string(),
  idea: z.string(),
  hook: z.string(),
  structure: z.array(z.string()),
  whyThisBrand: z.string(),
  needs: z.array(z.string()),
  risks: z.array(z.string()),
  tags: ConceptTags,
  provocations: z.array(z.string()),
  /** Director persona id (spec §2.2), assigned after selection; distinct within a run. */
  persona: z.string().optional(),
});
export type Concept = z.infer<typeof Concept>;

export const ScoredConcept = Concept.extend({
  quality: z.number(),
  scores: z.record(z.string(), z.number()),
  hardFails: z.array(z.string()),
  fixes: z.array(z.string()),
});
export type ScoredConcept = z.infer<typeof ScoredConcept>;

export const StyleRules = z.object({
  palette: z.object({ bg: z.string(), fg: z.string(), accent: z.string() }),
  lighting: z.string(),
  lens: z.string(),
  texture: z.string(),
  typeTreatment: z.string(),
});
export type StyleRules = z.infer<typeof StyleRules>;

export const CodeScene = z.object({
  component: z.enum(CODE_COMPONENTS),
  props: z.record(z.string(), z.unknown()),
});
export type CodeScene = z.infer<typeof CodeScene>;

export const Shot = z.object({
  id: z.string(),
  durationSec: z.number(),
  see: z.string(),
  camera: z.string(),
  method: z.enum(SHOT_METHODS),
  showsProduct: z.boolean(),
  overlay: z.string().optional(),
  transition: z.string(),
  sound: z.string().optional(),
  codeScene: CodeScene.optional(),
  assetRef: z.string().optional(),
  // Shot row fields (B1–B6 spec §2.4). Required for ai_video shots by the mechanical check.
  framing: z.string().optional(),
  blocking: z.string().optional(),
  acting: z.string().optional(),
  background: z.string().optional(),
  focus: z.string().optional(),
  light: z.string().optional(),
  worldMovement: z.string().optional(),
  sfx: z.string().optional(),
  locationId: z.string().optional(),
});
export type Shot = z.infer<typeof Shot>;
export const ROW_FIELDS = ["framing", "blocking", "acting", "background", "focus", "light", "worldMovement", "sfx", "locationId"] as const;

export const Script = z.object({
  conceptId: z.string(),
  format: FormatId,
  aspect: Aspect,
  durationSec: z.number(),
  beats: z.array(z.object({ label: z.string(), text: z.string() })),
  vo: z.string().optional(),
  music: z.object({ mood: z.string(), bpm: z.number(), lengthSec: z.number() }),
  styleRules: StyleRules,
  fontFamily: z.string(),
  shots: z.array(Shot),
  altHookShotId: z.string(),
  endCard: z.object({ line: z.string(), cta: z.string().optional() }),
  /** One line that holds for the whole film, e.g. "window always frame-left" (180° rule). */
  cameraRule: z.string().optional(),
  /** Where people and the product sit, and in what pose, so it stays the same across shots. */
  fixedPositions: z.string().optional(),
  /** From the treatment: things this film never shows (added to image/video negatives and judge hard fails). */
  neverShow: z.array(z.string()).optional(),
  persona: z.string().optional(),
});
export type Script = z.infer<typeof Script>;

export const JudgeResult = z.object({
  scores: z.record(z.string(), z.object({ score: z.number(), reason: z.string() })),
  hardFails: z.array(z.string()),
  fixes: z.array(z.string()),
});
export type JudgeResult = z.infer<typeof JudgeResult>;

export const CaptionCue = z.object({ startSec: z.number(), endSec: z.number(), text: z.string() });
export type CaptionCue = z.infer<typeof CaptionCue>;

export const TimelineShot = z.object({
  id: z.string(),
  durationSec: z.number(),
  kind: z.enum(["still", "clip", "code"]),
  src: z.string().optional(),
  /** For a segment of a multi-shot clip: where in the clip this shot starts. */
  clipStartSec: z.number().optional(),
  motion: z.enum(MOTIONS).optional(),
  code: CodeScene.optional(),
  overlay: z.string().optional(),
});
export type TimelineShot = z.infer<typeof TimelineShot>;

export const Timeline = z.object({
  aspect: Aspect,
  fps: z.literal(30),
  fontFamily: z.string(),
  palette: z.object({ bg: z.string(), fg: z.string(), accent: z.string() }),
  shots: z.array(TimelineShot),
  captions: z.array(CaptionCue).optional(),
  musicUrl: z.string().optional(),
  voUrl: z.string().optional(),
  voStartSec: z.number().optional(),
  voDurationSec: z.number().optional(),
  mix: z.object({ musicVolume: z.number(), duckedVolume: z.number() }).optional(),
  endCard: z.object({
    line: z.string(),
    cta: z.string().optional(),
    logoUrl: z.string().optional(),
    durationSec: z.number(),
  }),
});
export type Timeline = z.infer<typeof Timeline>;

export const BranchResult = z.object({
  branch: z.number(),
  conceptId: z.string(),
  slug: z.string(),
  idea: z.string(),
  format: FormatId,
  style: StyleId,
  finalPath: z.string(),
  animaticPath: z.string().optional(),
  storyboardPath: z.string().optional(),
  score: z.number(),
  result: JudgeResult.nullable(),
  usedFallbacks: z.array(z.string()),
});
export type BranchResult = z.infer<typeof BranchResult>;

export const Summary = z.object({
  briefSlug: z.string(),
  runId: z.string(),
  topPick: z.number(),
  videos: z.array(
    z.object({
      rank: z.number(),
      branch: z.number(),
      path: z.string(),
      idea: z.string(),
      format: FormatId,
      style: StyleId,
      score: z.number(),
      top_pick: z.boolean(),
    }),
  ),
});
export type Summary = z.infer<typeof Summary>;
