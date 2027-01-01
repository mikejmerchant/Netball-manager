/* THE COURT BOARD: where the fourteen players are (mechanistic engine).

   The court is a board of 12 rows by 5 channels, about 2.5 m by 3 m a cell,
   and a player is in a cell, not at a point. The cell is part of her
   state: a WA in the pocket has other passes, leads and dangers than one at
   the top of the circle. Nothing here models a ball's flight under gravity,
   an arm's length or a path round a body (that was tried, and a full
   simulation of netball could not be made to work: docs/mechanistic-audit.md,
   the board).

   Frame: the attacking side's. Rows run the length, 0 at the end the
   attack defends and 11 at the post it attacks; channels run across, 0 on
   its left. The lines fall on cell edges:

     rows 0-3   defending third; rows 0-1, channels 1-3 its circle
     rows 4-7   centre third
     rows 8-11  attacking third; rows 10-11, channels 1-3 its circle
                (10-11 in channels 0 and 4: the pockets)

   A cell belongs to one of the chain's five bands (own circle, own third,
   centre third, attacking third, attacking circle), so the rules on who
   may go where are the bands' (LEGAL).

   MOVEMENT IS NEVER A NUMBER OF CELLS A TURN. A race is the chance that one
   transition (her catch in cell B) happens before another (a defender's
   hand there): each side's time to get there, in seconds, from what sets
   it (reaction, reading, speed, stance, distance between cells), and the
   margin's normal spread (chain.js GEO_SIGMA) turns it into odds. Off the
   ball a player moves on toward the cell she means to be in, taking the
   time each step takes at her speed.

   Nothing here draws a random number, so with GEO off the chain's results
   are exactly what they are without the board. */

import { LEGAL, OPPOSITE, ATTACK_BIBS, eff, grasp, attentionOf, heightOf, handSalience, K } from './chain.js';
import { handOf } from './content.js';
import { edgeOf, EDGE_FROM, AREAS, REACH, areaIndex, areaOf, sideOf, shapeOf, allocate, inShape, passOf, onRelease, onCatch } from './zone.js';

export const GRID = {
  L: 30.5, W: 15.25,
  THIRD: 30.5 / 3,
  CIRCLE_R: 4.9,
  ROWS: 12, CHANNELS: 5,
  ROW_L: 30.5 / 12, CH_W: 15.25 / 5,
  /* Real seconds per chain second off the court (the match clock runs 2.5
     times the chain's clock: chain-live CLOCK.LIVE). On the court (GEO) the
     chain's clock is real seconds and this is not used. */
  REAL: 2.5,
  /* Running speed, metres a second, from her speed (0..1). */
  RUN_MIN: 3.5, RUN_SPAN: 4.0,
  /* How many rows up the court a girl who breaks early is when the ball is
     won. */
  GO_STEP: 1,
};

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const avg2 = (x, y) => (x + y) / 2;
/* The situation as a defender reads it in the race (the strength gap from
   her side), made once for each situation. */
const D_SIT = new WeakMap();
function dSitOf(sit) {
  if (!sit) return null;
  let d = D_SIT.get(sit);
  if (!d || d.margin !== sit.margin || d.quarter !== sit.quarter || d.gap !== -(sit.gap || 0)) { d = { ...sit, gap: -(sit.gap || 0) }; D_SIT.set(sit, d); }
  return d;
}

/* The band of a cell [row, channel]. */
export function bandOfCell([r, c]) {
  const wide = c === 0 || c === GRID.CHANNELS - 1;
  if (r <= 1 && !wide) return 0;
  if (r <= 3) return 1;
  if (r <= 7) return 2;
  if (r >= 10 && !wide) return 4;
  return 3;
}
/* A cell's centre in metres: only for the time it takes to get from one
   cell to another. */
export const centre = ([r, c]) => [(r + 0.5) * GRID.ROW_L, (c + 0.5) * GRID.CH_W];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const unit = ([x, y]) => { const n = Math.hypot(x, y); return n ? [x / n, y / n] : [0, 0]; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const CELL_D = (() => {
  const t = new Float64Array(GRID.ROWS * GRID.CHANNELS * GRID.ROWS * GRID.CHANNELS), n = GRID.ROWS * GRID.CHANNELS;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const a = centre([Math.floor(i / GRID.CHANNELS), i % GRID.CHANNELS]), b = centre([Math.floor(j / GRID.CHANNELS), j % GRID.CHANNELS]);
    t[i * n + j] = dist(a, b);
  }
  return t;
})();
const N_CELLS = GRID.ROWS * GRID.CHANNELS;
const cellIdx = (k) => (Number.isInteger(k[0]) && Number.isInteger(k[1]) && k[0] >= 0 && k[0] < GRID.ROWS && k[1] >= 0 && k[1] < GRID.CHANNELS ? k[0] * GRID.CHANNELS + k[1] : -1);
/* Distance between two cells' centres (a table for the board's cells). */
export const cellDist = (a, b) => {
  const i = cellIdx(a), j = cellIdx(b);
  return i < 0 || j < 0 ? dist(centre(a), centre(b)) : CELL_D[i * N_CELLS + j];
};
/* Each cell's centre by index (the same numbers as centre()), for the
   race's inner loops. */
const CX = new Float64Array(N_CELLS), CY = new Float64Array(N_CELLS);
for (let i = 0; i < N_CELLS; i++) { const q = centre([Math.floor(i / GRID.CHANNELS), i % GRID.CHANNELS]); CX[i] = q[0]; CY[i] = q[1]; }
const same = (a, b) => !!a && !!b && a[0] === b[0] && a[1] === b[1];
const f2 = (x) => +x.toFixed(2);

const CELLS = [];
for (let r = 0; r < GRID.ROWS; r++) for (let c = 0; c < GRID.CHANNELS; c++) CELLS.push([r, c]);
const POST = [GRID.ROWS - 1, 2];
/* The post itself, on the goal line (metres): goal-side of a shooter in
   the post's cell is still between her and it. */
const POST_AT = [GRID.ROWS * GRID.ROW_L, GRID.CHANNELS * GRID.CH_W / 2];
/* The centre's spot at a centre pass: in the centre circle, on the centre
   line, between two rows of cells. Until the first pass is caught the ball
   is thrown from here, not from the middle of her cell (as with POST_AT). */
const CENTRE_SPOT = [GRID.ROWS * GRID.ROW_L / 2, GRID.CHANNELS * GRID.CH_W / 2];
const passFrom = (S, P) => (S.centreFirst ? CENTRE_SPOT : centre(P));

/* From metres (the visualiser, the tests): the cell, and its band. */
export const cellAt = ([x, y]) => [clamp(Math.floor(x / GRID.ROW_L), 0, GRID.ROWS - 1), clamp(Math.floor(y / GRID.CH_W), 0, GRID.CHANNELS - 1)];
export const cellOf = (q) => { const k = cellAt(q); return [bandOfCell(k), k[1]]; };
export const bandAt = (x) => bandOfCell(cellAt([x, GRID.W / 2]));

/* Where a player may go, as bands in the attacking frame. A defender's own
   bands are seen from the other end. */
export const groundOf = (side, bib) => (side === 'atk' ? LEGAL[bib] : LEGAL[bib].map((b) => 4 - b));
/* The same, as a table: may `side`'s `bib` stand in band b? (LEGAL is read
   when first asked: this module and chain.js import each other.) */
let GROUND = null;
function mayStand(side, bib, b) {
  if (!GROUND) {
    GROUND = { atk: {}, def: {} };
    for (const k of Object.keys(LEGAL)) {
      GROUND.atk[k] = [0, 1, 2, 3, 4].map((x) => LEGAL[k].includes(x));
      GROUND.def[k] = [0, 1, 2, 3, 4].map((x) => LEGAL[k].includes(4 - x));
    }
  }
  return GROUND[side][bib][b];
}

/* The nearest cell to `k` that `side`'s `bib` may stand in (and, with
   `band`, in that band). The search is the same for a cell of the board
   every time, so it is kept. */
const KEEP_MEMO = new Map();
function keepLegal(side, bib, k, band = null) {
  const bk = bandOfCell(k);
  if (mayStand(side, bib, bk) && (band == null || bk === band)) return k;
  const i = cellIdx(k);
  const key = i < 0 ? null : `${side}${bib}${i},${band}`;
  let best = key ? KEEP_MEMO.get(key) : undefined;
  if (best === undefined) {
    best = null;
    let bd = Infinity;
    for (const q of CELLS) {
      const bq = bandOfCell(q);
      if (!mayStand(side, bib, bq) || (band != null && bq !== band)) continue;
      const d = cellDist(q, k);
      if (d < bd - 1e-9) { bd = d; best = q; }
    }
    if (key) KEEP_MEMO.set(key, best);
  }
  return best ? [...best] : k;
}

/* Each bib's usual channel. */
const LANE = { GS: 2, GA: 1, WA: 3, C: 2, WD: 1, GD: 3, GK: 2 };
const BAND_MID = [1, 3, 6, 9, 10];
/* Off the ball an attacker supports it: in the band the chain has her in,
   in her channel, as near as that band lets her to AHEAD rows up the court
   from the ball. The C, WD and the backs come close (two rows, about 5 m:
   a pass she can be given); the WA and GA hold the space further up (four
   rows), ready to drive; the GS stays on the post. */
export const SUPPORT = { AHEAD: 2, FRONT: 2 };
function attackTarget(S, bib, court = null) {
  const band = S.duel?.[bib]?.band ?? S.bands?.[bib] ?? LEGAL[bib][0];
  const ballRow = court?.ball ? court.ball[0] : 6;
  /* The C supports from where her role puts her (S.c, chain.js C_ROLES). */
  const ahead = bib === 'C' && S.c ? S.c.row : bib === 'WA' || bib === 'GA' ? SUPPORT.FRONT : SUPPORT.AHEAD;
  /* The GA's role (S.ga, scoring): who works the post in the circle; the
     other shooter holds at the top of it. */
  if (S.ga && band === 4 && (bib === 'GS' || bib === 'GA') && postHolder(S) === 'GA') {
    return keepLegal('atk', bib, bib === 'GA' ? [...POST] : [GRID.ROWS - 2, LANE[bib]], band);
  }
  const want = bib === 'GS' ? GRID.ROWS - 1 : clamp(ballRow + ahead, 0, GRID.ROWS - 1);
  return keepLegal('atk', bib, [want, LANE[bib]], band);
}
/* Who has the post: the GS (scoring low), the GA (high), or whichever won
   it this time into the attacking third (mid: the pair rotate, S.postGA). */
function postHolder(S) {
  const lv = S.ga?.scoring;
  if (lv === 'high') return 'GA';
  return lv === 'mid' && S.postGA ? 'GA' : 'GS';
}

/* Where a marker means to be: in her player's cell. Which side of her she
   is on (goal-side, in front, dropped off, shaded) is her stance, the
   chain's (S.duel), not a place on the board. A defender with a place in a
   zone's shape means to be there instead. */
function defendTarget(S, court, dBib) {
  const z = zoneOn(S) ? court.zone?.jobs[dBib] : null;
  if (z?.station) return z.station;
  const a = court.atk[OPPOSITE[dBib]];
  return a ? keepLegal('def', dBib, a) : court.def[dBib];
}


/* A ZONE (the defence plan "zone", on the court). The tactics are zone.js:
   the court in ten areas, five responsibilities, six states, the shape and
   who takes which. This is where they meet the board:

   - WHO IS IN IT. Their GS, GA, WA, C, WD and GD, each wherever the rules
     let her stand. Their GK stays on our GS, and a defender whose own
     player is in the circle stays on her (the shooting area is marked
     player to player, by the circle's own duel). A defender the shape has
     no place for plays her own player.
   - WHERE THEY STAND. Each defender in the shape means to be at her
     responsibility's place in it (zone.js shapeOf) and goes there at her
     own speed, as every defender goes anywhere (advanceCourt). The shape
     is formed again when the ball is caught, and already when it is thrown
     forward or across the court (the defence can see where it is going).
     A ball played back does not move it: the shape is set where it stands
     and waits. Nobody is moved: a job is somewhere to run to. With the
     ball in the middle channel its side is the side it was last on, and
     before it has been on either, the side of the carrier's strong hand.
   - THE DELAY. A defender whose job has changed takes a moment to see it
     before she moves (zoneDelay): the time it takes any player to see play
     change and go (TRANS), by her understanding of cover, shorter the
     better drilled the plan; twice that if the job is new to her (a
     handover has to be called as well as seen). So a ball moved quickly
     finds the shape still arriving. Her reaction to a pass is not slowed:
     she is watching the ball.
   - WHAT THEY CAN DO ABOUT A PASS. The race decides it, from where each
     defender really is (raceFor). The zone only says who goes: a defender
     in the shape goes for a pass's lane if her responsibility reaches an
     area the ball crosses, and for its catch if it reaches the area it is
     caught in (zone.js influence), two separate questions with two
     separate margins. An attacker whose own marker is in the shape has no
     marker, unless a defender of the shape is standing where she stands.
   - THE BALL. The defender pressing the ball is whoever the shape gave it
     to (onBall): on the carrier she has her arms over the ball as any
     marker of a passer does (the tip, tipRace).

   No number here belongs to the zone but ZONE.DRILL. */
/* Their GS, GA, WA, C, WD and GD (the defence is keyed by each defender's
   own bib; OPPOSITE is her player). */
const ZONE_POOL = ['GS', 'GA', 'WA', 'C', 'WD', 'GD'];
/* DRILL: the share of her delay a perfectly drilled plan takes off. */
export const ZONE = { DRILL: 0.5 };
/* PROTECT THE CIRCLE EDGE (the plan whose key is 'pressureFeed', kept so that
   saved careers need no change). One on one until the ball is in the
   attacking third, or thrown forward or across to there; then their WD and C
   leave their players and hold the edge of the circle as a zone of two
   (zone.js edgeOf), and the rest stay one on one. When the ball goes back out
   they return to their players. `S.edgeHeld` says whether they are holding it
   now; while they are, everything that asks zoneOn treats it as a zone. */
export const edgeOn = (S) => !!(K.GEO && S.defPlan?.defenceStyle === 'pressureFeed');
export const zoneOn = (S) => !!(K.GEO && (S.defPlan?.defenceStyle === 'zone' || (S.edgeHeld && edgeOn(S))));
const EDGE_POOL = ['WD', 'C'];
/* How long a defender takes to see that her job has changed, before she
   moves (seconds). */
export function zoneDelay(S, bib) {
  const drilled = clamp(((S.defPull ?? 0.65) - 0.3) / 0.7, 0, 1);
  return (TRANS.MIN + TRANS.SPAN * (1 - grasp(S.defence[bib], 'helpCover'))) * (1 - ZONE.DRILL * drilled);
}
/* The shape formed on `focus` (the ball, or where a pass in the air is
   going) for `state`: who has which job (court.zone.jobs), and the delay
   before each defender whose job has changed moves (court.zone.hold).
   Within a state, with the ball on the same side, everyone keeps her job
   while she may still do it; on a change of state, or of the ball's side
   (ball side and weak side are then other places), the jobs are shared
   out afresh, all together (zone.js allocate), a new job costing its
   handover so that nobody swaps for nothing. */
function zoneForm(court, S, state, focus, cause, fired = [], bib = S.carrier) {
  /* The ball's side, before it has been on either: the side of the
     carrier's strong hand, where her pass most easily goes. */
  const Z = (court.zone ||= { state: null, side: handOf(S.attack[S.carrier]?.player) === 'L' ? -1 : 1, jobs: {}, hold: {}, log: [] });
  const f = [Math.round(focus[0]), Math.round(focus[1])];
  const side = sideOf(f), flipped = !!side && side !== Z.side && Z.state != null;
  if (side) Z.side = side;
  const edge = edgeOn(S);
  const shape = !edge ? shapeOf(state, f, Z.side, SUPPORT.AHEAD) : f[0] >= EDGE_FROM ? edgeOf(f, Z.side, !EDGE_POOL.includes(OPPOSITE[bib])) : [];
  if (edge) S.edgeHeld = shape.length > 0;
  const pool = (edge ? EDGE_POOL : ZONE_POOL).filter((b) => S.defence[b] && court.def[b] && !(court.atk[OPPOSITE[b]] && bandOfCell(court.atk[OPPOSITE[b]]) === 4));
  const may = (b, q) => mayStand('def', b, bandOfCell(q));
  const who = {};
  if (state === Z.state && !flipped) {
    for (const b of pool) {
      const slot = Z.jobs[b] && shape.find((x) => x.role === Z.jobs[b].role);
      if (slot && may(b, slot.station)) who[slot.role] = b;
    }
  }
  const kept = new Set(Object.values(who));
  const delay = {};
  for (const b of pool) delay[b] = zoneDelay(S, b);
  Object.assign(who, allocate(shape.filter((x) => !who[x.role]), pool.filter((b) => !kept.has(b)), (b, slot) => (may(b, slot.station)
    ? cellDist(court.def[b], slot.station) / runSpeed(S.defence[b], b, null) + (Z.jobs[b]?.role === slot.role ? 0 : delay[b]) : null)));
  const jobs = {};
  for (const x of shape) {
    const b = who[x.role];
    if (b) { const area = areaIndex(x.station); jobs[b] = { role: x.role, also: x.also, station: x.station, area, reach: REACH[area] }; }
  }
  for (const b of ATTACK_BIBS) {
    if (!S.defence[b] || !court.def[b] || jobs[b]) continue;
    const own = court.atk[OPPOSITE[b]];
    jobs[b] = { role: edge ? 'own_player' : b === 'GK' || (own && bandOfCell(own) === 4) ? 'shooting_area' : 'own_player', also: [], station: null, area: null, reach: 0 };
  }
  /* At the start of a possession everyone is already reading the change of
     hands (court.wait); after that, a changed job is seen before it is run to. */
  if (cause !== 'start') {
    for (const b of Object.keys(jobs)) {
      const was = Z.jobs[b] || (edge ? { role: 'own_player', station: null } : null), now = jobs[b];
      const fresh = !was || was.role !== now.role;
      if (fresh || (now.station && !same(was.station, now.station))) Z.hold[b] = Math.max(Z.hold[b] || 0, zoneDelay(S, b) * (fresh ? 2 : 1));
    }
  }
  Z.state = state; Z.focus = f; Z.jobs = jobs;
  /* For the trace and the tests: the state, what moved it, and who has what. */
  Z.frame = {
    state, at: cause, events: fired.map((e) => e.event), side: Z.side < 0 ? 'left' : 'right',
    /* The area the ball is in, and the area the shape is formed on. */
    ball: areaOf(court.atk[S.carrier] || court.ball || f), on: areaOf(f),
    roles: Object.fromEntries(Object.entries(jobs).map(([b, j]) => [b, j.role])),
    /* A job that is two responsibilities at once (held at the same place). */
    also: Object.fromEntries(Object.entries(jobs).filter(([, j]) => j.also.length).map(([b, j]) => [b, j.also])),
    areas: Object.fromEntries(Object.entries(jobs).filter(([, j]) => j.station).map(([b, j]) => [b, AREAS[j.area]])),
    stations: Object.fromEntries(Object.entries(jobs).filter(([, j]) => j.station).map(([b, j]) => [b, j.station])),
  };
  Z.log.push({ t: +court.t.toFixed(2), ...Z.frame, fired, focus: f });
}
/* A possession begins: the shape is set on the ball. */
export function zoneStart(court, S) {
  S.edgeHeld = false;
  if (edgeOn(S)) { court.zone = null; if (court.ball && court.ball[0] >= EDGE_FROM && bandOfCell(court.ball) !== 4) zoneForm(court, S, 'CIRCLE_PROTECTION', court.ball, 'start'); return; }
  if (!zoneOn(S) || !court.ball) return;
  court.zone = null;
  zoneForm(court, S, 'SET_SHAPE', court.ball, 'start');
}
/* The ball is thrown to cell `to`. A pass up the court or across it moves
   the shape's state at once, and the shape forms on where the ball is
   going; any other pass is waited for. Returns the pass as the zone reads
   it (zone.js passOf). */
export function zoneRelease(court, S, to, bib = null) {
  const from = court.atk[S.carrier] || court.ball;
  if (edgeOn(S)) {
    if (!from || !to || to[0] < EDGE_FROM || bandOfCell(to) === 4) return null;
    const p = passOf(from, to, laneCells(from, to));
    if (p.direction === 'forward' || p.switched) zoneForm(court, S, 'CIRCLE_PROTECTION', to, 'release', [], bib || S.carrier);
    return p;
  }
  if (!zoneOn(S) || !court.zone || !from || !to) return null;
  const pass = passOf(from, to, laneCells(from, to));
  const { state, fired } = onRelease(court.zone.state, pass, court.zone.side);
  if (fired.length) zoneForm(court, S, state, to, 'release', fired);
  return pass;
}
/* The ball is caught in cell `to`, thrown from `from`: the state moves on
   what the pass was, and the shape forms on the new carrier. A ball played
   back sets the shape (SET_SHAPE) where it stands: it is not formed again
   on a ball that has gone away from the goal it defends, so nobody chases
   it up the court. */
export function zoneCatch(court, S, from, to) {
  if (edgeOn(S)) {
    if (!to || bandOfCell(to) === 4) return null;
    if (to[0] >= EDGE_FROM || S.edgeHeld) zoneForm(court, S, to[0] >= EDGE_FROM ? 'CIRCLE_PROTECTION' : 'SET_SHAPE', to, 'catch');
    return null;
  }
  if (!zoneOn(S) || !court.zone || !to) return null;
  const pass = from ? passOf(from, to, laneCells(from, to)) : null;
  const { state, fired } = pass ? onCatch(court.zone.state, pass) : { state: court.zone.state, fired: [] };
  const stays = state === 'SET_SHAPE' && pass?.direction === 'backward' && court.zone.focus;
  zoneForm(court, S, state, stays ? court.zone.focus : to, 'catch', fired);
  return pass;
}
/* The defender on the ball: one on one, the carrier's opposite number. In a
   zone, whoever has the job of pressing it; if nobody has, the carrier's
   opposite number, who is on her only if she happens to stand there. */
export function onBall(S, court) {
  const own = OPPOSITE[S.carrier];
  const jobs = court && zoneOn(S) ? court.zone?.jobs : null;
  if (!jobs) return own;
  if (edgeOn(S)) return markerOf(S, court, S.carrier) || own;
  for (const b of ZONE_POOL) if (jobs[b] && (jobs[b].role === 'ball_pressure' || jobs[b].also.includes('ball_pressure'))) return b;
  return own;
}
/* Her marker. One on one, her opposite number. In a zone, her opposite
   number if she is playing her (outside the shape); otherwise whoever of
   the shape stands where she stands, reading her as any marker would; and
   if nobody does, nobody (null): the shape's defenders go for the ball,
   not for her. */
export function markerOf(S, court, bib) {
  const own = OPPOSITE[bib];
  const jobs = zoneOn(S) ? court.zone?.jobs : null;
  if (!jobs || !jobs[own] || !inShape(jobs[own].role)) return own;
  const A = court.atk[bib];
  if (A) for (const d of ZONE_POOL) if (jobs[d] && inShape(jobs[d].role) && court.def[d] && same(court.def[d], A)) return d;
  return null;
}

/* A SPARE defender: one of the shape with nobody to mark, so she stands off
   and watches the ball. (In a zone a defender has a player only while an
   attacker stands where she stands; one on one everybody has one.) She goes
   for a ball in her lane once it is in the air, and wins it more often than a
   marker lunging at it with an eye on her own player (chain.js LANE_SPARE);
   and because she stands off, the passer may not allow for her (assess). */
export function isSpare(S, court, dBib) {
  if (!court || !zoneOn(S)) return false;
  for (const b of ATTACK_BIBS) if (S.attack[b] && markerOf(S, court, b) === dBib) return false;
  return true;
}

/* A marker's stance on her player, for the race to weigh: her cell (her
   player's), and the side she guards. */
export function markSpot(cell, stance, ball, shadeY = 0, dir = null) {
  return { cell: cell ? [...cell] : null, stance, shadeY, dir };
}

/* Where everyone stands for a centre pass (the rules): the C in the centre
   circle, everyone else in a third she may play in, behind the transverse
   lines. */
const CENTRE_START = { GS: [9, 2], GA: [8, 1], WA: [8, 3], C: [6, 2], WD: [3, 1], GD: [3, 3], GK: [2, 2] };

/* A fresh court for a possession: for a centre pass, everyone behind her
   line; after a turnover or a rebound, everyone where the last possession
   left her (`from`, already in this side's frame), the side that lost it
   out of position, and nobody moving until she has seen it change hands. */
export function newCourt(S, startType, from = null) {
  const court = { t: 0, atk: {}, def: {}, ball: null, snaps: 0, snapDist: 0, wait: { atk: {}, def: {} }, prog: { atk: {}, def: {} } };
  const carried = startType !== 'centre' && from;
  for (const bib of ATTACK_BIBS) {
    if (!S.attack[bib]) continue;
    /* The split line: WA and GA stacked together on the line (S.stack). */
    let at = startType === 'centre' && S.stack && (bib === 'WA' || bib === 'GA') ? [8, 2] : CENTRE_START[bib];
    /* A transition GA (her role) starts on the centre's stronger side, the
       WA on the other. */
    if (startType === 'centre' && !S.stack && S.ga?.transition === 'high' && (bib === 'WA' || bib === 'GA')) {
      const strong = handOf(S.attack.C?.player) === 'L' ? 1 : GRID.CHANNELS - 2;
      at = [8, bib === 'GA' ? strong : GRID.CHANNELS - 1 - strong];
    }
    court.atk[bib] = startType === 'centre' ? keepLegal('atk', bib, at)
      : carried && from.atk[bib] ? keepLegal('atk', bib, from.atk[bib]) : null;
  }
  /* Off the ball, those not yet placed support it. */
  if (!court.atk[S.carrier] && S.attack[S.carrier]) court.atk[S.carrier] = keepLegal('atk', S.carrier, [BAND_MID[S.ball ?? 2], LANE[S.carrier]], S.ball ?? null);
  court.ball = court.atk[S.carrier] ? [...court.atk[S.carrier]] : [6, 2];
  for (const bib of ATTACK_BIBS) if (S.attack[bib] && !court.atk[bib]) court.atk[bib] = attackTarget(S, bib, court);
  /* The ball is in the carrier's cell, in the band the chain says. */
  if (court.atk[S.carrier] && S.ball != null && bandOfCell(court.atk[S.carrier]) !== S.ball) court.atk[S.carrier] = keepLegal('atk', S.carrier, court.atk[S.carrier], S.ball);
  court.ball = court.atk[S.carrier] ? [...court.atk[S.carrier]] : [6, 2];
  for (const bib of ATTACK_BIBS) {
    if (!S.defence[bib]) continue;
    court.def[bib] = carried && from.def[bib] ? keepLegal('def', bib, from.def[bib])
      : startType === 'centre' && court.atk[OPPOSITE[bib]] ? keepLegal('def', bib, court.atk[OPPOSITE[bib]]) : defendTarget(S, court, bib);
  }
  /* A dead ball (a throw-in, a free pass): everyone heard the whistle, so
     nobody waits to see it change hands. */
  if (carried && !S.dead) {
    for (const [side, ag] of [['atk', S.attack], ['def', S.defence]]) {
      for (const bib of Object.keys(court[side])) {
        if (side === 'atk' && bib === S.carrier) continue;
        /* She broke the moment it was won (go at once): already going. */
        if (side === 'atk' && from.gone?.includes(bib)) continue;
        court.wait[side][bib] = turnReaction(ag[bib]);
      }
    }
  }
  zoneStart(court, S);
  return court;
}

/* How long she takes to see the ball change hands and go: quicker the better
   she understands transition. */
export const TRANS = { MIN: 0.2, SPAN: 0.6 };
const turnReaction = (a) => TRANS.MIN + TRANS.SPAN * (1 - grasp(a, 'transition'));

/* The court at the end of a possession, as the other side sees it: their
   attack is this side's defence, and the board turned round. */
export function handOver(court) {
  const turn = ([r, c]) => [GRID.ROWS - 1 - r, GRID.CHANNELS - 1 - c];
  const side = (o) => Object.fromEntries(Object.entries(o).map(([b, q]) => [b, turn(q)]));
  return { atk: side(court.def), def: side(court.atk), gone: [...(court.gone || [])] };
}

/* A defender breaks early, before the ball is won (go at once): she is a
   row up the court towards the goal her side attacks, out of the lane, and
   if the ball is not won she has to get back. */
export function breakEarly(court, bib, inTime = true) {
  const D = court.def[bib];
  if (!D || !inTime) return;
  court.def[bib] = keepLegal('def', bib, [Math.max(0, D[0] - GRID.GO_STEP), D[1]]);
  (court.gone ||= new Set()).add(bib);
}

const runSpeed = (agent, bib, sit) => GRID.RUN_MIN + GRID.RUN_SPAN * clamp(agent ? eff(agent, 'speed', bib, sit) : 0.5, 0, 1.2);

/* Her next cell on the way to `to`: a neighbouring cell she may stand in,
   the nearest to it. */
function stepToward(side, bib, k, to) {
  let best = k, bd = cellDist(k, to);
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    const q = [k[0] + dr, k[1] + dc];
    if ((!dr && !dc) || q[0] < 0 || q[0] >= GRID.ROWS || q[1] < 0 || q[1] >= GRID.CHANNELS) continue;
    if (!mayStand(side, bib, bandOfCell(q))) continue;
    const d = cellDist(q, to);
    if (d < bd - 1e-9) { bd = d; best = q; }
  }
  return best;
}

/* Move everyone on to the chain's clock (S.clock). The girl with the ball
   does not move (footwork). The others go on toward the cell they mean to
   be in: each step to a neighbouring cell takes its distance over her
   speed, and time left over carries to the next. A girl the chain has
   catching the ball is in the band it says she caught it in: a move to
   make that so is counted (snaps), a measure of how far the chain and the
   board disagree. */
export function advanceCourt(court, S) {
  const dt = Math.max(0, (S.clock - court.t) * (S.realTime ? 1 : GRID.REAL));
  court.t = S.clock;
  const carrier = S.carrier;
  const prog = (court.prog ||= { atk: {}, def: {} });
  if (court.atk[carrier] && S.ball != null && bandOfCell(court.atk[carrier]) !== S.ball) {
    const was = court.atk[carrier];
    court.atk[carrier] = keepLegal('atk', carrier, was, S.ball);
    court.snaps++; court.snapDist += cellDist(was, court.atk[carrier]);
  }
  /* A defender in a zone who has just been given a job sees it first
     (court.zone.hold): that runs alongside any turning round she still has
     to do, not after it. */
  const hold = court.zone?.hold;
  const moving = (side, bib) => {
    const w = court.wait?.[side]?.[bib] || 0;
    if (w) court.wait[side][bib] = Math.max(0, w - dt);
    const h = (side === 'def' && hold?.[bib]) || 0;
    if (h) hold[bib] = Math.max(0, h - dt);
    return Math.max(0, dt - Math.max(w, h));
  };
  const go = (side, bib, to, v) => {
    let t = (prog[side][bib] || 0) + moving(side, bib);
    let k = court[side][bib];
    for (let i = 0; i < 24; i++) {
      const n = stepToward(side, bib, k, to);
      if (same(n, k)) { t = 0; break; }
      const need = cellDist(k, n) / v;
      if (t < need) break;
      t -= need; k = n;
    }
    court[side][bib] = k;
    prog[side][bib] = t;
  };
  for (const bib of ATTACK_BIBS) {
    if (!court.atk[bib] || bib === carrier) continue;
    go('atk', bib, court.leadTo?.[bib] || attackTarget(S, bib, court), runSpeed(S.attack[bib], bib, S.situation));
  }
  for (const bib of ATTACK_BIBS) {
    if (!court.def[bib]) continue;
    go('def', bib, defendTarget(S, court, bib), runSpeed(S.defence[bib], bib, null));
  }
  court.ball = [...(court.atk[carrier] || court.ball)];
  turnSides(court, S, dt);
}

/* WHERE A MARKER IS ROUND HER PLAYER. Her stance says which side of her
   player she wants (in front, goal-side, shaded); the ball's moving changes
   where that is. She gets there by going round her player, about SIDE_R
   out, at her speed: so a ball that moves faster than she can get round
   leaves her part way, and a fronting marker has to work to stay in front.
   court.side is the side she has got to, a direction from her player. */
function wantSide(S, court, dBib) {
  const aBib = OPPOSITE[dBib], A = court.atk[aBib];
  if (!A || aBib === S.carrier) return null;
  const du = S.duel?.[aBib];
  const g = guardOf(du?.stance ?? 'goal', A, court.atk[S.carrier] || court.ball, du?.shadeY || 0, du?.denyDir);
  return g[0] || g[1] ? g : null;
}
function turnSides(court, S, dt) {
  const side = (court.side ||= {});
  for (const dBib of Object.keys(court.def)) {
    const want = wantSide(S, court, dBib);
    if (!want) continue;
    const cur = side[dBib];
    if (!cur) { side[dBib] = want; continue; }
    const t = Math.max(0, dt - (court.wait?.def?.[dBib] || 0));
    const step = runSpeed(S.defence[dBib], dBib, null) * t / RACE.SIDE_R;
    const ang = Math.acos(clamp(dot(cur, want), -1, 1));
    if (ang <= step + 1e-9) { side[dBib] = want; continue; }
    /* Turn by `step` radians toward `want`, the shorter way round. */
    const sgn = cur[0] * want[1] - cur[1] * want[0] >= 0 ? 1 : -1;
    const cs = Math.cos(step), sn = Math.sin(step) * sgn;
    side[dBib] = [cur[0] * cs - cur[1] * sn, cur[0] * sn + cur[1] * cs];
  }
}

/* A snapshot for the trace and the visualiser: each player's cell, and the
   centre of it in metres (a marker drawn a little goal-side of her
   player's centre, so both show). */
export function courtFrame(court) {
  const r1 = (v) => Math.round(v * 10) / 10;
  const at = (k, dx = 0) => { const [x, y] = centre(k); return [r1(x + dx), r1(y)]; };
  const side = (o, dx) => Object.fromEntries(Object.entries(o).map(([b, k]) => [b, at(k, dx)]));
  const cells = (o) => Object.fromEntries(Object.entries(o).map(([b, k]) => [b, [...k]]));
  return { t: +court.t.toFixed(2), ball: at(court.ball), atk: side(court.atk, 0), def: side(court.def, 0.6), cells: { atk: cells(court.atk), def: cells(court.def) },
    /* A zone's state and who has which job, as it last formed. */
    ...(court.zone?.frame ? { zone: court.zone.frame } : {}) };
}

/* THE RACE TO THE CATCH. A lead takes the receiver from her cell A to a
   neighbouring cell C (or keeps her in A, holding); the ball is thrown to
   arrive as she does. Each defender's chance is the time she needs to get
   a hand to it there, or to the ball on its way, against the ball's time:
   - the receiver gets to C after her cut (her leading or holding, and the
     dummy she sells) and the run between the cells at her burst;
   - her marker reads the lead (her reaction, slowed by the dummy) and goes
     with her. Her stance decides her way there: a lead to the side she
     guards she is already on (GUARD nearer); a lead the other way she has
     to get round her player (AROUND, and wider the more the holder seals
     her). Seeing the ball thrown, she can also go for it then;
   - a help defender watches the ball: she goes when it is thrown, from her
     cell, to the cells it crosses (the lane);
   - anyone still turning round after a change of possession adds what is
     left of her reaction;
   - anywhere in her own cell, or within COVER of its centre, she can get
     a hand to it: a cell is a place, not a point;
   - a lob flies slower and over the lane, but not over the ends.
   A margin is in seconds: how long after the ball a defender gets there.
   Above zero the ball beats her; below it she is in time. `sep` is the
   first defender at the catch, `lanes` each help defender's best chance on
   the way. The chain turns them into odds (passOdds). */
export const RACE = {
  /* A lead's nominal length (the lead cycle), her burst (a share of her top
     speed over a first few strides), the cut. */
  LEAD: 1.0, BURST: 0.7,
  /* A set screen (screen_and_free): the time a marker loses going the long
     way round a team-mate standing in her path, at most (about a second). */
  SCREEN: 1.0,
  /* The split line: how far a marker who guessed the wrong way is behind. */
  STACK: 1.0,
  CUT_MIN: 0.1, CUT_SPAN: 0.3,
  REACT_MIN: 0.15, REACT_SPAN: 0.35, DISGUISE: 0.35, FEINT: 0.15,
  /* Turning her back on the ball to chase it. */
  TURN: 0.3,
  /* What a cell is worth to a defender in it: how far from its centre she
     can still get a hand to the ball (metres). */
  COVER: 1.0,
  /* The stance, in metres of her way to the ball once it is thrown: a lead
     to the side she guards leaves her GUARD nearer, one away from it TRAIL
     further; getting round her player to the ball's side, up to AROUND,
     and SEAL more the better a holder wins the push. Dropped off
     goal-side, DEEP_GUARD nearer behind and DEEP_GAP further in front. */
  GUARD: 1.0, TRAIL: 1.0, AROUND: 1.5, SIDE_R: 1.0, SEAL: 1.0, DEEP_GUARD: 2.0, DEEP_GAP: 2.0,
  /* Shaded across to her strong hand: how far her guard turns that way. */
  SHADE: 0.5,
  /* A flat pass's pace: PASS_SPEED for a passer at the calibration's anchor
     (strength 16, accuracy 0.8), PASS_SPAN more per unit of accuracy: a
     better passer throws a harder, flatter ball. A lob is slower whoever
     throws it. */
  PASS_SPEED: 12, PASS_SPAN: 5, PASS_AT: 0.8, LOB_SPEED: 8, LOB_LOW: 0.2,
  /* The safe ball (a brief: take the safe ball): thrown at this pace, so
     it is placed better (RACE.AIM_*) and gives the defence longer. */
  SAFE_SPEED: 9,
  /* The double move's first half; hesitation, as a brief she only half
     knows (stretched: half of it) or does not know (floundering). */
  DOUBLE: 0.4, MISTIME: 0.25,
  /* How much less she can take, or move the ball, on her weak hand. */
  WEAK_REACH: 0.4,
  /* THE AIM. A throw leaves the hand a little off line: its error at the
     catch is spread round the target with a standard deviation of
     AIM_MIN + AIM_SPAN × (1 − accuracy) radians, times the distance between
     the cells, times its pace against a flat 12 m/s pass. It is missed if
     it lands beyond what she can take (CATCH_R, and ADJUST more if she has
     time to move to it). Set from the evidence (docs/mechanistic-audit.md):
     a pro misplaces about 0.5-1% of passes, a good semi-pro about 2%, an
     average club player 3-5%, a weak one 8-12%. */
  AIM_MIN: 0.052, AIM_SPAN: 0.085, ADJUST: 1.0, CATCH_R: 0.8, AIM_NEAR: 1.5,
  CATCH_PART: 0.75,
  /* Margins past this (seconds) are all the same: nobody near. */
  CAP: 1.5,
  /* THE TIP (tipRace). The throwing arm's swing, which the passer's marker
     can read (seconds: SWING_MIN for the quickest release, more for a less
     skilled passer, by her accuracy). Her marker stands goal-side of her
     with her hands up: a pass straight through her needs no move of her
     hands (TIP_BASE), one at an angle TIP_OPEN more at square, and a pass
     square or back goes away from her. On her weak hand the passer can take
     the ball less far from her (TIP_WEAK). A lob goes over her unless she
     stands LOB_CLEAR (on the height scale, about 12 cm) above the passer and
     the receiver. */
  SWING_MIN: 0.1, SWING_SPAN: 0.1,
  /* A dummy or a fake against the read of it is a contest of the two: what
     it buys (DISGUISE seconds at most) is the share outfox gives, the even
     share plus the gap between the skills. Between equals it buys the same
     at every level (an even contest of two elite players is still even).
     The even shares are set where the old products stood at strength 16,
     the calibration's anchor: a lead's dummy against her marker's read
     (DUMMY_EVEN), the passer's fake against her marker's hands (FAKE_EVEN),
     and the read of a passer who has one pass on against her fake
     (ANT_EVEN, chain.js anticipate). */
  DUMMY_EVEN: 0.18, FAKE_EVEN: 0.16, ANT_EVEN: 0.7,
  /* A reaction is a contest too: REACT_SPAN × the share of it the read
     loses to what it reads (a lead's quality, a pass's disguise), the even
     share REACT_EVEN set where 1 − read stood at strength 16. */
  REACT_EVEN: 0.24,
  TIP_BASE: 0.02, TIP_OPEN: 0.3, TIP_WEAK: 0.1, PASSER_GAP: 0.9, LOB_CLEAR: 0.35,
};

/* The steps a kind of lead can take on the board: forward (up the court,
   straight or on either diagonal), back (toward her own end, the same),
   across (either way), out (toward the ball), roll (toward the post). */
function leadSteps(A, lead, P) {
  if (lead === 'forward') return [[1, -1], [1, 0], [1, 1]];
  if (lead === 'back') return [[-1, -1], [-1, 0], [-1, 1]];
  if (lead === 'roll') return [[Math.sign(POST[0] - A[0]), Math.sign(POST[1] - A[1])]];
  if (lead === 'out') return [[Math.sign(P[0] - A[0]), Math.sign(P[1] - A[1])]];
  return [[0, -1], [0, 1]];
}

/* The cells she can lead to with it: a neighbouring cell she may stand in,
   in one of the bands she may catch it in (`bands`, the first the one the
   chain has her in); else the nearest cell in that band. */
function leadCells(A, lead, P, bands, bib) {
  const out = [];
  for (const [dr, dc] of leadSteps(A, lead, P)) {
    const q = [clamp(A[0] + dr, 0, GRID.ROWS - 1), clamp(A[1] + dc, 0, GRID.CHANNELS - 1)];
    const C = mayStand('atk', bib, bandOfCell(q)) && bands.includes(bandOfCell(q)) ? q : keepLegal('atk', bib, q, bands[0]);
    if (!out.some((q) => same(q, C))) out.push(C);
  }
  return out;
}

/* The side her marker guards, as a direction (metres), for a stance. */
function guardOf(stance, A, P, shadeY, dir = null) {
  /* Denying the space: her body set toward the cell her player wants. */
  if (stance === 'deny' && dir) return unit(dir);
  const toBall = unit(sub(centre(P), centre(A)));
  const toPost = unit(sub(POST_AT, centre(A)));
  if (stance === 'front') return toBall;
  if (stance === 'muddled') return unit([toBall[0] + toPost[0], toBall[1] + toPost[1]]);
  if (stance === 'shade') return unit([toPost[0], toPost[1] + shadeY * RACE.SHADE]);
  if (stance === 'goal' || stance === 'deep') return toPost;
  return [0, 0];
}

/* The cells a pass from P to C crosses, each with how far along it its
   centre lies (0 at the passer, 1 at the catch). */
const LANE_MEMO = new Map();
function laneCells(P, C, a = null) {
  /* Thrown from the middle of the passer's cell, or (a centre pass's first
     ball) from the centre spot: the only two there are. */
  const i = cellIdx(P), j = cellIdx(C), spot = a === CENTRE_SPOT;
  if (i < 0 || j < 0 || (a && !spot && (a[0] !== CX[i] || a[1] !== CY[i]))) return laneCellsOf(P, C, a || centre(P));
  const key = (i * N_CELLS + j) * 2 + (spot ? 1 : 0);
  let hit = LANE_MEMO.get(key);
  if (!hit) { hit = laneCellsOf(P, C, a || centre(P)); LANE_MEMO.set(key, hit); }
  return hit;
}
function laneCellsOf(P, C, a) {
  const b = centre(C), v = sub(b, a), L = Math.hypot(...v);
  const out = new Map();
  if (L < 1e-6) return [];
  const n = Math.ceil(L / 0.25);
  for (let i = 0; i <= n; i++) {
    const s = i / n;
    const k = cellAt([a[0] + v[0] * s, a[1] + v[1] * s]);
    const key = k[0] * 10 + k[1];
    if (!out.has(key)) out.set(key, { cell: k, s: clamp(dot(sub(centre(k), a), v) / (L * L), 0, 1), i: cellIdx(k) });
  }
  return [...out.values()].filter((x) => !same(x.cell, P));
}

/* How long a pass to her would fly from where she stands (the lead cycle's
   timing, chain.js leadPhase). */
/* WHERE SHE SHOOTS FROM: her distance from the post (metres), from her cell.
   A cell is 2.5 × 3 m, so within it she stands as near the post as her
   keeper lets her: halfway from the cell's nearest point to its centre when
   she is free, at its centre when she is held right out (holdOut 1). Never
   nearer than SHOT_MIN (she needs room under the post), never outside the
   circle. */
export const SHOT_MIN = 0.6;
export function shotDistance(cell, holdOut = 0) {
  if (!cell) return GRID.CIRCLE_R / 2;
  const x0 = cell[0] * GRID.ROW_L, y0 = cell[1] * GRID.CH_W;
  const near = [clamp(POST_AT[0], x0, x0 + GRID.ROW_L), clamp(POST_AT[1], y0, y0 + GRID.CH_W)];
  const dn = dist(near, POST_AT), dc = dist(centre(cell), POST_AT);
  return clamp(dn + (0.5 + 0.5 * clamp(holdOut, 0, 1)) * (dc - dn), SHOT_MIN, GRID.CIRCLE_R);
}

/* THE SHOOTER'S TURN: she catches facing the ball and shoots facing the
   post. The share of a half-turn (0 to 1) between the two, from her cell:
   the way the ball came (from `from`) against the way to the post. */
export function turnToPost(cell, from) {
  if (!cell || !from) return 0;
  const toBall = unit(sub(centre(from), centre(cell))), toPost = unit(sub(POST_AT, centre(cell)));
  if ((!toBall[0] && !toBall[1]) || (!toPost[0] && !toPost[1])) return 0;
  return Math.acos(clamp(dot(toBall, toPost), -1, 1)) / Math.PI;
}

export function flightGuess(court, S, bib) {
  const A = court.atk[bib], P = court.atk[S.carrier] || court.ball;
  return A && P ? Math.max(0.2, dist(centre(A), passFrom(S, P)) / RACE.PASS_SPEED) : 0.55;
}

/* The areas a pass crosses, both ends included, as a set of bits (zone.js
   AREAS), kept on its lane. */
function routeOf(cells, P, C) {
  if (cells.route == null) {
    let m = (1 << areaIndex(P)) | (1 << areaIndex(C));
    for (const l of cells) m |= 1 << areaIndex(l.cell);
    cells.route = m;
  }
  return cells.route;
}

/* ONE LOOK'S WORKINGS. While the passer looks (one scan of the chain:
   S.lookMemo is made afresh for each) nobody's skills, reactions or speed
   change, so what the race reads of them is worked out once for the look
   and kept against the court it was read on. A copy of the court (a pass
   looked ahead from another cell) is another court and reads its own.
   Without a look (the tests, the tools) nothing is kept. */
const LOOKS = new WeakMap();
function lookOf(court, S) {
  const memo = S.lookMemo;
  if (!memo) return null;
  let L = LOOKS.get(court);
  if (!L || L.memo !== memo || L.carrier !== S.carrier || L.sit !== S.situation || L.first !== !!S.centreFirst || L.defence !== S.defence || L.attack !== S.attack) {
    L = { memo, carrier: S.carrier, sit: S.situation, first: !!S.centreFirst, defence: S.defence, attack: S.attack, pass: null, atk: {}, mark: {}, read: {}, help: {} };
    LOOKS.set(court, L);
  }
  return L;
}

/* The race for receiver `bib` making `lead`, to be caught in `band`.
   `opts.markerAt` (markSpot) puts her marker on another side of her (to
   weigh a stance); `opts.lob` throws it high; `opts.speed` at another pace;
   `opts.double` sells the double move first; `opts.plain` sells no dummy;
   `opts.late` starts her late (timing); `opts.gone` leaves out defenders
   who broke early. */
export function raceFor(court, S, bib, band, lead, opts = {}) {
  const A = court.atk[bib];
  const P = court.atk[S.carrier] || court.ball;
  if (!A || !P) return null;
  const a = S.attack[bib], sit = S.situation;
  const dSit = dSitOf(sit);
  const inCircle = band === 4;
  lead ||= inCircle ? 'hold' : 'across';
  const holds = lead === 'hold';
  const lob = !!opts.lob;
  /* What a look does not change is worked out once for it (lookOf): the
     passer's part here, the receiver's, her marker's and each help
     defender's below. */
  const L = lookOf(court, S);
  const passer = S.attack[S.carrier];
  /* A zone's jobs, if the defence is one (null one on one). */
  const jobs = zoneOn(S) ? court.zone?.jobs || null : null;
  let pb = L?.pass;
  if (!pb) {
    const ob = onBall(S, court);
    pb = {
      own: paceOf(passer, S.carrier, sit),
      /* The passer's disguise of her pass: what the defence reads the
         release against. */
      fakeP: passer ? avg2(clamp(eff(passer, 'vision', S.carrier, sit), 0, 1), clamp(eff(passer, 'decisions', S.carrier, sit), 0, 1)) * attentionOf(passer, sit) : 0.5,
      swingP: swingOf(passer, S.carrier, sit),
      /* Where the ball is thrown from. */
      from: passFrom(S, P),
      /* The defender on the passer (the tip is hers, in the chain). In a
         zone she is on her only if she stands where the passer stands. */
      onBallBib: jobs && !same(court.def[ob], P) ? null : ob,
    };
    if (L) L.pass = pb;
  }
  const { own, fakeP, swingP, from, onBallBib } = pb;
  const pace = lob ? RACE.LOB_SPEED : opts.speed || own;
  const late = court.wait?.atk?.[bib] || 0;
  let rb = L?.atk[bib];
  if (!rb) {
    rb = {
      hold: clamp(eff(a, 'holding', bib, sit), 0, 1), leadE: clamp(eff(a, 'leading', bib, sit), 0, 1),
      gCircle: grasp(a, 'circleWork'), gTiming: grasp(a, 'leadTiming'), attn: attentionOf(a, sit),
      vA: runSpeed(a, bib, sit) * RACE.BURST, strong: handOf(a?.player) === 'L' ? -1 : 1, weakSal: handSalience(a, 'leading', bib, sit),
    };
    if (L) L.atk[bib] = rb;
  }
  /* Her dummy: it costs her its time (FEINT) and holds her marker for as
     long as she is taken in by it. A plain lead sells nothing; the double
     move is its own dummy. */
  const disguise = opts.plain || opts.double ? 0 : (inCircle ? avg2(rb.gCircle, rb.hold) : avg2(rb.gTiming, rb.leadE)) * rb.attn;
  /* She starts once she is on time (late) and has sold her dummy (s0),
     and is running once she has planted and turned (her cut). */
  const leadQ = holds ? rb.hold : rb.leadE;
  const s0 = late + (opts.late || 0) + RACE.FEINT * disguise;
  const cut = s0 + RACE.CUT_MIN + RACE.CUT_SPAN * (1 - leadQ);
  const vA = rb.vA;
  /* The cells this kind of lead can take her to: she goes to the one with
     the most room, as far as she can see it (the first defender to the
     ball, her passer's marker's hands among them). */
  let targets = holds ? [keepLegal('atk', bib, A, band)] : leadCells(A, lead, P, opts.bands || [band], bib);
  /* A set play (S.playAct). Feed the pocket: she runs to the corner by the
     goal line on the ball's side, if her lead may end in the attacking
     third. */
  const act = S.playAct;
  if (act?.pocket && act.bibs.includes(bib) && !holds && (opts.bands || [band]).includes(3) && groundOf('atk', bib).includes(3)) {
    const ch = centre(P)[1] < GRID.W / 2 ? 0 : GRID.CHANNELS - 1;
    targets = [[GRID.ROWS - 2, ch]];
  }
  /* The split line: from the stack they run hard in opposite directions,
     to the wings of the centre third's top row (one each: the claim). */
  if (act?.stack && S.centreFirst && (bib === 'WA' || bib === 'GA') && !holds) targets = [[7, 0], [7, GRID.CHANNELS - 1]];
  /* The play's receiver's space is kept for her: her team-mates know where
     she is going (drilled), whether they see it or not. */
  if (act?.claim && !act.bibs.includes(bib) && !holds) {
    const free = targets.filter((C) => !same(C, act.claim));
    if (free.length) targets = free;
  }
  /* Her team-mates are leading at the same time. Seeing where (S.aware: her
     vision and her understanding of spacing), she leads to a cell none of
     them is taking, if her lead has one. */
  if (!holds && S.aware?.[bib] && S.leadClaims?.length) {
    const free = targets.filter((C) => !S.leadClaims.some((q) => same(q, C)));
    if (free.length) targets = free;
  }
  /* Her marker, as she stands whatever the target. */
  const dBib = markerOf(S, court, bib), dm = dBib ? S.defence[dBib] : null;
  const M = opts.markerAt?.cell || (dBib ? court.def[dBib] : null);
  /* In a zone her marker, if she has one, may be a defender of the shape
     (`handed`: she has been handed to it), who contests a catch only in
     the areas her responsibility reaches (0: anywhere). */
  const handed = !!jobs && (!dBib || inShape(jobs[dBib]?.role));
  const mReach = (jobs && dBib && jobs[dBib]?.reach) || 0;
  const stance = opts.markerAt?.stance ?? S.duel?.[bib]?.stance ?? 'goal';
  const shadeY = opts.markerAt?.shadeY ?? S.duel?.[bib]?.shadeY ?? 0;
  const denyDir = opts.markerAt ? opts.markerAt.dir : S.duel?.[bib]?.denyDir;
  const g = guardOf(stance, A, P, shadeY, denyDir);
  /* The side of her player a marker has got to (court.side) is kept for
     her own player: a defender of a zone's shape standing where this
     player stands has no way round her to go, and is where she chooses. */
  const cur = same(M, A) && !handed ? court.side?.[dBib] : null;
  let mb = L?.mark[dBib];
  if (!mb) {
    const mk = dm ? clamp(eff(dm, 'marking', dBib, dSit), 0, 1) : 0;
    const readM = dm ? avg2(mk, grasp(dm, 'denyFront')) * attentionOf(dm, dSit) : 0.5;
    const vRun = runSpeed(dm, dBib, dSit);
    /* Her own plant and turn to go with a lead (cutM); her read of the
       release against the passer's disguise (oM). */
    mb = { mk, readM, vRun, vM: vRun * RACE.BURST, cutM: dm ? RACE.CUT_MIN + RACE.CUT_SPAN * (1 - mk) : RACE.CUT_MIN, oM: outfox(RACE.REACT_EVEN, fakeP, readM) };
    if (L) L.mark[dBib] = mb;
  }
  const { readM, cutM, vM } = mb;
  const switchT = cur && (g[0] || g[1]) ? Math.acos(clamp(dot(cur, g), -1, 1)) * RACE.SIDE_R / mb.vRun : 0;
  const waitM = court.wait?.def?.[dBib] || 0;
  const reactBall = switchT + waitM + RACE.REACT_MIN + RACE.REACT_SPAN * mb.oM - swingP * (1 - mb.oM);
  /* Her reaction to a lead, before any dummy: her read against the lead's
     quality, from when the lead starts. */
  const reactLead0 = switchT + waitM + RACE.REACT_MIN + RACE.REACT_SPAN * outfox(RACE.REACT_EVEN, leadQ * rb.attn, readM);
  /* The help defenders, as they stand whatever the target: where each
     helps from, her reaction to the release and her speed. */
  const helpers = [];
  for (const db of ATTACK_BIBS) {
    /* A marker gone with her own player's lead helps from where that lead
       has taken her (S.shadow): leads stretch the defence. */
    const d = S.defence[db], D = S.shadow?.[db] || court.def[db];
    if (!d || !D || db === dBib) continue;
    /* On the passer: her hands are on the throw (the tip, in the chain).
       In a zone the receiver may have no marker of her own, so a ball
       caught where the passer stands is caught where she stands too: that
       one she can go for (raceTo, `here`). */
    const press = onBallBib === db;
    if (press && !jobs) continue;
    if (opts.gone?.includes(db)) continue;    // broke early, out of the lane
    /* In a zone, the areas her responsibility reaches (0: no limit). */
    const reach = (jobs && jobs[db]?.reach) || 0;
    const wait = court.wait?.def?.[db] || 0, hi = cellIdx(D);
    /* As she stood the last time she was asked this look, if nothing about
       her has changed. */
    let h = L?.help[db];
    if (!h || h.hi !== hi || hi < 0 || h.wait !== wait || h.reach !== reach) {
      let hb = L?.read[db];
      if (!hb) {
        const read = avg2(clamp(eff(d, 'intercepting', db, dSit), 0, 1), grasp(d, 'helpCover')) * attentionOf(d, dSit);
        hb = { o: outfox(RACE.REACT_EVEN, fakeP, read), v: runSpeed(d, db, dSit) * RACE.BURST };
        if (L) L.read[db] = hb;
      }
      const react = wait + RACE.REACT_MIN + RACE.REACT_SPAN * hb.o - swingP * (1 - hb.o);
      const hx = hi >= 0 ? CX[hi] : centre(D)[0], hy = hi >= 0 ? CY[hi] : centre(D)[1];
      h = { db, D, react, v: hb.v, hi, hx, hy, tbx: from[0] - hx, tby: from[1] - hy, wait, reach, press };
      if (L) L.help[db] = h;
    }
    helpers.push(h);
  }
  /* raceTo's working values for one help defender (chances). */
  let hCatch = Infinity, hLane = Infinity;
  const strong = rb.strong, weakSal = rb.weakSal;
  const attnA = clamp(rb.attn, 0, 1);
  let best = null, bestRoom = -Infinity;
  const tipOpts = { lob, pace, receiver: a, base: undefined };
  for (const C of targets) {
    const r = raceTo(C);
    const tip = tipRace(court, S, C, tipOpts);
    let room = Math.min(r.first, tip == null ? Infinity : tip);
    /* In the circle a shooter leads to where she is worth most (opts.worthAt:
       her odds of the ball there times the shot from there), not only where
       there is most room. */
    if (opts.worthAt && bandOfCell(C) === 4) room = opts.worthAt(r, room);
    if (!best || room > bestRoom + 1e-9) { bestRoom = room; best = r; }
  }
  return best;

  function raceTo(C) {
  const dA = cellDist(A, C);
  const cA = centre(A), cC = centre(C);

  /* The side she guards, for her stance. If she is not on it yet
     (court.side: where she has got to round her player), getting there
     takes her the way round at her speed, time in which she can do nothing
     else: a stance changed costs time, and she weighs that when she
     chooses one. */
  /* Which way the ball comes to her: along her lead; holding, toward the
     ball, or (a lob) to the side her marker is not on. */
  let u = unit(sub(cC, cA));
  if (holds || (!u[0] && !u[1])) u = lob && (g[0] || g[1]) ? [-g[0], -g[1]] : unit(sub(from, cA));

  /* The double move: RACE.DOUBLE the other way first, back again, then the
     lead. Her marker goes with the dummy if she reads it in time, and is
     then further off, carried on while she reacts to the cut. */
  let tA = cut + dA / vA, extra = 0, t0 = 0;
  /* The split line: stacked on the line, her marker cannot mark the girl
     behind the other and has to guess which way she will split. Guessed
     wrong (S.stackGuess, drawn in the chain), she is STACK metres behind before anyone has moved. */
  if (act?.stack && S.centreFirst && S.stackGuess?.[dBib]) extra += RACE.STACK;
  /* Her reaction to the ball: her read against the passer's disguise of the
     release, a contest (outfox). */
  /* She reads the throwing action, not only the ball in flight: as much of
     the passer's swing as her read sees through the passer's disguise she
     has already reacted in (elite defenders "anticipate release"). */
  /* Her own plant and turn to go with a lead. */
  if (opts.double && dm) {
    const back = vA * RACE.DOUBLE;
    tA += RACE.DOUBLE + back / vA;
    const follow = Math.max(0, RACE.DOUBLE - reactBall) * vM;
    if (follow > 0) extra = Math.min(follow, back) + vM * reactBall / 2;
    t0 = RACE.DOUBLE;
  }
  const throwD = Math.max(RACE.AIM_NEAR, dist(from, cC));
  const flight = Math.max(0.2, throwD / pace);
  /* The ball is thrown to arrive as she gets there; a pass that flies
     longer than her lead is thrown at once and she waits for it. */
  const tBall = Math.max(tA, flight);
  const release = tBall - flight;

  /* Her marker. Until the ball is thrown she cannot know it is coming, so
     she shadows her player: once she reads the lead (the dummy slows that)
     she goes with her, keeping her side, never getting ahead of her. At the
     release she sees the ball, reacts to it, and has to get from her side
     of her player to the ball's: the rest of the run, the side the lead
     took her player to (GUARD nearer if it is the side she guards, TRAIL
     further if it is away from it), and round her player to the side the
     ball comes in on (AROUND, and SEAL more the better a holder wins the
     push), none of it if she is already on that side. A ball that lands
     beside her player within COVER of her she can get a hand to. From
     another cell, she goes straight there. */
  /* The trace's account of the marker's race (raceWhy): kept as numbers and
     written out only when it is asked for. */
  let marker = Infinity, w = null;
  /* What the zone reads of this pass (zone.js): the areas it crosses and
     the area it is caught in, as bits. */
  /* In a zone, a ball caught in the cell it is thrown from crosses no
     other: its lane is that cell, for whoever is near enough to the catch.
     (One on one the receiver's own marker is there with her.) */
  const here = !!jobs && same(C, P);
  const cells = here ? [{ cell: C, i: cellIdx(C), s: 1 }] : laneCells(P, C, from), nCells = cells.length;
  const routeBits = jobs ? routeOf(cells, P, C) : 0, catchBit = jobs ? 1 << areaIndex(C) : 0;
  if (dm && M && (onBallBib !== dBib || here) && (!mReach || (mReach & catchBit))) {
    const r = Math.max(0, release);
    /* Her reaction to the lead: her read against the lead's quality, and
       against the dummy if she sells one; from when the lead starts. */
    const reactLead = reactLead0 + (disguise ? RACE.DISGUISE * outfox(RACE.DUMMY_EVEN, disguise, readM) : 0);
    let left, turnM = 0;
    if (same(M, A)) {
      /* The side the ball comes in on: toward the passer for a flat ball;
         a lob drops where she runs, or behind a marker on the ball side. */
      const b = lob ? u : unit(sub(from, cC));
      /* The cosine of two unit vectors: clamped, as rounding can take it past 1. */
      const c = holds ? 0 : clamp(dot(u, g), -1, 1);
      const push = holds ? clamp(0.5 + (rb.hold + heightOf(a)) / 2 - (mb.mk + heightOf(dm)) / 2, 0, 1) : 0;
      const deep = stance === 'deep';
      /* She goes on shadowing while the ball is in the air until she has
         read it (r + reactBall): she does not stop to watch it. */
      const tRead = r + reactBall;
      const xA = clamp(vA * (tRead - cut), 0, dA);
      const xM = clamp(vM * (tRead - t0 - s0 - reactLead - cutM), 0, xA);
      /* A lead toward the side she guards runs into her: she is already
         that way, and in its line, so of the lead she has left to cover
         only the part across her line counts (its length × the sine of its
         angle to that side): none for a lead straight at her, all of it
         for one square across. */
      const run = c >= 0 ? (dA - xM) * (Math.sqrt(1 - c * c) - 1) - (deep ? RACE.DEEP_GUARD : RACE.GUARD) * c : -c * (deep ? RACE.DEEP_GAP : RACE.TRAIL);
      const round = (g[0] || g[1] ? (1 - dot(b, g)) / 2 : 0.5) * (RACE.AROUND + RACE.SEAL * push);
      /* A ball that lands behind her (the far side from the one she
         guards) she has to turn round to chase. */
      turnM = (g[0] || g[1]) && dot(b, g) < -0.3 ? RACE.TURN : 0;
      left = Math.max(0, dA - xM + run + round + extra - RACE.COVER);
      w = { on: true, xA, xM, reactLead, run, round };
    } else { const apart = cellDist(M, C); left = Math.max(0, apart + extra - RACE.COVER); w = { on: false, apart, reactLead }; }
    const tM = r + reactBall + turnM + left / vM;
    marker = Math.min(RACE.CAP, tM - tBall);
    w.r = r; w.left = left;
  }

  /* The help: from her cell to the cells the ball crosses, once it is
     thrown. */
  const lanes = {};
  /* One help defender's best chances: on the way (the lane) and at the
     catch, where she has the receiver to get round as well, from whichever
     side (half of AROUND). Two separate chances: being in the lane neither
     gives her the catch nor costs her it. In a zone she goes for the lane
     only if her responsibility reaches an area the ball crosses, and for
     the catch only if it reaches the area it is caught in (h.reach). */
  const chances = (h) => {
    hCatch = Infinity; hLane = Infinity;
    const { react, v, hi, hx, hy, tbx, tby, D, reach } = h;
    if (h.press && !here) return;
    const forLane = !reach || (reach & routeBits) !== 0, forCatch = !reach || (reach & catchBit) !== 0;
    if (!forLane && !forCatch) return;
    for (let n = 0; n < nCells; n++) {
      const ln = cells[n], s = ln.s;
      if (lob && s > RACE.LOB_LOW && s < 1 - RACE.LOB_LOW) continue;
      const ci = ln.i;
      const there = hi >= 0 ? ci === hi : same(ln.cell, D);
      const turn = !there && (CX[ci] - hx) * tbx + (CY[ci] - hy) * tby < 0 ? RACE.TURN : 0;
      const d = hi >= 0 ? CELL_D[hi * N_CELLS + ci] : cellDist(D, ln.cell);
      if (s >= RACE.CATCH_PART) {
        if (!forCatch) continue;
        const m = react + turn + Math.max(0, d + RACE.AROUND / 2 - RACE.COVER) / v - s * flight;
        if (m < hCatch) hCatch = m;
      } else {
        if (!forLane) continue;
        const m = react + turn + Math.max(0, d + 0 - RACE.COVER) / v - s * flight;
        if (m < hLane) hLane = m;
      }
    }
  };
  /* The first defender to the catch (`sep`), and who she is. */
  let sep = marker, sepBib = marker < Infinity ? dBib : null;
  for (let n = 0; n < helpers.length; n++) {
    const h = helpers[n];
    chances(h);
    if (hCatch < sep) { sep = hCatch; sepBib = h.db; }
    if (hLane < RACE.CAP) lanes[h.db] = hLane;
  }
  sep = Math.min(sep, RACE.CAP);
  let first = sep;
  for (const k in lanes) if (lanes[k] < first) first = lanes[k];
  /* What she can take: a ball within CATCH_R of her, less on her weak hand
     (the side the ball comes to her across the court), and as far again as
     she can move to it while it flies once she has read it. */
  const weakSide = u[1] * strong < 0 ? Math.abs(u[1]) : 0;
  const take = RACE.CATCH_R * (1 - RACE.WEAK_REACH * weakSide * weakSal);
  /* Her speed at the catch: a ball timed to her arrival she takes on the
     run; one that flies longer than her lead she waits for, standing. */
  const catchV = holds || dA === 0 || flight > tA ? 0 : vA;
  if (w) { w.cut = cut; w.reactBall = reactBall; w.vM = vM; w.tBall = tBall; w.tA = tA; w.switchT = switchT; w.stance = stance; w.dA = dA; w.s0 = s0; w.cutM = cutM; }
  /* Who gets there first (sepBib), marker or help.
     Who contests the catch (markerBib): her marker; in a zone that has no
     marker on her, the first defender there. Who goes with her lead
     (goes): her marker, but not a defender holding a place in a zone. */
  return { w, band: bandOfCell(C), catchAt: C, target: C, from: [...A], flight, lead, lob, marker, markerBib: handed ? sepBib || dBib || OPPOSITE[bib] : dBib, sepBib, sep, first, lanes, catchV,
    goes: handed ? null : dBib,
    dist: throwD, pace, own,
    reach: take + Math.min(RACE.ADJUST, vA * Math.max(0, flight - RACE.REACT_MIN - RACE.REACT_SPAN * (1 - attnA))) };
  }
}

/* Why a race's marker came out as she did, for the trace: the race keeps
   the numbers (race.w) and this writes them out, rounded, when asked. */
export function raceWhy(race) {
  const w = race?.w;
  if (!w) return null;
  const tail = { cut: f2(w.cut), dummy: f2(w.reactLead - w.reactBall), r: f2(w.r), react: f2(w.reactBall), left: f2(w.left), vM: f2(w.vM), tBall: f2(w.tBall), tA: f2(w.tA) };
  return w.on
    ? { switch: f2(w.switchT), stance: w.stance, dA: f2(w.dA), xA: f2(w.xA), xM: f2(w.xM), reactLead: f2(w.reactLead), s0: f2(w.s0), cutM: f2(w.cutM), run: f2(w.run), round: f2(w.round), ...tail }
    : { apart: f2(w.apart), ...tail };
}

/* THE TIP. The passer's marker stands goal-side of her with her hands up.
   A pass that goes through her (toward the post) she can get a hand to if
   she reacts to the release in time: her reaction (slowed by the passer's
   fake, less the better she reads it), and the move of her hands to a pass
   at an angle (TIP_OPEN at square), against the arm's swing and the ball's
   short flight to her. The fake is a contest of the passer's fake and her
   read (outfox). A pass square or back goes away from her: null. On
   her weak hand the passer can take the ball less far from her. A lob goes
   over her unless she stands well above the passer and the receiver.
   Returns her margin in seconds (below zero, her hand gets there first),
   or null. */
export function tipRace(court, S, target, opts = {}) {
  /* What does not depend on the target (who is on the ball, her reaction,
     the ball's time to her) is worked out once and kept on `opts.base` when
     the caller passes one to fill (raceFor, for each of a lead's cells). */
  let B = opts.base;
  if (B === undefined) {
    B = tipBase(court, S, opts);
    if ('base' in opts) opts.base = B;
  }
  if (!B || !target) return null;
  const u = unit(sub(centre(target), B.from));
  if (!u[0] && !u[1]) return null;
  /* Her arms cover the arc on the side she stands: goal-side, toward the
     post. */
  const c = dot(u, B.arc);
  if (c <= 0) return null;
  if (B.lobOver) return null;
  const weak = u[1] * B.strong < 0 ? RACE.TIP_WEAK * Math.abs(u[1]) * B.sal : 0;
  const open = Math.max(0, RACE.TIP_BASE + RACE.TIP_OPEN * Math.sqrt(1 - c * c) - weak);
  return B.react + open - B.ball;
}
function tipBase(court, S, opts) {
  const pBib = S.carrier, mBib = onBall(S, court);
  const P = court.atk[pBib], M = court.def[mBib];
  const p = S.attack[pBib], d = S.defence[mBib];
  if (!P || !M || !p || !d || !same(M, P)) return null;
  const sit = S.situation, dSit = dSitOf(sit);
  const read = avg2(clamp(eff(d, 'marking', mBib, dSit), 0, 1), clamp(eff(d, 'intercepting', mBib, dSit), 0, 1)) * attentionOf(d, dSit);
  const fake = avg2(clamp(eff(p, 'vision', pBib, sit), 0, 1), clamp(eff(p, 'decisions', pBib, sit), 0, 1)) * attentionOf(p, sit);
  return {
    from: passFrom(S, P), arc: unit(sub(POST_AT, passFrom(S, P))),
    lobOver: !!opts.lob && heightOf(d) - (heightOf(p) + heightOf(opts.receiver)) / 2 < RACE.LOB_CLEAR,
    strong: handOf(p.player) === 'L' ? -1 : 1, sal: handSalience(p, 'accuracy', pBib, sit),
    react: (court.wait?.def?.[mBib] || 0) + RACE.REACT_MIN + RACE.REACT_SPAN * outfox(RACE.REACT_EVEN, fake, read) + RACE.DISGUISE * outfox(RACE.FAKE_EVEN, fake, read),
    ball: swingOf(p, pBib, sit) + RACE.PASSER_GAP / (opts.pace || paceOf(p, pBib, sit)),
  };
}

/* Her flat pass's pace (m/s). */
export const paceOf = (p, bib, sit) => RACE.PASS_SPEED + RACE.PASS_SPAN * (clamp(p ? eff(p, 'accuracy', bib, sit) : RACE.PASS_AT, 0, 1) - RACE.PASS_AT);

/* The share a dummy or fake (skill) gets past a read of it (read): the
   even share plus the gap between them. */
export const outfox = (even, skill, read) => clamp(even + skill - read, 0, 1);

/* PRESSURE ON THE PASSER (0-1): how much of the passer's view and of her
   throwing room the girl on the ball takes. Nothing unless she is there, in
   the passer's own cell and in play (a girl penalised stands out of it);
   then it is a contest of the two, her marking and intercepting against the
   passer's poise (vision and decisions): RACE.REACT_EVEN between equals,
   more for the better marker, less for the more poised passer.
     It is a reading of the board and nothing else: no seconds are added to
   anything here. The chain says what it does (ARMS_VISION, ARMS_THROW).
   What she already does elsewhere is not in it: the ball she can touch is
   the tip (tipRace), and a pass she shuts is an option worth less, which
   the passer waits on. */
export function pressureOf(S, court) {
  const pBib = S.carrier, mBib = onBall(S, court);
  const p = S.attack[pBib], d = S.defence[mBib], P = court?.atk[pBib], M = court?.def[mBib];
  if (!p || !d || !P || !M || !same(M, P) || S.penaltyOff === mBib) return 0;
  const sit = S.situation, dSit = dSitOf(sit);
  const press = avg2(clamp(eff(d, 'marking', mBib, dSit), 0, 1), clamp(eff(d, 'intercepting', mBib, dSit), 0, 1)) * attentionOf(d, dSit);
  const poise = avg2(clamp(eff(p, 'vision', pBib, sit), 0, 1), clamp(eff(p, 'decisions', pBib, sit), 0, 1)) * attentionOf(p, sit);
  return outfox(RACE.REACT_EVEN, press, poise);
}
/* How long her throwing arm takes to let it go: a quick release is a skill. */
export const swingOf = (p, bib, sit) => RACE.SWING_MIN + RACE.SWING_SPAN * (1 - clamp(p ? eff(p, 'accuracy', bib, sit) : 0.5, 0, 1));
