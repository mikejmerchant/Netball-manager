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
  step, and how much the lead duel and the pass duel count.
- `compare.mjs`: goals, home edge, shooting, turnovers, conversion, the
  strength slope and the drilling dial, for either model; plus, for the
  chain, who receives the ball, where it is lost and where possessions start.
- `cells.mjs`: paired seeds, as `../training-value/values.mjs`. Pass `live`
  as the fourth argument to measure the live model the same way.
- `report.mjs`: duels by name, and where each side lost the ball.
