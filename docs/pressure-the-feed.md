# Pressure the feed: can it be a real plan? (25 Dec 2026)

**Trial only. Nothing here is in the game.** The trial failed one of the three
marks set before it was run, so it was not built in and not tuned.

## Today

On the court engine the plan plays as one on one. Its extra tip chance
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

So it cannot be judged fairly until pressure on the passer has a size. Tuning
the trial to look balanced would only hide that. What would reopen it: feeds
counted from match video, with the feeder marked and unmarked, and how many
were completed.
