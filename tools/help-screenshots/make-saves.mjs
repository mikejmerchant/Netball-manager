/* Builds the two saved games the Help screenshots need, by playing careers
   headlessly through the real engine:

     .saves/week4.json      season 1, week 4 — a development festival has been played
     .saves/season4.json    season 4 pre-season — the squad has just moved up an age
                            group: girls coming up from the younger team, a player
                            from another club, parent helpers
     .saves/seasonend.json  the end of season 1 — the season review and its awards,
                            waiting for ON TO NEXT SEASON

   Run from the project root:  node tools/help-screenshots/make-saves.mjs
   Deterministic: the same code gives the same saves. If a game change means a
   save no longer shows what its screenshot needs (for example no festival has
   been played by week 4), change the seed or club below until it does. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(HERE, '../../src');
const OUT = path.join(HERE, '.saves');
fs.mkdirSync(OUT, { recursive: true });

const K = await import(path.join(SRC, 'engine.js'));
const C = await import(path.join(SRC, 'content.js'));
const E = await import(path.join(SRC, 'emulate-match.js'));

const total = (p) => Object.values(p.attr).reduce((a, b) => a + b, 0) / 12;

/* A plain, mechanical manager: invites from the taster sessions, keeps the
   best twelve registered, asks for a parent helper, rotates at breaks. It is
   only here to put a career into an interesting state for the screenshots. */
function makeCareer(seed, clubIndex) {
  const league = K.makeLeague(seed, clubIndex);
  league.squads = true;
  const you = K.playerClub(league);
  K.developmentOf(you);
  return { league, you, rng: K.makeSeededRng(77), usedEx: [] };
}

function windowMoves({ league, you }) {
  const w = K.registrationWindow(league);
  if (!w.open) return;
  const t = K.tasterSession(league);
  const pri = (a) => (a.comingUp ? 3 : a.experienced ? 2 : a.returning ? 1 : 0);
  for (const a of [...t.attendees].sort((x, y) => pri(y) - pri(x)).slice(0, 4)) K.inviteFromTaster(league, a.player.id);
  const dev = [...you.development].sort((a, b) => total(b) - total(a));
  const reg = K.registeredOf(you).sort((a, b) => total(a) - total(b));
  if (dev.length && reg.length < K.FIRST_TEAM_MAX) K.promote(league, dev[0].id);
  else if (dev.length && total(dev[0]) > total(reg[0]) + 0.3) { K.standDown(league, reg[0].id); K.promote(league, dev[0].id); }
  K.askForHelper(league);
}

function playWeek(career) {
  const { league, you, rng } = career;
  windowMoves(career);
  K.prepareWeeklyLifecycle(rng, league, {
    // A school visit now and then, the plan drilled every fourth week.
    teamSession: league.week % 6 === 5 ? 'school_visit' : league.week % 4 === 2 ? 'plan_drill' : 'shooting_drill',
    individual: {}, tactics: C.DEFAULT_TACTICS, tacticDrill: null, lineup: K.emptyLineup(),
  });
  const opt = K.playUpOptions(league);
  for (const p of opt.eligible.slice(0, opt.slots)) K.callUp(league, p.id);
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
  const m = E.createMatch(you.team, opp.team, C.DEFAULT_TACTICS, 1000 + league.week + league.seasonNo * 100, pick(), {}, opp.avail, {
    managedVenue: fx.home === you.id ? 'home' : 'away', leagueWeek: league.week, leagueSeasonNo: league.seasonNo, managedAvail: you.avail,
    opponentFamiliarity: opp.familiarity, opponentTactics: opp.tactics, opponentPlaybook: E.clubPlaybook(opp), playbook: { team: [], plays: [], player: {} },
  });
  for (let i = 0; i < 60000 && !m.finished; i++) { E.tick(m); if (m.awaitingLineup) E.applyLineup(m, pick(m), {}); }
  const done = structuredClone((({ rng: _r, ...st }) => st)(m));
  K.completeWeeklyLifecycle(rng, league, done);
  for (const p of you.team.players) {
    if (!you.morale[p.id]) you.morale[p.id] = K.newMorale();
    const part = done.participation.home[p.id];
    K.updateMorale(p, you.morale[p.id], you.dev[p.id], {
      quartersPlayed: part ? part.quarters : 0, quartersAvailable: 4, playedPos: p.pos,
      result: done.score.home > done.score.away ? 'win' : 'loss', rank: 6,
    });
  }
}

function endSeason({ league, you, rng, usedEx }) {
  K.processDepartures(rng, you, league.seasonNo, usedEx, { squads: true });
  K.advanceSeason(league);
}

const write = (name, league) => {
  const save = K.makeSave(`Help · ${name}`, league, { name: 'Coach' },
    { rngState: null, week: { trainingDone: false } });
  fs.writeFileSync(path.join(OUT, `${name}.json`), JSON.stringify(save));
};

/* Season 1, week 4: one festival played (week 3). */
{
  const c = makeCareer(31, 7);
  while (c.league.week < 4) playWeek(c);
  write('week4', c.league);
  console.log(`week4.json: festivals played ${(c.you.festivals || []).length}`);
}

/* The end of season 1: every match played, the season closed the way the game
   closes it (awards, departures, birthdays), and the review not yet read. */
{
  const c = makeCareer(31, 7);
  while (c.league.week <= c.league.fixtures.length) playWeek(c);
  const awards = K.seasonAwards(c.league);
  const turnover = K.processDepartures(c.rng, c.you, c.league.seasonNo, c.usedEx, { squads: true });
  const report = K.advanceSeason(c.league);
  report.turnover = turnover;
  c.league.awards = awards;
  c.league.lastReport = report;
  write('seasonend', c.league);
  console.log(`seasonend.json: finished ${awards.position}, birthdays ${report.growth.length}, leaving ${turnover.departures.length}`);
}

/* Season 4 pre-season: the squad has just moved up to U15. The screenshot
   needs girls coming up AND one from another club at the same session, so
   careers are tried in a fixed order until one shows both. */
{
  let found = false;
  for (const seed of [31, 41, 51, 61, 71]) {
    for (const club of [2, 5, 0, 7, 3]) {
      const c = makeCareer(seed, club);
      while (c.league.seasonNo < 4) {
        while (c.league.week <= c.league.fixtures.length) playWeek(c);
        endSeason(c);
      }
      const t = K.tasterSession(c.league);
      const up = t.attendees.filter((a) => a.comingUp).length;
      const other = t.attendees.filter((a) => a.experienced).length;
      if (up && other) {
        write('season4', c.league);
        console.log(`season4.json (seed ${seed}, club ${club}): coming up ${up}, from other clubs ${other}, helpers ${(c.you.helpers || []).length}`);
        found = true;
        break;
      }
    }
    if (found) break;
  }
  if (!found) {
    console.error('No career gave a season-4 taster with both kinds of arrival. Widen the seeds or clubs tried.');
    process.exit(1);
  }
}
