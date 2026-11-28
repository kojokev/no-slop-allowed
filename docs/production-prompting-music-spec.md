# Spec: production — dialogue vs voiceover, cinematic prompting, music models (B4)

**For:** the agent building the brief-to-video harness.
**Direction (Kev, 28 Nov):** voiceover only when it's needed; if the story already has dialogue, use the dialogue. Add Kev's cinematic prompting style to the harness. Pick the fal music models we use to generate music.
**Scope:** B4 Production, plus the prompt data in `cards/prompt-rules.md` that B2 and B4 already read. Where this disagrees with `docs/B1-B6-creative-upgrades-spec.md`, this spec wins.

---

## 1. Dialogue first, voiceover only when needed

The script (B1) decides the sound of each story:

| Story has… | Production does |
|---|---|
| dialogue between characters | the lines are spoken **in the clips**. No voiceover. |
| no dialogue, and the pictures tell the story | no voiceover. Music and SFX only. |
| no dialogue, and a line is needed to land the turn or the end | a short voiceover, only for those lines |

Rules:
- B1 marks every spoken line as `dialogue` (a character says it on screen) or `vo`. The script judge fails a voiceover line that just describes what we can already see.
- **Dialogue** goes into the clip prompt word for word, with the speaking character's fixed voice description (section 2.4). The clip's own dialogue audio is kept for those lines. This overrides "video model audio is not used" in the B1–B6 spec, for dialogue only; any music the video model adds is still removed.
- Each dialogue clip goes through the existing speech-to-text check: the words heard must match the script (the same word-error limit as voiceover). A clip that fails is retried once, then the line falls back to a voiceover of the same words.
- Voiceover keeps the current TTS + speech-to-text check. It's generated only for lines marked `vo`.
- Captions come from whichever audio carries the words: the clip's dialogue track or the voiceover.

**Accept when:** a story with dialogue produces no voiceover file, its lines are heard in the clips, and the trace shows the dialogue check; a story with no spoken lines produces neither.

---

## 2. Cinematic prompting style

These rules go into `cards/prompt-rules.md` (data, not code) and are applied to every video clip prompt, and to image prompts where marked. They extend what's already there.

### 2.1 Opening and closing

- Live-action styles open with **"Cinematic live action, volumetric lighting."** (other styles keep their own opening from the card).
- Every shot block ends with **"(No music.)"**, and every clip prompt ends with **"NO MUSIC. NATURAL AMBIENT SOUNDS ONLY."**
- No narration in a video prompt. Only what's seen, the dialogue and the sound.

### 2.2 Clip structure (multi-shot, up to 6 shots)

```
Cinematic live action, volumetric lighting.
[references line: the storyboard grid and reference sheets are for identity and location only]
GLOBAL: {lens and format}, {grain/texture}, {camera feel}, hard cuts between shots, never interpolate between shots, same faces and wardrobe throughout. Rich clear colour grade, readable lighting, not murky.
SCREEN DIRECTION LOCK: {only when two characters face each other: who is frame left, who is frame right, and that it never flips}

SHOT 01 | {shot type} {lens}, {angle}
CAMERA: {framing}, {camera move or locked off}
BLOCKING: {who is where: left / centre / right of frame, foreground / background; facing camera or over-the-shoulder}
ACTION: {what happens, with the acting and emotion}
DIALOGUE: {character descriptor} ({fixed voice description}): "{line, word for word}"
BACKGROUND: {what's behind them}, {in or out of focus}
SFX: {sounds in this shot}
TRANSITION: {cut type into the next shot}
(No music.)

SHOT 02 | ...

WORLD MOVEMENT: clothing and hair move naturally with every move; {background life} moves on its own.
SOUND: {ambience and SFX across the clip}. NO MUSIC. NATURAL AMBIENT SOUNDS ONLY.
AVOID: {avoid list}
```

- Up to **6 shots per clip**, inside the clip length the video model allows (10–15 s).
- **CAMERA and BLOCKING come first** in every shot, before the action.

### 2.3 Rules for every shot

- **Placement:** every character's position in frame (left, centre, right; foreground or background) and which way they face. Positions carry across shots and clips unless the script moves them.
- **No two-shots:** use singles, over-the-shoulders and back shots.
- **Acting:** strong, specific acting and emotion, with natural micro-movement only. Never shoulder rolls or exaggerated head bobbing.
- **Lighting:** characters are backlit or rim-lit, never front-lit (live-action styles).
- **Skin:** "visible pores, fine lines, stubble, small scars, blemishes, sweat sheen; no smoothing, no plastic or CG look".
- **Background:** every shot says what's in the background and whether it's in or out of focus.
- **Never slow motion.**
- **Gore** or anything that could read as blood is written as "red liquid".
- **No real brand logos**, badges or emblems in any image or video prompt. Products and clothing are described as generic and unbadged; the real logo only ever appears in the Remotion end card.

### 2.4 Characters

- Characters are named in prompts only by a **short visible descriptor** ("the woman with the yellow raincoat"), used the same way in every shot and clip. Never by name, and never as "Image 1" or "Image 2".
- Each character has a **fixed voice description** ("warm, low, slightly tired, London accent") that's repeated with every one of their lines.

### 2.5 Two prompt variations per clip

- Write **two variations** of every clip prompt. Variation 2 keeps the content and changes the camera: lens, angle or move.
- Variation 1 is the first attempt. Variation 2 is the retry and the second take for the hook and payoff clips (B1–B6 spec 4.2).

### 2.6 References

- Clips use the storyboard grid for the clip as a reference. When a grid comes from blocking (coloured blocks standing in for characters), the prompt includes a **colour key** mapping each colour to its character descriptor, plus "Colours identify performers only. Preserve reference appearance. No duplicate or replacement characters."

### 2.7 Image prompt style (storyboard frames and reference sheets)

Live-action image prompts follow:

`Live action theatrical {shot description} film frame, {world line}, ARRI ALEXA 35, Cooke S8/i, fine grain, rich colour, 50mm`

The same placement, lighting, skin, background-focus and no-logo rules apply.

**Accept when:** a generated clip prompt in the trace has the opening, a GLOBAL line, CAMERA and BLOCKING first in every shot, a background/focus line, SFX, a transition, "(No music.)" per shot, the WORLD MOVEMENT and AVOID sections, character descriptors instead of names, and two variations.

---

## 3. Music models on fal

Music is a separate **instrumental** generation. The music prompt is up to 500 characters, matched to the video's runtime (30–45 s), and written in **two variations**. Variation 1 is generated first; variation 2 is the retry, and the second take if time allows.

Models checked in fal's catalog on 28 Nov, with fal's listed prices:

| Role | Endpoint | Price on fal | Why |
|---|---|---|---|
| **Primary** (current) | `elevenlabs/music/v2.5` | $0.60 per minute | already wired in; instrumental flag and length control |
| **Alternate** | `sonilo/v1.1/text-to-music` | $0.0025 per second | exact duration control; licensed, commercial-use-safe |
| **Second alternate** | `fal-ai/stable-audio-3/medium/text-to-audio` | $0.038 per track | trained on licensed data; cheap enough to try several takes |
| Worth testing | `google/lyria-3.5` | $0.10 per generation | Google's latest music model |
| Worth testing | `mureka/v9.5/generate/instrumental` | $0.005 per unit | instrumental-only, several variations per call |

Rules:
- Music runs primary → alternate → second alternate, like clips. Each one is put in `config/harness.json` under `models.music` so it can be swapped without code changes.
- Generate a little longer than the video (runtime + 1–2 s) and trim with a fade in the edit.
- Song models with vocals (MiniMax Music, Mureka song, ACE-Step) are not used for ad beds unless a script asks for a song.
- The builder confirms each alternate's input schema and maximum length on fal before wiring it in (fal's queue OpenAPI for the endpoint, as in the config comment).

**Accept when:** music comes from the configured primary, a forced failure of the primary falls through to the alternate, and the trace shows both music prompt variations and which one was used.
