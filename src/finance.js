/* ============================================================
   NETBALL MANAGER — THE PROFESSIONAL CLUB

   A club starts semi-professional: nobody is paid and there is no budget.
   Once it reaches the National League (level 4) the board can make it
   professional, at the start of a season, with a starting fund. From then:

   - a simple budget, in pounds: a sponsor and prize money each season, gate
     money for each home league match, against the first team's wages and
     the club's running costs, paid week by week;
   - contracts: every first-team player is on a wage for a number of
     seasons. Her wage is fixed until it ends; then it renews, for two
     seasons, at what she is worth by then. Reserves are not paid. A player
     brought up from the reserves gets a contract; one stood down loses it;
   - signings: in a registration window the club can offer a contract to a
     player at another club in its division, at her asking wage. There is no
     negotiation and no fee: she says yes or no, once a window;
   - debt: a season that ends with the balance below zero is a season in
     debt. Two running and the club drops back to semi-professional: the
     wages stop, and some of the players who came for them leave.

   Run by the weekly lifecycle and the season's end (registered by engine.js,
   as the cup and the AI match engine are). It draws no random numbers from
   the game's stream: every yes or no comes from a hash of the player and
   the window, so a reload asks the same question and gets the same answer.
   ============================================================ */

import { clamp, traitHash } from './content.js';
import {
  FIRST_TEAM_MAX, FIRST_TEAM_MIN, developmentOf, divisionName, leagueTable, makeReplacement,
  makeSeededRng, moveToFirstTeam, newAvailability, newDevelopment, newMorale, playerClub,
  registeredOf, registrationWindow, removeFromClub,
} from './career.js';
import { logEntry } from './notebook.js';

export const PRO_TIER = 4;                 // the National League
export const START_FUND = 80000;           // the board's money for the first season
export const CONTRACT_SEASONS = [1, 2, 3];
export const RENEW_SEASONS = 2;
export const DEBT_SEASONS_TO_DROP = 2;
const WEEKS = 14;

/* What a season looks like at each division of the National League. */
export const PRO_DIVISIONS = {
  D2: { sponsor: 100000, running: 40000, crowd: 400, ticket: 10, prize: [30000, 22000, 16000, 12000, 9000, 7000, 5000, 4000] },
  D1: { sponsor: 130000, running: 50000, crowd: 700, ticket: 11, prize: [45000, 34000, 25000, 18000, 13000, 10000, 8000, 6000] },
  NSL: { sponsor: 200000, running: 70000, crowd: 1200, ticket: 12, prize: [80000, 60000, 45000, 32000, 24000, 18000, 12000, 8000] },
};
const divisionTerms = (league) => PRO_DIVISIONS[league.division] || PRO_DIVISIONS.D2;

const skillOf = (p) => {
  const v = Object.values(p.attr);
  return v.reduce((a, b) => a + b, 0) / v.length;
};

/* Her asking wage for a season, in pounds: by how good she is, a little
   more in her prime. £2,000 at the least. */
export function askingWage(player) {
  const prime = player.age >= 23 && player.age <= 29 ? 1.1 : 1;
  const k = Math.max(2, (skillOf(player) - 9) * 2.5 * prime);
  return Math.round(k * 2) * 500;
}

export const money = (n) => `${n < 0 ? '−' : ''}£${Math.abs(Math.round(n)).toLocaleString('en-GB')}`;

export function financeOf(league) {
  return league.finance || null;
}

export function isPro(league) {
  return !!(league.finance && league.finance.pro);
}

/* The board's offer: in the National League, at the start of a season (the
   pre-season window, before the first match), and not in the season after
   the club dropped back. */
export function proOffer(league) {
  if (isPro(league)) return { open: false, why: 'The club is professional.' };
  if ((league.tier || 1) < PRO_TIER) return { open: false, why: 'The board will consider it once the club reaches the National League.' };
  const f = league.finance;
  if (f && f.droppedSeason && league.seasonNo <= f.droppedSeason + 1) {
    return { open: false, why: 'The board will not think about it again until next season.' };
  }
  if (league.week !== 1 || (league.weekLifecycle && league.weekLifecycle.fixturesComplete)) {
    return { open: false, why: 'The board decides at the start of a season, before the first match.' };
  }
  return { open: true };
}

/* ---- CONTRACTS ----------------------------------------------------------- */

function contracts(league) {
  return league.finance.contracts || (league.finance.contracts = {});
}

/* Every first-team player of a professional club has a contract, and only
   they do. Adds one for anyone brought up (two seasons at her asking wage)
   and drops any for a player who is no longer in the first team. */
export function ensureContracts(league) {
  if (!isPro(league)) return;
  const club = playerClub(league);
  const c = contracts(league);
  const ids = new Set(registeredOf(club).map((p) => p.id));
  for (const id of Object.keys(c)) if (!ids.has(id)) delete c[id];
  for (const p of registeredOf(club)) {
    if (!c[p.id]) c[p.id] = { wage: askingWage(p), until: league.seasonNo + RENEW_SEASONS - 1, since: league.seasonNo };
  }
}

export function wageBill(league) {
  if (!isPro(league)) return 0;
  ensureContracts(league);
  return Object.values(contracts(league)).reduce((t, k) => t + k.wage, 0);
}

export function contractOf(league, playerId) {
  if (!isPro(league)) return null;
  ensureContracts(league);
  return contracts(league)[playerId] || null;
}

/* ---- THE BUDGET ---------------------------------------------------------- */

function ledger(league) {
  const f = league.finance;
  if (!f.season || f.season.seasonNo !== league.seasonNo) {
    f.season = { seasonNo: league.seasonNo, income: {}, costs: {} };
  }
  return f.season;
}
function add(league, side, key, amount) {
  const s = ledger(league);
  s[side][key] = (s[side][key] || 0) + amount;
  league.finance.balance += side === 'income' ? amount : -amount;
}

/* A home crowd: the division's usual, up with the club's form. */
function crowdFor(league) {
  const t = divisionTerms(league);
  const you = playerClub(league);
  const r = you.record || {};
  const form = r.p ? ((r.w || 0) - (r.l || 0)) / r.p : 0;
  return Math.round(t.crowd * clamp(1 + 0.35 * form, 0.6, 1.4));
}

/* What the coming season should bring, for the board's offer and the
   Finances page: the sponsor, seven home crowds at the usual size, mid-table
   prize money, against today's wages and the running costs. */
export function forecast(league) {
  const t = divisionTerms(league);
  const club = playerClub(league);
  const wages = isPro(league) ? wageBill(league) : registeredOf(club).reduce((s, p) => s + askingWage(p), 0);
  const gate = 7 * t.crowd * t.ticket;
  const prize = t.prize[4];
  return { sponsor: t.sponsor, gate, prize, wages, running: t.running, net: t.sponsor + gate + prize - wages - t.running };
}

/* Accept the board's offer. */
export function goPro(league) {
  const offer = proOffer(league);
  if (!offer.open) return { ok: false, error: offer.why };
  const prev = league.finance || {};
  league.finance = {
    pro: true, since: league.seasonNo, balance: START_FUND, debtSeasons: 0,
    contracts: {}, history: prev.history || [], offers: {}, season: null,
  };
  ledger(league).income.board = START_FUND;
  // Everyone in the first team signs for two seasons at her asking wage.
  ensureContracts(league);
  // The sponsor pays at the start of the season.
  add(league, 'income', 'sponsor', divisionTerms(league).sponsor);
  const you = playerClub(league);
  for (const p of registeredOf(you)) {
    logEntry(league, you, p.id, { kind: 'squad', text: `Signed her first professional contract: ${money(contracts(league)[p.id].wage)} a season.` });
  }
  return { ok: true, news: [{ kind: 'club', text: `${you.name} is a professional club. The board has put in ${money(START_FUND)}, and the first team are all on contracts.` }] };
}

/* One league week: wages and running costs, and the gate if it was at home. */
export function financeWeek(league, { home }) {
  if (!isPro(league)) return null;
  const t = divisionTerms(league);
  const news = [];
  add(league, 'costs', 'wages', Math.round(wageBill(league) / WEEKS));
  add(league, 'costs', 'running', Math.round(t.running / WEEKS));
  if (home) {
    const crowd = crowdFor(league);
    add(league, 'income', 'gate', crowd * t.ticket);
    league.finance.lastCrowd = crowd;
  }
  return { news };
}

/* The season's end: prize money, the year's accounts, contracts that end,
   and the debt rule. Returns the summary for the season review. */
export function financeSeasonEnd(league, table) {
  if (!isPro(league)) return null;
  const f = league.finance;
  const t = divisionTerms(league);
  const you = playerClub(league);
  const position = table.findIndex((c) => c.id === you.id) + 1;
  const prize = t.prize[position - 1] || 0;
  if (prize) add(league, 'income', 'prize', prize);
  const s = ledger(league);
  const income = Object.values(s.income).reduce((a, b) => a + b, 0);
  const costs = Object.values(s.costs).reduce((a, b) => a + b, 0);
  const summary = { seasonNo: league.seasonNo, division: divisionName(league.tier, league.division), position,
    income: { ...s.income }, costs: { ...s.costs }, net: income - costs, balance: f.balance, renewed: [], left: [] };
  f.debtSeasons = f.balance < 0 ? (f.debtSeasons || 0) + 1 : 0;
  summary.debtSeasons = f.debtSeasons;

  if (f.debtSeasons >= DEBT_SEASONS_TO_DROP) {
    summary.dropped = true;
    summary.left = dropToSemiPro(league);
  } else {
    // Contracts that end now renew for two seasons at her worth today.
    ensureContracts(league);
    for (const [id, k] of Object.entries(contracts(league))) {
      if (k.until > league.seasonNo) continue;
      const p = registeredOf(you).find((x) => x.id === id);
      if (!p) continue;
      const wage = askingWage(p);
      summary.renewed.push({ name: p.name, from: k.wage, to: wage });
      contracts(league)[id] = { wage, until: league.seasonNo + RENEW_SEASONS, since: k.since };
    }
  }
  f.history = [...(f.history || []), summary];
  f.offers = {};
  return summary;
}

/* Called at the start of each season once advanceSeason has moved the
   competition on: the sponsor's money for the new season. A professional
   club relegated out of the National League keeps its contracts but finds
   a smaller sponsor (the County level's terms are those of NL2, halved). */
export function financeSeasonStart(league) {
  if (!isPro(league)) return;
  const t = divisionTerms(league);
  const sponsor = (league.tier || 1) >= PRO_TIER ? t.sponsor : Math.round(t.sponsor / 2);
  add(league, 'income', 'sponsor', sponsor);
}

/* Two seasons in debt: the club is semi-professional again. The wages stop.
   Each player on a contract decides whether to stay: one who joined for the
   money (signed from another club) usually goes, the best of the rest
   sometimes. The first team never falls below FIRST_TEAM_MIN. */
function dropToSemiPro(league) {
  const you = playerClub(league);
  const f = league.finance;
  const left = [];
  const signed = new Set(Object.entries(contracts(league)).filter(([, k]) => k.signedFrom).map(([id]) => id));
  const ranked = [...registeredOf(you)].sort((a, b) => skillOf(b) - skillOf(a));
  ranked.forEach((p, i) => {
    if (registeredOf(you).length <= FIRST_TEAM_MIN) return;
    const chance = signed.has(p.id) ? 0.7 : i < 3 ? 0.35 : 0.1;
    if (traitHash(`${p.id}:${league.seasonNo}`, 'drop-leave') >= chance) return;
    left.push({ name: p.name, pos: p.pos });
    removeFromClub(you, p);
  });
  // A reserve steps up for each, while there are reserves.
  const reserves = [...developmentOf(you)].sort((a, b) => skillOf(b) - skillOf(a));
  while (registeredOf(you).length < FIRST_TEAM_MIN && reserves.length) moveToFirstTeam(you, reserves.shift());
  league.finance = { pro: false, droppedSeason: league.seasonNo, balance: 0, history: f.history, contracts: {}, offers: {} };
  return left;
}

/* ---- SIGNINGS ------------------------------------------------------------ */

/* Players at the other clubs in the division the club could offer a
   contract to, best first. */
export function signingTargets(league) {
  const you = playerClub(league);
  const out = [];
  for (const club of league.clubs) {
    if (club.id === you.id) continue;
    for (const p of [...club.team.players, ...developmentOf(club)]) {
      out.push({ player: p, club, reserve: !club.team.players.includes(p), asking: askingWage(p) });
    }
  }
  return out.sort((a, b) => skillOf(b.player) - skillOf(a.player));
}

export function canSign(league) {
  if (!isPro(league)) return 'Only a professional club can offer contracts.';
  if (!registrationWindow(league).open) return 'Players can only be signed in a registration window.';
  if (league.weekLifecycle && league.weekLifecycle.fixturesComplete) return 'This week is finished.';
  const you = playerClub(league);
  if (registeredOf(you).length >= FIRST_TEAM_MAX) return `The first team is full (${FIRST_TEAM_MAX}). Stand someone down first.`;
  return null;
}

/* Would she come? Settled by a hash of her and the window, so asking again
   gets the same answer. More likely if she is unhappy where she is, or is in
   their reserves; less if she is the star of a side above you in the table. */
function wouldSign(league, club, p) {
  const you = playerClub(league);
  const table = leagueTable(league);
  const rank = (c) => table.findIndex((x) => x.id === c.id) + 1;
  const mor = club.morale && club.morale[p.id] ? club.morale[p.id].value : 65;
  let chance = 0.6;
  if (mor < 50) chance += 0.2;
  if (!club.team.players.includes(p)) chance += 0.15;
  if (rank(club) < rank(you)) chance -= 0.15;
  if (skillOf(p) >= Math.max(...club.team.players.map(skillOf))) chance -= 0.15;
  return traitHash(`${p.id}:${league.seasonNo}:${league.week}`, 'sign') < clamp(chance, 0.15, 0.9);
}

/* Offer her a contract of `seasons` at her asking wage. */
export function offerContract(league, playerId, seasons = 2) {
  const why = canSign(league);
  if (why) return { ok: false, error: why };
  if (!CONTRACT_SEASONS.includes(seasons)) return { ok: false, error: 'A contract is for one, two or three seasons.' };
  const target = signingTargets(league).find((t) => t.player.id === playerId);
  if (!target) return { ok: false, error: 'She is not at a club in the division.' };
  const f = league.finance;
  const key = `${league.seasonNo}:${league.week}`;
  f.offers = f.offers || {};
  if (f.offers[playerId] === key) return { ok: false, error: `${target.player.name} has already given her answer this window.` };
  f.offers[playerId] = key;
  const { player: p, club, asking } = target;
  if (!wouldSign(league, club, p)) {
    return { ok: true, signed: false, news: [{ kind: 'club', text: `${p.name} has turned down your offer. She is staying at ${club.name}.` }] };
  }
  const you = playerClub(league);
  const dev = club.dev && club.dev[p.id];
  removeFromClub(club, p);
  if (club.dev) delete club.dev[p.id];
  if (club.seasonStats) delete club.seasonStats[p.id];
  refill(league, club);
  you.team.players = [...you.team.players, p];
  you.avail[p.id] = newAvailability();
  you.dev[p.id] = dev || newDevelopment(p);
  if (!you.morale) you.morale = {};
  you.morale[p.id] = { ...newMorale(), value: 72 };
  contracts(league)[p.id] = { wage: asking, until: league.seasonNo + seasons - 1, since: league.seasonNo, signedFrom: club.name };
  logEntry(league, you, p.id, { kind: 'squad', text: `Signed from ${club.name}: ${money(asking)} a season for ${seasons} season${seasons === 1 ? '' : 's'}.` });
  return { ok: true, signed: true, news: [{ kind: 'club', text: `${p.name} has signed from ${club.name}, for ${money(asking)} a season for ${seasons} season${seasons === 1 ? '' : 's'}.` }] };
}

/* A club that lost a player to a signing fills her place: a reserve steps
   up, or a young player joins, made at the club's strength. */
function refill(league, club) {
  if (registeredOf(club).length >= FIRST_TEAM_MAX) return;
  const res = [...developmentOf(club)].sort((a, b) => skillOf(b) - skillOf(a))[0];
  if (res) { moveToFirstTeam(club, res); return; }
  const rng = makeSeededRng(Math.floor(traitHash(`${club.id}:${league.seasonNo}:${league.week}`, 'refill') * 1e9));
  const np = makeReplacement(rng, club, league.seasonNo, club.team.players.length);
  club.team.players = [...club.team.players, np];
  club.avail[np.id] = newAvailability();
  club.dev[np.id] = newDevelopment(np);
  if (club.morale) club.morale[np.id] = newMorale();
}

/* Let a player go: her contract ends and she leaves the club. In a window. */
export function releasePlayer(league, playerId) {
  if (!isPro(league)) return { ok: false, error: 'Only a professional club has contracts to end.' };
  if (!registrationWindow(league).open) return { ok: false, error: 'Contracts can only be ended in a registration window.' };
  const you = playerClub(league);
  const p = registeredOf(you).find((x) => x.id === playerId);
  if (!p) return { ok: false, error: 'She is not in the first team.' };
  if (registeredOf(you).length <= FIRST_TEAM_MIN) return { ok: false, error: `The first team cannot go below ${FIRST_TEAM_MIN}.` };
  removeFromClub(you, p);
  delete contracts(league)[playerId];
  return { ok: true, news: [{ kind: 'club', text: `${p.name}'s contract has been ended. She has left the club.` }] };
}
