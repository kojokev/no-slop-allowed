# Spec: launch videos (scope, concept vs script, art style, elements, evals)

**For:** the agent building the brief-to-video harness.
**Builds on:** `docs/superpowers/specs/2026-11-28-brief-to-video-design.md` (the harness design) and `docs/B1-B6-creative-upgrades-spec.md` (branch upgrades and the run-wide constraints). Where this spec disagrees with either, this spec wins.
**Status:** added 28 Nov from Kev's direction. Sections 1–5 are his rules. Section 6 (evals) answers his ask for evals on ideas, scripts, style, images and video; its rubric details are a first proposal for the builder to refine.

---

## 1. Scope: product and service launch videos

- Every brief is treated as a **product or service launch**. The video's job is to introduce the product or service, make the viewer feel something about it, and end on a clear next step.
- The run-wide constraints in the B1–B6 spec still apply: every video is a **30–45 s social ad**, built from 10–15 s clips sized to the video model's limit, stitched so it flows, with characters held in consistent frame positions.
- A brief for something that isn't new (an established brand like Nike, a café) is framed as launching **one specific product, range or service** from it. S1 research picks the launch subject from the dossier and records it in `dossier.json` as `launchSubject`. Later steps build on that subject, not on the brand in general.
- Out of scope for now: brand films with no product, explainers without a launch, recruitment and event videos.

**Accept when:** every concept names the specific product or service being launched, and the end card states what's new and the next step.

---

## 2. Concept and script are separate stages with different depth

### 2.1 Concept (S3 · idea generation)

The concept is **the video idea**, short enough to judge and compare. It holds:

- `idea`: one or two sentences on what happens in the video.
- `hook`: the first 2 seconds.
- `launchMoment`: the beat where the product or service is revealed or shown working.
- `emotion`: the single emotion the video aims to leave (see 3.1).
- `artStyle`: the chosen style id and why it fits (see 3).
- `elements`: which launch elements the idea relies on (see 4), each marked required or optional.
- `whyThisBrand`: why only this product could own this idea (the logo-swap test).

A concept doesn't contain shots, timings or lines of dialogue.

### 2.2 Script (B1 · goes into detail)

The script turns one concept into a buildable plan, in much more detail:

- **Beats** with start and end times that add up to 30–45 s.
- **Shot rows** for every beat: what we see, framing and camera, character positions in frame, the shot method (AI video, real asset, motion graphic), the background and focus, and the transition out of the shot.
- **Dialogue and voiceover**, line by line with timings. Each line is marked as **in-scene dialogue** (a character speaks on camera) or **voiceover** (no lip-sync). See 4.3.
- **On-screen text**: every caption, title and end-card line, written in full, with timing and the motion graphic that carries it (see 4.5).
- **Transitions** between every pair of shots and at every clip boundary (see 4.4).
- **Sound**: music mood and tempo, and SFX per shot.
- **Clip plan**: how the shots group into 10–15 s clips for the video model.

**Accept when:** a script can be produced without any further creative decisions. Every shot, line, caption and transition is written down, and timings add up to 30–45 s.

---

## 3. Art style chosen per video

Each video's art style is chosen from the **brand**, the **product** and the **emotion** the video should convey, not picked at random or for variety alone.

### 3.1 Inputs to the choice

- **Brand:** palette, tone words, typography and existing visual language from the dossier.
- **Product:** what it is physically or functionally. A physical product, an app or software, a service, or food and drink.
- **Emotion:** the one feeling the video aims for. Start with: excitement, desire, trust, calm, humour, pride, curiosity, belonging.

### 3.2 Style matrix

A data file, `cards/style-matrix.md`, maps product type × emotion to the art styles that suit it, best first. The builder fills it from the existing style cards (cinematic, ugc, product_studio, stylised_3d, illustrated_2d, kinetic_type, ui_led, documentary) and adds styles where a cell has no good option. S3 may only pick a style listed for the concept's product type and emotion, and the brand check (3.3) can veto it.

### 3.3 Brand fit check

Before a style is locked, a judge checks it against the brand: does it clash with the brand's palette, tone or category? A clash sends the concept back to pick the next style in its matrix cell.

### 3.4 Range across a run

Across the N videos of one run, styles still differ (the existing diversity rules), but each choice must also pass 3.2 and 3.3. Difference never overrides fit.

**Accept when:** each concept records product type, emotion and style, the style is in that matrix cell, and the brand check result is in the trace.

---

## 4. Launch video elements

Every launch video is built from these five elements. For each one the script states whether it's used, and production knows how to make and check it.

### 4.1 Launch imagery

Hero product or service stills, reference sheets (product, characters, locations) and storyboard frames.
- **Made from:** the real product photos from research where usable, otherwise image generation with the product reference sheet.
- **Checked for:** product fidelity against the reference (shape, colour, details), on-style with the chosen art style, and no AI-made text or logos.

### 4.2 Video footage

AI-generated clips, real brand assets (site video or photos with motion), and screen recordings or UI mocks for apps and services.
- **Made from:** multi-shot clip prompts per the B1–B6 spec, one per 10–15 s clip.
- **Checked for:** matching the storyboard, product fidelity, character position and look across clips, and a clean join at each clip boundary.

### 4.3 Dialogue and voiceover

Two kinds, chosen per line in the script:
- **In-scene dialogue:** a character speaks on camera. Use it only when the idea needs it, because it needs lip-sync. Keep lines short and the speaker's face at a distance or angle that hides small mismatches.
- **Voiceover:** a narrator or a character's inner voice, with no lip-sync. This is the default.
- **Checked for:** transcribed text matching the script (the existing word-error check), voice fitting the brand tone, and lines fitting their timing.

### 4.4 Transitions

Every cut between shots and clips has a stated transition: hard cut, match cut, whip, wipe, push or a graphic transition.
- **Made from:** the edit step (Remotion), plus the video model where a transition happens inside a clip.
- **Checked for:** every transition in the script appears in the edit, and clip boundaries don't jump.

### 4.5 Motion graphics and effects

Kinetic type, product callouts and labels, reveals, price or feature cards, and the end card, all made in Remotion and never by the video model.
- **Made from:** Remotion components styled by the chosen art style and the brand's palette and fonts.
- **Checked for:** text legible on a phone, inside the safe area, not colliding with other captions or the subject, and spelled exactly as in the script.

**Accept when:** each script lists the elements it uses, and the trace shows each element made and checked.

---

## 5. Order of the pipeline after this change

1. S0 intake, then S1 research, which now also picks `launchSubject`.
2. S2 angles, focused on why this launch matters to the viewer.
3. S3 concepts: idea, hook, launch moment, emotion, art style (via the matrix and brand check) and elements.
4. S4 selection, as now.
5. B1 script in full detail (2.2), then B2–B6 as in the B1–B6 spec, using the five elements in section 4.

---

## 6. Evals

Evals are needed for idea generation, scripts, style and image generation, and video generation. They let us tell whether a change to the harness made the videos better or worse. The rubric details below are a first proposal.

### 6.1 Fixed eval set

- A fixed set of briefs: the 4 starter briefs plus a few made-up launch briefs that cover a physical product, an app, a service, and food and drink.
- Each eval run uses fixed seeds so results can be compared before and after a change.
- Results go in `evals/results/<date>-<commit>.json` with scores per stage. A short report compares the run with the last one.

### 6.2 Idea and script evals

- **Ideas:** specific to the product (passes the logo-swap test), a hook that works in 2 seconds, a clear launch moment, an emotion and a style that fit the brand and product, and ideas within a run that differ from each other.
- **Scripts:** timings add up to 30–45 s, every element in 2.2 is filled in, dialogue lines are marked in-scene or VO, and nothing is left for production to decide.
- Judge ideas **in pairs** (which of two is better, and why) as well as with scores, because pairwise judgements are steadier.

### 6.3 Style and image evals

- Product fidelity against the reference sheet, style consistency across a storyboard, character positions matching the script, and no AI-made text or logos.
- Brand fit of the chosen style (3.3) is scored on its own.

### 6.4 Video evals

- Each clip matches its storyboard frames, characters keep their position and look across clips, clip boundaries join cleanly, the final video is 30–45 s, and few shots fell back to stills.
- The final review score is tracked per run. The first full Nike run (dev models, 1 video, 28 Nov) scored **2.6 / 5** with most shots falling back to stills. That's the baseline to beat.

### 6.5 Calibrating the judges

- Run the judges on a small set of real, well-known launch ads to check that they score them highly, and on weak or generic ads to check that they score them low. If a judge can't tell them apart, fix its rubric before trusting its scores.

**Accept when:** one command runs the eval set and writes per-stage scores, and two runs can be compared side by side.
