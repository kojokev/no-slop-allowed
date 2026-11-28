# Spec: story angles (S2) and what they feed to concepts (S3)

**For:** the agent building the brief-to-video harness.
**Direction (Kev, 28 Nov):** the harness makes **story-based ads**. We find different angles to tell a story that sells the product or service. Angles must be varied so we get different stories, and every story fits a **30–45 second** ad.
**Scope:** S2 Angles and the handoff into S3 Concepts. Where this disagrees with the angle sections of `docs/angles-research-spec.md` (PR #3), this spec wins; that spec's research rules still apply.

---

## 1. An angle is a story seed

An angle is no longer a single true fact. It's a small story the product or service is essential to. Each angle has:

| Field | What it holds |
|---|---|
| `character` | one specific main character, specific enough to cast ("a hairdresser at hour 11 of a 12-hour shift", not "busy professionals") |
| `want` | what they're after in this moment |
| `obstacle` | what's in their way: the tension of the story |
| `turn` | the moment the product or service changes things, and how |
| `payoff` | the end state, and the one emotion it lands on (from the fixed emotion list) |
| `shape` | the story shape (section 2) |
| `setting` | where and when it happens, taken from research's audience moments |
| `evidence` | at least one real product fact and, where possible, one real user quote it rests on |
| `productRole` | what the product visibly does at the turn, and which real features show it |
| `proofPoints` | 1–2 concrete details from research the film should show or say (a number, a feature, a user's own words) |
| `cliches` | any category cliché it uses, and the one-line reason it's kept (it must drive the emotion) |

## 2. Story shapes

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

## 3. Varied angles, so we get different stories

- Draft **10** story angles, covering at least 6 different shapes.
- The angles kept for one run must be different stories. Reject any kept angle that shares another's:
  - **shape**, or
  - **character type** (two "someone on their feet all day" stories count as the same), or
  - **turn** (the product changes things in the same way).
- Keep 3–5 angles, at least 3 of them with different shapes. If too few survive, draft again with the used shapes, characters and turns listed as off-limits.
- Every concept built later inherits its angle's id, so S4 can see when two concepts are the same story told in different styles and keep only one.

**Accept when:** on the Nike brief, the kept angles have different shapes, different main characters and different turns, and the trace shows any repeats rejected and why.

## 4. Every story fits 30–45 seconds

- One main character (a second is allowed for relationship stories), one or two locations, and **one clear turn**.
- Tellable in about 3 beats (setup, turn, payoff) mostly through action, with little narration.
- The judge rejects a story that needs more than about 10 seconds to set up, has more than one turn, or needs explaining in voiceover to make sense.
- The run-wide rule still holds: every final video is 30–45 seconds.

## 5. Judging story angles

The judge (a different model from the drafter) scores each angle 1–5 on:

- **stakes:** do we care what happens to this character?
- **turn:** is there one clear moment where things change?
- **product essential:** remove the product and the story breaks. If the story still works without it, that's a hard fail (the story version of the logo-swap test).
- **payoff:** does the ending land the chosen emotion?
- **specificity:** only this product could be in this story.
- **truth:** the turn and proof points are backed by research.
- **fits 30–45 s:** section 4.

Then a pairwise round on the top 6: "which of these two would make the better 30–45 second film, and why", ranked by wins.

## 6. What S3 receives, and what it decides

S3 receives each kept story seed in full (section 1), plus the brand's tone words and copy samples and the list of usable real product photos and assets.

The angle fixes **what the story is**. S3 decides **how to tell it**:

- the hook (first 2 seconds)
- the art style and format
- the tone (playful, earnest, deadpan, epic, intimate)
- voiceover, dialogue, or neither
- the beat structure and timing within 30–45 s

S3 writes several ways to tell each story seed. It may not change the character, the turn, the payoff emotion or the evidence. If it does, the concept fails the concept judge.

**Accept when:** every concept in `concepts.json` carries its `angleId`, and its character, turn and payoff match that angle.

## 7. Config and trace

- New config: `angles.shapes`, `loops.anglesGenerated: 10`, `angles.minShapes: 6`, `angles.kept: [3, 5]`.
- Trace for S2: each draft's shape, character and turn; judge scores and pairwise wins; repeat rejections with the field that matched; the redraft prompt if one ran.
