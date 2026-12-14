/* Lifetime harness (development plan phase 4).
   Takes 1,200 generated U13 girls and runs each through a plain regime for
   twenty years: every week a squad session (rotating) and an individual focus
   on her bib's main session, and three quarters of match play in her bib.
   14 weeks a season, SEASONS_PER_YEAR seasons a year, a year older each year,
   condition held at 80. Reports, year by year: her average key attribute,
   how many of her key attributes sit at or past their ceiling, points gained
   in the year, and how many girls gained nothing in the year's last four weeks.

   Run: node tools/dev-harness/lifetime.mjs */
import * as E from '../../src/engine.js';

const FOCUS = { GS: 'shooting_drill', GA: 'shooting_drill', WA: 'passing_drill', C: 'passing_drill',
  WD: 'defensive_drill', GD: 'defensive_drill', GK: 'defensive_drill' };
const ROTATION = ['passing_drill', 'footwork_drill', 'shooting_drill', 'defensive_drill', 'rebound_drill', 'conditioning'];
const WEEKS = 14;

const girls = [];
for (let s = 1; s <= 9; s++) for (const c of E.makeLeague(s * 1301).clubs) {
  for (const p of c.team.players) girls.push({ p: structuredClone(p), dev: structuredClone(c.dev[p.id]) });
}
const girlsN = girls.slice(0, 1200);
const rng = E.makeSeededRng(5);
const avail = { status: 'available', condition: 80 };
const keyAvg = ({ p }) => E.POS_KEY_ATTRS[p.pos].reduce((s, k) => s + p.attr[k], 0) / E.POS_KEY_ATTRS[p.pos].length;
const atCap = ({ p }) => E.POS_KEY_ATTRS[p.pos].filter((k) => p.attr[k] >= p.hidden.potential.byAttr[k]).length / E.POS_KEY_ATTRS[p.pos].length;
const keySum = ({ p }) => E.POS_KEY_ATTRS[p.pos].reduce((s, k) => s + p.attr[k], 0);
const avg = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;

console.log('year  ages     key avg  at ceiling  points/yr  stalled (no key gain, last 4 wks)');
let season = 0;
for (let year = 1; year <= 20; year++) {
  const startSum = girlsN.map(keySum);
  let lateStart = null;
  for (let t = 0; t < E.SEASONS_PER_YEAR; t++) {
    season++;
    for (let w = 1; w <= WEEKS; w++) {
      if (t === E.SEASONS_PER_YEAR - 1 && w === WEEKS - 3) lateStart = girlsN.map(keySum);
      const team = ROTATION[(season * WEEKS + w) % ROTATION.length];
      for (const g of girlsN) {
        E.trainPlayer(rng, g.p, g.dev, avail, team, FOCUS[g.p.pos]);
        E.applyMatchExperience(rng, g.p, g.dev, 3, g.p.pos);
      }
    }
    for (const g of girlsN) {
      g.dev.seasonsTrained = (g.dev.seasonsTrained || 0) + 1;
      if (E.birthTermOf) { if (E.birthTermOf(g.p) === t) E.agePlayer(rng, g.p, 1); }
      // Before phase 4: two years at once at the end of each band, stopping at 18.
      else if (season % 3 === 0 && season <= 9) E.agePlayer(rng, g.p, 2);
    }
  }
  const ages = girlsN.map((g) => g.p.age);
  const gained = girlsN.map((g, i) => keySum(g) - startSum[i]);
  const stalled = girlsN.filter((g, i) => keySum(g) === lateStart[i]).length / girlsN.length;
  console.log(`${String(year).padStart(4)}  ${Math.min(...ages)}–${Math.max(...ages)}`.padEnd(15)
    + `${avg(girlsN.map(keyAvg)).toFixed(1).padStart(7)}  ${(100 * avg(girlsN.map(atCap))).toFixed(0).padStart(8)}%`
    + `  ${avg(gained).toFixed(1).padStart(8)}  ${(100 * stalled).toFixed(0).padStart(8)}%`);
}
