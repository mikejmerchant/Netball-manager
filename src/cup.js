/* ============================================================
   NETBALL MANAGER — THE FAST5 CUP

   One Sunday a season, after the league match at the halfway point (the
   week before the mid-season registration window): a knockout for the eight
   clubs in the division, quarter-finals, semi-finals and the final all on
   the day. Fast5 rules, as a quick model rather than the match engine:

   - five a side: GS, GA, C, GD, GK;
   - four six-minute quarters, with rolling subs: each bib has a starter
     and may have a sub, who plays the second and fourth quarters;
   - long shots: a goal from distance is worth 2, from further out 3;
   - a power play: each side names one quarter in which its goals count
     double;
   - a draw is settled by golden goal.

   Any player at the club may be picked, first team or reserves: it is the
   reserves' chance of a first-team match. Everyone who plays gets match
   experience in her bib, at half a league quarter's worth for each six-minute
   quarter, and tires a little. A reserve who plays is glad to have been
   noticed.

   Run by completeWeeklyLifecycle (registered by engine.js, as the AI match
   engine is), from its own seeded stream: it never moves a draw in the
   league's own.
   ============================================================ */

import {
  POS_KEY_ATTRS, clamp, isAvailable, positionRating, traitHash,
} from './content.js';
import {
  applyMatchExperience, developmentOf, leagueTable, makeSeededRng, newMorale, playerClub,
} from './career.js';
import { logEntry } from './notebook.js';

export const CUP_NAME = 'Fast5 Cup';
export const FAST5_POS = ['GS', 'GA', 'C', 'GD', 'GK'];
export const CUP_QUARTERS = 4;
export const CUP_SUB_QUARTERS = [2, 4];   // a sub plays these quarters
export const FAST5_QUARTER = 0.5;         // a six-minute quarter, in league quarters of experience
const CUP_CONDITION_COST = 2;             // per six-minute quarter played
const ROUND_NAMES = ['Quarter-final', 'Semi-final', 'Final'];

/* The league week the cup follows: halfway, the week before the mid-season
   window, so the manager has seen her reserves play before she decides who
   to register. */
export function cupWeek(league) {
  return Math.max(1, Math.floor(((league && league.fixtures) || []).length / 2));
}

export function cupThisSeason(league) {
  return league && league.cup && league.cup.seasonNo === league.seasonNo ? league.cup : null;
}

export function cupDue(league, week = league.week) {
  return week === cupWeek(league) && !cupThisSeason(league);
}

/* ---- THE MANAGER'S PICK -------------------------------------------------- */

const emptySlots = () => Object.fromEntries(FAST5_POS.map((pos) => [pos, { starter: null, sub: null }]));

/* This season's pick, made fresh at the start of each season. */
export function cupPickOf(league) {
  if (!league.cupPick || league.cupPick.seasonNo !== league.seasonNo) {
    league.cupPick = { seasonNo: league.seasonNo, slots: emptySlots(), powerPlay: 4 };
  }
  return league.cupPick;
}

/* Everyone the club could pick: the first team, then the reserves. */
export function cupCandidates(club) {
  return [
    ...club.team.players.filter((p) => !p.playingUp).map((p) => ({ player: p, group: 'first' })),
    ...developmentOf(club).map((p) => ({ player: p, group: 'reserves' })),
  ].map((c) => ({ ...c, available: isAvailable(club.avail && club.avail[c.player.id]) }));
}

/* Put a player in a bib (role 'starter' or 'sub'), or clear it with null.
   She leaves any other slot she was in. */
export function setCupSlot(league, pos, role, playerId) {
  const club = playerClub(league);
  if (!club || !FAST5_POS.includes(pos) || !['starter', 'sub'].includes(role)) return { ok: false };
  if (cupThisSeason(league)) return { ok: false, why: `This season's ${CUP_NAME} has been played.` };
  const pick = cupPickOf(league);
  if (playerId && !cupCandidates(club).some((c) => c.player.id === playerId)) return { ok: false, why: 'She is not at the club.' };
  if (playerId) {
    for (const p of FAST5_POS) for (const r of ['starter', 'sub']) if (pick.slots[p][r] === playerId) pick.slots[p][r] = null;
  }
  pick.slots[pos][role] = playerId || null;
  return { ok: true };
}

export function setCupPowerPlay(league, quarter) {
  const q = Math.round(Number(quarter));
  if (!(q >= 1 && q <= CUP_QUARTERS)) return { ok: false };
  cupPickOf(league).powerPlay = q;
  return { ok: true };
}

export function clearCupPick(league) {
  const pick = cupPickOf(league);
  pick.slots = emptySlots();
  return { ok: true };
}

/* The assistant's pick for a club: starters from the first team, the best
   in each bib; subs from the reserves, so they get their game, and from the
   first team's spare players if the reserves run out. `fixed` holds slots
   already chosen, which are kept. Unavailable players are never picked. */
function assistantPick(club, fixed = emptySlots()) {
  const cands = cupCandidates(club).filter((c) => c.available);
  const used = new Set();
  const slots = emptySlots();
  for (const pos of FAST5_POS) {
    for (const role of ['starter', 'sub']) {
      const id = fixed[pos] && fixed[pos][role];
      if (id && cands.some((c) => c.player.id === id)) { slots[pos][role] = id; used.add(id); }
    }
  }
  const bestFor = (pos, pool) => pool
    .filter((c) => !used.has(c.player.id))
    .sort((a, b) => positionRating(b.player, pos) - positionRating(a.player, pos))[0];
  // The scarcest bibs first, so a lone keeper is not spent at GD.
  const order = ['GK', 'GS', 'C', 'GD', 'GA'];
  for (const pos of order) {
    if (slots[pos].starter) continue;
    const c = bestFor(pos, cands.filter((x) => x.group === 'first')) || bestFor(pos, cands);
    if (c) { slots[pos].starter = c.player.id; used.add(c.player.id); }
  }
  for (const pos of order) {
    if (slots[pos].sub) continue;
    const c = bestFor(pos, cands.filter((x) => x.group === 'reserves')) || bestFor(pos, cands);
    if (c) { slots[pos].sub = c.player.id; used.add(c.player.id); }
  }
  // A bib with a sub but no starter: the sub starts.
  for (const pos of FAST5_POS) if (!slots[pos].starter && slots[pos].sub) { slots[pos].starter = slots[pos].sub; slots[pos].sub = null; }
  return slots;
}

/* The side the manager's club would field: her choices, with the assistant
   filling any bib she left empty or whose player cannot play. Each slot says
   whether it is the manager's or the assistant's. Changes nothing. */
export function cupLineupFor(league) {
  const club = playerClub(league);
  if (!club) return null;
  const pick = cupPickOf(league);
  const avail = new Set(cupCandidates(club).filter((c) => c.available).map((c) => c.player.id));
  const kept = emptySlots();
  for (const pos of FAST5_POS) for (const role of ['starter', 'sub']) {
    const id = pick.slots[pos][role];
    if (id && avail.has(id)) kept[pos][role] = id;
  }
  const slots = assistantPick(club, kept);
  const chosenBy = {};
  for (const pos of FAST5_POS) for (const role of ['starter', 'sub']) {
    const id = slots[pos][role];
    if (id) chosenBy[`${pos}:${role}`] = kept[pos][role] === id ? 'you' : 'assistant';
  }
  return { slots, chosenBy, powerPlay: pick.powerPlay };
}

/* ---- ONE MATCH ----------------------------------------------------------- */

const sig = (z) => 1 / (1 + Math.exp(-z));

function onCourt(side, q) {
  const out = {};
  for (const pos of FAST5_POS) {
    const s = side.slots[pos];
    out[pos] = (s.sub && CUP_SUB_QUARTERS.includes(q) ? s.sub : s.starter) || null;
  }
  return out;
}

function rate(side, ids, pos) {
  const p = ids[pos] && side.byId[ids[pos]];
  return p ? positionRating(p, pos) : 4;   // an empty bib is a hole
}

function weighted(rng, items) {
  const total = items.reduce((t, [, w]) => t + Math.max(0.01, w), 0);
  let r = rng() * total;
  for (const [v, w] of items) { r -= Math.max(0.01, w); if (r <= 0) return v; }
  return items[items.length - 1][0];
}

function stat(stats, id) {
  return stats[id] || (stats[id] = { quarters: 0, goals: 0, points: 0, longGoals: 0, gains: 0, pos: null });
}

/* Possessions for one side in one quarter. Returns the points scored. */
function attackQuarter(rng, att, def, aIds, dIds, q, stats, n) {
  const attack = rate(att, aIds, 'GS') * 0.4 + rate(att, aIds, 'GA') * 0.35 + rate(att, aIds, 'C') * 0.25;
  const defence = rate(def, dIds, 'GK') * 0.4 + rate(def, dIds, 'GD') * 0.35 + rate(def, dIds, 'C') * 0.25;
  const edge = (attack - defence) / 5;
  const shooters = ['GS', 'GA'].map((pos) => aIds[pos] && att.byId[aIds[pos]]).filter(Boolean);
  const range = shooters.length ? Math.max(...shooters.map((p) => p.attr.shooting + p.attr.accuracy)) / 2 : 6;
  const longRate = clamp(0.12 + (range - 10) * 0.02, 0.05, 0.34);
  const double = att.powerPlay === q ? 2 : 1;
  let points = 0;
  for (let i = 0; i < n; i++) {
    const long = rng() < longRate;
    const value = long ? (rng() < 0.35 ? 3 : 2) : 1;
    const shooterPos = long
      ? weighted(rng, ['GS', 'GA'].map((pos) => [pos, aIds[pos] && att.byId[aIds[pos]] ? att.byId[aIds[pos]].attr.shooting : 0.1]))
      : (rng() < 0.6 ? 'GS' : 'GA');
    const shooter = aIds[shooterPos] && att.byId[aIds[shooterPos]];
    const aim = shooter ? (shooter.attr.accuracy + shooter.attr.shooting) / 2 - 10 : -6;
    const p = sig(0.35 + edge + aim * 0.06) * (value === 1 ? 1 : value === 2 ? 0.72 : 0.5);
    if (rng() < p) {
      points += value * double;
      if (shooter) {
        const s = stat(stats, shooter.id);
        s.goals += 1; s.points += value * double; if (value > 1) s.longGoals += 1;
      }
    } else if (rng() < 0.45) {
      const winner = weighted(rng, ['GD', 'GK', 'C'].map((pos) => [pos, dIds[pos] && def.byId[dIds[pos]] ? def.byId[dIds[pos]].attr.intercepting : 0.1]));
      if (dIds[winner]) stat(stats, dIds[winner]).gains += 1;
    }
  }
  return points;
}

function playCupMatch(rng, home, away, stats) {
  const quarters = [];
  const score = { home: 0, away: 0 };
  for (let q = 1; q <= CUP_QUARTERS; q++) {
    const h = onCourt(home, q);
    const a = onCourt(away, q);
    for (const [ids, side] of [[h, home], [a, away]]) {
      for (const pos of FAST5_POS) if (ids[pos]) { const s = stat(stats, ids[pos]); s.quarters += 1; s.pos = s.pos || pos; s.club = side.clubId; }
    }
    const n = 10 + Math.floor(rng() * 4);
    const hq = attackQuarter(rng, home, away, h, a, q, stats, n);
    const aq = attackQuarter(rng, away, home, a, h, q, stats, n);
    quarters.push([hq, aq]);
    score.home += hq; score.away += aq;
  }
  let goldenGoal = false;
  if (score.home === score.away) {
    /* Golden goal: possessions in turn until somebody scores. */
    goldenGoal = true;
    const h = onCourt(home, CUP_QUARTERS);
    const a = onCourt(away, CUP_QUARTERS);
    for (let i = 0; i < 40 && score.home === score.away; i++) {
      const [att, def, ai, di, key] = i % 2 === 0 ? [home, away, h, a, 'home'] : [away, home, a, h, 'away'];
      const pts = attackQuarter(rng, { ...att, powerPlay: 0 }, def, ai, di, 0, stats, 1);
      if (pts) score[key] += 1;
    }
    if (score.home === score.away) score[rng() < 0.5 ? 'home' : 'away'] += 1;
  }
  return { score, quarters, goldenGoal, winner: score.home > score.away ? home.clubId : away.clubId };
}

/* ---- THE DAY ------------------------------------------------------------- */

function sideFor(club, slots, powerPlay) {
  const byId = Object.fromEntries(cupCandidates(club).map((c) => [c.player.id, c.player]));
  return { clubId: club.id, name: club.name, slots, powerPlay, byId };
}

/* Play this season's cup, record it on the league, and apply what it does
   to the players. Returns { cup, news }. */
export function runCup(league) {
  const you = playerClub(league);
  const seed = (league.seasonNo * 7177) ^ Math.floor((league.tasterSeed || 0) % 1e9) ^ 0xF457;
  const rng = makeSeededRng(seed >>> 0);
  const table = leagueTable(league);
  const sides = new Map();
  for (const club of table) {
    if (club.isPlayer) {
      const line = cupLineupFor(league);
      sides.set(club.id, sideFor(club, line.slots, line.powerPlay));
    } else {
      // A rival coach names a power play quarter of her own.
      const pp = 1 + Math.floor(traitHash(`${club.id}:${league.seasonNo}`, 'powerplay') * CUP_QUARTERS);
      sides.set(club.id, sideFor(club, assistantPick(club), pp));
    }
  }
  const stats = {};
  const rounds = [];
  // Seeded by the table: first plays eighth, fourth fifth, second seventh, third sixth.
  let field = [0, 7, 3, 4, 1, 6, 2, 5].map((i) => table[i]).filter(Boolean).map((c) => c.id);
  while (field.length > 1) {
    const matches = [];
    const next = [];
    for (let i = 0; i + 1 < field.length; i += 2) {
      const home = sides.get(field[i]);
      const away = sides.get(field[i + 1]);
      const m = playCupMatch(rng, home, away, stats);
      matches.push({
        home: home.clubId, away: away.clubId, homeName: home.name, awayName: away.name,
        score: m.score, quarters: m.quarters, goldenGoal: m.goldenGoal, winner: m.winner,
        powerPlay: { home: home.powerPlay, away: away.powerPlay },
      });
      next.push(m.winner);
    }
    if (field.length % 2) next.push(field[field.length - 1]);
    rounds.push({ name: '', matches });
    field = next;
  }
  // Name the rounds from the end: the last is the final.
  rounds.forEach((rd, i) => { rd.name = ROUND_NAMES[ROUND_NAMES.length - (rounds.length - i)] || `Round ${i + 1}`; });
  const winnerId = field[0];
  const winner = sides.get(winnerId);

  /* The players: who played, and what it did for them. */
  const clubsById = new Map(league.clubs.map((c) => [c.id, c]));
  const news = [];
  const reservesPlayed = [];
  const players = {};
  for (const [id, s] of Object.entries(stats)) {
    if (!s.quarters) continue;
    const club = clubsById.get(s.club);
    const side = sides.get(s.club);
    const p = side && side.byId[id];
    if (!club || !p) continue;
    const reserve = developmentOf(club).some((x) => x.id === id);
    players[id] = { name: p.name, clubId: club.id, clubName: club.name, pos: s.pos, quarters: s.quarters,
      goals: s.goals, points: s.points, longGoals: s.longGoals, gains: s.gains, reserve };
    const dev = club.dev && club.dev[id];
    if (dev) {
      const gains = applyMatchExperience(rng, p, dev, s.quarters * FAST5_QUARTER, s.pos);
      if (club.isPlayer) news.push(...gains.map((g) => ({ ...g, text: `${CUP_NAME}: ${g.text}` })));
    }
    const av = club.avail && club.avail[id];
    if (av) av.condition = Math.max(40, av.condition - s.quarters * CUP_CONDITION_COST);
    if (club.isPlayer) {
      const bits = [`${s.quarters} quarter${s.quarters === 1 ? '' : 's'} at ${s.pos}`];
      if (s.points) bits.push(`${s.points} point${s.points === 1 ? '' : 's'}`);
      if (s.gains) bits.push(`${s.gains} ball${s.gains === 1 ? '' : 's'} won back`);
      logEntry(league, club, id, { kind: 'squad', text: `Played in the ${CUP_NAME}: ${bits.join(', ')}.` });
      if (reserve) {
        reservesPlayed.push(`${p.name} (${bits.join(', ')})`);
        if (!club.morale) club.morale = {};
        const mor = club.morale[id] || (club.morale[id] = newMorale());
        mor.value = clamp(mor.value + 5, 0, 100);
        /* Being picked is being noticed: the wait for a chance starts again. */
        mor.devWeeks = Math.max(0, (mor.devWeeks || 0) - 6);
        mor.cupSeason = league.seasonNo;
      }
    }
  }

  // Player of the tournament: points, and balls won back.
  let best = null;
  for (const [id, s] of Object.entries(players)) {
    const score = s.points * 0.5 + s.gains * 3;
    if (!best || score > best.score) best = { id, score, ...s };
  }

  /* How the manager's club got on. */
  let yourResult = null;
  if (you) {
    const mine = rounds.flatMap((rd) => rd.matches.map((m) => ({ ...m, round: rd.name })))
      .filter((m) => m.home === you.id || m.away === you.id);
    const last = mine[mine.length - 1];
    yourResult = !last ? null : last.winner === you.id && last.round === 'Final' ? 'Winners'
      : last.winner === you.id ? `Won the ${last.round.toLowerCase()}` : `Out in the ${last.round.toLowerCase()}`;
    const lines = mine.map((m) => {
      const home = m.home === you.id;
      const us = home ? m.score.home : m.score.away;
      const them = home ? m.score.away : m.score.home;
      const opp = home ? m.awayName : m.homeName;
      return `${m.round}: ${m.winner === you.id ? 'beat' : 'lost to'} ${opp} ${us}–${them}${m.goldenGoal ? ' (golden goal)' : ''}`;
    });
    news.unshift({ kind: 'cup', text: winnerId === you.id
      ? `${CUP_NAME}: winners! ${lines.join('. ')}.`
      : `${CUP_NAME}: ${lines.join('. ')}. ${winner.name} won the cup.` });
    if (reservesPlayed.length) news.splice(1, 0, { kind: 'cup', text: `Reserves who played in the ${CUP_NAME}: ${reservesPlayed.join('; ')}.` });
  }

  const cup = {
    seasonNo: league.seasonNo, week: league.week, rounds, winnerId, winnerName: winner.name,
    yourResult, players, best: best ? { id: best.id, name: best.name, clubName: best.clubName, points: best.points, gains: best.gains } : null,
    yourPowerPlay: you && sides.get(you.id) ? sides.get(you.id).powerPlay : null,
  };
  league.cup = cup;
  league.cupHistory = [...(league.cupHistory || []), { seasonNo: league.seasonNo, winnerName: winner.name, yourResult }];
  return { cup, news };
}

/* The skills a Fast5 bib uses most, for the picker. */
export const FAST5_KEY_ATTRS = Object.fromEntries(FAST5_POS.map((pos) => [pos, POS_KEY_ATTRS[pos]]));
