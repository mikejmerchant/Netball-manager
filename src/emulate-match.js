/* THE ADAPTER — the emulation branch wearing the simulation's interface.

   The UI is 3,200 lines of React that knows how to drive a match: it calls
   `createMatch`, then `tick` in a loop, and reads positions off `m.home` and
   `m.away` to draw the court. None of that needs to change for the engine
   underneath it to change, so none of it does.

   This module exposes the same functions with the same signatures, backed by
   `emulate.js` and `picture.js` instead of the simulation.

   HOW A MATCH RUNS HERE. The whole thing is resolved the instant it is
   created — `playMatch` is probability, not physics, so 112 possessions take
   under a millisecond. What remains is playback: the highlights are replayed as
   animation and the rest is skipped, with the clock jumping over them. That is
   what was asked for — everything that leads to a goal, enough breakdowns to
   show why a tactic is failing, and none of the uneventful middle.

   THE SAFETY PROPERTY SURVIVES. The model decided everything before the first
   frame was drawn, so playback cannot influence a result. `tick` only walks
   through what is already recorded. `tests/emulate_guard.mjs` holds the same
   property one level down, between `picture.js` and `emulate.js`.

   WHAT IS DIFFERENT FROM THE SIMULATION, and visible to a player:
     - The match is decided when it starts. Pausing, changing tactics mid-match
       and resuming re-resolves the remainder, which is how a manager game
       should behave anyway: your instruction changes what happens next, not
       what already happened.
     - Only highlights are animated. The clock advances between them.
     - A possession is the atomic unit, so there is no ball-by-ball detail
       between the beats of a pattern. */

import { markQuarter } from './match-bars.js';
import {
  POS_ORDER, TACTICS, INSTRUCTIONS, clamp, mulberry32, positionRating,
  DEFAULT_TACTICS, tacticsKey, UNDERSTANDING_KEYS, tierFactor, isAvailable,
  familiarityOf, planHabit, instructionOutcome, traitHash, coachQuality, workloadOf, briefSuits, coachJudgement,
  playersPlayerScore, coachGaRole,
} from './content.js';
import { POSSESSIONS_PER_QUARTER } from './emulate.js';

/* `OPPOSITE` lives in `match.js` and `emptyLineup` in `career.js`, and this
   module imports from neither: the emulation branch shares the content tables
   with the simulation and nothing else, so the two can be worked on
   independently. Both are one line. */
const OPPOSITE = { GS: 'GK', GA: 'GD', WA: 'WD', C: 'C', WD: 'WA', GD: 'GA', GK: 'GS' };
const emptyLineup = () => Object.fromEntries(POS_ORDER.map((p) => [p, null]));
import { playMatch, notability } from './emulate.js';
import { playChainLive } from './chain-live.js';
import { K as CHAIN_K } from './chain.js';
import {
  buildPicture, selectHighlights, COURT, POST, toWorld, breakdownBibs, BLAME, SHOT_TICKS, passPlan,
} from './picture.js';

export const TICK = 0.1;
export const COURT_W = COURT.w;
export const COURT_L = COURT.l;
export const HOME_POST = { x: COURT.w / 2, y: COURT.l };
export const AWAY_POST = { x: COURT.w / 2, y: 0 };
export const CIRCLE_R = 4.9;

/* Seconds of match clock each quarter is worth, and how much of it a single
   animated highlight consumes. A quarter is 15 minutes and we show perhaps a
   dozen possessions of it, so the clock moves in jumps between them. */
const QUARTER_SECONDS = 15 * 60;

/* Tactic replays surviving the end-of-match prune, matching the simulation's
   own cap so the recap tab behaves the same. */
const MAX_TACTIC_KEPT = 10;
const MAX_PER_TACTIC = 2;
const INSTRUCTION_WEIGHT = { 1: 0.23, 2: 0.33, 3: 0.43 };

/* Where everyone stands when no picture is being drawn: at the whistle, and
   through the stretches of play the court skips over. `makeAgents` used to put
   all seven of a side on one spot, so the court opened with two piles of
   players rather than a netball team. */
const RESTING = {
  home: {
    GS: [7.6, 27.0], GA: [10.4, 24.8], WA: [4.8, 24.4], C: [7.6, 21.0],
    WD: [9.9, 10.4], GD: [5.4, 9.2], GK: [7.6, 6.4],
  },
  away: {
    GK: [7.9, 27.8], GD: [10.8, 25.4], WD: [5.3, 25.2], C: [7.9, 19.6],
    WA: [4.8, 8.4], GA: [10.2, 7.0], GS: [7.6, 4.2],
  },
};

/* How a moment reads in plain words on the recap screen. */
const MOMENT_LABEL = {
  fronted: 'a fronted shooter', one_on_one: 'a tight one-on-one',
  packed_circle: 'a packed circle', held_shooter: 'a held shooter',
  centre_pass: 'a centre pass', open: 'open court',
};

/* What an AI side knows. Every set play in the content tables, because an
   opposing coach has her own season behind her; how well she runs them comes
   from her familiarity, not from a shorter list. */
const AI_REPERTOIRE = Object.keys(TACTICS).filter((k) => TACTICS[k].scope === 'play');

function newSideStats() {
  return {
    shots: 0, goals: 0, passes: 0, passesComplete: 0, turnovers: 0, feeds: 0,
    intercepts: 0, rebounds: 0, penalties: 0,
    cp: 0, cpGoals: 0, gain: 0, gainGoals: 0,
  };
}

/* ---- BUILDING THE COURT OBJECTS ----------------------------------------- */

/* The UI draws whatever is in `m.home` and `m.away`: objects with `pos`,
   `x`, `y`, `isHome` and `player`. It does not care how they got there. */
function makeAgents(team, lineup, isHome, carried = {}, habits = {}, sharpness = {},
  instructions = {}) {
  const byId = new Map(team.players.map((p) => [p.id, p]));
  const out = [];
  for (const pos of POS_ORDER) {
    const id = lineup[pos];
    const player = id ? byId.get(id) : null;
    if (!player) continue;
    /* A habit and a brief belong to the BIB, not to the girl: whoever takes
       the bib inherits both, and is graded on her own understanding of them.
       The simulation did this and the manager's screens assume it. */
    const tactic = isHome ? (habits[pos] || null) : null;
    out.push({
      pos, isHome, player, tactic,
      tacticBase: tactic ? { [tactic]: bibQuality(player, tactic, sharpness) } : {},
      x: (RESTING[isHome ? 'home' : 'away'][pos] || [COURT.w / 2, COURT.l / 2])[0],
      y: (RESTING[isHome ? 'home' : 'away'][pos] || [COURT.w / 2, COURT.l / 2])[1],
      vx: 0, vy: 0, fatigue: carried[player.id] ?? 0,
      instruction: isHome ? (instructions[pos] || null) : null,
      /* How much a brief pulls on her play. A higher rung is a bigger ask and
         carries more weight, which is what makes the instruction ladder a real
         decision rather than a label. Same table as the simulation. */
      insWeight: INSTRUCTION_WEIGHT[
        INSTRUCTIONS[isHome ? instructions[pos] : null]?.tier] || 0.33,
      insTicks: 0, insOutcome: null,
    });
  }
  return out;
}

/* Each managed girl carries her trust in the coach onto the court (trust
   plan, phase 5). Without a map, nobody does, and the match is exactly what
   it was. */
function withTrust(agents, trust) {
  if (!trust) return agents;
  for (const a of agents) {
    const t = trust[a.player.id];
    if (typeof t === 'number' && Number.isFinite(t)) a.trust = Math.min(1, Math.max(0, t));
  }
  return agents;
}

/* How well this girl runs the habit her bib carries: what she has been taught,
   and how sharp the side is on it. */
function bibQuality(player, tacticId, sharpness) {
  const t = TACTICS[tacticId];
  const grasp = t ? tierFactor(player.understanding?.[t.teaches] ?? 0) : 0.4;
  const sharp = clamp((sharpness[tacticId] || 0) / 100, 0, 1);
  return clamp(0.40 + 0.30 * grasp + 0.30 * sharp, 0, 1);
}

/* The away side's seven, chosen the way the AI chooses them: best available
   for each bib, least-used first across quarters. */
/* `avail` arrives in two shapes: the club's own record (`{ status, ... }` per
   player, which is what the app passes) or a plain true/false map. The check
   used to be `avail[id] !== false`, which an object always passes, so an AI
   side picked injured and suspended girls against the manager. If too few are
   fit to make seven, anyone may play rather than leave a bib empty. */
function availableIn(avail, id) {
  if (!avail || avail[id] === undefined) return true;
  const a = avail[id];
  return typeof a === 'boolean' ? a : isAvailable(a);
}

export function aiLineup(team, avail, quartersPlayed) {
  const fit = team.players.filter((p) => availableIn(avail, p.id)).length;
  if (fit < POS_ORDER.length) avail = null;
  const lu = emptyLineup();
  const used = new Set();
  const played = quartersPlayed || {};
  for (const pos of POS_ORDER) {
    const best = team.players
      .filter((p) => !used.has(p.id) && availableIn(avail, p.id))
      .map((p) => ({ p, s: positionRating(p, pos) - (played[p.id] || 0) * 2.2 }))
      .sort((a, b) => b.s - a.s)[0];
    if (!best) continue;
    lu[pos] = best.p.id;
    used.add(best.p.id);
  }
  return lu;
}

/* The defending concepts are read from the girls who do the defending: the
   circle defenders and WD for fronting, those plus C for cover, the circle
   defenders for boxing out. Everything else, transition included, from all
   seven. */
const CONCEPT_UNIT = {
  denyFront: ['GK', 'GD', 'WD'],
  helpCover: ['GK', 'GD', 'WD', 'C'],
  reboundBox: ['GK', 'GD'],
};
function meanUnderstanding(team, lineup) {
  const byId = new Map(team.players.map((p) => [p.id, p]));
  const out = {};
  for (const k of UNDERSTANDING_KEYS) {
    let sum = 0, n = 0;
    for (const pos of CONCEPT_UNIT[k] || POS_ORDER) {
      const p = byId.get(lineup[pos]);
      if (!p) continue;
      sum += tierFactor(p.understanding?.[k] ?? 0); n++;
    }
    out[k] = n ? sum / n : 0.4;
  }
  return out;
}

/* The participation ledger the development system reads after the match: who
   played, in which bib, for how many quarters. The simulation accumulated this
   tick by tick; here it is written from the lineups, which is the same answer
   with less ceremony. */
function newParticipant(playerId) {
  return { playerId, quarters: 0, positions: {}, stats: {
    goals: 0, shots: 0, feeds: 0, assists: 0, passes: 0,
    intercepts: 0, turnovers: 0, rebounds: 0, penalties: 0,
    /* The defending half of a girl's match. `forced`: ball won when the girl
       she was marking threw it away or was caught holding it. `shotsFaced` and
       `goalsAgainst`: shots taken, and scored, by the shooter she marked. */
    forced: 0, shotsFaced: 0, goalsAgainst: 0,
    // Feeds into the circle by the girl she marked (a WD's WA, say).
    feedsAgainst: 0,
    /* Passes that were never thrown because she had her player covered, and
       how many of them were into the circle (chain-live.js `digest`). */
    denied: 0, deniedCircle: 0,
  }, instructions: {} };
}

/* FATIGUE, which the adapter has to carry because the model reads it and
   nothing else here would ever set it.

   A quarter on court costs a girl about a fifth of her reserve, less if her
   stamina is good and more in the centre of the court, where the running is; a quarter on the bench gives most of it back. Without this
   every player finished the match as fresh as she started, strength never fell,
   and a match produced 65 goals against a target band of 40 to 60.

   It also makes rotation matter, which is the point: the manager's central
   weekly decision is who sits, and it has to cost something to keep your best
   seven on for sixty minutes. */
const FATIGUE_PER_QUARTER = 0.30;
const RECOVERY_PER_QUARTER = 0.22;

/* What a quarter costs this girl, before any of it has been paid. Her bib
   sets how far she runs (workloadOf: a C covers the most court, a GS or GK
   the least), and her stamina how much the running takes out of her. The two
   multiply, so stamina counts for most in the centre. */
function quarterCost(a, quarter, m) {
  let base = FATIGUE_PER_QUARTER * workloadOf(a.pos) * (1.45 - 0.045 * (a.player.attr.stamina || 11));
  /* Team intent is running. Prioritising defence, the GA screens the centre
     third and works the double-lead back; prioritising attack, the WA makes
     explosive cuts and the GA leads constantly to hold her place in the
     circle. Weighted by the share of this quarter's possessions her side
     played with each priority (a computer side changes its mind). */
  if (m && m.engine !== 'emulate') {
    const sh = intentShare(m, a.isHome ? 'home' : 'away', quarter);
    if (a.pos === 'GA') base *= 1 + sh.defence * (SCREEN_WORK - 1);
    if (a.pos === 'GA' || a.pos === 'WA') base *= 1 + sh.attack * (HIGH_WORK - 1);
  }
  /* Told to go the moment her side wins it: the sprint up the court. */
  const briefs = m ? (a.isHome ? m.instructions : m.awayInstructions) : null;
  if (briefs && briefs[a.pos] === 'go_at_once' && m.engine !== 'emulate') base *= BREAK_WORK;
  /* The bad habit of fading late: the last quarter costs her more. */
  return quarter === 4 && (a.player.lapses || []).includes('fades_late') ? base * FADES_LATE : base;
}
const FADES_LATE = 1.5;
const SCREEN_WORK = 1.3;
const HIGH_WORK = 1.3;
const BREAK_WORK = 1.15;

/* The share of quarter `quarter`'s possessions (either side's ball) that
   `side` played with each priority. */
function intentShare(m, side, quarter) {
  let n = 0, attack = 0, defence = 0;
  for (const p of m.possessions) {
    if (p.quarter !== quarter) continue;
    n++;
    const e = p.intent && (p.side === side ? p.intent.atk : p.intent.def);
    if (e === 'attack') attack++;
    else if (e === 'defence') defence++;
  }
  return n ? { attack: attack / n, defence: defence / n } : { attack: 0, defence: 0 };
}

/* CONDITION, carried in from the week. A girl who arrives tired starts the
   match with some fatigue already in her legs, and a quarter on the bench
   cannot take her below most of it. Nothing below CONDITION_FRESH counts as
   tired. Read from each club's availability record when the match is made. */
const CONDITION_FRESH = 92;
const START_FATIGUE_MAX = 0.6;
const BENCH_FLOOR = 0.6;
export function startFatigue(condition) {
  if (typeof condition !== 'number') return 0;
  return clamp((CONDITION_FRESH - condition) / 100, 0, START_FATIGUE_MAX);
}

/* FATIGUE RISES WHILE SHE PLAYS, not in one step at the whistle.

   It used to be added only inside `applyLineup`, which runs at the quarter
   BREAK, so the pips sat at 0% for the whole of the first quarter and the
   manager had nothing to watch. Legs tire continuously, and the decision the
   pips exist to inform — who comes off — is made while the quarter is running.

   `fatigueIn` is where each girl started the quarter; the live value is that
   plus her share of the quarter's cost. */
function paceFatigue(m) {
  const frac = clamp((m.clock - (m.quarter - 1) * QUARTER_SECONDS) / QUARTER_SECONDS, 0, 1);
  for (const a of [...m.home, ...m.away]) {
    const base = m.fatigueIn[a.player.id] ?? 0;
    a.fatigue = clamp(base + quarterCost(a, m.quarter, m) * frac, 0, 1);
  }
}

/* At the whistle: bank what the quarter cost, and give the bench its rest. */
function settleFatigue(m) {
  const onCourt = new Set([...m.home, ...m.away].map((a) => a.player.id));
  for (const a of [...m.home, ...m.away]) {
    m.fatigueById[a.player.id] = clamp((m.fatigueIn[a.player.id] ?? 0) + quarterCost(a, m.quarter, m), 0, 1);
  }
  for (const id of Object.keys(m.fatigueById)) {
    if (onCourt.has(id)) continue;
    const floor = BENCH_FLOOR * ((m.startFatigue && m.startFatigue[id]) || 0);
    m.fatigueById[id] = clamp(Math.max(floor, m.fatigueById[id] - RECOVERY_PER_QUARTER), 0, 1);
  }
  m.fatigueIn = { ...m.fatigueById };
  /* `fatigueOf` looks here for anybody not on court, so a girl on the bench
     shows her real condition rather than a fresh 0%. */
  m.fatigueStore = { home: { ...m.fatigueById }, away: { ...m.fatigueById } };
}

/* Was the brief within reach, a stretch, or beyond her? The career layer
   reads the names `instructionOutcome` in content.js returns, so the adapter
   asks it rather than keeping its own copy. It used to grade with
   its own names (comfortable / floundering), which the career layer never
   read: a girl who had outgrown a brief learned nothing and was reported as
   floundering, and a brief at her own tier was paid as a stretch. */
function byIdOf(m, isHome) {
  const team = isHome ? m.homeTeam : m.awayTeam;
  return new Map(team.players.map((p) => [p.id, p]));
}

/* An AI coach's briefs (development plan G16). For each bib she weighs the
   briefs the girl can carry out or be stretched by (tier at most one above
   her understanding) by how well each suits her (briefSuits: it answers her
   weakness, or her opponent's strength). A stretch counts for less because
   it is only half carried out. Briefs teach nothing, so she does not give
   one to teach.

   How often she sees the right answer is her judgement (coachJudgement),
   which grows with her experience and never passes COACH_JUDGE_MAX. Seeing
   it, she gives the best suited brief, or none if nothing suits (no
   instruction is good for everybody). Missing it, she gives one of the
   briefs within the girl's reach, or none, without regard to whether it
   suits her: a plausible call, often the wrong one. Like the manager's, a
   brief belongs to the bib for the rest of the match. The choice is hashed
   from the team and the match seed, so it draws no random numbers.
   `oppTeam` and `oppLineup` let her read who each girl is up against. */
export const AI_SUIT_MIN = 0.2;
export function aiBriefsFor(team, lineup, seed = 0, oppTeam = null, oppLineup = null) {
  const judge = coachJudgement(team);
  const out = {};
  for (const pos of POS_ORDER) {
    const p = team.players.find((x) => x.id === lineup[pos]);
    if (!p) continue;
    const oppId = oppLineup?.[OPPOSITE[pos]];
    const opp = oppId && oppTeam ? oppTeam.players.find((x) => x.id === oppId) : null;
    const ctx = {
      mates: Object.fromEntries(POS_ORDER.map((b) => [b, team.players.find((x) => x.id === lineup[b])]).filter(([, x]) => x)),
      opps: oppTeam && oppLineup ? Object.fromEntries(POS_ORDER.map((b) => [b, oppTeam.players.find((x) => x.id === oppLineup[b])]).filter(([, x]) => x)) : null,
    };
    const reach = Object.keys(INSTRUCTIONS).filter((key) => {
      const ins = INSTRUCTIONS[key];
      return ins.forPos && ins.forPos.includes(pos) && ins.tier <= (p.understanding?.[ins.needs] ?? 0) + 1;
    });
    if (traitHash(`${team.name}:${seed}:${pos}`, 'brief') >= judge) {
      const pickFrom = [null, ...reach];
      const k = pickFrom[Math.floor(traitHash(`${team.name}:${seed}:${pos}`, 'whim') * pickFrom.length)];
      if (k) out[pos] = k;
      continue;
    }
    let best = null;
    for (const key of reach) {
      const ins = INSTRUCTIONS[key];
      const have = p.understanding?.[ins.needs] ?? 0;
      const suits = briefSuits(key, p, pos, opp, ctx);
      if (suits < AI_SUIT_MIN) continue;
      const score = Math.min(suits, 1.5) * (ins.tier <= have ? 1 : 0.5);
      if (!best || score > best.score) best = { key, score };
    }
    if (best) out[pos] = best.key;
  }
  return out;
}

function instructionOutcomeFor(m, byId, playerId, brief) {
  const player = byId.get(playerId);
  if (!player || !INSTRUCTIONS[brief]) return null;
  return instructionOutcome(player, brief);
}

function creditQuarter(m, isHome, lineup) {
  const side = isHome ? 'home' : 'away';
  /* Who started each quarter for the managed side, in order, for the
     check-ins (who was taken off, brought on or moved bibs) and for how a
     girl's personality grows (career.js, personalityWeek). Recorded only. */
  if (isHome) {
    const prev = m.quarterLineups || [];
    m.quarterLineups = [...prev, { q: prev.length + 1, lineup: { ...lineup } }];
    /* How many girls on court carry an instruction from the sideline this
       quarter: each one is the coach working the plan through her, and adds
       to what the match teaches the side about it (endQuarter). */
    m.quarterBriefs = POS_ORDER.filter((pos) => lineup[pos] && (m.instructions || {})[pos]).length;
  }
  for (const pos of POS_ORDER) {
    const id = lineup[pos];
    if (!id) continue;
    let e = m.participation[side][id];
    if (!e) { e = newParticipant(id); m.participation[side][id] = e; }
    e.quarters += 1;
    e.positions[pos] = (e.positions[pos] || 0) + 1;
    /* The briefs she carried, a quarter at a time, for the match record and
       the news (a brief beyond her is reported). Briefs teach nothing: match
       experience does (applyMatchExperience in career.js). */
    const brief = isHome ? (m.instructions || {})[pos] : (m.awayInstructions || {})[pos];
    if (brief) {
      let use = e.instructions[brief];
      if (!use) {
        use = { key: brief, outcome: null, ticks: 0, quarters: 0, positions: {} };
        e.instructions[brief] = use;
      }
      use.ticks += QUARTER_SECONDS * 10;
      use.quarters += 1;
      use.positions[pos] = (use.positions[pos] || 0) + 1;
      use.outcome = use.outcome || instructionOutcomeFor(m, byIdOf(m, isHome), id, brief);
    }
    if (isHome) m.quartersPlayed[id] = (m.quartersPlayed[id] || 0) + 1;
    else m.awayQuartersPlayed[id] = (m.awayQuartersPlayed[id] || 0) + 1;
  }
}

/* How the commentary names a bad habit that cost something. */
const ATTACK_LAPSE_LINE = {
  flat_pass: (n, w) => `${n} throws into traffic${w ? ` — ${w} picks it off` : ''}`,
  ball_lead: (n, w) => `${n} runs at the passer instead of into space${w ? ` — ${w} reads it` : ''}`,
  panics: (n) => `${n} panics on the count and throws it away`,
  no_clear: (n) => `${n} stands still after passing and the space closes — held ball`,
  drifts: (n) => `${n} has drifted out of position and the move breaks down`,
};
const DEFENCE_LAPSE_LINE = {
  loses_mark: 'lost her mark',
  ball_watch: 'was watching the ball, not her player',
  drifts: 'had drifted out of position',
  slow_recover: 'was slow getting back',
  stops_watching: 'switched off at the turnover',
};

/* ---- RESOLVING ---------------------------------------------------------- */

/* Play out the remainder of the match from the current quarter, with whatever
   tactics and lineup are in force right now. Called on creation and again
   whenever the manager changes something, so an instruction affects what
   happens next and never what already happened. */
/* The sideline's emphasis rides on the plan object but is not part of the
   plan: changing it is no change of plan, so it costs no confusion. */
export function emphasisOf(t) {
  return t && (t.emphasis === 'attack' || t.emphasis === 'defence') ? t.emphasis : null;
}

function resolveRest(m) {
  const homeU = meanUnderstanding(m.homeTeam, m.homeLineup);
  const awayU = meanUnderstanding(m.awayTeam, m.awayLineup);
  const onCourt = (agents) => Object.fromEntries(
    agents.map((a) => [a.pos, a.trust != null ? { player: a.player, fatigue: a.fatigue, trust: a.trust }
      : { player: a.player, fatigue: a.fatigue }]),
  );
  const trusting = m.home.filter((a) => a.trust != null);
  const homeTrust = trusting.length ? trusting.reduce((t, a) => t + a.trust, 0) / trusting.length : null;
  /* What has already been played stays played. */
  const keep = m.possessions.filter((p) => p.quarter < m.quarter || p.credited);
  const play = m.engine === 'emulate' ? playMatch : playChainLive;
  const full = play({
    seed: (m.seed + m.resolveCount * 7919) >>> 0,
    home: { onCourt: onCourt(m.home) },
    away: { onCourt: onCourt(m.away) },
    homeRepertoire: m.homePlays, awayRepertoire: m.awayPlays,
    homeSharpness: m.homeSharpness, awaySharpness: m.awaySharpness,
    homeFamiliarity: m.homeFamiliarity, awayFamiliarity: m.awayFamiliarity,
    homeUnderstanding: homeU, awayUnderstanding: awayU,
    homeHabits: m.homeHabits, awayHabits: null,
    homeTeamTactics: m.homeTeamTactics, awayTeamTactics: null,
    homePlan: m.tactics, awayPlan: m.awayTactics,
    homeHabit: m.homeHabit || 0, awayHabit: m.awayHabit || 0,
    homeShock: m.shock && m.shock.home, awayShock: m.shock && m.shock.away,
    homeTrust,
    /* A side the computer runs picks its own priority from the score and the
       clock, possession by possession (chain-live.js's aiIntent). */
    homeEmphasis: m.engine !== 'emulate' && m.homeIsAI ? 'auto' : emphasisOf(m.tactics),
    awayEmphasis: m.engine === 'emulate' ? null : m.awayPriority ? emphasisOf({ emphasis: m.awayPriority }) : 'auto',
    /* Each girl's brief. Only the chain plays them out pass by pass. */
    homeInstructions: m.instructions || {}, awayInstructions: m.awayInstructions || {},
    /* The chain starts the re-roll from the real score; emulate ignores it. */
    past: m.engine === 'emulate' ? undefined : keep,
    untilQuarter: m.headless ? m.quarter : undefined,
    fromQuarter: m.quarter,
    /* The managed side is always `home` in this object, so the side playing
       on its own court is `away` when she has travelled. */
    venue: m.managedVenue === 'away' ? 'away' : 'home',
  });
  m.resolveCount++;
  /* Keep what has already been played and take the rest from the new roll.

     "Already played" includes possessions of THIS quarter that have been
     credited. A tactics change mid-quarter used to throw those away and
     replace them with a fresh, uncredited roll, so their goals were counted a
     second time when the new ones were played. */
  const doneNow = keep.filter((p) => p.quarter === m.quarter).length;
  const nowRest = full.possessions.filter((p) => p.quarter === m.quarter).slice(doneNow);
  const later = full.possessions.filter((p) => p.quarter > m.quarter);
  m.possessions = [...keep, ...nowRest, ...later].map((p, i) => ({ ...p, index: i }));
  /* A headless match is never watched, so it needs no pictures. */
  if (m.headless) { m.timeline = []; return; }
  buildTimeline(m);
}

/* ---- THE TIMELINE ------------------------------------------------------- */

/* What the viewer actually sees: an ordered list of segments. A `play` segment
   is an animated highlight with its own keyframes; a `skip` segment is the
   uneventful stretch between them, which costs clock and nothing else. */
function buildTimeline(m) {
  const shown = new Set(
    selectHighlights({ possessions: m.possessions }, { side: 'home', maxBreakdowns: m.maxBreakdowns })
      .map((p) => p.index),
  );
  /* Away goals are worth seeing too — a manager needs to know how she is being
     scored against — but only the goals, never the away breakdowns. */
  for (const p of m.possessions) {
    if (p.side === 'away' && p.outcome === 'goal' && m.showAwayGoals) shown.add(p.index);
  }
  m.possessions
    .filter((p) => p.side === 'away' && p.outcome !== 'goal'
      && (p.outcome === 'miss' || p.turnoverKind === 'intercept'))
    .sort((a, b) => (b.notability || 0) - (a.notability || 0))
    .slice(0, m.maxAwayStops ?? 4)
    .forEach((p) => shown.add(p.index));

  /* A skip never spans a quarter break. It used to: one skip could hold the
     end of one quarter and the start of the next, and `quarter: 4` was
     stamped on the trailing one whatever quarter it belonged to. */
  const segs = [];
  let pending = 0;
  let pendingQ = null;
  const flush = () => {
    if (pending) segs.push({ kind: 'skip', possessions: pending, quarter: pendingQ });
    pending = 0;
  };
  for (const p of m.possessions) {
    if (p.quarter < m.quarter || p.credited) continue;
    if (pending && p.quarter !== pendingQ) flush();
    if (!shown.has(p.index)) { pending++; pendingQ = p.quarter; continue; }
    flush();
    segs.push({ kind: 'play', p, picture: buildPicture(p, { seed: m.seed }), quarter: p.quarter });
  }
  flush();
  m.timeline = segs;
  m.segIndex = 0;
  m.segTick = 0;
}

/* ---- WRITING A FRAME ---------------------------------------------------- */

/* A picture frame in court coordinates, split by side. A picture is drawn with
   the side in possession attacking UP the court; an away possession is the
   same picture turned half a turn, so their goals go in at the bottom post. */
function placeFrame(f, attSide) {
  const defSide = attSide === 'home' ? 'away' : 'home';
  const out = { home: {}, away: {}, ball: toWorld(f.ball, attSide), holder: null, flight: null };
  for (const pos of Object.keys(f.att)) out[attSide][pos] = toWorld(f.att[pos], attSide);
  for (const pos of Object.keys(f.def)) out[defSide][pos] = toWorld(f.def[pos], attSide);
  const ref = (k) => {
    if (!k) return null;
    const [team, pos] = k.split(':');
    return { side: team === 'att' ? attSide : defSide, pos };
  };
  out.holder = ref(f.holder);
  if (f.flight) out.flight = { from: ref(f.flight.from), to: ref(f.flight.to) };
  return out;
}

const BLEND_TICKS = 5;
const ease = (u) => u * u * (3 - 2 * u);

/* "[att GS]" in a caption becomes "our GS" or "their GS". */
function cueText(m, text, attSide) {
  const defSide = attSide === 'home' ? 'away' : 'home';
  const mine = m.managedSide || 'home';
  const s = text.replace(/\[(att|def) (\w+)\]/g, (_, team, pos) => {
    const side = team === 'att' ? attSide : defSide;
    return `${side === mine ? 'our' : 'their'} ${pos}`;
  });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/* Put the girls where the picture says, and the ball where the beats say.
   Nothing here decides anything; it reads keyframes and writes positions. */
function paintFrame(m, seg) {
  const pic = seg.picture;
  const f = pic.frames[Math.min(m.segTick, pic.frames.length - 1)];
  if (!f) return;
  const attSide = seg.p.side;
  const placed = placeFrame(f, attSide);
  const squadOf = (side) => (side === 'home' ? m.home : m.away);
  const agentOf = (r) => (r ? squadOf(r.side).find((a) => a.pos === r.pos) || null : null);

  /* The first few ticks blend from wherever everyone was, so a new highlight
     does not open with fourteen players teleporting into place. */
  if (m.segTick === 0) {
    m.blendFrom = {};
    for (const a of [...m.home, ...m.away]) m.blendFrom[`${a.isHome ? 'home' : 'away'}:${a.pos}`] = [a.x, a.y];
  }
  const u = m.segTick < BLEND_TICKS ? ease((m.segTick + 1) / BLEND_TICKS) : 1;
  for (const side of ['home', 'away']) {
    for (const a of squadOf(side)) {
      const q = placed[side][a.pos];
      if (!q) continue;
      const from = (m.blendFrom && m.blendFrom[`${side}:${a.pos}`]) || q;
      a.x = from[0] + (q[0] - from[0]) * u;
      a.y = from[1] + (q[1] - from[1]) * u;
    }
  }

  /* The ball: with its holder, or travelling between two players. */
  m.ballCarrier = agentOf(placed.holder);
  m.ball = m.ballCarrier && !placed.flight
    ? { x: m.ballCarrier.x, y: m.ballCarrier.y }
    : placed.ball ? { x: placed.ball[0], y: placed.ball[1] } : { x: COURT.w / 2, y: COURT.l / 2 };
  if (placed.flight) {
    const thrower = agentOf(placed.flight.from);
    const receiver = agentOf(placed.flight.to);
    m.flight = thrower && receiver ? { thrower, receiver, x: m.ball.x, y: m.ball.y } : null;
  } else m.flight = null;

  /* A caption for what is happening: the play being run, the pass, the
     interception, the whistle. `CourtSVG` needs a few lines to draw it. */
  let cue = null;
  for (const e of pic.events) if (e.cue && e.t <= m.segTick) cue = e;
  m.cue = cue ? {
    text: cueText(m, cue.cue, attSide),
    kind: cue.kind,
    play: pic.label,
    attacking: attSide,
    fresh: m.segTick - cue.t < 3,
  } : null;

  /* THE SHOT AND THE CELEBRATION must match the shapes `CourtSVG` reads:
     `shotFlight.from.x` and `celebration.at.x` directly. A flight without
     `from` once took the whole app to a white screen. */
  const shot = pic.events.find((e) => e.kind === 'shot');
  const post = attSide === 'home' ? { x: COURT.w / 2, y: COURT.l } : { x: COURT.w / 2, y: 0 };
  if (shot && m.segTick >= shot.t && (shot.made || m.segTick <= shot.t + SHOT_TICKS + 3)) {
    const sh = squadOf(attSide).find((a) => a.pos === shot.pos) || squadOf(attSide)[0];
    const from = placeFrame(pic.frames[shot.t], attSide)[attSide][shot.pos] || [sh.x, sh.y];
    const to = toWorld(shot.target, attSide);
    m.shotFlight = {
      t: Math.min((m.segTick - shot.t) * TICK, 0.85), dur: 0.85,
      from: { x: from[0], y: from[1] },
      to: { x: to[0], y: to[1] },
      scored: !!shot.made,
      shooter: sh,
      x: m.ball.x, y: m.ball.y,
    };
  } else m.shotFlight = null;

  if (shot && shot.made && m.segTick >= shot.t + SHOT_TICKS) {
    if (!m.celebration) {
      const sh = squadOf(attSide).find((a) => a.pos === shot.pos) || squadOf(attSide)[0];
      /* The banner prints the scoreline AS IT WAS when the ball went in. The
         possession is credited when the picture finishes, so count it in. */
      const score = { ...m.score };
      score[attSide] += 1;
      m.celebration = {
        t: 0, dur: 2.6,
        isHome: attSide === 'home',
        scorer: sh.player.name,
        pos: sh.pos,
        at: { ...post },
        score,
      };
    }
    m.celebration.t = Math.min((m.segTick - shot.t - SHOT_TICKS) * TICK, m.celebration.dur);
  } else m.celebration = null;
}

/* ---- THE PUBLIC INTERFACE ----------------------------------------------- */

/* WHICH ENGINE PLAYS THE MATCH. 'chain' is the pass-chain state machine
   (chain.js, through chain-live.js): every pass, catch and choice played
   out. 'emulate' is the possession emulation (emulate.js) the game shipped
   with. A match keeps the engine it started with; `setMatchEngine` sets the
   default for matches created after it, the AI's fixtures included. */
export const MATCH_ENGINES = ['chain', 'emulate'];
let DEFAULT_ENGINE = 'chain';
export function setMatchEngine(engine) {
  if (MATCH_ENGINES.includes(engine)) DEFAULT_ENGINE = engine;
  return DEFAULT_ENGINE;
}
export const matchEngine = () => DEFAULT_ENGINE;

/* A computer's side sets out with its GA in the role that suits the seven it
   starts with, for the whole match, unless its plan already names one. Only
   the pass chain plays roles out. */
function withGaRole(plan, team, lineup, engine) {
  if (engine === 'emulate' || plan.gaRole) return plan;
  const wears = (bib) => team.players.find((p) => p.id === lineup[bib]);
  return { ...plan, gaRole: coachGaRole({ GS: wears('GS'), GA: wears('GA'), WA: wears('WA') }) };
}

export function createMatch(managedTeam, opponentTeam, tactics, seed, managedLineup,
  instructions, opponentAvail, opts) {
  const o = opts || {};
  const pb = o.playbook || {};
  const awayLu = aiLineup(opponentTeam, opponentAvail, null);
  const engine = MATCH_ENGINES.includes(o.engine) ? o.engine : DEFAULT_ENGINE;
  const plan = o.homeIsAI ? withGaRole(tactics || DEFAULT_TACTICS, managedTeam, managedLineup, engine) : tactics || DEFAULT_TACTICS;
  const awayPlan = withGaRole(o.opponentTactics || o.awayTactics || DEFAULT_TACTICS, opponentTeam, awayLu, engine);

  const m = {
    engine,
    seed: seed >>> 0,
    rng: mulberry32(seed >>> 0),
    resolveCount: 0,
    homeTeam: managedTeam, awayTeam: opponentTeam,
    homeLineup: managedLineup, awayLineup: awayLu,
    homeAvail: null, awayAvail: opponentAvail,
    tactics: plan, awayTactics: awayPlan,
    instructions: instructions || {},
    /* The opponent's briefs, set by its coach (aiBriefsFor), for learning. */
    awayInstructions: o.opponentInstructions || aiBriefsFor(opponentTeam, awayLu, seed >>> 0, managedTeam, managedLineup),
    homeHabits: pb.player || {},
    /* Each managed girl's trust in the coach (career.js, trustOnCourt): a
       plain map of id to 0..1. Absent for AI clubs: they play at neutral. */
    trust: o.trust || null,
    homeTeamTactics: pb.team || [],
    homePlays: pb.plays || [],
    homeSharpness: pb.sharpness || {},
    /* THE OPPONENT GETS A PLAYBOOK TOO, and in this engine she must.

       Under the simulation, familiarity was a global multiplier on ability, so
       an opponent who had drilled her plan was better at netball whether or not
       she ever called a pattern. Here familiarity acts only through SELECTION —
       picking the tactic the moment wants — and selection needs a repertoire to
       pick from. An opponent with an empty one can never convert her drilling
       into anything, so the managed side collects a free tactical edge every
       week.

       Measured before this was added: an equal-strength opponent lost by 9.3
       goals on average, purely because only one side could call a play. With
       it, the margin comes from the two sides' actual preparation.

       She gets the same five patterns at a sharpness equal to her familiarity,
       which is the simplest honest reading of "this side has drilled its
       plan". */
    awayPlays: AI_REPERTOIRE,
    awaySharpness: {},
    homeFamiliarity: familiarityFraction(o.managedFamiliarity || o.homeFamiliarity, plan),
    awayFamiliarity: familiarityFraction(o.opponentFamiliarity || o.awayFamiliarity, awayPlan),
    /* Each side's whole familiarity map and its habit (how well it knows the
       plan it knows best), so a change of plan can be judged against both. */
    homeFamiliarityMap: o.managedFamiliarity || o.homeFamiliarity || null,
    homeHabit: habitFraction(o.managedFamiliarity || o.homeFamiliarity),
    awayHabit: habitFraction(o.opponentFamiliarity || o.awayFamiliarity),
    /* A change of plan during the match: { from, amount, span } over the
       match's possession index, read by the model as fading confusion. */
    shock: { home: null, away: null },
    /* Quarters played in each plan, by key, for the familiarity a match
       gives back afterwards. */
    planQuarters: {},
    home: [], away: [],
    ball: { x: COURT.w / 2, y: COURT.l / 2 },
    ballCarrier: null, flight: null, shotFlight: null, celebration: null,
    score: { home: 0, away: 0 },
    /* The numbers netball people follow. `cp` / `cpGoals` are centre passes
       and the goals scored from them; `gain` / `gainGoals` the same for ball
       won back. `intercepts` and `rebounds` are balls this side WON; together
       they are its gains. `penalties` are infringements it CONCEDED. */
    stats: {
      home: newSideStats(),
      away: newSideStats(),
      turnoverPoints: [],
    },
    /* The current scoring run, for "four in a row" in the commentary. */
    run: { side: null, n: 0 },
    awards: null,
    participation: { home: {}, away: {} },
    /* Penalties against individual girls. Repeat offenders risk suspension,
       which the weekly lifecycle reads, so a turnover that is an INFRINGEMENT
       has to land on somebody rather than just on the team. */
    infringements: { home: {}, away: {} },
    infringementKinds: { home: {}, away: {} },
    fatigueById: {}, fatigueIn: {}, startFatigue: {},
    fatigueStore: { home: {}, away: {} },
    quartersPlayed: {}, awayQuartersPlayed: {},
    clock: 0, quarter: 1, finished: false, awaitingLineup: false,
    lastCentre: 'away', phase: 'open',
    /* Which side the manager is, and where the fixture is played. The league
       table and the recap both read these, and leaving them unset reversed
       away results. */
    managedSide: 'home',
    managedVenue: o.managedVenue === 'away' ? 'away' : 'home',
    leagueWeek: o.leagueWeek, leagueSeasonNo: o.leagueSeasonNo,
    events: [], moments: [],
    possessions: [], timeline: [], segIndex: 0, segTick: 0,
    tacticMoments: {},
    maxBreakdowns: 6, showAwayGoals: true,
    /* The other half of defending: a few of their possessions that OUR
       defence ended, by interception or by forcing a miss. Without these the
       manager never saw her own defenders win a ball. */
    maxAwayStops: 4,
    cue: null, segSecs: 0, segDt: 0, blendFrom: null,
    headless: !!o.headless,
    homeIsAI: !!o.homeIsAI,
    awayPriority: o.awayPriority || null,
    /* What each side wears, decided before the whistle with any clash
       resolved: { home: {primary, secondary}, away: {...} }, where `home` is
       the manager's side as everywhere in this object. Display only. */
    kits: o.kits || null,
  };

  /* The opponent's playbook: its own, if the career gives one (each AI club
     learns its set plays over time); otherwise every set play at a sharpness
     equal to its familiarity, as before. */
  const opb = o.opponentPlaybook;
  if (opb && Array.isArray(opb.plays)) {
    m.awayPlays = opb.plays;
    m.awaySharpness = { ...(opb.sharpness || {}) };
  } else {
    const awayLevel = Math.round(m.awayFamiliarity * 100);
    m.awaySharpness = Object.fromEntries(AI_REPERTOIRE.map((k) => [k, awayLevel]));
  }

  /* Condition from the week: both squads start the match as tired as they
     arrived. */
  for (const [team, avail] of [[managedTeam, o.managedAvail], [opponentTeam, opponentAvail]]) {
    for (const p of team.players) {
      const av = avail && avail[p.id];
      const f0 = startFatigue(av && typeof av === 'object' ? av.condition : undefined);
      if (f0 > 0) { m.startFatigue[p.id] = f0; m.fatigueById[p.id] = f0; m.fatigueIn[p.id] = f0; }
    }
  }
  m.fatigueStore = { home: { ...m.fatigueById }, away: { ...m.fatigueById } };
  m.home = withTrust(makeAgents(managedTeam, managedLineup, true, m.fatigueById,
    m.homeHabits, m.homeSharpness, m.instructions), m.trust);
  m.away = makeAgents(opponentTeam, awayLu, false, m.fatigueById);
  creditQuarter(m, true, managedLineup);
  creditQuarter(m, false, awayLu);
  resolveRest(m);
  startQuarter(m);
  /* Match day news: whoever in either seven arrived less recovered than
     expected, and why (rollAvailability in career.js sets av.arrival). */
  for (const [avail, lineup, side] of [[o.managedAvail, managedLineup, 'home'], [opponentAvail, awayLu, 'away']]) {
    const team = side === 'home' ? managedTeam : opponentTeam;
    for (const pos of POS_ORDER) {
      const pl = team.players.find((x) => x.id === (lineup || {})[pos]);
      const arr = pl && avail && avail[pl.id] && avail[pl.id].arrival;
      if (arr) ritual(m, `Team news: ${pl.name} (${pos}) ${arr.text}.`, 'arrival', side);
    }
  }
  return m;
}

/* Familiarity arrives as a map keyed by plan, scored 0-100. The model wants
   0..1 for the plan actually being used. */
function familiarityFraction(map, plan) {
  if (!map) return 0.5;
  /* The same reading the screens use, partial credit included. This used to
     look up the exact key only and call anything else 0.5, so a brand-new
     plan played in the match as half-drilled while the Line-up tab showed
     it far lower. */
  return clamp(familiarityOf(map, plan) / 100, 0, 1);
}

function habitFraction(map) {
  return map ? clamp(planHabit(map) / 100, 0, 1) : 0;
}

export function centrePass(m) {
  m.phase = 'centre';
  const c = m.home.find((a) => a.pos === 'C');
  if (c) { m.ballCarrier = c; m.ball = { x: c.x, y: c.y }; }
}

export function applyLineup(m, lineup, instructions) {
  m.homeLineup = lineup;
  m.instructions = instructions || m.instructions;
  m.home = withTrust(makeAgents(m.homeTeam, lineup, true, m.fatigueById,
    m.homeHabits, m.homeSharpness, m.instructions), m.trust);
  m.awayLineup = aiLineup(m.awayTeam, m.awayAvail, m.awayQuartersPlayed);
  m.away = makeAgents(m.awayTeam, m.awayLineup, false, m.fatigueById);
  creditQuarter(m, true, lineup);
  creditQuarter(m, false, m.awayLineup);
  m.awaitingLineup = false;
  /* A new seven changes what happens next, so the rest is re-rolled. */
  resolveRest(m);
  startQuarter(m);
}

/* A CHANGE OF PLAN DURING THE MATCH.

   The new plan is read at whatever familiarity the side has with it, and the
   change itself costs a spell of confusion: bigger the stronger the side's
   habit and the less it knows the new plan, and longer the less it knows it.
   An inexperienced side has little habit to unlearn, so a change barely
   registers; a drilled side switching to something it has never practised is
   at sixes and sevens for most of a quarter. Changing back to a plan it knows
   well settles in a few possessions.

   Returns what the Line-up tab tells the manager: how bad, and roughly how
   long, in seconds of match time. */
const SHOCK_MAX = 4;            // in units of confusion, at full habit and a wholly new plan
const SHOCK_SPAN_MIN = 6;       // possessions (both sides) to settle a plan they know well
const SHOCK_SPAN_MAX = 30;      // ...and one they have never practised
export function changeTactics(m, next) {
  const before = m.tactics;
  const changed = tacticsKey(before) !== tacticsKey(next);
  m.tactics = next;
  if (!changed) { resolveRest(m); return { changed: false }; }
  const fam = familiarityFraction(m.homeFamiliarityMap, next);
  m.homeFamiliarity = fam;
  const habit = m.homeHabit || 0;
  const amount = SHOCK_MAX * habit * (1 - fam);
  const span = Math.round(SHOCK_SPAN_MIN + (SHOCK_SPAN_MAX - SHOCK_SPAN_MIN) * (1 - fam));
  const done = m.possessions.filter((p) => p.quarter < m.quarter || p.credited).length;
  m.shock = { ...(m.shock || {}), home: { from: done, amount, span } };
  resolveRest(m);
  const quarterSecs = QUARTER_SECONDS / (POSSESSIONS_PER_QUARTER * 2);
  return {
    changed: true,
    severity: habit < 0.35 ? 'raw' : amount >= 0.6 ? 'heavy' : amount >= 0.25 ? 'some' : 'well',
    settle: Math.round((span * quarterSecs) / 10) * 10,
    familiarity: Math.round(fam * 100),
  };
}

/* AN AI-v-AI FIXTURE, played by the same engine as the manager's match.

   These used to be a one-line formula on squad ratings, scoring about 34 a
   side when the manager's matches scored about 20, and every AI girl's season
   numbers were then invented from the scoreline. So the league's goal
   difference, the Golden Hand and every award race compared the manager's
   real numbers with made-up ones.

   Now both clubs pick their seven the way an AI coach does, rotate at every
   break on quarters played, call the plays they know at the familiarity they
   have drilled, tire, and play at home or away. Nothing is drawn: no pictures
   are built and no clock is run, so a fixture takes a few milliseconds. The
   result is a match object with the same participation ledger the manager's
   match has, so season statistics, development and suspensions read it in
   exactly the same way. */
/* An AI club's set plays as the match wants them, or null if it has no
   playbook of its own (a league made before playbooks were kept). */
export function clubPlaybook(club) {
  const pb = club && club.aiPlaybook;
  if (!pb || !pb.plays) return null;
  return { plays: Object.keys(pb.plays), sharpness: { ...pb.plays } };
}

/* `opts.homePriority` plays the home side as a manager would: a fixed
   priority ('balanced', 'attack' or 'defence') all match, not the computer's
   reading of the score; `opts.awayPriority` the same for the away side. For
   measuring what a priority is worth against each other one. */
export function playAIMatch(homeClub, awayClub, seed, opts = {}) {
  const plan = (c) => (c === homeClub && opts.homePriority
    ? { ...(c.tactics || DEFAULT_TACTICS), emphasis: opts.homePriority }
    : c.tactics || DEFAULT_TACTICS);
  const fam = familiarityFraction(homeClub.familiarity, plan(homeClub));
  const level = Math.round(fam * 100);
  const homePb = clubPlaybook(homeClub);
  const lineup = aiLineup(homeClub.team, homeClub.avail, null);
  const briefs = aiBriefsFor(homeClub.team, lineup, seed >>> 0, awayClub.team, aiLineup(awayClub.team, awayClub.avail, null));
  const m = createMatch(homeClub.team, awayClub.team, plan(homeClub), seed, lineup, briefs,
    awayClub.avail, {
      headless: true,
      homeIsAI: !opts.homePriority,
      awayPriority: opts.awayPriority,
      managedVenue: 'home',
      managedAvail: homeClub.avail,
      managedFamiliarity: homeClub.familiarity,
      opponentFamiliarity: awayClub.familiarity,
      opponentTactics: plan(awayClub),
      opponentPlaybook: clubPlaybook(awayClub),
      playbook: homePb
        ? { plays: homePb.plays, team: [], player: {}, sharpness: homePb.sharpness }
        : {
          plays: AI_REPERTOIRE, team: [], player: {},
          sharpness: Object.fromEntries(AI_REPERTOIRE.map((k) => [k, level])),
        },
    });
  m.homeAvail = homeClub.avail;
  while (!m.finished) {
    endQuarter(m);
    if (m.awaitingLineup) applyLineup(m, aiLineup(homeClub.team, homeClub.avail, m.quartersPlayed), briefs);
  }
  return m;
}

/* THE CLOCK. Under the pass chain each possession carries its own time
   (`clockAt`, seconds into the quarter where it starts, and `secs`, its
   restart and its play: chain-live.js), so the clock shows when things really
   happened and the quarter ends at the hooter. The older engine plays a fixed
   number of possessions, and for it:

   Each quarter's 15 minutes are shared out over the possessions
   still to be played in it, so the clock reaches the hooter exactly when the
   quarter's last possession does. It used to tick a flat 8 s per skipped
   possession and 0.6 s per animated frame, which ran out of possessions long
   before the hooter: the next quarter's highlights then played (and were
   credited) under this quarter's clock, and were credited again after the
   break re-rolled them. A highlight now takes one possession's share of the
   clock, a realistic 15 seconds or so. */
function secsPerPossession(m) {
  const left = m.possessions.filter((p) => p.quarter === m.quarter && !p.credited).length;
  const remaining = Math.max(0, m.quarter * QUARTER_SECONDS - m.clock);
  return left ? remaining / left : 0;
}

/* Seconds this possession takes on the clock. */
function possessionSecs(m, p) {
  return p && p.secs != null ? p.secs : secsPerPossession(m);
}

/* Under the chain, set the clock to where this possession ends. */
function clockTo(m, p) {
  if (p && p.clockAt != null) m.clock = Math.min((p.quarter - 1) * QUARTER_SECONDS + p.clockAt + p.secs, p.quarter * QUARTER_SECONDS);
}

function advanceClock(m, dt) {
  m.clock = Math.min(m.clock + dt, m.quarter * QUARTER_SECONDS);
}

/* One frame. Advances the playback, never the result. */
export function tick(m) {
  if (m.finished || m.awaitingLineup) return;

  const seg = m.timeline[m.segIndex];
  /* The quarter ends when its possessions do, not when a clock that was never
     tied to them happens to pass 15 minutes. */
  if (!seg || seg.quarter > m.quarter) { endQuarter(m); return; }

  if (seg.kind === 'skip') {
    /* Uneventful play: credit the clock and the stat line, draw nothing. */
    const share = secsPerPossession(m);
    let dt = 0, last = null;
    for (let i = 0; i < seg.possessions; i++) {
      last = nextUnshown(m);
      dt += last && last.secs != null ? last.secs : share;
      creditPossession(m, last);
    }
    m.shotFlight = null; m.celebration = null; m.flight = null; m.cue = null;
    /* Back to a resting shape only if nothing is about to be drawn; otherwise
       the next highlight blends everyone from where they are. */
    const next = m.timeline[m.segIndex + 1];
    if (!next || next.kind !== 'play' || next.quarter !== m.quarter) {
      for (const a of m.home) { const p = RESTING.home[a.pos]; if (p) { a.x = p[0]; a.y = p[1]; } }
      for (const a of m.away) { const p = RESTING.away[a.pos]; if (p) { a.x = p[0]; a.y = p[1]; } }
      const c0 = m.home.find((a) => a.pos === 'C');
      if (c0) { m.ballCarrier = c0; m.ball = { x: c0.x, y: c0.y }; }
    }
    advanceClock(m, dt);
    clockTo(m, last);
    paceFatigue(m);
    m.segIndex++;
    m.segTick = 0;
    return;
  }

  if (m.segTick === 0) {
    m.segSecs = possessionSecs(m, seg.p);
    m.segDt = m.segSecs / (seg.picture.duration + 1);
  }
  paintFrame(m, seg);
  advanceClock(m, m.segDt);
  paceFatigue(m);
  m.segTick++;

  if (m.segTick > seg.picture.duration) {
    clockTo(m, seg.p);
    creditPossession(m, seg.p);
    recordEvent(m, seg.p);
    captureMoment(m, seg);
    if (seg.p.outcome === 'goal') captureGoal(m, seg);
    m.segIndex++;
    m.segTick = 0;
    m.celebration = null; m.shotFlight = null; m.flight = null; m.cue = null;
  }
}

/* Walks the possession list for the ones the timeline skipped, so the score
   and the stat line stay exact even though nothing was drawn. */
function nextUnshown(m) {
  /* ONLY THE CURRENT QUARTER. Without that clause this walked the whole list
     and credited possessions from quarters not yet played; `resolveRest`
     then replaced those same possessions with a fresh uncredited roll at the
     next quarter break, and their goals were counted twice. It showed up as 64
     goals a match against a target band of 40 to 60, and it survived the
     fatigue fix because fatigue was never the cause. */
  for (const p of m.possessions) {
    if (p.quarter === m.quarter && !p.credited) return p;
  }
  return null;
}

function creditPossession(m, p) {
  if (!p || p.credited) return;
  p.credited = true;
  const side = p.side;
  const other = side === 'home' ? 'away' : 'home';
  const s = m.stats[side];
  const so = m.stats[other];
  const squad = side === 'home' ? m.home : m.away;
  const them = side === 'home' ? m.away : m.home;
  const partOf = (sd, sq, bib) => {
    const a = sq.find((x) => x.pos === bib);
    return a ? m.participation[sd][a.player.id] || null : null;
  };

  /* Centre pass or ball won back. Only centre-pass possessions read the
     `centre_pass` moment, so the moment tells us which this was. */
  const fromCentre = p.moment === 'centre_pass';
  if (fromCentre) s.cp++; else s.gain++;

  /* Passing, from the same plan the picture draws. */
  const plan = passPlan(p);
  s.passes += plan.completed.length + (plan.failed ? 1 : 0);
  s.passesComplete += plan.completed.length;
  for (const [from] of plan.completed) {
    const e = partOf(side, squad, from);
    if (e) e.stats.passes++;
  }

  if (p.outcome === 'goal') {
    m.score[side]++; s.goals++; s.shots++;
    if (p.putback) s.shots++;   // the miss before the second chance
    if (fromCentre) s.cpGoals++; else s.gainGoals++;
    m.run = m.run.side === side ? { side, n: m.run.n + 1 } : { side, n: 1 };
  } else if (p.outcome === 'miss') {
    s.shots++;
    /* The rebound goes to the shooter's marker, as the picture shows. */
    so.rebounds++;
    const e = partOf(other, them, OPPOSITE[plan.shooter]);
    if (e) e.stats.rebounds++;
  } else {
    s.turnovers++;
    /* The girl who lost it, as the commentary names her. A count for the
       quarter-break panel only; nothing else reads a player's turnovers. */
    {
      // An intercepted pass is charged to the girl who threw it.
      const lost = (breakdownBibs(p) || {}).culprit || (plan.failed && plan.failed[0]) || BLAME[p.turnoverKind];
      const e = lost ? partOf(side, squad, lost) : null;
      if (e) e.stats.turnovers++;
    }
    /* Held ball, contact, footwork and offside are somebody's fault; an
       interception or a bad pass is the defence being good. The bib most
       likely responsible carries it. */
    /* A girl whose bad habit cost the ball carries the penalty for it. */
    const bib = !BLAME[p.turnoverKind] ? null
      : p.real ? (breakdownBibs(p) || {}).culprit || BLAME[p.turnoverKind]
        : p.lapse ? p.lapse.pos : BLAME[p.turnoverKind];
    if (bib) {
      s.penalties++;
      const a = squad.find((x) => x.pos === bib);
      if (a) {
        m.infringements[side][a.player.id] = (m.infringements[side][a.player.id] || 0) + 1;
        /* Which calls, so a suspension can say what she actually did. */
        const kinds = m.infringementKinds[side][a.player.id] || (m.infringementKinds[side][a.player.id] = {});
        kinds[p.turnoverKind] = (kinds[p.turnoverKind] || 0) + 1;
        const e = m.participation[side][a.player.id];
        if (e) e.stats.penalties++;
      }
    }
    m.stats.turnoverPoints.push({
      x: COURT.w * (0.25 + 0.5 * ((p.index * 37) % 100) / 100),
      y: COURT.l * (0.55 + 0.4 * ((p.index * 53) % 100) / 100),
      side,
    });
  }

  /* The shooter and her feeder, both sides. Crediting only the home shooters
     left every opponent with a blank season record. */
  if (p.shooter) {
    const e = partOf(side, squad, p.shooter);
    if (e) {
      e.stats.shots++; if (p.made) e.stats.goals++;
      // A second chance: she missed, won it back, and put it away.
      if (p.putback) { e.stats.shots++; e.stats.rebounds++; }
    }
    // The defender marking her (GK on GS, GD on GA) faced the shot.
    const d = partOf(other, them, OPPOSITE[p.shooter]);
    if (d) { d.stats.shotsFaced += p.putback ? 2 : 1; if (p.made) d.stats.goalsAgainst++; }
    const f = plan.feeder ? partOf(side, squad, plan.feeder) : null;
    if (f) { f.stats.feeds++; if (p.made) f.stats.assists++; }
    const fm = plan.feeder ? partOf(other, them, OPPOSITE[plan.feeder]) : null;
    if (fm) fm.stats.feedsAgainst++;
    s.feeds++;
  }
  /* An interception is a defender's. The picture shows a particular bib
     stepping into the passing lane, and `breakdownBibs` answers from the
     possession alone, so the girl credited is the girl the manager watched
     make it. */
  /* Pressure: a bad pass or a held ball is won by whoever was marking the
     girl who lost it. Contact, footwork and offside are her own doing, so
     nobody is credited for those. */
  if (p.outcome === 'turnover' && (p.turnoverKind === 'bad_pass' || p.turnoverKind === 'held_ball')) {
    const bb = breakdownBibs(p) || {};
    const e = bb.winner ? partOf(other, them, bb.winner) : null;
    if (e) e.stats.forced++;
  }
  for (const d of (p.real && p.real.denied) || []) {
    const e = partOf(other, them, d.by);
    if (e) { e.stats.denied++; if (d.circle) e.stats.deniedCircle++; }
  }
  if (p.outcome === 'turnover' && p.turnoverKind === 'intercept') {
    so.intercepts++;
    const bib = breakdownBibs(p)?.winner || (p.index % 2 ? 'GD' : 'WD');
    const e = partOf(other, them, bib);
    if (e) e.stats.intercepts++;
  }
  tallyTells(m, p, squad, them);
}

/* WHAT THE SIDELINE NOTICED. The pass-chain engine leaves a few tells on each
   possession (chain-live.js `digest`): she held it an age, she was free all
   day, her head went down. Counted per quarter and per girl, by player id,
   for the quarter-break notes (observations.js) and nothing else. */
function tallyTells(m, p, squad, them) {
  if (!p.tells || !p.tells.length) return;
  const q = p.quarter;
  const book = m.tells || (m.tells = {});
  const quarter = book[q] || (book[q] = { home: {}, away: {} });
  const other = p.side === 'home' ? 'away' : 'home';
  for (const [s, bib, tag] of p.tells) {
    const side = s === 'atk' ? p.side : other;
    const a = (s === 'atk' ? squad : them).find((x) => x.pos === bib);
    if (!a) continue;
    const mine = quarter[side][a.player.id] || (quarter[side][a.player.id] = {});
    mine[tag] = (mine[tag] || 0) + 1;
  }
}

/* A REPLAY, built from the picture that was just animated.

   The recap tab plays stored snapshot frames and overlays marking lines to
   explain what went wrong. `picture.js` already produces exactly those frames,
   so a replay here is the choreography that was just shown, captured. That is
   a better fit than it was under the simulation, where the replay buffer was a
   rolling copy of live tick state and the manager watched an approximation of
   a pattern she had been shown elsewhere. Here she watches the same frames. */
function captureMoment(m, seg) {
  const p = seg.p;
  if (!p.tactic || p.side !== 'home') return;
  const t = TACTICS[p.tactic];
  if (!t) return;
  /* Two clips per tactic at most, so one over-triggering pattern cannot fill
     the recap and crowd out everything the manager needs to see. */
  m.tacticMoments[p.tactic] = (m.tacticMoments[p.tactic] || 0) + 1;
  if (m.tacticMoments[p.tactic] > MAX_PER_TACTIC) return;
  const verdict = p.outcome === 'goal' ? 'goal'
    : p.outcome === 'miss' ? 'shot missed' : 'broke down';
  const frames = framesOf(m, seg);
  m.moments.push({
    id: `${m.quarter}-${Math.round(m.clock * 10)}-tactic-${p.tactic}`,
    kind: 'tactic',
    title: `${t.name} — ${verdict}`,
    /* An object, not a string: the recap reads `detail.tacticId` to label the
       clip and to stop one tactic flooding the list. */
    detail: {
      isHome: p.side === 'home',
      tacticId: p.tactic,
      scope: t.scope,
      verdict,
      outcome: p.outcome,
      suited: p.suited,
      moment: p.moment,
    },
    quarter: m.quarter,
    clock: m.clock,
    frames,
    notes: momentNotes(p, t),
    /* A pattern called at the wrong moment and lost is the most instructive
       thing on the list, which is why it outranks a goal. */
    importance: p.outcome === 'turnover' && !p.suited ? 3
      : p.outcome === 'goal' ? 2 : 1,
  });
  if (m.moments.length > MAX_TACTIC_KEPT) {
    m.moments.sort((a, b) => b.importance - a.importance || b.clock - a.clock);
    m.moments.length = MAX_TACTIC_KEPT;
    m.moments.sort((a, b) => a.clock - b.clock);
  }
}

/* Every goal gets a clip. That is what was asked for — everything that leads
   to a goal is shown — and the recap is where she watches it again. */
function captureGoal(m, seg) {
  const p = seg.p;
  m.moments.push({
    id: `${m.quarter}-${Math.round(m.clock * 10)}-goal`,
    kind: 'goal',
    title: p.tactic ? `Goal from ${TACTICS[p.tactic]?.name}` : 'Goal',
    detail: { isHome: p.side === 'home', tacticId: p.tactic || null, outcome: 'goal' },
    quarter: m.quarter, clock: m.clock,
    frames: framesOf(m, seg),
    notes: [],
    importance: 2,
  });
}

function framesOf(m, seg) {
  /* Each side placed from its own half of the frame, and away possessions
     turned the right way up. This used to read both sides' players off the
     same bib keys, so every replay had the two teams standing on top of each
     other. */
  const n = seg.picture.frames.length;
  return seg.picture.frames.map((f, i) => {
    const placed = placeFrame(f, seg.p.side);
    return {
      clock: m.clock - (n - i) * (m.segDt || 0),
      ball: placed.ball ? { x: +placed.ball[0].toFixed(2), y: +placed.ball[1].toFixed(2) } : null,
      carrier: null,
      players: [...m.home, ...m.away].map((a) => {
        const q = placed[a.isHome ? 'home' : 'away'][a.pos];
        return {
          id: a.player.id, pos: a.pos, isHome: a.isHome,
          x: q ? +q[0].toFixed(2) : a.x,
          y: q ? +q[1].toFixed(2) : a.y,
        };
      }),
    };
  });
}

function momentNotes(p, t) {
  const notes = [];
  notes.push(p.suited
    ? `The picture was ${MOMENT_LABEL[p.moment] || p.moment}, which is what ${t.name} is for.`
    : `The picture was ${MOMENT_LABEL[p.moment] || p.moment}. ${t.name} is not the answer to that.`);
  notes.push(p.execution > 0.7
    ? 'They ran it well.'
    : p.execution > 0.5 ? 'They ran it raggedly.' : 'They barely ran it at all.');
  if (p.outcome === 'turnover') {
    notes.push(`Lost it: ${(p.turnoverKind || '').replace(/_/g, ' ')}.`);
  }
  return notes;
}

/* ---- COMMENTARY ---------------------------------------------------------

   Every line names the girl involved. `side` on an event is the side that
   came out of it with something — the scorer's for a goal, the defenders' for
   a rebound or a turnover — so the panel can mark it in that team's colour. */

const QUARTER_WORD = ['', 'first', 'second', 'third', 'fourth'];

function agentAt(m, side, pos) {
  return (side === 'home' ? m.home : m.away).find((a) => a.pos === pos) || null;
}

/* "Amelia Smith (GS)". Falls back to the bib if nobody wears it. */
function who(m, side, pos) {
  const a = pos ? agentAt(m, side, pos) : null;
  return a ? `${a.player.name} (${pos})` : (pos || 'somebody');
}

function teamName(m, side) {
  return (side === 'home' ? m.homeTeam : m.awayTeam)?.name || (side === 'home' ? 'Home' : 'Away');
}

function scoreLine(m) {
  return `${teamName(m, 'home')} ${m.score.home}–${m.score.away} ${teamName(m, 'away')}`;
}

function pushEvent(m, e) {
  m.events.push({
    q: m.quarter, t: m.clock, clock: m.clock, quarter: m.quarter,
    minute: Math.floor(m.clock / 60), ...e,
  });
  if (m.events.length > 400) m.events.shift();
}

/* The whistles, hooters and handshakes that are not possessions. */
function ritual(m, text, kind = 'whistle', side = null) {
  pushEvent(m, { kind, text, side });
}

/* A small, stable choice from the possession itself, so a replayed match
   reads the same way twice and nothing here touches the model's rng. */
const pickBy = (p, list) => list[((p.index * 2654435761) >>> 0) % list.length];

/* A touch of colour from what the sideline would have seen (the pass-chain
   engine's tells, chain-live.js): the move from training coming off, the
   shooter all alone, the ball held an age. Never the mechanism; at most one
   phrase, about half the time it could be said and each kind once a
   quarter, so it stays a remark and not a running report. */
const FLAVOUR = {
  goal: [
    ['play_ran', 'shooter', ['straight off the training paddock', 'just like Tuesday night', 'textbook stuff']],
    ['free', 'shooter', ['she was all on her own', 'nobody within a mile of her']],
    ['crowd_catch', 'shooter', ['plucked out of a crowd first', 'she had no right to catch that']],
    ['long_shot', 'shooter', ['from way out', 'from the next postcode']],
    ['up:battler', 'shooter', ['she wanted that one', 'and she is not finished yet']],
    ['up:leader', 'shooter', ['and she tells everyone where to stand for the centre pass', 'she is running this team now']],
    ['up:bigGame', 'shooter', ['she is loving this', 'big stage, no nerves']],
  ],
  miss: [
    ['long_shot', 'shooter', ['a hopeful one from distance', 'ambitious']],
    ['down:nervy', 'shooter', ['a nervy one', 'she looked at the bench first']],
  ],
  turnover: [
    ['wrong_play', null, ['they were waiting for that', 'they had seen that move coming']],
    ['dawdle', 'culprit', ['after holding it an age', 'she looked at it for a long time first']],
    ['misread', 'passer', ['there was a girl free on the other side', 'the easy ball was on']],
    ['down:nervy', 'culprit', ['a nervy moment']],
    ['down:frontrunner', 'culprit', ['her shoulders have dropped']],
  ],
};
function flavourOf(m, p) {
  if (!p.tells || !p.tells.length || ((p.index * 2246822519) >>> 0) % 2) return null;
  const said = m.flavourSaid || (m.flavourSaid = {});
  const rules = FLAVOUR[p.outcome] || [];
  const real = p.real || {};
  const bibOf = { shooter: p.shooter, culprit: real.culprit, passer: real.failed && real.failed[0] };
  for (const [tag, role, lines] of rules) {
    const bib = role ? bibOf[role] : null;
    const key = `${p.quarter}:${tag}`;
    if (said[key]) continue;
    if (p.tells.some(([s, b, t]) => s === 'atk' && t === tag && (!role || b === bib))) {
      said[key] = true;
      return pickBy(p, lines);
    }
  }
  return null;
}

function recordEvent(m, p) {
  const side = p.side;
  const other = side === 'home' ? 'away' : 'home';
  const label = p.tactic ? TACTICS[p.tactic]?.name : null;
  const plan = passPlan(p);
  let text;
  let gainer = side;

  if (p.outcome === 'goal') {
    const feeder = plan.feeder && plan.feeder !== p.shooter ? agentAt(m, side, plan.feeder) : null;
    text = p.putback
      ? `GOAL — ${who(m, side, p.shooter)} misses, wins her own rebound and puts it away`
      : `GOAL — ${who(m, side, p.shooter)}`
        + (feeder ? `, fed by ${feeder.player.name}` : '');
    if (p.lapse) {
      const d = agentAt(m, other, p.lapse.pos);
      if (d) text += ` (${d.player.name} ${DEFENCE_LAPSE_LINE[p.lapse.key] || 'lost her concentration'})`;
    }
    if (label) text += ` · ${label}`;
  } else if (p.outcome === 'miss') {
    gainer = other;
    const marker = OPPOSITE[p.shooter];
    text = `${who(m, side, p.shooter)} ${p.rushed ? 'rushes the shot and misses' : pickBy(p, ['misses', 'hits the ring', 'can\'t make it count'])}`
      + ` — rebound ${who(m, other, marker)}`
      + (label ? ` · ${label}` : '');
  } else if (p.lapse) {
    /* Lost to a bad habit: say whose, and which. */
    gainer = other;
    const bb = breakdownBibs(p) || {};
    const a = agentAt(m, side, p.lapse.pos);
    const name = a ? `${a.player.name} (${p.lapse.pos})` : p.lapse.pos;
    const won = bb.winner ? agentAt(m, other, bb.winner) : null;
    text = (ATTACK_LAPSE_LINE[p.lapse.key] || ((n) => `${n} loses it`))(name, won ? won.player.name : null);
    if (label) text += ` · ${label} broke down`;
  } else {
    gainer = other;
    const bb = breakdownBibs(p) || {};
    const culprit = bb.culprit;
    const winner = bb.winner;
    switch (p.turnoverKind) {
      case 'intercept':
        /* Now and then two hands are on it at once. Netball settles that with
           a toss-up, and the defender wins this one, as the picture shows. */
        text = p.index % 7 === 3
          ? `Toss-up! ${who(m, other, winner)} and ${who(m, side, bb.target)} both on it — ${agentAt(m, other, winner)?.player.name || winner} wins it`
          : `INTERCEPT — ${who(m, other, winner)} picks off the pass to ${agentAt(m, side, bb.target)?.player.name || bb.target}`;
        break;
      case 'bad_pass':
        /* The chain knows when the pass was fine and the catch was not. */
        text = p.real && p.real.failed && culprit && culprit === p.real.failed[1]
          ? `${who(m, side, culprit)} spills the catch — ${teamName(m, other)} pounce`
          : `${who(m, side, culprit)}'s pass sails out of court — throw-in to ${teamName(m, other)}`;
        break;
      case 'held_ball':
        text = `Whistle: held ball — ${who(m, side, culprit)} over three seconds. Free pass`;
        break;
      case 'footwork':
        text = `Whistle: stepping — ${who(m, side, culprit)} moved her landing foot. Free pass`;
        break;
      case 'contact':
        text = `Whistle: contact — ${who(m, side, culprit)} on ${who(m, other, winner)}. Penalty pass, she stands out of play`;
        break;
      case 'offside':
        text = `Whistle: offside — ${who(m, side, culprit)} over the line. Free pass`;
        break;
      default:
        text = `Turnover — ${(p.turnoverKind || '').replace(/_/g, ' ')}`;
    }
    if (label) text += ` · ${label} broke down`;
  }

  const colour = flavourOf(m, p);
  if (colour) text += ` — ${colour}`;
  pushEvent(m, {
    side: gainer, attacking: side, kind: p.outcome, text,
    tactic: p.tactic, suited: p.suited,
  });

  /* Scoring runs. Unanswered goals are how a netball match swings. */
  if (p.outcome === 'goal' && m.run.side === side && [3, 5, 7, 10].includes(m.run.n)) {
    ritual(m, `${m.run.n} unanswered goals for ${teamName(m, side)}`, 'run', side);
  }
}

function startQuarter(m) {
  const first = m.possessions.find((p) => p.quarter === m.quarter && !p.credited);
  const cp = first ? teamName(m, first.side) : teamName(m, 'home');
  if (m.quarter === 1) {
    ritual(m, 'Umpires check nails and jewellery. Captains shake hands.', 'ritual');
    ritual(m, `Whistle — we're under way. ${cp} take the first centre pass`);
  } else if (m.quarter === 3) {
    ritual(m, `Whistle — second half under way. Ends changed; ${cp} with the centre pass`);
  } else {
    ritual(m, `Whistle — ${QUARTER_WORD[m.quarter]} quarter under way. ${cp} with the centre pass`);
  }
}

function endQuarter(m) {
  /* The plan in force at the hooter, for what the match gives back to the
     side's familiarity afterwards. */
  if (m.planQuarters && m.tactics) {
    const k = tacticsKey(m.tactics);
    const was = m.planQuarters[k] || {};
    m.planQuarters[k] = { plan: { attackStyle: m.tactics.attackStyle, defenceStyle: m.tactics.defenceStyle },
                          quarters: (was.quarters || 0) + 1,
                          briefs: (was.briefs || 0) + (m.quarterBriefs || 0) };
  }
  /* Credit anything left in this quarter that was never drawn. */
  for (const p of m.possessions) if (p.quarter === m.quarter) creditPossession(m, p);
  /* The clock runs on to the hooter: under the chain the last possession
     ends before it, with a restart or a play the hooter cut short. */
  m.clock = Math.max(m.clock, m.quarter * QUARTER_SECONDS);
  settleFatigue(m);
  /* The running score at each hooter, for the quarter-break panel and the
     quarter-by-quarter line. */
  m.quarterScores = [...(m.quarterScores || []), { home: m.score.home, away: m.score.away }];
  /* And everyone's running totals, so the match bars can shade each quarter. */
  m.quarterMarks = [...(m.quarterMarks || []), markQuarter(m)];
  if (m.quarter >= 4) {
    m.finished = true;
    const d = m.score.home - m.score.away;
    ritual(m, `Final whistle! ${scoreLine(m)}${d === 0 ? ' — honours even' : ''}`, 'hooter');
    awardMatchAwards(m);
    return;
  }
  ritual(m, m.quarter === 2
    ? `Hooter — half time. ${scoreLine(m)}`
    : `Hooter — end of the ${QUARTER_WORD[m.quarter]} quarter. ${scoreLine(m)}`, 'hooter');
  m.quarter++;
  m.clock = (m.quarter - 1) * QUARTER_SECONDS;
  m.awaitingLineup = true;
}

/* THE AWARDS. There is no overall Player of the Match: each team has two
   awards of its own, as in club netball.

   PLAYERS' PLAYER OF THE MATCH: chosen by the OTHER team's players, from
   this side. They notice whoever stood out against them, judged against what
   her bib usually does, so a C who ran the game can win it as well as a GK
   who took the ball off them all afternoon (playersPlayerScore, content.js).

   COACH'S PLAYER OF THE MATCH: chosen by the team's own coach, who sees the
   whole court. Scored on each girl's SHARE of her side's goals, assists,
   intercepts, rebounds and passes, so every area of the court is on the same
   footing. For the managed side (always `home`) this is the manager's own
   choice in the week review; the engine only picks for the other coach.

   m.awards = { home: { ppom }, away: { ppom, cpom } }, each { side,
   playerId, name, pos, team, chosenBy, line, stats }. Uses no random numbers,
   so the match itself is unchanged. */
const POM_KEYS = ['goals', 'assists', 'intercepts', 'rebounds', 'passes'];
const POM_WEIGHT = { goals: 0.5, assists: 1.0, intercepts: 1.0, rebounds: 0.4, passes: 0.5 };

function coachScore(st, totals) {
  let sc = 0;
  for (const k of POM_KEYS) if (totals[k]) sc += POM_WEIGHT[k] * (st[k] || 0) / totals[k];
  if (st.shots >= 5) sc += 0.3 * (st.goals / st.shots);
  return sc;
}

/* What the other team saw of her (the Players' Player): in content.js, so
   the week review scores an older match the same way. */
export { playersPlayerScore };

/* What she did, in plain English: "scored 6 of 16 shots, set up 2 goals". */
function awardLine(st) {
  const pl = (v, one, many) => `${v} ${v === 1 ? one : many}`;
  const bits = [];
  if (st.shots) bits.push(`scored ${st.goals} of ${pl(st.shots, 'shot', 'shots')}`);
  if (st.assists) bits.push(`set up ${pl(st.assists, 'goal', 'goals')}`);
  if (st.intercepts) bits.push(`intercepted ${pl(st.intercepts, 'pass', 'passes')}`);
  if (st.rebounds) bits.push(`caught ${pl(st.rebounds, 'rebound', 'rebounds')}`);
  if (!bits.length && st.passes) bits.push(`made ${pl(st.passes, 'pass', 'passes')}`);
  return bits.length > 1 ? `${bits.slice(0, -1).join(', ')} and ${bits[bits.length - 1]}` : bits.join('');
}

function awardMatchAwards(m) {
  const teamOf = (side) => (side === 'home' ? m.homeTeam : m.awayTeam);
  const award = (side, e, chosenBy) => {
    const team = teamOf(side);
    const player = team.players.find((x) => x.id === e.playerId);
    const pos = Object.keys(e.positions).sort((a, b) => e.positions[b] - e.positions[a])[0];
    return { side, playerId: e.playerId, name: player ? player.name : '—', pos, team: team.name,
      chosenBy, line: awardLine(e.stats), stats: { ...e.stats } };
  };
  m.awards = { home: {}, away: {} };
  for (const side of ['home', 'away']) {
    const other = side === 'home' ? 'away' : 'home';
    const entries = Object.values(m.participation[side]).filter((e) => e.quarters > 0);
    if (!entries.length) continue;
    let pp = null;
    for (const e of entries) {
      const sc = playersPlayerScore(e.stats, e.quarters, e.positions, m.engine, !!CHAIN_K.GEO);
      if (!pp || sc > pp.sc) pp = { e, sc };
    }
    m.awards[side].ppom = award(side, pp.e, teamOf(other).name);
    if (side === 'away') {
      const totals = Object.fromEntries(POM_KEYS.map((k) => [k, entries.reduce((t, e) => t + (e.stats[k] || 0), 0)]));
      let cp = null;
      for (const e of entries) {
        const sc = coachScore(e.stats, totals);
        if (!cp || sc > cp.sc) cp = { e, sc };
      }
      m.awards.away.cpom = award('away', cp.e, `${teamOf('away').name}'s coach`);
    }
  }
  for (const side of ['home', 'away']) {
    const a = m.awards[side].ppom;
    if (!a) continue;
    ritual(m, `${a.team} Players' Player of the Match, chosen by ${a.chosenBy}: ${a.name} (${a.pos})`
      + (a.line ? `. She ${a.line}.` : ''), 'potm', side);
  }
}

/* The frame the worker posts to the UI. Same shape the simulation used. */
export function snapshot(m) {
  return {
    clock: m.clock, quarter: m.quarter,
    ball: m.ball ? { x: m.ball.x, y: m.ball.y } : null,
    carrier: m.ballCarrier ? m.ballCarrier.pos : null,
    shot: m.shotFlight ? { x: m.shotFlight.x, y: m.shotFlight.y } : null,
    /* What is happening, in words: { text, kind, play, attacking, fresh }. */
    cue: m.cue || null,
    players: [...m.home, ...m.away].map((a) => ({
      id: a.player.id, pos: a.pos, isHome: a.isHome,
      x: +a.x.toFixed(2), y: +a.y.toFixed(2), vx: 0, vy: 0,
    })),
  };
}

/* The simulation exported this for the circle-rotation camera. Nothing in the
   emulation needs it, but the UI imports it, so it answers honestly. */
export function circleMoment() { return null; }

export { POST };
