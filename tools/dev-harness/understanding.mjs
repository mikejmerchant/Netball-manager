/* Understanding routes harness (development plan phase 3).
   For each tier a girl is on, how much progress (100 = one tier) she gets from:
   - a brief carried all match, while stretched (the brief one tier above her)
   - a week with squad session and individual focus both on that concept.
   Averaged over every girl in 20 generated leagues, going in at condition 71,
   where a girl who plays every quarter settles.

   Run: node tools/dev-harness/understanding.mjs */
import * as E from '../../src/engine.js';

const COND = 71;
const players = [];
for (let s = 1; s <= 20; s++) for (const c of E.makeLeague(s * 17).clubs) for (const p of c.team.players) players.push([p, c.dev[p.id]]);
const avg = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;

console.log(`brief multiplier ${E.BRIEF_LEARNING}\ntier  brief (before P3.2)  brief (now)  week of sessions   brief/week`);
for (const cur of [0, 1, 2]) {
  const before = [], now = [], week = [];
  for (const [src, srcDev] of players) {
    const p = structuredClone(src), dev = structuredClone(srcDev);
    p.understanding.spacing = cur;
    p.hidden.tierCap.spacing = 3;
    dev.tierProg.spacing = 0;
    const rate = E.understandingRate(p, dev);
    before.push(26 * rate);
    now.push(26 * E.BRIEF_LEARNING * rate * (COND / 100) / (1 + cur * 0.55));
    E.trainPlayer(() => 0.5, p, dev, { status: 'available', condition: COND }, 'spacing_work', 'spacing_work');
    week.push((p.understanding.spacing - cur) * 100 + (dev.tierProg.spacing || 0));
  }
  console.log(`${cur}→${cur + 1}   ${avg(before).toFixed(1).padStart(8)}        ${avg(now).toFixed(1).padStart(6)}     ${avg(week).toFixed(1).padStart(8)}       ${(avg(now) / avg(week)).toFixed(2)}`);
}
