# The pass-chain match engine: spec and prototype

Status: **prototype on branch `claude/jolly-fermi-kklqvp`, not wired into the game.**

| | |
|---|---|
| Engine | `src/chain.js` |
| Visualiser | `chain.html` + `src/chain-viz.js` (`npm run dev`, then open `/chain.html`). Click a state to see the inputs it considers and light up the constants it reads; hover a constant for what it does. |
| Squads for tools | `src/chain-fixtures.js` |
| Match figures and the drilling ladder | `node tools/chain-compare.mjs [matches] [seed]` |
| Tests | `tests/chain.test.mjs` |

The first engine (`emulate.js`, a possession as a single draw) was taken out on 28 Dec 2026. Comparisons with it below are a record of how this one was built.

---

## 1. Where this fits: what actually runs today

The first critique of the draft assumed `src/match.js` was the live engine. **It is not.**

| Module | What it is | Who uses it on `main` |
|---|---|---|
| `src/match.js` (5,700 lines) | The *simulation branch*: 10 Hz spatial physics, agents in metres, set-play choreography | Only the training-screen rehearsal in `career.js` (`createMatch` with `REHEARSAL_SEED`), plus some helpers and constants that `career.js` imports. **Since removed:** the rehearsal's set-play interpreter moved to `set-plays.js` and the constants to `court.js`. |
| `src/emulate.js` (`resolvePossession`, `playMatch`) | The *emulation branch*: one probability draw per possession, 14 possessions per quarter per side | Every real match. `engine.js` re-exports `createMatch`/`tick`/`playAIMatch` from `emulate-match.js`, the adapter that wraps it. The UI and `match-worker.js` drive it through that adapter. |
| `src/picture.js` | Invents the animation *after* the result is known (`passPlan` makes up who passed to whom) | The court view. |

The repository has already been down one road. The header of `emulate.js` records that the spatial simulation "works as physics and does not produce netball". Free play put an attacker in the pocket in 100% of possessions, and every set play cost shot rate. The project then inverted the design. The engine now decides what happened from the management state, and the display is told afterwards (`tests/emulate_guard.mjs` holds this rule).

**What that means for this proposal.** A pass-chain model is *not* a step back towards the simulation. It is a finer grain *inside* the emulation's possession:

```
simulation (match.js)    emulation (emulate.js)        pass chain (chain.js)
physics, 0.1 s ticks  →  1 draw per possession     ←→  1 draw per pass, ~3 per possession
emergent, unexplained    decided, unexplained          decided, every step explained
```

So the chain is built as a **drop-in replacement for `resolvePossession`**:

- **Same input:** the `ctx` object, with attack, defence, repertoire, familiarity, understanding, sharpness, habits, team tactics and situation.
- **Same output:** the same record, with `outcome`, `turnoverKind`, `moment`, `tactic`, `suited`, `execution`, `breakAt`, `shooter`, `made`, `rushed`, `putback` and `lapse`.
- **New fields:**
  - `chain`, the trace of every state and why;
  - `passes` and `seconds`;
  - `end`, where the next possession starts.

`playMatch`, the adapter and the UI need no changes to use it. The safety property survives because the chain is still decided before the first frame is drawn. The big extra win comes later: `picture.js` could draw **the passes that actually happened** instead of inventing them.

### Lessons from the emulation branch this spec keeps

1. **Drilling acts on the team, never on a player's skill.** Familiarity changes *which* play is called (the moment and the call are copied from `emulate.js`) and how well the side knows each other's runs. Sharpness changes how well a play is run. No attribute ever moves.
2. **A drilling lever changes the quality of an attempt, not the number of attempts.**
3. **The wrong play, run faithfully, is worse than running it raggedly.** Four girls are committed to a shape that doesn't fit the picture. Here that becomes a separation penalty on everyone except the play's target.
4. **The model is fitted to targets.** It doesn't wait for them to emerge. See §8.

---

## 2. The Markov state

The draft carried no court location and no memory of set plays. The state is now everything the next transition depends on, and nothing more:

| Field | Meaning | Why it is needed |
|---|---|---|
| `carrier` | Bib holding the ball | Who passes |
| `ball` | Band 0–4 (see §3) | Legality, value of possession, who can be reached |
| `bands` | Each attacker's band | Derived from `ball` by the shape table, so not a free variable |
| `sepAtCatch` | How free the carrier was when she caught it | A shooter caught free shoots better |
| `held` | Seconds held, in half-second steps | The three-second rule, desperation, drives |
| `moment` | The defence's picture this possession | Which bibs are tight |
| `sel` | `{tactic, suited}` and `execution` | The called play |
| `playStep` | Which reception of the play is next | **Fixes "set-play familiarity has no state"** |
| `lastPasser` | Who passed last | Give-and-go |
| `penaltyOff` | Defender standing out after a penalty | Penalty passes |
| `lapse` | The bad habit drawn for this possession, and whether it has shown | At most one per possession, as in `emulate.js` |
| `transitionEdge` | Who reacted first after a turnover; decays each pass | The turnover moment |

With these fields the process is genuinely Markov: the probability of every transition depends only on the current state.

---

## 3. The court as five bands

Seen from the attacking side: `0 D circle · 1 D third · 2 Centre third · 3 A third · 4 A circle`.

- **Legal bands** (netball rules): GS 3–4, GA 2–4, WA 2–3, C 1–3, WD 1–2, GD 0–2, GK 0–1. A defender's legal bands mirror her bib's. So a GK in band 4 always faces the GS, and a marker can always follow her player.
- **The third rule:** a pass may not cross a whole third: `|third(from) − third(to)| ≤ 1`.
- **Centre pass:** GA, WA, WD and GD break into band 2, and the first catch must be in band 2.
- **Shape:** off-ball attackers stand ahead of the ball by a fixed offset per bib (`AHEAD` in `chain.js`), clamped to their legal bands. This gives shape, not physics. How free a player is comes from the separation score.
- **Shooting** is only possible from band 4, by GS or GA.

Turnovers now carry a **location and a winner**. A WD intercepting in the attack's A third starts the next possession in her own side's D third (band `4 − b`), with the WD carrying. Territory now matters, and "who gets the ball" is always answered.

---

## 4. The state machine

Open `chain.html` to see this drawn from the engine's own declaration (`STATES`, `EDGES`), in swimlanes by zone. The engine throws if it ever takes an undeclared edge, and the tests walk 6,000 possessions to check that every edge is reachable. The exceptions are the `*_HOLD → HELD_BALL` edges, which are rare by design (see CHOOSE).

The chain is **zone-specific**. Where the ball is decides which scan, choice and hold states run, and which kind of pass is thrown. All of them share one pass core.

```
                      ┌─ D_SCAN ─► D_CHOOSE ─┬─► CLEAR ─┬─► PRESSED ✗          (defensive third: getting it out)
START_CENTRE ─┐       │     ▲          │     │          └─► FLIGHT ──┐
START_TURNOVER┼► READ ┼─ C_SCAN ─► C_CHOOSE ─┼─► RELEASE ─┬─► TIPPED ✗ │  (centre third: transit)
START_REBOUND ┘       │     ▲          │     │            └─► FLIGHT ─┤
                      ├─ A_SCAN ─► A_CHOOSE ─┼─► FEED ─┬─► FEED_LOST ✗ (attacking third: feed or keep)
                      │     ▲          │     │         ├─► PENALTY ─► CAUGHT ─► CIRCLE
                      │     │       X_HOLD ──┴─► HELD_BALL ✗          └─► CIRCLE
                      └─ CIRCLE ─┬─► SHOOT ─┬─► GOAL ●
                            ▲    │          └─► MISS ─┬─► PUTBACK ─► CIRCLE
                            │    │                    └─► DEF_REBOUND ✗
                            │    ├─► CIRCLE_HOLD ─► CIRCLE | HELD_BALL ✗
                            │    └─► RELEASE (pass across, or back out)

Pass core:  FLIGHT ─┬─► WAYWARD ✗          ARRIVE ─┬─► CONTESTED ✗
                    ├─► LANE_INT ✗                 ├─► DROPPED ✗
                    └─► ARRIVE                     ├─► PENALTY ─► CAUGHT
                                                   └─► CAUGHT ─┬─► INFRINGE ✗
                                                               └─► D_SCAN | C_SCAN | A_SCAN | CIRCLE (by where she caught it)
```

What differs by zone:

| Zone | Scan | Choice | The pass |
|---|---|---|---|
| **Defensive third** (bands 0–1) | Receivers of the clear (WD, C, GD) against the other side's attackers | A ball into the centre third is a **CLEAR**; anything else is a reset. Losing it here hands the other side the ball in their attacking third, so the value model makes her careful. | `CLEAR`: tipped at release with base `CLEAR_PRESS`. Lanes are busier (`CLEAR_LANE`). A tip ends in `PRESSED`. |
| **Centre third** (band 2) | Every legal receiver; at a centre pass, only those in band 2 | Value, not bib; forward options are seen first | `RELEASE`, as before |
| **Attacking third** (band 3) | The circle: shooters work against their keeper (holding, circle work, height). Pressure on the feed leaves them a little freer (`PRESS_SPACE`). | A ball into the circle is a **FEED**, valued by the shot it should lead to (`shotValue`), so the free shooter is worth more than the marked one | `FEED`: one categorical draw (tipped by the feeder's marker, astray, picked off by GK/GD, contested, dropped, stepped). The feed type is chosen from the picture: a **lob** over a fronting keeper or to a much taller shooter (height counts more, wilder), a **bounce** past tight marking (harder to read, wilder) or **flat**. Under pressure on the feed, the tip chance grows with every half-second held. |
| **Circle** (band 4) | Merged into `CIRCLE` | Shoot, pass across to the other shooter, or back out. The range (close, mid or long) comes from separation at the catch, holding and bib. | The shot depends on range (`SHOT_CLOSE`, `SHOT_LONG`). On a miss, the defence's boxing briefs cut the attack's rebound chance. |

### How the draft's layers map

| Draft | Problem | Now |
|---|---|---|
| Layer 0 "player in space", evaluated for the receiver *after* she is chosen | Layer 2 already needs it for *every* candidate, before choosing | `SCAN` computes separation for every legal receiver, then `CHOOSE` uses it. The value is kept until the catch. |
| Layer 1 "receiving" and Layer 3 "making a pass" both resolve interceptions | The same event seen from two ends, so it could be counted twice | One pass transition: `RELEASE → FLIGHT → ARRIVE → CAUGHT`, with each way to fail as its own named exit |
| Both failure branches go to "player is marked, choosing a pass" | That state didn't exist, and nobody was named as winning the ball | The possession ends. `end` names the winner (always a specific defender) and the band. |
| Layer 2 timeout leads to "Referee calls turnover" | Fine, but under the old logic it was the *main* way weak passers failed | `HELD_BALL` stays, but is rare by design. See `CHOOSE`. |

---

## 4b. Team plans, emphasis and player instructions

All three act on the same small set of places: separation terms, lane reads, the pass odds, and the choice (loss weight, threshold, forward bonus). Each term is a named row in the separation breakdown, or a named number in the choice, so the visualiser shows exactly what any of them did.

### Team plans (`DEFAULT_TACTICS`: attack style plus defence style)

A plan's effects are scaled by how well drilled the side is in it, `pull = 0.3 + 0.7·clamp((familiarity − 0.3)/0.6, 0, 1)`. So a plan always changes something about how a side plays, and does so fully from 90 familiarity.

| Plan | Effect in the chain | Constants |
|---|---|---|
| Attack: **patient** | Losing the ball weighs more; she waits for a better option (higher threshold); receivers are taught to show for the ball: their lead toward it is favoured in the duel | `PATIENT_SAFE`, `PATIENT_WAIT`, `PATIENT_LEAD` |
| Attack: **fast** | Forward options get a bonus; she releases sooner; runners ahead of the ball are freer, and her receivers favour the forward lead in the duel (`FAST_LEAD`); the turnover edge is bigger; passes are wilder | `FAST_FORWARD`, `FAST_HURRY`, `FAST_RUN`, `FAST_TRANSITION`, `FAST_WILD` |
| Defence: **one-on-one** | Every marker denies a little more | `ONE_ON_ONE_DENY` |
| Defence: **zone** | Guards space, not players: it sits deep (receivers ahead of the ball are tighter), and every marker plays goal-side (the duel: she sees every lead in front of her, but none is blind to her). It reads the lanes better. Both wear off with each pass, so a patient side unpicks it. | `ZONE_DEEP`, `ZONE_LANE`, `ZONE_DECAY` |
| Defence: **pressure the feed** (the band engine; on the court it is now "protect the circle edge", docs/pressure-the-feed.md) | The feed is tipped more, and more for every half-second the feeder holds; the shooters get a little more space behind the press | `PRESS_FEED`, `PRESS_SPACE` |

The style matrix, from goals per possession at 0.9 familiarity, 12 squad pairs × 700 mixed starts, with loss per pass in brackets:

| Attack \ Defence | No plan | One-on-one | Zone | Pressure the feed |
|---|---|---|---|---|
| No plan | .426 (.139) | .420 (.144) | .375 (.155) | .417 (.144) |
| Patient | .438 (.131) | .416 (.137) | .390 (.141) | .419 (.139) |
| Fast | .407 (.164) | .396 (.171) | .352 (.185) | .400 (.172) |

What matches `STYLE_FIT`:
- patient is the better default;
- patient handles a zone better than fast does;
- pressure on the feed costs a patient side more than a fast one.

What doesn't yet:
- the zone is the strongest defence against everything, and pressure on the feed is the weakest overall;
- `STYLE_FIT` wants one-on-one ahead against a fast side.

### Sideline priority: team intent (attack, defence or balanced, for each side)

The priority acts only through positions and choices, below. The blanket bonuses it once carried (`EMPH_SEP`, `EMPH_RISK`, `EMPH_SAFE`, `EMPH_DENY`, `EMPH_LANE`, and the clear pressed ×1.4 against a pushed-up side) were removed on 14 Dec 2026: each did, in general, what a positional mechanism now does in particular, so with both the priority counted twice.

**Team intent (14 Dec 2026).** The same priority also moves the WA and GA (`placeOf`) and sets how far the ball is thrown. Balanced changes nothing.

- *Attack, own ball:* the GA hangs high: across the attacking transverse line (band 3) while the ball is in the defensive third, in the circle as soon as it is out. The WA keeps her shape at the top of the centre third, a pass away for the clear. A pass gaining two bands is valued higher (`INTENT_LONG`). The GA plays closer to the GS role: her close-shot logit gains `INTENT_GA_RANGE`.
- *Attack, ball just won (the break):* for the first three passes of a counter the WA's diagonal cut into the pocket makes her freer in the attacking third (`HIGH_CUT`), and the GA, one sharp move from the circle, is freer in it (`HIGH_LEAD`).
- *Attack, their ball (hanging high):* no screen. Their receivers in the centre third are freer (`HIGH_GAP`); the WA leaves first-phase pressure to the C, so their WD is freer (`HIGH_WD_FREE`); the WA and GA are no help in any lane past the clear. But the GA pins their GD in her defensive third (`placeOf`: she may not step into the centre third) and marks her tight (`HIGH_PIN`), and the WA, hovering, reads their clear as an extra help defender at `HIGH_PICK` of a full one.
- *Defence, own ball:* the WA stays level with the ball. A pass gaining two bands is valued lower (`INTENT_SHORT`). A short pass goes astray less often (`INTENT_CARE`).
- *Defence, the GA's double-lead:* the GA has dropped deep, so she stays on the circle edge, feeding, until she works a double-lead into the circle. It is rolled at each catch once the ball is in the centre third or beyond. The logit is `DLEAD_BIAS` + `DLEAD_SLOPE` × (her speed, driving and leading − 0.5) + `DLEAD_CHAIN` per pass made, less `DLEAD_COUNTER` on a counter-attack (ball won in play), when she starts deep. Once in, she stays in for the possession; the record carries `gaLeadAt`.
- *Defence, ball just won:* the GA is already deep, so she is the outlet for the clear: in the centre third she is freer by `INTENT_OUTLET` for the first two passes of a counter.
- *Defence, their ball (the screen):* the GA drops into the centre third with the C and WA, a midfield wall. Their receivers in the centre third are tighter (`SCREEN_SEP`). She joins every lane through the centre third as an extra help defender, at `SCREEN_LANE` of a full one. The price: their GD, whom she should be marking, is freer in her own defensive third (`SCREEN_GD_FREE`), and the GA's quarter costs her ×1.3 fatigue (`SCREEN_WORK` in emulate-match.js, chain engine only).

**The free GD (all priorities).** A GA out of the circle and off the ball is no threat there, so her GD drops in to double the GS (`gdFree`): the GS is tighter in the circle (`GD_SAG_SEP`), the GD reads the feed lane better (`GD_SAG_LANE`), and she adds pressure to the GS's shot (`GD_SAG_PRESS`). A GA feeding from the edge keeps her GD busy. This is the price of a GA who stays out: prioritising defence, or a balanced GA when the ball goes in from the centre third.

**The computer's priority.** A side the computer runs picks its own priority possession by possession, from the score and the clock (`aiIntent` in chain-live.js): behind by at least max(3, 0.35 × minutes left) it chases (attack); ahead by as much it protects the lead (defence); otherwise balanced. `playAIMatch(home, away, seed, { homePriority })` plays the home side with a fixed priority instead, to measure one.

Measured 14 Dec 2026, after all three: 400 fixtures over many pairings, the home side with a fixed priority against a computer side choosing its own. Favourite and underdog are by paper strength (a gap over 0.6).

| Home priority | Favourite: margin, wins | Even: margin, wins | Underdog: margin, wins |
|---|---|---|---|
| Balanced | +5.1, 75% | +0.7, 53% | −5.2, 24% |
| Attack | +7.1, 83% | +2.9, 62% | −3.3, 33% |
| Defence | +5.9, 77% | −0.1, 47% | −5.2, 21% |
| The computer's own choice | +5.2, 74% | +0.9, 51% | −5.2, 26% |

Attack is now the best choice everywhere, by about two goals; defence is about level with balanced. The positional mechanisms that cost attack something (the open midfield) are not yet costing it much. See §7 for what is still missing.

**15 Dec 2026: the screen forms, the high side is caught out, and the long feed.**

- *The screen takes time to form* (`screenSet`): from nothing when the ball has just been lost, from `SCREEN_CENTRE` (half) at the other side's centre pass, full after `SCREEN_SET_SECS` of their possession. That is in the chain's seconds, which are ×2.5 on the match clock (`CLOCK.LIVE`), so about 3 s. `SCREEN_SEP` and the screen's lane help scale with it.
- *Caught high* (`caughtHigh`): when a side hanging high loses the ball, the other side's receivers in the attacking third and circle are freer by up to `UNSET_SEP`, fading over `UNSET_SECS` (about 4 s on the match clock).
- *Any ball into the circle is a feed* (`passKind`). Only a pass from the circle edge used to count, so a ball from the centre third into the circle skipped the circle defenders: it was caught 79–81% of the time, against 83% from the edge. A feed from the centre third is read `LONG_FEED` better by the circle defenders (1 = twice), and the keeper closes the gap while it is in the air (the shot after it is from the smaller separation too; generalised to every pass on 15 Dec, below). It is now caught 70–73%. Goals per AI match fell 40.1 → 37.6.

Home priority against away priority, 400 fixtures each (home advantage is in every cell; balanced against balanced is +0.7):

| Home \ away | Balanced | Attack | Defence |
|---|---|---|---|
| Balanced | +0.7 | −0.9 | +1.4 |
| Attack | +1.8 | +0.2 | +2.4 |
| Defence | −1.1 | −2.2 | +0.4 |

Attack is still the best reply to every priority, and defence the worst. Why defence gains nothing: the screen does fire (on average 77% formed when they receive in the centre third), but even at four times its strength their goals per possession barely move (36.7% → 34.7%). A congested midfield moves the ball sideways or back, and goals are decided at the feed and the shot, which a GA in the centre third does not touch. Her absence from the circle (the free GD) costs the defending side 2.6 points of goals per possession.

**15 Dec 2026: the deep unit and the wall.** Prioritising defence, on their ball:

- *The GK and GD drop deep and tight.* Their shooters in the circle are tighter (`DEEP_SEP`). The price: the GD sits off their GA on the circle edge, so she is freer there (`DEEP_EDGE`), and her feed is tipped less (`DEEP_FEEDER`); the GK and GD no longer help in lanes outside the circle.
- *The screen is a wall across the attacking transverse line.* A receiver leading into the final third from behind it is tighter, by up to `SCREEN_EDGE` as the screen is set. How much depends on her legs (speed, stamina, driving, all fading with fatigue) against the wall's (the screening GA, C and WA): half of it at level legs, less by `EDGE_LEGS` per unit of the gap, none for a quick, fit driver. Nothing is forbidden: her separation, and so the chance she is found, drops, and the passer's own valuation then prefers the long ball or the edge.

Against a balanced side, defence cuts their goals per possession 36.7% → 34.3%. They do not feed long more often (20.4% of feeds, from 22.1%), because the deep keepers make a long feed's receiver tighter too.

| Home \ away | Balanced | Attack | Defence |
|---|---|---|---|
| Balanced | +0.7 | −0.9 | +0.7 |
| Attack | +1.8 | +0.2 | +1.7 |
| Defence | +0.0 | −0.8 | −0.1 |

Defence is now level with balanced against an attacking side and about 0.7 behind against the others; attack is still the best reply to everything, by about a goal.

**15 Dec 2026: the attacking GA earns her place, and intent is running.**

- *The attacking GA holds her place in the circle* only by beating her GD, rolled at every phase once the ball is out of defence: logit `HOLD_BIAS` + `HOLD_SLOPE` × (her speed, driving and holding − the GD's speed, marking and stamina), plus `HOLD_COUNTER` in the first three passes of a break. Beaten, she is on the circle edge. She catches in the circle 57% of the time she receives, against 18% balanced and 3% defending.
- *Intent is running* (`quarterCost` in emulate-match.js): prioritising attack, the WA and GA tire ×1.3 (`HIGH_WORK`); prioritising defence, the GA ×1.3 (`SCREEN_WORK`). Weighted by the share of the quarter's possessions the side played with each priority, so a computer side pays for the time it spent chasing or protecting, and either side is charged, not only the managed one. End-of-match fatigue, managed side: balanced GA 0.22, WA 0.21; attack GA 0.33, WA 0.32; defence GA 0.32.

| Home \ away | Balanced | Attack | Defence |
|---|---|---|---|
| Balanced | +0.7 | +0.1 | +0.8 |
| Attack | −0.2 | +0.8 | +0.6 |
| Defence | +0.0 | +0.1 | −0.2 |

No priority dominates. Balanced is the best reply to balanced and to defence; attack the best reply to attack; defence is level with balanced against attack and never clearly best. Most cells are within noise of each other (about ±0.4). Taken apart against a balanced side, holding her place costs attack about 1.5 goals of margin and the fatigue about 0.5.

**15 Dec 2026: running the clock, and how often leads hold.**

- *Defence shuts the game down at both ends.* Over a match against a balanced side it takes about 4 goals out (40.4 → 36.6: 2.0 of its own, 1.8 of theirs), with 3% fewer possessions.
- *Running the clock* (`protecting`): prioritising defence with a lead, she wants to run the clock in proportion to the lead, in full once it is max(`MANAGE_GAP`, `MANAGE_PER_MIN` × minutes left), as `aiIntent` protects. A pass that keeps the ball outside the circle is worth `MANAGE_KEEP` more to her, she holds for a better ball (`MANAGE_WAIT`), and the ball goes stale at half the rate while she recycles (`STALE_KEEP`). The situation now carries `left`, the match seconds remaining. Protecting possessions last 17.2 live seconds and 4.0 passes, against 15.0 and 3.3 without it and 12.7 and 2.7 balanced, but are lost 46.5% of the time against 41.2%: every pass in this engine carries real risk, so each extra second costs about two points of turnovers.
- *How often leads hold* (AI against AI, 1,500 matches; 9.9 goals a quarter, quarter margin SD 3.5): after Q3 a 1–2 goal lead holds 62%, 3–4 holds 83%, 5–7 holds 98%; after Q1, 61%, 76% and 88%. No netball reference was found; basketball's leaders after three quarters win about 83% overall and about 64% with a small lead, which is the same shape.
- *Does protecting help?* Home side leading after Q3 against a balanced side, 3,000 matches: leading by 3–4 it won 83.8% staying balanced, 85.1% switching to defence with clock management, 84.7% without it; by 1–2, 59.5%, 59.7%, 60.5%. Within noise (about ±2.5 points). The last quarter has about a goal fewer in it, but the trailing side's lost chances are matched by the leader's own extra turnovers.

**15 Dec 2026: where possessions are lost, and closing in flight.** Computer against computer, 400 matches: 44% of possessions end in a turnover, 36% in a goal, 19% in a miss; 14% of passes are lost (a level pass 8.3%, a clear 19.3%, a feed from the edge 17.4%, from the centre third 27.1%). Super Netball, for comparison, loses about a quarter of its possessions in general play and scores from 52–73% (Netball Scoop's season reviews). Lane risk already grew with distance (`LANE_D0`–`LANE_D2`, and more helpers in a longer lane); the contest at the catch did not. Now, while the ball is in the air, the receiver's marker closes the gap: her separation on arrival is logit(sep) − `CLOSE_RATE` × (bands − 1) × (1 + `CLOSE_SPEED` × (marker's speed − receiver's)), so a pass within a band arrives freer than the passer saw it and a two-band ball less free. The passer's view at release still sets the lanes, the tip and the feed's type; the arrival sets the contest, the footwork, contact and the shot after it. It replaces `LONG_CLOSE`, which did this for long feeds only. A level pass is now lost 7.3% (contested 2.1, astray 1.6, tipped 1.5, dropped 1.4, picked off 0.6); possessions lost 44.4% → 43.7%.

**15 Dec 2026: the duel.** With stance against lead in place of the three shortcuts, over 400 computer matches: possessions lost 43.7% → 41.3%, scored 36% → 38.4%; 12.6% of passes lost (a level pass 7.6%, a forward pass 10.3%, a clear 17.0%, a feed from the edge 17.6%, from the centre third 24.5%); 2.97 passes a possession, so no sideways loops. Goals per AI match 37.3 → 41.6. The priority grid (home margin, 400 matches a cell, home advantage included; rows home, columns away): balanced v balanced +0.3, v attack +0.5, v defence +1.1; attack v balanced +0.4, v attack +0.1, v defence +1.3; defence v balanced −0.4, v defence +0.0. Goals: balanced 41.6, attack v attack 44.1, defence v defence 33.9. Defence now costs about half a goal a match more than before (a balanced side's attack gains more from the duel against it than a defence-set side's does), while still taking about eight goals out of the match: a tool for a side protecting a lead, not a default.

**15 Dec 2026: turnovers for adult netball (target 30–35% of possessions).** No pass is forced by the count: three in four go at the first look, at about a 12% expected loss, so the passers chose well and the odds were too high. Two causes. *Lanes:* every help defender whose player stood anywhere in the bands the ball crossed counted at the chance for the whole length of the pass, so a long clear was charged twice for its length, and 12% of clears from the circle to the centre third were picked off. Now each helper reads the ball by how far it has flown when it reaches her (`LANE_D0`–`LANE_D2` by her own band): one beside the passer barely sees it go. *Maturity:* the error bases were fitted to under-13 netball. Adults make `MATURITY` (0.5; 0.35 since the duel briefs) of its unforced errors: a pass astray, a fumble, a step, an offside, the attacker's contact. Duels (the tip, the lanes, the contest) are skill against skill and are not scaled. Skills are relative to the league's level, so this sets how cleanly every level plays. Possessions lost 41.3% → 33.8%, scored 38.4% → 43.8%; 10.0% of passes lost; 3.15 passes a possession; goals per AI match 41.6 → 43.8.

**15 Dec 2026: with the circle duel and par.** Over 300 computer matches: 33.1% of possessions lost, 43.7% scored, 23.1% missed (shooting 65%); 10.8% of passes lost (level 7.1%, forward 8.6%, feed from the edge 13.3%, clear 15.4%, feed from the centre third 19.2%); 2.89 passes a possession; goals per AI match 45.5. The priority grid (home margin, 300 matches a cell; rows home, columns away): balanced +0.6 / +0.3 / +0.2 against balanced / attack / defence; attack +0.1 / +0.8 / +0.6; defence −0.3 / +0.5 / +0.3. No priority dominates. Goals: balanced 45.5, attack v attack 47.2, either side defending about 42, both 36.7. Before the deep keepers were put behind their shooters, defence cost about 1.5 goals a match and took only 3 out of it. The players' player table (`BIB_DAY_CHAIN`) was measured again: every bib wins it 9–20% of the time.

**15 Dec 2026: the duel by contest, attention and ground.** Over 300 computer matches the duel adds 0.04 logit on average outside the circle and 0.00 in it, the same for either stance (goal-side 0.03, fronting 0.04). Leads in the attacking third come back to the centre third 17% of the time. 34.9% of possessions lost, 43.5% scored; 2.99 passes a possession; more passes level and fewer forward (level 34k, forward 19k a 300-match run, against 28k and 23k); goals per AI match 44.9. The priority grid (home margin, 300 matches a cell; rows home): balanced +0.3 / +0.2 / +1.3 against balanced / attack / defence; attack +0.6 / +1.0 / +1.4; defence −0.3 / −0.7 / −0.1. Defence costs about 0.8 goals a match against a balanced side and 1 against an attacking one, and takes about 4 goals out of a match (8 when both defend): a side protecting a lead pays a little for a shorter game.


### Player instructions (lineup screen)

**Design change: please confirm.** In the live engine, briefs change only what a player *learns*. Their match effect was deliberately left out (see the comment on `aiBriefsFor` in `emulate-match.js`). In the chain they change the match, because the request was for the chain to react to them.

A brief belongs to a bib. Its pull is its rung's weight (`INS_W1/2/3`) times how she manages it, using the game's own `instructionOutcome`:

| Grade | Rule | Pull |
|---|---|---|
| Executes | At or above the brief's tier in its concept | In full |
| Stretched | One tier below | `INS_STRETCHED` (half) |
| Flounders | Further below | `INS_FLOUNDER` (negative: she does it wrong and is worse off than if left alone) |

`READ` grades every brief and the visualiser lists them. The briefs were reviewed one by one with the designer in December 2026 (`docs/instructions-review.md`): fourteen kept, one new, thirteen removed. The removals, the on-ball briefs and the briefs without the ball are built to the review (19 Dec 2026); the duel briefs are still the versions below. What each brief does now (`INS_EFFECT` in `chain.js`):

| Briefs | Where | Effect |
|---|---|---|
| Take the safe ball | Choose | No pass longer than one band; she holds for a closer option |
| Show for the ball | The duel | Towards the ball, early, never running away from it, no disguise; the passer sees her with no misjudgement and always has her in view |
| Work the circle | The circle duel | Keeps moving, never the body battle |
| Stay goal-side (tier 2) | The duel | Goal-side always, even on the other side's break |
| Force her onto her weak side (tier 3) | The duel | Her strong-side lead gone, less free by her hand's salience (`WEAK_HAND`), passes off her weaker hand (`WEAK_THROW`); shown the middle (`WEAK_MIDDLE`) |
| Go the moment we win it (WA, GA) | Turnover | A band up for the first `BREAK_PASSES` passes, freer (`BREAK_SEP`) unless her marker is quicker (`BREAK_LEGS`); her marker goes with her, so the centre third is a player short (`BREAK_DRAW`); the sprint tires her |

A brief without the ball is rolled once a possession: carried out, mistimed (its cost without its point) or, stretched, sometimes not at all. Watch for trouble was dropped (20 Dec 2026), and with it a "caught upfield" effect it needed: the girls a side's C and WD mark were being marked by them until the ball was lost, so nobody is left free on the break.

Removed after re-measuring (20 Dec 2026): Wait for the better ball, Throw it early, Look up first, Get in front of her, Cover across and Hold the width. Give her room followed: it helped every side whether or not it suited. None showed its benefit where it should suit, and for Cover across by a GD or GK, leaving a shooter always costs more than doubling gains. What each was, how it was built and why it failed are kept in `docs/instructions-review.md` ("Removed after re-measuring"), for a different approach later.

Removed (19 Dec 2026): Turn and go back, Organise the cover, Turn and find the ball, Box out at the ring, Take it at the top, Take the call, Call the switch, Trade early and clean, Clear early, Time your lead, Double-lead, Hold the front, Read the feeder. What they did is either done by every player as well as she understands it, or is a team play:

- **Switching** is the marker's own understanding now: a set play's bonus for its receiver is multiplied by `1 − SWITCH_READ·(switching − 0.5)` (her grasp, 0 to 1). A defence with full understanding instead of none saves about 1.4 goals per 100 possessions (1.55 against a well-drilled attack). A new team session, Switching marks, teaches it.
- **Boxing out** is the defence's `reboundBox` understanding, as it already was (`PUTBACK_BOX`), and it lowers the attack's even share of a rebound (see SHOOT, MISS, PUTBACK).
- **Timing a lead and reading the feeder** are her `leadTiming` and `circleWork`: her disguise, with the share of a sighted or blind contest it decides now a fixed `TIMING_W` (0.3).
- **The double-lead** is the team play Overload / double drive.

**Briefs in the duel (15 Dec 2026).** The designer's rules: an individual brief overrides the team's intent and plans; briefs are there to cover a player's weakness or an opponent's strength; no brief is worth giving every time. So the duel briefs no longer add separation. Each changes a decision in the duel (`duelOf`, `circleDuel`), and the duel supplies its cost. How she manages it: executes, she does it every time; stretched, `INS_STRETCH_DO` of the time and otherwise plays her own game; flounders, she tries it and mistimes it (a marker caught half in front, `muddled`: every lead is blind to her; a receiver with no disguise).

| Brief | What she does | Cost | For |
|---|---|---|---|
| Stay goal-side | Plays goal-side | Concedes the ball in front | An interceptor |
| Get in front of her | Fronts | The run behind her is blind and leaves her behind the catch (a lob) | A marker who denies and keeps watching; never an interceptor |
| Front her and force her wide | Fronts; in the circle takes the roll away and pushes a lead out further out | Sealed inside her, the shooter is closer (+½ `C_RANGE`) | Against a shooter who rolls and leads, not one who holds |
| Show for the ball | The plain lead: the best one for the contest she is in, with none of her guesswork (`LEAD_NOISE` gone); shows early (`INS_COMMIT`), always in the passer's eyeline | No disguise: her marker reads where she is going | A girl who cannot time a lead, or has lost her head; not a clever leader |
| Work the circle | Keeps moving (`INS_COMMIT`), never takes on the body battle | Behind her keeper she leads out, further from the post | A shooter out-muscled by her keeper |

Measured in designed matchups (`insprof`, 16 squad pairs × 6,000 possessions a side; goals per 100 possessions for the side giving the brief, with it minus without; noise about ±0.4), each brief in the matchup it is for and the opposite one, before the removals (15 Dec 2026):

| Brief | For | Opposite |
|---|---|---|
| Read the feeder | +2.5 | −0.6 |
| Force her wide | +1.3 | −1.6 |
| Work the circle | +1.3 | −1.1 |
| Hold the front | +1.0 | −0.6 |
| Stay goal-side | +0.6 | +0.4 |
| Time your lead | +0.5 | −0.3 |
| Show for the ball (WA; GA +0.75 / −0.2) | +0.9 | −0.2 |
| Double-lead | −0.1 | −0.4 |
| Get in front of her | −0.1 | −0.5 |

Still weak: Get in front of her (the right way round, but small).

Show for the ball was rethought. As a lead toward the passer, always in her eyeline, it helped nobody in particular: passers look forward first, so the eyeline seldom mattered, and the arm and the interceptors in the way made no difference at adult error rates. Never running away from the ball only cost the forward run. What the brief really does is take the guesswork away: she makes the lead that suits the contest she is in, every time, where a girl with no feel for timing (low `leadTiming`) or a nervous or tired one (low attention) picks a poor one often (`LEAD_NOISE`). The price is her disguise: her marker knows where she is going. Measured for a WA and a GA with lead timing 1 (target) and a clever leader with lead timing 3 and leading 16 (opposite). It does nothing for a C, whose leads matter less.

### What having the ball is worth to this side

The value table (`V_*`) assumes an average pair of shooters. Two further terms keep the choice honest:

- **`VALUE_REL` / `V_REF`.** At `READ`, the best shot value of GS or GA at average separation is set against the average side's (`V_REF`), and the side's own band values are scaled by the ratio. A side with poor shooters gains less from working it forward.
- **`STALE`, `SETTLE`, `URGE`.** Each pass sideways or back, anywhere on court (and round the attacking third instead of into the circle), lowers the value of keeping the ball where it is or passing it back (`STALE`); the pass sideways or back gets easier to pick off as the defence reads the pattern (`SETTLE`); and she risks more to get it forward (`URGE`, losing it weighs less in her choice). A side protecting a lead feels it at half strength at most (`STALE_KEEP`). Until 20 Dec 2026 only the attacking third went stale, and about one possession in 1,000 went round the back for 40 to 70 passes; the longest in 41,000 is now 16.

Both came from a failure the visualiser exposed. With a weak GS who was tightly marked, a feed was worth about 0.1, while holding on the edge was worth a fixed 0.5. The feeder recycled until the ball was lost: 5% goals and 9 passes per possession. With both terms, that squad scores about 20% of possessions. That is still harsher than the live engine gives it (see §8). The even-match calibration improved slightly.

### Temperament on court (as the live engine applies it)

`emulate.js` gives each girl one factor for the match situation, through `temperamentOnCourt(player, margin, gap, quarter)`. It reads three things:

- **`margin`:** the score from her side.
- **`gap`:** her side's strength on paper minus the other side's. It is negative for the underdog. `playMatch` measures it as `paper()`: the attacking and defending units' key attributes, with fatigue, fit and trust, and no situation.
- **`quarter`.**

| Trait | Rule |
|---|---|
| Steady | ×1 |
| Battler | Behind by 3 or more: ×1.06 + 0.012 a goal, up to ×1.18. Otherwise ×0.99. |
| Frontrunner | Ahead by 7 or more: ×1.10. Behind by 5 or more: ×0.86. Otherwise ×0.97. |
| Nervy | Within 6 in Q3 or Q4: ×0.85. More than 12 either way: ×1.04. Otherwise ×0.96. |
| Big-game | Underdog: ×1 + 0.075 a point of gap, up to ×1.14. Favourite: ×1 − 0.03 a point, down to ×0.93. |
| Leader | Within 6 in Q3 or Q4: ×1.05. Otherwise ×1. |

The live engine scales each unit's strength, the moment and the shooter's accuracy by this factor. The chain applies the same factor at a finer grain:

- **Every skill she uses** (`eff`) is scaled by her factor. That covers her separation, vision, the throw, the catch, the contest, interceptions and rebounding.
- **Shooting accuracy** is scaled as in the live engine.
- **Defenders read the situation from their own side** (`mirror`: margin and gap reversed). A big-game keeper on the favourite coasts while the underdog's big-game shooter rises. This applies to:
  - marking in separation;
  - tipping and contesting a pass;
  - lane reads;
  - pressure on the shot;
  - the defence's sharpness at `READ`.
- **The gap** is computed once per match by `paperStrength`, the same measure as `paper()`. It can be overridden with `cfg.homeGap`.
- **`moodOf`** wraps the live function and adds `K.TEMPER`, which scales how far a factor moves from 1:
  - 1 is exactly the live engine;
  - 0 switches temperament off.
- **A test holds the factors equal** to the live engine's over a grid of margins, gaps and quarters, for both sides.
- **Vision also fades with fatigue by trait** (`MENTAL_FADE`). That is unchanged.

With `explain` set, which the visualiser sets for single possessions and matches but not batches, each step also records what it would have been with every factor at ×1:

- separation (`sep0`);
- the whole choice, re-run on the same moment and the same misjudgements (`noTemper`: vision, options seen, values and the decision);
- the pass's catch chance (`caught0`);
- the shot's chance (`pGoal0`).

These counterfactuals draw no random numbers, so they never change what happens. A test checks this.

The visualiser's **Personality on court** card shows:

- each rule with its coefficients;
- a curve of factor against score for each trait;
- who each rule moves in this possession;
- a strip per player across a match, marking when each trait triggers;
- a "with or without temperament" comparison of decision ratios (hold, pass, feed and shoot by the carrier's trait, and the catch chance of her pass) and outcomes, over a batch or 40 matches.

Each step of the inspector shows the same comparison for that moment. The trace marks steps where a factor was in play (▲▼), and marks with ≠ the steps where temperament changed the decision.

For example, with seed 4, Q4 and blue behind by 1, blue is the paper underdog by 0.66, and its four big-game players are lifted ×1.049. Over 4,000 possessions with temperament on, blue scores on 43.6% of possessions against 40.2% with it off, and big-game shooters hit 57.6% against 51.3%. Over 40 matches between the same squads, blue's margin moves by about 2 goals.

### Drilling: familiarity and sharpness (§4c)

The live game builds three things in training. The chain reads all three:

| What | In the game | In the chain |
|---|---|---|
| **Repertoire** | `club.playbook`: a play, habit or team tactic is learned or not | `repertoire`, `habits`, `team` |
| **Sharpness** (0–100 each) | how well they run a learned play, habit or team tactic; fades when not drilled | execution of a called play: `0.35 + 0.45·sharpness + 0.20·grasp`; the habit and team-tactic separation terms |
| **Plan familiarity** (0–100 per plan) | how well they know their plan; training and matches build it | which play they call (`0.18 + 0.62·familiarity + 0.20·ballChoice`), the plan's pull, and **cohesion** |

**Familiarity carries most of it, through cohesion on every pass.** Cohesion is familiarity centred on an average side: `(familiarity − 0.55) / 0.45`. It is 0 at 55, +0.78 at 90 and −1 at 10. An average side plays exactly as it did before cohesion existed. A side's cohesion acts in attack and in defence:

| Effect | Constant |
|---|---|
| Attack: every receiver's separation (they know each other's runs) | `COH_SEP` 0.06 × cohesion, logit |
| Attack: wayward passes, drops, stepping, offside and contact | × (1 − `COH_ERR` 0.10 × cohesion) |
| Attack: misjudging an option | × (1 − `COH_READ` 0.4 × cohesion) |
| Defence: every marker's denial (switches, talk) | `DCOH_SEP` 0.05 × cohesion, logit |
| Defence: help defenders' lane reads (drilled rotations) | × (1 + `DCOH_LANE` 0.06 × cohesion) |
| Defence: recognising a set play | the play's freeing × (1 − `DCOH_PLAY` 0.3 × positive cohesion) |

**Sharpness runs the set plays, through the possession.** A script is now two or three catches that end in the circle:

| Play | Script |
|---|---|
| Split line | WA → GA → GS |
| Overload double drive | GA → WA → GS |
| Clear and drive | WA → GA |
| Screen and free | GA → GS |
| Feed the pocket | WA → GS |

At each step of a suited play:
- the next receiver is freed by `PLAY_SUITED` (2.0) × execution × `PLAY_FADE` (0.6)<sup>step</sup>;
- the scripted pass is read less, with tip and lanes × (1 − `PLAY_LANE` 0.4 × execution);
- a play run to its end improves the shot by `PLAY_SHOT` (0.12) × execution;
- a drilled carrier looks for the script (`PLAY_PULL` × familiarity).

A wrong play, run faithfully, costs everyone else `PLAY_UNSUITED` (0.8).

**Habits and team tactics** (`HABIT`, `TEAM_TACTIC`, `GIVE_GO`) were wired but unused, because the calibration squads had none. `chain-fixtures.js` now has a playbook to give them: the hold (GS), roll off (GA), front cut (WA), give and go (C), channelling and circle rotation. The drilling ladder runs with it.

**With `explain`**, each step records what it would have been with no drilling on either side: no play, habits or team tactics, and no cohesion.
- Each receiver's separation without drilling (`sepD0`), and whether she is the play's next receiver (`onScript`).
- The choice re-run on the same moment and misjudgements (`noDrill`), plus where the script has got to.
- The pass's catch chance (`caughtD0`).
- The shot's chance (`pGoalD0`), and the play's bonus.

Every term drilling adds to separation is labelled `drill:`, so the "why" table shows them.

The visualiser's **Drilling on court** card shows:
- each side's familiarity, cohesion, chance of calling the right play, plan pull, sharpness and execution;
- every coefficient, with what it comes to for each side now;
- the play in this possession, and how far along its script it got;
- a "blue as set v blue raw" comparison over a batch or 40 matches: goals, turnovers by kind, calls, plays run to their end, scripted passes.

Each step shows drilling against no drilling. In the trace, ◆ marks the play at work, and ≠ marks a decision drilling changed. The team plans card now sets familiarity and sharpness separately, and turns habits and team tactics on and off.

**Measured** (`node tools/chain-compare.mjs 250`, even strength unless stated):

| Matchup | Home margin | Target |
|---|---|---|
| Drilled (90, 0.9) v raw (10, 0.1) | +9.4 | 8–10 |
| Drilled v average (55, 0.55) | +4.4 | 4–5 |
| Average v raw | +5.5 | 4–5 |
| Familiarity only, 0.9 v 0.1 | +7.2 | familiarity carries more |
| Sharpness only, 90 v 10 | +2.7 | |
| **Drilled 11 v raw 13** | +1.3 | about even: drilling is worth about two strength points |

A test holds all of these: drilled v raw between 6 and 13, familiarity more than sharpness, and drilled 11 v raw 13 within 5.

---

## 5. Transitions and their formulas

### Common conventions (answers critique points 10–13)

- **Normalisation:** a skill counts as `attr / 20` and an understanding tier as `tier / 3`, so both are 0..1. A side is scored as a **weighted average**, never a sum, so attack and defence are comparable whatever the number of terms.
- **No hard comparisons:** every contest is a logistic, `p = σ(bias + slope · (A − D))`. A 12 against an 11 is a lean, not a certainty.
- **Separation is continuous**, 0..1. The yes/no "in space / marked" split is gone, and the label is left to commentary.
- **Fatigue** applies to every skill read through `eff(agent, skill)`:
  - physical skills (`speed`, `driving`, `leading`, `stamina`, `rebounding`) lose up to 35%;
  - hands and technique lose 15%;
  - **vision and understanding fade by temperament**: nervy 25%, frontrunner 15%, big-game 10%, steady and leader 5%, battler 0%. This is the draft's "parameters affected by fatigue, personality dependent".
  - `eff` also applies bib fit, temperament for the match situation and trust, exactly as `emulate.js` does.
- **Bad habits** are the real `player.lapses` (`career.js`). One may be drawn per possession, at the emulation's rate. It shows **at the first event it belongs to** (`LAPSE_EVENT`):

  | Habit | Where it bites | Effect |
  |---|---|---|
  | `ball_lead`, `drifts`, `no_clear` | Attacker's separation | Lower |
  | `loses_mark`, `ball_watch`, `slow_recover`, `stops_watching` | The marker's player's separation | Higher |
  | `flat_pass` | Her choice | Blind to the lane risk |
  | `panics` | Her choice | Throws immediately |
  | `rush_shot` | The shot | As in `emulate.js` |

### READ

- Draw the **moment** and the **call**, exactly as in `emulate.js` (`readMoment`, `selectTactic`, copied rather than imported). A sharper defence produces more awkward pictures.
- `execution = 0.35 + 0.45·sharpness + 0.20·grasp`.
- Draw the **lapse**.
- **Transition edge** after a turnover: `0.8 × (attack's transition − defence's transition)`, added to separation and decaying by 60% each pass.

### SCAN: separation of each legal receiver

```
free  = 0.6·avg(speed, leading, driving) + 0.4·avg(leadTiming, spacing | circleWork in the circle)
deny  = 0.6·avg(marker's marking, speed)  + 0.4·marker's denyFront
logit = SEP_SLOPE·(free − deny) + SEP_BIAS
      − SEP_FORWARD·(band − 2)⁺ − SEP_CIRCLE·[circle]
      − MOMENT_TIGHT·[moment tightens this bib]  − DEFENCE_FRONT·(denyFront − 0.55)·(0.35 if the right play)
      + PLAY_SUITED·execution·(1 − 0.38·(helpCover − 0.55))   if she is the play's next receiver
      − PLAY_UNSUITED·(0.4 + 0.6·execution)                    everyone else, if the play is wrong
      + habit (the_hold, front_cut, roll_off in their pictures) + give-and-go (her last pass)
      + team tactic (channelling outside the circle, circle rotation in it)
      + the duel, outside the circle (below)
      + drives: SEP_DRIVE·(driving − marker's marking)·(half-seconds held)/2
      ± lapse + transition edge + N(0, SEP_NOISE)
separation = σ(logit)
```

Every term is returned, and the visualiser shows the sum under "why".

**The duel: stance, lead and contest (`duelOf`, `circleDuel`, 15 Dec 2026).** Each receiver and her marker play a duel before her separation is set. Along the court + is toward the goal the attack shoots at.

*No stance gives a step; each blinds someone.* Goal-side, the marker sees the lead, and the attacker cannot see which shoulder she will come round, or when. Fronting, the marker cannot see the run behind her. So the stance picks which contest is played, and skill decides it. (A first version gave a step to whoever led away from her marker. A reading attacker nearly always found one, so it added about 0.45 logit everywhere and made the lead back the answer to a goal-side marker; the designer pointed out that each stance hides something from the other side.)

- *Stance.* Outside the circle (since 20 Dec 2026) a marker reads the duel: for each stance, the lead her attacker would make against it and where that leaves her (`STANCE_PATH`); she takes the better, through a guess of `STANCE_NOISE`·(1 − denyFront). An experienced marker reads it right, an inexperienced one often guesses wrong. Markers who read the duel won more of it (possessions lost 34.5% → 36.0%), and `SEP_BIAS` went 0.35 → 0.45 to bring it back. *Forcing wide* (20 Dec 2026) is the default habit of a WD or GD whose denyFront understanding passes `CHAN_MIN` (`channelOf`: 0 at tier 1, a third at tier 2, full at tier 3): her WA or GA is pinned to the sideline (`CHAN_PIN`) and passes from there are easier to read (`CHAN_ANGLE`); a GA leading out in the circle is caught further from the post. Its counters: the inside roll (`SPLIT_BIAS`, `SPLIT_SLOPE`, `SPLIT_SEP`), the pocket feed to a holding GS (`POCKET`), the give-and-go through the middle if their C does not shift (`CHAN_GIVE`), and penalties as she turns inside (`CHAN_CONTACT`). "Force her onto her weak side" turns it off for that duel. In the circle a keeper still fronts with probability σ(`FRONT_BIAS` + `FRONT_SLOPE`·(denyFront − 0.5)). A zone plays goal-side. In the circle a "fronted" moment puts the GS's keeper in front, and keepers dropped deep (intent "defence") play behind. For the first `STANCE_SET` chain seconds after a turnover nobody has a stance.
- *Contests.* `DUEL_SLOPE` × (receiver − marker), centred, so an even contest adds nothing:

| Contest | When | Receiver | Marker |
|---|---|---|---|
| Sighted | a lead the marker sees | 0.7·avg(leading, driving, speed) + 0.3·disguise | 0.7·avg(speed, intercepting) + 0.3·denyFront·(½ + ½·attention) |
| Blind | a run she cannot see | 0.7·avg(lead skills) + 0.3·disguise | 0.7·avg(speed, marking) + 0.3·denyFront·attention |
| Body | a lead into her | avg(holding, driving, height) | avg(marking, intercepting, height) |
| Speed | no stance yet | speed | speed |

  Disguise is the receiver's `leadTiming` (`circleWork` in the circle) times her attention. The marker's skills count `ATTN_W` less for each unit of attention she has lost.
- *Which contest.* Outside the circle, goal-side: a lead forward is into her (body), back or across she sees (sighted). Fronting with the ball behind: the run forward, behind her, is blind; the lead back to the ball is into her (body); across she sees. In the circle, behind her keeper: out is sighted, hold and roll are the body battle; in front: out is into her (body), sealing or rolling behind her is blind and only a lob gets there.
- *Attention* (`attentionOf`): 1 + `ATTN_MOOD`·(mood − 1) − mental fade·fatigue. Temperament moves it further than it moves her skills: a nervy girl late in a tight match watches at about 0.70, 0.55 if tired as well; a leader at 1.10; a steady girl is unmoved. It matters most to a marker who cannot see, and to a receiver disguising her lead and reading the contests.
- *Ground.* A lead back is caught a band nearer her own end, if her bib may go there (a WA in the attacking third comes back to the centre third; a GS cannot leave the attacking third). In the circle the ground is the range: out is caught further from the post (−`C_RANGE`), a roll closer (+`C_RANGE`).
- *Choice.* She takes the lead worth most to her: what she thinks of its contest (through noise N(0, `LEAD_NOISE`·(1 − understanding·attention))), less `GROUND_PULL` for a lead back; a patient side favours the lead toward the ball (`PATIENT_LEAD`), a fast side the lead forward (`FAST_LEAD`). In the circle she weighs the range (`C_RANGE_PULL`) and whether her keeper will be in the ball's way (`PATH_FEAR`).
- *The catch.* Where the marker ends up still decides the contest for the ball. On the ball's side she is in its path (×(1 + `PATH_WIN`)) for any lead but the run away behind her, which leaves her behind the catch, blind (×(1 − `BEHIND_WIN`)), and needs a ball over her: a lob (`LOB_WILD`, height in the contest). On the far side (goal-side) she sees it all and comes round when she chooses: level with the catch, whatever the lead. That is the goal-side marker's weapon, the interception from behind. A receiver weighs it when she chooses her lead (`PATH_FEAR`).

This replaced three shortcut terms: `PATIENT_SHOW`, `ZONE_GIVE` and `INTENT_SUPPORT`. `INTENT_SHOW` (defence intent's receivers showing for the ball) was tried and removed: with the ground cost it made a defending side's attack slower and more error-prone (3.64 passes a possession, 39% lost), and without it its attack scores as before.

### CHOOSE (answers critique points 6–8)

1. **Legal candidates only:** correct band for her bib, no pass over a whole third, the centre-pass rule.
2. **Vision limits what she sees:** she sees `2 + round(4.5 · vision)` options, **forward ones first**. A low-vision passer misses the safe ball back to the WD, which is how "throws into traffic" happens without a special case.
3. **Value, not bib preference.** For each option:
   `EV = P(caught) · VALUE[band] − (1 − P(caught)) · VALUE[4 − band]`.
   `VALUE[b]` (`V_D_CIRCLE` … `V_CIRCLE`) is roughly the chance a possession with the ball in band `b` becomes a goal. For the side's own ball it is scaled by `vScale` (its shooters) and, for the ball kept where it is or passed back, by `stale` (§4b). A feed or a pass inside the circle is valued by `shotValue` instead. Losing it at band `b` hands the other side the ball at *their* band `4 − b`. So risk is cheap up front and expensive at the back, which is the real coaching trade-off. The draft's fixed "prefer WA/GA over WD/GD" is gone, and a ball back to the WD wins whenever it is the better option.
4. **Shooting** is one more option for GS and GA in the circle. Its value is `pGoal` (plus a putback), and shooters get a small `SHOOT_BIAS`.
5. **Perception:** her estimate is `EV + N(0, PERCEIVE_NOISE·((JUDGE_TOP − vision)/(JUDGE_TOP − ½))^JUDGE_POW·read)`, plus `PLAY_PULL · familiarity` towards the play's receiver. A drilled side looks for the play, which is again selection, not ability. `read` is her decision speed: `(1 + DECIDE_W·(1 − 2·decisions)) · DECIDE_LOOK^(held / ½ s)`. Vision is how much of the court she sees; decisions is how quickly she makes sense of it. A quick decider has the picture on her first look; a slow one is still unsure, and each half-second she holds sharpens it while the defence closes and the count runs. With JUDGE_TOP 1.0 and JUDGE_POW 2 a girl of perfect vision misjudges nothing and a poor one far more than before; an average one is as she was. Measured (19 Dec 2026): a whole side with vision and decisions 16 against one with 4 scores 14 more goals per 100 possessions (it was 6 with the straight-line form); one C alone, 4 to 16, is worth about 1.6 (it was 0.35). The average side's goals and turnovers did not move. Her misjudgement of each option is drawn once per catch (`S.looks`) and scaled by her current `read`, so a later look corrects her first impression rather than replacing it: holding is not another roll of the dice.
6. **Letting go:** she passes if `seen − VALUE[here] ≥ ACCEPT_START + PATIENCE[ballChoice tier] − ACCEPT_DROP · half-seconds held`.
   - Tier 0 ("throws the first thing she sees") lets go early.
   - Tiers 2–3 wait for better.
   - The threshold falls with the count, which is **desperation**. Weak players therefore fail through **forced, bad passes**, as in real netball, not through held-ball calls. In the last half-second she always lets go.

### HOLD

Half a second passes, and `SCAN` runs again. Drivers gain separation in proportion to `driving − marker's marking`. At 3 seconds the result is `HELD_BALL`, a free pass to her marker. This only happens if she has no legal option at all.

### RELEASE → FLIGHT → ARRIVE: one pass, one categorical outcome

| Exit | Probability (before the earlier exits are taken off) | Won by |
|---|---|---|
| `TIPPED` | `σ(logit(RELEASE_BASE) + RELEASE_SLOPE·(marker's 0.4·marking + 0.35·intercepting + 0.25·height − passer's avg(accuracy, feed, vision)))`; zero if her marker is out for a penalty | Passer's marker |
| `WAYWARD` | `WILD_BASE·(1.6 − accuracy)·(1 + 0.5·distance)·(1.4 if lob)` | Receiver's marker restarts it |
| `LANE_INT` | For each help defender standing between the two bands: `LANE_BASE[distance]·intercepting·(0.6 + 0.8·helpCover)·(1.5 − separation)`, with 1.5× into a packed circle | That help defender |
| `CONTESTED` | `(1 − separation)² · σ(CONTEST_BIAS + CONTEST_SLOPE·(D − A))`. D is the marker's marking, intercepting and height; A is the receiver's holding, leading and height. A **lob** over a fronted or held shooter weights height 0.55 instead of 0.30, so **height matters only where it should** (critique point 9). | Receiver's marker |
| `DROPPED` | `DROP_BASE·(1.6 − holding)` | Receiver's marker |
| `CAUGHT` | The remainder | — |

`CHOOSE` values exactly these odds (analytically), then `FLIGHT` draws them. Catching uses **`holding`**, not the passer's accuracy (critique point 5). An uncontested miss is `WAYWARD` or `DROPPED`, recorded as `bad_pass`, **never as an interception** (critique point 4).

### CAUGHT

- `FOOTWORK_BASE·(1.6 − holding)·(1.5 if caught under pressure)`, offside and attacking contact lead to `INFRINGE`, a free pass to her marker.
- Defensive contact leads to `PENALTY`: the attack keeps the ball, and the offender stands out for the next pass.
- The play advances a step if she was its receiver. Then it's back to `SCAN`.

### SHOOT, MISS, PUTBACK

This uses `emulate.js`'s formula (`0.65 + 0.07·(acc − 10) − pressure − tired`, the same accuracy mix, `rush_shot`, boxing out), with two changes:

- the pressure comes from **the named circle defender** (marking, intercepting, height against the shooter's height), scaled down by how free the shooter caught it;
- a free catch adds `SHOT_SEP·(separation − 0.5)`.

The GA shoots slightly further out on average.

**The rebound** (28 Dec 2026, `reboundOdds`). The two shooters and the two circle defenders go up for a missed shot. Each one's claim to it is `near · exp(CONTEST_SLOPE · up)`:

- `near` is how close the court has her to the post: 1 at the post, half as much one court row away;
- `up` is her rebounding and her height, weighed as in the contest for a lob (`LOB_HEIGHT`, 0.55 height).

Between even claims the attack wins `PUTBACK_BASE` (16%) of them, less when the defence knows how to box out (`PUTBACK_BOX`), because the defence is inside. Who wins it on either side is drawn from the same claims, and the record, the commentary, the picture and the next possession all name her. Before, only the GS's rebounding and the defence's boxing out counted, so the attack's share rose with the level of play even between equal sides; the GK was always shown with the ball, and the shooter's marker got the credit.

No new constant was fitted. Measured with `resolveChain`, about 100 misses a case, the average chance the attack wins its own miss back:

| | Before | Now |
|---|---|---|
| Equal sides, strength 11 | 15.3% | 15.6% |
| Equal sides, strength 16 | 21.3% | 15.7% |
| Equal sides, strength 18 | 23.5% | 15.3% |
| Strength 11, GS 10 cm taller | – | 18.3% |
| Strength 11, GK and GD 10 cm taller | – | 11.5% |

Whole matches (100 AI matches each, before and now, 95% ranges):

| | Strength 11, before | Now | Strength 17, before | Now |
|---|---|---|---|---|
| Goals a match | 97.9 ± 2.4 | 97.6 ± 2.6 | 125.1 ± 2.4 | 124.6 ± 2.1 |
| Possessions lost | 41.3% ± 1.3 | 41.2% ± 1.4 | 25.2% ± 1.2 | 24.9% ± 1.0 |
| Shooting | 85.9% ± 1.1 | 85.9% ± 1.1 | 88.5% ± 0.9 | 88.3% ± 0.9 |
| Rebounds a match, GK / GD | 4.7 / 2.0 | 3.4 / 3.6 | 4.9 / 1.7 | 3.3 / 4.0 |

The GD's rebounds rose because the credit used to follow whoever marked the shooter, usually the GK.

---

## 6. Every point from the critique, and where it went

| # | Critique | Resolution |
|---|---|---|
| A | "It isn't really Markov yet" | §2: play step, last passer and lapse state are now part of the state |
| B | No court location | §3: five bands, the third rule, legal zones, territory-aware turnovers |
| C | The defence only ever reacts | Moment (defensive picture), `denyFront`, `helpCover` on lane interceptions and against plays, the marker at release, `reboundBox`; defensive lapses |
| D | Choosing pass length | §5 CHOOSE: expected value with a location-dependent cost of losing it |
| 1 | Layer 0 runs too late | `SCAN` runs before `CHOOSE`, for every candidate |
| 2 | Layers 1 and 3 are the same event | A single `RELEASE → FLIGHT → ARRIVE` transition |
| 3 | State names don't match; no winner on a turnover | Named exits; `end.carrier` and `end.band` |
| 4 | A failed unmarked catch isn't an interception | `WAYWARD` / `DROPPED`, as `bad_pass` |
| 5 | Catching uses the passer's accuracy | `holding` |
| 6 | Candidates need legality checks | Legal bands, the third rule, the centre pass |
| 7 | Vision re-rank is a fixed bib preference | Vision limits what she sees and how accurately she values it; value drives the choice |
| 8 | Running out the clock is the wrong failure | A threshold that falls with the count, so weak passers force bad passes; held ball is rare |
| 9 | No pass type | Lob into a fronted circle (height-weighted, more wayward); flat ball to a free receiver (less lane risk) |
| 10 | Scales don't match | All 0..1, weighted averages |
| 11 | The two sides add different numbers of terms | Weighted averages on both sides |
| 12 | "Higher than" is a hard cutoff | Logistic everywhere |
| 13 | Binary in-space | Continuous separation; "attention" (understanding) and "physical" (skills) combined into one score |
| 14 | Fatigue declared but unused | `eff()` and `grasp()`, with temperament-dependent fade of the head |
| 15 | Bad habits had nothing behind them | They are the existing `player.lapses`; table in §5 |

---

## 7. Deliberately left out of the prototype

- **A forward run that gains ground (15 Dec 2026).** A lead back is caught a band nearer her own end; the mirror, a run behind a fronting marker carrying the catch a band further up, is not modelled. At the designer's request the forward run's advantage stays as separation (the blind contest) for now.
- **Team intent: what is still missing (14 Dec 2026).** (1) *(Done 15 Dec: `screenSet`.)* (2) *(Done 15 Dec: `caughtHigh`.)* (3) Who plays matters too little: the screen should read the GA's and C's defending, hanging high the GA's shooting and speed. (4) The GA's extra running is only in-match fatigue, cleared by a substitution; it could carry into the week's condition.

- *(Done, 12 Dec 2026: see "Handedness" under Live.)* **Handedness.** `match.js` had a full model (`HAND_PASS`, `HAND_REACH`).
- *(Done in the live engine, 13 Dec 2026: see "The match clock" under Live. The prototype's `playChainMatch` still plays 14 possessions per quarter per side, for comparison with the emulation.)* **A clock-driven match.**
- **Double-teaming**, and defensive set-ups beyond the moment and the three plans.
- **Team-plan fit and confusion (`STYLE_FIT` as a number), venue and home advantage.** These are additive edges in `emulate.js`. Plans and emphasis are now in the chain as mechanisms (§4b), but the side-against-side fit table is not applied as such.

---

## 8. Calibration

`node tools/chain-compare.mjs 250`: the same generated squads and the same match structure, emulation against chain. The squads have no plans or briefs set. Temperament is on, with the paper gap, as in the live engine. Applying it to defenders and to big-game players moved the figures by less than the noise.

| | Emulation | Chain | Target |
|---|---|---|---|
| **Even, strength 11** | | | |
| Goals / match | 48.2 | 46.4 | 40–60 |
| Home margin (neutral venue) | −0.1 | −0.2 | about 0 |
| Shots / side | 35.9 | 35.0 | |
| Shooting % | 66.9 | 66.3 | about 66 |
| Turnovers / side | 20.1 | 21.0 | about 20–26 |
| Passes / possession | — | 2.7 | 3–5 (junior) |
| **Stronger home, 13 v 9** — home margin | 19.6 | 16.9 | below the emulation: strength matters less in junior netball |
| **Drilled 90 v raw 10, with a playbook** — home margin | 7.3 | 9.4 | above the emulation: drilling matters more (§4c) |
| **Drilled 11 v raw 13** — home margin | — | 1.3 | about even |
| **Home advantage** (venue against neutral) | about 1.5 | about 0.4 | small |

Chain turnover kinds: intercept 66% (tipped, lane, contested, and feeds lost), bad pass 23%, footwork 6%, contact 4%, offside 2%. The drilling rows now give both sides the playbook of §4c (habits and team tactics), in the emulation too.

### The balance: less strength, more drilling, little home advantage

At the designer's request, the chain now weights things differently from the live engine.

**Strength counts for less.** Every pass compounded the skill gap, so 13 v 9 won by 24. Four slopes were lowered:

| Constant | Was | Now |
|---|---|---|
| `SEP_SLOPE` | 4.0 | 2.6 |
| `CONTEST_SLOPE` | 3.2 | 2.2 |
| `RELEASE_SLOPE` | 4.0 | 2.8 |
| `SHOT_SLOPE` | 0.06 | 0.045 |

**Drilling counts for more.** It is set out in §4c: cohesion from familiarity on every pass, in attack and defence, and set plays that run through the possession to the shot. Those changes brought the play constants back down (`PLAY_SUITED` 2.0, `PLAY_UNSUITED` 0.8, `PLAY_LANE` 0.4, `PLAY_SHOT` 0.12). `SHOT_BASE` is now 0.675.

**Home advantage is small.** `VENUE_EDGE` (0.012) is added to P(goal) for the side at its own venue (`cfg.venue`, as in `emulate.js`). Over about 35 shots that is worth about 0.4 goals. The live engine's is worth about 1.5 goals, 1.1 in a recent 600-match measure. With no venue set, the match is neutral.

`tests/chain.test.mjs` holds the balance:

- 13 v 9 wins by between 8 and 21;
- drilling is worth more than 3 goals, and about two strength points (§4c);
- the venue edge is under 0.02 and goes only to the home side.

### Known gaps, in priority order

1. *(Addressed: see the balance above.)* The drilling signal was too weak. It was 2.3 goals against the live engine's 5.3, because a suited play freed only one receiver at one step. Options considered:
   - let `execution` also cut the lane read against the play's pass (choreography beats help defence);
   - make a play's last step lead straight to a shot-quality bonus, as `emulate.js` does with `0.10·tacticEdge`.

   Both were done (`PLAY_LANE`, `PLAY_SHOT`).
2. *(Addressed: see the balance above.)* **Strength was too decisive** (24.1 against 19.4), and a mismatched pair of shooters is punished more than the live engine punishes them (one squad pair: 9.4–19.4 in the chain against 19.1–22.3 live). Every pass compounds the skill gap. `SEP_SLOPE`, `CONTEST_SLOPE` and the circle separation terms are the levers.
3. **The style matrix** (§4b): the zone is too strong across the board, and pressure on the feed too weak.
4. **Possessions are short** (2.7 passes).
5. **`V_*` are hand-set.** `VALUE_REL` and `STALE` patch the worst consequence. The real fix is to feed the batch's own band-to-goal rates back into the values (value iteration): the natural "Markov chain" step.
6. *(Fixed on this branch, in its own commit that applies cleanly to `main`.)* Squads used to differ between browsers, because `makePlayer` shuffled lapses with `sort(() => rng() − 0.5)`. Generation now uses a seeded Fisher–Yates shuffle (`shuffled` in `career.js`), so the same seed gives the same players in Node and in every browser. The figures above are on the new squads.

---

## 9. Path to the game

1. **Prototype (this branch):** engine, visualiser, comparison, tests.
2. **Calibrate:** close the gaps in §8 against `tools/chain-compare.mjs`. Add the sensitivity checks `emulate.js` records ("+3 shooting for GS and GA is worth about 6 goals", home advantage, a style fit of about ±2.5).
3. **Port the remaining edges:** plan fit and confusion as a table, venue, home advantage, trust. Decide whether briefs should change the match (§4b).
4. **Swap in behind `playMatch`**, behind a flag: `resolveChain` for `resolvePossession`. The guard test and the existing suite must pass unchanged.
5. **Picture from the chain:** give `picture.js` the real passes (`chain` RELEASE/CAUGHT steps) in place of `passPlan`'s invented ones. Commentary can then name *why*: "free because her lead timing beat the fronting".
6. **Then, optionally, AI fixtures** can use it too. They already run the emulation, so there is no speed problem to solve.

### Live (12 Dec 2026)

Steps 4 to 6 are done, behind an option. **Options** in the game's header chooses the match engine: the state machine (`chain`, the default) or the possession emulation the game launched with (`emulate`). A match keeps the engine it started with; the choice applies from the next match, for the AI's fixtures too (`setMatchEngine` in `emulate-match.js`, stored in the browser by `src/options.js`).

- **`src/chain-live.js`** puts `resolveChain` behind `playMatch`'s door: the same config and return shape, possession numbers and notability, muddle (a change of plan, a plan the side knows less well than its old one) taken off cohesion (`K.MUDDLE_COH`), and the coach's trust settling it. A re-roll (a change of plan, a quarter break) starts from what really happened (`past`): the real score, the real side in possession, the real restart. A match nobody watches is rolled one quarter at a time (`untilQuarter`), as it is rolled again at every break.
- **What really happened.** Each trace is digested into `p.real` (completed passes, the lost pass, the feeder, who was at fault, who won it) and dropped. `passPlan` and `breakdownBibs` read it, so the stats and the commentary name the girl who did it. `digest` also keeps the possession's **route** (`routeOf`): where it started, every hold, pass, catch, penalty and shot, and how it ended, with the band each ball was thrown from and to and how free the receiver was. `buildChainPicture` draws that route across the whole court: each pass goes from the real thrower to the real receiver, caught in the band the chain put it in; the receiver leads as the ball arrives, and her marker's distance at the catch shows how free she was (free about 1.7 m, crowded under 0.8 m). Turnovers are drawn where they happened (a lane interception in the centre third, a clear pressed in defence), then the other side breaks away. The old scripted choreography is used only by the older engine.
- **Tells.** The digest also leaves a few sideline-level tells per possession (`p.tells`): held it an age, free, left behind, the wrong option, a fumble, a catch out of a crowd, a long or rushed shot, the drilled move coming off or the wrong move called, and temperament when it moved a girl who was in the thick of it. The adapter counts them per quarter and girl (`m.tells`); `observations.js` turns them into at most two quarter-break notes (`OUR_TELLS`, `THEIR_TELLS`), and the commentary adds an occasional phrase (`FLAVOUR`). Never a number or the mechanism: a test holds every line to that.
- **Stats.** Passing is real now, so the quarter report shows passes per girl and the share of passes that found a teammate. The players' player award has its own baseline per bib for this engine (`BIB_DAY_CHAIN`), as every girl's numbers differ.
- **Handedness.** The bands have no left and right, so a girl's hand works as a matchup, as the old simulation measured it, scaled by her skill squared (`handSalience`: about 0.03 at a U13 average, 0.13 at U17, near 1 for an elite senior). *Leading*: she leads to her strong side and markers are used to right-handers, so the rarer hand gets free a little more, less what her marker has learned of her (`HAND_LEAD`, `HAND_DENY`). *The tip, the lane and the shot* are face-to-face duels (`handDuel`): an opposite-handed defender has her strong arm on the side the passer throws or the shooter releases, and whoever has the rarer hand is the one the other has not practised against (`HAND_ODD`). Every term is centred on the population, so league scoring is unchanged (300 paired matches at U13, U17, senior and elite: all within ±0.4 goals of off). What it is worth in a match, against right-handed sides: at U13 nothing measurable; at U17 a few tenths of a goal; at senior level, four left-handed attackers about +0.9 goals and three left-handed defenders about +1.9; at elite level about +2.2 either way. The sideline notices a left-hander whose lead keeps catching her marker out (tag `lefty`: rare at U13, in over half of senior matches). The older engine (emulate) has no handedness.
- **The match clock.** A quarter is 15 minutes and ends at the hooter, not after 28 possessions (`chain-live.js`, `CLOCK`). Each possession costs its play (the chain's seconds × 2.5, for the landing, pivoting and looking it does not step through; 4 s a shot; 8 s a penalty in play) and its restart (35 s for a centre pass after a goal, 12 s after a ball out of court, 8 s for a free pass after an infringement, nothing after an interception, a loose ball or a rebound), plus an average of 6.1 s of everything else (a ball rolling away, a word from the umpire), drawn from its own seeded stream so the clock never moves a draw in a possession. STOP is fitted so that a quarter holds 28 possessions on average, as the engine was balanced: 27.9 over 200 fixtures, from 19 to 41, and goals per match 41.2 against 41.1 before. The hooter ends the quarter wherever play is: a possession still being played is not counted. Each possession carries `clockAt` (seconds into its quarter) and `secs` (restart and play), and the adapter runs the clock the manager sees from them, so the commentary's times are when things happened. A re-roll keeps what was played and starts from the real time, and never extends a quarter the hooter has ended (`fromQuarter`). Two fast sides get about one more possession a quarter than two patient ones. Nothing in the chain yet *reads* the clock: no side runs it down when ahead late.
- **Centre passes alternate**, as in netball: whoever scored, the next centre pass belongs to the other team from the last one, and the first centre pass of each quarter alternates (the side that took it in the first quarter takes it in the third). Before, the side that conceded always restarted, which quietly helped whoever was behind. Now a goal from a won ball is followed by the scorer's own centre pass about a third of the time, so winning the ball is worth more: goals per match are unchanged (40.8 against 41.2 over 200 fixtures) and the mean winning margin rose from 4.7 to 6.2. The older engine (emulate) still gives the restart to the side that conceded.
- **Speed.** About 55 ms an AI fixture against 7 ms for the emulation (bib fit cached per agent, a lean trace with no per-candidate breakdowns). A league week is about a third of a second.
- **Fingerprints.** `tests/engine.test.mjs` pins both engines.



## 10. Questions for the designer

- Should **personality affect fatigue** beyond the head (for example, a battler's legs fading less)? The prototype only fades vision and understanding by temperament.
- Is three passes per possession right for under-13s, or should possessions be longer and scrappier?
- Should a manager be able to **see** separation and values in the match screen (the visualiser's inspector as a coaching tool), or should they stay hidden?
