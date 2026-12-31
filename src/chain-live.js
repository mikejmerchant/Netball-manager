/* THE PASS-CHAIN ENGINE, LIVE.

   `chain.js` is the state machine: one possession at a time, pass by pass.
   This file puts it behind the same door as `emulate.js`'s `playMatch`, so the
   adapter (`emulate-match.js`) can play a match with either engine:

   - the same config and the same return shape ({ score, stats, possessions,
     seed }), each possession numbered and given its notability;
   - muddle (a change of plan mid-match, a side playing away from the plan it
     knows best) and the coach's trust settling it, as emulate.js has them,
     here taken off the side's cohesion;
   - the quarter-end hook.

   And one thing emulate.js cannot give: what actually happened. The chain's
   trace is digested, possession by possession, into
   - `real`: who passed to whom, which pass was lost, who fed the shooter, who
     lost it and who won it, so the stats, the commentary and the picture all
     name the girl who did it;
   - `tells`: small things a person on the sideline would notice (she held it
     and held it, she was free all day, she went for the wrong option, the
     move came off just like at training, her head dropped when they went
     behind). Never a number: the observations and the commentary turn them
     into words.
   The trace itself is dropped once digested: it is large, and the match
   object is posted to the page several times a second.

   Pure apart from its own seeded rng: the same config plays the same match. */

import {
  resolveChain, paperStrength, PLAY_SCRIPTS, OPPOSITE, K,
} from './chain.js';
import { notability, shockAt, trustSettles, QUARTERS } from './emulate.js';
import { mulberry32 } from './content.js';

/* How far a girl's temperament has to move her before anyone could see it. */
const MOOD_SHOWS = 0.045;
/* A free girl, and a girl caught in a crowd, by separation at the catch. */
const FREE_SEP = 0.78;
const CROWD_SEP = 0.3;
/* A lead to her strong side worth this much separation (logit) is one the
   sideline can see: a left-hander, at a level where hands matter (U17 up). */
const HAND_SHOWS = 0.12;
/* She chose an option this much worse than the best one she could have had. */
const MISREAD = 0.12;
/* Two half-seconds or more with the ball and no pass. */
const DAWDLE = 2;

const TURNOVER_STATES = new Set([
  'PRESSED', 'TIPPED', 'WAYWARD', 'LANE_INT', 'CONTESTED', 'DROPPED', 'FEED_LOST', 'INFRINGE', 'HELD_BALL',
]);
const CHOOSE_STATES = new Set(['D_CHOOSE', 'C_CHOOSE', 'A_CHOOSE', 'CIRCLE']);
const PASS_STATES = new Set(['CLEAR', 'RELEASE', 'FEED']);

/* ---- THE MATCH CLOCK ----------------------------------------------------

   A quarter is fifteen minutes, and it ends at the hooter, not after a set
   number of possessions. Each possession costs the time its play takes and
   the time the game stops around it:

     live       the chain's own seconds (passes in the air, catches, every
                half-second held) × LIVE, for what the chain does not step
                through: landing, pivoting, looking;
     shots      SHOT each, setting her feet and aiming;
     penalties  FREE each, in play or as the restart after an infringement
                (contact, footwork, offside, held ball): the free pass is set
                up and the offender stands out;
     restarts   CENTRE after a goal (the ball back to the centre, everybody
                back into their thirds), OUT after a ball out of court;
                nothing after an interception, a dropped ball or a rebound,
                which play on;
     the rest   STOP on average, drawn per possession: a ball rolling away, a
                word from the umpire, a bootlace.

   So a side that holds the ball, or keeps conceding free passes, uses up
   the clock, and a quarter of quick turnovers has more possessions in it.
   The constants are club-netball times, with STOP fitted so that the
   league's quarters hold about 28 possessions on average, the count the
   engine was balanced on.

   The hooter ends the quarter wherever play is. A possession whose play
   would still be going on when it sounds is not counted: nothing comes of
   it. The stoppages are drawn from their own seeded stream, so the clock
   never moves a draw in a possession. */
export const QUARTER_SECONDS = 15 * 60;
export const CLOCK_JUNIOR = { LIVE: 2.5, SHOT: 4, FREE: 8, CENTRE: 35, OUT: 12, STOP: 6.1 };
/* On the court (K.GEO) the chain's seconds are real seconds (LIVE 1), and
   the restarts are adult ones. No study times them; these are estimates
   from the rules and the elite game (21 Dec 2026):
     CENTRE 10  after a goal: the ball back from under the post to the
                centre, everyone back behind her line, the whistle, and the
                pass within the 3 s the rules allow;
     FREE   5   a penalty: the offender stands out beside the taker, the
                whistle, the pass;
     OUT    7   a ball out of court: fetched, and the throw-in set on the line;
     STOP 0.5   anything else, on average.
   The shot's own set-up is in the chain's own seconds (K.SHOT_SETUP, the
   turn to the post). An earlier budget (6/3/4) took the Wits study's 17 s
   as every possession's time in play; it is only that of a centre pass
   that reaches a shot. Docs: mechanistic-audit.md, the restarts. */
export const CLOCK_GEO = { LIVE: 1, SHOT: 0, FREE: 5, CENTRE: 10, OUT: 7, STOP: 0.5 };
/* The clock in use: the adult one on the court. Read at each call, so K.GEO
   can be switched at run time. */
export const CLOCK = new Proxy({}, { get: (_, k) => (K.GEO ? CLOCK_GEO : CLOCK_JUNIOR)[k] });
const PENALTY_KINDS = new Set(['contact', 'footwork', 'offside', 'held_ball']);

/* Seconds before the ball is live again, after `prev`. */
export function restartAfter(prev) {
  if (!prev) return 0;
  if (prev.outcome === 'goal') return CLOCK.CENTRE;
  if (prev.outcome !== 'turnover') return 0;
  const last = prev.real?.route?.at(-1);
  if (last && last.k === 'lost' && (last.state === 'WAYWARD' || (last.state === 'FEED_LOST' && last.how === 'astray'))) return CLOCK.OUT;
  return PENALTY_KINDS.has(prev.turnoverKind) ? CLOCK.FREE : 0;
}

/* Seconds of the possession's own play, from its first touch to its end. */
export function liveSeconds(p) {
  /* On the court (GEO) the chain's seconds are real seconds. */
  let t = CLOCK.LIVE * (p.seconds || 0);
  for (const r of p.real?.route || []) {
    if (r.k === 'shot') t += CLOCK.SHOT;
    else if (r.k === 'penalty') t += CLOCK.FREE;
  }
  return t;
}

/* emulate.js's playMatch, played by the chain. */
export function playChainLive(cfg) {
  const {
    seed, home, away, homeRepertoire = [], awayRepertoire = [],
    homeSharpness = {}, awaySharpness = {},
    homeFamiliarity = 0.5, awayFamiliarity = 0.5,
    homeUnderstanding = {}, awayUnderstanding = {},
    homeHabits = null, awayHabits = null,
    homeTeamTactics = null, awayTeamTactics = null,
    homePlan = null, awayPlan = null, homeHabit = 0, awayHabit = 0,
    homeShock = null, awayShock = null, homeTrust = null,
    homeEmphasis = null, awayEmphasis = null,
    homeInstructions = {}, awayInstructions = {},
    onQuarterEnd = null, venue = null,
    /* Possessions already played, when the rest of a match is rolled again
       (a change of plan, a quarter break). They are not played again: the
       score, who has the ball and where the next possession starts all come
       from what really happened, so a girl reacts to the real scoreline. */
    past = [],
    /* Stop after this quarter: a match nobody watches is rolled again at
       every break, so it never needs the quarters after the next one. */
    untilQuarter = QUARTERS,
    /* The quarter being played. Those before it are over: they are only
       played back from `past`, never extended. */
    fromQuarter = 1,
  } = cfg;
  const rng = mulberry32(seed >>> 0);
  const score = { home: 0, away: 0 };
  const stats = {
    home: { shots: 0, goals: 0, turnovers: 0 },
    away: { shots: 0, goals: 0, turnovers: 0 },
  };
  const possessions = [];
  const homeGap = paperStrength(home.onCourt || {}) - paperStrength(away.onCourt || {});
  const muddle = (s, g) => (s === 'home'
    ? Math.max(0, homeHabit - homeFamiliarity) + shockAt(homeShock, g) * trustSettles(homeTrust)
    : Math.max(0, awayHabit - awayFamiliarity) + shockAt(awayShock, g));
  const of = (s, h, a) => (s === 'home' ? h : a);

  /* CENTRE PASSES ALTERNATE, as in netball: whoever scored, the next centre
     pass is the other team's from the last one. The toss decides the first
     of the match; the first of each quarter alternates too (the side that
     took it in the first quarter takes it in the third, the other side in
     the second and the fourth). So after a goal from a turnover, the side
     that scored may well have the next centre pass too. */
  const otherSide = (sd) => (sd === 'home' ? 'away' : 'home');
  let firstCentre = rng() < 0.5 ? 'home' : 'away';
  if (past.length) firstCentre = past[0].side;
  let att = firstCentre;
  let centreNext = firstCentre;
  const clockRng = mulberry32((seed ^ 0x9E3779B9) >>> 0);
  let pi = 0;
  const tally = (side, outcome) => {
    if (outcome === 'goal') { score[side]++; stats[side].goals++; stats[side].shots++; }
    else if (outcome === 'miss') stats[side].shots++;
    else stats[side].turnovers++;
  };
  for (let q = 1; q <= Math.min(QUARTERS, untilQuarter); q++) {
    if (onQuarterEnd && q > 1) onQuarterEnd(q - 1, { home, away });
    let start = { type: 'centre' };
    centreNext = q % 2 ? firstCentre : otherSide(firstCentre);
    att = centreNext;
    let clock = 0;       // seconds into this quarter
    let prev = null;     // the possession before, in this quarter
    /* What really happened in this quarter, played back. */
    while (pi < past.length && past[pi].quarter === q) {
      const k = past[pi++];
      tally(k.side, k.outcome);
      possessions.push({ ...k, index: possessions.length });
      if ((k.real?.route?.[0]?.type || start.type) === 'centre') centreNext = otherSide(k.side);
      start = k.end || (k.outcome === 'goal' ? { type: 'centre' } : { type: 'turnover', band: 2, carrier: 'C' });
      att = k.outcome === 'goal' ? centreNext : otherSide(k.side);
      clock = k.clockAt != null ? k.clockAt + k.secs : clock + QUARTER_SECONDS / 28;
      prev = k;
    }
    /* A quarter the hooter has already ended stays ended. */
    if (q < fromQuarter || pi < past.length) continue;
    for (;;) {
      const other = att === 'home' ? 'away' : 'home';
      const restart = restartAfter(prev) + (prev ? -CLOCK.STOP * Math.log(1 - clockRng()) : 0);
      if (clock + restart >= QUARTER_SECONDS) break;
      const g = possessions.length;
      const intent = (side) => {
        const e = of(side, homeEmphasis, awayEmphasis);
        if (e !== 'auto') return e;
        const them = side === 'home' ? 'away' : 'home';
        return aiIntent(score[side] - score[them], (QUARTERS - q) * QUARTER_SECONDS + QUARTER_SECONDS - clock);
      };
      const atkIntent = intent(att), defIntent = intent(other);
      const p = resolveChain(rng, {
        attack: of(att, home, away).onCourt, defence: of(att, away, home).onCourt,
        repertoire: of(att, homeRepertoire, awayRepertoire),
        familiarity: of(att, homeFamiliarity, awayFamiliarity),
        understanding: of(att, homeUnderstanding, awayUnderstanding),
        sharpness: of(att, homeSharpness, awaySharpness),
        habits: of(att, homeHabits, awayHabits), team: of(att, homeTeamTactics, awayTeamTactics),
        defUnderstanding: of(att, awayUnderstanding, homeUnderstanding),
        atkPlan: of(att, homePlan, awayPlan), defPlan: of(att, awayPlan, homePlan),
        defFamiliarity: of(att, awayFamiliarity, homeFamiliarity),
        atkEmphasis: atkIntent, defEmphasis: defIntent,
        instructions: of(att, homeInstructions, awayInstructions) || {},
        defInstructions: of(att, awayInstructions, homeInstructions) || {},
        atkMuddle: muddle(att, g), defMuddle: muddle(other, g),
        situation: { margin: score[att] - score[other], gap: att === 'home' ? homeGap : -homeGap, quarter: q, left: (QUARTERS - q + 1) * QUARTER_SECONDS - clock },
        atVenue: !!venue && att === venue, lean: true,
      }, start);
      digest(p);
      const live = liveSeconds(p);
      /* The hooter goes with the ball in play: nothing comes of it. */
      if (clock + restart + live > QUARTER_SECONDS) break;
      p.quarter = q; p.side = att; p.index = possessions.length;
      p.engine = 'chain';
      if (atkIntent || defIntent) p.intent = { atk: atkIntent, def: defIntent };
      p.clockAt = +clock.toFixed(1);
      p.secs = +(restart + live).toFixed(1);
      p.liveSecs = +live.toFixed(1);
      p.notability = notability(p);
      tally(att, p.outcome);
      possessions.push(p);
      clock += restart + live;
      prev = p;
      if (start.type === 'centre') centreNext = other;
      start = p.end;
      att = p.outcome === 'goal' ? centreNext : other;
    }
  }
  return { score, stats, possessions, seed };
}

/* ---- THE COMPUTER'S PRIORITY --------------------------------------------- */

/* A side the computer runs reads the scoreboard and the clock, as a coach on
   the sideline would: well behind with time running out, it chases the game
   (attack); well ahead, it protects the lead (defence); otherwise it plays
   balanced. "Well" shrinks with the time left: 3 goals in the last few
   minutes, about 7 with 20 minutes to go, more than 20 in the first quarter.
   It sees only the score and the clock, not the other side's priority. */
export const AI_INTENT = { MIN_GAP: 3, PER_MINUTE: 0.35 };
export function aiIntent(lead, secondsLeft) {
  const need = Math.max(AI_INTENT.MIN_GAP, AI_INTENT.PER_MINUTE * secondsLeft / 60);
  if (lead <= -need) return 'attack';
  if (lead >= need) return 'defence';
  return null;
}

/* ---- WHAT HAPPENED, AND WHAT A WATCHER WOULD HAVE NOTICED ----------------- */

/* Reads `p.chain` and replaces it with `p.real` and `p.tells`. A tell is
   [side, bib, tag], side 'atk' (the side with the ball) or 'def'. */
export function digest(p) {
  const trace = p.chain || [];
  const completed = [];
  let pending = null;
  let failed = null;
  let culprit = null, winner = null, target = null;
  let moods = null;
  const holds = {};
  const tells = [];
  const seen = new Set();
  const tell = (side, bib, tag) => {
    if (!bib) return;
    const k = `${side}:${bib}:${tag}`;
    if (seen.has(k)) return;
    seen.add(k);
    tells.push([side, bib, tag]);
  };
  const involved = { atk: new Set(), def: new Set() };
  /* DENIED: whoever has the ball looks for a team-mate further up the court,
     sees her covered, and the ball goes square or back instead. The marker
     going with that team-mate denied the pass. `looked` is everyone further
     up she has looked for since she caught it. A held ball is not counted:
     that is a mistake forced. Read from the trace, so it changes no draw. */
  const denied = [];
  let looked = {};

  for (const st of trace) {
    const s = st.to;
    /* A pass in the air is caught by anything that carries on from it. */
    if (pending && !TURNOVER_STATES.has(s) && s !== 'FLIGHT' && s !== 'ARRIVE' && s !== 'PENALTY' && !PASS_STATES.has(s)) {
      completed.push([pending.from, pending.to]);
      if (pending.sep != null && pending.sep <= CROWD_SEP) tell('atk', pending.to, 'crowd_catch');
      pending = null;
    }
    if (s === 'READ') { moods = st.moods || null; continue; }
    if (CHOOSE_STATES.has(s)) {
      const ahead = {};
      for (const o of st.options || []) {
        if (o.kind === 'shoot' || o.band <= st.ball) continue;
        /* The same pass can be on two ways (flat or lobbed): the better one. */
        if (!ahead[o.bib] || o.sep > ahead[o.bib].sep) ahead[o.bib] = { sep: o.sep, by: o.mk === undefined ? OPPOSITE[o.bib] : o.mk, circle: o.band === 4 };
      }
      Object.assign(looked, ahead);
      if (st.decision !== 'hold') {
        const to = (st.options || []).find((o) => o.kind !== 'shoot' && o.bib === st.chosen);
        if (to && to.band <= st.ball) {
          for (const x of Object.values(looked)) if (x.by && x.sep <= CROWD_SEP) denied.push({ by: x.by, circle: x.circle });
        }
        looked = {};
      }
      if (st.decision === 'hold') holds[st.carrier] = (holds[st.carrier] || 0) + 1;
      if (st.chosen && Array.isArray(st.options) && st.options.length > 1) {
        const pick = st.options.find((o) => o.bib === st.chosen && o.kind !== 'shoot');
        const bestEv = Math.max(...st.options.map((o) => o.ev));
        if (pick && bestEv - pick.ev > MISREAD) tell('atk', st.carrier, 'misread');
      }
      continue;
    }
    if (PASS_STATES.has(s)) {
      pending = { from: st.carrier, to: st.receiver, sep: null };
      involved.atk.add(st.carrier); involved.atk.add(st.receiver);
      continue;
    }
    if (s === 'ARRIVE' && pending) {
      pending.sep = st.sep;
      if (st.sep >= FREE_SEP) { tell('atk', pending.to, 'free'); const mk = st.mk === undefined ? OPPOSITE[pending.to] : st.mk; if (mk) tell('def', mk, 'left_behind'); }
      if (st.sep >= 0.6 && (st.hand || 0) >= HAND_SHOWS) tell('atk', pending.to, 'lefty');
      continue;
    }
    if (s === 'SHOOT') {
      involved.atk.add(st.shooter); involved.def.add(OPPOSITE[st.shooter]);
      if (st.range === 'long') tell('atk', st.shooter, 'long_shot');
      if (st.rushed) tell('atk', st.shooter, 'rushed');
      continue;
    }
    if (TURNOVER_STATES.has(s)) {
      winner = st.winner || null;
      involved.def.add(winner);
      const passer = pending ? pending.from : st.carrier;
      const receiver = pending ? pending.to : null;
      if (pending) failed = [pending.from, pending.to];
      target = receiver;
      switch (s) {
        case 'TIPPED': case 'PRESSED': case 'LANE_INT': case 'CONTESTED':
          culprit = null; break;
        case 'WAYWARD': culprit = passer; break;
        case 'DROPPED': culprit = receiver; tell('atk', receiver, 'fumble'); break;
        case 'FEED_LOST':
          culprit = st.how === 'dropped' || st.how === 'stepped' ? receiver : st.how === 'astray' ? passer : null;
          if (st.how === 'dropped') tell('atk', receiver, 'fumble');
          break;
        case 'INFRINGE': case 'HELD_BALL':
        default: culprit = st.carrier; break;
      }
      if (s === 'HELD_BALL') tell('atk', st.carrier, 'froze');
      involved.atk.add(culprit || passer);
      pending = null;
    }
  }
  if (pending) completed.push([pending.from, pending.to]);

  for (const [bib, n] of Object.entries(holds)) if (n >= DAWDLE) tell('atk', bib, 'dawdle');

  /* The called play, run as drilled, or the wrong one called. */
  const script = p.tactic ? (PLAY_SCRIPTS[p.tactic] || []).map((x) => x.bib) : [];
  if (p.tactic && p.suited && script.length) {
    let step = 0;
    for (const [, to] of completed) if (to === script[step]) step++;
    if (step >= script.length) for (const b of script) tell('atk', b, 'play_ran');
  } else if (p.tactic && !p.suited) {
    tell('atk', 'C', 'wrong_play');
  }

  /* Temperament: only for a girl who was in the thick of it, and only when
     it moved her far enough to see. */
  if (moods) {
    for (const side of ['atk', 'def']) {
      for (const bib of involved[side]) {
        const md = moods[side] && moods[side][bib];
        if (!md || md.trait === 'steady') continue;
        if (md.f >= 1 + MOOD_SHOWS) tell(side, bib, `up:${md.trait}`);
        else if (md.f <= 1 - MOOD_SHOWS) tell(side, bib, `down:${md.trait}`);
      }
    }
  }

  let feeder = null;
  const shooter = p.shooter || null;
  if (shooter) {
    for (let i = completed.length - 1; i >= 0; i--) {
      if (completed[i][1] === shooter) { feeder = completed[i][0]; break; }
    }
  }
  p.real = {
    completed, failed, feeder, shooter,
    culprit: p.outcome === 'turnover' ? culprit : null,
    winner: p.outcome === 'turnover' ? winner : null,
    target: p.outcome === 'turnover' ? (target || (culprit ? culprit : null)) : null,
  };
  if (denied.length) p.real.denied = denied;
  p.real.route = routeOf(trace);
  p.tells = tells;
  delete p.chain;
  return p;
}

/* THE ROUTE: the possession as the court saw it, for the picture
   (picture.js `buildChainPicture`). Small on purpose. Bands are the chain's,
   in the attacking side's frame: 0 its own circle, 1 its defensive third,
   2 the centre third, 3 its attacking third, 4 the circle it shoots at.
     { k: 'start', type: 'centre' | 'turnover' | 'rebound', who, band }
     { k: 'hold', who }                      half a second with the ball
     { k: 'pass', from, to, fromBand, toBand, via: 'pass' | 'clear' | 'feed', lob, sep }
     { k: 'catch', who, band }
     { k: 'penalty', by }                     contact by the defender `by`
     { k: 'shot', who, range }  { k: 'goal' }  { k: 'miss' }
     { k: 'putback', who }                    the attack wins its own rebound
     { k: 'rebound', by }                     the defence takes it
     { k: 'lost', state, how, kind, by, who, band }
   `by` is always a bib of the defending side, `who` of the attack. */
const START_TYPE = { START_CENTRE: 'centre', START_TURNOVER: 'turnover', START_REBOUND: 'rebound' };
export function routeOf(trace) {
  const route = [];
  let pass = null;
  let putback = null;
  for (const st of trace) {
    const s = st.to;
    if (putback && st.carrier) { putback.who = st.carrier; putback = null; }
    if (pass && !TURNOVER_STATES.has(s) && s !== 'FLIGHT' && s !== 'ARRIVE' && s !== 'PENALTY' && !PASS_STATES.has(s)) {
      route.push({ k: 'catch', who: pass.to, band: pass.toBand });
      pass = null;
    }
    if (START_TYPE[s]) route.push({ k: 'start', type: START_TYPE[s], who: st.carrier, band: st.ball });
    else if (CHOOSE_STATES.has(s) && st.decision === 'hold') route.push({ k: 'hold', who: st.carrier });
    else if (PASS_STATES.has(s)) {
      pass = {
        k: 'pass', from: st.carrier, to: st.receiver, fromBand: st.ball, toBand: st.band,
        via: s === 'FEED' ? 'feed' : s === 'CLEAR' ? 'clear' : 'pass', lob: !!st.lob, sep: null,
      };
      route.push(pass);
    } else if (s === 'ARRIVE' && pass) pass.sep = st.sep;
    else if (s === 'PENALTY') route.push({ k: 'penalty', by: st.offender });
    else if (s === 'SHOOT') route.push({ k: 'shot', who: st.shooter, range: st.range });
    else if (s === 'GOAL') route.push({ k: 'goal' });
    else if (s === 'MISS') route.push({ k: 'miss' });
    else if (s === 'PUTBACK') { putback = { k: 'putback', who: null }; route.push(putback); }
    else if (s === 'DEF_REBOUND') route.push({ k: 'rebound', by: st.winner || 'GK' });
    else if (TURNOVER_STATES.has(s)) {
      route.push({
        k: 'lost', state: s, how: st.how || null, kind: st.kind, by: st.winner,
        who: pass ? (s === 'DROPPED' || st.how === 'dropped' || st.how === 'stepped' ? pass.to : pass.from) : st.carrier,
        band: pass ? pass.toBand : st.ball,
      });
      pass = null;
    }
  }
  return route;
}
