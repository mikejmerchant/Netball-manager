/* Career timeline harness (development plan phase 4).
   Rolls new careers forward season by season with the real advanceSeason
   (no matches played, so the table is level) and reports when the squad moves
   up, the ages in it at the start of each season, and whether the other clubs keep their strength.

   Run: node tools/dev-harness/career-timeline.mjs [seasons] [careers] */
import * as E from '../../src/engine.js';

const SEASONS = Number(process.argv[2] || 24);
const CAREERS = Number(process.argv[3] || 3);
const rating = (club) => {
  const ps = club.team.players;
  return ps.reduce((s, p) => s + E.positionRating(p, p.pos), 0) / ps.length;
};
const ages = (ps) => {
  const a = {}; for (const p of ps) a[p.age] = (a[p.age] || 0) + 1;
  return Object.entries(a).map(([k, v]) => `${k}×${v}`).join(' ');
};
for (let c = 1; c <= CAREERS; c++) {
  const L = E.makeLeague(c * 4242);
  const moves = [];
  console.log(`career ${c}`);
  for (let s = 1; s <= SEASONS; s++) {
    const you = E.playerClub(L);
    const band = E.bandForTier(L.tier).label;
    const ai = L.clubs.filter((x) => !x.isPlayer);
    const aiAvg = ai.reduce((t, x) => t + rating(x), 0) / ai.length;
    const before = ages(you.team.players);
    const r = E.advanceSeason(L);
    if (r.graduated) moves.push(s);
    if (s <= 3 || r.graduated || s % 3 === 0) {
      console.log(`  season ${String(s).padStart(2)} ${band.padEnd(6)} squad ages ${before.padEnd(18)} rivals' rating ${aiAvg.toFixed(2)}`
        + `${r.agedOut ? `  aged out ${r.agedOut}` : ''}${r.graduated ? '  → moves up' : ''}`);
    }
  }
  console.log(`  moved up after seasons: ${moves.join(', ')}`);
}
