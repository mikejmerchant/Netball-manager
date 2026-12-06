/* Check-in harness: how often does a manager hear the same line twice?

   Builds a league, gives the managed club a full first team and development
   group, then plays out a season's worth of weeks without matches: each week
   every girl's mood and situation drift at random (a fair spread of good and
   bad weeks, losing and winning runs, the same session repeated) and the
   manager checks in with EVERY girl. That is the worst case: a real manager
   asks a few girls a week.

   Reports, per season: check-ins, lines heard more than once, and how often
   each family of state came up. Then the database's size by state.

   Run: node tools/dev-harness/checkins.mjs [seasons] [seed] [age] */
import * as E from '../../src/engine.js';
import { checkIn, checkInStates } from '../../src/checkin.js';
import { CHECKIN_DB, linesOf } from '../../src/checkin-lines.js';

const SEASONS = Number(process.argv[2] || 3);
const SEED = Number(process.argv[3] || 7);
const AGE = process.argv[4] ? Number(process.argv[4]) : null;
const WEEKS = 14;

const L = E.makeLeague(SEED);
const you = E.playerClub(L);
const other = L.clubs.find((c) => !c.isPlayer);
you.development = other.team.players.slice(0, 8);
for (const p of you.development) { you.dev[p.id] = other.dev[p.id] || { improvements: 0 }; }
const everyone = () => [...you.team.players, ...you.development];
you.morale = {};
for (const p of everyone()) {
  you.morale[p.id] = { value: 70, reasons: [] };
  if (AGE) p.age = AGE;
}

let rnd = SEED;
const rand = () => { rnd = (Math.imul(rnd, 1103515245) + 12345) >>> 0; return rnd / 4294967296; };
const POS = ['GS', 'GA', 'WA', 'C', 'WD', 'GD', 'GK'];
const REASONS = ['benched', 'outOfPos', 'stalled', 'losing', 'overlooked'];

const families = {};
const lineTotals = { checkIns: 0, repeats: 0 };
for (let season = 1; season <= SEASONS; season++) {
  L.seasonNo = season;
  const heard = new Map();
  let checkIns = 0;
  let lossRun = 0; let winRun = 0;
  for (let week = 1; week <= WEEKS; week++) {
    L.week = week;
    /* The week's result, shared by the squad. */
    const r = rand();
    if (r < 0.45) { lossRun++; winRun = 0; } else if (r < 0.9) { winRun++; lossRun = 0; }
    you.sessionRun = { key: 'x', n: 1 + Math.floor(rand() * 4), stamp: `${season}:${week}` };
    for (const p of everyone()) {
      const mor = you.morale[p.id];
      mor.value = Math.max(5, Math.min(100, mor.value + (rand() - 0.5) * 24));
      mor.reasons = rand() < 0.25 ? [REASONS[Math.floor(rand() * REASONS.length)]] : [];
      mor.lossRun = lossRun; mor.winRun = winRun;
      mor.lastPlayedPos = rand() < 0.3 ? POS[Math.floor(rand() * POS.length)] : E.preferredPos(p);
      const res = checkIn(L, you, p);
      checkIns++;
      const fam = mor.checkIn.tag.split(':')[0];
      families[fam] = (families[fam] || 0) + 1;
      const tmpl = mor.checkInSeen[mor.checkInSeen.length - 1];
      heard.set(tmpl, (heard.get(tmpl) || 0) + 1);
      void res;
    }
  }
  const repeats = [...heard.values()].reduce((a, n) => a + (n - 1), 0);
  lineTotals.checkIns += checkIns; lineTotals.repeats += repeats;
  console.log(`season ${season}: ${checkIns} check-ins (${everyone().length} girls × ${WEEKS} weeks), `
    + `${heard.size} different lines, ${repeats} repeats (${(100 * repeats / checkIns).toFixed(1)}%)`);
}
console.log(`\nall seasons: ${(100 * lineTotals.repeats / lineTotals.checkIns).toFixed(1)}% of check-ins were a line already heard that season`);
console.log('\nwhich family of state was heard:');
for (const [k, v] of Object.entries(families).sort((a, b) => b[1] - a[1])) {
  console.log(`  ${k.padEnd(12)} ${String(v).padStart(5)}  ${(100 * v / lineTotals.checkIns).toFixed(1)}%`);
}
console.log('\nstates one girl qualifies for this week (example):');
console.log('  ' + checkInStates(L, you, you.team.players[0]).join(', '));

const all = Object.values(CHECKIN_DB).reduce((a, e) => a + e.lines.length, 0);
console.log(`\ndatabase: ${Object.keys(CHECKIN_DB).length} states, ${all} lines`);
for (const [tag, e] of Object.entries(CHECKIN_DB)) {
  const ls = linesOf(e);
  const kid = ls.filter((l) => l.age === 'kid').length;
  const adult = ls.filter((l) => l.age === 'adult').length;
  console.log(`  ${tag.padEnd(26)} ${String(ls.length).padStart(3)}${kid || adult ? `  (${kid} school-age only, ${adult} adult only)` : ''}`);
}
