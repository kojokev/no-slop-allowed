# Spec: B1–B6 creative upgrades (branch steps)

**For:** the agent that built the first pass of the brief-to-video harness.
**Scope:** branch steps B1–B6 only (script, storyboard, animatic, production, edit, final review). Shared steps S0–S4 and portfolio steps P1–P3 keep their current design, except where a field below is passed into them.
**Goal:** make each branch creative and visually coherent, not only reliable, while staying inside the run budget.
**Priority:** build in the order given in §10. Each item has acceptance criteria. Anything marked **P2** is optional and gets cut first if time runs short.

---

## 0. Ground rules for this change

- Keep the existing architecture: each step is a function that writes JSON and media to the run folder, every Claude and fal call goes through the trace wrapper, and resume skips steps whose output validates.
- New artifacts are listed in §9. Each new step or sub-step writes a trace entry like any other.
- **Fully autonomous:** once the brief is given, the run finishes with 3 distinct videos (default N=3) and no person involved. The benchmark library (2.0) is just data committed to the repo before the run, the same as the format and style cards.
- No new human-in-the-loop points. Every new loop has the usual three exits (pass, round limit, out of time) and keeps the best attempt so far.
- Prompt templates in §8 are a starting point. Wording can change; the **fields and rules** cannot.
- Personas, the shot row fields and the prompt rules block live in data files (`cards/personas.md`, `cards/prompt-rules.md`), not in code.

### Global creative rules (apply to every generator and judge in B1–B6)

- No slow motion.
- Subjects are backlit or rim-lit, never front-lit.
- Every shot states what is in the background and whether it is in or out of focus.
- Natural micro-movement only. No exaggerated head bobbing or shoulder rolls.
- Video and image prompts never ask for text, captions, logos or watermarks. All type comes from Remotion.
- Video model audio is not used. Music, VO and SFX are generated separately.
- People and products are referred to by short visual descriptions in prompts, never by names or by tool and model names.
- Gore or liquid that could read as blood is described as "red liquid", never "blood".
- No real identifiable people. Personas are described by traits, never by real director names.
- The existing anti-slop list and logo-swap test still apply.

### Run-wide constraints for now (added 28 Nov)

These override the format cards and any other length or clip rules in this spec until they're lifted.

1. **Length: 30–45 seconds, every video.** Every video is a social ad, so B1 writes every script for 30–45 s whatever the format card says. A script outside 30–45 s fails the mechanical script check.
2. **Clip prompts of about 10–15 seconds.** B4 breaks the video into multi-shot clip prompts of about 10 or 15 s each, the same way we break down our own video prompts (see 4.1 and 8.3). Each clip's length is set by the maximum duration the routed video model supports: use 15 s clips where the model allows 15 s, otherwise 10 s, never longer than the model's limit. A 30–45 s video is therefore about 2–4 clips.
3. **Stitch the clips so the video flows.** Once the clips are generated, B5 joins them in script order into one continuous video. Each clip boundary should feel like a planned cut, not a jump: the last moment of one clip and the first moment of the next match in subject, position and action. The next clip's prompt describes where the previous clip ended.
4. **Character positions and consistency.** The script records where each character is in the frame (left, centre or right, and foreground or background) for every shot. That placement carries across clips unless the script deliberately moves them, and every clip prompt states it in FIXED POSITIONS (8.3). Every clip uses the same character reference sheets (3.1), so each character looks the same in every clip.

**Accept when:** a run's videos are all 30–45 s long; each video is built from 10–15 s clips no longer than the routed model's limit; the clips play back in order as one continuous video; and a character who starts on the left of frame is still on the left in the next clip unless the script moved them.

---

## 1. Budget

| Step | Current | With this spec | Change |
|---|---|---|---|
| B1 | 1.0 | 1.35 | treatment +0.25, hooks +0.1 |
| B2 (+P1) | 2.5 | 3.45 | ref sheets +0.6, hero frame +0.3, grid +0.05 |
| B3 | 0.5 | 0.5 | music moves here, runs in parallel |
| B4 | 4.0 | 3.8 | multi-shot −0.5, two takes +0.3 |
| B5 | 0.5 | 0.6 | two cuts by philosophy +0.1 |
| B6 | 1.0 | 1.0 | |
| **B1–B6** | **9.5** | **≈10.7** | |
| **Whole run** | **≈12** | **≈14.2** | still under the 15 min cap |

These are wall-clock estimates on a branch's critical path (branches run in parallel).

**The run clock must enforce the cap.** If the run falls behind, drop these items in this order: hero frame (use the best board frame as the style ref instead), two takes, ref sheet angles beyond front + 3/4, Cut B.

---

## 2. B1 · Script + shot list

### 2.0 Benchmark library (new: built before the hackathon run, used at B1, B2 and B6)

**Why:** gives the generators a bar to aim at and the judges something concrete to compare against, instead of "is this good?" in the abstract.

**Offline, built now (not at run time):** a research agent collects 30–50 standout short ads and brand films and writes one card for each in `cards/benchmarks/*.md`. Claude can't watch video, so each card is a written breakdown plus 4–6 keyframes:
- tags: `format · style · structure · tone · audio` (same values as §8 of the design doc) and category
- hook: what happens in the first 1–2 s and why it stops the scroll
- structure: beat by beat, with timings
- devices: the transferable techniques (e.g. "sound drops out right before the reveal", "product shown only as a silhouette until the end")
- craft notes: camera, light, edit rhythm, type
- why it works, in one line
- source URL (kept in the card for the trace only, never used in prompts)

**At run time (no web, ~0 extra time):**
- B1a: the treatment gets the 2–3 cards that best match the branch's format, style and structure, chosen by tag overlap. It may borrow **devices only**, never shots, lines, characters, music or branding. It records which device it borrowed in `treatment.json.borrowed_devices`.
- No two branches in a run get the same lead benchmark (supports diversity).
- B2 and B6 judges get the same cards plus one new criterion: `benchmark_bar` = "is this at least as strong as the benchmarks on hook and craft?" (2 = clearly weaker, 5 = would sit next to them).
- Hard fail: the output copies a benchmark's recognisable shot, line or concept (a judge checks this).

**Accept when:** the library has at least 3 cards for each format, and for each style where possible; every treatment lists `borrowed_devices`; the `benchmark_bar` score appears in B2 and B6 reviews.

**Optional live top-up (P2):** inside S1's existing budget, research may add 1–2 category ads as text-only cards for this brief. It's skipped if S1 is out of time.

### 2.1 Director's treatment (new sub-step B1a, before the script)

- One Claude call per branch. Input: sharpened concept, angle + dossier fact, format card, style card, the provocation drawn for this concept, and the branch persona (2.2).
- Output `treatment.json`:
  ```json
  {
    "core_image": "the single image this film is about",
    "motifs": ["2-3 visual or sound motifs that repeat"],
    "rhythm": "one phrase, e.g. stop-start like a shutter",
    "never_show": ["3 things, including category clichés from the dossier"],
    "opening_image": "...",
    "ending_image": "...",
    "light": "direction and quality, rim or back lit",
    "type_treatment": "kinetic | editorial | label | handwritten"
  }
  ```
- The script writer, the B2 prompts and every judge in B1–B6 receive the treatment.
- **Accept when:** every branch has a valid `treatment.json`; `never_show` items appear in that branch's negative prompts and judge hard-fails.

### 2.2 Director persona per branch

- `cards/personas.md` holds about 8 personas (starter deck in §8.7). Each one sets taste for pacing, framing, type and sound.
- Assign one persona per branch with the run seed. **No two branches in a run share a persona.** The persona choice is recorded in `selected.json` and in the trace.
- The persona is passed to: treatment, script, storyboard prompts, B5 rhythm and type choice, and the B2/B6 judges, which score `persona_fit`.
- **Accept when:** N branches get N different personas; re-running with a new seed changes the assignment; `persona_fit` shows up in the B2 and B6 scores.

### 2.3 Three hook variants

- The script call writes 3 hooks: visual surprise, question or tension, pattern-break. Each hook is the first 0–1.0 s and its shot row.
- A judge picks the winner for Cut A. The runner-up is stored as `alt_hook` and used for Cut B in B5 (6.2). The runner-up's shot also gets a storyboard frame in B2.
- **Accept when:** `script.json` has `hooks[3]`, `hook_pick` and `alt_hook`; the hook lands by 1.0 s (a mechanical check on the shot timings).

### 2.4 Shot row schema (replaces the current per-shot fields)

Every `ai_video` shot fills **all** of these fields. `code_scene` and `real_asset` shots fill the fields that apply.

```json
{
  "n": 3, "dur_s": 2.0, "method": "ai_video",
  "framing": "macro insert | close-up | mid | wide | OTS",
  "camera": "slow push-in | whip pan | locked-off | handheld drift | crash zoom | ...",
  "blocking": "product: centre, FOREGROUND, label facing camera | hand: enters frame-right",
  "acting": "emotion scaled to framing (eyes, breath, lips in close-ups; body language in wides)",
  "background": "what is behind",
  "focus": "background in focus | background soft",
  "light": "rim light from back-left, warm practical behind",
  "world_movement": "steam drifts, curtain moves, people pass out of focus",
  "sfx": "click of the cap, room tone",
  "overlay_text": null,
  "transition": "hard cut on beat 5",
  "location_id": "kitchen"
}
```

Script-level fields:
- `camera_rule`: one line that holds for the whole film, e.g. "window always frame-left" (180° rule).
- `fixed_positions`: where people and the product sit, and in what pose, so it stays the same across shots.

**Accept when:** the schema validates; the mechanical check fails any `ai_video` shot with an empty field; `camera_rule` and `fixed_positions` are present.

### 2.5 Sound map (written with the script)

- `script.json.sound_map`: `bpm`, `bars`, `hits[]` (timestamps for the build, drop and reveal) and per-shot SFX (already in the shot rows).
- Shot durations are snapped to the beat grid at script time (±1 frame).
- **Accept when:** the sum of shot durations equals the target length and each cut lands on a beat of the `bpm` grid.

### 2.6 Script judge additions

Add these criteria to the existing B1 judge: `treatment_fit`, `persona_fit`, `hook_by_1s`, `shot_rows_complete`.

**P2 · blind read:** one judge sees only the VO and on-screen text and must state the message and the brand. A second judge sees only the shot rows (watching on mute) and must say what happens. A wrong answer counts as a fix item.

---

## 3. B2 · Storyboard frames

### 3.1 Reference sheets first (new sub-step B2a)

- **Product sheet:** from the real product photos, generate a clean sheet on a neutral background with front, side, back, 3/4 and one macro detail. If there is only one usable photo, make front + 3/4. The judge checks it against the original photos (shape, colour, buttons, label) before anything else uses it.
- **Character sheet** (only if people appear): full body head to toe, face-on, plain neutral background, one per recurring person. It is used for identity only; prompts say that it is a front view for identity and does not set the facing in any shot.
- **Location plate:** one per `location_id`, empty and in the branch style.
- Cache sheets per brief, so branches that share a product reuse the product sheet.
- **Accept when:** `refs/product_sheet.png` exists, or the dossier says no usable photo and product-fidelity styles were already ruled out; every storyboard frame call passes the relevant sheets as image references.

### 3.2 Hero frame sets the look (new sub-step B2b)

- Generate the payoff shot first (3–4 options). The judge picks against the treatment, the style card and the persona.
- The hero frame is passed as the **style reference** to every other frame in the branch.
- P1 uses each branch's hero frame together with its contact sheet.
- **Accept when:** `board/hero.png` exists and every other frame call includes it as a reference.

### 3.3 Shot-size ladder (mechanical check, before the judge)

- At least 1 macro or insert, 1 wide and 1 mid.
- No three same-size shots in a row.
- The hook frame is not a wide.
- A failure here goes back to B1 as a fix to the shot rows (one round), then on to the judge.

### 3.4 Storyboard craft judge (replaces the current per-board criteria)

Criteria, 1–5 each, rubric in §8.4: `matches_row`, `product_fidelity`, `continuity` (180° rule, eyelines, fixed positions), `light` (one consistent direction, rim or back lit), `look` (matches the hero frame), `variety`, `persona_fit`.
Hard fails: garbled text, extra limbs, melted geometry, anything from `never_show`, a real identifiable person.

### 3.5 Storyboard grid per clip

- After frames are approved, compose one grid image per clip (see 4.1 for how clips are grouped). Panels read left to right, top to bottom, with no text burned in. The panel order and timings go into the clip's prompt, not onto the image.
- Output `board/clip_<k>_grid.png`.

---

## 4. B4 · Production

### 4.1 Multi-shot clips (replaces one clip per shot)

- Group consecutive `ai_video` shots that share a `location_id` into one clip: up to 6 shots, up to the model's maximum length (aim for 10–15 s).
- Each clip's references are: the storyboard grid (3.5), the product sheet, the relevant character sheets and the location plate. Use a video model that accepts several references. Pick it from fal's live catalog and record it in the routing table.
- The prompt is built **in code** from the shot rows using the template in §8.3.
- **Fallback ladder:** multi-shot clip, then the same clip with a rewritten prompt, then single-shot clips for just the failing shots on the alternate model, then the on-style still fallback (4.4).
- The clip judge samples frames **per shot segment** using the shot timings and checks each segment against its own storyboard frame.
- **Accept when:** a script with 5 consecutive same-location shots produces 1 clip, not 5; a failing segment can be replaced on its own without regenerating the whole clip.

### 4.2 Two takes on the hook and payoff

- Generate 2 takes of the hook shot (or the clip that contains it) and of the payoff shot. The clip judge picks one. All other shots get one take.
- Store the losing take as `alt_take`. The B6 fix menu can use it.

### 4.3 Prompt rules block

`cards/prompt-rules.md` is prepended or appended to every video prompt. It holds:
- the opening line ("Cinematic live action." or the style card's equivalent for 2D or 3D styles)
- a BLOCKING line per shot
- natural micro-movement
- a WORLD MOVEMENT section: clothing and hair react to each move, and background life moves on its own
- a skin realism line for any person: "visible pores, fine lines, stubble, small scars, blemishes, sweat sheen; no smoothing, no plastic or CG look"
- rim or back light, and the background focus for each shot
- no slow motion, no music, no on-screen text
- an AVOID list: lens flares, glowing particles, drone sweeps, warped product, extra fingers, morphing between shots

### 4.4 On-style fallback ladder

The still fallback depends on the branch's style card:

| Style | Fallback |
|---|---|
| cinematic, documentary | 2.5D parallax from a depth split of the still, with grain |
| illustrated_2d | layered paper-cut parallax in Remotion |
| product_studio | slow turntable or macro push on the real photo |
| ugc | handheld shake and a micro-zoom on the still |
| stylised_3d | slow orbit parallax |
| kinetic_type, ui_led | already code; no fallback needed |

### 4.5 Sound-design layer

- Generate per-shot SFX from the shot rows' `sfx` field, in parallel with the clips: product sounds, foley and room tone. Use fal or the configured audio provider.
- Output `audio/sfx_<n>.*`, mixed in B5.

---

## 5. B3 · Animatic

### 5.1 Music moves here from B4

- Generate the instrumental in B3, in parallel with the animatic render. Make **two variations** from the sound map (§8.6). Pick the one whose duration and tempo fit best, measured.
- Run beat detection on the chosen track and write `audio/beats.json`. B4 (clip durations) and B5 (cut points) both use the real beat grid, not the planned one.
- **Accept when:** `audio/music.*` and `audio/beats.json` exist before B4 starts, and B3's wall-clock time doesn't grow.

### 5.2 Animatic camera moves match the plan

Ken Burns and parallax moves follow each shot's `camera` field, so the fallback video is close to the final.

**P2 · pacing pass:** a judge reviews the animatic's timed contact sheet and can retime shots by ±0.5 s once, before any production spend.

---

## 6. B5 · Edit

### 6.1 Sound-led edit rules

- Cuts snap to `beats.json`.
- J and L cuts on VO.
- One beat of silence or a drop right before the reveal.
- SFX hits on product moments.
- Mix: music ducked under VO, SFX above the music bed, loudness normalised.

### 6.2 Two cuts with different approaches

- **Cut A:** the persona's rhythm and the winning hook.
- **Cut B:** `alt_hook`, the opposite rhythm (fast vs held) and, optionally, the middle beats reordered. Same clips.
- Cut B is the first thing dropped if the branch is behind.

### 6.3 Unifying grade

Match every clip to the hero frame (histogram match or a per-branch LUT) and apply one shared grain and vignette setting from the style card. Do this in ffmpeg before Remotion composites the cut, or as a Remotion layer.

### 6.4 Type treatment

The persona and treatment pick one Remotion type treatment (`kinetic | editorial | label | handwritten`), set in the brand font with the brand palette. Captions are styled per format card.

---

## 7. B6 · Final review

### 7.1 Rubric (replaces the current criteria; full text in §8.5)

`hook` (would the target viewer stop by 1 s), `remarkable_moment` (the judge **must name** the moment; if it can't, the score is 1), `message`, `brand` (including the logo-swap test), `craft`, `rhythm`, `persona_fit`, `format_fit`.

### 7.2 Fix menu

The one allowed fix must come from this list. Each fix maps to a code path that applies it automatically:
`swap_hook | trim_dead_frames | reorder_two_shots | retime_to_beat | use_alt_take | shorten_text | swap_shot_for_fallback`

**P2 · three-viewer panel:** score each cut as the target buyer, a cynical short-form editor and the brand manager. Average the scores, but any single score of 2 or less blocks that cut.

---

## 8. Templates

### 8.1 Director's treatment

```
You are the director of this one film. Persona: {{persona}}.
Concept: {{concept}}. Angle and proof: {{angle}} (fact: {{dossier_fact}}).
Format: {{format_card}}. Style: {{style_card}}. Provocation: {{provocation}}.

Write a treatment, max 150 words, then JSON:
- core_image: the single image this film is about
- motifs: 2-3 visual or sound motifs that repeat
- rhythm: one phrase for the pacing ("stop-start like a shutter")
- never_show: 3 things this film will not show (include the category cliches from the dossier)
- opening_image and ending_image
- light: direction and quality (subjects backlit or rim-lit, never front-lit)
- type_treatment: kinetic | editorial | label | handwritten

Rules: no drone sweeps, lens flares, glowing particles, stock smiles, holograms. No slow motion. No real identifiable people.
```

### 8.2 Shot row schema

See §2.4.

### 8.3 Multi-shot video prompt (built in code)

```
Cinematic live action. {{style_rules_one_line}}
@Image 1 is a {{n_panels}}-panel storyboard grid. Read panels left to right, top to bottom. Never render it as a grid.
@Image 2 is the product reference sheet: match shape, colour, buttons and proportions exactly. @Image 3 is the location plate.
CAMERA RULE: {{camera_rule}}. FIXED POSITIONS: {{fixed_positions}}.
GLOBAL STYLE: {{lens_and_texture}}. Subjects backlit or rim-lit, never front-lit. Visible pores, fine lines, small blemishes on any skin; no smoothing, no plastic or CG look.
WORLD MOVEMENT: clothing and hair react to every move; {{background_life}} moves on its own.

0-2s (Panel 1): BLOCKING: {{blocking}}. {{framing}}, {{camera}}. {{action_and_acting}}. Background: {{background}}, {{focus}}. SFX: {{sfx}}. (No music.)
2-4s (Panel 2): ...
... up to 6 shots

Natural micro-movement only. No slow motion. No on-screen text, captions, logos or watermarks. No music.
AVOID: lens flares, glowing particles, drone sweeps, warped product, extra fingers, morphing between shots.
```

### 8.4 Storyboard craft judge

```
You are a storyboard supervisor and DP. Score 1-5 with one-line reasons. 2 = a viewer would notice something wrong; 5 = a pro board artist would sign it off.
1. matches_row: each frame shows what its shot row says (framing, placement, facing)
2. product_fidelity: product matches the reference sheet (shape, colour, buttons, label orientation)
3. continuity: 180 degree rule holds, eyelines meet, fixed positions stay fixed
4. light: one consistent light direction; subjects rim or back lit
5. look: every frame shares the hero frame's palette, lens and texture
6. variety: shot sizes vary; hook frame is not a wide
7. persona_fit: it feels like {{persona}} made it
hard_fails: garbled text, extra limbs, melted geometry, cliche from never_show, real identifiable person
fixes: per shot, specific ("frame 4: open on the macro of the dial, not the wide")
```

### 8.5 Final review rubric

```
You are judging a finished short ad for {{brand}}. Score 1-5, one line each.
1. hook: would the target viewer ({{audience}}) stop scrolling by 1 s?
2. remarkable_moment: name the one moment someone would describe to a friend. If none, score 1.
3. message: one clear message, matches the angle
4. brand: brand is present and correct; passes the logo-swap test
5. craft: continuity, eyelines, product correctness, no artifacts, type is clean
6. rhythm: cuts land on beats, nothing drags, ending lands
7. persona_fit and format_fit
Pick the better cut. You may order ONE fix from this list only:
swap_hook | trim_dead_frames | reorder_two_shots | retime_to_beat | use_alt_take | shorten_text | swap_shot_for_fallback
```

### 8.6 Music, two variations

```
Variation A: Instrumental, {{genre_a}}, {{bpm}} BPM, {{length_s}} seconds. Opens sparse for the hook, builds from {{build_s}}s, hard drop at {{drop_s}}s on the reveal, resolves cleanly on the end card. Instruments: {{instruments_a}}. No vocals, no lyrics.
Variation B: Instrumental, {{genre_b}}, same tempo and hit points, contrasting texture: {{instruments_b}}. No vocals, no lyrics.
Each under 500 characters.
```

### 8.7 Persona deck (starter, `cards/personas.md`)

1. **Deadpan observer:** locked-off frames, long holds, humour from timing, one cut where you'd expect three.
2. **Macro obsessive:** everything happens in extreme close-up, the texture and sound of materials, the scale is revealed at the end.
3. **Music-video editor:** cuts on every beat, bold colour blocks, hard type slams, energy over explanation.
4. **Quiet documentarian:** natural light, observational handheld, small human gestures, honest sound.
5. **Graphic designer:** flat compositions, symmetry, the product as a shape, type is half the frame.
6. **Genre parodist:** borrows a genre (nature doc, heist, cooking show) and plays it completely straight.
7. **Warm storyteller:** one character, one small problem, one quiet payoff, emotional close-ups.
8. **Kinetic minimalist:** one colour plus black, motion graphics carry the idea, live action used once.

---

## 9. New and changed artifacts per branch

```
branches/<n>-<slug>/
  treatment.json            NEW (B1a)
  script.json               CHANGED: hooks[3], hook_pick, alt_hook, camera_rule, fixed_positions, sound_map, new shot row fields
  refs/product_sheet.png    NEW (B2a; may be shared per brief)
  refs/char_<id>.png        NEW (B2a, if people)
  refs/loc_<id>.png         NEW (B2a)
  board/hero.png            NEW (B2b)
  board/clip_<k>_grid.png   NEW (B2)
  audio/music.*  audio/beats.json  audio/sfx_<n>.*   MOVED / NEW (B3, B4)
  clips/clip_<k>.mp4  clips/<shot>_alt.mp4           CHANGED (B4)
  cut_a.mp4  cut_b.mp4  review.json  final.mp4
selected.json               CHANGED: persona per branch
```

The trace gets entries for each new sub-step: `B1a.treatment`, `B1.hooks`, `B2a.refs`, `B2b.hero`, `B2.grid`, `B3.music`, `B3.beats`, `B4.clip_k`, `B4.take`, `B4.sfx`, `B5.grade`, `B6.fix`.

## 10. Build order

1. Shot row schema (2.4) and the prompt rules block (4.3): no extra time or cost, and the biggest quality gain.
   - In parallel, the research agent builds the benchmark library (2.0). It doesn't block the pipeline.
2. Persona deck and assignment (2.2), plus the treatment (2.1).
3. Reference sheets (3.1) and the hero frame (3.2).
4. Multi-shot clips from grids (3.5, 4.1) with the fallback ladder (4.1, 4.4).
5. Music in B3 with beat detection (5.1), the sound-led edit (6.1) and SFX (4.5).
6. Hook variants (2.3) and two cuts (6.2).
7. The new judge rubrics (3.4, 7.1) and the fix menu (7.2).
8. Two takes (4.2), the grade (6.3) and the type treatment (6.4).
9. P2 items: blind read, pacing pass, three-viewer panel.

After each item, run one starter brief at N=3 and check the run time against §1.

## 11. Definition of done

- On all 4 starter briefs at N=3: every branch has a treatment, a distinct persona, ref sheets, a hero frame, grids and the new shot rows, and the trace shows each new sub-step.
- The whole run is ≤15 min on the hidden-brief rehearsal (2 briefs in parallel). With the drop order in §1, it still delivers N videos when it falls behind.
- Clip count is below shot count on any script with consecutive same-location shots.
- B6 `review.json` names a `remarkable_moment` for every final, or records why the cut failed that criterion.
- Running the same brief twice with different seeds gives different personas and treatments for the branches.
