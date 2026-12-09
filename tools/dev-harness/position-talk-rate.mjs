/* Position talk agreement rate (trust plan, phase 1).
   Phase 1 moves the talk's "will she listen" from mostly her mood onto her
   trust level (tau), with mood only tilting it. The plan holds the overall
   rate of "agreed" within 5 points of what it was. This measures it.

   Every first-team girl of 40 generated leagues is asked about every other
   bib, never tried there and after 10 quarters there, at a spread of moods
   and of trust records (how earlier advice went), in three different weeks
   so the hash draws vary. Each talk is undone afterwards. Reports the share
   that agreed, refused and were unsure, overall and by mood.

   Run: node tools/dev-harness/position-talk-rate.mjs */
import * as E from '../../src/engine.js';

/* Moods weighted towards where a squad actually sits (it starts at 70). */
const MOODS = [[35, 1], [50, 2], [60, 3], [70, 4], [80, 3], [90, 1]];
const RECORDS = [[-0.2, 1], [0, 4], [0.15, 1]];
const WEEKS = [2, 6, 11];
const tally = () => ({ agreed: 0, refused: 0, unsure: 0, n: 0 });
const all = tally();
const byMood = Object.fromEntries(MOODS.map(([m]) => [m, tally()]));
/* The talks a good manager would have: a bib that suits her about as well as
   her own, or better (hidden aptitude within 0.15 of her Prefers). */
const close = tally();

for (let seed = 1; seed <= 40; seed++) {
  const L = E.makeLeague(seed * 7919);
  const you = E.playerClub(L);
  you.morale = {};
  for (const p of you.team.players) you.morale[p.id] = { value: 70, reasons: [] };
  for (const week of WEEKS) {
    L.week = week;
    for (const p of you.team.players) {
      if (E.isAllRounder(p)) continue;
      const from = E.preferredPos(p);
      const quarters = { ...(p.bibQuarters || {}) };
      const apt = (p.hidden && p.hidden.aptitude) || {};
      for (const pos of E.POS_ORDER) {
        if (pos === from) continue;
        const near = (apt[pos] ?? 0.8) >= (apt[from] ?? 1) - 0.15;
        for (const tried of [0, 10]) {
          p.bibQuarters = tried ? { ...quarters, [pos]: (quarters[pos] || 0) + tried } : { ...quarters };
          for (const [mood, wm] of MOODS) {
            for (const [rec, wr] of RECORDS) {
              const mor = you.morale[p.id] = { value: mood, reasons: [], trustRecord: rec };
              const r = E.positionTalk(L, p.id, pos);
              const w = wm * wr;
              for (const t of near ? [all, byMood[mood], close] : [all, byMood[mood]]) { t[r.outcome] += w; t.n += w; }
              delete p.prefPos;
              void mor;
            }
          }
        }
      }
      p.bibQuarters = quarters;
    }
  }
}
const pct = (t, k) => `${(100 * t[k] / t.n).toFixed(1)}%`.padStart(6);
console.log('                agreed  unsure  refused');
console.log(`all moods      ${pct(all, 'agreed')}  ${pct(all, 'unsure')}  ${pct(all, 'refused')}`);
console.log(`a bib that suits ${pct(close, 'agreed')}  ${pct(close, 'unsure')}  ${pct(close, 'refused')}`);
for (const [m] of MOODS) {
  const t = byMood[m];
  console.log(`mood ${String(m).padEnd(9)} ${pct(t, 'agreed')}  ${pct(t, 'unsure')}  ${pct(t, 'refused')}`);
}
