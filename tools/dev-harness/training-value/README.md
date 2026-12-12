# Training value harness

What one week of each training choice is worth, in goals per match, measured
on the live match engine (`src/chain.js`, through `playAIMatch`). See `docs/training-audit.md` for the
findings and the method.

```
cd tools/dev-harness/training-value
for s in 0 1 2 3 4 5 6 7; do node values.mjs $s 8 24 > out.$s.jsonl & done; wait   # ~100 min on 4 cores
for s in 0 1 2 3; do node playbook.mjs $s 4 16 > pb.$s.jsonl & done; wait # ~5 min
node gains.mjs [a-save-file.json]       # expected weekly gains per session -> gains.json
node analyse.mjs gen team               # or: save team, gen indiv
node rescale.mjs                        # squadScale that would even the sessions out
node focus.mjs                          # individual focus by bib, and the focusScale for each
cat pb.*.jsonl                          # playbook: GD with the tactic vs none
```

- `values.mjs`: paired-seed matches (same seed, one side changed) over three
  generated leagues, the home side on a fixed lineup. +2 to one attribute of one bib, +1 understanding tier on
  the seven, add or remove one bad habit on one bib, +16 plan familiarity
  from several starting levels, and -14 condition (what conditioning costs).
- `gains.mjs`: runs `trainPlayer` for every starter with every roll at its
  expectation (all are linear in the roll) and records progress per currency.
- `analyse.mjs`: multiplies the two.
- `rescale.mjs`: each session's value against the median, and the scale that
  would bring it there. `squadScale` in `career.js` targets the mean.
- To rerun only some figures: `node values.mjs 0 4 12 '^und:'`, then append
  the output to the last `out.*.jsonl` (later lines win).
- `playbook.mjs`: a managed side with one learned tactic against the same side
  with an empty playbook.
