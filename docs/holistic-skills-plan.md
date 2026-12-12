# Plan: every position needs every skill

A proposal, 11 December 2026, not yet built. Revised the same day with
your decisions (below).

## The aim

As in real netball, every position needs every skill to some degree. The one
exception is that players who never go in a circle don't need shooting or
rebounding. A WA who marks well is a better WA, because the attack starts by
winning the ball back, and she is the first line of defence when it's lost.

So no single focus should stay the best choice for a player for ever. The
manager has to watch how each player is developing and keep her rounded for
her bib and for the team.

## What the live engine does now

Everything a player's skills do in a match goes through four places in
`emulate.js` and `emulate-match.js`:

| Where | What it reads |
|---|---|
| Attack strength (`unitStrength`, ATTACK_POS) | GS, GA, WA and C only, each the plain mean of her 3–4 `POS_KEY_ATTRS` |
| Defence strength (DEFENCE_POS) | GK, GD, WD and C only, the same way |
| The shot | the shooter's shooting (65%) and accuracy (35%) |
| Second chances | the GS's rebounding |
| Tiring | stamina |

`POS_KEY_ATTRS`:

| | key skills |
|---|---|
| GS | shooting, holding, rebounding |
| GA | shooting, leading, feed, driving |
| WA | leading, feed, vision, driving |
| C | vision, stamina, accuracy |
| WD | marking, intercepting, speed |
| GD | marking, intercepting, rebounding |
| GK | marking, rebounding, intercepting |

The consequences:

- **53 of the 84 position-and-skill pairs do nothing at all.** Only 23 key
  skills, the two shooters' accuracy and everyone's stamina count. Examples are a
  WA's marking, a WD's passing accuracy, a GK's vision, a C's marking and a
  GA's speed. The training harness measured these cells as zero
  (`docs/training-audit.md`).
- **A WA, GA or GS never defends, and a WD, GD or GK never attacks.**
- **The C's share of the defence is her vision, stamina and accuracy.** None
  of her defensive skills count.
- **It is linear.** Each point of a skill is worth the same whether she has 6
  or 16 of it, so the best focus for a player stays the best until she hits
  her ceiling. "Pick one focus and leave it" is the right strategy.
- **The screens teach the same thing.** "Suits", lineup sorting, scouting,
  the AI's lineups and auto-focus, and match experience (85% to the key
  skills) all read `POS_KEY_ATTRS`.

## The plan

### Phase 1 – engine: four scenarios for each position

How the live engine works now, and where these changes go, is described with
diagrams in `docs/match-emulation.md`.

1. **Four scenario profiles per position, over all twelve skills.** Decided:
   a player's skills count in four situations.

   - **A**: attacking, her team has the ball (off the ball).
   - **B**: attacking, she has the ball.
   - **C**: defending, challenging for the ball.
   - **D**: defending, not challenging for the ball.

   Shooting and rebounding are zero outside the circle bibs. Each row sums
   to 1. They are the agreed two-role weights split by scenario. The shot
   itself stays separate (point 4), so shooting in B is working the shot:
   turning, choosing and protecting it.

   | A · off the ball | lead | drive | hold | rebd | vision | speed | stam |
   |---|---|---|---|---|---|---|---|
   | GS | .20 | .10 | .35 | .20 | .05 | .05 | .05 |
   | GA | .25 | .20 | .10 | .08 | .15 | .12 | .10 |
   | WA | .25 | .25 | | | .20 | .15 | .15 |
   | C | .20 | .20 | | | .20 | .15 | .25 |
   | WD | .25 | .20 | | | .25 | .15 | .15 |
   | GD | .30 | .15 | | | .25 | .15 | .15 |
   | GK | .30 | .10 | | | .30 | .15 | .15 |

   | B · on the ball | shoot | hold | feed | acc | vision |
   |---|---|---|---|---|---|
   | GS | .50 | .15 | .10 | .15 | .10 |
   | GA | .30 | .10 | .25 | .20 | .15 |
   | WA | | | .35 | .30 | .35 |
   | C | | | .30 | .35 | .35 |
   | WD | | | .20 | .45 | .35 |
   | GD | | | .15 | .50 | .35 |
   | GK | | | .10 | .55 | .35 |

   | C · challenging | mark | intercept | speed | rebd |
   |---|---|---|---|---|
   | GS | .45 | .40 | .15 | |
   | GA | .40 | .40 | .20 | |
   | WA | .40 | .35 | .25 | |
   | C | .40 | .35 | .25 | |
   | WD | .40 | .35 | .25 | |
   | GD | .35 | .30 | .15 | .20 |
   | GK | .35 | .25 | .10 | .30 |

   | D · not challenging | vision | intercept | mark | speed | stam |
   |---|---|---|---|---|---|
   | GS | .35 | .25 | .15 | .15 | .10 |
   | GA | .30 | .25 | .15 | .15 | .15 |
   | WA | .30 | .25 | .15 | .15 | .15 |
   | C | .30 | .20 | .15 | .10 | .25 |
   | WD | .30 | .25 | .15 | .15 | .15 |
   | GD | .30 | .25 | .20 | .15 | .10 |
   | GK | .35 | .25 | .20 | .10 | .10 |

2. **Each possession decides who is in which scenario.** The moment
   (`readMoment`) already describes the picture. It now also names the
   **ball chain** (the two or three attacking bibs who handle the ball) and
   the **challengers** (the defenders contesting it):

   | Picture | Ball chain (B) | Challengers (C) |
   |---|---|---|
   | centre pass | C, WA | WD, C |
   | fronted | WA or C, then GS | GK, GD |
   | tight one-on-one | GA, WA | GD, WD |
   | circle packed | WA, GA | GK, GD |
   | shooter held | C, GA | GK, GD |
   | open court | two of WA, C, GA, by chance | the defenders matched to them |
   | after a turnover | the bib that won it (by unit), then a feeder | the nearest two defenders |

   - **Attack strength:** every bib counts, weighted by how much it attacks
     (GS, GA, WA and C at 1; WD .45; GD .25; GK .1). A bib in the ball chain
     scores half B and half A; the rest score A.
   - **Defence strength:** the mirror (GK, GD, WD and C at 1; WA .45; GA .25;
     GS .1). A challenger scores 60% C and 40% D; the rest score D.
   - **Turnovers follow the scenario.** When a possession is lost, the kind
     (intercept, bad pass, held ball) comes from the weakest B skill in the
     ball chain against the challengers' C. The stats panel and the commentary
     then name the right girl.

   So a WA's marking counts in D on most possessions, and in C when the ball
   is lost near her. A GK's passing counts in B when she brings the ball out
   after a turnover.

3. **Concave, by the weighted geometric mean.** Decided. Each scenario's
   score is exp(Σ wᵢ · ln skillᵢ), not the plain average. Going from 6 to 7 at
   a skill her bib needs is worth about twice going from 14 to 15. Opponents
   find the weak link, and a rounded player beats a lopsided one with the
   same total. This is also the learning curve: once she's strong at
   something, her weakest needs become the best return, so a sensible focus
   needs changing as she develops.

4. **Keep the shot and second chances separate,** as now. They are the
   shooter's specialist job, and the keeper's challenge (her C-profile) now
   sets the shot pressure instead of the whole defence unit.

5. **Recalibrate.** Geometric means read slightly lower than plain ones, so
   refit `BASE_SHOT` and the edge divisor. Targets: an AI match stays about 43
   goals, home advantage about +0.5 (R1), and a fully drilled side about 7
   goals ahead of a raw one. Update the fingerprints.

`match.js` needs no rework for this. It already reads each player's skills
for what she is doing at the moment (`docs/match-emulation.md`, last section).
Two gaps are worth closing so the rehearsal agrees: the carrier's pass should
read feed and accuracy, and off-ball defenders' help decisions should read
vision.

### Phase 2 – one profile everywhere

6. **Put `POS_PROFILE` in `content.js`** as the single source.
   `positionRating` becomes the profile rating (all four scenarios, mixed by how much
   the bib attacks and defends), so the lineup screen, "Suits", AI lineups
   and the recap all agree with the engine. `POS_KEY_ATTRS` stays for compact
   displays as "headline skills": the top 3–4 by weight, derived from the
   profile.
7. **Match experience** spreads by the profile's weights for the bibs she
   played, not 85% to three skills. A WA's matches then build a little of
   her marking too.
8. **Screens and help:** the "Suits" tooltip, the player card text and the
   help entries for each position describe the whole profile. The lineup
   screen can still sort by the headline skills.

### Phase 3 – training that needs watching

9. **"What she needs at her bib", on the player card.** Her twelve skills
   are shown against her position's profile, and the two that hold her back
   most are marked. That means the largest marginal gain under the concave
   profile, which is usually a weakness, not just a low number in a minor
   skill. The coach's notes get a line too ("At WA her marking lets her
   down"). Nothing hidden is revealed: the profile is public netball
   knowledge, and her ceilings stay hidden.
10. **Auto-focus and the AI coach choose by need.** `ownFocusFor` (used when
    the manager sets nothing, and by every AI girl) picks the session with
    the largest expected gain for her bib under the profile, not her weakest
    of three key skills. AI squads then develop rounded players, and the
    manager who doesn't manage focus gets a sensible default, not an
    optimal one.
11. **The squad session gets the same treatment at team level.** The session
    report adds the squad's weakest needs, against the profiles of the seven
    who usually start, so the manager can see which squad session the team
    needs now.

### Phase 4 – refit and prove it

12. **Rerun the training harness** on the new engine. The value matrix should
    have no zero cells except shooting and rebounding outside the circle.
    Refit `squadScale` and `focusScale`.
13. **An acceptance test for "no forever choice".** Simulate a girl whose
    manager always gives her the best focus for her bib, for two seasons.
    The best focus must change at least every few weeks (target: 4 or more
    different sessions per season for every bib), and the most-used focus
    must fall well short of all of them. Compare a girl kept on one focus for
    the whole time with one rotated by need: the rotated girl should be
    clearly the better player for her bib (target: +15% or more on profile
    rating) after a season. This is the test that the profile alone works as
    the learning curve, with no separate "same again" penalty. If it fails,
    the fix is a steeper profile, not a second mechanism.
14. **Unchanged where it should be:** the scoring band, home advantage (+0.5), the
    drilling dial, and all tests apart from the fingerprints, which are
    updated with a note.

### Phase 5 – docs

15. Update `docs/training-audit.md` and the help for each position and for
    individual focus.

## What changes for a manager

- Ratings shift. A WA with poor marking reads lower than before, and an
    all-round C reads higher. Existing saves need no migration (every
    player already has all twelve skills), but the "Suits" numbers move.
- The AI may pick different lineups and will develop rounder players.
- A player kept on one focus for a season improves more slowly, and her
    weak spots start to show in her rating and her matches. The player card
    says what to work on next.

## What it touches in earlier work

Checked against `player-development-plan.html` (G1–G17) and the training
rebalance. Items R1–R6 in `DEVELOPMENT_NOTES.md` were breaks caused by the
rebalance. R1–R4 are now fixed.

| Earlier work | What the profiles do to it | What to do |
|---|---|---|
| **G6/P2.3 positional fit** (0.70 + 0.30 × fit; a scrambled seven loses 8.3 goals) | All-round players carry better to another bib, so the cost of playing out of position shrinks | Re-measure the scrambled seven, and widen the fit range if it falls well below 8 |
| **G8/P3.1 match growth** (85% to key skills, 15% spread; 26.3 a match) | Point 7 spreads it by profile, so most growth would land outside the old key skills | Re-measure `match-growth.mjs`. Keep the total per match, and only change where it lands |
| **G10/P4.3 ceilings** (stall target 25%, not met) | Ceilings are rolled per skill, not per bib, so there's no clash. Spreading work over about 10 skills delays each ceiling, which should help G10 | Redefine `lifetime.mjs`'s "at ceiling" and "stalled" on profile-weighted skills, and measure |
| **G16 AI parity** (focus on the weakest key skill; imperfect coaches miss it) | Point 11 changes the rule. The AI coach's "misses the weakest skill" has to be re-expressed against needs | Re-run `ai-parity.mjs`. Keep AI coaches below a plain manager (R4 gave them one weekly slot) |
| **G5/P2.1 Prefers and hidden gems** | Unchanged: they come from aptitude and bib quarters | — |
| **Player generation** (all twelve skills rolled alike, whatever the bib) | With profiles, a new girl's rating depends on all twelve rolls, so ratings spread more and AI lineups shift | Optional: lean generation towards her bib's profile. Needs no save change |
| **P5.4 temperament, P2.3 fit** (multiply unit strength) | Still apply, now to the weighted units | One retune with point 5 |
| **G3 doubling up** and `sessionAppetite` (restless/routine already lose or gain after `SAME_SESSION_WEEKS`) | Unchanged. The separate staleness penalty was dropped, so there's no second "same again" mechanism | — |
| **Trust budget (T9)** | Any change to unit strength moves it | Re-run after phase 1 (see R5) |
| **Training scales** | All attribute values change | Refit (point 12) |

## Decisions

Made on 11 December 2026:

1. **Weights:** the draft weights are right. They now apply across four
   scenarios (A–D), not two roles (point 1).
2. **Concavity:** the weighted geometric mean (point 3).
3. **Diminishing returns for repeated focus:** wanted, as a learning curve,
   and the profile alone should do it. The separate staleness penalty is
   dropped. The acceptance test (point 13) checks this.

Still open, for when phase 1 is built:

- The ball-chain and challenger table in point 2 is a first draft from the
  pictures the engine already has. Your netball judgment should check it.
