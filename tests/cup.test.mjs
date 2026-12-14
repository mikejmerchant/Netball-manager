/* The Fast5 Cup: a knockout on the Sunday after the halfway week, open to
   the first team and the reserves. */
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


function toCupWeek() {
  const league = K.makeLeague(31, 7);
  league.squads = true;
  const you = K.playerClub(league);
  K.developmentOf(you);
  const rng = K.makeSeededRng(77);
  while (league.week < K.cupWeek(league)) playWeek(league, you, rng);
  return { league, you, rng };
}

test('the cup is at the halfway week, the week before the mid-season window', () => {
  const league = K.makeLeague(5);
  assert.equal(K.cupWeek(league), 7);
  assert.equal(K.registrationWindow({ ...league, week: 8 }).kind, 'midseason');
  assert.ok(K.cupDue(league, 7) && !K.cupDue(league, 6));
});

test('anyone at the club can be picked, and the assistant fills the rest', () => {
  const { league, you } = toCupWeek();
  const reserve = K.developmentOf(you).find((p) => C.isAvailable(you.avail[p.id]));
  assert.ok(reserve, 'a reserve to pick');
  assert.ok(K.setCupSlot(league, 'GS', 'starter', reserve.id).ok);
  assert.ok(K.setCupPowerPlay(league, 3).ok);
  const line = K.cupLineupFor(league);
  assert.equal(line.slots.GS.starter, reserve.id);
  assert.equal(line.chosenBy['GS:starter'], 'you');
  assert.equal(line.chosenBy['GA:starter'], 'assistant');
  const ids = K.FAST5_POS.flatMap((pos) => [line.slots[pos].starter, line.slots[pos].sub]).filter(Boolean);
  assert.equal(new Set(ids).size, ids.length, 'nobody in two bibs');
  // Moving her to another bib takes her out of the first.
  K.setCupSlot(league, 'GA', 'sub', reserve.id);
  assert.equal(K.cupPickOf(league).slots.GS.starter, null);
  assert.equal(K.setCupSlot(league, 'GA', 'sub', 'nobody').ok, false);
});

test('the cup is played after the halfway match: three rounds, experience for the reserves who play', () => {
  const { league, you, rng } = toCupWeek();
  const reserve = K.developmentOf(you).find((p) => C.isAvailable(you.avail[p.id]));
  K.setCupSlot(league, 'C', 'starter', reserve.id);
  const minutes = you.dev[reserve.id].matchMinutes || 0;
  const news = playWeek(league, you, rng);
  const cup = K.cupThisSeason(league);
  assert.ok(cup, 'played');
  assert.deepEqual(cup.rounds.map((r) => [r.name, r.matches.length]), [['Quarter-final', 4], ['Semi-final', 2], ['Final', 1]]);
  for (const m of cup.rounds.flatMap((r) => r.matches)) assert.notEqual(m.score.home, m.score.away);
  assert.ok(league.clubs.some((c) => c.id === cup.winnerId));
  assert.ok(cup.players[reserve.id] && cup.players[reserve.id].reserve && cup.players[reserve.id].quarters >= 4);
  assert.ok(you.dev[reserve.id].matchMinutes > minutes, 'she gained match experience');
  assert.ok(news.some((n) => n.kind === 'cup' && n.text.startsWith(K.CUP_NAME)));
  assert.ok(!K.cupDue(league, K.cupWeek(league)), 'once a season');
  assert.equal(K.setCupSlot(league, 'GS', 'starter', reserve.id).ok, false, 'the pick is closed once it is played');
  assert.equal(league.cupHistory.length, 1);
});

test('the same day plays the same way', () => {
  const { league } = toCupWeek();
  const a = structuredClone(league);
  const b = structuredClone(league);
  assert.deepEqual(K.runCup(a).cup, K.runCup(b).cup);
});
