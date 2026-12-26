/* Pressure on the passer: how long she holds the ball and what becomes of
   the pass, by the pressure on her and by the options she has.

     node tools/pressure-report.mjs [possessions per system] [--vision=x] [--throw=x] [--json]

   This is the table to set beside match data. Code each pass from video for
   four things: a defender on the passer or not AS SHE LOOKS UP, how many
   team-mates are free then, seconds from catch to release, and what became
   of it. Not whether she is marked as she throws: a passer who holds the
   ball gives the defender time to get there, so a long hold makes the
   pressure, and the table reads as if the pressure made the hold.

   A HOLD is from a catch outside the circle to the release, ball flight
   excluded: the landing and first look, then half a second for every look
   that found nothing worth throwing. Holds that begin a possession (a centre
   pass, a ball just won) and passes inside the circle are left out.
   PRESSURE is court-grid.js pressureOf at her first look: 0 with nobody on
   her (or a marker she is far too good for), 0.24 for an even contest. After a penalty the marker stands out of
   play, so those passes have a row of their own. OPTIONS are the passes on at
   her first look: those whose first defender would get there after the ball.
   LOST is a pass that did not end in the receiver's hands; ASTRAY the part
   of it that was simply thrown badly.

   --vision and --throw set ARMS_VISION and ARMS_THROW for a second run on
   the same seeds: a what-if. Both are 0 in the game. */
import { resolveChain, K } from '../src/chain.js';
import { mulberry32 } from '../src/content.js';
import { squad, PLAYS } from '../src/chain-fixtures.js';

const args = process.argv.slice(2);
const N = Number(args.find((a) => /^\d+$/.test(a)) || 1200);
const size = (name) => Number(args.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] || 0);
const WHAT_IF = { ARMS_VISION: size('vision'), ARMS_THROW: size('throw') };
K.GEO = 1;

const STARTS = [{ type: 'centre' }, { type: 'turnover', band: 2, carrier: 'C' }, { type: 'rebound', band: 0, carrier: 'GK' }];
const LOST = { TIPPED: 1, PRESSED: 1, LANE_INT: 1, WAYWARD: 1, CONTESTED: 1, DROPPED: 1, FEED_LOST: 1 };
const PAIRS = 6;

function run(style) {
  const holds = [], goals = [];
  for (let k = 0; k < PAIRS; k++) {
    const attack = squad(700 + k, 17).onCourt, defence = squad(800 + k, 17).onCourt;
    for (let i = 0; i < N / PAIRS; i++) {
      const p = resolveChain(mulberry32(1000003 * (k + 1) + i), { attack, defence, repertoire: PLAYS, familiarity: 0.55, understanding: {}, sharpness: {}, defUnderstanding: {}, court: true, defPlan: { defenceStyle: style } }, STARTS[i % 3]);
      goals.push(p.outcome === 'goal' ? 1 : 0);
      let from = null, options = null, press = null, penalty = false;
      p.chain.forEach((t, j) => {
        if (t.to === 'PENALTY') penalty = true;
        if (t.to === 'CAUGHT') { from = t.t; options = press = null; return; }
        if (/_SCAN$/.test(t.to) && from != null && options == null) options = t.candidates.filter((c) => c.race?.first > 0).length;
        if (!/_CHOOSE$/.test(t.to)) return;
        press ??= t.press;
        if (!t.chosen) return;
        const pen = penalty;
        penalty = false;
        if (from == null) return;
        const end = p.chain.slice(j + 1).find((x) => LOST[x.to] || x.to === 'CAUGHT' || x.to === 'CIRCLE');
        holds.push({ hold: t.t - from, press, pen, options, lost: end && LOST[end.to] ? 1 : 0, astray: end && (end.to === 'WAYWARD' || end.how === 'astray') ? 1 : 0 });
        from = null;
      });
    }
  }
  return { holds, goals };
}

const mean = (v) => v.reduce((a, b) => a + b, 0) / Math.max(1, v.length);
const q = (v, p) => [...v].sort((a, b) => a - b)[Math.min(v.length - 1, Math.floor(p * v.length))];
const BANDS = [['penalty, marker out', (h) => h.pen], ['none', (h) => !h.pen && h.press === 0], ['light (to 0.16)', (h) => !h.pen && h.press > 0 && h.press <= 0.16], ['even (to 0.32)', (h) => !h.pen && h.press > 0.16 && h.press <= 0.32], ['heavy', (h) => !h.pen && h.press > 0.32]];
const OPTS = [['none on', (h) => h.options === 0], ['1 on', (h) => h.options === 1], ['2 on', (h) => h.options === 2], ['3 or more on', (h) => h.options >= 3]];
const row = (name, hs) => ({ name, n: hs.length, ...(hs.length ? { mean: mean(hs.map((h) => h.hold)), q10: q(hs.map((h) => h.hold), 0.1), median: q(hs.map((h) => h.hold), 0.5), q90: q(hs.map((h) => h.hold), 0.9), lost: 100 * mean(hs.map((h) => h.lost)), astray: 100 * mean(hs.map((h) => h.astray)) } : {}) });
const table = (hs) => [row('all', hs), ...BANDS.map(([n, f]) => row(n, hs.filter(f))), ...OPTS.map(([n, f]) => row(n, hs.filter(f)))];

const runs = [['as shipped', { ARMS_VISION: K.ARMS_VISION, ARMS_THROW: K.ARMS_THROW }]];
if (WHAT_IF.ARMS_VISION || WHAT_IF.ARMS_THROW) runs.push([`vision ${WHAT_IF.ARMS_VISION}, throw ${WHAT_IF.ARMS_THROW}`, WHAT_IF]);
const out = [];
for (const style of ['oneOnOne', 'zone']) {
  let first = null;
  for (const [name, sizes] of runs) {
    Object.assign(K, sizes);
    const r = run(style);
    const d = first ? r.goals.map((g, i) => g - first[i]) : null, md = d && mean(d);
    first ||= r.goals;
    out.push({ style, run: name, goals: 100 * mean(r.goals), ...(d ? { change: 100 * md, ci: 196 * Math.sqrt(mean(d.map((x) => (x - md) ** 2)) / d.length) } : {}), rows: table(r.holds) });
  }
}
if (args.includes('--json')) console.log(JSON.stringify(out, null, 1));
else for (const r of out) {
  console.log(`\n${r.style === 'zone' ? 'ZONE' : 'ONE ON ONE'}, ${r.run}: goals ${r.goals.toFixed(1)} per 100 possessions${r.ci != null ? ` (${r.change >= 0 ? '+' : ''}${r.change.toFixed(1)} ± ${r.ci.toFixed(1)})` : ''}`);
  console.log('  hold, catch to release (s)      n   mean    q10 median    q90 | lost %  astray %');
  for (const x of r.rows) console.log(`  ${x.name.padEnd(24)} ${String(x.n).padStart(7)}${x.n ? [x.mean, x.q10, x.median, x.q90].map((v) => v.toFixed(2).padStart(7)).join('') : ''}${x.n ? ` | ${x.lost.toFixed(1).padStart(6)} ${x.astray.toFixed(1).padStart(9)}` : ''}`);
}
