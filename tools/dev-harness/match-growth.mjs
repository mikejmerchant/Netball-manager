/* Match growth harness (development plan phase 3).
   Plays 336 AI fixtures across six leagues and, after each, runs the real
   after-match step (processAIMatchEnd) for both clubs. Reports the progress
   a girl gains from one match, by quarters played and by how strong the
   opposition was, and how much of it lands outside her bib's key attributes.

   Run: node tools/dev-harness/match-growth.mjs */
import * as E from '../../src/engine.js';

const total = (p, dev, keys) => keys.reduce((s, k) => s + p.attr[k] * 100 + (dev.skillProg[k] || 0), 0);
const ALL = ['shooting', 'leading', 'holding', 'driving', 'accuracy', 'vision', 'feed', 'marking', 'intercepting', 'rebounding', 'speed', 'stamina'];
const sideStrength = (team, lineup) => {
  const r = E.POS_ORDER.map((pos) => team.players.find((p) => p.id === lineup[pos])).filter(Boolean);
  return r.reduce((s, p, i) => s + E.positionRating(p, E.POS_ORDER[i]), 0) / Math.max(1, r.length);
};

const byQ = { 1: [], 2: [], 3: [], 4: [] };
const byOpp = { weaker: [], even: [], stronger: [] };
let keySum = 0, allSum = 0;
const rng = E.makeSeededRng(99);
for (let s = 1; s <= 6; s++) {
  const c = E.makeLeague(s * 101).clubs;
  for (let i = 0; i < c.length; i++) for (let j = 0; j < c.length; j++) if (i !== j) {
    const home = structuredClone(c[i]), away = structuredClone(c[j]);
    const snap = (club) => Object.fromEntries(club.team.players.map((p) => [p.id,
      Object.fromEntries(ALL.map((k) => [k, total(p, club.dev[p.id], [k])]))]));
    const h0 = snap(home), a0 = snap(away);
    const m = E.playAIMatch(home, away, s * 1000 + i * 10 + j);
    const hs = sideStrength(m.homeTeam, m.homeLineup), as = sideStrength(m.awayTeam, m.awayLineup);
    E.processAIMatchEnd(rng, m, home, true);
    E.processAIMatchEnd(rng, m, away, false);
    for (const [club, before, isHome, ratio] of [[home, h0, true, as / hs], [away, a0, false, hs / as]]) {
      for (const p of club.team.players) {
        const part = m.participation[isHome ? 'home' : 'away'][p.id];
        if (!part || !part.quarters) continue;
        const dev = club.dev[p.id];
        const per = Object.fromEntries(ALL.map((k) => [k, total(p, dev, [k]) - before[p.id][k]]));
        const gain = ALL.reduce((t, k) => t + per[k], 0);
        const keys = new Set(Object.keys(part.positions).flatMap((b) => E.POS_KEY_ATTRS[b]));
        keySum += [...keys].reduce((t, k) => t + per[k], 0);
        allSum += gain;
        byQ[Math.min(4, part.quarters)].push(gain);
        byOpp[ratio < 0.95 ? 'weaker' : ratio > 1.05 ? 'stronger' : 'even'].push(gain / part.quarters);
      }
    }
  }
}
const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const every = Object.values(byQ).flat();
console.log(`progress per match played: ${avg(every).toFixed(1)}  (100 = one attribute point, n=${every.length})`);
console.log('by quarters played:');
for (const q of [1, 2, 3, 4]) console.log(`  ${q} quarter${q > 1 ? 's' : ' '}: ${avg(byQ[q]).toFixed(1)}  (${(avg(byQ[q]) / q).toFixed(1)} a quarter, n=${byQ[q].length})`);
console.log('per quarter, by opposition strength:');
for (const k of ['weaker', 'even', 'stronger']) console.log(`  ${k.padEnd(8)}: ${avg(byOpp[k]).toFixed(2)}  (n=${byOpp[k].length})`);
console.log(`outside her bibs' key attributes: ${(100 * (1 - keySum / allSum)).toFixed(1)}%`);
