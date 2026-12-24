# Zone defence: implementation and measurements

Build bd592ae, branch `claude/mechanistic-engine`, 24 Dec 2026. Code:
`src/court-grid.js` (the shape, the race), `src/chain.js` (the gamble at
the release). Report tool: `tools/zone-report.mjs`.

## Bottom line

- The zone works as designed. It stands in space, holds lanes, sets a trap
  and gambles on the pass.
- It is not yet a viable tactic. It concedes more goals than one on one
  against every attack profile tested: from level (strong passing) to
  17 points worse (weak passing).
- It constrains the forward pass at the moment the passer looks, but the
  attack is never forced back. It recycles the ball sideways to a free
  receiver and goes forward on the next look.
- One on one is untouched and remains fitted to the evidence.

## Design philosophy

1. **Mechanism, not modifiers.** The zone is where the defenders stand on
   the board. Every effect comes through the existing race (who reaches
   the ball first, by reaction, speed and distance) and through the
   passer's own valuation of her options. There are no zone bonuses and
   no fitted terms.
2. **State machine, not simulation.** The court is the 12 × 5 grid. A
   defender's job is a state: in the shape, on the ball, the trap or
   marking. There is no ball flight or body modelling.
3. **The passer sees the zone.** Every option is valued from where the
   defenders actually stand. A trap works only if it makes a pass look
   open.
4. **Constrain, influence, predict, intercept.** These are the
   designer's sequence. Each stage must be a physical act on the board.
5. **One on one stays fitted.** The fitted engine is not retuned for the
   zone. Any mechanism that would move one on one is switched off unless
   the designer accepts a refit.
6. **A tactic, not a dial.** The zone should beat some attacks and lose
   to others, with one on one the stronger default. The elite evidence
   says teams prefer one on one.
7. **Decisions at 1,800 possessions or more per cell.** Smaller samples
   move by up to 7 points on random draws alone.

## How it works

**Who is in it.** Hybrid by default: their GA, WA, C, WD and GD form the
shape. Their GK stays on our GS. A defender whose player is in the circle
marks her. Their GD goes home once the ball leaves our defensive third.

**Reading the court.** The zone re-reads the ball every 0.9 s
(`ZONE.LAG`), less with drilling and the defenders' help-cover skill. In
between, the shape lags the ball.

**Placement, at each read:**

1. **The ball.** The carrier's opposite number marks her.
2. **Shooters in the circle.** A shooter in the circle is stood on, for
   depth.
3. **Space** (`ZONE.SPACE`). Every cell forward of the ball is a space,
   worth the rows it gains.
   - A defender holds a space if, by her own reaction and speed, she
     reaches the ball's path to it before the ball does. This is the
     race's help test, judged from where she will be at the next read.
   - Defenders are placed one at a time, each where she holds the most
     space nobody holds yet.
4. **Overload** (`ZONE.OVERLOAD`). With the ball off the middle channel,
   the far side is left out of the spaces to guard. The switch pass is
   left open.
5. **Trap.** A spare defender stands just off the lane of the nearest
   pass round the side or back. Her position is set so the pass looks
   open at the release, but she gets there first if she goes on the
   passer's wind-up.
6. **Front of the circle.** Any defender still spare holds the front of
   the circle in the ball's channel. Failing that, she marks her own
   player.

**In the race.**

- **Who contests a catch.** It's the shape defender holding that
  receiver, or else the nearest shape defender.
- **A space defender who is also the receiver's marker** takes the lane
  if she gets there before she could contest the catch. Otherwise she
  contests the catch.

**The gamble, at the release.**

- **Who gambles.** Lane holders, and the trap defender on the pass she
  showed, decide whether to break early.
- **What decides it.** Certainty about which pass is coming, their read
  against the passer's disguise, and judgement error that drilling
  reduces.
- **The outcome.** Read right, she gets there sooner. Read wrong, she
  leaves the lane.

**Switches (defaults in bold):**

| Switch | Default | Does |
|---|---|---|
| `SPACE` | **1** | Guard forward space (replaces placement on attackers) |
| `OVERLOAD` | **1** | Leave the far side open |
| `DENY` | 1 (inert under `SPACE`) | Stand in each attacker's best lead space |
| `CIRCLE` | **0** | Full zone: their GD and GK in the shape throughout |
| `LIVE` | **0** | Re-form as attackers move, not only on the read |
| `HANDOVER` | **0** | A defender lets a lead leave her area |
| `BALL` | **0** | The ball defender is whoever reaches the catcher first |
| `FORCE` | **0** | The ball defender's tip arc covers the inside, forcing the ball wide |
| `RACE.PRESS` | **0** | Arms over the ball slow the release (every defence) |

## Measurements: current build

### Against attack profiles

These are from the zone report: 600 possessions per cell, the same squads
and seeds throughout, starts split equally between centre passes,
midcourt turnovers and rebounds.

Profiles change the attackers' attributes by 4 points:
- **Passing:** vision, decisions, accuracy and feed, all players.
- **Movement:** speed, leading and driving, outfield players.
- **Strong circle:** the shooters' shooting, holding and leading, plus 4.

**Goals conceded per possession:**

| Attack | One on one | Hybrid zone | Gap |
|---|---|---|---|
| Base | 65.5% | 68.8% | +3.3 |
| Weak passing | 17.7% | 34.5% | +16.8 |
| Good movement | 71.0% | 74.2% | +3.2 |
| Poor movement | 57.5% | 68.2% | +10.7 |
| Strong passing | 84.2% | 83.8% | −0.4 |
| Strong circle | 65.3% | 72.7% | +7.4 |

At 1,800 possessions the hybrid zone concedes 81.7% against strong passing
and 36.3% against weak passing. One on one has not been run at 1,800.

**How the zone shapes the attack** (one on one / hybrid zone):

| Attack | Forward options open | Central options open | Passes backward | Passes caught wide | Interceptions per 100 passes | Circle entries |
|---|---|---|---|---|---|---|
| Base | 58.7 / 59.9 | 62.6 / 67.3 | 16.4 / 10.2 | 35.3 / 27.4 | 3.7 / 3.8 | 76.7 / 79.3 |
| Weak passing | 33.1 / 37.2 | 37.3 / 49.0 | 30.4 / 19.3 | 51.1 / 35.0 | 12.6 / 7.2 | 31.5 / 52.2 |
| Good movement | 60.0 / 63.4 | 61.5 / 69.3 | 14.1 / 9.2 | 37.6 / 28.0 | 2.8 / 2.8 | 82.3 / 83.7 |
| Poor movement | 51.6 / 54.8 | 52.8 / 59.3 | 18.2 / 13.2 | 32.4 / 29.5 | 5.5 / 4.5 | 70.0 / 78.0 |
| Strong passing | 72.4 / 72.3 | 74.8 / 76.2 | 13.1 / 10.0 | 32.7 / 27.7 | 1.5 / 1.7 | 91.2 / 90.2 |
| Strong circle | 57.6 / 59.7 | 61.1 / 66.5 | 14.1 / 9.5 | 33.3 / 27.5 | 3.8 / 3.1 | 78.5 / 82.7 |

Notes on the columns:
- **Interceptions** are possessions lost to interception, per 100 passes.
- **Passes into the trap:** 5.3–13.8% of passes, by profile.
- **Held balls:** 0.0–0.5 per 100 possessions, both defences.
- **Long passes** (three or more rows): 7.5–11.1% against the zone,
  4.7–13.7% against one on one.

The zone does the opposite of its job:
- It leaves more central options open than one on one, not fewer.
- It sends fewer passes backward and fewer wide.

### Where possessions go

600 possessions, base squads:

| | One on one | Zone |
|---|---|---|
| Goals per possession | 66.8% | 72.2% |
| Passes per possession | 4.27 | 4.00 |
| Seconds per possession | 10.7 | 9.9 |
| Circle entry | 72.0% | 78.0% |
| Passes back 2–3 rows (a reset) | 14.3% | 4.9% |
| Passes gaining no rows | 23.5% | 32.3% |
| Passes back 1 row | 15.5% | 21.3% |
| Released on the first look | 47.3% | 52.0% |
| Receiver gets there first by | 0.27 s | 0.38 s |
| Feeds per 100 possessions | 82 | 91 |
| Feed: receiver first by / lost | 0.23 s / 5.6% | 0.23 s / 5.2% |
| Nearest defender to carrier, first look / release | 0.69 / 0.60 m | 1.07 / 0.70 m |
| Lobs | 16.9% | 15.0% |

### The passer's look, and how passes are lost

| | One on one | Zone |
|---|---|---|
| Options with a lane held against them | 11.7% | 13.9% |
| Forward races won by the receiver | 63.2% | 67.5% |
| Looks with no clear option | 8.0% | 5.6% |
| Passes thrown into a held lane | 2.0% | 7.5% |
| Passes lost, per 100 | 4.56 | 3.87 |
| … in the lane (a helper) | 0.27 | 1.25 |
| … on the catch (the marker) | 3.21 | 1.46 |
| … tips / drops / wild | 0.18 / 0.37 / 0.65 | 0.25 / 0.37 / 0.59 |
| Passes with a helper in the lane | 8.2% | 16.0% |

The zone wins nearly five times as many balls in the lanes, but gives up
more than twice that on the catch.

### Cost

A zone match takes about 1.9 times as long as a one-on-one match.

## Mechanisms built and switched off

| Mechanism | Result | Why off |
|---|---|---|
| Full zone (`CIRCLE`), GD and GK in the shape | About 3 points worse than hybrid (midcourt-turnover starts, earlier build) | Worse; circle defence needs separate jobs |
| Live re-forming (`LIVE`) | Neutral | Nearly 2× run time |
| Handover (`HANDOVER`) | 1.3–4.6 points worse (base, poor movement, strong circle) | Worse |
| Ball defender as a role (`BALL`) | Neutral; 8.8 worse against weak passing | Worse; the weak-passing figure is probably partly noise (600 possessions) |
| Inside tip arc (`FORCE`) | No effect at 1,800 possessions | The tip is tiny in the fitted engine (0.18 per 100 passes one on one) |
| Release under pressure (`RACE.PRESS` 0.1 s) | One on one at strength 18: turnovers 27.7 → 34.7%, centre pass to goal 66.0 → 58.2%; zone gap unchanged | Takes the engine off the fitted table, and helps one on one as much as the zone |

Also tried and dropped:
- covering backward options;
- a fixed trap cell;
- the trap on the switch;
- placement on attackers' lanes, then on their best spaces, then
  doubling ball-side.

The last three constrained nothing. They are superseded by space
guarding.

## Why it fails

1. **The attack goes elsewhere.** Each attacker leads to the space she
   gets to first, lane included. Five defenders cannot hold every forward
   space, so a free one always remains.
2. **No reset.** One on one forces one pass in seven back two or three
   rows. The zone almost never does. The attack recycles cheaply and goes
   forward on the next look.
3. **The catch is given away.** Receivers are free by 0.38 s against
   0.27 s, and lane gains don't cover it.
4. **There is no pressure on the passer.** On the court the ball defender
   acts only through the tip, which is tiny. Real pressure was measured
   but costs the fit.
5. **The feed is no harder.** The circle entry is as easy as against one
   on one, and there are more of them.

## Open questions and next steps

1. Re-test every switch at 1,800 possessions. Some 600-possession verdicts
   may be noise, `BALL` most of all.
2. Find a mechanism that forces resets, by making the sideways and short
   backward ball costly, without touching one on one.
3. Defend the feed: the circle edge and feed lanes as spaces with their
   own worth.
4. The three systems as plan options (hybrid, full zone with circle jobs,
   semi-loose), with AI coaches choosing them by match-up.
5. Zone familiarity as execution: read lag, read quality, gamble
   judgement.
6. Acceptance: the zone beats one on one against at least two profiles and
   loses to at least two. One on one stays slightly better against the
   base attack.
7. A decision on pressure. The zone can't press without a mechanism that
   moves the fitted one-on-one engine. Accepting a refit is the
   designer's call.
