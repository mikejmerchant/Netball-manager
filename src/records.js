/* CLUB RECORDS — the long memory behind the trophy cabinet.

   `league.history` already keeps one line per finished season. This keeps
   what a season line cannot: every girl's career totals for the club, her
   Players' Player and Coach's Player of the Match awards, the biggest wins and worst days, and the
   honours individual players took home. It lives on the league as
   `league.clubRecords`, so it is saved with everything else and survives a
   reload. Saves from before it existed simply start with an empty book.

   Everything here is plain data. Names are copied in at the time, so a girl
   who has since left or graduated keeps her place in the records. */

export function newClubRecords() {
  return {
    players: {},
    matches: 0,
    biggestWin: null,
    heaviestDefeat: null,
    highestScore: null,
    winRun: 0,
    bestWinRun: null,
    unbeatenRun: 0,
    bestUnbeatenRun: null,
  };
}

const STAT_KEYS = ['goals', 'shots', 'assists', 'intercepts', 'rebounds', 'passes', 'penalties'];

function ensure(league) {
  if (!league.clubRecords) league.clubRecords = newClubRecords();
  return league.clubRecords;
}

/* Fold one finished managed match into the book. The manager is always the
   `home` side of the match object, whatever the venue. `coachPickId` is the
   manager's Coach's Player of the Match, if she chose one.

   `potm` counted the old overall Player of the Match, which no longer
   exists; saves keep it, but nothing shows it. */
export function recordMatch(league, match, club, opponentName, coachPickId = null) {
  const r = ensure(league);
  /* From the match, not the league: the week has moved on by the time this
     is called. */
  const seasonNo = Number.isFinite(match.leagueSeasonNo) ? match.leagueSeasonNo : league.seasonNo;
  const week = Number.isFinite(match.leagueWeek) ? match.leagueWeek : league.week;
  /* The development group too: a girl who played up is back there by the time
     the week is written up, and her goals still count for the club. */
  const byId = new Map([...club.team.players, ...(club.development || [])].map((p) => [p.id, p]));

  for (const e of Object.values((match.participation && match.participation.home) || {})) {
    if (!e.quarters) continue;
    const p = byId.get(e.playerId);
    const rec = r.players[e.playerId] || (r.players[e.playerId] = {
      id: e.playerId, name: p ? p.name : '—', pos: p ? p.pos : null,
      matches: 0, quarters: 0, ppom: 0, cpom: 0, seasons: [],
      ...Object.fromEntries(STAT_KEYS.map((k) => [k, 0])),
    });
    if (p) { rec.name = p.name; rec.pos = p.pos; }
    rec.matches += 1;
    rec.quarters += e.quarters;
    for (const k of STAT_KEYS) rec[k] += (e.stats && e.stats[k]) || 0;
    if (!rec.seasons.includes(seasonNo)) rec.seasons.push(seasonNo);
  }

  const ppom = match.awards && match.awards.home && match.awards.home.ppom;
  if (ppom && r.players[ppom.playerId]) r.players[ppom.playerId].ppom = (r.players[ppom.playerId].ppom || 0) + 1;
  if (coachPickId && r.players[coachPickId]) r.players[coachPickId].cpom = (r.players[coachPickId].cpom || 0) + 1;

  const us = match.score.home;
  const them = match.score.away;
  const margin = us - them;
  const line = { us, them, margin, opponent: opponentName, seasonNo, week };
  r.matches += 1;
  if (margin > 0 && (!r.biggestWin || margin > r.biggestWin.margin)) r.biggestWin = line;
  if (margin < 0 && (!r.heaviestDefeat || margin < r.heaviestDefeat.margin)) r.heaviestDefeat = line;
  if (!r.highestScore || us > r.highestScore.us) r.highestScore = line;

  r.winRun = margin > 0 ? r.winRun + 1 : 0;
  r.unbeatenRun = margin >= 0 ? r.unbeatenRun + 1 : 0;
  if (r.winRun && (!r.bestWinRun || r.winRun > r.bestWinRun.n)) {
    r.bestWinRun = { n: r.winRun, seasonNo, week };
  }
  if (r.unbeatenRun && (!r.bestUnbeatenRun || r.unbeatenRun > r.bestUnbeatenRun.n)) {
    r.bestUnbeatenRun = { n: r.unbeatenRun, seasonNo, week };
  }
  return r;
}

/* The individual honours the manager's own girls won this season, read from
   the awards snapshot before the season rolls over. Golden Hand, Defensive
   Wall and Centre Pass Queen are division-wide, so they only count when the
   winner plays for this club. */
export function seasonHonours(awards, club) {
  const out = [];
  if (!awards) return out;
  const ours = (leader) => leader && leader.player && leader.club
    && (leader.club.isPlayer || leader.club.id === club.id);
  const add = (key, player, value) => {
    if (player) out.push({ key, player: player.name, pos: player.pos || null, value: value ?? null });
  };
  if (ours(awards.golden)) add('GOLDEN_HAND', awards.golden.player, awards.golden.value);
  if (ours(awards.wall)) add('DEFENSIVE_WALL', awards.wall.player, awards.wall.value);
  if (ours(awards.queen)) add('CENTRE_PASS_QUEEN', awards.queen.player, awards.queen.value);
  if (awards.mostImproved) add('MOST_IMPROVED', awards.mostImproved, null);
  if (awards.countyCallUp) add('COUNTY_CALL_UP', awards.countyCallUp, null);
  return out;
}

/* The club's leading scorer this season, from the season totals. */
export function seasonTopScorer(club) {
  let best = null;
  for (const p of club.team.players) {
    const s = club.seasonStats && club.seasonStats[p.id];
    if (s && s.goals && (!best || s.goals > best.goals)) {
      best = { name: p.name, pos: p.pos, goals: s.goals, shots: s.shots || 0 };
    }
  }
  return best;
}

/* All-time leaders on one statistic. */
export function leaders(records, key, n = 5) {
  if (!records) return [];
  return Object.values(records.players)
    .filter((p) => p[key] > 0)
    .sort((a, b) => b[key] - a[key] || a.name.localeCompare(b.name))
    .slice(0, n);
}
