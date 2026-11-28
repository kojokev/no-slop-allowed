# Brief-to-Video Harness Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A single command, `npm run make -- <brief.md...> --count N`, that takes briefs and, with no human involved, produces N ranked, distinct promo videos per brief plus `traces.json`.

**Architecture:** A TypeScript pipeline with three parts:
- **Shared steps** run once per brief: intake, research, angles, concept pool, selection.
- **N branches** run in parallel, one per video: script, storyboard, animatic, production, edit, review.
- **Portfolio steps** run across all branches: the cross-storyboard check, ranking and delivery.

Every step writes validated JSON or media to the run folder, so a run can resume. Every model call goes through fal: language models via fal's OpenRouter router, and image, video and audio models through `@fal-ai/client`. Remotion renders the stills-with-motion, the code scenes, the type and the final edit. ffmpeg handles probing, frame sampling, contact sheets and loudness.

**Tech Stack:** Node 24, TypeScript 7, tsx 4.23, vitest 5.1, zod 4.6 (`z.toJSONSchema`), @fal-ai/client 1.11, remotion / @remotion/bundler / @remotion/renderer / @remotion/google-fonts 4.0.547, React 19, cheerio 1.2, ffmpeg (Homebrew).

**Spec:** `docs/superpowers/specs/2026-11-28-brief-to-video-design.md`. Executors read both documents. Section numbers like §7 below refer to the spec.

## Global Constraints

- **Fully autonomous:** no prompts, no pauses, no stdin reads. Every loop exits on pass, on its round limit or on the clock, and keeps the **best-scoring attempt so far**.
- **Only env var:** `FAL_KEY`, loaded from `.env`. Never log it, never write it into traces.
- **Language models:**
  - main: `anthropic/claude-opus-5.5` via `POST https://fal.run/openrouter/router/openai/v1/chat/completions` with header `Authorization: Key $FAL_KEY`
  - video judges: `google/gemini-3.1-pro-preview` (dev: `google/gemini-3.8-flash`) via fal endpoint `openrouter/router/video`
  - `max_tokens` ≥ 4000 on every call
- **Media routing (`src/config/models.ts`):**

  | Role | Primary | Other |
  |---|---|---|
  | still | `bytedance/seedream/v5.5/edit` | t2i `bytedance/seedream/v5.5/text-to-image`; redo `google/nano-banana-2.1/edit` |
  | clip | `kling/v4/image-to-video` | alternate and dev: `google/gemini-omni-flash/v1.2/image-to-video` |
  | music | `elevenlabs/music/v2.5` | alt `google/lyria-3.5` |
  | tts | `elevenlabs/tts/eleven-v4` | none |
  | stt | `fal-ai/elevenlabs/speech-to-text/scribe-v2` | none |

- **fal input schemas:** each endpoint's input schema comes from `https://fal.ai/api/openapi/queue/openapi.json?endpoint_id=<id>` when its adapter is written. Never guess field names.
- **Formats:**
  - format ids: `tiktok | linkedin | explainer | brand_film | teaser`
  - aspects and sizes: `9:16` → 1080×1920, `1:1` → 1080×1080, `4:5` → 1080×1350, `16:9` → 1920×1080
  - fps: 30
- **Styles:** `cinematic | ugc | product_studio | stylised_3d | illustrated_2d | kinetic_type | ui_led | documentary`.
- **Concept tags:**
  - `angle` (an angle id)
  - `format`, `style` (ids above)
  - `structure`: `narrative | demo | montage | single_take | list | mock_genre | before_after`
  - `tone`: `playful | earnest | deadpan | epic | intimate | rebellious`
  - `audio`: `vo_led | music_only | sound_design | text_led`
  - `modality`: `ai_video | code | hybrid | real_asset`
- **Thresholds:**
  - judge pass: no hard fails and every criterion ≥ 4
  - concept quality floor: 3.5, relaxed once to 3.0
  - storyboard similarity cut-off: ≥ 4
  - selection weights: 0.5 quality, 0.5 difference; history counted at half weight
- **Budgets (ms):**

  | research | concepts | script | storyboard | animatic | production | edit | review |
  |---|---|---|---|---|---|---|---|
  | 120000 | 90000 | 60000 | 150000 | 30000 | 240000 | 30000 | 60000 |

  Run target 720000, hard cap 900000.
- **Concurrency limits:** fal calls 8, LLM calls 6, Remotion renders 2. Each limit is shared across all briefs in a batch.
- **Rules every prompt follows:**
  - Image and video prompts never ask for text. All type comes from Remotion.
  - The anti-slop list (§9) appears in every generator prompt, and as automatic fails for judges.
  - Never depict real, identifiable people.
  - Music is instrumental only.
- **Deliverables:** each video is under 100 MB. `traces.json` keeps the README's fields (`brief`, `output_video`, `started_at`, `finished_at`, `steps[]` with `id, name, model, inputs, prompt, tool_calls, outputs, duration_ms`) and adds `run_id, config, output_videos[]`, plus `stage, branch, attempt, scores, decision, cost_usd` on each step.
- **Gitignored:** `.env`, `.cache/`, `outputs/**/work/`.

## Review Focus

1. **An unreachable or JavaScript-only brand site** (HTTP 403, timeout, or almost empty HTML): research continues from the brief text and web search, marks the missing slots in `gaps`, and never throws. Test in Task 5.
2. **A fal media call that errors or hangs** (HTTP 429/5xx, timeout): it retries with backoff, then the step's fallback is used, and the run still delivers N videos. Tests in Task 2 (wrapper) and Task 10 (a branch whose clip call always fails ends on StillMotion).
3. **The LLM returns truncated or schema-invalid JSON** (`finish_reason: "length"` or a zod failure): one retry with double `max_tokens`, then a typed `LlmJsonError` that loops count as a failed attempt. Test in Task 2.
4. **The run hits the hard cap:** the remaining loops take their fallbacks, P3 still writes the videos and `traces.json`, and the trace records `decision: "fallback:clock"`. Test in Task 9 with fake providers and tiny budgets.
5. **Briefs shaped differently from the starters** (no URL line, extra sections, a stated "Objective:" or channel): intake extracts constraints, and a stated channel forces the format on every concept. Tests in Task 5 and Task 7.

---

## File Structure

```
package.json  tsconfig.json  vitest.config.ts  .gitignore(+)
src/
  cli.ts                     argv → runBatch()
  config/models.ts           routing table + dev overrides
  config/budgets.ts          budgets, limits, thresholds (values above)
  core/types.ts              zod schemas + inferred types for every artifact
  core/runfs.ts              run-folder paths, readJson/writeJson (validated), exists
  core/cache.ts              stable hash + disk cache in .cache/
  core/clock.ts              RunClock
  core/rng.ts                makeRng(seed), seeded PRNG
  core/limit.ts              createLimiter(n)
  core/trace.ts              Tracer / StepHandle, incremental traces.json
  core/loop.ts               bestOfN, critiqueRevise, retryThenFallback, rankScore
  core/barrier.ts            Barrier for P1
  providers/types.ts         Llm, Media, Providers, StepCtx interfaces
  providers/llm.ts           fal-OpenRouter Llm implementation
  providers/fal.ts           falCall() wrapper (retry, timeout, cache, trace)
  providers/media.ts         Media implementation over the routing table
  media/ffmpeg.ts            probe, frameAt, sampleFrames, contactSheet, loudnorm
  research/site.ts           fetchSite(): text, images, colours, fonts
  judges/rubrics.ts          rubric definitions, judgePass()
  prompts/common.ts          anti-slop list, shared prompt blocks
  prompts/<step>.ts          one prompt builder per step
  cards/load.ts              loadFormatCards(), loadStyleCards(), loadProvocations()
  select/diversity.ts        pure selection algorithm
  script/checks.ts           mechanical script checks
  timeline/build.ts          script + media → Timeline (Remotion props)
  history/history.ts         read/append history with lock
  steps/s0-intake.ts … steps/p3-deliver.ts   one file per step (§7 ids)
  pipeline/branch.ts         runBranch()
  pipeline/run.ts            runBrief()
  pipeline/batch.ts          runBatch()
scripts/doctor.ts
cards/formats/*.md  cards/styles/*.md  cards/provocations.md
remotion/index.ts  remotion/Root.tsx  remotion/Video.tsx  remotion/fonts.ts
remotion/components/{StillMotion,Clip,KineticType,UiMock,EndCard,Captions}.tsx
remotion/render.ts           bundleOnce(), renderTimeline(), renderFrame()
tests/**                     vitest; tests/fakes.ts holds fake providers
```

---

### Task 1: Scaffold and core utilities

**Files:**
- Create: `package.json`, `tsconfig.json`, `vitest.config.ts`, `src/config/budgets.ts`, `src/config/models.ts`, `src/core/{types,runfs,cache,clock,limit,trace}.ts`
- Modify: `.gitignore` (add `.cache/`, `outputs/**/work/`)
- Test: `tests/core/{cache,clock,trace,runfs}.test.ts`

**Interfaces:**
- Produces:
  - `stableHash(value: unknown): string`. A sha256 hex digest of a JSON serialisation with sorted keys.
  - `Cache`:
    - `createCache(dir = ".cache"): Cache`
    - `cache.get<T>(key: string): Promise<T | undefined>`
    - `cache.set(key: string, value: unknown): Promise<void>`
  - `RunClock`:
    - `new RunClock({ budgets, targetMs, hardCapMs, now? })`
    - `.elapsed(): number`
    - `.startStep(key: BudgetKey): void`
    - `.stepRemaining(key): number`
    - `.shouldFallback(key): boolean`. True when the step's own budget is used up, or when elapsed time exceeds `hardCapMs` minus the sum of the budgets of the steps that haven't started yet.
    - `.pastHardCap(): boolean`
  - `createLimiter(n: number): <T>(fn: () => Promise<T>) => Promise<T>`
  - Tracer and StepHandle:
    - `new Tracer(runDir, meta)`
    - `tracer.step(name, { stage: "shared" | "branch" | "portfolio", branch?: number, attempt?: number, model?: string }): StepHandle`
    - `StepHandle.call<T>(tool: string, args: unknown, fn: () => Promise<T>): Promise<T>`. Records `{tool, arguments, result}`. Large results (over 4 KB) are stored as a path or a summary.
    - `StepHandle.set({ inputs?, prompt?, outputs?, scores?, decision?, cost_usd? })`
    - `StepHandle.end(): void`
    - `tracer.finish({ output_videos, output_video }): Promise<void>`
    - The tracer writes `traces.json` at most once a second, and immediately on `finish`.
  - `RunPaths`:
    - `runPaths(runDir)` returns `{ root, work, branch(n, slug), videos, file(name) }`
    - `writeJson(path, schema, value)` validates with zod before writing
    - `readJson(path, schema)` returns `T | undefined` (undefined if the file is missing or invalid)
  - `budgets.ts` exports `type BudgetKey = "research" | "concepts" | "script" | "storyboard" | "animatic" | "production" | "edit" | "review"`.
  - `types.ts` holds the zod schemas, plus `type X = z.infer<...>`, for: `Brief, Dossier, Asset, Angle, ConceptTags, Concept, ScoredConcept, Script, Shot, StyleRules, JudgeResult, Timeline, TimelineShot, CaptionCue, BranchResult, Summary`. It also exports `FormatId`, `StyleId` and `Aspect` (`"9:16" | "1:1" | "4:5" | "16:9"`). Field lists come from spec §7 and §12, with these additions:
    - `Asset = { path: string; url?: string; kind: "product" | "ui" | "logo" | "other"; description: string; usableAsReference: boolean }`
    - `JudgeResult = { scores: Record<string, { score: number; reason: string }>; hardFails: string[]; fixes: string[] }`
    - `CaptionCue = { startSec: number; endSec: number; text: string }`
    - `Shot.showsProduct: boolean`
    - `Shot.assetRef?: string` (an `Asset.path`)
    - `Shot.codeScene?: { component: "kinetic_type" | "ui_mock" | "end_card"; props: Record<string, unknown> }`
    - `Script.altHookShotId: string`
    - `Script.fontFamily: string` (one of `remotion/fonts.ts` FONT_FAMILIES)
    - `Brief.constraints: { format?, lengthSec?, cta?, audience? }`
    - `Dossier.gaps: string[]`

- [ ] **Step 1:** `npm init -y`. Set `"type": "module"`, scripts `make: tsx src/cli.ts`, `test: vitest run`, `doctor: tsx scripts/doctor.ts`. Install the stack at the versions above. Run `brew install ffmpeg`.
- [ ] **Step 2: Write failing tests.**
  - `stableHash({b:1,a:2}) === stableHash({a:2,b:1})`
  - a cache `set` then `get` round-trips
  - RunClock with an injected `now`:
    - budgets `{a:100,b:100}`, hardCap 300. After `startStep("a")` and 150 ms, `shouldFallback("a")` is `true`.
    - at 50 ms it's `false`.
    - at 250 ms with `b` not yet started, `shouldFallback("b")` is `true` (the run is behind).
  - Tracer:
    - after `step().call("x", {k:1}, async()=>({ok:1}))` + `end()` + `finish()`, `traces.json` parses, has `steps[0].tool_calls[0].tool === "x"`, has `duration_ms ≥ 0`, and contains no string matching `/fal_sk_|Key /`
  - `readJson` on a file whose content is invalid for the schema returns `undefined`
- [ ] **Step 3:** run `npx vitest run tests/core`. Expected: FAIL (modules missing).
- [ ] **Step 4:** implement the files listed above, using the budget, limit and threshold values from Global Constraints in `budgets.ts` and the routing table in `models.ts` (exported as `MODELS` and `modelsFor(dev: boolean)`).
- [ ] **Step 5:** run `npx vitest run tests/core`. Expected: PASS.
- [ ] **Step 6:** commit: `feat: scaffold, core utilities (cache, clock, limiter, tracer, run fs)`.

### Task 2: Providers (fal wrapper, LLM, media)

**Files:**
- Create: `src/providers/{types,fal,llm,media}.ts`, `scripts/smoke-providers.ts`
- Test: `tests/providers/{fal,llm}.test.ts`

**Interfaces:**
- Consumes: Task 1's `Cache`, `StepHandle`, `createLimiter`, `MODELS`
- Produces (`providers/types.ts`):
  ```ts
  type StepCtx = { step: StepHandle; clock: RunClock; seed: number; workDir: string; dev: boolean };
  type ImageInput = { url: string } | { path: string };
  interface Llm {
    json<T>(r: { system: string; user: string; schema: z.ZodType<T>; schemaName: string;
                 images?: ImageInput[]; webSearch?: boolean; maxTokens?: number }, ctx: StepCtx): Promise<T>;
    watchVideo<T>(r: { videoUrls: string[]; system: string; prompt: string; schema: z.ZodType<T> }, ctx: StepCtx): Promise<T>;
  }
  type MediaOut = { url: string; path: string };
  interface Media {
    still(r: { prompt: string; aspect: Aspect; refs?: string[]; tier: "draft" | "redo" }, ctx: StepCtx): Promise<MediaOut>;
    clip(r: { imageUrl: string; prompt: string; aspect: Aspect; tier: "primary" | "alternate" }, ctx: StepCtx): Promise<MediaOut>;
    music(r: { prompt: string; lengthSec: number }, ctx: StepCtx): Promise<MediaOut>;
    tts(r: { text: string }, ctx: StepCtx): Promise<MediaOut>;
    stt(r: { audioUrl: string }, ctx: StepCtx): Promise<{ text: string; words: { text: string; start: number; end: number }[] }>;
    upload(path: string): Promise<string>;
  }
  type Providers = { llm: Llm; media: Media };
  class LlmJsonError extends Error {}
  ```
- `falCall<T>(endpoint, input, ctx, { timeoutMs = 300000, retries = 2 }): Promise<T>`:
  - goes through `fal.subscribe` and the fal limiter
  - the cache key is `stableHash({endpoint, input, seed})`
  - backoff is 2 s, then 8 s, on 429, 5xx or timeout
  - records the call through `ctx.step.call`
- `createProviders({ dev }): Providers`

- [ ] **Step 1: Write failing tests** with `fetch` and `fal.subscribe` mocked by `vi.mock`.
  - **`llm.json`:**
    - sends `model: "anthropic/claude-opus-5.5"`, `max_tokens ≥ 4000`, and `response_format.type === "json_schema"` whose schema equals `z.toJSONSchema(schema)`
    - `{path}` images become `data:` URIs
    - truncation: the first reply has `finish_reason: "length"` and the second is valid JSON → resolves, and the second request's `max_tokens` is double the first
    - two invalid replies → rejects with `LlmJsonError`
  - **`llm.watchVideo`:** valid JSON in prose → returns it. Invalid twice → `LlmJsonError`.
  - **`falCall`:**
    - fails with 503 once, then succeeds → result returned, and 2 `subscribe` calls made
    - fails 3 times → rejects
    - the same input called twice → the second call is served from the cache (1 `subscribe` call)
- [ ] **Step 2:** run `npx vitest run tests/providers`. Expected: FAIL.
- [ ] **Step 3:** fetch the OpenAPI input schema for each of the 9 media endpoints in Global Constraints, plus `openrouter/router/video`. Write a mapping function in `media.ts` for each one:
  - aspect mapped to the endpoint's own aspect field
  - clip duration fixed at the endpoint's shortest allowed option of at least 5 s
  - music length in the endpoint's own units
  
  Then implement `llm.ts`, `fal.ts` and `media.ts`. Downloaded outputs go to `ctx.workDir/media/<hash>.<ext>`.
- [ ] **Step 4:** run `npx vitest run tests/providers`. Expected: PASS.
- [ ] **Step 5: Live smoke.** `scripts/smoke-providers.ts --dev` makes:
  - one `llm.json` call
  - one `still` call (t2i, 9:16)
  - one `clip` from that still
  - 10 s of `music`
  - one `tts` of the line "Testing one two three", then `stt` on it
  
  Run `npx tsx scripts/smoke-providers.ts --dev`. Expected: it prints 5 local file paths that exist, and the STT text contains "testing" (case-insensitive).
- [ ] **Step 6:** commit: `feat: fal providers for LLM (OpenRouter) and media with retry, cache, trace`.

### Task 3: ffmpeg helpers, Remotion renderer, doctor

**Files:**
- Create: `src/media/ffmpeg.ts`, `remotion/{index.ts,Root.tsx,Video.tsx,fonts.ts,render.ts}`, `remotion/components/{StillMotion,Clip,KineticType,UiMock,EndCard,Captions}.tsx`, `scripts/doctor.ts`
- Test: `tests/media/ffmpeg.test.ts`, `tests/remotion/render.test.ts`

**Interfaces:**
- Produces:
  - `probe(path): Promise<{ durationSec: number; width: number; height: number; hasAudio: boolean; sizeBytes: number }>`
  - `frameAt(video, sec, out): Promise<string>`
  - `sampleFrames(video, count, outDir): Promise<string[]>`
  - `contactSheet(images: string[], out, { cols = 4, tileWidth = 360 }): Promise<string>`
  - `loudnorm(inPath, outPath, { I: -14, TP: -1.5, LRA: 11 }): Promise<string>`
  - **Timeline (Remotion props, defined in `types.ts`):**
    ```ts
    { aspect: Aspect; fps: 30; fontFamily: string; palette: { bg: string; fg: string; accent: string };
      shots: Array<{ id: string; durationSec: number; kind: "still" | "clip" | "code";
                     src?: string; motion?: "push_in" | "pull_out" | "pan_left" | "pan_right";
                     code?: Shot["codeScene"]; overlay?: string }>;
      captions?: CaptionCue[]; musicUrl?: string; voUrl?: string; voStartSec?: number;
      endCard: { line: string; cta?: string; logoUrl?: string; durationSec: number } }
    ```
  - `bundleOnce(): Promise<string>` (a serve URL, cached per process)
  - `renderTimeline(t: Timeline, outPath, { scale = 1 }): Promise<string>`
  - `renderFrame(t: Timeline, frame, outPath): Promise<string>`
  - `FONT_FAMILIES`: Inter, Space Grotesk, DM Serif Display, Archivo Black, IBM Plex Mono, Playfair Display, Bebas Neue, Syne, Fraunces, Work Sans, JetBrains Mono, Instrument Serif. All are loaded via `@remotion/google-fonts`.
- **Video.tsx** lays the shots out in order with `<Series>`, then the end card.
  - `musicUrl` volume is 0.35 while `voUrl` is playing and 0.8 otherwise.
  - Captions render as the bottom third for the `tiktok` and `linkedin` aspects.
  - Overlays use `fontFamily` and `palette`.
  - Media `src` values are https URLs (fal storage), so a single bundle serves every run.

- [ ] **Step 1: Write failing tests.**
  - **ffmpeg** (generate a fixture with `ffmpeg -f lavfi -i testsrc=duration=3:size=320x240:rate=30`):
    - `probe` reports `durationSec ≈ 3` (±0.1)
    - `sampleFrames(…, 3)` returns 3 existing files
    - `contactSheet` of 3 images returns a PNG wider than 320 px
  - **render:**
    - a 2-shot timeline (two `code` kinetic_type shots of 1 s + an end card of 1 s, aspect 9:16) renders to an mp4 whose `probe` is 1080×1920 and ≈3 s long
    - with `scale: 0.5` it's 540×960
- [ ] **Step 2:** run `npx vitest run tests/media tests/remotion`. Expected: FAIL.
- [ ] **Step 3:** implement the files listed above. `doctor.ts` checks:
  - Node ≥ 20
  - `ffmpeg` and `ffprobe` on PATH
  - `FAL_KEY` set, and `GET https://api.fal.ai/v1/models?limit=1` returns 200
  - `ensureBrowser()` from `@remotion/renderer`
  
  It prints one ✓/✗ line per check and exits 1 on any ✗.
- [ ] **Step 4:** run `npx vitest run tests/media tests/remotion && npm run doctor`. Expected: PASS, and every doctor line is ✓.
- [ ] **Step 5:** commit: `feat: ffmpeg helpers, Remotion timeline renderer and components, doctor`.

### Task 4: Cards, rubrics, shared prompts, history

**Files:**
- Create: `cards/formats/{tiktok,linkedin,explainer,brand_film,teaser}.md`, `cards/styles/{cinematic,ugc,product_studio,stylised_3d,illustrated_2d,kinetic_type,ui_led,documentary}.md`, `cards/provocations.md`, `src/cards/load.ts`, `src/judges/rubrics.ts`, `src/prompts/common.ts`, `src/history/history.ts`
- Test: `tests/cards.test.ts`, `tests/judges.test.ts`, `tests/history.test.ts`

**Interfaces:**
- Produces:
  - `loadFormatCards(): Record<FormatId, FormatCard>`. A format card has `{ id, aspect, lengthSec: [min, max], maxShotSec, hookRule, captions: boolean, structure, branding, suitedStyles: StyleId[] }`. These are parsed from YAML front matter, and the body text is kept as `guidance`.
  - `loadStyleCards(): Record<StyleId, StyleCard>`. A style card has `{ id, madeWith: ("ai_video" | "code" | "real_asset")[], needs: ("product_photo" | "ui_screenshot")[], goodFor, risks, vocabulary, banned }`.
  - `loadProvocations(): string[]`. At least 20 entries.
  - `RUBRICS: Record<"angle" | "concept" | "script" | "frame" | "board" | "clip" | "final", { criteria: { id: string; two: string; five: string }[]; hardFails: string[] }>`. Criteria per stage follow spec §7 and §9. Every `hardFails` list includes `"logo_swap"` and `"anti_slop"`.
  - `judgePass(r: JudgeResult): boolean` and `meanScore(r: JudgeResult): number`
  - `ANTI_SLOP: { visuals: string[]; copy: string[] }` (from spec §9) and `antiSlopBlock(): string`
  - `HistoryRun = { runId: string; at: string; concepts: { idea: string; tags: ConceptTags }[] }`
  - `readHistory(slug): Promise<HistoryRun[]>`
  - `appendHistory(slug, run: HistoryRun): Promise<void>`
  - `readStyleCounts(): Promise<Record<StyleId, number>>`
  - `bumpStyleCounts(styles: StyleId[]): Promise<void>`
  - These all live under `outputs/.history/` and write through `withLock(path, fn)`, which takes a lock by creating a `<path>.lock` directory, retrying every 50 ms for up to 5 s, and removing it afterwards.
- **Card content:** the values in the spec §10 tables (aspect, length, pacing, hook, text, branding, suited styles, needs, risks).
- **Format lengths:** tiktok [15,30], linkedin [30,60], explainer [45,90], brand_film [30,60], teaser [10,20].
- **`maxShotSec`:** tiktok 3, teaser 3, everything else 6.
- **Aspects:** linkedin `4:5`, teaser `9:16`.

- [ ] **Step 1: Write failing tests.**
  - all 5 format cards and 8 style cards load; every `suitedStyles` entry is a valid `StyleId`; `product_studio.needs` includes `"product_photo"` and `ui_led.needs` includes `"ui_screenshot"`
  - `loadProvocations().length ≥ 20`
  - `judgePass({scores:{a:{score:4},b:{score:5}},hardFails:[],fixes:[]}) === true`; with one score of 3 → `false`; with `hardFails: ["logo_swap"]` → `false`
  - two `appendHistory` calls running concurrently both persist (the read-back has length 2)
- [ ] **Step 2:** run `npx vitest run tests/cards.test.ts tests/judges.test.ts tests/history.test.ts`. Expected: FAIL.
- [ ] **Step 3:** write the card files, then implement the files listed above.
- [ ] **Step 4:** run the same command. Expected: PASS.
- [ ] **Step 5:** commit: `feat: format/style cards, provocation deck, rubrics, anti-slop, history`.

### Task 5: S0 Intake and S1 Research

**Files:**
- Create: `src/steps/s0-intake.ts`, `src/research/site.ts`, `src/steps/s1-research.ts`, `src/prompts/research.ts`
- Test: `tests/steps/intake.test.ts`, `tests/steps/research.test.ts`, `tests/fixtures/site.html`, `tests/fixtures/brief-objective.md`

**Interfaces:**
- Consumes: `Providers`, `StepCtx`, `Tracer`, `RunPaths`
- Produces:
  - `intake(briefPath: string, p: Providers, ctx): Promise<Brief>`
    - **Fast path, no LLM call:** used when the file is just a `# Title` heading, an optional `URL:` line and paragraphs.
    - **Otherwise:** one `llm.json` call extracts `objective` and `constraints`.
    - Lines like `Objective:`, `Channel:`, `Platform:` and `Format:` are always parsed by regex. A channel that names LinkedIn, TikTok, Reels, Shorts or YouTube maps to a `FormatId` (`linkedin`, `tiktok`, `tiktok`, `tiktok`, `brand_film`).
    - `slug` is the brief's file name without `.md`.
  - `fetchSite(url): Promise<{ ok: boolean; text: string; images: { url: string; alt: string }[]; colors: string[]; fonts: string[]; logoUrl?: string }>`
    - 10 s timeout per request; at most 5 pages: the home page plus up to 4 same-origin links whose text matches `/product|features|about|shop|how/i`
    - **text:** visible text, truncated to 20,000 characters
    - **colours:** hex values from `theme-color` and from inline and linked CSS (up to 3 stylesheets), most frequent first
    - **fonts:** `font-family` names
    - **logo:** an `<img>` or `<link rel=icon>` whose src, alt or class matches `/logo/i`, or `og:image`
    - never throws; returns `ok: false` on failure
  - `research(brief, p, ctx): Promise<Dossier>`. A fixed sequence of three calls, which keeps the step within its limit:
    1. `llm.json` with the site text → product facts and brand
    2. `llm.json` with `webSearch: true` → audience moments, at least 3 user quotes with source URLs, and the category's clichés
    3. `llm.json` with up to 8 candidate images → each image labelled `kind` (`product | ui | logo | other`), with a `description` and `usableAsReference`
    
    Usable images are downloaded to `assets/` and uploaded with `media.upload`, which sets `Asset.url`. Any empty slot is pushed to `gaps`. If `clock.shouldFallback("research")` turns true between calls, the remaining calls are skipped and their slots are marked as gaps.

- [ ] **Step 1: Write failing tests.**
  - `intake` on each of the 4 `briefs/*.md` files gives the right `name`, a `url` that starts with `https://`, and no LLM call (verified with a spy)
  - `intake` on `tests/fixtures/brief-objective.md` (containing `Objective: launch video for LinkedIn`) gives `constraints.format === "linkedin"`
  - `fetchSite` on the fixture HTML (served by a local `http.createServer`) finds the logo, at least 2 images and at least 1 colour
  - `fetchSite` on a URL that returns 403 gives `ok === false` without throwing
  - `research` with fake providers and a site that returns 403 resolves to a dossier whose `gaps` includes `"site"`
- [ ] **Step 2:** run `npx vitest run tests/steps/intake.test.ts tests/steps/research.test.ts`. Expected: FAIL.
- [ ] **Step 3:** implement the files listed above.
- [ ] **Step 4:** run the same tests. Expected: PASS.
- [ ] **Step 5: Live check.** Run `npx tsx -e` with a small driver that calls `research` on `briefs/01-ep-133.md` with dev providers. Expected:
  - `dossier.product.features.length ≥ 5`
  - at least 1 asset with `kind: "product"` and `usableAsReference: true`
  - `voices.length ≥ 3`
- [ ] **Step 6:** commit: `feat: intake with constraint extraction and bounded research`.

### Task 6: S2 Angles and S3 Concept pool

**Files:**
- Create: `src/steps/s2-angles.ts`, `src/steps/s3-concepts.ts`, `src/prompts/{angles,concepts}.ts`
- Test: `tests/steps/concepts.test.ts`

**Interfaces:**
- Consumes: `Dossier`, `Brief`, cards, `loadProvocations`, `readHistory`, `readStyleCounts`, `RUBRICS`
- Produces:
  - `angles(dossier, brief, p, ctx): Promise<Angle[]>`
    - one call writes 5 angles, each with `{id, truth, audience, emotion, evidence}`
    - a second call judges them with `RUBRICS.angle`
    - the 3–5 that pass are kept; if fewer than 3 pass, the top 3 by `meanScore` are kept
  - `planSlots(n, brief, cards, history, styleCounts, dossier, rng): { format: FormatId; style: StyleId }[]`
    - returns `max(6, 2n + 2)` slots
    - formats: if `brief.constraints.format` is set, that format only; otherwise the formats are spread round-robin in seeded order
    - styles: each is drawn from its format's `suitedStyles`, excluding styles whose `needs` can't be met by the dossier's assets
    - ordering: styles used less in `history` (last 2 runs) and in `styleCounts` come first
    - the same style is never repeated until every eligible style has been used once
  - `conceptPool(slots, angles, dossier, brief, p, ctx): Promise<ScoredConcept[]>`
    - **Generation:** slots are split into groups of 3, one `llm.json` call per group, run in parallel. Each call gets its slots, every angle, the cards, `antiSlopBlock()`, the ideas from history ("already made: do something else"), and 2–3 provocations drawn with `rng`, applied to every other slot.
    - **Panel:** 3 persona calls (brand strategist, short-form editor, art director). Each scores all concepts with `RUBRICS.concept`. `quality` is the average of the persona means, and `hardFails` is the union.
  - `makeRng(seed: number): () => number`, a seeded PRNG (mulberry32) in `src/core/rng.ts`

- [ ] **Step 1: Write failing tests** (pure functions plus fake providers):
  - `planSlots(3, briefNoConstraint, …)` returns 8 slots with at least 2 distinct formats; no style repeats among the first `k` slots, where `k` = the number of eligible styles
  - `planSlots` with `constraints.format = "linkedin"` → every slot is `linkedin`
  - a dossier with no product photo → no `product_studio` slot
  - a style in the last run's history appears later in the slot order than a style not in it
  - the same seed gives the same slots, and a different seed changes the order
  - `conceptPool` with fake providers returning 3 persona scorings → `quality` equals the hand-computed mean, and a hard fail from one persona appears in `hardFails`
- [ ] **Step 2:** run `npx vitest run tests/steps/concepts.test.ts`. Expected: FAIL.
- [ ] **Step 3:** implement the files listed above.
- [ ] **Step 4:** run the same tests. Expected: PASS.
- [ ] **Step 5:** commit: `feat: angles, seeded slot planning and concept pool with persona panel`.

### Task 7: S4 Selection for difference

**Files:**
- Create: `src/select/diversity.ts`, `src/steps/s4-select.ts`, `src/prompts/select.ts`
- Test: `tests/select/diversity.test.ts`

**Interfaces:**
- Consumes: `ScoredConcept[]`, `HistoryRun[]`
- Produces:
  - `tagDifference(a: ConceptTags, b: ConceptTags): number`. The share of the 7 tags that differ.
  - `selectConcepts(pool, n, { history: ConceptTags[]; lockedFormat?: FormatId; floor = 3.5 }): { selected: ScoredConcept[]; relaxations: string[]; short: number }`
  - `selectStep(pool, n, brief, history, p, ctx): Promise<Concept[]>`
    1. If `short > 0`, call `conceptPool` once more with slots aimed at the missing styles and formats, merge, and select again.
    2. Run one "would a viewer call any two of these the same idea?" judge call, and swap the weaker of a flagged pair for the next candidate by value.
    3. Run one sharpening `llm.json` call per selected concept, applying the panel's fixes.
- **Algorithm (not determined by the signatures):**
  ```
  qNorm(c) = (c.quality - 1) / 4
  dSel(c)  = selected.length ? min over s∈selected of tagDifference(c,s) : 1
  dHist(c) = history.length  ? min over h∈history  of tagDifference(c,h) : 1
  value(c) = 0.5*qNorm(c) + 0.5*((2*dSel(c) + dHist(c)) / 3)
  eligible = pool without hardFails, quality ≥ floor, format == lockedFormat (if set)
  greedy: first = argmax quality; then repeatedly argmax value among eligible with a style not yet selected.
  constraints (n ≥ 3, no lockedFormat): final set needs ≥ 2 formats and ≥ 2 angles; when filling the
  last slot, if a constraint is unmet, restrict candidates to those that satisfy it (if any exist).
  if fewer than n: relax in order, logging each to `relaxations`:
    "angles" → "formats" → "floor:3.0" → "repeat_style" (only if format, structure AND angle all differ
    from the same-style pick). `short` = n − selected.length after all relaxations.
  ```

- [ ] **Step 1: Write failing tests:**
  - with 8 eligible concepts in 8 distinct styles and n = 3 → 3 selected with 3 distinct styles, at least 2 formats, at least 2 angles, and `relaxations` empty
  - the first pick is always the concept with the highest quality
  - a concept with quality 4.9 whose tags all match the first pick loses to a concept with quality 4.2 that differs in 5 or more tags
  - a concept below 3.5 is never picked while a valid alternative exists
  - a concept with `hardFails` is never picked
  - a pool of only 2 styles at n = 3 → `relaxations` ends with `"repeat_style"`, and the repeated pair differs in format, structure and angle
  - `lockedFormat: "linkedin"` → only linkedin concepts are selected and the format rule is not applied
  - with history containing the same tags as concept X, X ranks below an otherwise-equal concept
- [ ] **Step 2:** run `npx vitest run tests/select`. Expected: FAIL.
- [ ] **Step 3:** implement `diversity.ts` (the algorithm above), then `s4-select.ts`.
- [ ] **Step 4:** run `npx vitest run tests/select`. Expected: PASS.
- [ ] **Step 5:** commit: `feat: quality-and-difference concept selection with ordered relaxations`.

### Task 8: Loops and B1 Script

**Files:**
- Create: `src/core/loop.ts`, `src/script/checks.ts`, `src/steps/b1-script.ts`, `src/prompts/script.ts`
- Test: `tests/core/loop.test.ts`, `tests/script/checks.test.ts`

**Interfaces:**
- Consumes: `JudgeResult`, `judgePass`, `meanScore`, `RunClock`, cards
- Produces:
  - `rankScore(r: JudgeResult): number`. Equal to `meanScore(r)`, minus 10 if there are any hard fails.
  - `critiqueRevise<T>({ initial: () => Promise<T>; judge: (t: T) => Promise<JudgeResult>; revise: (t: T, r: JudgeResult) => Promise<T>; maxRevisions: number; clock: RunClock; budgetKey: BudgetKey }): Promise<{ best: T; bestResult: JudgeResult; attempts: number; exit: "pass" | "rounds" | "clock" }>`
  - `bestOfN<T>(cands: T[], judge: (t: T) => Promise<JudgeResult>): Promise<{ best: T; result: JudgeResult; results: JudgeResult[] }>`
  - `retryThenFallback<T>({ attempts: Array<() => Promise<T>>; check: (t: T) => Promise<JudgeResult>; fallback: () => Promise<T>; clock; budgetKey }): Promise<{ result: T; usedFallback: boolean; exit: string }>`. A thrown attempt counts as a failed attempt.
  - `checkScript(s: Script, card: FormatCard, dossier: Dossier, brandName: string): string[]`. Returns problem strings. An empty array means it passed. The checks:
    - the sum of shot durations plus the end card is within ±10% of `card.lengthSec[0]` (or `brief.constraints.lengthSec`)
    - every shot is 0.8 s to `card.maxShotSec`
    - `method: "code_scene"` requires `codeScene`
    - `method: "real_asset"` requires `assetRef` pointing at an asset with `usableAsReference`
    - `overlay` is at most 60 characters
    - the voiceover runs at most 2.6 words per second of total duration
    - `brandName` appears in the voiceover, an overlay or `endCard.line`
    - `altHookShotId` exists
  - `writeScript(concept, dossier, brief, p, ctx): Promise<Script>`. Uses `critiqueRevise` with `maxRevisions: 2`. Mechanical problems are folded into the judge's `fixes` and force `pass = false`.

- [ ] **Step 1: Write failing tests:**
  - **critiqueRevise** with scripted judges:
    - scores 3 → 4.5 (pass) → `exit: "pass"`, `attempts: 2`
    - scores 3.8 → 3.2 → 3.5 with `maxRevisions: 2` → `best` is the first attempt (3.8) and `exit: "rounds"`
    - a clock that reports `shouldFallback` → no revision calls and `exit: "clock"`
  - **retryThenFallback:** two throwing attempts → the fallback result and `usedFallback: true`
  - **checkScript:**
    - a 30 s tiktok script against a 15 s target → a problem string containing `"duration"`
    - a 4 s shot in tiktok → `"maxShotSec"`
    - a missing brand → `"brand"`
    - a valid script → `[]`
- [ ] **Step 2:** run `npx vitest run tests/core/loop.test.ts tests/script`. Expected: FAIL.
- [ ] **Step 3:** implement the files listed above.
- [ ] **Step 4:** run the same tests. Expected: PASS.
- [ ] **Step 5:** commit: `feat: bounded loop primitives, mechanical script checks, script writer`.

### Task 9: Storyboard, animatic, pipeline, delivery, CLI (the first end-to-end milestone)

**Files:**
- Create: `src/steps/{b2-storyboard,p1-diversity,b3-animatic,p2-rank,p3-deliver}.ts`, `src/timeline/build.ts`, `src/core/barrier.ts`, `src/pipeline/{branch,run,batch}.ts`, `src/cli.ts`, `src/prompts/{storyboard,rank}.ts`, `tests/fakes.ts`
- Test: `tests/pipeline/run.test.ts`, `tests/timeline.test.ts`

**Interfaces:**
- Consumes: everything above
- Produces:
  - `storyboard(script, dossier, p, ctx): Promise<{ frames: Record<shotId, MediaOut>; boardPath: string; methods: Record<shotId, Shot["method"]> }>`
    - **`ai_video` shots:**
      - 2 `still` candidates (3 when `!clock.shouldFallback`), with `refs` = the product asset URLs when `showsProduct`
      - picked with `bestOfN` using `RUBRICS.frame`; the judge also sees the reference photo
    - **Board judge:** `RUBRICS.board` on the `contactSheet`, returning the ids of failing shots. Each failing shot is redone up to 2 times with `tier: "redo"` and the judge's fixes. A shot that still fails switches to `code_scene` kinetic_type using its overlay text, or to `real_asset` if a usable photo exists.
    - **Other shots:** `code_scene` shots use `renderFrame`; `real_asset` shots use the photo.
  - `Barrier<T>`:
    - `new Barrier<T>(count, timeoutMs)`
    - `.arrive(id: number, v: T): Promise<Map<number, T>>`. Resolves when all have arrived or after `timeoutMs` from the first arrival.
  - `crossBoardCheck(boards: Map<branch, { boardPath; rank }>, p, ctx): Promise<{ restyle: number | null }>`. A `restyle` branch gets new `styleRules` from one `llm.json` call and regenerates its frames once.
  - `buildTimeline(script, media: { frames; clips?; musicUrl?; voUrl?; captions? }, brand): Timeline`. A shot uses its clip if there is one, then its still with `motion`, then its code scene.
  - `animatic(...)`: `renderTimeline(t, "animatic.mp4", { scale: 0.5 })`
  - `runBranch(n, concept, shared, p, opts): Promise<BranchResult>`
  - `runBrief(briefPath, { count, seed, resume?, dev }): Promise<Summary>`:
    - runs the shared steps, then `Promise.all` over the branches
    - each step's output is skipped when `readJson` already validates (resume)
    - then P2, then P3
  - `runBatch(paths, opts)`. Runs briefs in parallel with shared limiters.
  - `rank(results, p, ctx): Promise<Summary>`. Ranks by `final` score. One `llm.json` call over all the contact sheets picks `topPick`, which is moved to rank 1.
  - `deliver(summary, runDir)`:
    - copies each branch's final to `videos/NN-<slug>.mp4`
    - throws if any is ≥ 100 MB
    - writes `summary.json`, runs `tracer.finish`, calls `appendHistory` and `bumpStyleCounts`
  - **CLI:** `npm run make -- <briefs...> [--count 3] [--seed <int>] [--resume <runDir>] [--dev]`. The seed defaults to a random 32-bit integer and is recorded in `config`.
  - **At this milestone, B4–B6 are stubs:** `final.mp4` = the animatic rendered at `scale: 1`.

- [ ] **Step 1: Write failing tests.**
  - `tests/fakes.ts` provides `fakeProviders()`:
    - `llm.json` returns schema-valid canned objects keyed by `schemaName`
    - `media.*` returns `{ url: "https://example.invalid/x", path: <a fixture png or mp4 generated once with ffmpeg> }`
  - **`runBrief` on `briefs/04-granola.md` with fakes, `count: 2`, and Remotion rendering mocked to copy a fixture mp4:**
    - `summary.videos.length === 2`
    - every `videos/*.mp4` exists
    - `traces.json` parses, has `output_videos.length === 2` and an `output_video` equal to the top pick's path
    - steps with stage `"branch"` exist for both branches 1 and 2
  - **The same run with budgets set to 1 ms:** still 2 videos, and at least one step `decision` starts with `"fallback:clock"`
  - **Resume:** running again with `resume` on the same folder makes 0 `llm.json` calls for the shared steps
  - **`buildTimeline`:** a shot with a clip uses `kind: "clip"`; a shot with only a still uses `kind: "still"` with a `motion` set
- [ ] **Step 2:** run `npx vitest run tests/pipeline tests/timeline.test.ts`. Expected: FAIL.
- [ ] **Step 3:** implement the files listed above.
- [ ] **Step 4:** run `npx vitest run`. Expected: every test passes.
- [ ] **Step 5: Live milestone.** Run `npm run make -- briefs/01-ep-133.md --count 2 --dev`. Expected:
  - it finishes without input, under 15 minutes
  - `outputs/01-ep-133/<run>/videos/` has 2 mp4s; check each with `ffprobe`
  - `storyboard.png` exists in each branch
  - Look at both storyboards and confirm they differ in style.
- [ ] **Step 6:** commit: `feat: storyboard with judging, animatic, branching pipeline, delivery, CLI`.

### Task 10: B4 Production and B5 Edit

**Files:**
- Create: `src/steps/{b4-production,b5-edit}.ts`, `src/prompts/production.ts`
- Modify: `src/pipeline/branch.ts` (replace the stubs)
- Test: `tests/steps/production.test.ts`

**Interfaces:**
- Consumes: `retryThenFallback`, `RUBRICS.clip`, `media`, `llm.watchVideo`, `buildTimeline`, `renderTimeline`, `loudnorm`
- Produces:
  - `produce(script, frames, dossier, p, ctx): Promise<{ clips: Record<shotId, MediaOut | null>; musicUrl?: string; voUrl?: string; captions?: CaptionCue[] }>`
    - **Clips**, for each `ai_video` shot, all in parallel: `retryThenFallback` with these attempts:
      1. `clip(primary)`
      2. `clip(primary)` with the prompt rewritten from the judge's fixes
      3. `clip(alternate)`
      
      **The check:** `llm.watchVideo` with the shot description and product facts, plus, when `showsProduct`, `llm.json` comparing `frameAt(clip, end)` with the approved still. **The fallback** is `null`, which means the timeline uses StillMotion.
    - **Music:** `music` with `lengthSec = total + 1`
    - **Voiceover:** `tts` when `script.vo` is set, then `stt` on the result. If the word error rate against `script.vo` is above 0.15, `tts` is retried once. The STT words become `captions`, as cues of 3–5 words.
  - `edit(script, prod, frames, ctx): Promise<{ cutA: string; cutB?: string }>`
    - **Cut A:** the script's order
    - **Cut B:** `altHookShotId` moved first and every shot shortened by 10%, then the timeline rebuilt. Skipped when `clock.shouldFallback("edit")`.
    - Each cut goes through `renderTimeline`, then `loudnorm`.

- [ ] **Step 1: Write failing tests** (with fakes):
  - when `media.clip` always rejects → `clips[shotId] === null`, and the built timeline shot is `kind: "still"`
  - when the first clip check fails and the second passes → `media.clip` was called twice and the result is the second clip
  - word error rate 0.3 on the first TTS → `tts` called twice
  - `edit` with a clock that's behind → `cutB` is undefined
- [ ] **Step 2:** run `npx vitest run tests/steps/production.test.ts`. Expected: FAIL.
- [ ] **Step 3:** implement the files listed above, and wire them into `runBranch` after the animatic.
- [ ] **Step 4:** run `npx vitest run`. Expected: PASS.
- [ ] **Step 5: Live check.** Run `npm run make -- briefs/03-minor-figures.md --count 1 --dev`. Expected: the final has motion clips, audio is present (`probe().hasAudio`), and an end card. Watch it.
- [ ] **Step 6:** commit: `feat: production with clip checks and fallbacks, music, VO with captions, two-cut edit`.

### Task 11: B6 Final review and P1 wiring

**Files:**
- Create: `src/steps/b6-review.ts`, `src/prompts/review.ts`
- Modify: `src/pipeline/branch.ts` (call P1 through the `Barrier` after B2; call B6 after B5)
- Test: `tests/steps/review.test.ts`

**Interfaces:**
- Produces:
  - `review(cuts, script, timeline, p, ctx): Promise<{ finalPath: string; result: JudgeResult; edits: EditOp[] }>`
    - for each cut: `media.upload`, then `llm.watchVideo` with `RUBRICS.final`, plus `llm.json` on a `contactSheet` of `sampleFrames(cut, durationSec)` together with the script and captions
    - the two results are averaged per criterion
    - the cut with the higher `rankScore` is picked
  - `EditOp = { op: "trim"; shotId; durationSec } | { op: "reorder"; order: string[] } | { op: "swap_fallback"; shotId } | { op: "text"; shotId; overlay }`
    - At most one batch of ops is applied: the timeline is rebuilt and re-rendered once, unless `clock.shouldFallback("review")`.
    - There's no re-judging afterwards.

- [ ] **Step 1: Write failing tests** (with fakes):
  - two cuts scored 3.9 and 4.4 → `finalPath` is the 4.4 cut
  - an op `swap_fallback` for shot `s2` → the re-rendered timeline's `s2` has `kind: "still"`
  - a clock that's behind → no re-render (the render spy is called 0 times) and the picked cut is used as is
- [ ] **Step 2:** run `npx vitest run tests/steps/review.test.ts`. Expected: FAIL.
- [ ] **Step 3:** implement `b6-review.ts` and wire up P1 and B6.
- [ ] **Step 4:** run `npx vitest run`. Expected: PASS.
- [ ] **Step 5:** commit: `feat: dual-model final review with one edit pass; cross-storyboard check wired`.

### Task 12: Hardening, showcase runs, submission

**Files:**
- Modify: `SUBMISSION.md`, `README.md` (add a "How to run" section if missing), `src/pipeline/batch.ts` (timing log)
- Create: `briefs-extra/{charity,b2b-tool,restaurant}.md` (made-up briefs outside the starter categories)

- [ ] **Step 1: Timed rehearsal.** Run `time npm run make -- briefs/02-nike.md briefs/04-granola.md --count 3` on the primary models (not `--dev`). Expected:
  - total under 15 minutes
  - 6 videos
  - two `traces.json` files
  - no step has a `decision` of `"error"`
  
  If it runs over, lower the `production` budget or the B2 candidate count in `budgets.ts`, and run it again.
- [ ] **Step 2: Breadth.** Run `npm run make -- briefs-extra/*.md --count 3 --dev`. Expected: it completes. Inspect the storyboards: the styles differ within each brief and between briefs.
- [ ] **Step 3: Freshness.** Run `briefs/01-ep-133.md --count 3` twice. Expected: the second run's `selected.json` shares at most 1 style with the first, and none of its ideas repeats the first run's.
- [ ] **Step 4: Showcase.** Commit the starter-brief runs: `videos/`, `traces.json`, `summary.json`, storyboards, plus `outputs/.history/`. Check `du -sh` per run is well under 100 MB per video.
- [ ] **Step 5: Docs.** Fill in `SUBMISSION.md`: "How it works" (a summary of the spec's §5–§9), "How to run" (`npm install`, `brew install ffmpeg`, `.env` with `FAL_KEY`, `npm run doctor`, the `npm run make` command) and links to the showcase runs. Leave the hidden-brief table for the final 20 minutes.
- [ ] **Step 6:** commit and push: `docs: submission notes and showcase runs`.
- [ ] **Step 7 (at deadline −20 min):** save the hidden briefs to `hidden/`, run `npm run make -- hidden/*.md --count 3`, fill in the table in `SUBMISSION.md` with the video and trace paths, then commit and push. Don't edit the outputs.
