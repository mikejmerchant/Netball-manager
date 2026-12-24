/* Balls won in the passing lane: how often a help defender is on the ball's
   line before the ball, how ready she is for it, and how often she wins it.

     node tools/lane-report.mjs [possessions per system] [--strength=11] [--attack=patient|fast] [--set=x] [--json]

   This is the table to set beside match data. From video, for each pass with
   a defender already between passer and receiver as it is thrown: is she
   standing and facing the ball, or turning or running, or watching a player;
   and does she take it (or knock it to her side), get a hand to it and lose
   it, or not touch it.

   ON THE LINE is a flat pass whose line some help defender (not the one on
   the passer, not the receiver's marker) reaches before the ball, by her own
   race. The readiest of them says which row it is in (court-grid.js
   laneReady): MARKING has a player of her own to watch; ARRIVING has not, and
   gets there with less than half the time it takes to turn and plant
   (0.15 s); SET had longer. WON is the odds that the ball is taken in the
   lane, as the pass was drawn, once it is past the passer's own marker.

   --set gives LANE_SET for a second run on the same seeds: a what-if. It is
   0 in the game. */
import { resolveChain, K } from '../src/chain.js';
import { mulberry32 } from '../src/content.js';
import { squad, PLAYS } from '../src/chain-fixtures.js';

const args = process.argv.slice(2);
const opt = (name, d) => args.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? d;
const N = Number(args.find((a) => /^\d+$/.test(a)) || 1800);
const STRENGTH = Number(opt('strength', 11)), SET = Number(opt('set', 0)), ATTACK = opt('attack', null);
K.GEO = 1;

const STARTS = [{ type: 'centre' }, { type: 'turnover', band: 2, carrier: 'C' }, { type: 'rebound', band: 0, carrier: 'GK' }];
const PAIRS = 6;

function run(style) {
  const passes = [], goals = [];
  for (let k = 0; k < PAIRS; k++) {
    const attack = squad(700 + k, STRENGTH).onCourt, defence = squad(800 + k, STRENGTH).onCourt;
    for (let i = 0; i < N / PAIRS; i++) {
      const p = resolveChain(mulberry32(1000003 * (k + 1) + i), { attack, defence, repertoire: PLAYS, familiarity: 0.55, understanding: {}, sharpness: {}, defUnderstanding: {}, court: true, ...(ATTACK ? { atkPlan: { attackStyle: ATTACK } } : {}), defPlan: { defenceStyle: style } }, STARTS[i % 3]);
      goals.push(p.outcome === 'goal' ? 1 : 0);
      let scan = null;
      for (const t of p.chain) {
        if (t.candidates) scan = t;
        if (!/^(RELEASE|CLEAR|FEED)$/.test(t.to) || t.lob) continue;
        const race = scan?.candidates.find((c) => c.bib === t.receiver)?.race;
        if (!race) continue;
        const there = Object.entries(race.lanes).filter(([, m]) => m < 0);
        const ready = Math.max(0, ...there.map(([h]) => race.ready?.[h] || 0));
        passes.push({ row: !there.length ? null : ready >= 0.5 ? 'set' : ready > 0 ? 'arriving' : 'marking', won: t.pLane });
      }
    }
  }
  return { passes, goals };
}

const mean = (v) => v.reduce((a, b) => a + b, 0) / Math.max(1, v.length);
const ROWS = [['any', (p) => p.row], ['marking', (p) => p.row === 'marking'], ['arriving', (p) => p.row === 'arriving'], ['set', (p) => p.row === 'set']];
const out = [];
for (const style of ['oneOnOne', 'zone']) {
  let first = null;
  for (const size of SET ? [0, SET] : [0]) {
    K.LANE_SET = size;
    const r = run(style), d = first ? r.goals.map((g, i) => g - first[i]) : null, md = d && mean(d);
    first ||= r.goals;
    out.push({ style, size, goals: 100 * mean(r.goals), ...(d ? { change: 100 * md, ci: 196 * Math.sqrt(mean(d.map((x) => (x - md) ** 2)) / d.length) } : {}), passes: r.passes.length, lost: 100 * mean(r.passes.map((p) => p.won)),
      rows: ROWS.map(([name, f]) => { const v = r.passes.filter(f); return { name, n: v.length, share: 100 * v.length / r.passes.length, won: v.length ? 100 * mean(v.map((p) => p.won)) : null }; }) });
  }
}
if (args.includes('--json')) console.log(JSON.stringify(out, null, 1));
else {
  console.log(`strength ${STRENGTH}${ATTACK ? `, ${ATTACK} attack` : ''}, ${N} possessions a system`);
  for (const r of out) {
    console.log(`\n${r.style === 'zone' ? 'ZONE' : 'ONE ON ONE'}, LANE_SET ${r.size}: goals ${r.goals.toFixed(1)} per 100 possessions${r.ci != null ? ` (${r.change >= 0 ? '+' : ''}${r.change.toFixed(1)} ± ${r.ci.toFixed(1)})` : ''}; ${r.lost.toFixed(1)}% of ${r.passes} flat passes won in the lane`);
    for (const x of r.rows) console.log(`  on the line first, ${x.name.padEnd(9)} ${x.share.toFixed(1).padStart(5)}% of passes${x.won != null ? `, won ${x.won.toFixed(1).padStart(5)}%` : ''}`);
  }
}
