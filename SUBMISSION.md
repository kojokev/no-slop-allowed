# Submission

Fill this in before the submission deadline and submit your fork link through the hackathon portal.

## Team

- **Team name**:
- **Members**:
- **Hidden brief(s) run**:

## How it works

**Slop happens when nobody makes the decisions.** This harness makes the decisions a good creative team makes, makes them differently every run, and checks every expensive step before paying for the next one. It is fully autonomous: one brief in, **N ranked, deliberately different videos** out, plus `traces.json`.

```
brief.md (+ --count N)
  SHARED     intake → research (site + web voices + labelled product photos)
             → 5 angles, judged → concept pool (~2N+2, seeded across format × style slots,
             3-persona judge panel) → pick N for quality AND difference
  N BRANCHES (parallel)  script ⟲ judge → storyboard frames ⟲ frame + board judges
             → cross-storyboard "do two look alike?" check → animatic (safety net)
             → clips ⟲ video judge (retry → alternate model → animated still)
             + instrumental music + voiceover ⟲ STT check → captions
             → two cuts → final review (Gemini watches, Claude reads frames) → one edit pass
  PORTFOLIO  rank → top pick → videos/, traces.json, history (so the next run differs)
```

- **Quality**: storyboard-first, so problems are fixed as cheap stills before any video is generated. Real product photos are the reference for every product shot, all type is rendered in code (Remotion), and every judge scores against a written rubric. One hard test applies everywhere: if a competitor's logo would still work on it, it fails.
- **Diversity**: concepts are generated into seeded format × style slots (5 formats, 8 styles, as cards in `cards/`). Selection weights quality and difference 50/50, with a quality floor. A provocation deck pushes ideas off the obvious path, and a cross-storyboard check catches lookalikes. Per-brief history steers later runs away from earlier ones.
- **Reliability**: every loop has a pass threshold, a round limit and a clock budget, and keeps the best attempt so far. Every step has a fallback, down to a kinetic-type video if a branch fails outright, so a run always delivers N videos. Every step is persisted, so `--resume` continues a run.
- **Models**: everything runs through fal with one key. Claude Opus 5.5 (via fal's OpenRouter router) writes and judges, Gemini watches video, Seedream / Nano Banana make stills, Kling / Gemini Omni Flash make clips, and ElevenLabs makes music, voiceover and transcription. All models and every tunable live in `config/harness.json`.

Design: `docs/superpowers/specs/2026-11-28-brief-to-video-design.md` · Plan: `docs/superpowers/plans/2026-11-28-brief-to-video-harness.md`

## How to run

```bash
brew install ffmpeg
npm install
echo "FAL_KEY=..." > .env
npm run doctor                                   # checks ffmpeg, key, fal, Remotion browser

npm run make -- briefs/01-ep-133.md              # N = 3 (config run.defaultCount)
npm run make -- hidden/*.md --count 3            # several briefs in parallel
npm run make -- briefs/02-nike.md --dev          # cheap models for testing
npm run make -- briefs/02-nike.md --config my.json   # override any tunable
npm run make -- --resume outputs/<brief>/<run-id>

npm run ui                                       # live dashboard at http://localhost:4173
```

Outputs: `outputs/<brief>/<run-id>/videos/01-….mp4` (rank order; the top pick is marked in `summary.json`), `traces.json`, plus per-branch `storyboard.png`, `animatic.mp4` and `script.json`.

Required environment variables (names only, no keys):
- `FAL_KEY`

## Outputs

Include the final video (repo path or public link) and `traces.json` path for each hidden brief:

| Brief | Final video | Trace |
|---|---|---|
| Hidden brief 1 | | |
| Hidden brief 2 | | |

## Notes for judges

Anything worth flagging about what worked, what broke or what you would build next.
