# Spec: concepts (S3) — native dialogue, judge rubric and evals

**For:** the agent building the brief-to-video harness.
**Direction (Kev, 28 Nov):** the harness makes story-based ads, 30–45 s. We don't need lip-sync: the video models have native audio and dialogue in sync, as long as we prompt the lines and add voice styles. The concept stage needs evals.
**Builds on:** `docs/story-angles-research-spec.md` (story seeds, PR #5) and `docs/production-prompting-music-spec.md` (dialogue first, PR #6).

---

## 1. Dialogue is allowed: remove the lip-sync rules

Dialogue is spoken by the characters inside the generated clips, using the video model's native audio. The clip prompt carries each line word for word with the character's voice style (PR #6, section 2.4). No separate lip-sync step.

Remove every rule that blocks on-screen dialogue:

| Where | Change |
|---|---|
| `src/judges/rubrics.ts`, concept `hardFails` | remove `needs_lipsync` |
| `src/judges/rubrics.ts`, concept `makeability` | drop "Needs lip-sync" from the 2-point description |
| `src/prompts/concepts.ts` | drop "no lip-synced dialogue"; say dialogue is spoken in-clip with a voice style per character |
| `cards/styles/ugc.md` `risks` | drop "talking-to-camera needs lip-sync (off by default)" |
| design spec §2 and §10 (anti-goals, ugc row) | drop "lip-synced talking presenters off by default" and "no talking to camera by default" |

Dialogue still has to be makeable: short lines (a line fits inside its shot), a voice style for each speaking character, and the speech-to-text check in production (PR #6, section 1).

**Accept when:** a concept with on-screen dialogue passes the concept judge, and no prompt or card in the repo still forbids lip-synced or on-camera dialogue.

## 2. Concept judge rubric (in-run, scored 1–5)

Keep the current criteria (hook, specificity, surprise, format fit, makeability) and add:

- **faithful to its story seed:** keeps the angle's featured product, character, turn, payoff emotion and evidence. Changing any of them is a **hard fail**.
- **story told well:** a clear setup, turn and payoff in about 3 beats, mostly through action.
- **product essential:** the product causes the turn. If the story still works without it, that's a **hard fail**.
- **emotion lands:** the planned beats would actually produce the chosen emotion.
- **fits 30–45 s:** short setup, one turn.
- **style fit:** the art style, format and tone suit the brand, the product and the emotion.
- **dialogue works:** where there's dialogue, every line is short, sounds like a real person, and moves the story. Each speaking character has a voice style.
- **clichés:** any category cliché used drives the emotion, with the one-line reason (PR #5, section 7).

Hard fails: the shared ones (logo swap, anti-slop, real person, factual error), `needs_text_in_footage`, `needs_missing_asset`, plus the two above. Not `needs_lipsync`.

## 3. Offline evals for the concept stage

These tell us whether a change to S3 made concepts better or worse. They run outside a normal run, with one command (`npm run eval -- concepts`).

### 3.1 Fixed eval set

- The 4 starter briefs plus at least 4 more covering a physical product, an app, a service, and food or drink.
- Fixed seeds, and the dossier and angles cached from one reference run, so only S3 changes between comparisons.
- Results written to `evals/results/concepts-<date>-<commit>.json`.

### 3.2 What's measured

| Eval | How | Target |
|---|---|---|
| **Pairwise win rate** | For each brief, compare the old version's top concepts against the new version's, in pairs, with a judge on a different model from the one that wrote them. | new version wins more than half |
| **Rubric scores** | Mean of each criterion in section 2 across the set. | no criterion drops |
| **Variety** | Across one brief's concepts, count pairs that share a story shape, character type, turn or style. | lower is better |
| **Seed faithfulness** | Share of concepts that changed their angle's story. | 0 |
| **Makeability vs reality** | After full runs, the share of concepts the judge called makeable whose shots actually got made rather than falling back to stills. The first Nike run fell back on most shots. | rises over time |
| **Judge calibration** | Describe a few real, well-known story ads as concepts, plus some bland generic ones. The judge must score the real ones clearly higher. | if it can't tell them apart, fix the rubric before trusting it |

### 3.3 Report

Each eval run prints a short table: the win rate against the last run, each rubric criterion's mean and change, variety, faithfulness, and the calibration gap. A change to S3 prompts or rubrics ships only if the win rate is above 50% and no criterion drops.
