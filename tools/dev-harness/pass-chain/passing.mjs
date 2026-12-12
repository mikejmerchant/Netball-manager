/* What passing skill is worth: the whole home side +3 in accuracy, feed and
   vision (or the skills named), by paired seeds. With CHAIN_P switches it
   shows which of passing's effects pays and which costs.
   Usage: node passing.mjs [leagues=3] [skills=accuracy,feed,vision] */
import * as E from '../../../src/engine.js';
import { playMatchChain } from './chain.mjs';

const nl = +(process.argv[2] || 3);
const skills = (process.argv[3] || 'accuracy,feed,vision').split(',');
const leagues = Array.from({ length: nl }, (_, k) => E.makeLeague(101 + 101 * k));
let sum = 0, sum2 = 0, n = 0;
const st = { base: { secs: 0, poss: 0, turn: 0, shots: 0 }, up: { secs: 0, poss: 0, turn: 0, shots: 0 } };
const tally = (m, t) => { for (const p of m.possessions) if (p.side === 'home') { t.poss++; t.secs += p.secs || 0; if (p.outcome === 'turnover') t.turn++; else t.shots++; } };
for (const L of leagues) for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) if (i !== j) {
  const seed = i * 131 + j * 17 + 5;
  const h = structuredClone(L.clubs[i]);
  const a = () => structuredClone(L.clubs[j]);
  const m0 = E.playAIMatch(structuredClone(h), a(), seed, { matchModel: playMatchChain });
  for (const p of h.team.players) for (const k of skills) p.attr[k] = Math.min(20, p.attr[k] + 3);
  const m1 = E.playAIMatch(h, a(), seed, { matchModel: playMatchChain });
  tally(m0, st.base); tally(m1, st.up);
  const x = (m1.score.home - m1.score.away) - (m0.score.home - m0.score.away);
  sum += x; sum2 += x * x; n++;
}
const mu = sum / n, se = Math.sqrt((sum2 / n - mu * mu) / n);
const line = (t) => `${(t.poss / n).toFixed(1)} possessions, ${(t.secs / t.poss).toFixed(1)} s each, turnovers ${(100 * t.turn / t.poss).toFixed(1)}%`;
console.log(`+3 ${skills.join('+')} on the whole side: ${mu.toFixed(2)} ±${se.toFixed(2)} goals (${n} fixtures)`);
console.log('  before', line(st.base)); console.log('  after ', line(st.up));
