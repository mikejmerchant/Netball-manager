/* The skill-value matrix: goals of margin a match for +2 in each skill at each
   bib, chain against live. Live figures come from ../training-value/out.*.jsonl
   (same method, paired seeds, fixed lineup).
   Usage: node matrix.mjs <cells-dir-or-files...> */
import fs from 'node:fs';
import path from 'node:path';
const here = path.dirname(new URL(import.meta.url).pathname);
const BIBS = ['GS', 'GA', 'WA', 'C', 'WD', 'GD', 'GK'];
const ATTRS = ['shooting', 'leading', 'holding', 'driving', 'accuracy', 'vision', 'feed', 'marking', 'intercepting', 'rebounding', 'speed', 'stamina'];
const SHORT = { shooting: 'shoot', leading: 'lead', holding: 'hold', driving: 'drive', accuracy: 'acc', vision: 'vision', feed: 'feed', marking: 'mark', intercepting: 'icpt', rebounding: 'rebd', speed: 'speed', stamina: 'stam' };
const KEY = { GS: ['shooting', 'holding', 'rebounding'], GA: ['shooting', 'leading', 'feed', 'driving'], WA: ['leading', 'feed', 'vision', 'driving'],
  C: ['vision', 'stamina', 'accuracy'], WD: ['marking', 'intercepting', 'speed'], GD: ['marking', 'intercepting', 'rebounding'], GK: ['marking', 'rebounding', 'intercepting'] };
const OUTSIDE = (b, a) => (a === 'shooting' || a === 'rebounding') && !['GS', 'GA', 'GD', 'GK'].includes(b) || (a === 'shooting' && ['GD', 'GK'].includes(b));

const lines = (f) => fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const chain = {}, live = {};
const args = process.argv.slice(2);
const files = args.flatMap((a) => (fs.statSync(a).isDirectory() ? fs.readdirSync(a).filter((f) => /^c\.\d+\.jsonl$/.test(f)).map((f) => path.join(a, f)) : [a]));
for (const f of files) for (const r of lines(f)) chain[`${r.pos}:${r.a}`] = r;
const tv = path.join(here, '../training-value');
for (const f of fs.readdirSync(tv).filter((x) => /^out\.\d+\.jsonl$/.test(x))) for (const r of lines(path.join(tv, f))) {
  const m = /^attr:(\w+):(\w+)$/.exec(r.id); if (m) live[`${m[1]}:${m[2]}`] = { perTwo: r.meanGD, se: r.se };
}
const fmt = (v) => (v == null ? '   –' : (v < 0 ? '' : ' ') + v.toFixed(2)).padStart(5);
function table(name, src) {
  console.log(`\n${name}: goals of margin a match for +2 (key skills marked *)`);
  console.log('     ' + ATTRS.map((a) => SHORT[a].padStart(6)).join(''));
  for (const b of BIBS) console.log(b.padEnd(5) + ATTRS.map((a) => { const r = src[`${b}:${a}`]; return (fmt(r && r.perTwo) + (KEY[b].includes(a) ? '*' : ' ')); }).join(''));
}
table('LIVE', live);
table('CHAIN', chain);

function summary(name, src) {
  let counts = 0, dead = 0, outside = 0, inside = 0;
  const share = [];
  for (const b of BIBS) {
    let keySum = 0, all = 0;
    for (const a of ATTRS) {
      const r = src[`${b}:${a}`]; if (!r) continue;
      const v = r.perTwo, sig = v > 2 * r.se && v > 0.02;
      if (OUTSIDE(b, a)) { outside++; continue; }
      inside++;
      if (sig) counts++; else dead++;
      const pv = Math.max(0, v); all += pv; if (KEY[b].includes(a)) keySum += pv;
    }
    share.push(`${b} ${all ? Math.round(100 * keySum / all) : 0}%`);
  }
  console.log(`\n${name}: ${counts} of ${inside} cells count (worth more than 0.02 and clear of noise), ${dead} do not`
    + ` (${outside} cells outside the circle left out: shooting and rebounding there)`);
  console.log(`  share of each bib's skill value in its old key skills: ${share.join('  ')}`);
}
summary('LIVE', live);
summary('CHAIN', chain);
