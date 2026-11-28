/** B4 Production (spec §7): clips (retry → alternate → still), music, voiceover with STT check → captions. */
import { join } from "node:path";
import type { Config } from "../config";
import { retryThenFallback } from "../core/loop";
import type { CaptionCue, Dossier, JudgeResult, Script, Shot } from "../core/types";
import { rubricText } from "../judges/rubrics";
import { judgmentFor, judgmentSchema } from "../judges/schemas";
import { frameAt, probe } from "../media/ffmpeg";
import { clipJudgePrompt, clipPrompt, musicPrompt } from "../prompts/production";
import type { MediaOut, Providers, StepCtx, SttWord } from "../providers/types";

const norm = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}\s']/gu, " ").split(/\s+/).filter(Boolean);

/** Word error rate: word-level edit distance / reference length. */
export function wer(reference: string, hypothesis: string): number {
  const r = norm(reference);
  const h = norm(hypothesis);
  if (r.length === 0) return h.length ? 1 : 0;
  const dp = Array.from({ length: r.length + 1 }, (_, i) => [i, ...Array(h.length).fill(0)]);
  for (let j = 1; j <= h.length; j++) dp[0][j] = j;
  for (let i = 1; i <= r.length; i++)
    for (let j = 1; j <= h.length; j++) dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (r[i - 1] === h[j - 1] ? 0 : 1));
  return dp[r.length][h.length] / r.length;
}

/** STT words → caption cues of up to `perCue` words, shifted to where the VO starts in the edit. */
export function captionsFrom(words: SttWord[], offsetSec: number, perCue = 4): CaptionCue[] {
  const cues: CaptionCue[] = [];
  for (let i = 0; i < words.length; i += perCue) {
    const g = words.slice(i, i + perCue);
    cues.push({ startSec: g[0].start + offsetSec, endSec: g[g.length - 1].end + offsetSec + 0.15, text: g.map((w) => w.text).join(" ") });
  }
  return cues;
}

export type Production = {
  clips: Record<string, MediaOut | null>;
  musicUrl?: string;
  musicPath?: string;
  voUrl?: string;
  voPath?: string;
  voDurationSec?: number;
  captions?: CaptionCue[];
  notes: string[];
};

const merge = (a: JudgeResult, b: JudgeResult | null): JudgeResult =>
  b ? { scores: { ...a.scores, ...b.scores }, hardFails: [...new Set([...a.hardFails, ...b.hardFails])], fixes: [...a.fixes, ...b.fixes] } : a;

export async function produce(
  s: Script,
  frames: Record<string, { url?: string; path: string }>,
  d: Dossier,
  p: Providers,
  ctx: StepCtx,
  deps: { config: Config; captions?: boolean },
): Promise<Production> {
  const { config } = deps;
  const notes: string[] = [];
  const rubric = rubricText("clip");

  const check = (shot: Shot) => async (clip: MediaOut): Promise<JudgeResult> => {
    const watched = await p.llm.watchVideo({ videoUrls: [clip.url], system: "You are an exacting video QA lead.", prompt: clipJudgePrompt(shot, d, rubric), schema: judgmentFor("clip") }, ctx);
    if (!shot.showsProduct || !frames[shot.id]) return watched;
    const last = await frameAt(clip.path, Math.max(0, (await probe(clip.path)).durationSec - 0.2), join(ctx.workDir, "frames", `${shot.id}-${clip.url.split("/").pop()}.png`)).catch(() => null);
    if (!last) return watched;
    const drift = await p.llm
      .json(
        {
          system: "You compare product fidelity between two frames.",
          user: `Image 1 is the approved first frame; image 2 is the last frame of the animated clip. Score product_fidelity 1–5 (5 = the product is unchanged: same shape, buttons, colours). List hardFails ["product_drift"] if it visibly morphs.`,
          schema: judgmentSchema(["product_fidelity"]),
          schemaName: "clip_drift",
          role: "judge",
          images: [{ path: frames[shot.id].path }, { path: last }],
        },
        ctx,
      )
      .catch(() => null);
    return merge(watched, drift);
  };

  const clipJobs = s.shots
    .filter((shot) => shot.method === "ai_video" && frames[shot.id]?.url)
    .map(async (shot) => {
      const out = await retryThenFallback<MediaOut | null>({
        attempts: config.loops.clipAttempts.map((tier, i) => async (prev?: JudgeResult) => {
          const r = await p.media.clip({ imageUrl: frames[shot.id].url as string, prompt: clipPrompt(shot, s, prev?.fixes.slice(0, 3)), aspect: s.aspect, durationSec: shot.durationSec, tier, salt: `${shot.id}-${i}` }, ctx);
          return r;
        }),
        check: async (c) => (c ? check(shot)(c) : { scores: {}, hardFails: ["no_clip"], fixes: [] }),
        fallback: async () => null,
        clock: ctx.clock,
        budgetKey: "production",
        threshold: config.thresholds.pass,
        acceptFloor: config.thresholds.acceptFloor,
      });
      notes.push(`${shot.id}:${out.exit}`);
      return [shot.id, out.result] as const;
    });

  const musicJob = p.media
    .music({ prompt: musicPrompt(s), lengthSec: s.durationSec + 1 }, ctx)
    .then((m) => m)
    .catch((e) => {
      notes.push(`music:failed ${e instanceof Error ? e.message : e}`);
      return undefined;
    });

  const voJob = (async () => {
    if (!s.vo) return undefined;
    let best: { url: string; path: string; score: number; words: SttWord[] } | undefined;
    for (let attempt = 0; attempt <= config.loops.ttsRetries; attempt++) {
      try {
        const vo = await p.media.tts({ text: s.vo, salt: `vo-${attempt}` }, ctx);
        const heard = await p.media.stt({ audioUrl: vo.url }, ctx);
        const score = wer(s.vo, heard.text);
        if (!best || score < best.score) best = { ...vo, score, words: heard.words };
        if (score <= config.thresholds.voWerMax) break;
      } catch (e) {
        notes.push(`vo:attempt ${attempt} failed`);
      }
    }
    if (best) notes.push(`vo:wer ${best.score.toFixed(2)}`);
    return best;
  })();

  const [clipPairs, music, vo] = await Promise.all([Promise.all(clipJobs), musicJob, voJob]);
  const musicUrl = music?.url;
  const voDurationSec = vo?.words.length ? vo.words[vo.words.length - 1].end : undefined;
  const result: Production = {
    clips: Object.fromEntries(clipPairs),
    musicUrl,
    musicPath: music?.path,
    voUrl: vo?.url,
    voPath: vo?.path,
    voDurationSec,
    captions: vo && deps.captions !== false ? captionsFrom(vo.words, 0.3) : undefined,
    notes,
  };
  ctx.step.set({ outputs: { clips: Object.values(result.clips).filter(Boolean).length, music: !!musicUrl, vo: !!vo }, decision: notes.join("; ") });
  return result;
}
