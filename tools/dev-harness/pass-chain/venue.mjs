/* The home edge, by paired seeds: every match played twice, once with the
   home side's venue edge and once without. The difference in margin is the
   home edge, with far less noise than comparing home and away results.
   Usage: node venue.mjs [leagues=6] [reps=2] */
import * as E from '../../../src/engine.js';
import { P, playMatchChain } from './chain.mjs';

const [nl = 6, reps = 2] = process.argv.slice(2, 4).map(Number);
const leagues = Array.from({ length: nl }, (_, k) => E.makeLeague(101 + 101 * k));
const mul = P.VENUE_MUL;
let sum = 0, sum2 = 0, n = 0;
for (const L of leagues) for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) if (i !== j) for (let r = 0; r < reps; r++) {
  const seed = (i * 131 + j * 17 + r * 7919 + 13) >>> 0;
  const margin = () => { const m = E.playAIMatch(structuredClone(L.clubs[i]), structuredClone(L.clubs[j]), seed, { matchModel: playMatchChain }); return m.score.home - m.score.away; };
  P.VENUE_MUL = mul; const a = margin();
  P.VENUE_MUL = 0; const b = margin();
  const x = a - b; sum += x; sum2 += x * x; n++;
}
const mu = sum / n, se = Math.sqrt((sum2 / n - mu * mu) / n);
console.log(`home edge ${mu.toFixed(2)} ±${se.toFixed(2)} goals a match (${n} matches, VENUE_MUL ${mul})`);
