# Brief-to-Video Harness — Design

**Hackathon:** No Slop Allowed (36 Labs × fal), 2026-11-28
**Status:** approved 2026-11-28 ("let's start building")

---

## 1. Intent

Build a system that takes a brief (what is being promoted plus the objective, with no creative direction) and, **with no human in the loop**, produces **N finished promo videos**. Each one should be worth watching, and they should be clearly different from each other.

The bet is that slop comes from decisions nobody made. Default AI video is generic cinematic footage, stock voiceover and stitched clips because nothing chose an idea. This harness makes the decisions a good creative team makes:

- find one specific truth about the product
- choose a format and a look that suit it
- storyboard before shooting
- check every expensive step against the plan

It also makes those decisions differently every time, so the N videos, and later runs on the same brief, come out distinct.

### Judging criteria (from the hackathon portal, as relayed by the user)

| Weight | Criterion |
|---|---|
| Joint top | **High quality**: polished, engaging, clearly tailored to the brief |
| Joint top | **Creatively diverse**: visually distinct content across briefs and runs |
| Secondary | Reusable: fresh results on every run, not minor variations |
| Secondary | Adaptable: works on any brief, including the hidden ones |
| Secondary | Reliable but flexible: consistent process, room for original results |

**Consequence for the design:** quality and diversity get the time and money. Reliability work goes only as far as guaranteeing that every run finishes with videos and a trace.

## 2. Goals, non-goals, anti-goals

**Goals**
- One command takes one or more briefs plus `--count N` and produces N ranked videos per brief, plus `traces.json`, fully unattended.
- Every video is polished: specific to the brand, a strong hook, a consistent look, the correct product, clean type and clean audio.
- The N videos differ in idea, format and look. Re-running a brief produces new ideas, not variations on the old ones.
- It works on any category: hardware, sportswear, drinks, software, and categories we haven't seen.
- A run finishes in about 12 minutes (hard cap 15), so the hidden briefs fit inside the 20-minute window.

**Non-goals**
- Any UI, approval step or human review.
- Training or fine-tuning models.
- Lip-synced talking presenters. Off by default, because it's where AI video looks most uncanny.
- Songs with vocals or lyrics. Music is instrumental only.
- Optimising cost beyond staying inside the fal credits.

**Anti-goals.** Each of these counts as a failure even if the run technically works:
- A video that could be for any brand, i.e. one that fails the logo-swap test (§9).
- N videos that are the same idea in different colours.
- Generic AI-ad tropes: drone sweeps, lens flares, glowing particles, smiling stock people, "unlock your potential", "in a world…".
- Wrong product details, such as a wrong button layout or invented features.
- Depicting real, identifiable people (e.g. named athletes), or attributing quotes to real people.
- A run that hangs, or ends with no video.

## 3. Constraints

- **Fully autonomous.** No prompts and no pauses. Every decision is made by an agent with a rubric, and every loop has an exit that doesn't need a person.
- **Hidden briefs** are released 20 minutes before the deadline. They're run locally and the outputs are not edited by hand. There may be several, so they run in parallel.
- **Every run produces** the videos plus `traces.json` covering steps, inputs and outputs, prompts and tool calls. Video files over 100 MB can't go into GitHub.
- **Providers:** everything goes through **fal**: images, video, audio, *and* the language models (fal's OpenRouter router). The only environment variable is `FAL_KEY`, kept in a gitignored `.env`. No Anthropic API key or Claude Code login is needed (§13). The user decided this on 2026-11-28.
- **Judges that need to watch motion or hear audio use Gemini** through fal's video endpoint (`openrouter/router/video`), which takes whole video files. Still-image judges use Claude Opus 5.5 with vision. Having the final judge come from a different model family than the generator also reduces a judge's bias toward its own model's work.
- **Local machine:** macOS, Node 24, Python 3.14, uv. ffmpeg is not installed yet and is needed for frame sampling and probing (`brew install ffmpeg`).
- **Commits:** the README asks for public commits throughout the day.

## 4. Approaches considered

The user handed the "how" to me, so the choice below is **my call**.

| | Approach | Trade-off |
|---|---|---|
| **A (chosen)** | **TypeScript pipeline + Remotion.** Each step is a function that writes JSON and media to disk. Claude handles thinking and judging, fal handles media, and Remotion handles code-driven scenes, typography and the final edit. | More code to write up front. In return: a predictable path and run time, every step traced, resume from any step, and polished type and motion graphics. Text and motion graphics are the clearest difference between a polished video and a montage. |
| B | Claude Code skills run headless (`claude -p`) | Quickest to stand up and very flexible. But run time and path are hard to predict, the trace has to be reconstructed afterwards, and it's harder to guarantee finishing inside 20 minutes. |
| C | Python + ffmpeg/MoviePy | Fine for montages of clips. Typography and motion graphics look generic, which pushes the output back toward the slop look. |

## 5. Architecture overview

A run has three parts:

- **Shared:** runs once per brief.
- **Branches:** run once per video, in parallel.
- **Portfolio:** runs across all of the videos.

```
brief.md (+ --count N, --seed)
  │
  ▼  SHARED ─────────────────────────────────────────────
  S0 Intake → S1 Research → S2 Angles (3–5)
  → S3 Concept pool (~2N+2) ⟲ panel judge → S4 Pick N for difference
  │
  ├──────────────┬──────────────┐
  ▼  BRANCH 1    ▼  BRANCH 2    ▼  BRANCH N      (parallel)
  B1 Script + shot list ⟲
  B2 Storyboard frames ⟲ ──┐
                           ├─► P1 Cross-storyboard diversity check ⟲ (once)
  B3 Animatic (safety net) │
  B4 Production ⟲ (clips · code scenes · music · voiceover)
  B5 Edit (2 cuts)
  B6 Final review ⟲ (pick cut, ≤1 re-edit)
  │
  ▼  PORTFOLIO ──────────────────────────────────────────
  P2 Rank N finals, name top pick → P3 Deliver (videos, traces.json, history)
```

Everything a step produces is written to the run folder. A step whose output already exists and validates is skipped on resume.

## 6. Loop policy

**The rule:** use a loop only where three things are true:
1. Attempts vary a lot in quality.
2. A judge can check the result against concrete criteria.
3. Retrying costs less than letting a bad result carry forward.

Everything else runs once and gets a mechanical check.

| Kind | How it works | Used in |
|---|---|---|
| **Run once + check** | No judge. Checks are mechanical: schema valid, duration correct, render succeeded. | S0, B3, B5, P3 |
| **Agent with a limit** | The agent chooses its own tool calls until a checklist is complete or its budget runs out. | S1 |
| **Make several, judge picks** | Generate several options; a judge picks one (or N). | S2, S3/S4, B2, B6 |
| **Draft, critique, revise** | A judge scores the draft and lists fixes; the writer revises. | B1 |
| **Retry, then fall back** | Check, retry, try a different model, then use a safe substitute. | B4 |

**Every loop has three exits:**
1. It passes the threshold.
2. It hits the round limit.
3. It runs out of time.

On exits 2 and 3 it keeps the **best-scoring attempt so far**, never simply the most recent one.

**Run clock.** Each step has a time budget (§11). A global clock tracks the run. If the run falls behind, the remaining loops skip straight to their fallback. Branches that are furthest along are finished first, and every branch is guaranteed at least its animatic.

## 7. Steps

For each step: kind · does · doesn't · input → output · gate (what must be true before the next step starts) · limits · fallback.

### S0 · Intake (run once + check)
- **Does:** parses the brief markdown into `{name, url?, description, objective?, constraints?}`. Creates the run folder, the run id and the seed, and starts the trace. A Claude extraction call handles briefs whose layout differs from the starter briefs. *Hard constraints* are anything the brief states explicitly: a channel or format, a length, a call to action, an audience. These are recorded in `constraints`.
- **Doesn't:** interpret the brief or add creative direction.
- **Brief constraints are binding (my call).** If the brief names a channel or format (e.g. "a LinkedIn launch video"), all N videos use it and the format-spread rule in §8 is switched off. Diversity then comes from angle, style, structure and tone. Anything implied rather than stated (e.g. "drive app installs") is a soft input to S2, not a hard constraint.
- **Input → output:** `brief.md` → `brief.json`
- **Gate:** the name and description are present.

### S1 · Research (agent with a limit)
- **Does:** answers five questions, each with a slot in the dossier:
  1. **What exactly is it?** Specific features, numbers, materials, price, and what makes it physically or functionally distinctive.
  2. **Who is it for, and at what moment in their day or life does it show up?**
  3. **What do real users say, in their own words?** At least 3 quotes with source URLs, from reviews, Reddit or forums. These inform the writing; they are never shown on screen attributed to anyone.
  4. **How does the brand look and sound?** Palette (hex), fonts (or the nearest Google Font), logo, tagline, tone words, sample copy.
  5. **What does every ad in this category already do?** The clichés to avoid.
  
  It also downloads assets (product photos, UI screenshots, logo) and labels what each one shows and whether it's good enough to use as a reference.
- **Doesn't:** market sizing, competitor deep-dives, anything behind a login, video scraping, more than about 10 pages, or creative ideas.
- **Input → output:** `brief.json` → `dossier.json` + `assets/`
- **Gate:** a **completeness check, not a quality judge.** Every slot is either filled or marked `not_found`.
- **Limits:** stops at the first of: checklist complete, 15 tool calls, or 2 minutes.
- **Fallback:** gaps are flagged in the dossier and later steps work around them. For example, with no usable product photo, the concept judge rules out styles that need product fidelity.
- **Tools:** Claude with the server-side web search and web fetch tools, plus a local tool that downloads and labels images.

### S2 · Angles (make several, judge picks)
- **Does:** writes 5 candidate angles. Each is one true, specific thing about the product, the audience it speaks to and the emotion it aims for. Each must cite the dossier fact it rests on. A judge keeps the best 3–5. Angles that are too thin are dropped, but several are kept so the N videos can differ in what they say, not only in how they look.
- **Doesn't:** decide visuals, style or script.
- **Input → output:** dossier → `angles.json`
- **Gate:** every angle traces back to a dossier fact and passes the logo-swap test.
- **Limits:** one generation and one judging pass. No revision.

### S3 · Concept pool (make several, panel judge)
- **Does:** generates about `2N + 2` concepts (at least 6). Each concept has:
  - a one-line idea
  - the hook (what happens in the first 2 seconds)
  - a structure outline
  - why it fits *this* brand
  - what it needs (assets, model types)
  - its risks
  - tags: `angle · format · style · structure · tone · audio · modality` (values in §8)
  
  The generator receives the dossier, the angles, the format and style cards (§10), the brief's history (§8) and a seeded draw from the provocation deck (§8).
- **Doesn't:** shot-level detail.
- **Input → output:** dossier, angles, cards, history → `concepts.json`
- **Gate:** a **panel of three judge personas** (brand strategist, short-form editor, art director) scores every concept 1–5 on hook, specificity, surprise, format fit and makeability. Scores are averaged.
- **Automatic fails:** fails the logo-swap test; depends on things models do badly (lip-synced dialogue, readable text inside generated footage, exact product detail without a reference photo); breaks an anti-goal.
- **Limits:** one pool. If S4 can't find N good, different concepts, one more targeted pool is generated (§8).

### S4 · Pick N for difference (selection)
- **Does:** chooses N concepts that are both good and different from each other (algorithm in §8). Each chosen concept gets one **sharpening pass** that applies the panel's notes.
- **Input → output:** `concepts.json` → `selected.json`
- **Gate:** hard constraints met (§8), plus one judge call: "Would a viewer call any two of these the same idea?" If yes, swap the weaker one for the next-best candidate.

### B1 · Script + shot list (draft, critique, revise; up to 2 revisions)
- **Does:** writes timed beats (hook 0–2s → build → payoff → brand), voiceover lines if any, on-screen text, and the music brief (mood, tempo, length). For each shot:
  - duration
  - what we see
  - camera and motion
  - **method**: `ai_video` | `code_scene` | `real_asset`
  - text overlay
  - transition
  - sound cue
  
  Also writes the branch's **style rules**: palette, lighting, lens, texture and type treatment, applied to every shot so the look stays consistent.
- **Doesn't:** generate media.
- **Input → output:** sharpened concept, dossier, format card, style card → `script.json`
- **Gate:**
  1. **Mechanical checks first:** shot durations add up to the format's target length; shot lengths fit the format's pacing; every shot has a method; text fits the character limits; brand appears.
  2. **Then the judge:** does the hook land in 0–2 seconds, is there one message, does every shot earn its place, does it match the concept, is it free of the anti-slop list?
- **Limits:** up to 2 revisions, then the best-scoring version.

### B2 · Storyboard frames (make several, judge picks; up to 2 redos per shot)
- **Does:** generates 2–3 candidate stills for each `ai_video` shot, using real product photos as image references and the style rules in the prompt. **Image and video prompts never ask for text.** All text comes from Remotion later. `code_scene` shots render a real frame from Remotion, and `real_asset` shots use the photo itself.
- **Doesn't:** motion.
- **Input → output:** `script.json`, `assets/` → `board/` + `storyboard.png` (a contact sheet)
- **Gate:**
  1. **For each shot,** the judge picks the best candidate: matches the shot description, the product is correct against the reference photo, no garbled text, extra fingers or melted geometry, on style.
  2. **For the whole board** (one contact-sheet image): consistent look, varied shot sizes, and it reads as a story.
- **Limits:** a failing shot is regenerated with the judge's notes, up to 2 times.
- **Fallback:** a shot that still fails switches method, to `code_scene` (e.g. kinetic type) or to the `real_asset` photo.

### P1 · Cross-storyboard diversity check (portfolio; runs once)
- **Does:** when every branch has finished B2, a judge sees all N `storyboard.png` sheets in one call and names the pair that looks most alike, rating similarity 1–5.
- **Gate:** if the similarity is 4 or more, the lower-ranked branch of that pair gets new style rules (palette, lighting, lens, texture) and regenerates its frames once.
- **Why here:** it's the last cheap point to catch two videos that look alike, because nothing has been animated yet.
- **Fallback:** if this check runs behind schedule, branches don't wait for it; it's skipped and logged.

### B3 · Animatic (run once + check)
- **Does:** Remotion renders the approved frames on the script's timings, with text overlays and either a temporary music track or silence → `animatic.mp4`.
- **Gate:** the render succeeds and the duration matches.
- **Why:** this is the **guaranteed fallback video** for the branch. If production fails, the branch ships a polished version of the animatic with slow camera moves on the stills.

### B4 · Production (in parallel; retry, then fall back)
- **Does:** runs these jobs in parallel:
  - **image-to-video** for each `ai_video` shot, starting from its approved frame, with the shot's camera and motion described in the prompt
  - **render** of each `code_scene`
  - **instrumental music** generated to the target length
  - **voiceover** (TTS) if the script has one
- **Doesn't:** change the plan.
- **Code scenes are data, not code (my call).** `code_scene` shots are Remotion components from a fixed library (kinetic type, UI mock, end card; captions are added by the edit). The script fills them with structured props. Claude never writes code during a run, so nothing can fail to compile.
- **Input → output:** board, script → `clips/`, `music.*`, `vo.*`
- **Gate:**
  - **Clips:** Gemini watches each clip alongside the shot description and the product facts, looking for warping, morphing, product drift, flicker and extra limbs. Claude also compares the clip's last frame with the approved still to catch product drift.
  - **Voiceover:** transcribed with speech-to-text and compared to the script. Too many word errors → one retry.
  - **Music:** the duration is checked, and the edit trims or fades as needed.
- **Limits and fallback for clips:** retry with a rewritten prompt → retry with the alternate video model → fall back to the still with a slow push-in or pan.

### B5 · Edit (run once + check)
- **Does:** Remotion assembles the cut on the animatic's timeline. It drops in the clips, places cuts on music beats, and adds:
  - text and captions, burned in for formats watched on mute
  - an end card with the logo and brand palette
  - an audio mix, with music lowered under the voiceover and loudness normalised

  It renders **two cuts that differ meaningfully**, for example a different opening hook shot, or a tighter versus a looser rhythm. The second cut is skipped if the branch is behind schedule.
- **Gate:** each render succeeds; the duration, aspect ratio and loudness are within spec.

### B6 · Final review (judge picks; up to 1 re-edit)
- **Does:** for each cut, **Gemini watches the whole video**, including motion, pacing and audio. Claude separately gets a one-frame-per-second contact sheet, the script and the voiceover transcript. Both score hook, clarity of message, brand presence, polish (artifacts, text, consistency) and format fit, and the scores are averaged to pick the better cut. The review can order **one edit-level fix** (trim, reorder, swap a weak shot for its fallback, change text), after which the cut is re-rendered once.
- **Doesn't:** regenerate clips. There's no time left at this point.
- **Input → output:** cuts → `final.mp4` + `review.json`

### P2 · Rank (portfolio)
- **Does:** ranks the N finals using their B6 scores, plus one judge call that sees all N contact sheets together. Names a **top pick**, which covers the README's "final rendered video chosen by your system".
- **Output:** `summary.json`

### P3 · Deliver (run once + check)
- **Does:** writes the videos in rank order, `traces.json`, `summary.json`, and each branch's storyboard and animatic. Appends this run to the history (§8).
- **Gate:** every listed file exists, `traces.json` validates, and every video is under 100 MB.

## 8. Diversity system (joint top criterion)

Diversity is built in at five points.

**1. Tagged concepts.** Every concept carries these tags:

| Tag | Values (initial) |
|---|---|
| angle | the id of one of S2's angles |
| format | `tiktok` · `linkedin` · `explainer` · `brand_film` · `teaser` (§10) |
| style | `cinematic` · `ugc` · `product_studio` · `stylised_3d` · `illustrated_2d` · `kinetic_type` · `ui_led` · `documentary` (§10) |
| structure | narrative · demo · montage · single-take · list/countdown · mock-genre (e.g. nature doc, infomercial, recipe) · before/after |
| tone | playful · earnest · deadpan · epic · intimate · rebellious |
| audio | voiceover-led · music-only · sound-design-led · text-led (works on mute) |
| modality | ai_video · code · hybrid · real_asset |

**2. Picking for difference (S4).**
1. Drop automatic fails, and drop anything below the **quality floor** (panel mean under 3.5). A weak concept is never chosen just because it's different.
2. Pick the highest-scoring concept.
3. Until N are picked: for each remaining concept, *difference* = the share of tags that differ from the most similar concept already picked. Score each remaining concept as `0.5 × quality (normalised) + 0.5 × difference`, and pick the highest. The equal weights mirror the joint-top judging criteria.
4. **Hard constraints:**
   - no two picked concepts share a style
   - if N ≥ 3: at least 2 different formats and at least 2 different angles
5. **If the constraints can't be met,** generate one more pool, aimed at the missing styles and formats. If they still can't be met, relax the rules in this order (my call):
   1. the angle-spread rule
   2. the format-spread rule
   3. the quality floor, lowered once to 3.0
   4. as a last resort, allow a repeated style, but only if the two concepts differ in format, structure and angle

   **The run always delivers N videos.** Each relaxation is logged in the trace.

**3. Provocation deck (freshness across runs).** About 20 creative constraints, for example:
- one continuous shot
- no people on screen
- told from the product's point of view
- only the product's own sounds
- one colour plus black
- everything is miniature
- told backwards
- a mock nature documentary
- the hook is a question
- six words of text in total
- a love letter
- a countdown

Each concept-generation call draws 2–3 provocations with the run's seed and applies them to about half the pool. Different seeds lead to different idea spaces.

**What `--seed` controls:** the provocation draws, the order of style and format cards in prompts, and the seeds passed to the image and video models. If it's omitted, a seed is generated at random and recorded in the trace. The call cache's key includes the seed, so a new seed always makes fresh calls, and re-running the same seed with `--resume` reuses the cache.

**4. History (across runs).** Each brief has `outputs/.history/<brief-slug>.json`, which records every past run's concept ideas and tags. The concept generator is told "already made: do something else". S4 also measures difference against the last 2 runs' picks, at half weight. A small global count of styles used across briefs nudges a batch of briefs to spread its styles, so different briefs come out visually distinct.

**5. Cross-storyboard check (P1).** Catches two videos that look alike even when their tags differ.

## 9. Quality system (joint top criterion)

**Judges**
- Claude Opus 5.5, with a separate system prompt per judge. A judge sees what it's judging against (the concept, the script or the shot row), the relevant dossier facts and the artifact. It **never sees the generator's reasoning.**
- **Structured output:** for each criterion, a score from 1 to 5 with a one-line reason, plus `hard_fails[]` and `fixes[]`. Fixes must be specific and actionable, e.g. "the hook shot is a wide; open on the macro of the pads instead".
- **Pass/fail is computed in code, not by the model.** A result passes when there are no hard fails and every criterion scores 4 or more. Thresholds can be tuned.
- **Calibration:** every rubric describes what a 2 looks like and what a 5 looks like, so scores mean the same thing each time.
- **The concept stage uses a panel of three personas** (§7 S3). Other stages use a single judge.

**Quality rules every generator and judge follows**
- **Logo-swap test:** if a competitor's logo could go on it and it would still work, it fails.
- **Anti-slop list:** banned visuals (drone sweeps, lens flares, glowing particles, stock smiles, floating holograms) and banned copy ("unlock", "elevate", "seamless", "in a world", "revolutionise"). These appear in generator prompts and as automatic fails for judges.
- **No AI-rendered text:** typography always comes from Remotion. Image and video prompts ask for no text.
- **Product fidelity:** real product photos are passed as image references, and judges compare frames to the reference photo.
- **Brand fidelity:** the palette and fonts from research drive text, captions and the end card.
- **Consistency:** each branch's style rules go into every shot's prompt.
- **Judges look at the real thing:** still-image judges (Claude) get the images or contact sheets themselves. Judges for clips and final cuts (Gemini) watch the actual video files. No judge works from a text description of media.

## 10. Formats and styles

These are data files that agents read, in `cards/formats/*.md` and `cards/styles/*.md`. New cards can be added without changing code.

**Format card fields:** aspect ratio, target length, shot pacing, hook rule, text and caption rules, structure, how prominent the branding is, which styles suit it.

| Format | Aspect | Length | Pacing / hook | Text | Structure / branding |
|---|---|---|---|---|---|
| tiktok (Reels/Shorts) | 9:16 | 15–30s | shots of 1–2s; hook by the first second | captions burned in (watched on mute) | feels native, not like an ad; brand late and light |
| linkedin | 1:1 or 4:5 | 30–60s | calmer | captions | brand early; credibility: problem → insight → proof |
| explainer | 16:9 | 45–90s | voiceover-led, clear | supporting labels | problem → how it works → benefit → call to action |
| brand_film | 16:9 | 30–60s | music-led, emotional | minimal | logo at the end |
| teaser | 9:16 or 16:9 | 10–20s | holds back, then reveals | very little | reveal + date or call to action |

**Style card fields:** the look, how it's made (model types and/or Remotion), what it suits, what it needs, what goes wrong, prompt vocabulary (lens, light, texture), and banned clichés for that style.

| Style | Made with | Good for | Needs / risks |
|---|---|---|---|
| cinematic | image → AI video, photoreal | emotion, lifestyle, sport | faces and hands, consistency between shots |
| ugc | handheld phone look, POV, hands only | TikTok, consumer products | no talking to camera by default (lip-sync is off) |
| product_studio | tabletop and macro, controlled light | hardware, packaged goods | **needs a real product photo** |
| stylised_3d | 3D or clay-like worlds | consumer brands, abstract ideas | can turn too cute and off-brand |
| illustrated_2d | illustration, collage, paper-cut | food and drink, storytelling, explainers | consistency between frames |
| kinetic_type | Remotion (code) | software, LinkedIn, explainers, hooks | never fails to generate; the most reliable fallback |
| ui_led | the product's interface recreated and animated in Remotion | SaaS and apps | needs UI screenshots |
| documentary | grain, observational framing, archival texture | heritage brands, sport, craft | must not show real identifiable people |

Shots can mix methods within one video. A cinematic film can end on kinetic type, for example.

## 11. Time and cost budget

**Target is about 12 minutes per run, with a hard cap of 15.** Briefs in a batch run in parallel.

| Part | Budget |
|---|---|
| S0–S1 intake and research | 2 min |
| S2–S4 angles, pool, selection | 1.5 min |
| B1 script | 1 min |
| B2 + P1 storyboard and diversity check | 2.5 min |
| B3 animatic | 0.5 min |
| B4 production | 4 min |
| B5 edit | 0.5 min |
| B6 + P2 + P3 review, rank, deliver | 1 min |

- **Concurrency:** one shared limit on simultaneous fal calls across all branches and briefs, plus a separate limit for Remotion renders, which are CPU-bound. Starting values are left to the builder (§15).
- **Cost:** grows roughly linearly with N. **Default `--count 3`.** Every fal and Claude call is cached by a hash of its inputs, so development reruns don't spend credits twice.
- **Size of the hidden-brief run (my assumption):** 2 briefs at N=3 on this Mac. `SUBMISSION.md` has two hidden-brief rows. That's 6 branches and roughly 30 Remotion renders, which local rendering can handle with a render-concurrency limit. If the run is bigger, B5 renders one cut per branch instead of two. Cloud rendering is out of scope.
- **Lengths:** scripts aim for the low end of each format's length range, so production fits its budget.

## 12. Outputs, traces and CLI

**CLI**
```bash
npm run make -- briefs/01-ep-133.md                     # one brief, default N=3
npm run make -- hidden/*.md --count 4 --seed 42         # batch, in parallel
npm run make -- --resume outputs/01-ep-133/<run-id>     # continue a run
```

**Run folder**
```
outputs/<brief-slug>/<run-id>/
  summary.json            ranking, top pick, scores per video
  traces.json             every step of every branch
  dossier.json  angles.json  concepts.json  selected.json
  videos/01-<concept-slug>.mp4 … N     (in rank order)
  branches/<n>-<slug>/  concept.json script.json storyboard.png animatic.mp4 review.json final.mp4
  work/                   (gitignored) candidate images, raw clips, frames, cache
outputs/.history/<brief-slug>.json
```

**`traces.json`** extends `traces.example.json`:
```json
{
  "brief": "briefs/01-ep-133.md",
  "run_id": "…",
  "config": { "count": 3, "seed": 42 },
  "started_at": "…", "finished_at": "…",
  "output_videos": [
    { "rank": 1, "top_pick": true, "path": "…/videos/01-….mp4",
      "concept": "…", "format": "tiktok", "style": "product_studio", "scores": {} }
  ],
  "steps": [
    { "id": "…", "name": "B2.storyboard", "stage": "branch", "branch": 1, "attempt": 2,
      "model": "…", "inputs": {}, "prompt": "…",
      "tool_calls": [{ "tool": "…", "arguments": {}, "result": {} }],
      "outputs": {}, "scores": {}, "decision": "regenerate: product warped",
      "duration_ms": 0, "cost_usd": 0 }
  ]
}
```
Every Claude and fal call goes through one wrapper that writes its trace entry, so the trace can't drift out of step with what actually happened. The trace also keeps the singular `output_video` field from `traces.example.json`, pointing at the top pick, for compatibility with anything that reads the README's shape.

**Parallel briefs:** the history files and the global style count are written under a file lock, so briefs running at the same time don't overwrite each other's entries.

## 13. Models

**Every model goes through fal, using one key: `FAL_KEY`.** The user decided this on 2026-11-28, and it was tested the same day.

**Language models** are called through fal's OpenRouter router. They all sit behind one `llm` module, so the model behind each role can be changed in config.

| Role | Model | Endpoint |
|---|---|---|
| Thinking, writing, still-image judges | `anthropic/claude-opus-5.5` | `https://fal.run/openrouter/router/openai/v1/chat/completions` (OpenAI-compatible). Uses `response_format: json_schema` for structured output and `image_url` content parts for images. **Tested:** schema-valid JSON in about 6 seconds for about $0.01. |
| Research with web search | `anthropic/claude-opus-5.5` | the same endpoint with OpenRouter's web search turned on. The native `openrouter/router` endpoint has an `enable_web_search` flag; the builder checks which of the two returns sources more reliably. |
| Judges that watch video | `google/gemini-3.1-pro-preview` (primary) and `google/gemini-3.8-flash` (faster alternate) | `openrouter/router/video` (fal queue), taking `video_urls`. It has no JSON-schema mode, so JSON is requested in the prompt, validated, and retried once if invalid. |

**Thinking budget:** set `max_tokens` generously (at least 4000). Opus spends output tokens on reasoning first; a 300-token cap returned empty content when tested.

**Media models.** Starting routing table, taken from fal's live catalog with prices checked on 2026-11-28:

| Job | Primary | Alternate / development |
|---|---|---|
| Storyboard stills (with reference images) | `bytedance/seedream/v5.5/edit`, $0.03 per image; `bytedance/seedream/v5.5/text-to-image` when there's no reference | `google/nano-banana-2.1/edit` (stronger with references, but about $1 per image, so used for redos only) |
| Image-to-video | `kling/v4/image-to-video`, $0.157 per second | `google/gemini-omni-flash/v1.2/image-to-video`, $0.027 per second. **Used during development**, and as the retry alternate. `fal-ai/veo3.1/fast/image-to-video` ($0.15 per second) is another option. |
| Music (instrumental) | `elevenlabs/music/v2.5`, $0.60 per minute | `google/lyria-3.5` |
| Voiceover | `elevenlabs/tts/eleven-v4`, $0.08 per 1,000 characters | `google/gemini-3.8-flash-tts` |
| Voiceover check | `fal-ai/elevenlabs/speech-to-text/scribe-v2` | none |

**Rough cost per video, using the primary models:** about 6 AI-generated shots of 5 seconds each on Kling is about $4.70. Retries add about 30%. Stills, music and the language models add about $1.50. That's roughly **$7–8 per video, or about $22 per run at N=3**. With the development models it's under about $2 per video.

The routing table lives in `src/config/models.ts`. A `--dev` flag switches every role to its cheaper model. Each endpoint's input schema is fetched from `https://fal.ai/api/openapi/queue/openapi.json?endpoint_id=<id>` when its adapter is written, rather than guessed.

## 14. Build order

The order is set up so a submittable result exists from step 2 onward.

1. **Setup:** keys, ffmpeg, TypeScript + Remotion scaffold, the trace wrapper, and the call cache.
2. **A thin version that runs end to end with N=1:** intake → research → one concept → script → stills → animatic → `final.mp4` + `traces.json`, on all 4 starter briefs.
3. **Branching:** `--count N`, the concept pool and picking for difference.
4. **Real production:** image-to-video, music, voiceover, the edit with type and end card.
5. **Judges and loops:** the concept panel, script critique, storyboard picking and redos, clip checks with fallbacks, final review.
6. **Code-driven styles and the format cards:** `kinetic_type`, `ui_led`, captions per format.
7. **Diversity extras:** history, the provocation deck, the cross-storyboard check, ranking.
8. **Hardening:** step budgets and the run clock, resume, concurrency limits; test on made-up briefs outside the starter categories (e.g. a charity, a B2B tool, a restaurant); run each brief twice and compare; a **timed rehearsal of the hidden-brief run** (several briefs in parallel, then commit, then fill in `SUBMISSION.md`).

If time runs short, cut from the end of 7, then 6. Never cut 2 or 8's rehearsal.

**Showing reusability (my call).** Judges may only look at the repo rather than re-running the harness. So the repo includes showcase runs, with every starter brief run at least twice, plus the committed `outputs/.history/`. `SUBMISSION.md` points to them as evidence of fresh results across runs. For judges who do re-run it, there's a setup check (`npm run doctor`) that verifies ffmpeg, Remotion's browser and the API keys. A clean machine with no history or cache must also work.

## 15. Left to the builder

- Exact fal model IDs and the routing table (from the live catalog).
- Prompt wording for every generator and judge, within the rubrics above.
- The design of the Remotion components (type treatments, captions, end card, transitions).
- Tuning thresholds (the pass score, the quality floor, the similarity cut-off) after the first runs.
- Starting values for the fal and Remotion concurrency limits.
- The full text of each format and style card, and of the provocation deck, using the fields above.
- How frames are sampled and how contact sheets are laid out.
- How the two cuts in B5 differ.
- The exact history file format.
