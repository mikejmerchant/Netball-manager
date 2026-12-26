# Protect the circle edge (was "Pressure the feed")

**In the game since 26 Dec 2026,** by the designer's decision after a second
opinion, as a plan beside one on one and the zone. It is the rule below without
`LANE_SPARE`: a spare defender on the edge wins no more of the balls she
reaches than any other. The plan's key is still `pressureFeed`, so saved
careers and rival clubs that used the old plan play the new one, and what a
team knew of it carries over.

- Code: `edgeOf` in `src/zone.js`; `edgeOn`, `zoneForm`, `zoneRelease`,
  `zoneCatch` in `src/court-grid.js`; `passOdds` in `src/chain.js`.
- Tests: `tests/circle-edge.test.mjs`.
- What to expect: about one goal a match. In 280 pairs of club matches (fresh
  leagues, same seed, both plans equally drilled) the club playing it let in
  1.0 ± 0.5 fewer goals than one on one (one standard error; margin +1.2 ± 0.8).
  Possession by possession, with ordinary squads, it was 2.4 ± 1.1 fewer goals
  per 100 (240 pairs). No opponent has been found that it is clearly wrong for,
  and there is no match data behind it.
- With it went a correction to how the attack looks ahead (`goesWith`,
  `src/chain.js`), which also applies to the zone.
- Off the court (the older band engine, `GEO` 0) nothing changed: `PRESS_FEED`
  and `PRESS_SPACE` still stand for the plan there.

The rest of this file is how it got there. In the trial's code `edgeOf` was
`frontOf`.

# The trial (25 Dec 2026)

It failed one of the three marks set before it was run, so it was not built in
and not tuned. Later tests (26 Dec, at the end) found a smaller gain that does
not need `LANE_SPARE`, and that is what was built.

## The plan before

On the court engine the plan played as one on one. Its extra tip chance
(`PRESS_FEED`) is read by the band engine only; `PRESS_SPACE` gives the
shooters slightly more room. What the plan describes, one on one does already:
the feeder's marker is on her in about 96% of looks in the attacking third,
and the shooter is fronted on 82 to 90% of feeds.

A second defender has little room in the feed's path: a cell on it that WD or
C may stand in exists on 24% (strength 11) and 29% (17) of feeds. What does
matter is where the feed is thrown from. From a cell touching the circle, 81%
end in a goal at strength 11 and 83% at 17; from further out, 61% and 79%.
(A comparison, not proof: better attacks may also get closer.)

## The rule tried

With the ball in the attacking third (row 8 on), or thrown forward or across
to there, our WD and C leave their players and hold the front of the circle:
the cells that touch it, (11,0) (10,0) (9,1) (9,2) (9,3) (10,4) (11,4). One
holds the cell nearest the line from the ball to the post, or goes on to the
feeder if she is in a front cell (either side of her if GD is on her); the
other the next cell toward the middle. Everyone else stays one on one. When
the ball goes back out they return to their players.

It ran on the zone's own parts (`zoneForm`, `allocate`, `zoneDelay`,
`isSpare`, `LANE_SPARE`), with `PRESS_SPACE` off and no new number.

## The marks, set first, and the result

48 pairs of squads (24 at strength 11, 24 at 17), 100 possessions a pair for
each attack and defence, seeds paired. Trial less one on one:

| Attack | goals per 100, one on one | trial | difference | feeds from against the circle |
|---|---|---|---|---|
| ordinary | 52.6 | 47.8 | −4.8 ± 1.6 | −7.9 ± 3.3 points |
| weak feeders (WA, C: −5) | 33.3 | 30.2 | −3.1 ± 1.6 | −7.5 ± 3.4 |
| strong feeders (WA, C: +5) | 63.8 | 61.3 | −2.5 ± 1.8 | −0.7 ± 2.8 |
| quick passing (fast plan) | 51.3 | 49.1 | −2.1 ± 1.8 | −9.1 ± 3.0 |
| strong shooters (GS, GA: +5) | 55.7 | 51.7 | −4.1 ± 2.0 | −6.0 ± 3.1 |

1. *Clearly fewer feeds from against the circle:* **passed** (56.8% to 48.9%).
2. *Better than one on one against some attacks and worse against others:*
   **failed**. Better against all five. It was expected to be worse against
   strong feeders and quick passing; it only gained less there.
3. *One on one and the zone unchanged:* **passed**, seed for seed.

Whole matches (48 at strength 11, 48 at 14): 3.0 ± 2.0 fewer conceded a match,
1.5 ± 2.0 more scored, margin +4.5 ± 3.3. A plan every coach would always pick.

## Why

- **The gain is balls won in the lane:** 5.0 ± 0.9 more per 100 possessions
  against the ordinary attack, about the size of the drop in goals. They come
  in part from `LANE_SPARE`, which is the designer's judgement, made for a
  zone. On other squads, with it at 0 the trial was −2.0 ± 2.4 against one on
  one (ordinary attack) and −1.5 ± 2.3 (strong feeders); at 0.35, −4.6 ± 2.6
  and −4.9 ± 2.6. So it is about half the gain, and without it the plan is
  still not worse against anybody.
- **The cost is mostly missing.** WA and C get their free catches (38 ± 9 more
  catches in the third per 100 possessions), but a free feeder throws no better
  than one with hands over the ball: `ARMS_VISION` and `ARMS_THROW` are 0 until
  there is data on pressure on the passer. In a match, leaving her is what this
  defence would pay for.

An earlier note here said it could not be judged until pressure on the passer
had a size. That was wrong. With `ARMS_VISION` and `ARMS_THROW` at made-up sizes
up to 1.5 (a free feeder sees and throws about a third better) the plan still
conceded 4 to 6 fewer per 100: under 1% of feeds go astray, so there is little
for a free feeder to gain.

## What it really does

It takes pressure off the feeder. Near the circle she has a defender on her in
43% of looks (94% one on one, 38% in the zone), and WD and C are both on the
edge in 67% (23%, 35%). "Protect the circle edge" describes it better.

On the same squads (48 pairs) it conceded, less one on one: ordinary −4.0 ± 2.8,
strong feeders −1.1 ± 2.9, weak passers +1.2 ± 1.6, weak markers −4.7 ± 2.1. The
zone: +1.2 ± 3.7, +3.1 ± 3.5, +10.8 ± 2.8, −4.6 ± 2.9. Whole matches, 192:
−3.9 ± 1.4 conceded, margin +5.4 ± 2.4.

## Counter-tactics, after a second opinion (26 Dec 2026, trial only)

The designer had the trial reviewed. The review asked for attacks built to beat
it, and for the interception rule to go. Marks were set before each run.

- **Without `LANE_SPARE` it is still better than one on one:** −2.4 ± 1.1
  goals per 100 (240 pairs, ordinary squads). That is the gain from where the
  two stand, though the passer may still fail to notice them (her vision), which
  is an assumption.
- **A flaw found on the way.** Looking ahead (`feedOf`, `aheadOf`), the attack
  moves the receiver's opposite number with her even when that defender is
  holding a space. Corrected in the copy: −0.5 ± 1.2 on the plan, +0.4 ± 1.4 on
  the zone, one on one the same seed for seed.
- **Quick ball** (the fast plan) does not beat it: −1.3 ± 3.0 without the rule,
  −4.8 ± 3.1 with it.
- **GA out as a feeder** (the playmaker role, untouched) looked like the answer
  on 48 pairs (+0.9 ± 3.0) and was not on 96 more (−3.1 ± 1.7).
- **Weak passers** (96 pairs): +0.6 ± 1.7, no different from one on one.
- **Driving with the ball** is not legal. Pass and drive is already in the
  engine (`AFTER_PASS`).

So the gain from position is real in the engine and small, and nothing tried
makes the plan worse than one on one.
