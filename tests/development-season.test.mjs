/* The development group in the news every week, its season in the review,
   and a summer break that leaves everyone fresh. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as K from '../src/engine.js';
import * as C from '../src/content.js';
import * as E from '../src/emulate-match.js';


/* A plain manager, as in tools/help-screenshots/make-saves.mjs. */
function playWeek(league, you, rng) {
  const w = K.registrationWindow(league);
  if (w.open) {
    const t = K.tasterSession(league);
    for (const a of t.attendees.slice(0, 4)) K.inviteFromTaster(league, a.player.id);
  }
  const { news } = K.prepareWeeklyLifecycle(rng, league, {
    teamSession: 'shooting_drill', individual: {}, tactics: C.DEFAULT_TACTICS, tacticDrill: null, lineup: K.emptyLineup(),
  });
  const fx = K.playerFixture(league);
  const opp = K.clubById(league, fx.home === you.id ? fx.away : fx.home);
  const pick = (m) => {
    const l = {}, used = new Set();
    for (const pos of C.POS_ORDER) {
      const b = you.team.players.filter((p) => !used.has(p.id) && C.isAvailable(you.avail[p.id]))
        .map((p) => ({ p, s: C.positionRating(p, pos) - ((m && m.quartersPlayed[p.id]) || 0) * 2.2 }))
        .sort((a, b) => b.s - a.s)[0];
      if (b) { l[pos] = b.p.id; used.add(b.p.id); }
    }
    return l;
  };
  const m = E.createMatch(you.team, opp.team, C.DEFAULT_TACTICS, 1000 + league.week, pick(), {}, opp.avail, {
    managedVenue: fx.home === you.id ? 'home' : 'away', leagueWeek: league.week, leagueSeasonNo: league.seasonNo, managedAvail: you.avail,
    opponentFamiliarity: opp.familiarity, opponentTactics: opp.tactics, opponentPlaybook: E.clubPlaybook(opp), playbook: { team: [], plays: [], player: {} },
  });
  for (let i = 0; i < 60000 && !m.finished; i++) { E.tick(m); if (m.awaitingLineup) E.applyLineup(m, pick(m), {}); }
  const done = structuredClone({ ...m, rng: undefined });
  const after = K.completeWeeklyLifecycle(rng, league, done);
  return [...(news || []), ...((after && after.news) || [])];
}

test('a season: development news every week, a development review, and a fresh start', () => {
  const league = K.makeLeague(31, 7);
  league.squads = true;
  const you = K.playerClub(league);
  K.developmentOf(you);
  const rng = K.makeSeededRng(77);
  const weeks = league.fixtures.length;
  let devWeeks = 0, festivalAwards = 0;
  while (league.week <= weeks) {
    const hadGroup = you.development.length > 0;
    const news = playWeek(league, you, rng);
    if (hadGroup || you.development.length) {
      if (news.some((n) => n.dev && /^Development group: /.test(n.text))) devWeeks++;
    }
    festivalAwards += news.filter((n) => /Player of the festival: /.test(n.text)).length;
  }
  assert.ok(you.development.length > 0, 'the plain manager should have a development group');
  assert.ok(devWeeks >= weeks - 1, `development news most weeks (${devWeeks} of ${weeks})`);
  assert.ok(festivalAwards >= 1, 'at least one Player of the festival');

  const awards = K.seasonAwards(league);
  assert.ok(awards.development, 'the review has a development section');
  assert.ok(awards.development.festivals.length >= 1);
  assert.equal(awards.development.players.length, you.development.length);
  assert.ok(awards.development.players.some((r) => r.picks > 0));

  // Leave someone tired, someone injured and someone suspended, then roll over.
  const [a, b, c] = you.team.players;
  you.avail[a.id].condition = 31;
  Object.assign(you.avail[b.id], { status: 'out', reason: 'knock', knock: 'sore ankle', matchesOut: 3 });
  Object.assign(you.avail[c.id], { status: 'out', reason: 'suspended', matchesOut: 1 });
  K.advanceSeason(league);
  for (const p of [...you.team.players, ...you.development]) {
    if (you.avail[p.id]) assert.equal(you.avail[p.id].condition, 100, `${p.name} starts the season fresh`);
  }
  if (you.avail[b.id]) assert.equal(you.avail[b.id].status, 'fit', 'a knock heals over the summer');
  if (you.avail[c.id]) assert.equal(you.avail[c.id].reason, 'suspended', 'a suspension still stands');
  assert.deepEqual(you.devHonours, {}, 'the honours start again');
});
