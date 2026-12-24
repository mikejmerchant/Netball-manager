/* Balls won in the passing lane: how often a help defender gets to the
   ball's line before the ball, whether she is spare, and how often she wins
   it.

     node tools/lane-report.mjs [possessions per system] [--strength=11] [--attack=patient|fast] [--spare=x] [--json]

   This is the table to set beside match data. From video of a zone, for each
   pass where a defender with nobody to mark gets to the ball's path before
   the ball: does she win it (take it, or knock it to her side)? The game
   says about one in four, on the designer's judgement; a count would settle
   LANE_SPARE (chain.js).

   ON THE LINE is a pass whose line some help defender (not the one on the
   passer, not the receiver's marker) reaches before the ball, by her own
   race. MARKING: all of them have a player of their own to watch. SPARE: one
   has nobody to mark (court-grid.js isSpare). WON counts the passes taken in
   the lane.

   --spare gives another LANE_SPARE for a second run on the same seeds. */
import { resolveChain, K } from '../src/chain.js';
import { mulberry32 } from '../src/content.js';
import { squad, PLAYS } from '../src/chain-fixtures.js';

const args = process.argv.slice(2);
const opt = (name, d) => args.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? d;
const N = Number(args.find((a) => /^\d+$/.test(a)) || 1800);
const STRENGTH = Number(opt('strength', 11)), SPARE = opt('spare', null), ATTACK = opt('attack', null);
K.GEO = 1;

const STARTS = [{ type: 'centre' }, { type: 'turnover', band: 2, carrier: 'C' }, { type: 'rebound', band: 0, carrier: 'GK' }];
const PAIRS = 6, SHIPPED = K.LANE_SPARE;

function run(style) {
  const passes = [], goals = [];
  for (let k = 0; k < PAIRS; k++) {
    const attack = squad(700 + k, STRENGTH).onCourt, defence = squad(800 + k, STRENGTH).onCourt;
    for (let i = 0; i < N / PAIRS; i++) {
      const p = resolveChain(mulberry32(1000003 * (k + 1) + i), { attack, defence, repertoire: PLAYS, familiarity: 0.55, understanding: {}, sharpness: {}, defUnderstanding: {}, court: true, ...(ATTACK ? { atkPlan: { attackStyle: ATTACK } } : {}), defPlan: { defenceStyle: style } }, STARTS[i % 3]);
      goals.push(p.outcome === 'goal' ? 1 : 0);
      let scan = null;
      for (const [j, t] of p.chain.entries()) {
        if (t.candidates) scan = t;
        if (!/^(RELEASE|CLEAR|FEED)$/.test(t.to)) continue;
        const race = scan?.candidates.find((c) => c.bib === t.receiver)?.race;
        if (!race) continue;
        const end = p.chain.slice(j + 1).find((x) => x.to === 'CAUGHT' || x.to === 'CIRCLE' || x.kind);
        const won = end && (end.to === 'LANE_INT' || /^picked/.test(end.how || '')) ? 1 : 0;
        passes.push({ row: !Object.values(race.lanes).some((m) => m < 0) ? null : race.spare?.length ? 'spare' : 'marking', won });
      }
    }
  }
  return { passes, goals };
}

const mean = (v) => v.reduce((a, b) => a + b, 0) / Math.max(1, v.length);
const ROWS = [['any', (p) => p.row], ['marking', (p) => p.row === 'marking'], ['spare', (p) => p.row === 'spare']];
const out = [];
for (const style of ['oneOnOne', 'zone']) {
  let first = null;
  for (const size of SPARE != null ? [SHIPPED, Number(SPARE)] : [SHIPPED]) {
    K.LANE_SPARE = size;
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
    console.log(`\n${r.style === 'zone' ? 'ZONE' : 'ONE ON ONE'}, LANE_SPARE ${r.size}: goals ${r.goals.toFixed(1)} per 100 possessions${r.ci != null ? ` (${r.change >= 0 ? '+' : ''}${r.change.toFixed(1)} ± ${r.ci.toFixed(1)})` : ''}; ${r.lost.toFixed(1)}% of ${r.passes} passes won in the lane`);
    for (const x of r.rows) console.log(`  on the line first, ${x.name.padEnd(9)} ${x.share.toFixed(1).padStart(5)}% of passes${x.won != null ? `, won ${x.won.toFixed(1).padStart(5)}%` : ''}`);
  }
}
