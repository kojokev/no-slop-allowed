# Spec: minimum research and better angles (S1 + S2)

**For:** the agent building the brief-to-video harness.
**Scope:** S1 Research and S2 Angles only. Other steps are unchanged, except that they read the new `focus` field below.
**Why:** in the first full Nike run (28 Nov) the product-facts research call failed, so every angle leaned on user quotes alone, and the 3 angles kept were really one truth ("the shoe is so comfortable you forget it"). Concepts in S3 can only be as varied and as specific as the angles they're built on.

---

## 1. S1 · Focus on one product or service

- When the brand offers many products or services (Nike, a café chain, a software suite), S1 **picks one** to focus on before doing the detailed research: one product, or one service.
- Pick the one the brief names. If the brief doesn't name one, pick the one the site features most prominently.
- Record it in `dossier.json` as `focus: { kind: "product" | "service", name, why }`, and write the choice in the trace.
- All product research, asset labelling and later steps are about the focus, not the whole brand. Brand-level facts (palette, fonts, tone, tagline) still come from the brand.

**Accept when:** a brand brief like Nike produces a dossier about one named product, with `focus` set and the reason in the trace.

## 2. S1 · Strict minimum research

Research must reach a minimum before the run continues. The minimum for the focus:

| Slot | Minimum |
|---|---|
| What it is | one specific sentence about the focus |
| Concrete facts | at least 5 features or specs, and at least 2 numbers (sizes, prices, counts, specs) |
| Distinctive | at least 2 things that set it apart physically or functionally |
| Audience | who it's for, and at least 3 moments it shows up in their life |
| Real voices | at least 3 real quotes, each with a source URL |
| Brand | palette (3+ colours), tone words, and at least 1 copy sample |
| Category clichés | at least 4 |

Rules:
- After the first pass, check every slot against the table. **Redo only the calls whose slots fall short**, with the shortfall named in the prompt ("you returned 2 numbers; find at least 2 more"). Allow up to 2 redo rounds, inside the research time budget.
- If the product-facts call itself fails (an error, not a short answer), retry it. That call is never skipped.
- If a slot is still short after the redos, record it in `gaps` and continue. Later steps must not invent facts to fill a gap.
- S2 never starts from a dossier with no product facts. If the product-facts slot is still empty after all retries, the run falls back to the brief's own description as the only product fact and marks the trace `research: below minimum`.

**Accept when:** a run where the first product-facts call fails still reaches S2 with at least 5 product facts, and the trace shows the redo.

## 3. S2 · Draft 10 angles of different kinds

- Draft **10** angles instead of 5 (`config.loops.anglesGenerated: 10`).
- Each angle has a `type`, and the 10 drafts must cover all five types, two of each:
  - **tension:** a problem or friction the product resolves
  - **ritual:** a routine or habit the product lives inside
  - **contrast:** before and after, or this product versus the usual way
  - **insider:** a detail only real users or fans notice
  - **cultural:** what it means in the wider culture, or why it matters now
- Each angle's `evidence` must include **at least one concrete product fact** from the dossier, not only a user quote.

## 4. S2 · Fixed emotion list

Each angle's `emotion` is one value from a fixed list, not free text:

`excitement`, `desire`, `trust`, `calm`, `humour`, `pride`, `curiosity`, `belonging`, `nostalgia`, `relief`

The list lives in config so it can be edited. S3 concepts carry the emotion forward from their angle.

## 5. S2 · Judge better

- **Different model:** the judge must be a different model from the one that drafted the angles. The config already has a separate `models.llm.judge`, so keep it different from `main`.
- **Scores and pairs:** keep the current rubric scores (specificity, truth, resonance). Also run a **pairwise** pass: for the top 6 by score, compare them in pairs ("which of these two would make the better film, and why") and rank by wins.
- **Clichés are flagged, not banned:** if an angle uses one of the dossier's `categoryCliches`, the judge names the cliché it matched. A cliché can stay when it really drives the angle's emotion; the judge says how in one line. If it's there only because it's the obvious choice, the angle fails and can't be kept.
- **No repeats in what's kept:** after ranking, keep the best 3–5 angles, but reject any whose truth is the same as an angle already kept, even if it's worded differently. Each kept angle should also be a different type where possible.

**Accept when:** on the Nike brief, the kept angles are of at least 3 different types, none repeats another's truth, and the trace shows the pairwise ranking and every cliché flag with the judge's keep-or-fail reason.

## 6. Config and trace

- New config values: `loops.anglesGenerated: 10`, `loops.researchRedoRounds: 2`, `angles.types`, `angles.emotions`, `angles.pairwiseTop: 6`, and the minimums table in section 2.
- Trace entries for S1 show the focus choice, the slot check after each round and any redo prompts. Trace entries for S2 show each angle's type and emotion, the rubric scores, the pairwise wins, the cliché flags with their keep-or-fail reasons, and the repeat rejections.
