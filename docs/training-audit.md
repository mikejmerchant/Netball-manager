# Training audit: what a week of each choice is worth

December 2026. Measured on the live match engine (`emulate.js`, through
`playAIMatch` and `createMatch`). The harness is
`tools/dev-harness/training-value/`, and it can be rerun after any change.

## The question

A week's squad slot can go on one of eleven sessions, on the team plan, or on
the playbook. Some sessions build one thing (skills), and some build two or
three (skills, understanding, bad habits). There will always be some spread,
but no week should be worth several times another. In particular, a session
that hits three things should not be worth three times one that hits one.

## Method

Everything is converted to one currency: **goals per match**, as a change in
goal difference.

1. **What each thing is worth.** These are paired-seed matches, so the same
   match is played twice with one change to one side. They cover all 56
   pairings in three generated leagues, with about 4,000 matches per figure
   and both sides at condition 75. The changes measured are:
   - +2 to one attribute of one bib (84 figures);
   - +1 understanding tier on all seven players (9 concepts);
   - adding or removing one bad habit on one bib (77 figures);
   - +16 plan familiarity, from starting levels of 30 to 92;
   - −14 condition across the squad, which is what conditioning costs;
   - a managed side with one learned tactic against the same side with an
     empty playbook (2,700 matches each).
2. **What each session delivers.** `trainPlayer` is run for every starter with
   every roll at its expected value. Every roll is linear, so this gives the
   exact expectation. It's done for every club in the three leagues, and again
   for the Bramhall Blues save (season 2, week 9), at condition 75.
3. **Value of a week** = Σ (expected progress × value of that progress). The
   figures are linear estimates for one week, which is the decision a manager
   actually makes.

## Results: the eleven sessions

One week of the squad session gives this many goals per match for the rest of
the season. Generated squads first, with the Bramhall Blues save in brackets.

| Session | Builds | Skills | Underst. | Habits | **Total** | vs best |
|---|---|---|---|---|---|---|
| Shooting practice | skills | .094 | – | – | **.094** (.136) | 100% |
| Passing and decisions | all three | .044 | .004 | .007 | **.054** (.076) | 57% |
| Work rate / turnover | underst., habits | – | .020 | .026 | **.046** (.059) | 49% |
| Marking and fronting | all three | .012 | .007 | .013 | **.032** (.030) | 34% |
| Rebounding | skills, underst. | .024 | .005 | – | **.029** (.033) | 31% |
| Composure | habits | – | – | .025 | **.025** (.000) | 26% |
| Footwork and leading | skills, underst. | .014 | .002 | – | **.016** (.007) | 17% |
| Conditioning | skills | .015 | – | – | **.015** (.017), *minus about 2.3 goals of tiredness, see below* | — |
| Defensive cover | underst. | – | .009 | – | **.009** (.007) | 10% |
| Circle craft | underst. | – | .001 | – | **.001** (.001) | 1% |
| Court spacing | underst. | – | .001 | – | **.001** (.001) | 1% |

The individual focus slot ranks the same way, about 35% higher, because of its
1.35 weight.

**The spread is about 100× from best to worst, and about 10× if the two
near-worthless sessions are left out.** It isn't driven by how many things a
session builds. The single-skill session is the most valuable, and the
three-component sessions rank second and fourth. The existing weights already
split a session's time between its parts (`understandingWeight` 0.6,
`fixWeight` 0.6–0.7), so "three things" doesn't mean "three times". The
spread comes from **how much the engine rewards each thing a session builds**.

## Why: what the match engine rewards

### Attributes (goals per match per +1 point, in the bib that uses it)

| | GS | GA | WA | C | WD | GD | GK |
|---|---|---|---|---|---|---|---|
| shooting | **.53** | **.57** | | | | | |
| accuracy | .29 | .15 | .02 | .04 | | | .03 |
| holding | | .14 | .05 | | | | .05 |
| vision | | | .06 | .08 | .11 | | |
| leading / driving / feed | | | .04 | .05 | .10 | | |
| marking / intercepting | | | | | .08 | .04 | .06 |
| rebounding | .05 | .10 | .05 | | | .04 | .02 |
| speed | | | | | .08 | | .02 |
| stamina | .06 | .03 | | .05 | | | .03 |

(Standard errors are about 0.02–0.06. Blank cells are indistinguishable from
zero.)

**One point of shooting for a shooter is worth 5–10 points of anything else.**
That makes Shooting practice the best session even though it reaches only two
of the seven players. Defensive attributes are worth little per point, so
Marking and fronting and Footwork and leading lag behind. Some cells off a
player's bib, such as WD shooting, are probably the AI re-picking its lineup,
and they're ignored here.

### Understanding (one tier across the seven)

| Concept | Goals/match | How the engine uses it |
|---|---|---|
| transition | +.54 | always on, at every turnover |
| denyFront | +.34 | always on, read from GK, GD and WD |
| reboundBox | +.26 | always on, read from GK and GD |
| helpCover | +.21 | always on, read from GK, GD, WD and C |
| ballChoice | +.13 | always on, in choosing the play |
| leadTiming | +.07 | only when a called play teaches it |
| circleWork | +.02 | only when a called play teaches it |
| spacing | +.01 | only when a called play teaches it |
| switching | **0** | **not read by the live engine at all** |

Court spacing and Circle craft build only spacing and circle work, so **a week
of either is almost wasted**. Switching can still be raised by briefs and the
playbook, but it does nothing in a match. Player briefs don't change results
in the live engine either. They only drive learning.

### Conditioning is a trap

Conditioning takes 14 condition off every player. It's applied after the
week's recovery, so the match that same week is played tired:

- **−1.41 goals that week**, then about −0.56 and −0.22 over the next two
  weeks as the tiredness recovers: roughly −2.3 goals in all;
- against about +0.015 goals a match from the stamina and speed it builds.

That only breaks even after about 150 matches, which is around ten seasons.
**Conditioning is a net loss in any career a person will play.**

### The team plan (plan week)

+16 familiarity is worth about +0.55 goals a match while the plan is below 90.
But playing the plan adds about 10 a match on its own, up to 92. Drilling
therefore only puts a side about a match and a half ahead, worth about one
goal in total. Above 92, where only training helps, one week is worth about
+0.1 goals a match for good, and the cap at 100 means there's nothing more to
gain after that. So a plan week is worth about as much as one shooting
session, once a season, and little after that.

### The playbook (playbook week)

These are the values of a learned tactic against an empty playbook.

| Tactic | Sharpness 35 | Sharpness 70 | Learning time (approx.) | Per week of learning |
|---|---|---|---|---|
| channelling (team) | +0.91 | +1.17 | 6 weeks | ~.15 |
| circle_rotation (team) | +0.40 | +0.52 | 8 weeks | ~.05 |
| give_and_go (habit, C) | +0.57 | +0.76 | 5–6 weeks | ~.10 |
| the_hold / front_cut / roll_off (habit) | +0.18–0.23 | +0.28–0.31 | 7 weeks | ~.03 |
| split_line (set play) | +0.74 | +1.14 | 6–7 weeks | ~.11 |
| **any other set play, learned on its own** | **−1.7 to −2.2** | **−1.7 to −2.4** | 6–8 weeks | **negative** |
| all five set plays | | +3.7 | | |

**Learning a first set play makes the side worse**, unless it's the split.
With only one play available, the side calls it in pictures it doesn't fit,
which the engine notes is worse than calling nothing. The playbook is only
positive once several plays are known. Several weeks of the manager's slot
therefore go into making the team worse, and the screens give no warning.

## Summary of findings

1. **The issue in the question is real but comes from elsewhere.** Sessions
   that build three things are not worth three times one-thing sessions.
   They're already split. The 10–100× spread comes from engine leverage.
2. **Shooting dominates the engine.** A point of shooting for the GS or GA is
   worth 5–10 points of any other attribute.
3. **Four understanding concepts are dead or almost dead in matches**
   (spacing, circle work, switching, and mostly lead timing). Two sessions
   build nothing else.
4. **Conditioning has a net negative value**, because its tiredness lands on
   the same week's match.
5. **A first set play learned on its own lowers results by about 2 goals a
   match.**
6. **Composure depends entirely on the squad.** It's the fourth-best session
   for a squad with panics or rushed shots, and worth nothing to one without
   (the Bramhall Blues have neither). The session report already says so,
   which is fair.
7. Plan drilling is a one-off: worth about one good session, once.

## Recommended rebalance (in order)

1. **Wire the dead concepts into the engine.** Give spacing, circle work and
   switching an always-on edge like the other five, sized so that a tier is
   worth about what a tier of cover or fronting is (+0.2–0.3 goals). Lead
   timing should get a smaller always-on part too. Without this, no
   recalibration of the sessions can rescue Court spacing or Circle craft.
2. **Fix the lone-set-play trap.** A side should only call a play when its
   read of the moment says the play fits. Otherwise it should play without
   one. Then each play learned adds value, as the habits and team tactics
   already do.
3. **Fix conditioning.** Apply its cost before the week's recovery (so about
   60% has recovered by the match), or cut it to about 5. Either way it should
   pay back within half a season.
4. **Compress the attribute leverage, or recalibrate the sessions against
   it.** The cleaner fix is in the engine: shooting's weight in the shot
   against the unit strengths. The quicker fix is to scale each session's
   amounts so every session's measured value falls within about ±30% of the
   median. Shooting would come down about 40%, footwork and cover would go up,
   and multi-part sessions would keep their split.
5. **Put a budget rule in the code and check it with this harness.** Each
   session gets the same total value budget, shared between what it builds.
   After any change to the engine or a session, rerun the harness. The
   rebalance is done when every session sits within ±30% of the median for
   generated squads.

## After the rebalance (11 December 2026)

All four recommendations are in, measured with the same harness. The harness
had a bug in its first run: lineups were cached by club name, and names repeat
across leagues, so two-thirds of the matches were skipped. It's fixed, and the
figures below use the full set.

**1. Every concept counts.** Spacing, lead timing, circle work and switching
now each add an edge on every possession (`conceptEdge` in `emulate.js`). Each
is measured against an ordinary side (`CONCEPT_AVERAGE`), so scoring holds.
One tier is now worth:

| | before | after |
|---|---|---|
| spacing | +.01 | +.19 |
| lead timing | +.07 | +.20 |
| circle work | +.02 | +.20 |
| switching | 0 | +.20 |

That puts them alongside cover (+.14), rebounding (+.23), fronting (+.36) and
transition (+.36).

**2. No lone-set-play trap.** A side miscalls in proportion to how many plays
it knows (`MISCALL_FULL` × plays/5), so a side with all five behaves as
before. A single learned play against none:

| | before | after |
|---|---|---|
| split line | +0.7 | +1.6 |
| feed the pocket | −1.7 | +0.3 |
| overload double drive | −1.9 | +0.1 |
| clear and drive | −2.2 | −0.2 |
| screen and free | −2.2 | −0.1 |

Goals per AI match in a fresh league rose from 43.0 to 44.7, because AI sides
with few plays now miscall less.

**3. Conditioning** costs 1 condition instead of 14: about 0.17 goals in all,
paid back in about half a season.

**4. Squad sessions are evened out.** Each session has a `squadScale`, the
mean week's value divided by its own, applied to the squad slot only.
Individual focus keeps its full rate. Doubling up still gets the focus bonus
in both slots, and the squad slot keeps its scale. One squad week of each,
in goals per match (×100):

| | before | after, generated squads | after, Bramhall save |
|---|---|---|---|
| Shooting practice | 7.98 | 2.63 | 4.30 |
| Passing and decisions | 5.71 | 2.63 | 4.27 |
| Court spacing | 0.06 | 2.60 | 4.05 |
| Rebounding | 1.58 | 2.61 | 3.50 |
| Conditioning | 1.16 | 2.60 | 3.15 |
| Footwork and leading | 1.22 | 2.60 | 3.09 |
| Defensive cover | 0.61 | 2.61 | 2.10 |
| Work rate / turnover | 3.66 | 2.60 | 1.94 |
| Circle craft | 0.08 | 2.60 | 1.73 |
| Marking and fronting | 3.06 | 2.60 | 1.22 |
| Composure | 2.60 | 2.60 | 0 (no such habits) |

"Before" here is the engine with fixes 1–3 but no scales. The generated
figures are equal by construction, since the scales were fitted to them. The
save is the out-of-sample check: there the spread is about 3.5× (best to
worst, leaving out Composure), against roughly 100× before. What's left is
the squad itself. A defence that already reads fronting well, or a squad
without the habits a session fixes, gets less from that session, and the
session report says so.

Understanding is faster as a result. As the squad session alone, a tier now
takes about a third as many weeks: spacing tier 1→2 takes about 5 weeks
instead of 16. `tools/dev-harness/understanding.mjs` shows the paired figures.

Rerun `tools/dev-harness/training-value` after any change to the engine or the
sessions. `rescale.mjs` prints the scales that would even them out again.

## Individual focus, and fixed lineups (11 December 2026)

**A fix to the harness.** `values.mjs` used `playAIMatch`, which re-picks the
lineup for every match. A WA made better at leading would be moved to GA in
place of a better shooter, so some attribute figures measured the reshuffle,
not the skill. A manager picks her own lineup, so the home side now plays the
lineup it would have picked before the change, all match. With the reshuffle
gone, every understanding concept is worth more: a tier is now +0.18 to +0.58
goals a match. Both sets of scales below are fitted to these figures.

**Squad sessions** are refitted: shooting 0.40, passing 0.51, transition 0.84,
marking 1.40, rebounding 1.94, cover 2.07, conditioning 2.12, footwork 2.27,
circle 2.95, spacing 3.11. Each is worth 0.046 goals a match on generated
squads, apart from Composure (0.040, which depends on habits). On the Bramhall
save the spread is about 2.6×, from 0.031 (Circle craft) to 0.082 (Passing),
with Composure at 0.

**Individual focus** was as lopsided as the squad sessions had been. To a GS,
shooting focus was worth six times the median of the other sessions meant for
her. Each session now has a `focusScale`, judged on the bibs it is meant for
(those where it is worth at least half what it is worth to the bib it suits
best). Each scale brings the session to the mean, and none is raised more
than 3×.

One week as her own focus, goals per match ×100, generated squads (* = meant
for):

| | GS | GA | WA | C | WD | GD | GK |
|---|---|---|---|---|---|---|---|
| Shooting practice | 2.19* | 1.77* | | | | | |
| Passing and decisions | 2.36* | 2.34* | 0.76 | 1.18* | 0.10 | 0.10 | 0.11 |
| Rebounding | 1.98* | | | | | 1.99* | 1.89* |
| Conditioning | 1.95* | 1.31* | 0.52 | 2.59* | 0.59 | 0.23 | 0.29 |
| Defensive cover | | | | 2.54* | 2.28* | 1.57* | 1.42* |
| Work rate / turnover | 2.10* | 2.04* | 2.20* | 2.17* | 1.43* | 1.77* | 1.04 |
| Footwork and leading | 0.63 | 2.23* | 1.67* | 0.91 | 0.62 | | |
| Marking and fronting | 0.03 | 0.06 | 0.15 | 0.96 | 2.00* | 1.94* | 1.91* |
| Circle craft | 1.77* | 2.12* | | | | | |
| Composure | 2.42* | 1.46* | 0.66 | 0.44 | | | |
| Court spacing | 0.79* | 0.75* | 0.64* | 0.89* | 1.13* | 0.91* | 0.95* |

For every bib, the best focus is now 1.1–1.6× the median of the sessions
meant for her: GS 1.2, GA 1.3, WA 1.3, C 1.2, WD 1.6, GD 1.1, GK 1.3. No
session is best for more than two bibs. Court spacing stays at about half,
because it reaches the side only through the average of seven players, and
one player's own ceiling stops her long before her focus could match the
rest. It's a fair choice for a girl with little else left to learn.

For one real squad (the save), the per-bib picture depends on the individual
player: her ceilings, her habits, how far she has come. That ratio runs from
1.2× to about 3×, which is the natural variation the question allowed.

Understanding is faster again. With both slots on one concept, spacing tier
1→2 now moves about 44 points a week, against 14.5 originally.

To recheck after any change, run `node focus.mjs` (and `node focus.mjs save`
after `node gains.mjs <save>`).

## Refitted on the pass-chain engine (12 December 2026)

The chain (`src/chain.js`) became the match engine, so every figure was
measured again: `values.mjs` at 24 reps over 8 shards, and `playbook.mjs`.
The first attempt, on the chain as first adopted, found passing skills worth
nothing (a side +3 in accuracy, vision and feed gained 0.9 goals a match,
against 4.0 for marking). The engine was changed first: patience pays now,
and marking's share was trimmed (`docs/pass-chain-prototype.md`, version 8).
These figures are from that engine.

**What changed.** A tier of understanding is now worth, in goals a match:
circle work 2.25, transition 2.07, cover 1.93, ball choice 1.74, rebound box
1.71, deny front 1.44, lead timing 0.96, switching 0.57, spacing 0.50.
Circle work was nearly the cheapest concept and is now the dearest; spacing
is the weakest by far, because the chain chooses each pass from who is free
and the spread of the seven matters less. Six condition before a match costs
1.01 goals in that match.

**Squad sessions.** Each is again worth the mean week, 0.045 goals a match:

| Session | before (classic scales) | squadScale |
|---|---|---|
| Shooting practice | 1.13 | 0.40 → 1.60 |
| Passing and decisions | 3.01 | 0.51 → 0.77 |
| Footwork and leading | 6.49 | 2.27 → 1.58 |
| Marking and fronting | 3.66 | 1.40 → 1.73 |
| Rebounding | 4.55 | 1.94 → 1.93 |
| Court spacing | 2.02 | 3.11 → 4.00 (cap) |
| Circle craft | 8.92 | 2.95 → 1.49 |
| Defensive cover | 4.71 | 2.07 → 1.99 |
| Work rate / turnover | 3.67 | 0.84 → 1.03 |
| Conditioning | 13.16 | 2.77 → 1.90 (twice the mean, 0.090) |
| Composure | 2.74 | 1 (depends on habits) |

("Before" is ×100 goals a match on the chain with the old scales.) Court
spacing would need 7.9 to reach the mean, which would put a tier within two
weeks, so it is capped at 4 and stays at 0.026, about 57% of a week.

**Individual focus.** `focusScale`, fitted as before (target the mean of the
sessions meant for each bib, cap 3, Conditioning at twice): shooting 1.05,
passing 1.50, footwork 1.26, marking 0.97, rebounding 2.52, composure 1.24,
spacing 3 (cap), circle 0.98, cover 2.62, transition 2.39, conditioning
1.96. Best focus against the median for each bib: GS 1.7×, GA 2.3×, WA 1.5×,
C 1.3×, WD 1.1×, GD 1.1×, GK 1.7×. At GS and GA the best is Conditioning,
which is meant to be worth twice; leaving it out, each bib is within 1.5×.

**The playbook.** Every tactic now helps on its own, at sharpness 35 / 70
(goals a match): split line +1.85 / +2.51, channelling +1.38 / +1.81,
give and go (C) +0.75 / +1.07, circle rotation +0.73 / +0.95, overload
+0.69 / +0.96, feed the pocket +0.82 / +1.17, the hold, front cut and roll
off +0.41 to +0.62, clear and drive +0.13 / +0.31, screen and free +0.04 /
+0.15; all five set plays +5.3 at 70. The old finding that a first set play
makes the side worse no longer holds: the chain calls a play only where it
fits the picture. Screen and free is now the weakest choice by some way.
