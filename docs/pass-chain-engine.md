# The pass-chain match engine: spec and prototype

Status: **prototype on branch `claude/jolly-fermi-kklqvp`, not wired into the game.**

| | |
|---|---|
| Engine | `src/chain.js` |
| Visualiser | `chain.html` + `src/chain-viz.js` (`npm run dev`, then open `/chain.html`) |
| Squads for tools | `src/chain-fixtures.js` |
| Calibration against the live engine | `node tools/chain-compare.mjs [matches] [seed]` |
| Tests | `tests/chain.test.mjs` |

---

## 1. Where this fits: what actually runs today

The first critique of the draft assumed `src/match.js` was the live engine. **It is not.**

| Module | What it is | Who uses it on `main` |
|---|---|---|
| `src/match.js` (5,700 lines) | The *simulation branch*: 10 Hz spatial physics, agents in metres, set-play choreography | Only the training-screen rehearsal in `career.js` (`createMatch` with `REHEARSAL_SEED`), plus some helpers and constants that `career.js` imports. |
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

1. **Drilling acts on selection, not on ability.** Familiarity changes *which* play is called (the moment and the call are copied from `emulate.js`). It never makes anyone better at netball.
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

Open `chain.html` to see this drawn from the engine's own declaration (`STATES`, `EDGES`). The engine throws if it ever takes an undeclared edge, and the tests walk 6,000 possessions to check that every edge is reachable. The one exception is `HOLD → HELD_BALL`, which is rare by design (see CHOOSE).

```
START_CENTRE ─┐
START_TURNOVER┼─► READ ─► SCAN ─► CHOOSE ─┬─► HOLD ─┬─► SCAN            (half a second passes)
START_REBOUND ┘                   ▲       │         └─► HELD_BALL ✗
                                  │       ├─► SHOOT ─┬─► GOAL ●
                                  │       │          └─► MISS ─┬─► PUTBACK ─► SHOOT
                                  │       │                    └─► DEF_REBOUND ✗
                                  │       └─► RELEASE ─┬─► TIPPED ✗
                                  │                    └─► FLIGHT ─┬─► WAYWARD ✗
                                  │                                ├─► LANE_INT ✗
                                  │                                └─► ARRIVE ─┬─► CONTESTED ✗
                                  │                                            ├─► DROPPED ✗
                                  └──────────── PENALTY ◄── CAUGHT ◄───────────┘
                                                            └─► INFRINGE ✗
```

### How the draft's layers map

| Draft | Problem | Now |
|---|---|---|
| Layer 0 "player in space", evaluated for the receiver *after* she is chosen | Layer 2 already needs it for *every* candidate, before choosing | `SCAN` computes separation for every legal receiver, then `CHOOSE` uses it. The value is kept until the catch. |
| Layer 1 "receiving" and Layer 3 "making a pass" both resolve interceptions | The same event seen from two ends, so it could be counted twice | One pass transition: `RELEASE → FLIGHT → ARRIVE → CAUGHT`, with each way to fail as its own named exit |
| Both failure branches go to "player is marked, choosing a pass" | That state didn't exist, and nobody was named as winning the ball | The possession ends. `end` names the winner (always a specific defender) and the band. |
| Layer 2 timeout leads to "Referee calls turnover" | Fine, but under the old logic it was the *main* way weak passers failed | `HELD_BALL` stays, but is rare by design. See `CHOOSE`. |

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
      + drives: SEP_DRIVE·(driving − marker's marking)·(half-seconds held)/2
      ± lapse + transition edge + N(0, SEP_NOISE)
separation = σ(logit)
```

Every term is returned, and the visualiser shows the sum under "why".

### CHOOSE (answers critique points 6–8)

1. **Legal candidates only:** correct band for her bib, no pass over a whole third, the centre-pass rule.
2. **Vision limits what she sees:** she sees `2 + round(4.5 · vision)` options, **forward ones first**. A low-vision passer misses the safe ball back to the WD, which is how "throws into traffic" happens without a special case.
3. **Value, not bib preference.** For each option:
   `EV = P(caught) · VALUE[band] − (1 − P(caught)) · VALUE[4 − band]`.
   `VALUE[b]` is the chance a possession with the ball in band `b` becomes a goal. Losing it at band `b` hands the other side the ball at *their* band `4 − b`. So risk is cheap up front and expensive at the back, which is the real coaching trade-off. The draft's fixed "prefer WA/GA over WD/GD" is gone, and a ball back to the WD wins whenever it is the better option.
4. **Shooting** is one more option for GS and GA in the circle. Its value is `pGoal` (plus a putback), and shooters get a small `SHOOT_BIAS`.
5. **Perception:** her estimate is `EV + N(0, PERCEIVE_NOISE·(1 − 0.75·vision))`, plus `PLAY_PULL · familiarity` towards the play's receiver. A drilled side looks for the play, which is again selection, not ability.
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

- **Handedness.** `match.js` has a full model (`HAND_PASS`, `HAND_REACH`). It would slot into separation (leading to her strong side) and the lane odds.
- **A clock-driven match.** `playChainMatch` keeps the emulation's 14 possessions per quarter per side, so the two can be compared possession for possession. The chain's `seconds` (about 4 of live ball) leaves out stoppages. A clock-driven match needs a stoppage model before possessions can come from time.
- **Defensive set-ups beyond the moment**: zone defence and double-teaming. The hook is the moment table plus `laneDefenders`.
- **Sideline emphasis, team-plan fit and confusion, venue.** These are all additive edges in `emulate.js`. They would be ported as small logit terms on separation (attack) and lane reads (defence).

---

## 8. Calibration

`node tools/chain-compare.mjs 300`: the same generated squads and the same match structure, emulation against chain.

| | Emulation | Chain | Target |
|---|---|---|---|
| **Even, strength 11** | | | |
| Goals / match | 48.2 | 43.5 | 40–60 |
| Shots / side | 35.5 | 33.1 | |
| Shooting % | 67.6 | 65.5 | about 66 |
| Turnovers / side | 20.5 | 22.9 | about 20–26 |
| Passes / possession | — | 2.9 | 3–5 (junior) |
| **Stronger home, 13 v 9** — home margin | 19.6 | 25.6 | close to the emulation |
| **Drilled 90 v raw 10** — home margin | 5.1 | 2.3 | **about 5–7** |

Chain turnover kinds: intercept 65% (tipped, lane and contested), bad pass 22%, footwork 6%, contact 5%, offside 3%.

### Known gaps, in priority order

1. **The drilling signal is half the emulation's (2.3 against 5.1 goals).** A suited play only frees one receiver at one step. Options:
   - let `execution` also cut the lane read against the play's pass (choreography beats help defence);
   - make a play's last step lead straight to a shot-quality bonus, as `emulate.js` does with `0.10·tacticEdge`.
2. **Strength is slightly too decisive** (25.6 against 19.6). Every pass compounds the skill gap. `SEP_SLOPE` and `CONTEST_SLOPE` are the levers.
3. **Possessions are short** (2.9 passes). Lower `ACCEPT_START` a little, or add a real cost of rushing a long ball.
4. **`VALUE[]` is hand-set.** The batch already counts, for each band, how often a possession that reaches it ends in a goal. Feeding that back (value iteration) would make the choice model consistent with its own outcomes. This is the natural "Markov chain" step.

---

## 9. Path to the game

1. **Prototype (this branch):** engine, visualiser, comparison, tests.
2. **Calibrate:** close the gaps in §8 against `tools/chain-compare.mjs`. Add the sensitivity checks `emulate.js` records ("+3 shooting for GS and GA is worth about 6 goals", home advantage, a style fit of about ±2.5).
3. **Port the remaining edges:** emphasis, plan fit and confusion, venue, trust.
4. **Swap in behind `playMatch`**, behind a flag: `resolveChain` for `resolvePossession`. The guard test and the existing suite must pass unchanged.
5. **Picture from the chain:** give `picture.js` the real passes (`chain` RELEASE/CAUGHT steps) in place of `passPlan`'s invented ones. Commentary can then name *why*: "free because her lead timing beat the fronting".
6. **Then, optionally, AI fixtures** can use it too. They already run the emulation, so there is no speed problem to solve.

## 10. Questions for the designer

- Should **personality affect fatigue** beyond the head (for example, a battler's legs fading less)? The prototype only fades vision and understanding by temperament.
- Is three passes per possession right for under-13s, or should possessions be longer and scrappier?
- Should a manager be able to **see** separation and values in the match screen (the visualiser's inspector as a coaching tool), or should they stay hidden?
