# Plan: every position needs every skill

A proposal, 11 December 2026, not yet built.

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

### Phase 1 – engine: a full skill profile for each position

1. **Two roles per position, each over all twelve skills.** *Attack* is how
   she helps when her side has the ball. *Defence* is how she helps when it
   doesn't. Shooting and rebounding are zero for WA, C and WD. Rebounding
   counts in defence for GD and GK, and in attack for GS and GA. A starting
   set of weights (each role sums to 1) is below. Your netball judgment
   should set these. The numbers are a first draft.

   | Attack | shoot | hold | rebd | lead | drive | feed | acc | vision | speed | stam |
   |---|---|---|---|---|---|---|---|---|---|---|
   | GS | .30 | .20 | .12 | .10 | .06 | .06 | .06 | .04 | .03 | .03 |
   | GA | .22 | .06 | .04 | .14 | .12 | .14 | .10 | .10 | .04 | .04 |
   | WA | | | | .16 | .16 | .20 | .14 | .16 | .10 | .08 |
   | C | | | | .12 | .12 | .14 | .18 | .20 | .10 | .14 |
   | WD | | | | .16 | .14 | | .26 | .22 | .12 | .10 |
   | GD | | | | .15 | | | .30 | .25 | .15 | .15 |
   | GK | | | | | | | .35 | .30 | .15 | .20 |

   | Defence | mark | intercept | rebd | hold | vision | speed | stam |
   |---|---|---|---|---|---|---|---|
   | GS | .30 | .30 | | | .15 | .15 | .10 |
   | GA | .28 | .28 | | | .14 | .16 | .14 |
   | WA | .28 | .26 | | | .14 | .18 | .14 |
   | C | .22 | .22 | | | .16 | .16 | .24 |
   | WD | .26 | .26 | | | .14 | .20 | .14 |
   | GD | .26 | .26 | .16 | | .10 | .14 | .08 |
   | GK | .26 | .22 | .22 | .10 | .10 | .10 | |

2. **All seven players count in both units, weighted by how involved each
   bib is.** Attack: GS, GA, WA and C at 1, WD at 0.45, GD at 0.25, GK at 0.1.
   Defence is the mirror: GK, GD, WD and C at 1, WA at 0.45, GA at 0.25, GS at
   0.1. That's how a WA's marking reaches the result: about 0.45 × 0.28 of a
   full defender's marking weight. Her attack weight stays the main one.

3. **Make it concave, so a weakness costs more than a strength gains.** A
   role's strength becomes the weighted geometric mean of her skills, not the
   plain average. Going from 6 to 7 at a skill her bib needs is then worth
   about twice going from 14 to 15. Opponents find the weak link, and a
   rounded player is worth more than a lopsided one with the same total.
   This is what makes "one focus for ever" stop being optimal: once she's
   strong at something, her weakest needs become the best return. The
   curvature (a power mean between geometric and arithmetic) is a tuning
   setting, `PROFILE_CURVE`.

4. **Keep the shot and second chances separate,** as now. They are the
   shooter's specialist job. Shooting also enters the GS and GA attack
   profile, through movement and holding.

5. **Recalibrate.** Weighted means keep the strengths on the same scale (an
   average girl is still about 10–11), but the geometric mean reads slightly
   lower. Refit `BASE_SHOT` and anything else needed so an AI match stays
   about 43 goals, home advantage stays about +1.8, and a fully drilled side
   is still about 7 goals ahead of a raw one. Update the fingerprints.

### Phase 2 – one profile everywhere

6. **Put `POS_PROFILE` in `content.js`** as the single source.
   `positionRating` becomes the profile rating (both roles, mixed by how much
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
10. **Diminishing returns for the same focus week after week.** Uptake from
    an individual focus drops each consecutive week on the same session
    (for example 1.0, 0.92, 0.85, 0.78, with a floor of 0.7). It recovers once
    she does something else. A "routine" girl (`varietyOf`) fades more
    slowly and a "restless" one faster. The session report says when it
    happens ("Ava is getting less from passing practice each week"). This
    reflects the real-life plateau, and with point 3 it means even a
    sensible focus needs rotating.
11. **Auto-focus and the AI coach choose by need.** `ownFocusFor` (used when
    the manager sets nothing, and by every AI girl) picks the session with
    the largest expected gain for her bib under the profile, not her weakest
    of three key skills. AI squads then develop rounded players, and the
    manager who doesn't manage focus gets a sensible default, not an
    optimal one.
12. **The squad session gets the same treatment at team level.** The session
    report adds the squad's weakest needs, against the profiles of the seven
    who usually start, so the manager can see which squad session the team
    needs now.

### Phase 4 – refit and prove it

13. **Rerun the training harness** on the new engine. The value matrix should
    have no zero cells except shooting and rebounding outside the circle.
    Refit `squadScale` and `focusScale`.
14. **An acceptance test for "no forever choice".** Simulate a girl whose
    manager always gives her the best focus for her bib, for two seasons.
    The best focus must change at least every few weeks (target: 4 or more
    different sessions per season for every bib), and the most-used focus
    must fall well short of all of them. Compare a girl kept on one focus for
    the whole time with one rotated by need: the rotated girl should be
    clearly the better player for her bib (target: +15% or more on profile
    rating) after a season.
15. **Unchanged where it should be:** the scoring band, home advantage, the
    drilling dial, and all tests apart from the fingerprints, which are
    updated with a note.

### Phase 5 – docs

16. Update `docs/training-audit.md` and the help for each position and for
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
rebalance. Items R1–R6 in `DEVELOPMENT_NOTES.md` are breaks already caused by
the rebalance, and should be settled first.

| Earlier work | What the profiles do to it | What to do |
|---|---|---|
| **G6/P2.3 positional fit** (0.70 + 0.30 × fit; a scrambled seven loses 8.3 goals) | All-round players carry better to another bib, so the cost of playing out of position shrinks | Re-measure the scrambled seven, and widen the fit range if it falls well below 8 |
| **G8/P3.1 match growth** (85% to key skills, 15% spread; 26.3 a match) | Point 7 spreads it by profile, so most growth would land outside the old key skills | Re-measure `match-growth.mjs`. Keep the total per match, and only change where it lands |
| **G10/P4.3 ceilings** (stall target 25%, not met) | Ceilings are rolled per skill, not per bib, so there's no clash. Spreading work over about 10 skills delays each ceiling, which should help G10 | Redefine `lifetime.mjs`'s "at ceiling" and "stalled" on profile-weighted skills, and measure |
| **G16 AI parity** (focus on the weakest key skill; imperfect coaches miss it) | Point 11 changes the rule. The AI coach's "misses the weakest skill" has to be re-expressed against needs | Re-run `ai-parity.mjs`. Keep AI coaches below a plain manager (R4) |
| **G5/P2.1 Prefers and hidden gems** | Unchanged: they come from aptitude and bib quarters | — |
| **Player generation** (all twelve skills rolled alike, whatever the bib) | With profiles, a new girl's rating depends on all twelve rolls, so ratings spread more and AI lineups shift | Optional: lean generation towards her bib's profile. Needs no save change |
| **P5.4 temperament, P2.3 fit** (multiply unit strength) | Still apply, now to the weighted units | One retune with point 5 |
| **G3 doubling up** and `sessionAppetite` (restless/routine already lose or gain after `SAME_SESSION_WEEKS`) | Point 10 would be a second "same again" mechanism | Build point 10 on `sessionAppetite` and `varietyOf`, not beside it |
| **Trust budget (T9)** | Any change to unit strength moves it | Re-run after phase 1 (already over, R5) |
| **Training scales** | All attribute values change | Refit (point 13) |

## Decisions for you

1. **The weights in point 1.** Your netball knowledge should set them. The
   draft is a starting point.
2. **How strongly a weakness should hurt** (point 3). I'd start halfway
   between a plain average and a geometric mean, then tune with the
   harness.
3. **Diminishing returns for repeated focus** (point 10). Do you want them,
   on top of the profile's curvature, or should the profile alone do the
   work?
