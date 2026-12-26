/* Builds the saved games the Help screenshots need, by playing careers
   headlessly through the real engine:

     .saves/season4.json    season 4 pre-season — the squad has just moved up an age
                            group: girls coming up from the younger team, a player
                            from another club, parent helpers
     .saves/seasonend.json  the end of season 1 — the season review and its awards,
                            waiting for ON TO NEXT SEASON

   Run from the project root:  node tools/help-screenshots/make-saves.mjs
   Deterministic: the same code gives the same saves. If a game change means a
   save no longer shows what its screenshot needs (for example no parent
   helpers by season 4), change the seed or club below until it does.

   A match on the court engine takes two or three seconds, and a season is 56 of
   them. So the matches of a round are played side by side (play-match.mjs), and
   seasons that no picture shows anything of are played on the older, quick
   engine. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(HERE, '../../src');
const OUT = path.join(HERE, '.saves');
fs.mkdirSync(OUT, { recursive: true });

const K = await import(path.join(SRC, 'engine.js'));
const C = await import(path.join(SRC, 'content.js'));

/* The matches waiting to be played, and the workers playing them: one fewer
   than the computer's cores, so that it stays usable meanwhile. */
const waiting = [];
const idle = [];
const workers = Array.from({ length: Math.min(8, Math.max(1, os.availableParallelism() - 1)) }, () => {
  const w = new Worker(new URL('./play-match.mjs', import.meta.url));
  w.on('message', (match) => { const { done } = w.playing; w.playing = null; idle.push(w); done(match); next(); });
  // Whatever goes wrong in a match stops the whole run, with its error.
  w.on('error', (e) => { throw e; });
  idle.push(w);
  return w;
});
function next() {
  while (idle.length && waiting.length) {
    const w = idle.pop();
    w.playing = waiting.shift();
    w.postMessage(w.playing.job);
  }
}
const play = (job) => new Promise((done) => { waiting.push({ job, done }); next(); });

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

async function playWeek(career, engine) {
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
  /* The whole round at once. The other clubs' matches are the first thing the
     week draws random numbers for, one seed each, in fixture order, so their
     seeds are read ahead from a copy of the generator. */
  const ahead = K.makeSeededRng(rng.state());
  const others = league.fixtures.find((r) => r.week === league.week).pairs
    .filter((x) => x.home !== you.id && x.away !== you.id)
    .map((x) => ({ home: K.clubById(league, x.home), away: K.clubById(league, x.away), seed: Math.floor(ahead() * 4294967296), engine }));
  const [done, ...rest] = await Promise.all([
    play({ you, opp, seed: 1000 + league.week + league.seasonNo * 100, venue: fx.home === you.id ? 'home' : 'away', week: league.week, seasonNo: league.seasonNo, engine }),
    ...others.map(play),
  ]);
  K.registerMatchEngine({
    playAIMatch: (home, away, seed) => {
      const k = others.findIndex((o) => o.home === home && o.away === away && o.seed === seed);
      if (k < 0) throw new Error('The week asked for a match that was not played ahead: has the order of completeWeeklyLifecycle changed?');
      // The match came back with copies of the two teams. What it teaches each
      // side is worked out from the teams themselves, as when it is played here.
      return Object.assign(rest[k], { homeTeam: home.team, awayTeam: away.team });
    },
  });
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

const playSeason = async (c, engine) => {
  while (c.league.week <= c.league.fixtures.length) await playWeek(c, engine);
};

/* The end of season 1: every match played, the season closed the way the game
   closes it (awards, departures, birthdays), and the review not yet read. The
   review shows the season's goals, assists and interceptions, so it is played
   on the engine the game uses. */
async function seasonEnd() {
  const c = makeCareer(31, 7);
  await playSeason(c, 'chain');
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
   careers are tried in a fixed order until one shows both. A girl from another
   club brings last season's record with her, so the third season is played on
   the engine the game uses; nothing of the first two is shown. */
async function seasonFour() {
  for (const seed of [31, 41, 51, 61, 71]) {
    for (const club of [2, 5, 0, 7, 3]) {
      const c = makeCareer(seed, club);
      while (c.league.seasonNo < 4) {
        await playSeason(c, c.league.seasonNo < 3 ? 'emulate' : 'chain');
        endSeason(c);
      }
      const t = K.tasterSession(c.league);
      const up = t.attendees.filter((a) => a.comingUp).length;
      const other = t.attendees.filter((a) => a.experienced).length;
      if (up && other) {
        write('season4', c.league);
        console.log(`season4.json (seed ${seed}, club ${club}): coming up ${up}, from other clubs ${other}, helpers ${(c.you.helpers || []).length}`);
        return;
      }
      console.log(`  (seed ${seed}, club ${club}: coming up ${up}, from other clubs ${other}; trying the next)`);
    }
  }
  console.error('No career gave a season-4 taster with both kinds of arrival. Widen the seeds or clubs tried.');
  process.exit(1);
}

await Promise.all([seasonEnd(), seasonFour()]);
await Promise.all(workers.map((w) => w.terminate()));
