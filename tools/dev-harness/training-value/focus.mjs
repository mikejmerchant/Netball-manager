/* Individual focus: what each session is worth to each bib's starter as her
   own focus, and the scale that evens the sessions out for the players each
   is meant for. "Meant for": the bibs where the session is worth at least
   half of what it is worth to the bib it suits best.
   Reads out.*.jsonl and gains.json (gen squads, indiv slot).
   Run: node focus.mjs */
import fs from 'fs';
import * as E from '../../../src/engine.js';
const here = new URL('.', import.meta.url);
const V = {};
for (const f of fs.readdirSync(here).filter((f) => /^out\.\d\.jsonl$/.test(f)))
  for (const l of fs.readFileSync(new URL(f, here), 'utf8').trim().split('\n')) if (l) { const o = JSON.parse(l); V[o.id] = o; }
const G = JSON.parse(fs.readFileSync(new URL('./gains.json', here)));
const MAX_FOCUS_SCALE = 3;   // see the note on focusScale in career.js
const POS = ['GS', 'GA', 'WA', 'C', 'WD', 'GD', 'GK'];
const src = process.argv[2] || 'gen';
const M = {};
for (const [key, arr] of Object.entries(G)) {
  const [slot, s, sr] = key.split('|'); if (slot !== 'indiv' || sr !== src) continue;
  M[s] = {};
  for (const p of POS) {
    let t = 0;
    for (const w of arr) {
      for (const [a, d] of Object.entries(w.attr[p] || {})) t += d * (V[`attr:${p}:${a}`]?.perUnit ?? 0);
      for (const [l, d] of Object.entries(w.lapse[p] || {})) t += d * -(V[`lapse:${p}:${l}`]?.perUnit ?? 0);
      for (const [k, d] of Object.entries((w.undPos || {})[p] || {})) t += d * (V[`und:${k}`]?.perUnit ?? 0);
    }
    M[s][p] = t / arr.length;
  }
}
const meant = {}, mval = {};
for (const [s, row] of Object.entries(M)) {
  const top = Math.max(...Object.values(row));
  meant[s] = POS.filter((p) => row[p] >= top * 0.5);
  mval[s] = meant[s].reduce((a, p) => a + row[p], 0) / meant[s].length;
}
/* The mean of the sessions that can reach it: one that would need more than
   MAX_FOCUS_SCALE stays below and does not drag the target down. */
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const all = Object.keys(mval);
let target = mean(all.map((s) => mval[s]));
const capped = (t) => all.filter((s) => (E.TRAINING[s].focusScale ?? 1) * t / mval[s] > MAX_FOCUS_SCALE);
target = mean(all.filter((s) => !capped(target).includes(s)).map((s) => mval[s]));
console.log(`${src}: one week as her own focus, goals per match (x100), by bib. * = meant for`);
console.log('session'.padEnd(18) + POS.map((p) => p.padStart(7)).join('') + '   meant');
for (const s of Object.keys(M).sort((a, b) => mval[b] - mval[a]))
  console.log(s.padEnd(18) + POS.map((p) => ((M[s][p] * 100).toFixed(2) + (meant[s].includes(p) ? '*' : ' ')).padStart(7)).join('')
    + (mval[s] * 100).toFixed(2).padStart(8) + '  focusScale ' + (E.TRAINING[s].focusScale ?? 1).toFixed(2) + ' -> '
    + Math.min(MAX_FOCUS_SCALE, (E.TRAINING[s].focusScale ?? 1) * target / mval[s]).toFixed(2));
console.log('\nper bib: best focus vs the median of the sessions meant for her');
for (const p of POS) {
  const xs = Object.keys(M).filter((s) => meant[s].includes(p)).map((s) => [s, M[s][p]]).sort((a, b) => b[1] - a[1]);
  const med = xs[Math.floor(xs.length / 2)][1];
  console.log(p.padEnd(3), `${xs.length} sessions, best ${xs[0][0]} ${(xs[0][1] * 100).toFixed(2)}, median ${(med * 100).toFixed(2)}, ratio ${(xs[0][1] / med).toFixed(1)}x`);
}
