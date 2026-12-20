/* THE COURT GRID: where the fourteen players are (mechanistic engine, step 2).

   Runs alongside the pass chain and changes nothing in it yet: the chain
   still decides every pass from its bands. This module only keeps
   positions, so the shapes can be checked against netball before anything
   depends on them (docs/mechanistic-audit.md).

   Frame: the attacking side's. x runs the length of the court, 0 at the end
   the attack defends and GRID.L at the post it attacks; y runs across, 0
   on its left. Metres, on a real court (30.5 × 15.25).

   The grid the engine will read: the chain's five bands (own circle, own
   third, centre third, attacking third, attacking circle) by three
   channels (left, middle, right). A cell is [band, channel].

   Nothing here draws a random number, so the chain's results are exactly
   what they were without it. */

import { LEGAL, OPPOSITE, ATTACK_BIBS, eff, grasp, attentionOf } from './chain.js';

export const GRID = {
  L: 30.5, W: 15.25,
  THIRD: 30.5 / 3,
  CIRCLE_R: 4.9,
  /* Band edges along the length: own circle, own third, centre, attacking
     third, attacking circle. The circles are drawn as their depth. */
  EDGES: [0, 4.9, 30.5 / 3, 2 * 30.5 / 3, 30.5 - 4.9, 30.5],
  CHANNELS: 3,
  /* A real second per chain second (the match clock runs 2.5 times the
     chain's clock: chain-live CLOCK.LIVE). */
  REAL: 2.5,
  /* Running speed, metres a second, from her speed (0..1). */
  RUN_MIN: 3.5, RUN_SPAN: 4.0,
  /* How far a marker stands from her player, and from the passer (the
     obstruction rule's 0.9 m). */
  MARK_GAP: 1.0, PASSER_GAP: 0.9,
};

const POST = [GRID.L, GRID.W / 2];

/* Where a band starts and ends along the length. */
export const bandSpan = (b) => [GRID.EDGES[b], GRID.EDGES[b + 1]];
export function bandAt(x) {
  for (let b = 0; b < 5; b++) if (x < GRID.EDGES[b + 1]) return b;
  return 4;
}
export const channelAt = (y) => Math.min(GRID.CHANNELS - 1, Math.max(0, Math.floor(y / (GRID.W / GRID.CHANNELS))));
export const cellOf = ([x, y]) => [bandAt(x), channelAt(y)];

/* Where a player may go, as bands in the attacking frame. A defender's own
   bands are seen from the other end. */
export const groundOf = (side, bib) => (side === 'atk' ? LEGAL[bib] : LEGAL[bib].map((b) => 4 - b));

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
function keepLegal(side, bib, [x, y]) {
  const g = groundOf(side, bib);
  const lo = bandSpan(Math.min(...g))[0], hi = bandSpan(Math.max(...g))[1];
  const cx = clamp(x, lo + 0.05, hi - 0.05);
  /* Inside a circle she is within its width. */
  const b = bandAt(cx);
  const inCircle = b === 0 || b === 4;
  const half = inCircle ? GRID.CIRCLE_R - 0.1 : GRID.W / 2 - 0.1;
  return [cx, clamp(y, GRID.W / 2 - half, GRID.W / 2 + half)];
}

/* Each bib's usual line across the court, for the side with the ball. */
const LINE = { GS: 7.6, GA: 5.0, WA: 11.5, C: 7.6, WD: 3.8, GD: 10.0, GK: 7.6 };
const bandMid = (b) => (GRID.EDGES[b] + GRID.EDGES[b + 1]) / 2;

/* Where an attacker means to be: in the band the chain has her in, on her
   line. */
function attackTarget(S, bib) {
  const band = S.duel?.[bib]?.band ?? S.bands?.[bib] ?? LEGAL[bib][0];
  return keepLegal('atk', bib, [bandMid(band), LINE[bib]]);
}

const toward = ([x, y], [tx, ty], d) => {
  const dx = tx - x, dy = ty - y, n = Math.hypot(dx, dy) || 1;
  return [x + (dx / n) * d, y + (dy / n) * d];
};

/* Where a marker means to be, from where her player is: goal-side (between
   her and the post), in front (between her and the ball), or beside. On the
   passer: at the obstruction distance, goal-side. */
function defendTarget(S, court, dBib, ball) {
  const aBib = OPPOSITE[dBib];
  const a = court.atk[aBib];
  if (!a) return court.def[dBib];
  if (aBib === S.carrier) return keepLegal('def', dBib, toward(a, POST, GRID.PASSER_GAP));
  const stance = S.duel?.[aBib]?.stance;
  const to = stance === 'front' ? ball : POST;
  return keepLegal('def', dBib, toward(a, to, GRID.MARK_GAP));
}

/* Where everyone stands for a centre pass (the rules): the C in the centre
   circle, everyone else in a third she may play in, behind the transverse
   lines, ready to break into the centre third. */
const CENTRE_START = { GS: 23.5, GA: 21.0, WA: 21.0, C: 15.25, WD: 9.5, GD: 9.5, GK: 5.5 };

/* A fresh court for a possession: for a centre pass, everyone behind her
   line; otherwise everyone where she means to be. (Carried over from the
   last possession in a later step.) */
export function newCourt(S, startType) {
  const court = { t: 0, atk: {}, def: {}, ball: null, snaps: 0, snapDist: 0 };
  for (const bib of ATTACK_BIBS) {
    if (!S.attack[bib]) continue;
    court.atk[bib] = startType === 'centre' ? keepLegal('atk', bib, [CENTRE_START[bib], LINE[bib]]) : attackTarget(S, bib);
  }
  court.ball = court.atk[S.carrier] ? [...court.atk[S.carrier]] : [GRID.L / 2, GRID.W / 2];
  for (const bib of ATTACK_BIBS) {
    if (S.defence[bib]) court.def[bib] = defendTarget(S, court, bib, court.ball);
  }
  return court;
}

const runSpeed = (agent, bib, sit) => GRID.RUN_MIN + GRID.RUN_SPAN * clamp(agent ? eff(agent, 'speed', bib, sit) : 0.5, 0, 1.2);

/* Move everyone on to the chain's clock (S.clock, chain seconds). The girl
   with the ball does not move (footwork). The others run toward where they
   mean to be at their speed. A girl the chain has catching the ball is put
   in the band it says she caught it in: how far that moved her is kept, a
   measure of how far the chain and the court disagree. */
export function advanceCourt(court, S) {
  const dt = Math.max(0, (S.clock - court.t) * GRID.REAL);
  court.t = S.clock;
  const carrier = S.carrier;
  if (court.atk[carrier]) {
    const [x, y] = court.atk[carrier];
    const [lo, hi] = bandSpan(S.ball);
    if (x < lo || x >= hi) {
      const nx = clamp(x, lo + 0.05, hi - 0.05);
      court.snaps++; court.snapDist += Math.abs(nx - x);
      court.atk[carrier] = keepLegal('atk', carrier, [nx, y]);
    }
  }
  const ball = court.atk[carrier] || court.ball;
  for (const bib of ATTACK_BIBS) {
    if (!court.atk[bib] || bib === carrier) continue;
    court.atk[bib] = toward(court.atk[bib], attackTarget(S, bib),
      Math.min(Math.hypot(...attackTarget(S, bib).map((v, i) => v - court.atk[bib][i])), runSpeed(S.attack[bib], bib, S.situation) * dt));
  }
  for (const bib of ATTACK_BIBS) {
    if (!court.def[bib]) continue;
    const tgt = defendTarget(S, court, bib, ball);
    const d = Math.hypot(tgt[0] - court.def[bib][0], tgt[1] - court.def[bib][1]);
    court.def[bib] = toward(court.def[bib], tgt, Math.min(d, runSpeed(S.defence[bib], bib, null) * dt));
  }
  court.ball = [...ball];
}

/* A snapshot for the trace and the visualiser: positions rounded to 10 cm,
   and the cell each one is in. */
export function courtFrame(court) {
  const r = ([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
  const side = (o) => Object.fromEntries(Object.entries(o).map(([b, p]) => [b, r(p)]));
  return { t: +court.t.toFixed(2), ball: r(court.ball), atk: side(court.atk), def: side(court.def) };
}

/* THE RACE TO THE CATCH (step 3). A lead, done as a run: the receiver
   cuts and runs for RACE.LEAD seconds and the ball is thrown to arrive
   where she gets to, the catch point. Every defender races the ball to
   the line it flies on. Her marker starts when she reads the lead (her
   reaction, which the receiver's disguise slows); the others start when
   the ball is thrown, since they watch the ball. A defender who has to
   turn her back on the ball to get there loses RACE.TURN. Within RACE.REACH
   of the ball's line she can get a hand to it.

   The margin is in seconds: how long after the ball arrives the first
   defender would get there. Above zero she is free; below it a defender
   is in time to contest. Each number is a claim about bodies on a court
   (a burst of a second, a reaction of a fifth to half a second, a reach
   of an arm and a lunge, a pass of 12 m/s), not a fit to results.

   Nothing here draws a random number. */

export const RACE = {
  LEAD: 1.0, BURST: 0.7,
  CUT_MIN: 0.1, CUT_SPAN: 0.3,
  REACT_MIN: 0.15, REACT_SPAN: 0.35, DISGUISE: 0.2,
  TURN: 0.3, REACH: 0.9, PASS_SPEED: 12, STEPS: 10,
};

const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const unit = ([x, y]) => { const n = Math.hypot(x, y); return n ? [x / n, y / n] : [0, 0]; };

/* Which way she runs, from the lead the duel chose. Across is towards the
   middle of the court (or, from the middle, the ball's side). */
function leadDir(court, bib, lead, ball) {
  const A = court.atk[bib];
  if (lead === 'forward' || lead === 'roll') return lead === 'roll' ? unit(sub(POST, A)) : [1, 0];
  if (lead === 'back') return [-1, 0];
  if (lead === 'out') return unit(sub(ball, A));
  if (lead === 'hold') return [0, 0];
  const dy = GRID.W / 2 - A[1];
  return [0, Math.abs(dy) > 1 ? Math.sign(dy) : Math.sign(ball[1] - A[1]) || 1];
}

/* The race for receiver `bib`, leading as the duel says, to be caught in
   `band`. Returns the catch point, the flight, and each defender's margin;
   `marker` is her own marker's, `first` the smallest of all. */
export function raceFor(court, S, bib, band, du) {
  const A = court.atk[bib];
  const ball = court.atk[S.carrier] || court.ball;
  if (!A || !ball) return null;
  const a = S.attack[bib], sit = S.situation;
  const inCircle = band === 4;
  const lead = du?.lead || (inCircle ? 'hold' : 'across');
  const cutKey = inCircle ? (lead === 'hold' ? 'holding' : 'leading') : 'leading';
  const cut = RACE.CUT_MIN + RACE.CUT_SPAN * (1 - clamp(eff(a, cutKey, bib, sit), 0, 1));
  const run = runSpeed(a, bib, sit) * RACE.BURST * Math.max(0, RACE.LEAD - cut);
  const u = leadDir(court, bib, lead, ball);
  let C = keepLegal('atk', bib, [A[0] + u[0] * run, A[1] + u[1] * run]);
  const [lo, hi] = bandSpan(band);
  C = keepLegal('atk', bib, [clamp(C[0], lo + 0.05, hi - 0.05), C[1]]);
  const flight = Math.max(0.2, dist(ball, C) / RACE.PASS_SPEED);
  const release = RACE.LEAD - flight;
  /* Her disguise: how well she hides the lead (as the duel reads it). */
  const attA = attentionOf(a, sit);
  const disguise = (inCircle ? grasp(a, 'circleWork') : grasp(a, 'leadTiming')) * attA;
  const dSit = sit ? { ...sit, gap: -(sit.gap || 0) } : null;
  const margins = {};
  for (const dBib of ATTACK_BIBS) {
    const D = court.def[dBib], d = S.defence[dBib];
    if (!D || !d) continue;
    const mine = OPPOSITE[bib] === dBib;
    if (OPPOSITE[S.carrier] === dBib) continue; // on the passer: the tip, in the chain
    const attD = attentionOf(d, dSit);
    const read = mine
      ? avg2(clamp(eff(d, 'marking', dBib, dSit), 0, 1), grasp(d, 'denyFront')) * attD
      : avg2(clamp(eff(d, 'intercepting', dBib, dSit), 0, 1), grasp(d, 'helpCover')) * attD;
    const react = RACE.REACT_MIN + RACE.REACT_SPAN * (1 - read) + (mine ? RACE.DISGUISE * disguise : 0);
    const start = mine ? 0 : Math.max(0, release);
    const v = runSpeed(d, dBib, dSit) * RACE.BURST;
    const toBall = unit(sub(ball, D));
    let best = Infinity;
    for (let i = 0; i <= RACE.STEPS; i++) {
      const s = i / RACE.STEPS;
      const P = [ball[0] + (C[0] - ball[0]) * s, ball[1] + (C[1] - ball[1]) * s];
      const way = sub(P, D);
      const turn = way[0] * toBall[0] + way[1] * toBall[1] < 0 ? RACE.TURN : 0;
      const tD = start + react + turn + Math.max(0, Math.hypot(...way) - RACE.REACH) / v;
      const tB = RACE.LEAD - (1 - s) * flight;
      if (tD - tB < best) best = tD - tB;
    }
    margins[dBib] = best;
  }
  const vals = Object.values(margins);
  return {
    catchAt: C, flight, lead,
    marker: margins[OPPOSITE[bib]] ?? Infinity,
    first: vals.length ? Math.min(...vals) : Infinity,
    margins,
  };
}
const avg2 = (x, y) => (x + y) / 2;
