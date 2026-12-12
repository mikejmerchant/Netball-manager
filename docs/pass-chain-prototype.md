# Pass-chain engine: results

11 December 2026; version 2 the same day, versions 3 to 7 on 12 December.
It began as a measurement prototype in `tools/dev-harness/pass-chain/` and
became the game's match engine on 12 December (`src/chain.js`; see
"Adopted" near the end). The adapter, playback and the classic engine are
described in `docs/match-emulation.md`.

## What it is

Each possession is a short chain of passes up the court. It starts from a
centre pass, from bringing the ball out of defence, or from wherever the ball
was won back. Each pass is two duels:

- **The lead.** Each girl allowed in the target zone (offside rules) leads
  against her direct opponent: her off-ball profile (A) against her
  marker's contesting profile (C). The thrower picks one, and picks better
  with more ball-choice understanding.
- **The pass.** The thrower's on-ball profile (B) against the other
  defenders in that zone, helped by their cover understanding.

The shot reads the shooter's own marker for pressure, and the rebound is the
two circles against each other. Who has the ball next follows from what
happened. The live engine's set plays, plan, fronting, concepts, emphasis
and venue are carried over whole: each possession's edges are spread over
its passes so that the possession moves by exactly what it moves by now.

## It matches the live engine where it should

672 AI matches each, the same fixtures and seeds:

| | live | chain |
|---|---|---|
| goals a match | 43.1 (80%: 34–52) | 43.7 (34–53) |
| home edge | +0.35 | +0.21 (both within noise) |
| shooting accuracy | 64% | 64% |
| turnovers a side | 22.9 | 22.4 |
| drilling dial (drilled v raw, same squad) | 7.0 | 7.5 |
| goals of margin a point of squad strength | 4.6 (r² 0.53) | 5.2 (r² 0.62) |
| time a match | 5 ms | 19 ms |

Centre passes are now about 23 a side, because a side takes one only after
conceding and at the start of a quarter. The live engine gives each side 28
whatever the score. 41% of possessions start from a centre pass, 48% from
bringing the ball out, 7% from the centre third and 4% from the attacking
third (a short counter). 44% of lost balls go feeding the circle, 29% going
into the attacking third, and 28% further back.

## Which skills count (first tuning)

Goals of margin a match for +2 in one skill at one bib, by paired seeds
(2,016 matches a cell, standard error about 0.03):

```

LIVE: goals of margin a match for +2 (key skills marked *)
      shoot  lead  hold drive   accvision  feed  mark  icpt  rebd speed  stam
GS    2.02* 0.00  0.10* 0.00  1.06  0.00  0.00  0.00  0.00  0.23* 0.00  0.26 
GA    1.30* 0.09* 0.00  0.09* 0.62  0.00  0.09* 0.00  0.00  0.00  0.00  0.20 
WA    0.00  0.08* 0.00  0.08* 0.00  0.08* 0.08* 0.00  0.00  0.00  0.00  0.03 
C     0.00  0.00  0.00  0.00  0.17* 0.17* 0.00  0.00  0.00  0.00  0.00  0.29*
WD    0.00  0.00  0.00  0.00  0.00  0.00  0.00  0.08* 0.08* 0.00  0.08* 0.06 
GD    0.00  0.00  0.00  0.00  0.00  0.00  0.00  0.11* 0.11* 0.11* 0.00  0.05 
GK    0.00  0.00  0.00  0.00  0.00  0.00  0.00  0.08* 0.08* 0.08* 0.00  0.04 

CHAIN: goals of margin a match for +2 (key skills marked *)
      shoot  lead  hold drive   accvision  feed  mark  icpt  rebd speed  stam
GS    1.21* 0.03  0.08* 0.04  0.66  0.01  0.02 -0.03 -0.01  0.16*-0.01  0.18 
GA    1.71* 0.13* 0.08  0.09* 0.91  0.11  0.02*-0.01 -0.00  0.09  0.12  0.41 
WA    0.00  0.03* 0.00  0.04* 0.01  0.01* 0.01* 0.06  0.04  0.00  0.05  0.07 
C     0.00  0.02  0.00  0.03  0.01* 0.05* 0.01  0.07  0.05  0.00  0.08  0.11*
WD    0.00  0.01  0.00  0.01 -0.00  0.00 -0.00  0.00*-0.01* 0.00  0.02* 0.03 
GD    0.00 -0.02  0.00 -0.04  0.01 -0.04  0.00  0.19* 0.12* 0.09* 0.04 -0.03 
```

- **Every skill is now wired to the court.** In the live engine, 47 cells
  are zero by construction. In the chain every cell has a path, and a WA's
  and C's marking, intercepting and speed count (0.04–0.08) for the first
  time.
- **But at this tuning, passing and leading barely register in the
  midcourt.** 21 of 76 cells clear the noise against 29 live. The duel
  weights were set low to match the live engine's strength slope, and the
  shot (0.07 a point of accuracy) still dominates: a GS's shooting is worth
  about 25 times a WA's passing.

## Turning up the midcourt

Midcourt duels up (`K_LEAD` 0.3 → 0.55, `K_PASS` 0.25 → 0.6), and the
shot's weight down (0.07 → 0.04 a point). Goals stay at 41.4, the home edge
at +0.55 and the drilling dial at about 7. The strength slope rises to
6.2. Twelve representative cells, re-measured:

| cell | live | chain | chain, turned up |
|---|---|---|---|
| GS shooting | 2.02 | 1.21 | 0.71 |
| GA feed | 0.09 | 0.02 | 0.06 |
| WA feed | 0.08 | 0.01 | 0.05 |
| WA leading | 0.08 | 0.03 | 0.04 (±0.04) |
| WA marking | 0 | 0.06 | 0.06 |
| C accuracy | 0.17 | 0.01 | 0.08 |
| C feed | 0 | 0.01 | 0.08 |
| C marking | 0 | 0.07 | 0.08 |
| WD accuracy | 0 | 0 | 0.05 |
| WD marking | 0.08 | 0 | 0.05 (±0.05) |
| GD marking | 0.11 | 0.19 | 0.39 |
| GK accuracy | 0 | −0.01 | 0.05 |

Passing now counts at every bib, the WD's and GK's included. Shooting is
worth about ten times a midcourt pass, not twenty-five.

**The real decision is this balance:** how much a great shooter should be
worth against a great midcourt. It's a setting, not a limit of the design.
The WD is the weakest bib in both tunings: she meets the opposing WA only
on the possessions that pass through her, and her own passing only on
bring-outs.

## What only the chain can report

One match (`report.mjs`):

```
Trafford Juniors 24 – 20 Marple Meadows

Trafford Juniors in attack
  goals from centre passes 11 of 21, from the ball won back 13 of 35
  lost the ball: 7 feeding the circle, 4 into the attacking third, 2 bringing it out, 1 in the centre third
  Cerys (GS) against Alyssa (GK): received 17 of the 20 passes meant for her
  Tia (C) against Felicity (C): received 16 of the 19 passes meant for her
  Evelyn (GA) against Yasmin (GD): received 13 of the 14 passes meant for her
  Pippa (WA) against Gracie (WD): received 12 of the 12 passes meant for her
  Evelyn (GA) against Darcey (GD): received 10 of the 12 passes meant for her
  Laura (GS) against Alyssa (GK): received 11 of the 11 passes meant for her

Marple Meadows in attack
  goals from centre passes 11 of 26, from the ball won back 9 of 30
  lost the ball: 6 feeding the circle, 5 in the centre third, 5 into the attacking third, 3 bringing it out, 2 off the centre pass
  Felicity (C) against Tia (C): received 13 of the 17 passes meant for her
  Alice (GA) against Maisie (GD): received 12 of the 13 passes meant for her
  Poppy (GS) against Hannah (GK): received 10 of the 12 passes meant for her
  Kavya (GS) against Esme (GK): received 10 of the 11 passes meant for her
  Alice (GA) against Esme (GD): received 7 of the 10 passes meant for her  <- losing this duel
  Aarni (GS) against Esme (GK): received 8 of the 9 passes meant for her
```

## Version 2: the WD, a clock, and patient sides

Three changes, made at the user's request:

- **The WD defends the WA's passes as well as her leads.** The girl marking
  the thrower now defends the pass: she is part of the pass defence
  (`W_PRESS`) and has her own pull on top (`K_PRESS`: hands over the ball,
  the lane blocked). So the WD stops the WA from receiving from the C (the
  lead duel, as before) and also hurries the WA's feeds into the circle.
  The help defence comes from the zone the ball leaves as well as the zone
  it enters. That puts the WD in the help on circle feeds, and the GD on
  the GA's feeds.
- **A clock.** A quarter lasts 15 minutes. A pass takes 5.5 seconds, a
  shot 4, a centre pass 12 to set up and other restarts 4. A side that
  keeps the ball longer gets fewer possessions in a quarter, and so does
  its opponent.
- **Patient sides work the ball.** Each side sets a bar: a forward lead
  below it isn't forced. The ball goes square or back instead, up to 4
  passes a possession, or out of the circle to be fed again when the
  shooter's position is poor. The bar rises with how well the side passes
  (`WORK_SKILL`), and a little with ball-choice understanding. A side that
  passes well can afford to recycle the ball, and a poor one forces
  whatever is on. Position in the circle adds to the chance of scoring
  (`K_POS`).

### Better passing sides keep the ball and get better shots

672 AI matches. Home sides are sorted into thirds by how much better their
seven players pass than their opponents' (on-ball profile B):

| home side | passes a possession | intercepted | share of the clock on the ball | shot position | passes worked before a shot | shots scored |
|---|---|---|---|---|---|---|
| worse passers (−1.7) | 3.8 | 6.4% of passes | 47% | 0.04 | 1.00 | 59% |
| level | 4.2 | 4.1% | 50% | 0.36 | 1.21 | 67% |
| better passers (+1.7) | 4.7 | 2.4% | 53% | 0.73 | 1.54 | 72% |

Before the patience bar, this was the wrong way round: better sides had
better leads, so they had less reason to work the ball. Their chains were
shorter, 4.1 passes against 4.7.

### The WD now counts

`wd.mjs` plays the same 672 matches twice. The second time, one defender's
marking, intercepting and speed are each 3 points higher. Pass rates are far
less noisy than margins:

| defender improved | passes to the WA complete | the WA's feeds into the circle complete | all circle feeds | goals of margin a match |
|---|---|---|---|---|
| none | 93.3% | 79.2% | 79.3% | — |
| **WD** | 92.6% | **72.9%** | 77.3% | **1.00** |
| C | 92.8% | 76.9% | 78.2% | 0.86 |
| GD | 92.9% | 77.8% | 77.3% | 2.20 |
| WA (defending the C) | 92.9% | 78.3% | 78.8% | 0.76 |

Before these changes, the WD was the weakest bib: 0.05 goals for +2
marking. In this test her first version was worth 0.68 goals, and she took
1.5 points off the WA's feeds. Now she does the most of any defender to
stop the WA's feeds, and she is worth more than the C. The GD is still
worth most, because she marks a shooter.

The cells (`cells.mjs`) are noisier with the clock: the standard error at
2,016 matches is about 0.07, not 0.03. That's because one changed
possession now also shifts every later possession's time. Measuring single
midcourt skills by margin needs about four times the matches now. Pass
rates, as in `wd.mjs`, are the better instrument.

### Against the targets (672 matches)

| | live | chain v1 | chain v2 |
|---|---|---|---|
| goals a match | 43.1 (34–52) | 43.7 (34–53) | 43.1 (32–55) |
| home edge | +0.35 | +0.21 | +0.66 (noisy) |
| shooting accuracy | 64% | 64% | 65% |
| turnovers a side | 22.9 | 22.4 | 24.1 |
| possessions a side | 56 | 56 | 56.6 (from the clock) |
| seconds a possession | — | — | 32.5 |
| drilling dial | 7.0 | 7.5 | 8.0 |
| strength slope | 4.6 (r² 0.53) | 5.2 (0.62) | 6.8 (0.72); 5.7 on half the sample |
| time a match | 5 ms | 19 ms | 52 ms |

The strength slope and the spread of scores are wider than live. Skill now
pays three ways: more passes complete, more possession and better shots.
Flattening it means turning the duels down (`K_LEAD`, `K_PASS`), which also
weakens the WD. That is the same shooting–midcourt balance as before, and it
belongs to the refit.

## Version 3: early passes, getting clear, and the balance

Time on the ball is not a mark of a good side. Version 3 models how good
sides play instead:

- **Early passes.** When the thrower lands, each girl allowed in the next
  third leads against her marker. That is what the thrower sees. She holds
  the ball before releasing it: about 1.2 seconds over an easy decision.
  Vision and ball-choice understanding make that shorter (`DEC_*`), and it
  grows when nothing is plainly on (`HESITATE`). Every lead fades while she
  holds (`FADE`). So an early pass meets a receiver who is still clear of
  her marker, and it is more likely to arrive, with the shooter in a better
  position.
- **Getting clear.** A side whose players lead well (off-ball profile A)
  has good options as soon as the ball lands, so its passers don't hesitate.
- **A fine passer in a poor side** can hold the ball within her three
  seconds when nothing is on, and let her side move again: a fresh look, for
  2 seconds (`HOLD_*`). An average passer does this about one time in four;
  a good one about three times in five.
- **Patient build-up**, as before. A good side recycles the ball rather than
  force a pass into a poor lead.

The ball must be touched in every third, so the shortest route to a shot is
fixed: three passes from a centre pass, four from defence. Good sides show
it in time and in what they do when nothing is on, not in fewer passes.

### What a good ball game looks like now (672 matches)

Home sides are sorted into thirds by passing and getting clear (profiles B
and A) against their opponents:

| | hold a pass | intercepted | direct attacks: passes, seconds to the shot | recycles and holds a possession | shot position | shots scored | possessions that reach a shot |
|---|---|---|---|---|---|---|---|
| worse (−1.7) | 1.58 s | 7.9% | 3.28, 30.5 s | 0.75 | −0.26 | 59% | 52% |
| level | 1.33 s | 5.1% | 3.33, 29.4 s | 0.97 | 0.15 | 63% | 61% |
| better (+1.7) | 1.15 s | 2.8% | 3.34, 28.3 s | 1.29 | 0.58 | 69% | 69% |

Better sides release sooner, lose the ball less and reach the shot sooner
when it is on. When it isn't, they recycle the ball more, and their shooters
end up in better positions.

### The centre court now counts about as much as shooting

`importance.mjs` plays the same 1,344 matches twice. The second time, one
home player is +2 in every skill. The number is the goals of margin that
gains, with a standard error of about 0.17:

| bib | live | chain v3 |
|---|---|---|
| GS | 2.27 | 1.67 |
| GA | 1.52 | 1.34 |
| WA | 0.34 | 0.69 |
| C | 0.43 | 1.09 |
| WD | 0.56 | 0.87 |
| GD | 0.64 | 1.49 |
| GK | 0.87 | 1.35 |
| **shooters (GS+GA)** | 3.80 | 3.01 |
| **centre court (WA+C+WD)** | 1.32 | 2.65 |
| **centre court ÷ shooters** | **0.35** | **0.88** |

How it got there:
- shooting accuracy now counts 0.015 a point, against 0.04 in v2 and 0.07
  live;
- the shooter's position in the circle counts more (0.06 a unit);
- the base chance of each pass was raised to keep goals and turnovers.

A better WD still takes about 5 points off the WA's circle feeds (81.9% →
77.0%), more than a better C (80.2%).

### Against the targets (672 matches)

| | live | chain v3 |
|---|---|---|
| goals a match | 43.1 (34–52) | 44.0 (33–55) |
| home edge | +0.35 | +0.62 (noisy) |
| shooting accuracy | 64% | 63% |
| turnovers a side | 22.9 | 22.8 |
| possessions a side | 56 | 57.1 |
| drilling dial | 7.0 | 7.8 |
| strength slope | 4.6 | 6.1 (r² 0.70) |

## Version 4: every player feature through the mechanics

An audit of what the chain reads found three gaps. Height counted for
nothing: neither the chain nor the live results engine read it, yet the 2D
match view uses it for blocks and rebounds, and the post-match notes give it
as a reason a shooter scored freely. Spacing, lead timing and switching were
flat bonuses copied from the live engine. Four habits were random penalties
on a pass. Version 4 puts each of them where it acts on a court:

- **Height**, between the two girls in a duel:
  - the lead into the circle (the high ball over her marker), 0.25 units of
    lead per 10 cm;
  - a little elsewhere (0.05);
  - pressure on the shot (0.03 per 10 cm);
  - the rebound (0.04 per 10 cm, circle against circle).
- **Lead timing:** leads fade more slowly while the thrower holds the ball.
- **Spacing:** the help defence is weaker.
- **Switching:** after a hold or a recycle, the defence re-marks, so the
  fresh look is worth less.
- **Panics on the count:** when pressed, she can't hold. She throws at once
  to whoever she sees first, and the pass is rushed.
- **Throws into traffic:** she won't recycle. She forces a poor lead, and a
  lost ball is more likely to be picked off.
- **Doesn't clear:** after passing, she and her marker clog the space for the
  next pass, and her own lead is weaker.
- **Leads to the ball:** her lead is easier to read and intercept.
- **Fades in the last quarter:** her marking loosens in the fourth quarter,
  on top of tiring.
- **Holding** now counts in the WA's lead as well as the GS's and GA's.

A habit's turnover is put down to the girl who has it, so a report can name
it honestly. "Drifts" and the defensive and transition habits stay as
random lapses, as before.

### What each feature is worth

`features.mjs` plays the same 672 matches twice, once with the home side
changed in one way, and reports the goals of margin gained:

| change | live | chain v4 |
|---|---|---|
| GS 10 cm taller | 0 | 0.76 ±0.15 |
| GA 10 cm taller | 0 | 0.56 |
| GK 10 cm taller | 0 | 0.48 |
| GD 10 cm taller | 0 | 0.44 |
| WA 10 cm taller | 0 | 0.04 (as intended: midcourt is speed and timing) |
| lead timing, whole side +1 tier | 0.22 ±0.09 | 0.15 ±0.10 |
| spacing +1 tier | 0.07 | 0.05 |
| switching +1 tier | 0.29 | 0.16 ±0.14 |
| ball choice +1 tier | 0.13 | 0.43 ±0.20 |
| whole side panics on the count | −0.75 ±0.18 | −0.95 ±0.25 |
| whole side throws into traffic | −0.80 | −0.65 |
| whole side doesn't clear | −0.72 | −1.15 |
| whole side leads to the ball | −0.75 | −0.53 |
| whole side fades in the last quarter | 0 (not in AI matches) | −0.38 ±0.07 |

10 cm is about two standard deviations of height in a U13 squad, worth about
half of a whole-player +2 at the GS. Height can't be trained, so it shapes
which girl suits which bib without deciding matches. The concepts were
scaled back to about their live sizes after a first pass made them three
times stronger, which would have upset the training balance fitted earlier.
Ball choice is the strongest: it drives the pick, the decision speed and
the side's patience.

### Against the targets (672 matches) and the balance

| | live | chain v4 |
|---|---|---|
| goals a match | 43.1 | 44.3 (33–56) |
| home edge | +0.35 | +0.59 |
| turnovers a side | 22.9 | 23.4 |
| drilling dial | 7.0 | 8.0 |
| strength slope | 4.6 | 6.4 (r² 0.69) |
| centre court ÷ shooters (`importance.mjs`) | 0.35 | 0.85 |

Whole player +2, by bib:

| GS | GA | WA | C | WD | GD | GK |
|---|---|---|---|---|---|---|
| 1.46 | 1.11 | 0.55 | 0.91 | 0.72 | 1.41 | 1.21 |

## Version 5: strength slope and home edge

**The strength slope.** Every skill effect was scaled by 0.72: the lead,
pass and pressure duels, the shot's slope and the keeper's pressure, shot
position, the rebound, height and patience. A point of squad strength is now
worth 4.96 goals of margin, against 6.4 before and 4.6 live. Because all of
them are scaled alike, the balance stays where it was: the centre court is
worth 0.86 of the shooters.

| 0.72× | value |
|---|---|
| goals a match | 43.8 (80%: 33–55) |
| turnovers a side | 23.7 |
| strength slope | 4.96 (r² 0.57) |
| drilling dial | 8.3 |

Whole player +2, by bib (1,344 matches each, ±0.17):

| GS | GA | WA | C | WD |
|---|---|---|---|---|
| 1.15 | 0.96 | 0.62 | 0.67 | 0.53 |

Shooters 2.11, centre court 1.82: a ratio of 0.86. Other scalings tried, on
12 leagues: 0.85× gave a slope of 5.61, 0.65× gave 4.47.

**The home edge was already right.** `venue.mjs` plays every match twice,
once with the home side's venue edge and once without. That measures the
edge itself at **0.54 ±0.09** goals, against the 0.5 target. With no venue
edge at all, home sides come out level (−0.11), so the model has no hidden
home bias. The +0.6 to +0.8 that `compare.mjs` reported was noise: at 672
matches its home edge has a standard error of about 0.3.

**Still open:**
- The drilling dial, at 8.3 against 7.0 live: the set-play edges were not
  scaled.
- Ball choice, now the strongest concept at +0.67 goals a tier: its
  decision and pick terms were not scaled either.

Height and the other concepts, at the new scale:

| 10 cm taller | goals | concept +1 tier | goals |
|---|---|---|---|
| GS | 0.53 | lead timing | 0.25 |
| GA | 0.48 | spacing | 0.14 |
| GK | 0.47 | switching | 0.10 |
| GD | 0.44 | ball choice | 0.67 |
| WA | −0.08 (nothing) | | |

## Version 6: drilling dial and ball choice

**The drilling dial.** The set-play edges carried over from the live model
(the play called, its execution, and the side's standing habits) are now
scaled by `PLAY_MUL` 0.8. A fully drilled side beats a raw copy of itself by
**6.88** goals, against 8.3 before and 7.0 live. At 0.75× it read 6.94
before the ball-choice change, then 6.50 after it, because ball choice also
decides how often a side calls the right play.

**Ball choice.** Its three mechanics were halved:
- the pick (`BETA_CHOICE` 1.0 → 0.7);
- the decision speed (`DEC_CHOICE` 0.3 → 0.2);
- patience (`WORK_CHOICE` 0.2 → 0.15).

A whole side +1 tier is now worth **+0.34 ±0.12** goals, against +0.67
before and 0.08–0.13 live. That is still the strongest concept, as it should
be in a model built on decisions. Most of the rest comes through set plays:
with them switched off it is worth +0.29.

### Against the targets (672 matches)

| | live | chain v6 |
|---|---|---|
| goals a match | 43.1 (34–52) | 43.2 (32–54) |
| home edge (raw; paired: 0.54 ±0.09 in v5) | +0.35 | +0.54 |
| turnovers a side | 22.9 | 24.5 |
| strength slope | 4.6 | 5.2 |
| drilling dial | 7.0 | 6.9 |

Whole player +2 (1,344 matches, ±0.17), with set plays at 0.75×:

| GS | GA | WA | C | WD |
|---|---|---|---|---|
| 1.02 | 0.94 | 0.56 | 0.71 | 0.69 |

Centre court 1.96 against shooters 1.96: a ratio of 1.0. Within the
noise, that matches the 0.86 in v5 (each bib ±0.17). The shooters have
drifted down a little, so the next refit should check it on a larger run.

Turnovers are up by one a side, to 24.5: poorer picks with less ball
choice. That can be put back with the base pass chances when the model
moves into `src/`.

## Version 7: personality on court, captaincy, morale and the clock

Before this, temperament reached a match as one multiplier, from 0.85 to
1.18, on everything a girl did. A nervy girl in a tight fourth quarter
marked worse as well as shot worse. A leader lifted only herself, though
her description says she lifts the players around her. Captaincy and
morale never reached the match.

**Four dials.** Each possession, each girl has four dials, set by her
temperament and the match situation (`mindOf`):

| dial | what it moves in the chain |
|---|---|
| composure | how long she holds; the chance a pressed pass is panicked; her shooting |
| appetite | how hard she leads for the ball, so whether it comes to her |
| effort | her contest (marking) |
| risk | her bar for forcing a pass rather than recycling |

**Pressure** is a close score late: within 4 goals (half within 7), in the
third quarter (half), the fourth (full) and its last 3 minutes (1.5×).

**By temperament:**
- **Nervy:** under pressure, composure and appetite fall. She hesitates,
  panics, shoots worse and stops offering. Straight after her own mistake,
  and when the other side is on a run of three, it gets worse. In a
  comfortable game she's fine. Her marking is unchanged.
- **Front-runner:** ahead, or on a run, she plays with confidence. Behind,
  or beaten by her marker, she hides: her appetite and effort fall.
- **Battler:** behind, more effort and appetite, and more risk.
- **Leader:** steadies the girls around her, more when tight and late, and
  half as much again on the centre pass after conceding. Full effect with
  the armband, half without.
- **Big-game player:** sharper against a stronger side; coasts against a
  weaker one.
- **Steady:** no swings, and a mistake does not follow her.

**Captaincy.** The armband carries the captain's temperament to the side,
in the same ranking the career uses for the squad's mood (`CAPTAIN_SQUAD`):
a leader best, a nervy girl worst. An AI side's captain is its girl with
the most quarters played, so the choice never peeks at hidden traits.

**Morale.** Below 45, a girl loses effort and appetite in proportion. It is
passed in for the managed side only; AI sides play at neutral.

**The clock as a tactic.** In the last 4 minutes, within 8 goals, a side
ahead raises its bar for forcing a pass and keeps the ball longer. That time
is on the clock and doesn't fade the leads. A side behind lowers its bar
and hurries. Better ball choice manages either better.

**Plumbing.** `createMatch` takes `captains` and `morale`, and the app
passes the managed club's captain and each girl's morale. The live model
reads neither: its results and the fingerprint tests are unchanged.

### What it does (paired seeds, 1,344 matches)

One girl, steady against each temperament (`temperament.mjs`), in goals of
margin:

| | nervy | front-runner | battler | leader | big-game |
|---|---|---|---|---|---|
| GS, chain | −0.55 | −0.04 | +0.21 | +0.29 | +0.10 |
| GS, live | −0.78 | −0.33 | +0.18 | +0.16 | +0.09 |
| C, chain | +0.18 | +0.04 | −0.08 | +0.16 | −0.03 |
| GK, chain | +0.09 | −0.05 | −0.04 | 0.00 | +0.09 |

Each value is ±0.1–0.2. The defenders' figures are near zero because
nerves now leave her marking alone.

The behaviour shows where a manager can see it. A nervy GS under pressure
takes fewer shots (297 against 356 for the same girl steady) and scores
58% of them, against 63%. A nervy C receives 0.26 passes a pressured
possession, against 0.33.

| change (`features.mjs`) | goals |
|---|---|
| C captain, a leader | +0.52 |
| C captain, steady | +0.15 |
| C captain, nervy | −0.24 |
| whole squad morale 40 | −0.23 |
| whole squad morale 20 | −1.03 |

So a leader with the armband is worth about +0.4 goals over a steady
captain, and a nervy captain costs about −0.4.

The clock, in the last 4 minutes within 8 goals (12 leagues):

| | seconds a possession | recycles | turnovers | scored |
|---|---|---|---|---|
| ahead | 41.2 | 1.35 | 35% | 43% |
| behind | 27.2 | 0.13 | 37% | 36% |

### Against the targets (672 matches)

| | live | chain v7 |
|---|---|---|
| goals a match | 43.1 | 43.5 (33–54) |
| home edge (raw; paired 0.62 ±0.13) | +0.35 | +0.45 |
| turnovers a side | 22.9 | 23.0 |
| strength slope | 4.6 | 5.7 |
| drilling dial | 7.0 | 8.1 |
| centre court ÷ shooters | 0.35 | 0.98 (GS 1.39, GA 1.14, WA 0.85, C 0.83, WD 0.80) |

**Drift to fix in the refit.**
- The strength slope has crept back to 5.7. Front-runners and a side
  slowing the clock both favour whoever is ahead, usually the stronger side.
- The drilling dial reads 8.1. It moves by about ±0.5 between runs.

Both want a small trim (skill scale 0.72 → about 0.68, set plays 0.8 →
0.75) once the model is in `src/`.

**Not yet wired: personality change.** Each possession now carries its
`pressure`, and each pass its thrower and receiver. The career's weekly
personality update (`personalityWeek`) can count a girl's touches, errors
and shots in pressured moments instead of only the result. A nervy girl who
keeps taking the ball in close games earns her calm. That belongs to the
move into `src/`.

## Pressure moments in the weekly personality update

Both engines now mark **pressure moments**: possessions where the score is
close and the clock is late (`matchPressure` in `src/emulate.js`: within 4
goals counts fully, within 7 half; Q4 counts fully, the last fifth of Q4
1.5 times, Q3 half). The chain's composure dial uses the same function, so
the moments that change how a girl plays are the moments she is judged on.

`creditPossession` (`src/emulate-match.js`) counts, for each girl, every
possession she is on court for and, for pressure moments, what she did in
them (passes, shots, goals, balls won, turnovers and penalties). After the
match `pressureVerdict` (`src/career.js`) sets her plays per pressure moment
against her plays in the rest of her match, allowing for chance, so a quiet
GD is not called missing and a busy C is not excused. At least 8 moments
and 10 other possessions are needed, otherwise there is no verdict.

The weekly update then uses the verdict instead of the bare result:

- **nervy**: stood up, calm +1 (+0.5 with a goal or a ball won); wilted,
  calm −0.5. A close game with neither verdict still adds 0.25 unless lost.
- **front-runner behind**: a comeback is still grit +2; standing up in a
  defeat is grit +1 and no scar; a defeat in which she wilted scars more
  (+0.5).
- **steady**: standing up adds 0.5 towards leader, beside captaincy and
  mentoring.

Verdicts by temperament (12-league seasons, girls with a verdict):

| | live stood | live wilted | chain stood | chain wilted |
|---|---|---|---|---|
| steady | 46% | 24% | 57% | 21% |
| battler | 53% | 21% | 55% | 21% |
| front-runner | 53% | 25% | 45% | 31% |
| big game | 44% | 25% | 57% | 16% |
| leader | 58% | 19% | 55% | 22% |
| nervy | 52% | 20% | 42% | 20% |

In the chain a nervy girl stands up least often and a front-runner wilts
most, as their composure dials say. The classic engine has no composure
dial, so there the verdict was mostly noise. Since the chain went live
(below), the verdict follows her nerve.

## Version 8: patience that pays, and marking trimmed (12 Dec 2026)

The training-value measurement on the live chain found the passing skills
worth nothing or less: +2 accuracy for a WD cost 0.12 goals a match. The
whole side +3 in accuracy, feed and vision was worth 0.9 goals, and +3
marking alone 4.0. Two causes:

- **Patience didn't pay.** A side's bar for "good enough" rose with its
  passing (`WORK_SKILL`), so good passers turned down options, held and
  recycled. Possessions went from 32 s to 44 s and the leads faded.
- **Marking counted several times in every pass.** It weighed 40-45% of a
  defender's contest, and the contest counts in each lead duel, the help,
  the shot and the circle. The pressure on the thrower was also the
  presser's alone.

What changed (`src/chain.js`):

- **A judged decision.** The side compares the chance of the pass in front
  of it with the chance of a safe pass back followed by a fresh look (the
  best lead its girls would usually get). It recycles when that is clearly
  better (`WORK_EDGE` 0.1). Ball-choice understanding sharpens the
  judgement, a risk-taker forces more, and the clock tactics still lean it.
  A good side is now patient only when nothing is on.
- **Pressure is a duel.** The thrower's passing counts against the girl
  pressing her (`PRESS_DUEL`).
- **Reading the play** (vision) takes part of marking's share of a contest.
  Marking goes from 0.40-0.45 to 0.22-0.24.
- **Recalibrated.** The new rules made skill count for more, so every
  skill effect was scaled by 0.62 and then 0.88. The shot's slope went to
  0.016, the bases up 0.08, the shot's base to 0.65 and a pass's time to
  3.5 s.

Whole side +3, by paired seeds (goals of margin a match):

| skill | before | after |
|---|---|---|
| accuracy + feed + vision | 0.9 | 5.2 (before the rescale) |
| accuracy | about 0 | 1.6 (672 fixtures) |
| marking | 4.0 (5.8 with patience fixed) | 2.0 (672 fixtures) |
| vision | | 2.9 |
| intercepting | | 2.4 |
| leading | | 1.1 |
| shooting | | 0.9 |

Vision is now the most valuable single skill: it counts in getting clear,
passing, decisions and, now, defending.

On 12 leagues (672 matches): goals 43.4, home edge 0.53, shooting 64%,
turnovers 24.0 a side, strength slope 5.79, drilling dial 9.0. Better
passing sides shoot directly more (58% of shots against 38% for the
worse), take less time over it and recycle less. The centre court is at
0.85 of the shooters (10 leagues; it had risen to 1.16). Matches take
15.6 ms, as the side now looks again before each possible recycle.
`passing.mjs` measures this.

## Adopted: the chain is the match engine (12 Dec 2026)

`src/chain.js` is the live match engine. `createMatch` and `playAIMatch`
use `playMatchChain` unless they are given another `matchModel`. The
classic model, `playMatch` in `src/emulate.js`, is kept for comparison:
`tools/dev-harness/pass-chain/chain.mjs` re-exports the engine and exports
the classic one as `classic`, and the harnesses take `classic` (or `live`,
as before) to play it.

What changed to make it live:

- **Speed.** A girl's profile score (the geometric mean over her skills,
  times her fit for the bib) cannot change during a match, so it is worked
  out once per girl, bib and profile and kept against the match's own
  agent. 33 ms a match fell to 11 (the classic engine takes 7, cloning the
  clubs included), with identical results.
- **Stats from the real passes.** `passPlan` and `breakdownBibs`
  (`src/picture.js`) read the chain when the possession has one. Passes are
  credited to the girls who threw them, and the feed to the girl whose pass
  the shooter caught. The ball lost goes against the girl who had it, the
  interception or the ball forced to the defender who came away with it,
  and a penalty to the girl on the ball. Under the classic model a held
  ball was always the C's and stepping always the WA's.
- **The picture follows.** The court still draws a set-play pattern, but
  the ball is moved to the chain's feeder before the shot, and to the
  chain's girl before a breakdown. Held ball, stepping, contact and offside
  are drawn on the girl who really did it. Checked on 5,456 possessions:
  every one draws.
- **Players' player refitted.** Crediting the real passes moved the feeds:
  the C and GA now feed the circle more and the WA less. Without a refit the
  award went to the WA or C 45% of the time and the GS 4%. `BIB_DAY`
  (`src/content.js`) was refitted so each bib wins 13-16% (WD 11%).
- **Expected margin.** `expectedMargin` (`src/career.js`) went from 5.3 to
  6.5 goals a point of squad strength. On the same fixtures the chain gives
  5.74 where the classic gave 4.68.
- **Fingerprints** were updated (`tests/engine.test.mjs`,
  `tests/trust-on-court.test.mjs`), and the help screenshots were retaken
  from the game itself.

- **Training scales** were refitted on the chain (`docs/training-audit.md`,
  "Refitted on the pass-chain engine"): every squad session is again worth
  the same week, Court spacing apart (capped), and every tactic in the
  playbook now helps on its own.

On 12 leagues (672 matches):

| | classic | chain |
|---|---|---|
| goals a match | 43.0 | 43.5 |
| home edge | 0.42 | 0.45 (paired 0.62) |
| shooting accuracy | 64% | 63% |
| turnovers a side | 23.0 | 23.0 |
| strength slope | 4.68 (r² 0.53) | 5.74 (r² 0.66) |
| drilling dial | 6.93 | 8.11 |

- **The whole chain on court** (12 Dec 2026). `buildPicture` draws a chain
  possession pass by pass, from where the ball was won. The receiver leads
  into the zone, fast if she won her lead and slow if not. The thrower holds
  for her decision time, and the side moves up behind the ball. A recycle
  goes back out, and a lost pass is drawn where it was lost. Checked on
  15,013 drawn passes: none crosses a whole third, the ball never jumps, the
  median pass is 6.5 m, and a highlight lasts 64 ticks against 77 for the
  set-play picture (`tests/chain-picture.test.mjs`).
- **Both sides' morale** (12 Dec 2026). Every girl's state of mind was
  already worked out on both sides, but only the managed side's morale was
  passed in, so an opponent's low morale never cost her side anything (and
  neither side's did in AI fixtures). `clubMorale` now passes both.
  Measured on 336 paired fixtures, the side that changes is the side
  affected, by the same amount either way round within the noise:

  | whole side | home side changed | away side changed |
  |---|---|---|
  | nervy | −1.29 | +1.43 |
  | leader | +1.37 | −0.97 |
  | battler (168) | +0.54 | −0.49 |
  | front-runner (168) | −0.55 | +1.10 |
  | morale 20 (168) | −0.96 | +1.69 |

  (Home margin, against both sides steady; standard error about 0.3 at 336
  fixtures and 0.45 at 168.)

Left for later:

- **Report the chain.** The stats could show circle entries, where each side
  lost the ball, and the duels by name (as `report.mjs` does).

## What was needed to adopt it

1. ~~Choose the shooting–midcourt balance~~: version 3 sets the centre
   court at about 0.9 of the shooters. Confirm it is wanted, since a great
   shooter is now worth about two-thirds of what she is live.
2. ~~Strengthen the WD~~ and ~~possession time~~: done in version 2.
3. ~~Flatten the strength slope~~ and ~~check the home edge~~: version 5.
   ~~The drilling dial and ball choice~~: version 6.
4. ~~Speed~~: profile scores cached, 11 ms a match.
5. ~~Height in the live engine~~: done in both engines.
6. ~~Display~~: real feeds and intercepts in the stats, and the whole chain
   on court.
7. ~~Refit~~ the training scales, the fingerprint tests and the career's
   expected margin.
