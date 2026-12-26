# Zone defence on the court

24 Dec 2026, branch `claude/confident-allen-rfjr2b`. It implements the
"Zone Defence Emulation" specification (v1.0) and replaces the earlier
zone, whose write-up is in the history of this file (commit 3bc4806).

- Tactics: `src/zone.js`
- Where they meet the board and the races: `src/court-grid.js`
- When the ball is thrown and caught: `src/chain.js`
- Acceptance tests: `tests/zone.test.mjs`
- Measurements: `node tools/zone-report.mjs [possessions] [--attack=name] [--json]`

## In short

- The zone is now a coordinated team shape: five responsibilities, six
  states, moved by events, with reaction delays. All six acceptance
  scenarios pass.
- It changes what the attack can do. With evenly matched squads it closes
  forward options in all three channels, moves the ball sideways and takes
  nearly four times as many passes in the lanes.
- It pays for that at the catch. Fewer catches are contested, and the ball
  reaches the circle about a second sooner.
- A spare defender stands off, looks out of it, and goes when the ball is in
  the air. That was the missing piece (see "Defenders who stand off").
- **Over whole matches it is a little worse than one on one:** 2.7 ± 2.4 goals
  a match on the margin (192 matches). An earlier note here said level, on the
  first 96; the next 96 did not bear that out.
- It suits a team with weak markers. Knowing the plan helped on one set of
  squads and not on the next. One on one is much the better defence against
  players who read the game or pass badly.
- One on one was unchanged, seed for seed, by the zone. (On 24 Dec 2026 it
  took the same correction to who won the ball; its figures did not move.)
- A possession takes about half the time it did one on one, and about a
  tenth of the time it did against a zone.

## Where the specification went

Nothing was rewritten that could be reused. The spec's four components map
on to the code like this:

| Specification | Code | New or reused |
|---|---|---|
| Court geometry (§3) | `zone.js`: `AREAS`, `ADJACENT`, `areaOf` | New. The 12 × 5 board is kept; areas are read off it |
| Tactical state machine (§5) | `zone.js`: `STATES`, `TRANSITIONS`, `onRelease`, `onCatch` | New |
| Role allocator (§4, §6) | `zone.js`: `shapeOf`, `allocate`; `court-grid.js`: `zoneForm` | New. Replaces the greedy cell-by-cell placement |
| Reaction delays (§5) | `court-grid.js`: `zoneDelay`, honoured by `advanceCourt` | New rule on existing numbers (`TRANS`, the `helpCover` skill) |
| Geometric influence (§7) | `zone.js`: `passOf`, `influence`; applied in `raceFor` | New. It says who goes for a lane or a catch |
| Race resolution (§7, §8) | `court-grid.js`: `raceFor`, `tipRace` | Reused |
| Possession engine (§8, §9) | `chain.js`: `passOdds`, `resolveChain` | Reused. Two calls added: ball thrown, ball caught |
| Attacking decisions (§10) | `chain.js`: the passer's own valuation of each option | Reused, unchanged |
| Metrics (§11) | `tools/zone-report.mjs` | Rewritten |

`zone.js` draws no random numbers, knows no player's skills, moves nobody
and runs no race. It can be tested on its own.

## How it works

**The court.** Three channels by three bands, plus the circle: ten areas.
Which areas touch is written out. A defender's responsibility reaches her
own area and the ones touching it.

**Who is in it.** Their GS, GA, WA, C, WD and GD, each where the rules let
her stand. Their GK stays on our GS, and a defender whose own player is in
the circle stays with her. Anyone the shape has no place for plays her own
player.

**The shape.**

| Responsibility | Where |
|---|---|
| Ball pressure | On the carrier; half way to the line when the shape is set |
| Central screen | Middle channel, two rows up the court from the ball |
| Ball-side cover | Same line, in the ball's channel |
| Weak-side cover | Same line, one channel out on the far side |
| Circle front cover | Middle of the row in front of the circle |

The line never goes past the edge of the circle. Two responsibilities that
fall on the same cell become one job.

**Who takes which.** All the jobs are shared out together: the most
important first (it depends on the state), then the least total running
time. A new job costs its handover, so nobody swaps for nothing.

**States.** The specification's six states and twelve transitions, and no
others. Events come only from the ball being thrown or caught:

- **Thrown:** a switch or a forward pass moves the state at once, because
  the defence can see where the ball is going. `SWITCH_RESPONSE` and
  `PROTECT_PROGRESSION` therefore last from a throw to its catch.
- **Caught:** a new carrier, a ball gone wide, a ball near the circle, or a
  ball played back. One catch can fire two events in turn (received, then
  gone wide).

**Delay.** A defender whose job moves waits before she runs: the engine's
existing time to see play change, by her understanding of cover, less if
the plan is drilled, doubled if the job is new to her. Nobody is moved by a
change of state.

**Three separate mechanisms.**

- **Ball pressure** is the existing tip race. It works only when she is in
  the carrier's cell.
- **Space protection** is the lane race, for a defender whose
  responsibility reaches an area the ball crosses. If she is spare (nobody to
  mark: `isSpare`, court-grid.js) she wins more of the balls she gets to
  first (`LANE_SPARE`), and the passer allows for her only if she notices
  her: the odds are the passer's vision, settled once an option a catch.
- **Catch defence** is the race to the catch, for a defender whose
  responsibility reaches the area it is caught in.

The same defender gets a separate margin for each. Losing the lane does not
cost her the catch.

**OPEN, CONTESTED, DENIED** is a label on the race's margins for the trace
and the report. The engine does not use it.

## Choices the specification left open

- **A ball played back leaves the shape where it stands.** It forms again
  on the next ball that is not played back.
- **The ball's side, before it has been on one,** is the carrier's strong
  hand.
- **A ball that comes into the middle and goes out the other side** counts
  as a switch.
- **The line is two rows from the ball,** where the attack's support stands
  (`SUPPORT.AHEAD`).
- **`ZONE.DRILL`** (0.5) is the share of the delay a perfectly drilled plan
  removes. It was in the old zone and has not been fitted.
- **`LANE_SPARE`** (0.35) is set so that a spare defender who is first to the
  ball's line wins it about one time in four: the designer's judgement (24 Dec
  2026), not match data. It measures 21.5 ± 2.4% at strength 11, 27.2 ± 2.9%
  at 14 and 30.0 ± 3.6% at 17. It was put to the designer after a trial had
  shown that it brought the zone level, so it is not independent of the result.
  **How good the zone is depends on it.** Goals per 100, zone less one on one,
  48 pairs: 0 (about one in 12) +7.3 ± 2.8; 0.15 (about one in 6) +5.0 ± 2.9;
  0.35 +2.9 ± 2.9; 0.7 (about two in 5) −2.3 ± 2.7. (An earlier note said goals
  hardly depend on it. That holds only close to 0.35.)
- **She is noticed with the odds of the passer's vision.** No number, but an
  assumption.
- **A new job doubles the wait.** That was a choice too, without evidence:
  it costs the zone 2.8 ± 1.5 goals per 100 at strength 11 and nothing
  measurable at 17.

## Removed with the old zone

The greedy placement on forward cells, the 0.9-second re-read, the trap,
the gamble at the release, the inside tip arc, the special case that gave
the catch away to a lane defender, and the switches `SPACE`, `OVERLOAD`,
`DENY`, `CIRCLE`, `LIVE`, `HANDOVER`, `BALL`, `FORCE`, `LAG`, `COVER`,
`LANE`, `EYES` and `JUDGE`.

## Acceptance tests

| Scenario | What is checked |
|---|---|
| `CENTRAL_PROGRESSION` | The screen holds the middle and the ball up it is not open. Without her it is. A ball short of the line is open |
| `WIDE_PROGRESSION` | Pressure and ball-side cover go to the ball's channel, the screen keeps her job and place, the weak side tucks in and is in the race for the switch |
| `SIDE_SWITCH` | The state changes at the throw, the weak-side cover gets a new job, nobody moves before her delay is up, the shape forms again as a mirror image |
| `FORWARD_LEAD` | The circle front is first to the catch, with different margins for the lane and the catch |
| `RECYCLE` | Same jobs, same places, nobody follows the ball back |
| `RAPID_CIRCULATION` | The same passes made quickly find the shape unformed and an option open that is closed against the formed shape. Given time, it closes |

Also tested: the geometry, the transition table, the allocation, the log,
determinism, that no defender covers more ground than she can run, and that
one on one has no zone in it.

## Measurements

1,800 possessions a system for each attack, the same squads, starts and
seeds under both, with 95% intervals on the paired difference. The profiles
change the attackers' attributes by 4 points. With this many comparisons, a
few of the smaller differences will be chance.

**Goals conceded per possession (%)**

| Attack | One on one | Zone | Difference |
|---|---|---|---|
| Base | 66.8 | 65.7 | −1.1 ± 3.0 |
| Strong passing | 82.8 | 79.2 | **−3.6 ± 2.5** |
| Weak passing | 17.7 | 34.9 | **+17.2 ± 2.8** |
| Good movement | 70.3 | 69.1 | −1.2 ± 2.9 |
| Poor movement | 59.8 | 64.2 | **+4.4 ± 3.1** |
| Strong circle | 70.4 | 68.3 | −2.1 ± 3.0 |

Bold differences are clear of zero for these squads. They are six pairs at
strength 17, and the intervals do not allow for that: see "Whole matches, and
more squads" for a wider test.

**Base attack**

| | One on one | Zone | Difference | Out of |
|---|---|---|---|---|
| Central forward option open | 10.8% | 8.4% | −2.4 ± 0.8 | looks |
| Left forward option open | 19.1% | 16.7% | −2.5 ± 1.0 | looks |
| Right forward option open | 20.2% | 17.8% | −2.4 ± 1.0 | looks |
| Backward passes | 15.4% | 12.0% | −3.4 ± 0.8 | passes |
| Sideways passes | 16.5% | 21.4% | +4.9 ± 1.1 | passes |
| Defender on the carrier | 97.7% | 61.7% | −36.0 ± 0.9 | looks |
| Passes taken in the lane | 0.6% | 2.3% | +1.7 ± 0.3 | passes |
| Contested catches | 11.6% | 6.9% | −4.7 ± 0.7 | passes reaching the receiver |
| Passes lost at the catch | 3.3% | 2.2% | −1.1 ± 0.4 | passes reaching the receiver |
| Feeds completed | 96.1% | 94.4% | −1.7 ± 1.3 | feeds thrown |
| Possessions reaching the circle | 73.3% | 70.7% | −2.6 ± 2.8 | possessions |
| Time to reach the circle | 9.1 s | 8.0 s | −1.2 ± 0.3 s | possessions that get there |

The report prints the rest, by where the ball is and by state.

**Speed** (600 possessions, one core)

| | Before | Now |
|---|---|---|
| One on one | 32.0 ms a possession | 16.8 ms |
| Zone | 140.0 ms | 14.6 ms |

## Reading the results

- **Weak passers.** One on one beats them at the catch: 8.6% of passes that
  reach the receiver are lost there, against 3.3% in the zone. The zone
  gives them the short, free pass they can make, and they reach the circle
  38.7% of the time against 20.6%.
- **Poor movers.** The same thing. A marker beats a slow attacker to the
  ball; a zone does not ask her to win a duel.
- **Strong passers.** One on one hardly contests them, so the zone gives up
  little at the catch and gains in the lanes.
- **Pressure on the ball.** The pressing defender is on the carrier for 61%
  of looks. She has further to come than a marker who is already there. Even
  when she arrives, the tip is small in the fitted engine.

## Whole matches, and more squads

Six pairs of squads flattered the zone at club strength (level there). Over 48
pairs it is not, on goals conceded:

| Strength 11, goals per 100 possessions | one on one | zone | difference |
|---|---|---|---|
| ordinary squads | 43.7 | 48.4 | +4.8 ± 3.2 |
| defenders with weak marking (−5) | 58.5 | 54.5 | −4.1 ± 2.5 |
| hardly knows its plan (0.1) | 43.6 | 49.4 | +5.8 ± 3.1 |
| knows it well (0.9) | 43.6 | 45.1 | +1.5 ± 2.9 |

Knowing the plan is worth 4.3 ± 2.3 to a zone and nothing to one on one.

Later sets of squads, strengths 11 and 17 together, gave +2.9 ± 2.9 and
−2.6 ± 2.9 for ordinary squads (all 144 pairs: +1.7 ± 1.8), and the last of
them no gain from knowing the plan (−0.4 ± 1.9 from 0.1 to 0.9). Weak markers
came out the same way again (−4.2 ± 2.4). A difference between a zone and one
on one of less than about 3 goals per 100 is not settled by 48 pairs.

Whole matches (half at strength 11, half at 14), the same match with the home
side one on one or in a zone, goals a match for the home side:

| | conceded | scored | margin |
|---|---|---|---|
| zone, first 96 matches | +3.7 ± 2.0 | +3.5 ± 2.1 | −0.3 ± 3.4 |
| zone, 96 more, fresh squads | +4.9 ± 2.0 | −0.2 ± 2.1 | −5.1 ± 3.4 |
| **zone, all 192** | **+4.3 ± 1.4** | **+1.7 ± 1.5** | **−2.7 ± 2.4** |
| the zone before this change (first 96) | +7.1 ± 2.1 | +1.4 ± 2.0 | −5.8 ± 3.3 |

## Defenders who stand off (24 Dec 2026)

From advice the designer was given: judge a zone by whether it stops dangerous
progression, not by duels won; and World Netball's idea that a space marker
stands off so that the pass looks safe, then goes for it in flight.

**Before,** the zone did not do its own job. At strength 11, 65 attacks per 100
reached the circle against 54 one on one. A pass whose line a spare defender
reached first got past her nine times in ten, and the passer always allowed
for her.

**Two rules** for a spare defender. One on one everybody has a player, so
neither can apply there (the fingerprint of 600 possessions is the same).

1. *She wins more of them* (`LANE_SPARE`).
2. *She may not be noticed*, whatever pass is thrown to that receiver.

Neither is enough alone (a trial at strengths 11 and 17, six pairs): rule 2,
−1.1 ± 0.7 and −0.7 ± 0.4; rule 1, −5.9 ± 1.6 and +2.1 ± 1.5, because a good
passer sees her and goes round. Together the pass is thrown and she is there.
The rules were chosen on one set of squads and confirmed on another.

**Five attacks** (six pairs, seeds not used to choose the rules; goals per 100,
each difference good to about ± 3; rapid is from the trial, at 0.5):

| | one on one | zone before | zone now |
|---|---|---|---|
| strength 11: direct | 46.6 | 55.1 | 48.3 |
| patient | 46.5 | 55.7 | 47.5 |
| rapid | 14.4 | 22.9 | 19.7 |
| decoy leads | 50.3 | 55.5 | 50.9 |
| poor decisions | 12.4 | 31.2 | 26.6 |
| strength 17: direct | 61.9 | 65.3 | 62.0 |
| patient | 62.1 | 64.6 | 60.9 |
| rapid | 31.4 | 40.6 | 38.9 |
| decoy leads | 59.9 | 66.6 | 63.2 |
| poor decisions | 29.4 | 51.1 | 42.2 |

Direct is the fast plan; rapid, a passer who throws on her first look; decoy
leads, habits, set plays and team tactics drilled to 90; poor decisions, 6
points off vision and decisions, thrown as well as before.

**The advice in the game** now says what a zone does here: it covers for weak
markers, a spare defender can step in, it gives up the short pass, and it
needs to be known. Rival clubs still choose it as often as they did.

## Closed

The zone is finished as far as judgement can take it. What would reopen it is
a count from match video of something that can be seen: passes thrown past a
defender with nobody to mark, and whether she caught it, touched it or missed
it. (Not "first to the ball's path": only the engine knows that.) The engine's
side of it, the share of such passes she takes, comes from `node
tools/lane-report.mjs`; `LANE_SPARE` is the number to change.

## A missed interception (25 Dec 2026, trial only)

In the engine a spare defender who goes for a ball and misses is where she was,
and may still contest the catch. The trial gave the miss a cost, with no new
number: she is where she tried to take it, has to stop from her run (as a
receiver does: `LAND`, or her speed over `SETTLE_DECEL`), and cannot contest
that catch. One run, marks set first, `LANE_SPARE` unchanged; one on one the
same, seed for seed.

| Goals per 100, 48 pairs | one on one | zone | with the cost | cost less zone |
|---|---|---|---|---|
| ordinary | 55.3 | 52.7 | 52.8 | +0.1 ± 0.7 |
| weak markers (−5) | 66.6 | 62.4 | 62.7 | +0.4 ± 0.7 |
| hardly knows the plan | 55.3 | 53.8 | 53.3 | −0.5 ± 0.8 |
| knows it well | 55.1 | 53.3 | 53.1 | −0.2 ± 0.8 |
| weak passers (−5) | 25.7 | 34.8 | 34.2 | −0.6 ± 1.0 |

Whole matches (96): +0.7 ± 1.5 conceded, margin −1.0 ± 2.7. **It makes no
difference that can be measured,** with about 28 misses per 100 possessions.
She was marking nobody, so nobody is left free, and she is held up for only
about 0.2 s after the catch (0.5 s at most). It met its marks
only in the letter, and was left out: detail that changes nothing.

## Open points

1. **Pressure on the passer** is the zone's weakest part. The mechanism is
   built for every defence and its size is 0 until there is match data for
   it (`ARMS_VISION`, `ARMS_THROW`; see "Pressure on the passer, rebuilt" in
   `docs/mechanistic-audit.md`). It replaces `RACE.PRESS`, a fixed delay on
   the release, which has gone.
2. **Plans do not beat one another on the court.** Over 48 pairs of squads (24
   at strength 11, 24 at 16) a fast attack is quicker than a patient one (1.7,
   1.3 and 1.7 s a possession against one on one, a zone and feed pressure)
   and scores a little less against all three: −2.7 ± 2.6, −2.3 ± 2.4 and
   −3.0 ± 2.6 goals per 100. Pressure on the feed is worth nothing over one on
   one (−0.1 ± 0.1, six pairs). The plan matchup card in Help, and the strong
   and weak lists on the plan training page, came from the older engine's
   table (`STYLE_FIT`) and were removed; the plan descriptions and scouting
   notes no longer say one plan beats another. The Coach's handbook gives the
   coaching principles of each way of defending instead.
3. **Who won the ball** is now the defender who did (`cameAway`, chain.js).
   One figure still goes by opposite number under a zone: the feeds
   "against" a defender, though she was not marking the feeder.
4. **The players' player baseline** (`BIB_DAY_COURT` in `content.js`) was
   measured with the old zone. Over 240 fresh AI matches just before the
   last fix here, the C's mean day was 31.6 against the 39.6 stored, because
   the new zone gives her fewer free balls. The awards are still well
   spread (every position between 10% and 18%), so it was left alone.
