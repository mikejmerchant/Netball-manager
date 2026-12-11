import fs from 'fs';
const V = {};
const here = new URL('.', import.meta.url);
for (const f of fs.readdirSync(here).filter((f) => /^out\.\d\.jsonl$/.test(f)))
  for (const l of fs.readFileSync(new URL(f, here), 'utf8').trim().split('\n')) if (l) { const o = JSON.parse(l); V[o.id] = o; }
const G = JSON.parse(fs.readFileSync(new URL('./gains.json', here)));
const POS = ['GS', 'GA', 'WA', 'C', 'WD', 'GD', 'GK'];
const src = process.argv[2] || 'gen', slot = process.argv[3] || 'team';
const rows = [];
for (const [key, arr] of Object.entries(G)) {
  const [sl, s, sr] = key.split('|'); if (sl !== slot || sr !== src) continue;
  let sk = 0, un = 0, lp = 0; const unBy = {};
  for (const w of arr) {
    for (const p of POS) {
      for (const [a, d] of Object.entries(w.attr[p] || {})) sk += d * (V[`attr:${p}:${a}`]?.perUnit ?? 0);
      for (const [l, d] of Object.entries(w.lapse[p] || {})) lp += d * -(V[`lapse:${p}:${l}`]?.perUnit ?? 0);
    }
    for (const [k, d] of Object.entries(w.und)) { const v = d * (V[`und:${k}`]?.perUnit ?? 0); un += v; unBy[k] = (unBy[k] || 0) + v; }
  }
  const n = arr.length;
  rows.push({ s, skills: sk / n, und: un / n, habits: lp / n, total: (sk + un + lp) / n, unBy: Object.fromEntries(Object.entries(unBy).map(([k, v]) => [k, +(v / n).toFixed(4)])) });
}
rows.sort((a, b) => b.total - a.total);
const best = rows[0].total;
console.log(`${src} ${slot}: goals per match gained for the rest of the season, from ONE week (x100)`);
console.log('session'.padEnd(18), 'skills', ' und ', 'habits', ' total', ' vs best');
for (const r of rows) console.log(r.s.padEnd(18), (r.skills * 100).toFixed(2).padStart(6), (r.und * 100).toFixed(2).padStart(5), (r.habits * 100).toFixed(2).padStart(6), (r.total * 100).toFixed(2).padStart(6), (r.total / best * 100).toFixed(0).padStart(5) + '%', JSON.stringify(r.unBy));
