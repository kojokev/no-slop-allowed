# Spec: research minimums and story angles (S1, S2, handoff to S3)

**For:** the agent building the brief-to-video harness.
**Direction (Kev, 28 Nov):** the harness makes **story-based ads**. We find different angles to tell a story that sells the product or service. Angles must be varied so we get different stories, and every story fits a **30–45 second** ad.
**Scope:** S1 Research (minimums), S2 Angles, and the handoff into S3 Concepts. This one spec replaces the earlier angles/research spec (PR #3) and story angles spec (PR #4).
**Why:** in the first full Nike run (28 Nov) the product-facts research call failed, so every angle leaned on user quotes alone, and the 3 angles kept were really one truth ("the shoe is so comfortable you forget it").

---

## 1. S1 · Research the company, then each story features one product or service

- S1 researches the **company as a whole**, as the harness does now (commit 04c448c): what it is, its range, who it serves, how it looks, sounds and is talked about.
- If the company has many products or services, the research also lists its **range** in `dossier.json` as `range: [{ kind: "product" | "service", name, facts }]`, with the main facts for each item.
- Each story angle (section 3) **features one product or one service** from that range. Different angles can feature different items. The story is about one thing the viewer could buy or use, not the whole brand.

## 2. S1 · Strict minimum research

Research must reach a minimum before the run continues:

| Slot | Minimum |
|---|---|
| What it is | one specific sentence about the company |
| Concrete facts | at least 5 features or specs, and at least 2 numbers (sizes, prices, counts, specs), across the range |
| Distinctive | at least 2 things that set it apart physically or functionally |
| Audience | who it's for, and at least 3 moments it shows up in their life |
| Real voices | at least 3 real quotes, each with a source URL |
| Brand | palette (3+ colours), tone words, and at least 1 copy sample |
| Category clichés | at least 4 |

Rules:
- After the first pass, check every slot against the table. **Redo only the calls whose slots fall short**, with the shortfall named in the prompt ("you returned 2 numbers; find at least 2 more"). Allow up to 2 redo rounds, inside the research time budget.
- If the product-facts call itself fails (an error, not a short answer), retry it. That call is never skipped.
- If a slot is still short after the redos, record it in `gaps` and continue. Later steps must not invent facts to fill a gap.
- S2 never starts from a dossier with no product facts. If that slot is still empty after all retries, the brief's own description becomes the only product fact and the trace is marked `research: below minimum`.

**Accept when:** a run where the first product-facts call fails still reaches S2 with at least 5 product facts, and the trace shows the redo.

## 3. S2 · An angle is a story seed

An angle is a small story the product or service is essential to. Each angle has:

| Field | What it holds |
|---|---|
| `features` | the one product or service from the range this story is about |
| `character` | one specific main character, specific enough to cast ("a hairdresser at hour 11 of a 12-hour shift", not "busy professionals") |
| `want` | what they're after in this moment |
| `obstacle` | what's in their way: the tension of the story |
| `turn` | the moment the product or service changes things, and how |
| `payoff` | the end state, and the one emotion it lands on (section 6) |
| `shape` | the story shape (section 4) |
| `setting` | where and when it happens, taken from research's audience moments |
| `evidence` | at least one real product fact and, where possible, one real user quote it rests on |
| `productRole` | what the product visibly does at the turn, and which real features show it |
| `proofPoints` | 1–2 concrete details from research the film should show or say (a number, a feature, a user's own words) |
| `cliches` | any category cliché it uses, and the one-line reason it's kept (section 7) |

## 4. Story shapes

Draft across these shapes so the stories differ in shape, not just in topic:

- **problem → solution:** a real friction, resolved by the product
- **transformation:** before and after, in the character or their world
- **underdog:** someone small takes on something bigger, and the product tips it
- **discovery:** the character finds out something about the product, or about themselves through it
- **relationship:** a moment between two people that the product makes possible
- **day in the life:** one ordinary day with one telling moment
- **twist or reveal:** the story isn't what it first looks like
- **mini-genre:** a heist, a romance, a horror parody, a sports drama, played straight at small scale

The list lives in config so it can be edited.

## 5. Varied angles, so we get different stories

- Draft **10** story angles, covering at least 6 different shapes.
- The angles kept for one run must be different stories. Reject any kept angle that shares another's:
  - **shape**, or
  - **character type** (two "someone on their feet all day" stories count as the same), or
  - **turn** (the product changes things in the same way).
- Keep 3–5 angles, at least 3 of them with different shapes. If too few survive, draft again with the used shapes, characters and turns listed as off-limits.
- Every concept built later carries its angle's id, so S4 can see when two concepts are the same story told in different styles and keep only one.

**Accept when:** on the Nike brief, the kept angles have different shapes, different main characters and different turns, and the trace shows any repeats rejected and why.

## 6. Fixed emotion list

Each angle's payoff emotion is one value from a fixed list, not free text:

`excitement`, `desire`, `trust`, `calm`, `humour`, `pride`, `curiosity`, `belonging`, `nostalgia`, `relief`

The list lives in config so it can be edited. Concepts carry the emotion forward from their angle.

## 7. Clichés are flagged, not banned

If an angle uses one of the dossier's `categoryCliches`, the judge names the cliché it matched. A cliché can stay when it really drives the angle's emotion; the judge says how in one line. If it's there only because it's the obvious choice, the angle fails and can't be kept.

## 8. Every story fits 30–45 seconds

- One main character (a second is allowed for relationship stories), one or two locations, and **one clear turn**.
- Tellable in about 3 beats (setup, turn, payoff) mostly through action, with little narration.
- The judge rejects a story that needs more than about 10 seconds to set up, has more than one turn, or needs explaining in voiceover to make sense.
- The run-wide rule still holds: every final video is 30–45 seconds.

## 9. Judging story angles

- **Different model:** the judge must be a different model from the one that drafted the angles. The config already has a separate `models.llm.judge`; keep it different from `main`.
- **Scores:** each angle is scored 1–5 on:
  - **stakes:** do we care what happens to this character?
  - **turn:** is there one clear moment where things change?
  - **product essential:** remove the product and the story breaks. If the story still works without it, that's a hard fail (the story version of the logo-swap test).
  - **payoff:** does the ending land the chosen emotion?
  - **specificity:** only this product could be in this story.
  - **truth:** the turn and proof points are backed by research.
  - **fits 30–45 s:** section 8.
- **Pairs:** then a pairwise round on the top 6: "which of these two would make the better 30–45 second film, and why", ranked by wins.

## 10. What S3 receives, and what it decides

S3 receives each kept story seed in full (section 3), plus the brand's tone words and copy samples and the list of usable real product photos and assets.

The angle fixes **what the story is**. S3 decides **how to tell it**:

- the hook (first 2 seconds)
- the art style and format
- the tone (playful, earnest, deadpan, epic, intimate)
- voiceover, dialogue, or neither
- the beat structure and timing within 30–45 s

S3 writes several ways to tell each story seed. It may not change the featured product, the character, the turn, the payoff emotion or the evidence. If it does, the concept fails the concept judge.

**Accept when:** every concept in `concepts.json` carries its `angleId`, and its featured product, character, turn and payoff match that angle.

## 11. Config and trace

- New config: `loops.researchRedoRounds: 2`, the research minimums table (section 2), `angles.shapes`, `angles.emotions`, `loops.anglesGenerated: 10`, `angles.minShapes: 6`, `angles.kept: [3, 5]`, `angles.pairwiseTop: 6`.
- Trace for S1: the range found, the slot check after each round, and any redo prompts.
- Trace for S2: each draft's featured product, shape, character and turn; judge scores and pairwise wins; cliché flags with their keep-or-fail reasons; repeat rejections with the field that matched; the redraft prompt if one ran.
