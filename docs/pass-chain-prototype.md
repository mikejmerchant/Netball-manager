# Pass-chain prototype: results

11 December 2026. A measurement prototype; the game doesn't use it. The code
is in `tools/dev-harness/pass-chain/`, and how the live engine works is in
`docs/match-emulation.md`.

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

## What would be needed to adopt it

1. **Choose the shooting–midcourt balance.** Then fit the duel weights and
   the shot's weight together to the targets: goals, home edge, drilling
   dial, a strength slope of about 5.
2. **Strengthen the WD:** for example, give her a duel on the opposing
   WA's centre-pass lead, as in netball, where the WD marks the WA on the
   centre pass.
3. **Possession time.** A counter takes less time than a bring-out, so
   possessions per quarter should come from a clock, not a fixed 28.
4. **Speed.** 19 ms a match against 5: fine for a weekly league, slow for
   the harnesses. Profile scores can be worked out once a quarter instead
   of every pass.
5. **Display.** The highlights can draw the actual chain of passes, and
   the stats can count real feeds, circle entries and intercepts.
6. **Refit** the training scales, the fingerprint tests and the career's
   expected margin, as for any engine change.
