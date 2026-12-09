/* Reply policy harness (trust plan, audit A11 and A12).
   Plays whole seasons through the game's real weekly lifecycle, with the
   managed club's week after the match run exactly as the game runs it
   (managedSquadWeek, reviewPositionTalks, trustWeek). The manager picks the
   best seven by rating and checks in with every girl every --every weeks,
   answering by one policy:

     reassure, challenge, joke, leave, straight   the same reply every time
     suit                                          the reply that best fits
                                                   her, read from everything
                                                   the game knows (fitNow)

   The manager makes no effort to keep promises: the lineup is the plain
   one whatever was said. That is the point: a habit of reassuring promises
   things that may not come true.

   Gate (A11): suit must beat the best blanket habit by at least 0.05 in the
   squad's average trust (τ) at the end. Target (A12): under suit the squad's
   average τ rises 0.03 to 0.08 a season.

   One season a league: the season's rollover (departures, tasters) lives
   in the app. A promise that crosses the break is covered by the tests.

   Run: node tools/dev-harness/reply-policy.mjs [--leagues 6] [--every 2] [--captain] */
import * as E from '../../src/engine.js';
import { checkIn, replyToCheckIn, fitNow, REPLIES } from '../../src/checkin.js';

const arg = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : dflt;
};
const LEAGUES = Number(arg('leagues', 6));
const EVERY = Math.max(1, Number(arg('every', 2)));
/* --captain: give the armband, before the season starts, to the girl it
   suits best, as a manager would. She passes on what she hears (spread). */
const CAPTAIN = process.argv.includes('--captain');
const POLICIES = ['suit', 'reassure', 'challenge', 'joke', 'leave', 'straight'];

const everyone = (c) => [...c.team.players, ...(c.development || [])];
const meanTau = (c) => {
  const xs = everyone(c).map((p) => E.trustLevel(c, p));
  return xs.reduce((a, b) => a + b, 0) / xs.length;
};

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

function run(seed, policy) {
  const league = E.makeLeague(seed);
  const rng = E.makeSeededRng(seed);
  const outcomes = { good: 0, ok: 0, bad: 0 };
  let made = 0;
  let start = null;
  let end = null;
  const n = league.fixtures.length;
  for (let w = 1; w <= n; w++) {
    const you = E.playerClub(league);
    if (!you.morale) you.morale = {};
    E.prepareWeeklyLifecycle(rng, league, { teamSession: 'passing_drill', individual: {}, tactics: you.tactics });
    if (w === 1 && CAPTAIN) {
      const best = [...you.team.players].sort((a, b) => E.captainFit(b) - E.captainFit(a))[0];
      E.setCaptain(league, best.id);
    }
    if (w === 1) start = meanTau(you);
    /* Check-ins, before the match, as a manager would in the week. */
    everyone(you).forEach((p, i) => {
      if ((league.week + i) % EVERY) return;
      checkIn(league, you, p);
      const before = (you.morale[p.id].expectations || []).length;
      const r = replyToCheckIn(league, you, p, choose(league, you, p, policy));
      if (r.ok) outcomes[r.outcome]++;
      if ((you.morale[p.id].expectations || []).length > before) made++;
    });
    const fx = E.playerFixture(league);
    const oppId = fx.home === you.id ? fx.away : fx.home;
    const opp = league.clubs.find((c) => c.id === oppId);
    const lineup = E.aiLineup(you.team, you.avail, null);
    const m = E.createMatch(you.team, opp.team, you.tactics, rng() * 4294967296 >>> 0, lineup, {}, opp.avail,
      { managedAvail: you.avail, managedVenue: fx.home === you.id ? 'home' : 'away' });
    E.centrePass(m); m.lastCentre = 'away';
    while (!m.finished) { if (m.awaitingLineup) E.applyLineup(m, E.aiLineup(you.team, you.avail, m.quartersPlayed), {}); E.tick(m); }
    const playedWeek = league.week;
    const playedSeason = league.seasonNo;
    m.leagueWeek = playedWeek; m.leagueSeasonNo = playedSeason;
    const completed = E.completeWeeklyLifecycle(rng, league, m);
    E.managedSquadWeek(league, you, m, {
      playedWeek, playedSeason, oppName: opp.name || opp.team.name,
      fixtureAvailability: completed.availabilityAtFixture[you.id] || {}, result: E.managedMatchSummary(m).result,
    });
    E.reviewPositionTalks(you, league);
    E.trustWeek(league, you);
    end = meanTau(you);
  }
  return { end, rise: end - start, outcomes, made };
}

const rows = {};
for (const policy of POLICIES) {
  const rs = [];
  for (let l = 1; l <= LEAGUES; l++) rs.push(run(l * 911, policy));
  const avg = (f) => rs.reduce((a, r) => a + f(r), 0) / rs.length;
  const tot = rs.reduce((a, r) => ({ good: a.good + r.outcomes.good, ok: a.ok + r.outcomes.ok, bad: a.bad + r.outcomes.bad }), { good: 0, ok: 0, bad: 0 });
  const all = tot.good + tot.ok + tot.bad;
  rows[policy] = { end: avg((r) => r.end), rise: avg((r) => r.rise), made: avg((r) => r.made), good: tot.good / all, bad: tot.bad / all };
}
console.log(`${LEAGUES} leagues, one season each, a check-in with each girl every ${EVERY} week(s)\n`);
console.log('policy      squad τ at end   τ rise a season   replies good / bad   expectations made');
for (const [k, r] of Object.entries(rows)) {
  console.log(`${k.padEnd(10)}  ${r.end.toFixed(3).padStart(12)}   ${(r.rise >= 0 ? '+' : '') + r.rise.toFixed(3)}`.padEnd(48)
    + `${(r.good * 100).toFixed(0).padStart(4)}% / ${(r.bad * 100).toFixed(0).padStart(2)}%   ${r.made.toFixed(1).padStart(10)}`);
}
const blanket = POLICIES.filter((p) => p !== 'suit').map((p) => [p, rows[p].end]).sort((a, b) => b[1] - a[1])[0];
const margin = rows.suit.end - blanket[1];
console.log(`\nA11 gate: suit beats the best habit (${blanket[0]}) by ${margin.toFixed(3)}: ${margin >= 0.05 ? 'PASS' : 'FAIL'} (needs 0.05)`);
const rise = rows.suit.rise;
console.log(`A12 target: under suit, squad τ rises ${rise.toFixed(3)} a season: ${rise >= 0.03 && rise <= 0.08 ? 'PASS' : 'OUT OF RANGE'} (0.03 to 0.08)`);
