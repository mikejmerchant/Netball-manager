/* AI parity harness (development plan G16).
   Plays whole seasons through the game's real weekly lifecycle. Your club is
   run by a plain manager: a rotating squad session, each girl's individual
   focus on her bib's main session, the best seven by rating, and a stretching
   brief for every bib. The AI clubs run themselves. Reports what an average
   girl gains in a season at your club and at the AI clubs: attribute points
   and understanding tiers.

   Run: node tools/dev-harness/ai-parity.mjs [leagues] */
import * as E from '../../src/engine.js';

const LEAGUES = Number(process.argv[2] || 4);
const FOCUS = { GS: 'shooting_drill', GA: 'shooting_drill', WA: 'passing_drill', C: 'passing_drill',
  WD: 'defensive_drill', GD: 'defensive_drill', GK: 'defensive_drill' };
const ROTATION = ['spacing_work', 'passing_drill', 'circle_work', 'defensive_drill', 'cover_work', 'footwork_drill'];

/* A plain manager's brief for each bib: one tier above her, in the concept
   she is furthest behind in, else one at her own tier. */
function stretchBriefs(team, lineup) {
  const out = {};
  for (const pos of E.POS_ORDER) {
    const p = team.players.find((x) => x.id === lineup[pos]);
    if (!p) continue;
    let best = null;
    for (const g of E.briefsForPosition(pos)) {
      const have = p.understanding[g.need] ?? 0;
      const stretch = g.keys.find((k) => E.INSTRUCTIONS[k].tier === have + 1);
      if (stretch && (!best || have < best.have)) best = { key: stretch, have };
    }
    if (best) out[pos] = best.key;
  }
  return out;
}

const pts = (club) => club.team.players.reduce((s, p) => s + Object.values(p.attr).reduce((a, b) => a + b, 0), 0) / club.team.players.length;
const tiers = (club) => club.team.players.reduce((s, p) => s + Object.values(p.understanding).reduce((a, b) => a + b, 0), 0) / club.team.players.length;

const gains = { you: { pts: [], tiers: [] }, ai: { pts: [], tiers: [] }, careful: { pts: [], tiers: [] }, careless: { pts: [], tiers: [] } };
const q = (c) => E.coachQuality(c.team);
for (let l = 1; l <= LEAGUES; l++) {
  const league = E.makeLeague(l * 911);
  const rng = E.makeSeededRng(l);
  const start = new Map(league.clubs.map((c) => [c.id, { pts: pts(c), tiers: tiers(c), ids: new Set(c.team.players.map((p) => p.id)) }]));
  for (let w = 1; w <= league.fixtures.length; w++) {
    const you = E.playerClub(league);
    const individual = Object.fromEntries(you.team.players.map((p) => [p.id, FOCUS[E.preferredPos(p)]]));
    E.prepareWeeklyLifecycle(rng, league, { teamSession: ROTATION[w % ROTATION.length], individual, tactics: you.tactics });
    const fx = E.playerFixture(league);
    const oppId = fx.home === you.id ? fx.away : fx.home;
    const opp = league.clubs.find((c) => c.id === oppId);
    const lineup = E.aiLineup(you.team, you.avail, null);
    const briefs = stretchBriefs(you.team, lineup);
    const m = E.createMatch(you.team, opp.team, you.tactics, rng() * 4294967296 >>> 0, lineup, briefs, opp.avail,
      { managedAvail: you.avail, managedVenue: fx.home === you.id ? 'home' : 'away' });
    E.centrePass(m); m.lastCentre = 'away';
    while (!m.finished) { if (m.awaitingLineup) E.applyLineup(m, E.aiLineup(you.team, you.avail, m.quartersPlayed), briefs); E.tick(m); }
    m.leagueWeek = league.week; m.leagueSeasonNo = league.seasonNo;
    E.completeWeeklyLifecycle(rng, league, m);
  }
  for (const c of league.clubs) {
    const s = start.get(c.id);
    const same = c.team.players.filter((p) => s.ids.has(p.id)).length === c.team.players.length;
    if (!same) continue;   // squads that changed would muddy the averages
    const g = c.isPlayer ? gains.you : gains.ai;
    g.pts.push(pts(c) - s.pts); g.tiers.push(tiers(c) - s.tiers);
    if (!c.isPlayer && (q(c) >= 0.67 || q(c) < 0.48)) {
      const b = q(c) >= 0.67 ? gains.careful : gains.careless;
      b.pts.push(pts(c) - s.pts); b.tiers.push(tiers(c) - s.tiers);
    }
  }
}
const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
console.log('one season, gain per girl:      attribute points   understanding tiers   (clubs)');
console.log(`  your club (plain manager)      ${avg(gains.you.pts).toFixed(1).padStart(8)}            ${avg(gains.you.tiers).toFixed(2).padStart(6)}            (${gains.you.pts.length})`);
console.log(`  AI clubs                       ${avg(gains.ai.pts).toFixed(1).padStart(8)}            ${avg(gains.ai.tiers).toFixed(2).padStart(6)}            (${gains.ai.pts.length})`);
console.log(`    careful coaches (0.67+)      ${avg(gains.careful.pts).toFixed(1).padStart(8)}            ${avg(gains.careful.tiers).toFixed(2).padStart(6)}            (${gains.careful.pts.length})`);
console.log(`    careless coaches (<0.48)     ${avg(gains.careless.pts).toFixed(1).padStart(8)}            ${avg(gains.careless.tiers).toFixed(2).padStart(6)}            (${gains.careless.pts.length})`);
