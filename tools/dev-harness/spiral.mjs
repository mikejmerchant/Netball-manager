/* Spiral check (trust plan P7: audit A5, A8, A10).
   Plays whole careers, twelve seasons each, through the game's real weekly
   lifecycle and its real season's end, as the app runs them: the season
   review's trust lines, departures, advanceSeason, the pre-season taster
   session. The manager:
     - appoints the captain the armband suits best, before the first season
       and whenever the captain has gone;
     - invites the best girls from each taster session into the development
       group, and fills the first team to 12 from it;
     - picks the best seven by rating, passing the squad's trust into each
       match;
     - checks in with every girl every two weeks and answers by one policy:
       suit (the reply that fits her best) or leave (always "leave it").
   Each policy runs with trust's effects on (the game) and off (E1-E4 and E6
   neutral: no trust map in the match, E4 and E6 read 0.5), so the loop
   trust adds can be measured.

   Reports, a season on average and at the end: the squad's average trust,
   its share under 0.3, its mood, goal difference a match, and how many girls
   left unhappy (A8: departures against the game without trust's effects).
   A5: every girl who ends a season under 0.2 and is still at the club two
   seasons later, and how many of them are back over 0.3.

   Run: node tools/dev-harness/spiral.mjs [--careers 4] [--seasons 12] */
import * as E from '../../src/engine.js';
import { checkIn, replyToCheckIn, fitNow, REPLIES } from '../../src/checkin.js';

const arg = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? Number(process.argv[i + 1]) : dflt;
};
const CAREERS = arg('careers', 4);
const SEASONS = arg('seasons', 12);
const EVERY = 2;

const everyone = (c) => [...c.team.players, ...(c.development || [])];
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const rating = (p) => E.positionRating(p, E.preferredPos(p));

function choose(league, club, p, policy) {
  if (policy !== 'suit') return policy;
  let best = 'leave';
  let bestScore = -Infinity;
  for (const r of REPLIES) {
    const f = fitNow(league, club, p, r.id);
    if (f.score > bestScore) { best = r.id; bestScore = f.score; }
  }
  return best;
}

/* The squad work a manager does at the start of a season. */
function preseason(league) {
  const you = E.playerClub(league);
  const t = E.tasterSession(league);
  if (t) {
    for (const a of [...t.attendees].sort((x, y) => rating(y.player) - rating(x.player))) {
      if (!E.inviteFromTaster(league, a.player.id).ok) break;
    }
  }
  while (you.team.players.length < 12 && (you.development || []).length) {
    const best = [...you.development].sort((x, y) => rating(y) - rating(x))[0];
    if (!E.promote(league, best.id).ok) break;
  }
  if (!E.captainOf(you)) {
    const best = [...you.team.players].sort((a, b) => E.captainFit(b) - E.captainFit(a))[0];
    E.setCaptain(league, best.id);
  }
}

function career(seed, policy, trustOn) {
  E.setTrustEffects(trustOn);
  const league = E.makeLeague(seed);
  league.squads = true;
  const rng = E.makeSeededRng(seed);
  const seasons = [];
  const lowAt = new Map();   // id -> season it ended under 0.2
  const recovery = { low: 0, back: 0 };
  for (let s = 1; s <= SEASONS; s++) {
    const n = league.fixtures.length;
    let gd = 0;
    let played = 0;
    for (let w = 1; w <= n; w++) {
      const you = E.playerClub(league);
      if (!you.morale) you.morale = {};
      if (w === 1) preseason(league);
      E.prepareWeeklyLifecycle(rng, league, { teamSession: 'passing_drill', individual: {}, tactics: you.tactics });
      everyone(you).forEach((p, i) => {
        if ((league.week + i) % EVERY) return;
        checkIn(league, you, p);
        replyToCheckIn(league, you, p, choose(league, you, p, policy));
      });
      const fx = E.playerFixture(league);
      if (!fx) { E.completeWeeklyLifecycle(rng, league, null); continue; }
      const oppId = fx.home === you.id ? fx.away : fx.home;
      const opp = league.clubs.find((c) => c.id === oppId);
      const lineup = E.aiLineup(you.team, you.avail, null);
      const m = E.createMatch(you.team, opp.team, you.tactics, rng() * 4294967296 >>> 0, lineup, {}, opp.avail, {
        managedAvail: you.avail, managedVenue: fx.home === you.id ? 'home' : 'away',
        trust: trustOn ? E.trustOnCourt(you) : null,
      });
      E.centrePass(m); m.lastCentre = 'away';
      while (!m.finished) { if (m.awaitingLineup) E.applyLineup(m, E.aiLineup(you.team, you.avail, m.quartersPlayed), {}); E.tick(m); }
      const playedWeek = league.week;
      const playedSeason = league.seasonNo;
      m.leagueWeek = playedWeek; m.leagueSeasonNo = playedSeason;
      const sum = E.managedMatchSummary(m);
      gd += sum.margin; played++;
      const completed = E.completeWeeklyLifecycle(rng, league, m);
      E.managedSquadWeek(league, you, m, {
        playedWeek, playedSeason, oppName: opp.name || opp.team.name,
        fixtureAvailability: completed.availabilityAtFixture[you.id] || {}, result: sum.result,
      });
      E.reviewPositionTalks(you, league);
      E.trustWeek(league, you);
    }
    /* The season's end, as the app runs it. */
    const you = E.playerClub(league);
    const girls = everyone(you);
    const taus = girls.map((p) => E.trustLevel(you, p));
    for (const p of girls) {
      const t = E.trustLevel(you, p);
      const at = lowAt.get(p.id);
      if (at !== undefined && s - at === 2) { recovery.low++; if (t >= 0.3) recovery.back++; lowAt.delete(p.id); }
      if (t < 0.2 && at === undefined) lowAt.set(p.id, s);
    }
    league.usedExcuses = league.usedExcuses || [];
    E.seasonTrustLines(league, you);
    const turnover = E.processDepartures(rng, you, league.seasonNo, league.usedExcuses, { squads: true });
    for (const d of turnover.departures) lowAt.delete(d.player.id);
    seasons.push({
      tau: mean(taus), wary: taus.filter((t) => t < 0.3).length / taus.length,
      mood: mean(girls.map((p) => (you.morale[p.id] || {}).value ?? 70)),
      gd: played ? gd / played : 0,
      left: turnover.departures.filter((d) => !d.steppingAway).length,
    });
    E.advanceSeason(league);
  }
  E.setTrustEffects(true);
  return { seasons, recovery };
}

const configs = [['suit', true], ['suit', false], ['leave', true], ['leave', false]];
console.log(`${CAREERS} careers, ${SEASONS} seasons each, a check-in with every girl every ${EVERY} weeks\n`);
console.log('policy  trust effects   squad τ: s1  s4  s8  end   under 0.3 (end)   mood (end)   goal diff a match   left unhappy a season   A5 back over 0.3');
for (const [policy, on] of configs) {
  const runs = [];
  for (let c = 1; c <= CAREERS; c++) runs.push(career(c * 7717, policy, on));
  const at = (i, f) => mean(runs.map((r) => f(r.seasons[Math.min(i, r.seasons.length - 1)])));
  const all = (f) => mean(runs.flatMap((r) => r.seasons.map(f)));
  const rec = runs.reduce((a, r) => ({ low: a.low + r.recovery.low, back: a.back + r.recovery.back }), { low: 0, back: 0 });
  const last = SEASONS - 1;
  console.log(`${policy.padEnd(7)} ${(on ? 'on' : 'off').padEnd(15)} `
    + `${[0, 3, 7, last].map((i) => at(i, (x) => x.tau).toFixed(2)).join('  ').padEnd(23)} `
    + `${(100 * at(last, (x) => x.wary)).toFixed(0).padStart(5)}%             `
    + `${at(last, (x) => x.mood).toFixed(1).padStart(5)}        `
    + `${all((x) => x.gd).toFixed(2).padStart(6)}              `
    + `${all((x) => x.left).toFixed(2).padStart(5)}                   `
    + `${rec.low ? `${rec.back} of ${rec.low}` : 'none fell under 0.2'}`);
}
