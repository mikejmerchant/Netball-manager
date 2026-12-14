/* Morale and trust audit (trust and expectations plan, docs/trust-plan.html).
   Asks one question: can how a girl feels outweigh how good she is?

   Part A, ability. How far apart the girls in one squad are, in key-attribute
   points, so every other number here can be read as "worth this many points".

   Part B, mood through training. The only road from mood to the court today
   is training uptake (moodUptake) and the season-end drift in work ethic
   (shiftWorkEthic). The same 1,200 U13 girls train for one, two and three
   years with mood held at 30, 50, 70 (the start), 90 and 100; work ethic
   drifts each season as it would for that mood. Reports the key-attribute
   average against the mood-70 run, in points and as a share of the squad
   spread.

   Part C, the court multipliers. Every non-ability multiplier on a girl's
   effectiveness in the live match (match.js eff()), at its extremes, turned
   into key-attribute points at the average girl's level, with the proposed
   trust factor beside them.

   Run: node tools/dev-harness/morale-audit.mjs */
import * as E from '../../src/engine.js';

const FOCUS = { GS: 'shooting_drill', GA: 'shooting_drill', WA: 'passing_drill', C: 'passing_drill',
  WD: 'defensive_drill', GD: 'defensive_drill', GK: 'defensive_drill' };
const ROTATION = ['passing_drill', 'footwork_drill', 'shooting_drill', 'defensive_drill', 'rebound_drill', 'conditioning'];
const WEEKS = 14;
const avg = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const keyAvg = (p) => avg(E.POS_KEY_ATTRS[p.pos].map((k) => p.attr[k]));

/* ---- A. Ability spread inside a squad ---------------------------------- */
const squads = [];
const girls = [];
for (let s = 1; s <= 9; s++) for (const c of E.makeLeague(s * 1301).clubs) {
  const ks = c.team.players.map(keyAvg).sort((a, b) => b - a);
  squads.push(ks);
  for (const p of c.team.players) girls.push({ p: structuredClone(p), dev: structuredClone(c.dev[p.id]) });
}
const spread = avg(squads.map((k) => k[0] - k[k.length - 1]));
const startGap = avg(squads.map((k) => k[6] - k[7]));      // 7th best against 8th: the selection line
const level = avg(squads.flat());
console.log('A. ABILITY (key-attribute average, U13 squads at the start)');
console.log(`   average girl ${level.toFixed(2)}; best to worst in a squad ${spread.toFixed(2)} points; 7th to 8th ${startGap.toFixed(2)}`);

/* ---- B. Mood through training ------------------------------------------ */
const MOODS = [30, 50, 70, 90, 100];
const N = 1200;
const base = girls.slice(0, N);
const runs = {};
for (const mood of MOODS) {
  const gs = base.map((g) => ({ p: structuredClone(g.p), dev: structuredClone(g.dev) }));
  const rng = E.makeSeededRng(5);      // the same draws for every mood
  const avail = { status: 'available', condition: 80 };
  const mor = { value: mood, unusedWeeks: 0 };
  const byYear = [];
  let season = 0;
  for (let year = 1; year <= 3; year++) {
    for (let t = 0; t < E.SEASONS_PER_YEAR; t++) {
      season++;
      for (let w = 1; w <= WEEKS; w++) {
        const team = ROTATION[(season * WEEKS + w) % ROTATION.length];
        for (const g of gs) {
          E.trainPlayer(rng, g.p, g.dev, avail, team, FOCUS[g.p.pos], null, mood);
          E.applyMatchExperience(rng, g.p, g.dev, 3, g.p.pos);
        }
      }
      for (const g of gs) {
        if (E.shiftWorkEthic) E.shiftWorkEthic(g.p, g.dev, mor);
        g.dev.seasonImprovements = 0;
        g.dev.seasonsTrained = (g.dev.seasonsTrained || 0) + 1;
        if (E.birthTermOf(g.p) === t) E.agePlayer(rng, g.p, 1);
      }
    }
    byYear.push(avg(gs.map((g) => keyAvg(g.p))));
  }
  runs[mood] = byYear;
}
console.log('\nB. MOOD THROUGH TRAINING (key average against a girl kept at the starting mood, 70)');
console.log('   mood   uptake   year 1          year 2          year 3');
for (const mood of MOODS) {
  const cells = runs[mood].map((v, i) => {
    const d = v - runs[70][i];
    return `${(d >= 0 ? '+' : '') + d.toFixed(2)} (${(100 * d / spread).toFixed(0).padStart(3)}%)`;
  });
  console.log(`   ${String(mood).padStart(4)}   ${E.moodUptake(mood).toFixed(2)}     ${cells.map((c) => c.padEnd(16)).join('')}`);
}
console.log('   (in brackets: as a share of the best-to-worst spread in a squad)');
if (!E.shiftWorkEthic) console.log('   note: shiftWorkEthic is not exported, so work ethic did not drift in this run');

/* ---- C. The court multipliers ------------------------------------------ */
const pts = (m) => (m - 1) * level;
const rows = [
  ['Temperament, worst / best moment', 0.82, 1.18],
  ['Positional fit, poor bib / natural bib', 0.70 + 0.30 * 0.5, 0.70 + 0.30 * 1.15],
  ["Leader's lift on the others", 1.0, 1.045],
  ['Settling after a mid-match change', 0.90, 1.0],
  ['Proposed trust factor', 0.97, 1.03],
];
console.log('\nC. COURT MULTIPLIERS (match.js eff), in key-attribute points at the average girl');
for (const [name, lo, hi] of rows) {
  console.log(`   ${name.padEnd(42)} ${lo.toFixed(3)}–${hi.toFixed(3)}   ${pts(lo).toFixed(2)} to +${pts(hi).toFixed(2)}`);
}
