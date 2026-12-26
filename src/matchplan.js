/* THE MATCH PLAN's rules (the sheet itself is MatchPlanSheet in app.jsx).
   Pure, so tests/matchplan.test.mjs can check them without a browser. */
import { POS_ORDER, emptyLineup, isAvailable } from './engine.js';

/* Put `id` at `pos` in a quarter's line-up; if she was already somewhere
   else in that quarter, the two swap. Empty string clears the spot. */
export function placeInQuarter(lu, pos, id) {
  const next = { ...emptyLineup(), ...(lu || {}) };
  if (!id) { next[pos] = null; return next; }
  const was = POS_ORDER.find((q) => next[q] === id);
  if (was) next[was] = next[pos];
  next[pos] = id;
  return next;
}

/* The team for a quarter break from the plan: planned girls who can play,
   then whoever was on before for any gap, never anyone twice. */
export function lineupFromPlan(planned, current, avail) {
  const ok = (id) => id && avail[id] && isAvailable(avail[id]);
  const next = emptyLineup();
  const used = new Set();
  for (const pos of POS_ORDER) {
    const id = planned && planned[pos];
    if (ok(id) && !used.has(id)) { next[pos] = id; used.add(id); }
  }
  for (const pos of POS_ORDER) {
    const id = current && current[pos];
    if (!next[pos] && ok(id) && !used.has(id)) { next[pos] = id; used.add(id); }
  }
  return next;
}
