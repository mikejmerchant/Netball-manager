# How match emulation works

> **12 December 2026: the live engine is now the pass-chain engine**
> (`src/chain.js`, `playMatchChain`). Each possession is played as a chain
> of passes between named girls, each pass a duel, instead of one roll; the
> design and the measurements are in `docs/pass-chain-prototype.md`.
> Everything else below still holds: the adapter, playback, crediting and
> the picture work the same way, and the chain borrows this model's
> pictures, set plays, plan fit, habits and shot. `playMatch`, described
> here, is kept as the "classic" engine: pass it as `matchModel` to compare.
> The figures below (112 possessions, the strength slope) are the classic
> engine's. The chain plays to a clock, about 113 possessions a match.

11 December 2026. This describes the live match engine: `src/emulate.js` (the
model) and `src/emulate-match.js` (the adapter the game talks to). The older
physics simulation, `src/match.js`, is covered at the end. These days it's
only used for the rehearsal on the training screen.

## The big idea

A match is **112 possessions**: 4 quarters × 14 possessions a side. Each
possession is one dice-roll story: *did the attacking side work the ball to a
shot, and if so, did it go in?* The model decides every possession **before
anything is drawn**. Playback only walks through what has already been
decided, so nothing on screen can change a result.

```mermaid
flowchart LR
  subgraph Before["Before the first frame"]
    A[createMatch] --> B[resolveRest]
    B --> C[playMatch:<br/>all 112 possessions<br/>from the seed]
    C --> D[buildTimeline:<br/>highlights + skips]
  end
  subgraph Watching["While you watch"]
    D --> E[tick]
    E -->|highlight| F[animate it,<br/>then credit it]
    E -->|skip| G[credit quietly,<br/>jump the clock]
    F --> E
    G --> E
  end
  E -->|hooter| H[endQuarter:<br/>bank fatigue,<br/>wait for line-up]
  H -->|new line-up,<br/>tactics change| B
  H -->|after Q4| I[Final whistle,<br/>awards]
  I --> J[Career layer:<br/>growth, brief learning,<br/>plan familiarity, condition]
```

**Re-resolving.** At every quarter break, and whenever you change tactics
mid-match, `resolveRest` re-rolls the rest of the match with the new seven,
their current fatigue and the new plan. Possessions already played are kept.
That's how your decisions change what happens next, but never what already
happened.

## Who has the ball

Possessions come in pairs. In each pair, the side holding the centre pass
attacks from a **centre pass**, and the other side then attacks from a
**turnover** (standing in for winning the ball back somewhere). After a goal,
the side that conceded takes the next centre. The first centre is a coin
toss.

```mermaid
sequenceDiagram
  participant H as Home
  participant A as Away
  Note over H,A: Home has the centre
  H->>A: possession from the centre pass
  A->>H: possession from a turnover
  Note over H,A: if Home scored, Away takes the next centre
  A->>H: possession from the centre pass
  H->>A: possession from a turnover
```

So both sides get the same number of attempts. The difference is what they do
with them, which is how netball works.

## One possession, step by step

`resolvePossession` in `emulate.js`:

```mermaid
flowchart TD
  S([Possession starts:<br/>centre pass or turnover]) --> U[1. Unit strengths<br/>attack: GS GA WA C<br/>defence: GK GD WD C]
  U --> M[2. Read the moment<br/>centre pass / fronted / one-on-one /<br/>packed circle / shooter held / open]
  M --> T[3. Call a set play?<br/>the right one, a wrong one,<br/>or none]
  T --> P[4. Add up the chance<br/>of reaching a shot: pShot]
  P --> L{5. A bad habit<br/>shows? ~2% each}
  L --> R{6. Roll against pShot}
  R -->|lost it| TO([Turnover:<br/>intercept, bad pass, held ball,<br/>footwork, contact, offside])
  R -->|shot| SH[7. Shooter: GS 62%, GA 38%<br/>pGoal from her shooting]
  SH --> G{Goes in?}
  G -->|yes| GOAL([Goal])
  G -->|no| PB{8. Attack wins<br/>its own rebound?}
  PB -->|yes| G2{Putback goes in?}
  PB -->|no| MISS([Miss: defence's ball])
  G2 -->|yes| GOAL
  G2 -->|no| MISS
```

### 1. Unit strengths: where skills count

Each side has an **attack unit** (GS, GA, WA, C) and a **defence unit**
(GK, GD, WD, C). The C is in both. A unit's strength is the average over its
bibs of:

> mean of her `POS_KEY_ATTRS` × (1 − 0.35 × fatigue) × positional fit ×
> temperament × trust

| Bib | Skills that count in her unit |
|---|---|
| GS | shooting, holding, rebounding |
| GA | shooting, leading, feed, driving |
| WA | leading, feed, vision, driving |
| C | vision, stamina, accuracy |
| WD | marking, intercepting, speed |
| GD | marking, intercepting, rebounding |
| GK | marking, rebounding, intercepting |

- **Positional fit** runs from 0.70 to 1.0. A specialist out of her own bib
  gives up to another 5%.
- **Temperament** runs from 0.82 to 1.18, depending on the score, the
  quarter and whether her side is the underdog.
- **Trust** in the coach applies to the managed side only, ±1%.

The **edge** is (attack strength − defence strength) / 22. It's the biggest
single term in the chance of reaching a shot.

### 2. The moment

Every possession presents a picture. A centre pass is always "centre pass".
Otherwise one is drawn, and a **stronger defence draws more of the awkward
ones**:

| Picture | Average defence | Sharp defence | Play that suits it |
|---|---|---|---|
| fronted | 14% | 30% | feed the pocket |
| tight one-on-one | 16% | 24% | overload double drive |
| circle packed | 10% | 14% | clear and drive |
| shooter held | 8% | 10% | screen and free |
| open court | 52% | 22% | none |

A defence that understands **fronting** (`denyFront`) turns a few more of
these into a fronted shooter.

### 3. Calling a set play: what drilling buys

This is the only place the **team plan's familiarity** acts. It decides
*which* play is called, not how well anyone plays.

```mermaid
flowchart TD
  A{Is the play this<br/>picture wants<br/>in her playbook?} -->|yes| B{Does she read it?<br/>0.18 + 0.62 × familiarity<br/>+ 0.20 × ball choice}
  A -->|no| C
  B -->|yes| OK([Right play called])
  B -->|no| C{Miscall?<br/>0.55 × plays known ÷ 5}
  C -->|yes| W([A random play<br/>from her playbook])
  C -->|no| N([No play called])
```

How well the called play is run:

> execution = 0.35 + 0.45 × play sharpness + 0.20 × understanding of its
> concept

- **The right play** is worth +0.34 × execution on the chance of a shot,
  less a little if the defence understands **cover** (`helpCover`).
- **A wrong play** costs −0.16 × (0.4 + 0.6 × execution). Running the wrong
  pattern *faithfully* is worse than running it raggedly, because four girls
  commit to a shape that doesn't fit the picture.

### 4. The chance of reaching a shot

Everything adds up into one number, `pShot`, held between 0.12 and 0.94:

```mermaid
flowchart LR
  B[Base 0.555] --> SUM((pShot))
  E[+ 0.55 × unit edge] --> SUM
  T[+ set play called] --> SUM
  H[+ player habits and<br/>team tactics in use] --> SUM
  P[+ plan fit; − confusion<br/>from an unfamiliar plan<br/>or a mid-match change] --> SUM
  F[− fronting, if the shooter<br/>is marked tight] --> SUM
  R[± transition,<br/>after a turnover] --> SUM
  C[+ spacing, lead timing,<br/>circle work; − their switching] --> SUM
  M[± sideline emphasis] --> SUM
  V[+ 0.016 at home] --> SUM
```

| Term | What it reads | Typical size |
|---|---|---|
| unit edge | the two units' strengths | ±0.10 between a good and a weak side |
| set play | familiarity, playbook, sharpness, understanding | up to +0.34, down to −0.16 |
| habits and team tactics | player-scope plays (hold, front cut, roll off, give and go), channelling, circle rotation | +0.01 to +0.05 each |
| plan | attacking style against defending style, drilled enough to pull off; confusion | about ±2.5 goals a match at the extremes |
| fronting | defence's `denyFront` against average | −0.36 × (grasp − 0.55), mostly cancelled by the right play |
| transition | both sides' `transition`, after a turnover only | ±0.055 × the gap |
| concepts | attack's spacing and lead timing; circle work in circle pictures; defence's switching | each a few hundredths |
| emphasis | "attack" or "defence" from the sideline | small, and costs at the other end |
| home | playing at your own court | +0.016, about half a goal a match |

**Understanding** is read as a unit average: spacing and transition from all
seven, lead timing from GS, GA, WA and C, circle work from GS and GA, fronting
from GK, GD and WD, cover and switching from the four defenders, and boxing
out from GK and GD.

### 5. Bad habits

Each bad habit a player carries has about a 2% chance of showing on any
possession. An attacker's habit (a flat pass, panicking, not clearing) takes
0.40 off the chance of a shot, and if the ball is lost, that habit is how. A
defender's habit (losing her mark, ball-watching) adds 0.32 to the attack's
chance. After a turnover, habits about getting back count too.

### 6–8. The shot and the rebound

- **Who shoots:** the GS about 62% of the time, the GA 38%.
- **Her accuracy:** shooting × 0.65 + accuracy × 0.35, scaled by fit,
  temperament and trust.
- **pGoal** = 0.65 + 0.07 × (accuracy − 10) − keeper pressure (from the
  defence unit's strength, up to 0.30) − 0.20 × her fatigue + a tenth of the
  set play's edge. That's about two in three for an average junior shooter.
- **A rushed shot** (bad habit) takes 0.22 off, on 30% of her shots.
- **The rebound.** After a miss, the attack wins it back about 16% of the
  time, more with a good GS rebounder and less against a defence that boxes
  out (`reboundBox`). A putback goes in at 90% of her usual rate.

## Fatigue across the match

```mermaid
flowchart LR
  W[Condition coming<br/>into the match] -->|below 92| SF[Starting fatigue]
  SF --> Q[Each quarter on court:<br/>0.30 × bib workload<br/>× stamina drain]
  Q --> U[Unit strength × 1 − 0.35 × fatigue<br/>shooter's pGoal − 0.20 × fatigue]
  Q -->|quarter on the bench| B[Recover 0.22,<br/>never below part of<br/>her starting fatigue]
  B --> Q
```

- **Bib workload:** C 1.27, WA and WD 1.12, GA and GD 0.97, GS and GK 0.82.
- **Stamina drain** (`staminaDrain`, made steeper in R3): 0.955 at stamina
  11, about 1.5 at 5, about 0.4 at 17. A fit C really does last.
- Fatigue rises smoothly through the quarter on screen, and is banked at the
  hooter.

## Playback

`notability` scores every possession: goals, set plays and instructive
breakdowns score high, and uneventful middles score low. The timeline turns
notable possessions into animated **highlights**. The rest are **skips**: the
clock jumps and the stats are credited, with nothing drawn. Individual credit
(passes, assists, intercepts, rebounds) is shared out for the stats panel and
the awards. It doesn't affect the result.

## After the match

The match writes a **participation ledger**: who played which bib for how
many quarters, and which brief each carried and how it went. The career
layer reads it for:

- match growth;
- brief learning (`applyInstructionLearning`, 2.6× since R2);
- plan familiarity from playing the plan;
- the condition each girl takes into next week.

## The old simulation, `match.js`

`match.js` is a physics simulation: 14 agents on a court, a ball in flight,
marking distances, reaction latency and beliefs about opponents. Every player
reads her own skills for what she is doing *at that moment*. Whoever is
marking uses `marking` for her reaction time and `intercepting` for
anticipation. Leads use `leading`, `speed` and `driving`, and the shot uses
`shooting`. In that sense it's already holistic: a WA who marks reads her
marking.

It was replaced as the live engine because it was slow, hard to calibrate and
its results were noisy. It's kept for the training-screen rehearsal, where a
scripted set play is shown move by move.

## Where the four scenarios would live

From your decision on the holistic skills plan, a player's skills should count
in four situations:

- **A.** attacking, team has the ball (off the ball);
- **B.** attacking, she has the ball;
- **C.** defending, challenging for the ball;
- **D.** defending, not challenging for the ball.

```mermaid
flowchart TB
  subgraph POS[Every possession]
    direction LR
    subgraph ATK[Attacking side]
      A["A · off the ball<br/>leading, driving, speed,<br/>stamina, vision, holding"]
      B["B · on the ball<br/>feed, accuracy, vision,<br/>holding; shooting in the circle"]
    end
    subgraph DEF[Defending side]
      C["C · challenging<br/>marking, intercepting,<br/>speed, rebounding in the circle"]
      D["D · not challenging<br/>vision, intercepting,<br/>speed, stamina"]
    end
  end
  A --> ES[attack strength]
  B --> ES
  C --> DS[defence strength]
  D --> DS
  ES --> EDGE[unit edge → pShot]
  DS --> EDGE
  B -->|in the circle| SHOT[pGoal]
  C -->|keeper pressure| SHOT
```

| | In emulation (`emulate.js`) | In the simulation (`match.js`) |
|---|---|---|
| **A** off the ball | All seven count in the attack unit, weighted by how much each bib attacks. Their A-profile is the main share. | Already there: leads read leading, speed and driving |
| **B** on the ball | Each possession has a short **ball chain**, the two or three bibs who handle it. Which bibs depends on the picture: a centre pass is C then WA, a fronted shooter is WA or C feeding GS. Their B-profile counts for more on that possession. Turnover kinds follow from the weakest B skill in the chain. | Partly: the carrier's pass choice reads vision; feed and accuracy are barely read |
| **C** challenging | The picture says **who challenges**: a fronted or held shooter is GK and GD, a centre pass is WD and C, an open court is the defender matched to the ball chain. Their C-profile counts for more on that possession. | Already there: the marker reads marking and intercepting |
| **D** not challenging | Everyone else in defence, by their D-profile: reading the play, cutting space, being in place to help. It ties in with cover (`helpCover`) and switching. | Partly: help decisions read intercepting |

What this means for a manager:

- A WA's marking counts in **D** on most possessions, and in **C** when the
  ball is lost near her.
- A GK's vision and passing count in **B** when she brings the ball out.
- The skill that matters most changes with the picture, so a side that keeps
  meeting fronting defences needs its feeders' B skills. The four scenarios
  are what make the match itself ask for rounded players.

The plan for building this is in `docs/holistic-skills-plan.md`.
