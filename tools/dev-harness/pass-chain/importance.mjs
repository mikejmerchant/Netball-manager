/* How much each bib matters: the same matches twice, one home player +2 in
   every skill (capped at 20), and the swing in margin. A whole-player measure
   is far less noisy than one skill at a time, and it answers the balance
   question directly: is a better C worth about as much as a better GS?
   Usage: node importance.mjs [leagues=3] [reps=4] [live] [bibs=GS,GA,WA,C,WD,GD,GK] */
import * as E from '../../../src/engine.js';
import { playMatchChain, classic } from './chain.mjs';

const [nl = 3, reps = 4] = process.argv.slice(2, 4).map(Number);
const model = process.argv[4] === 'live' || process.argv.includes('classic') ? classic : playMatchChain;
const bibs = (process.argv[5] || E.POS_ORDER.join(',')).split(',');
const leagues = Array.from({ length: nl }, (_, k) => E.makeLeague(101 + 101 * k));
for (const L of leagues) for (const c of L.clubs) for (const p of c.team.players) c.avail[p.id].condition = 75;
const opts = model ? { matchModel: model } : {};
const margin = (h, a, seed) => { const m = E.playAIMatch(h, a, seed, opts); return m.score.home - m.score.away; };
const out = {};
for (const bib of bibs) {
  let sum = 0, sum2 = 0, n = 0;
  for (const L of leagues) for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) if (i !== j) for (let r = 0; r < reps; r++) {
    const seed = (i * 131 + j * 17 + r * 7919 + 5) >>> 0;
    const home = L.clubs[i], away = L.clubs[j];
    const h2 = structuredClone(home);
    const pl = h2.team.players.find((p) => p.id === E.aiLineup(h2.team, h2.avail, null)[bib]);
    for (const k of Object.keys(pl.attr)) pl.attr[k] = Math.min(20, pl.attr[k] + 2);
    const x = margin(h2, structuredClone(away), seed) - margin(structuredClone(home), structuredClone(away), seed);
    sum += x; sum2 += x * x; n++;
  }
  const mu = sum / n, se = Math.sqrt((sum2 / n - mu * mu) / n);
  out[bib] = mu;
  console.log(`${bib.padEnd(3)} ${mu.toFixed(2).padStart(5)} ±${se.toFixed(2)} goals of margin for +2 in every skill (${n} matches)`);
}
const has = (...b) => b.every((x) => x in out);
if (has('GS', 'GA', 'WA', 'C', 'WD')) {
  const shoot = out.GS + out.GA, mid = out.WA + out.C + out.WD;
  console.log(`\nshooters (GS+GA) ${shoot.toFixed(2)}   centre court (WA+C+WD) ${mid.toFixed(2)}   ratio ${(mid / shoot).toFixed(2)}`);
}
