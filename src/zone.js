/* THE ZONE'S TACTICS (the defence plan "zone", on the court).

   A zone is a team system: each defender protects a responsibility, not a
   player and not a cell. This module is the tactical layer and nothing
   else. It draws no random number, knows no player's skills, moves nobody
   and runs no race. It holds

   - the court as ten areas (three channels by three bands, and the circle)
     and which areas touch (AREAS, ADJACENT);
   - the five responsibilities of the shape (ROLES);
   - the shape's six states and the events that move it between them
     (TRANSITIONS, onRelease, onCatch);
   - where each responsibility is held, for a state and a ball (shapeOf);
   - who takes which, all of them at once (allocate);
   - a pass as the areas it starts in, crosses and ends in (passOf), and
     whether a defender's responsibility reaches its lane or its catch
     (influence): two separate questions;
   - a pass's class, open, contested or denied, from the race's own margins
     (classify).

   court-grid.js stands the defenders in the shape and runs the races from
   where they really are; chain.js says when the ball is thrown and caught.
   Nothing here changes a probability: an outcome is still what the races
   and the chain's odds make it. */

/* ---- THE COURT IN AREAS -------------------------------------------------- */

/* The board is 12 rows by 5 channels (court-grid.js), row 11 at the post the
   attack shoots at. The zone reads it coarsely, from the defence's side:
   three channels across (the two outer board channels on each side, and the
   middle one) and three bands along (far from the goal it defends, the
   middle, and near the circle), nine areas, with the circle a tenth of its
   own. Every cell is in exactly one. Areas are for reasoning about who is
   responsible for what; nobody is made to stand in one. */
export const BOARD = { ROWS: 12, CHANNELS: 5, MIDDLE: 2, EDGE: 9 };
export const CHANNELS = ['left', 'centre', 'right'];
export const BANDS = ['far', 'middle', 'near_circle'];
export const AREAS = [...BANDS.flatMap((b) => CHANNELS.map((c) => `${b}_${c}`)), 'circle'];
export const CIRCLE = AREAS.length - 1;

const CHANNEL_OF_COLUMN = [0, 0, 1, 2, 2];
const bandOfRow = (r) => (r <= 3 ? 0 : r <= 7 ? 1 : 2);
const clampInt = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(v)));

/* The area of a cell [row, channel], as an index into AREAS. */
export function areaIndex(cell) {
  const r = clampInt(cell[0], 0, BOARD.ROWS - 1), c = clampInt(cell[1], 0, BOARD.CHANNELS - 1);
  if (r >= 10 && c >= 1 && c <= 3) return CIRCLE;
  return bandOfRow(r) * 3 + CHANNEL_OF_COLUMN[c];
}
export const areaOf = (cell) => AREAS[areaIndex(cell)];
/* An area's band (the circle lies in the band near it) and its channel. */
export const bandOfArea = (i) => (i === CIRCLE ? 2 : Math.floor(i / 3));
/* Which side of the court a cell is on: -1 left, 0 the middle, +1 right. */
export const sideOf = (cell) => CHANNEL_OF_COLUMN[clampInt(cell[1], 0, BOARD.CHANNELS - 1)] - 1;

/* Which areas touch, written out: along an edge or at a corner. The circle
   touches the three areas round it. A defender's responsibility reaches her
   own area and the ones that touch it, never further. */
export const ADJACENT = {
  far_left: ['far_centre', 'middle_left', 'middle_centre'],
  far_centre: ['far_left', 'far_right', 'middle_left', 'middle_centre', 'middle_right'],
  far_right: ['far_centre', 'middle_centre', 'middle_right'],
  middle_left: ['far_left', 'far_centre', 'middle_centre', 'near_circle_left', 'near_circle_centre'],
  middle_centre: ['far_left', 'far_centre', 'far_right', 'middle_left', 'middle_right', 'near_circle_left', 'near_circle_centre', 'near_circle_right'],
  middle_right: ['far_centre', 'far_right', 'middle_centre', 'near_circle_centre', 'near_circle_right'],
  near_circle_left: ['middle_left', 'middle_centre', 'near_circle_centre', 'circle'],
  near_circle_centre: ['middle_left', 'middle_centre', 'middle_right', 'near_circle_left', 'near_circle_right', 'circle'],
  near_circle_right: ['middle_centre', 'middle_right', 'near_circle_centre', 'circle'],
  circle: ['near_circle_left', 'near_circle_centre', 'near_circle_right'],
};
const bit = (i) => 1 << i;
/* Each area's reach as a set of bits: itself and the areas that touch it. */
export const REACH = AREAS.map((a, i) => ADJACENT[a].reduce((m, b) => m | bit(AREAS.indexOf(b)), bit(i)));
export const reachOf = (area) => AREAS.filter((_, i) => REACH[AREAS.indexOf(area)] & bit(i));

/* ---- THE RESPONSIBILITIES ------------------------------------------------ */

export const ROLES = ['ball_pressure', 'ball_side_cover', 'central_screen', 'weak_side_cover', 'circle_front_cover'];
export const RESPONSIBILITIES = {
  ball_pressure: ['pressure_ball_carrier', 'influence_next_pass'],
  ball_side_cover: ['protect_adjacent_forward_route', 'contest_receiving_options'],
  central_screen: ['deny_central_progression', 'protect_central_passing_routes'],
  weak_side_cover: ['protect_switching_routes', 'maintain_far_side_coverage'],
  circle_front_cover: ['protect_circle_entry', 'contest_feeds_and_receiving_options'],
  /* Outside the shape: a defender with a shooter in the circle stays on
     her; one left without a place in the shape plays her own player. */
  shooting_area: ['shooting_area_protection'],
  own_player: ['mark_own_player'],
};
export const inShape = (role) => ROLES.includes(role);

/* ---- THE STATES ---------------------------------------------------------- */

export const STATES = ['SET_SHAPE', 'BALL_PRESSURE', 'BALL_SIDE_SHIFT', 'PROTECT_PROGRESSION', 'SWITCH_RESPONSE', 'CIRCLE_PROTECTION'];
/* state -> event -> next state. An event with no entry for the state it
   arrives in changes nothing. */
export const TRANSITIONS = {
  SET_SHAPE: { ball_received: 'BALL_PRESSURE' },
  BALL_PRESSURE: { ball_moves_wide: 'BALL_SIDE_SHIFT', forward_threat: 'PROTECT_PROGRESSION', attack_recycles: 'SET_SHAPE' },
  BALL_SIDE_SHIFT: { forward_pass: 'PROTECT_PROGRESSION', ball_switched: 'SWITCH_RESPONSE', attack_resets: 'SET_SHAPE' },
  SWITCH_RESPONSE: { new_carrier_receives: 'BALL_PRESSURE' },
  PROTECT_PROGRESSION: { ball_enters_near_circle_band: 'CIRCLE_PROTECTION', new_carrier_receives: 'BALL_PRESSURE' },
  CIRCLE_PROTECTION: { ball_moves_away: 'BALL_PRESSURE', attack_resets: 'SET_SHAPE' },
};
export const EVENTS = [...new Set(Object.values(TRANSITIONS).flatMap((t) => Object.keys(t)))];

/* One event: the state it leads to, or the same state if it has no edge. */
export const step = (state, event) => TRANSITIONS[state]?.[event] || state;

/* A PASS, AS THE ZONE READS IT: the area it leaves, the area it is caught
   in, the areas it crosses on the way (in order, both ends included), which
   way it goes up the court, and whether it changes the side of the court.
   `lane` is the cells it crosses (court-grid.js laneCells), if known. */
export function passOf(from, to, lane = null) {
  const o = areaIndex(from), d = areaIndex(to);
  const route = [o];
  let mask = bit(o);
  const add = (i) => { if (!(mask & bit(i))) { mask |= bit(i); route.push(i); } };
  if (lane) for (const l of lane) add(areaIndex(l.cell || l));
  add(d);
  /* The catch's area ends the route, whatever the lane's cells said. */
  if (route[route.length - 1] !== d) { route.splice(route.indexOf(d), 1); route.push(d); }
  const dr = Math.round(to[0]) - Math.round(from[0]);
  const s0 = sideOf(from), s1 = sideOf(to);
  return {
    origin: o, destination: d, route, mask,
    origin_area: AREAS[o], destination_area: AREAS[d], route_areas: route.map((i) => AREAS[i]),
    direction: dr > 0 ? 'forward' : dr < 0 ? 'backward' : 'lateral',
    fromSide: s0, toSide: s1, switched: s0 !== 0 && s1 === -s0,
  };
}

/* THE EVENTS. What happened is read off the pass; the state says which of
   it matters. Each line below offers the events that describe one thing
   that happened, and the first that the present state answers to is taken.

   When the ball is thrown: a pass to the other side of the court is a
   switch; a pass up the court is forward progress (a forward pass from a
   shape shifted to the ball's side, the forward threat made good from a
   shape pressing a ball in the middle). `shifted` is the side the shape is
   shifted to (-1 or +1), if the caller knows it: a ball that came into the
   middle and goes out the other side has switched as surely as one thrown
   straight across. Without it, the side the pass leaves. */
export function onRelease(state, pass, shifted = null) {
  const run = runner(state);
  if (pass.toSide !== 0 && pass.toSide === -(shifted ?? pass.fromSide)) run.fire('ball_switched');
  if (pass.direction === 'forward') run.fire('forward_pass', 'forward_threat');
  return run.done();
}
/* When it is caught: a ball that comes into the band near the circle (or
   the circle) other than backwards; a ball played back (out of that band
   it is a reset, within it the ball has moved away from the circle; from a
   shape pressing the ball the attack has recycled it); otherwise somebody
   new has it; and a ball caught off the middle channel has gone wide. A
   shape that has been set by a ball played back stays set until a ball is
   caught that was not played back. */
export function onCatch(state, pass) {
  const run = runner(state);
  const near = bandOfArea(pass.destination) === 2;
  if (pass.direction !== 'backward' && near && run.fire('ball_enters_near_circle_band')) return run.done();
  if (pass.direction === 'backward') {
    const deeper = bandOfArea(pass.destination) < bandOfArea(pass.origin);
    if (deeper) run.fire('attack_resets', 'attack_recycles');
    else run.fire('ball_moves_away', 'attack_recycles', 'attack_resets');
    if (run.state() === 'SET_SHAPE') return run.done();
  }
  run.fire('ball_received', 'new_carrier_receives');
  if (pass.toSide !== 0) run.fire('ball_moves_wide');
  return run.done();
}
function runner(state) {
  let s = state;
  const fired = [];
  return {
    fire(...events) {
      for (const event of events) {
        const to = TRANSITIONS[s]?.[event];
        if (to) { fired.push({ event, from: s, to }); s = to; return true; }
      }
      return false;
    },
    state: () => s,
    done: () => ({ state: s, fired }),
  };
}

/* ---- THE SHAPE ----------------------------------------------------------- */

/* Where each responsibility is held, for a state, the cell the shape is
   formed on (`focus`: the ball; with a pass in the air, where it is going)
   and the side of the court the ball is on (`side`, -1 or +1: with the ball
   in the middle channel, the side it was last on).

   The shape is a point and a line and a back:
   - the ball: the defender pressing it stands on the carrier. A set shape
     (SET_SHAPE) does not chase the ball: its point stands off, half way to
     the line;
   - the line, `ahead` rows up the court from the ball (where the attack's
     support stands: court-grid.js SUPPORT.AHEAD), never past the edge of
     the circle: the screen in the middle channel; the ball-side cover in
     the ball's own channel (with the ball in the middle, or the shape set,
     one channel out on its side); the weak-side cover one channel out on
     the other side, not out on the far line (she is compact);
   - the back: the front of the circle, in the middle.

   Returned in the state's order of importance (priorityOf). Two
   responsibilities held at the same cell are one job: the less important
   is listed under the other's `also`. */
export const SHAPE = { AHEAD: 2 };
export function stationsOf(state, focus, side, ahead = SHAPE.AHEAD) {
  const r = clampInt(focus[0], 0, BOARD.ROWS - 1), c = clampInt(focus[1], 0, BOARD.CHANNELS - 1);
  const s = side < 0 ? -1 : 1;
  const set = state === 'SET_SHAPE';
  const line = Math.min(r + ahead, BOARD.EDGE);
  return {
    ball_pressure: [set ? Math.min(r + (ahead >> 1), BOARD.EDGE) : r, c],
    ball_side_cover: [line, set || c === BOARD.MIDDLE ? BOARD.MIDDLE + s : c],
    central_screen: [line, BOARD.MIDDLE],
    weak_side_cover: [line, BOARD.MIDDLE - s],
    circle_front_cover: [BOARD.EDGE, BOARD.MIDDLE],
  };
}
/* Which responsibility a state fills first when there are too few
   defenders who may stand where the shape needs them: the state's own, then
   the rest in the usual order. */
const ORDER = ['ball_pressure', 'central_screen', 'ball_side_cover', 'circle_front_cover', 'weak_side_cover'];
export const LEAD = {
  SET_SHAPE: 'central_screen', BALL_PRESSURE: 'ball_pressure', BALL_SIDE_SHIFT: 'ball_side_cover',
  PROTECT_PROGRESSION: 'central_screen', SWITCH_RESPONSE: 'ball_pressure', CIRCLE_PROTECTION: 'circle_front_cover',
};
export const priorityOf = (state) => [LEAD[state], ...ORDER.filter((r) => r !== LEAD[state])];
export function shapeOf(state, focus, side, ahead = SHAPE.AHEAD) {
  const at = stationsOf(state, focus, side, ahead);
  const out = [];
  for (const role of priorityOf(state)) {
    const q = at[role];
    const held = out.find((x) => x.station[0] === q[0] && x.station[1] === q[1]);
    if (held) held.also.push(role);
    else out.push({ role, station: q, area: areaOf(q), also: [] });
  }
  return out;
}

/* ---- THE EDGE OF THE CIRCLE (the plan "protect the circle edge") ---------

   With the ball in the attacking third two defenders leave their players and
   hold the edge of the circle: the cells that touch it, in order round it
   (EDGE). The first holds the cell the feed would cross, the one nearest the
   line from the ball to the post; if the feeder is on the edge herself, she
   goes there, on to her (or, if the feeder has a marker of her own, `marked`,
   the two stand either side of her). The second holds the next cell toward
   the middle; from the middle, the one on the side the ball is on, or was
   last on. EDGE_FROM is the first row of the attacking third. */
export const EDGE = [[11, 0], [10, 0], [9, 1], [9, 2], [9, 3], [10, 4], [11, 4]];
export const EDGE_FROM = 8;
const sameCell = (a, b) => a[0] === b[0] && a[1] === b[1];
/* How far an edge cell is from the line ball to post: rows are 2.54 m and
   channels 3.05 m; the post is on the goal line, in the middle. */
const offLine = (q, f) => {
  const px = 12 - (f[0] + 0.5), py = 2.5 - (f[1] + 0.5), qx = q[0] - f[0], qy = q[1] - f[1];
  const ax = px * 2.54, ay = py * 3.05, bx = qx * 2.54, by = qy * 3.05, n = ax * ax + ay * ay;
  const t = Math.max(0, Math.min(1, (ax * bx + ay * by) / n));
  return Math.hypot(bx - t * ax, by - t * ay);
};
export function edgeOf(focus, side, marked = false) {
  const f = [Math.round(focus[0]), Math.round(focus[1])], s = side < 0 ? -1 : 1;
  const at = EDGE.findIndex((q) => sameCell(q, f));
  let i = at, j;
  if (at >= 0 && marked) {
    /* Her own marker is on her: one either side of her. */
    i = at === 0 ? 1 : at === 6 ? 5 : at - 1; j = at === 0 ? 2 : at === 6 ? 4 : at + 1;
  } else {
    if (at < 0) { i = 0; EDGE.forEach((q, n) => { if (offLine(q, f) < offLine(EDGE[i], f) - 1e-9) i = n; }); }
    j = i < 3 ? i + 1 : i > 3 ? i - 1 : 3 + s;
  }
  return [['ball_side_cover', EDGE[i]], ['circle_front_cover', EDGE[j]]].map(([role, q]) => ({ role, station: q, area: areaOf(q), also: [] }));
}

/* ---- WHO TAKES WHICH ----------------------------------------------------- */

/* The allocation: every open responsibility and every free defender
   weighed together. `slots` are in order of importance; `timeTo(bib, slot)`
   is how long that defender would take to be doing that job (her run at
   her speed, and the handover if it is new to her), or null if she may not
   stand there. The most important responsibilities are filled first; among
   the ways of doing that, the one that costs the defenders the least time
   in all is taken. Never one defender at a time to the nearest free place.
   Returns { role: bib }. */
export function allocate(slots, bibs, timeTo) {
  const n = slots.length;
  const cost = slots.map((s) => bibs.map((b) => timeTo(b, s)));
  const used = new Array(bibs.length).fill(false), pick = new Array(n).fill(-1);
  let best = null;
  const go = (i, filled, total) => {
    if (i === n) {
      if (!best || filled > best.filled || (filled === best.filled && total < best.total - 1e-9)) best = { filled, total, pick: [...pick] };
      return;
    }
    let any = false;
    for (let d = 0; d < bibs.length; d++) {
      if (used[d] || cost[i][d] == null) continue;
      any = true;
      used[d] = true; pick[i] = d;
      go(i + 1, filled | (1 << (n - 1 - i)), total + cost[i][d]);
      used[d] = false; pick[i] = -1;
    }
    /* Left open only when nobody free may stand there: a more important
       responsibility is never given up for a less important one. */
    if (!any) go(i + 1, filled, total);
  };
  go(0, 0, 0);
  const out = {};
  if (best) best.pick.forEach((d, i) => { if (d >= 0) out[slots[i].role] = bibs[d]; });
  return out;
}

/* ---- INFLUENCE ----------------------------------------------------------- */

/* Can a defender whose responsibility is `area` (an index) go for this
   pass? Two questions, answered apart: its lane, if her reach takes in any
   area the ball crosses; its catch, if her reach takes in the area it is
   caught in. Whether she gets there is the race's business, from where she
   really is, with her own reaction and speed. */
export function influence(pass, area) {
  const reach = REACH[area];
  return { lane: !!(reach & pass.mask), catch: !!(reach & bit(pass.destination)) };
}

/* A PASS'S CLASS, from the race's margins (seconds: how long after the
   ball the first defender gets to its lane, and to its catch; below zero
   she is there first). A margin has the race's own spread (chain.js
   GEO_SIGMA), so "clearly first" is CLASS.CLEAR spreads either way:
   DENIED, a defender is clearly there before the ball; OPEN, the ball is
   clearly there before every defender; CONTESTED, in between. A label for
   the log and the reports: it changes no odds. */
export const CLASS = { CLEAR: 2 };
export function classify(laneMargin, catchMargin, spread) {
  const m = Math.min(laneMargin ?? Infinity, catchMargin ?? Infinity);
  if (m <= -CLASS.CLEAR * spread) return 'DENIED';
  return m <= CLASS.CLEAR * spread ? 'CONTESTED' : 'OPEN';
}
