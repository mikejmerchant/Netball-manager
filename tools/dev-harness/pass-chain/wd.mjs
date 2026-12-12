/* What a better WD does, pass by pass. The same matches twice, the away WD's
   marking, intercepting and speed each up by <boost> (default 3), and what
   changes in the home side's attack: passes to her WA, feeds into the circle,
   goals. Pass rates are far less noisy than margins.
   Usage: node wd.mjs [leagues=3] [boost=3] [bib=WD] */
import * as E from '../../../src/engine.js';
import { playMatchChain } from './chain.mjs';

const [nl = 3, boost = 3] = process.argv.slice(2, 4).map(Number);
const BIB = process.argv[4] || 'WD';
const leagues = Array.from({ length: nl }, (_, k) => E.makeLeague(101 + 101 * k));
const tally = () => ({ toWA: [0, 0], feed: [0, 0], feedPressed: [0, 0], cp: [0, 0], poss: 0, secs: 0, goals: 0, against: 0, margin: 0, n: 0 });
const base = tally(), better = tally();
const add = (t, m) => {
  for (const p of m.possessions) {
    if (p.side !== 'home') { continue; }
    t.poss++; t.secs += p.secs || 0;
    for (const c of p.chain || []) {
      if (c.receiver === 'WA') { t.toWA[0] += c.ok; t.toWA[1]++; }
      if (c.step === 'circle') { t.feed[0] += c.ok; t.feed[1]++; if (c.thrower === 'WA') { t.feedPressed[0] += c.ok; t.feedPressed[1]++; } }
      if (c.step === 'cp') { t.cp[0] += c.ok; t.cp[1]++; }
    }
  }
  t.goals += m.score.home; t.against += m.score.away; t.margin += m.score.home - m.score.away; t.n++;
};
for (const L of leagues) for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) if (i !== j) for (let r = 0; r < 2; r++) {
  const seed = (i * 131 + j * 17 + r * 7919 + 3) >>> 0;
  const home = L.clubs[i], away = L.clubs[j];
  add(base, E.playAIMatch(structuredClone(home), structuredClone(away), seed, { matchModel: playMatchChain }));
  const a2 = structuredClone(away);
  const id = E.aiLineup(a2.team, a2.avail, null)[BIB];
  const pl = a2.team.players.find((p) => p.id === id);
  for (const k of ['marking', 'intercepting', 'speed']) pl.attr[k] = Math.min(20, pl.attr[k] + boost);
  add(better, E.playAIMatch(structuredClone(home), a2, seed, { matchModel: playMatchChain }));
}
const pct = ([a, b]) => `${(100 * a / b).toFixed(1)}%`;
console.log(`${base.n} matches, the away ${BIB}'s marking, intercepting and speed +${boost}\n`);
console.log(`                               as she was   better`);
for (const [label, k] of [['home passes to the WA complete', 'toWA'], ['home centre passes complete', 'cp'], ['home feeds into the circle', 'feed'], ['  of them from the WA', 'feedPressed']]) {
  console.log(`${label.padEnd(31)}${pct(base[k]).padStart(10)}${pct(better[k]).padStart(9)}`);
}
console.log(`${'home seconds a possession'.padEnd(31)}${(base.secs / base.poss).toFixed(1).padStart(10)}${(better.secs / better.poss).toFixed(1).padStart(9)}`);
console.log(`${'home goals a match'.padEnd(31)}${(base.goals / base.n).toFixed(2).padStart(10)}${(better.goals / better.n).toFixed(2).padStart(9)}`);
console.log(`${'away goals a match'.padEnd(31)}${(base.against / base.n).toFixed(2).padStart(10)}${(better.against / better.n).toFixed(2).padStart(9)}`);
console.log(`\nmargin swing to the away side: ${((base.margin - better.margin) / base.n).toFixed(2)} goals a match`);
