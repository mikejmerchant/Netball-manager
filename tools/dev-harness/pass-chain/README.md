# Pass-chain prototype

A possession played as a short chain of passes up the court, each pass a
duel between named players. It replaces the live engine's possession model
(`playMatch` in `src/emulate.js`) for measurement only. The game never uses
it. A harness passes it as `matchModel` to `playAIMatch` or `createMatch`.
That is the only hook in `src/`, and with no model given the game is
unchanged.

The design and the results are in `docs/pass-chain-prototype.md`.

```
node tools/dev-harness/pass-chain/compare.mjs 12 both      # live against chain on the targets (~1 min)
node tools/dev-harness/pass-chain/report.mjs                # one match, and the report only the chain can write
for s in 0 1 2 3; do node tools/dev-harness/pass-chain/cells.mjs $s 4 12 > cells.$s.jsonl & done; wait
                                                            # +2 in each skill for each bib (~20 min on 4 cores)
```

- `chain.mjs`: the model. `P` holds its settings: the base log-odds of each
  step, how much the lead duel and the pass duel count, the WD's pressure on
  the thrower (`W_PRESS`), each side's bar for working the ball
  (`WORK_*`, `SHOT_READY`, `K_POS`) and the clock (`*_SECS`). Override any
  of them with `CHAIN_P='{"K_LEAD":0.5}'`.
- `compare.mjs`: goals, home edge, shooting, turnovers, conversion, the
  strength slope and the drilling dial, for either model; plus, for the
  chain, who receives the ball, where it is lost, where possessions start,
  and sides sorted by how much better than their opponents they pass:
  passes a possession, intercepts a pass, share of the clock, shot position.
- `cells.mjs`: paired seeds, as `../training-value/values.mjs`. Pass `live`
  as the fourth argument to measure the live model the same way.
- `importance.mjs [leagues] [reps] [live|chain] [bibs]`: one player +2 in
  every skill, by bib: how much each bib matters, and the centre court
  against the shooters.
- `features.mjs [leagues] [reps] [live|chain] [regex]`: height, each concept
  and each habit, by paired seeds.
- `temperament.mjs [bib] [leagues] [reps] [live]`: one girl steady against
  each temperament: margin, and how she plays under pressure and otherwise.
- `venue.mjs [leagues] [reps]`: the home edge by paired seeds, venue edge
  on and off. Far less noisy than `compare.mjs`'s home edge.
- `wd.mjs [leagues] [boost] [bib]`: the same matches twice, one defender's
  marking, intercepting and speed raised: pass rates and margin.
- `report.mjs`: duels by name, where each side lost the ball, time on the
  ball, and each WD's pressure on the WA's passes.
