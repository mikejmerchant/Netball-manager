/* Suggested scale for each session, so its week is worth the median week.
   Reads out.*.jsonl (values.mjs) and gains.json (gains.mjs) for generated
   squads, team slot. A session's gains are linear in its coefficients, so
   multiplying every coefficient by the factor moves its value to the median.
   Run: node rescale.mjs */
import fs from 'fs';
const here = new URL('.', import.meta.url);
const V = {};
for (const f of fs.readdirSync(here).filter((f) => /^out\.\d\.jsonl$/.test(f)))
  for (const l of fs.readFileSync(new URL(f, here), 'utf8').trim().split('\n')) if (l) { const o = JSON.parse(l); V[o.id] = o; }
const G = JSON.parse(fs.readFileSync(new URL('./gains.json', here)));
const POS = ['GS', 'GA', 'WA', 'C', 'WD', 'GD', 'GK'];
const val = (arr) => {
  let t = 0;
  for (const w of arr) {
    for (const p of POS) {
      for (const [a, d] of Object.entries(w.attr[p] || {})) t += d * (V[`attr:${p}:${a}`]?.perUnit ?? 0);
      for (const [l, d] of Object.entries(w.lapse[p] || {})) t += d * -(V[`lapse:${p}:${l}`]?.perUnit ?? 0);
    }
    for (const [k, d] of Object.entries(w.und)) t += d * (V[`und:${k}`]?.perUnit ?? 0);
  }
  return t / arr.length;
};
const rows = Object.entries(G).filter(([k]) => k.startsWith('team|') && k.endsWith('|gen')).map(([k, arr]) => ({ s: k.split('|')[1], v: val(arr) }));
const sorted = rows.map((r) => r.v).sort((a, b) => a - b);
const median = sorted[Math.floor(sorted.length / 2)];
console.log(`median ${(median * 100).toFixed(2)} (x100 goals per match per week)`);
for (const r of rows.sort((a, b) => b.v - a.v)) console.log(r.s.padEnd(18), (r.v * 100).toFixed(2).padStart(6), (r.v / median * 100).toFixed(0).padStart(5) + '%', 'scale', (median / r.v).toFixed(2));
