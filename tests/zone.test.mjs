/* The zone defence on the court (src/zone.js, and where it meets the board
   in src/court-grid.js). Everything here is deterministic: the courts are
   laid out by hand, the ball is moved by hand, and what is checked is who
   has which responsibility, which state the shape is in, and what the race
   then gives each defender. Possession outcomes are for tools/zone-report.mjs. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveChain, passOdds, K, OPPOSITE, ATTACK_BIBS, LEGAL } from '../src/chain.js';
import { digest } from '../src/chain-live.js';
import { mulberry32, handOf } from '../src/content.js';
import { squad, PLAYS } from '../src/chain-fixtures.js';
import { newCourt, advanceCourt, raceFor, tipRace, zoneRelease, zoneCatch, zoneDelay, onBall, markerOf, markSpot, isSpare, bandOfCell, cellDist, GRID, RACE } from '../src/court-grid.js';
import {
  AREAS, ADJACENT, REACH, areaOf, areaIndex, reachOf, ROLES, RESPONSIBILITIES, STATES, TRANSITIONS, EVENTS, step,
  passOf, onRelease, onCatch, shapeOf, stationsOf, priorityOf, allocate, influence, classify, inShape,
} from '../src/zone.js';

/* ---- THE RIG ------------------------------------------------------------- */

const H = squad(1, 14, 'H').onCourt, A = squad(2, 14, 'A').onCourt;
const same = (a, b) => !!a && !!b && a[0] === b[0] && a[1] === b[1];
/* A court laid out by hand: `atk` and `def` are cells by bib, in the
   attack's frame. Nobody is turning round (a dead ball), the attackers stay
   where they are put, and the clock is in seconds. */
function rig({ carrier, atk, def, style = 'zone', defence = A }) {
  const S = {
    attack: H, defence, carrier, ball: bandOfCell(atk[carrier]), bands: Object.fromEntries(ATTACK_BIBS.map((b) => [b, bandOfCell(atk[b])])),
    situation: null, duel: {}, clock: 0, dead: true, realTime: true, defPlan: { defenceStyle: style }, defPull: 0.65,
  };
  const court = newCourt(S, 'turnover', { atk, def });
  court.leadTo = Object.fromEntries(Object.entries(atk).map(([b, q]) => [b, [...q]]));
  const R = {
    S, court,
    zone: () => court.zone,
    job: (role) => Object.entries(court.zone.jobs).find(([, j]) => j.role === role || j.also.includes(role))?.[0] || null,
    roles: () => Object.fromEntries(Object.entries(court.zone.jobs).map(([b, j]) => [b, j.role])),
    /* Time passes. */
    run(dt) { S.clock += dt; advanceCourt(court, S); return R; },
    /* The carrier throws to `bib`, who catches it in `cell`: thrown, in the
       air for its flight, caught. */
    pass(bib, cell) {
      const from = [...court.atk[S.carrier]];
      zoneRelease(court, S, cell);
      court.leadTo[bib] = [...cell];
      R.run(cellDist(from, cell) / RACE.PASS_SPEED);
      court.atk[bib] = [...cell]; court.ball = [...cell];
      S.carrier = bib; S.ball = bandOfCell(cell); S.bands[bib] = S.ball;
      zoneCatch(court, S, from, cell);
      return R;
    },
    /* The pass to `bib` where she stands (she holds her ground): the race.
       A defender of the shape standing where she stands takes the side of
       her that does the defence best, in front or goal-side, as she reads
       it for herself in play (chain.js duelOf). */
    look: (bib, opts = {}) => lookAt(court, S, bib, opts),
    cls: (race) => classify(Math.min(Infinity, ...Object.values(race.lanes)), race.sep, K.GEO_SIGMA),
    /* Is every defender of the shape at her place? */
    formed: () => Object.entries(court.zone.jobs).every(([b, j]) => !j.station || same(court.def[b], j.station)),
    /* Where each responsibility is held. */
    places: () => Object.fromEntries(Object.values(court.zone.jobs).filter((j) => j.station).flatMap((j) => [j.role, ...j.also].map((r) => [r, j.station]))),
    /* The same court at the same moment without one defender: what the race would be if she were not there. */
    without(bib) {
      const c2 = structuredClone(court);
      delete c2.def[bib]; delete c2.zone.jobs[bib];
      const S2 = { ...S, defence: { ...S.defence, [bib]: null } };
      return { look: (b, opts = {}) => lookAt(c2, S2, b, opts) };
    },
  };
  return R;
}
function lookAt(court, S, bib, opts) {
  const at = court.atk[bib], band = bandOfCell(at), mk = markerOf(S, court, bib);
  if (!court.zone || !mk || !inShape(court.zone.jobs[mk]?.role)) return raceFor(court, S, bib, band, 'hold', opts);
  return ['front', 'goal'].map((x) => raceFor(court, S, bib, band, 'hold', { ...opts, markerAt: markSpot(at, x, court.ball) })).sort((a, b) => a.first - b.first)[0];
}
/* The attack spread over the court with the ball in the middle of it, and
   the defence somewhere near: the shape then forms as it would. */
const ATK = { GS: [10, 2], GA: [8, 1], WA: [7, 3], C: [5, 2], WD: [5, 0], GD: [3, 2], GK: [1, 2] };
const DEF = { GK: [10, 2], GD: [8, 1], WD: [7, 3], C: [5, 2], WA: [5, 0], GA: [3, 2], GS: [1, 2] };
const settle = 6;   // seconds: long enough for anyone to get anywhere

/* ---- THE COURT IN AREAS -------------------------------------------------- */

test('areas: every cell is in exactly one of ten, the circle its own; touching is written out both ways', () => {
  assert.equal(AREAS.length, 10);
  const seen = new Set();
  for (let r = 0; r < GRID.ROWS; r++) for (let c = 0; c < GRID.CHANNELS; c++) {
    const a = areaOf([r, c]);
    assert.ok(AREAS.includes(a), `${r},${c}`);
    seen.add(a);
    /* The circle is the board's own attacking circle (band 4). */
    assert.equal(a === 'circle', bandOfCell([r, c]) === 4, `${r},${c}`);
  }
  assert.equal(seen.size, 10);
  assert.equal(areaOf([5, 0]), 'middle_left'); assert.equal(areaOf([5, 2]), 'middle_centre'); assert.equal(areaOf([2, 4]), 'far_right');
  assert.equal(areaOf([9, 2]), 'near_circle_centre'); assert.equal(areaOf([11, 0]), 'near_circle_left'); assert.equal(areaOf([10, 2]), 'circle');
  for (const [a, list] of Object.entries(ADJACENT)) {
    assert.ok(!list.includes(a));
    for (const b of list) assert.ok(ADJACENT[b].includes(a), `${a} touches ${b}, so ${b} touches ${a}`);
  }
  assert.deepEqual(ADJACENT.circle.sort(), ['near_circle_centre', 'near_circle_left', 'near_circle_right']);
  assert.ok(!ADJACENT.far_left.includes('far_right'), 'the two sides do not touch');
  assert.ok(!ADJACENT.middle_left.includes('circle'));
  AREAS.forEach((a, i) => { assert.ok(REACH[i] & (1 << i)); assert.equal(reachOf(a).length, ADJACENT[a].length + 1); });
});

test('a pass, as the zone reads it: where it starts, what it crosses, where it ends; which way; a switch', () => {
  const p = passOf([5, 0], [5, 4]);
  assert.equal(p.origin_area, 'middle_left'); assert.equal(p.destination_area, 'middle_right');
  assert.equal(p.direction, 'lateral'); assert.ok(p.switched);
  /* With the cells it crosses, the middle is on its route. */
  const lane = [[5, 1], [5, 2], [5, 3], [5, 4]].map((cell) => ({ cell }));
  assert.deepEqual(passOf([5, 0], [5, 4], lane).route_areas, ['middle_left', 'middle_centre', 'middle_right']);
  assert.equal(passOf([5, 2], [8, 2]).direction, 'forward'); assert.equal(passOf([8, 2], [5, 2]).direction, 'backward');
  assert.ok(!passOf([5, 2], [5, 4]).switched, 'from the middle to a side is not a switch');
  /* The lane and the catch are two questions. */
  const far = areaIndex([2, 0]);                    // responsible for far_left
  const q = passOf([3, 2], [5, 4]);                 // from far_centre to middle_right
  assert.deepEqual(influence(q, far), { lane: true, catch: false });
  assert.deepEqual(influence(q, areaIndex([5, 4])), { lane: true, catch: true });
  assert.deepEqual(influence(passOf([9, 2], [10, 2]), far), { lane: false, catch: false });
});

/* ---- THE RESPONSIBILITIES AND THE STATES --------------------------------- */

test('five responsibilities, six states, and exactly the transitions that were specified', () => {
  assert.deepEqual(ROLES, ['ball_pressure', 'ball_side_cover', 'central_screen', 'weak_side_cover', 'circle_front_cover']);
  for (const r of ROLES) assert.equal(RESPONSIBILITIES[r].length, 2, r);
  assert.deepEqual(STATES, ['SET_SHAPE', 'BALL_PRESSURE', 'BALL_SIDE_SHIFT', 'PROTECT_PROGRESSION', 'SWITCH_RESPONSE', 'CIRCLE_PROTECTION']);
  const edges = Object.entries(TRANSITIONS).flatMap(([from, t]) => Object.entries(t).map(([event, to]) => `${from} -${event}-> ${to}`)).sort();
  assert.deepEqual(edges, [
    'SET_SHAPE -ball_received-> BALL_PRESSURE',
    'BALL_PRESSURE -ball_moves_wide-> BALL_SIDE_SHIFT',
    'BALL_PRESSURE -forward_threat-> PROTECT_PROGRESSION',
    'BALL_SIDE_SHIFT -forward_pass-> PROTECT_PROGRESSION',
    'BALL_SIDE_SHIFT -ball_switched-> SWITCH_RESPONSE',
    'SWITCH_RESPONSE -new_carrier_receives-> BALL_PRESSURE',
    'PROTECT_PROGRESSION -ball_enters_near_circle_band-> CIRCLE_PROTECTION',
    'PROTECT_PROGRESSION -new_carrier_receives-> BALL_PRESSURE',
    'CIRCLE_PROTECTION -ball_moves_away-> BALL_PRESSURE',
    'BALL_PRESSURE -attack_recycles-> SET_SHAPE',
    'BALL_SIDE_SHIFT -attack_resets-> SET_SHAPE',
    'CIRCLE_PROTECTION -attack_resets-> SET_SHAPE',
  ].sort());
  assert.equal(EVENTS.length, 10);
  /* An event a state has no edge for changes nothing. */
  assert.equal(step('SET_SHAPE', 'forward_pass'), 'SET_SHAPE');
  assert.equal(step('CIRCLE_PROTECTION', 'ball_moves_wide'), 'CIRCLE_PROTECTION');
  assert.equal(step('BALL_PRESSURE', 'ball_moves_wide'), 'BALL_SIDE_SHIFT');
});

test('the events are read off the pass: thrown forward or across, caught wide, near the circle, or played back', () => {
  const ev = (r) => r.fired.map((e) => e.event);
  /* The first ball caught, in the middle: pressure. Caught wide: the shape shifts. */
  assert.deepEqual(ev(onCatch('SET_SHAPE', passOf([3, 2], [5, 2]))), ['ball_received']);
  let r = onCatch('SET_SHAPE', passOf([3, 2], [5, 0]));
  assert.deepEqual(ev(r), ['ball_received', 'ball_moves_wide']); assert.equal(r.state, 'BALL_SIDE_SHIFT');
  /* Thrown forward: from a shifted shape a forward pass, from a pressing one the forward threat. */
  assert.deepEqual(ev(onRelease('BALL_SIDE_SHIFT', passOf([5, 0], [7, 0]))), ['forward_pass']);
  assert.deepEqual(ev(onRelease('BALL_PRESSURE', passOf([5, 2], [7, 2]))), ['forward_threat']);
  assert.deepEqual(ev(onRelease('SET_SHAPE', passOf([5, 2], [7, 2]))), [], 'a set shape waits for the catch');
  /* Thrown across: a switch, whichever way up the court it goes. */
  assert.equal(onRelease('BALL_SIDE_SHIFT', passOf([5, 0], [6, 4])).state, 'SWITCH_RESPONSE');
  assert.equal(onRelease('BALL_SIDE_SHIFT', passOf([5, 0], [5, 1])).state, 'BALL_SIDE_SHIFT', 'a pass along the same side is waited for');
  /* Caught after a forward pass: near the circle, or somebody new has it. */
  assert.equal(onCatch('PROTECT_PROGRESSION', passOf([6, 0], [8, 0])).state, 'CIRCLE_PROTECTION');
  r = onCatch('PROTECT_PROGRESSION', passOf([4, 0], [6, 0]));
  assert.deepEqual(ev(r), ['new_carrier_receives', 'ball_moves_wide']); assert.equal(r.state, 'BALL_SIDE_SHIFT');
  assert.equal(onCatch('SWITCH_RESPONSE', passOf([5, 0], [5, 2])).state, 'BALL_PRESSURE');
  /* Played back: a recycle or a reset sets the shape; round the circle's edge the ball has only moved away. */
  assert.deepEqual(ev(onCatch('BALL_PRESSURE', passOf([5, 2], [4, 2]))), ['attack_recycles']);
  assert.deepEqual(ev(onCatch('BALL_SIDE_SHIFT', passOf([5, 0], [3, 1]))), ['attack_resets']);
  assert.deepEqual(ev(onCatch('CIRCLE_PROTECTION', passOf([9, 1], [6, 1]))), ['attack_resets']);
  r = onCatch('CIRCLE_PROTECTION', passOf([10, 2], [9, 0]));
  assert.deepEqual(ev(r), ['ball_moves_away', 'ball_moves_wide']); assert.equal(r.state, 'BALL_SIDE_SHIFT');
  assert.equal(onCatch('CIRCLE_PROTECTION', passOf([9, 0], [10, 1])).state, 'CIRCLE_PROTECTION', 'a feed changes nothing: the circle is already protected');
  /* A set shape stays set while the ball goes on being played back. */
  assert.deepEqual(ev(onCatch('SET_SHAPE', passOf([4, 2], [2, 2]))), []);
});

test('the shape: a point, a line across and the front of the circle, for the ball and its side', () => {
  /* The ball on the left, in the middle third. */
  const at = stationsOf('BALL_SIDE_SHIFT', [5, 0], -1);
  assert.deepEqual(at.ball_pressure, [5, 0], 'on the carrier');
  assert.deepEqual(at.ball_side_cover, [7, 0], 'up the ball\'s own channel');
  assert.deepEqual(at.central_screen, [7, 2]);
  assert.deepEqual(at.weak_side_cover, [7, 3], 'compact: one channel out on the far side, not on the far line');
  assert.deepEqual(at.circle_front_cover, [9, 2]);
  /* On the right it is the mirror image. */
  const rt = stationsOf('BALL_SIDE_SHIFT', [5, 4], 1);
  assert.deepEqual([rt.ball_side_cover, rt.weak_side_cover], [[7, 4], [7, 1]]);
  /* A set shape does not chase the ball and is not shifted. */
  const set = stationsOf('SET_SHAPE', [5, 0], -1);
  assert.deepEqual(set.ball_pressure, [6, 0]); assert.deepEqual(set.ball_side_cover, [7, 1]);
  /* The line never goes past the edge of the circle, and one cell is one job. */
  const edge = shapeOf('CIRCLE_PROTECTION', [8, 2], -1);
  assert.ok(edge.every((x) => x.station[0] <= 9));
  assert.equal(edge[0].role, 'circle_front_cover'); assert.deepEqual(edge[0].also, ['central_screen']);
  assert.equal(new Set(edge.map((x) => x.station.join())).size, edge.length);
  for (const s of STATES) assert.deepEqual([...priorityOf(s)].sort(), [...ROLES].sort(), s);
});

test('the allocation weighs everyone together: it is not the nearest free place for one defender at a time', () => {
  /* X is nearest the first job but is the only one who may do the second;
     Y may only do the first. Nearest-first leaves a job open; together both are done. */
  const slots = [{ role: 'ball_pressure' }, { role: 'central_screen' }];
  const time = { X: { ball_pressure: 1, central_screen: 2 }, Y: { ball_pressure: 5, central_screen: null } };
  assert.deepEqual(allocate(slots, ['X', 'Y'], (b, s) => time[b][s.role]), { ball_pressure: 'Y', central_screen: 'X' });
  /* Of two ways to do both, the one that costs least time in all. */
  const t2 = { X: { ball_pressure: 1, central_screen: 1.5 }, Y: { ball_pressure: 2, central_screen: 9 } };
  assert.deepEqual(allocate(slots, ['X', 'Y'], (b, s) => t2[b][s.role]), { ball_pressure: 'Y', central_screen: 'X' });
  /* The more important job is never given up for a less important one. */
  const t3 = { X: { ball_pressure: 4, central_screen: 0.1 } };
  assert.deepEqual(allocate(slots, ['X'], (b, s) => t3[b][s.role]), { ball_pressure: 'X' });
  assert.deepEqual(allocate(slots, [], () => 1), {});
});

test('on the court: every defender has one identifiable responsibility; their GK and a shooter\'s marker stay out of the shape', () => {
  const R = rig({ carrier: 'C', atk: ATK, def: DEF });
  const jobs = R.zone().jobs;
  assert.equal(R.zone().state, 'SET_SHAPE');
  for (const b of ATTACK_BIBS) assert.ok(RESPONSIBILITIES[jobs[b].role], `${b}: ${jobs[b].role}`);
  assert.equal(jobs.GK.role, 'shooting_area', 'their GK stays on our GS');
  /* With the ball in the middle and not yet on either side, its side is the carrier's strong hand. */
  assert.equal(R.zone().frame.side, handOf(H.C.player) === 'L' ? 'left' : 'right');
  /* No two defenders hold the same responsibility; every place is one she may stand in. */
  const held = Object.values(jobs).filter((j) => inShape(j.role)).map((j) => j.role);
  assert.equal(new Set(held).size, held.length);
  assert.ok(held.length >= 4, held.join());
  /* With our GA in the circle, their GD stays on her. */
  const R2 = rig({ carrier: 'C', atk: { ...ATK, GA: [10, 1] }, def: { ...DEF, GD: [10, 1] } });
  assert.equal(R2.zone().jobs.GD.role, 'shooting_area');
  /* One on one there is no zone at all. */
  const man = rig({ carrier: 'C', atk: ATK, def: DEF, style: 'oneOnOne' });
  assert.equal(man.court.zone, undefined);
  for (const b of ATTACK_BIBS) assert.equal(markerOf(man.S, man.court, b), OPPOSITE[b]);
  assert.equal(onBall(man.S, man.court), 'C');
});

/* ---- THE SIX SCENARIOS --------------------------------------------------- */

test('CENTRAL_PROGRESSION: the ball in the middle channel; the screen protects the way up the middle, and the forward options show it', () => {
  /* Our GD brings it out and finds our C in the middle channel: the first ball caught. */
  const R = rig({ carrier: 'GD', atk: { ...ATK, WA: [7, 2], GA: [6, 1] }, def: DEF });
  R.run(settle).pass('C', [5, 2]);
  assert.equal(R.zone().state, 'BALL_PRESSURE');
  assert.deepEqual(R.zone().log.at(-1).fired.map((e) => e.event), ['ball_received']);
  R.run(settle);
  assert.ok(R.formed());
  /* The screen: in the middle channel, between the ball and the post. */
  const screen = R.job('central_screen'), press = R.job('ball_pressure');
  assert.ok(screen && press && screen !== press);
  const sj = R.zone().jobs[screen];
  assert.deepEqual(sj.station, [7, 2]); assert.equal(AREAS[sj.area], 'middle_centre');
  assert.ok(same(R.court.def[press], R.court.atk.C), 'the ball is pressed');
  /* Her responsibility reaches the pass up the middle, lane and catch. */
  assert.deepEqual(influence(passOf([5, 2], [7, 2]), sj.area), { lane: true, catch: true });
  /* Up the middle our WA is where the screen stands: the pass to her is not open, and it is the screen who has her. */
  const mid = R.look('WA'), short = R.look('GA');
  assert.equal(mid.markerBib, screen);
  assert.notEqual(R.cls(mid), 'OPEN', `up the middle: ${R.cls(mid)} (${mid.first.toFixed(2)} s)`);
  /* forward_options_reflect_defensive_pressure: the same ball played short of the line, where nobody stands, is open.
     The options show where the defence is: nothing was added to either. */
  assert.equal(R.cls(short), 'OPEN', `short of the line: ${R.cls(short)} (${short.first.toFixed(2)} s)`);
  assert.ok(short.first > mid.first + 0.2);
  /* And any ball past the line in the middle is somebody's: put her behind the screen and the screen is in its path. */
  R.court.atk.WA = [8, 2];
  const past = R.look('WA');
  assert.ok(past.lanes[screen] < 0, `the screen is in the lane first (${past.lanes[screen].toFixed(2)} s)`);
  assert.equal(R.cls(past), 'DENIED');
  R.court.atk.WA = [7, 2];
  /* Take the screen away and the middle opens: it was her. */
  const bare = R.without(screen).look('WA');
  assert.ok(bare.first > mid.first + 0.2, `without the screen: ${bare.first.toFixed(2)} s clear, with her ${mid.first.toFixed(2)} s`);
  assert.equal(R.cls(bare), 'OPEN');
  /* The ball pressure is a third thing: her hands are on a ball thrown forward, not one played back. */
  assert.equal(typeof tipRace(R.court, R.S, [7, 2]), 'number');
  assert.equal(tipRace(R.court, R.S, [3, 2]), null);
});

test('WIDE_PROGRESSION: the ball goes into the left channel; pressure goes with it, the line shifts, the screen stays, the far side tucks in', () => {
  const R = rig({ carrier: 'GD', atk: { ...ATK, WA: [7, 0], GA: [6, 4] }, def: DEF });
  R.run(settle).pass('C', [5, 2]).run(settle);
  const before = R.roles(), screen = R.job('central_screen');
  assert.equal(R.zone().state, 'BALL_PRESSURE');
  R.pass('WD', [5, 0]);
  assert.equal(R.zone().state, 'BALL_SIDE_SHIFT');
  assert.deepEqual(R.zone().log.at(-1).fired.map((e) => e.event), ['ball_moves_wide']);
  assert.equal(R.zone().frame.side, 'left'); assert.equal(R.zone().frame.ball, 'middle_left');
  /* Nobody has moved yet: a job is somewhere to run to. */
  const press = R.job('ball_pressure');
  assert.deepEqual(R.zone().jobs[press].station, [5, 0], 'the pressure\'s place is the new carrier\'s');
  R.run(settle);
  assert.ok(R.formed());
  /* ball_pressure_shifts_left */
  assert.ok(same(R.court.def[press], R.court.atk.WD));
  assert.equal(onBall(R.S, R.court), press);
  assert.equal(AREAS[R.zone().jobs[press].area], 'middle_left');
  /* ball_side_cover_protects_adjacent_route: up the left line, and the pass up it is hers. */
  const cover = R.job('ball_side_cover'), cj = R.zone().jobs[cover];
  assert.deepEqual(cj.station, [7, 0]);
  assert.deepEqual(influence(passOf([5, 0], [8, 0]), cj.area), { lane: true, catch: true });
  const line = R.look('WA');                       // our WA up the left line
  assert.equal(line.markerBib, cover);
  assert.notEqual(R.cls(line), 'OPEN');
  /* central_screen_maintains_responsibility: the same defender, the same place. */
  assert.equal(R.job('central_screen'), screen);
  assert.equal(before[screen], 'central_screen');
  assert.deepEqual(R.zone().jobs[screen].station, [7, 2]);
  /* weak_side_cover_protects_switch: tucked in on the far side, the switch within her reach, and in the race for it. */
  const weak = R.job('weak_side_cover'), wj = R.zone().jobs[weak];
  assert.deepEqual(wj.station, [7, 3]);
  assert.deepEqual(influence(passOf([5, 0], [6, 4], [[5, 1], [5, 2], [6, 3]].map((cell) => ({ cell }))), wj.area), { lane: true, catch: true });
  const sw = R.look('GA');                         // our GA on the far side: the switch
  assert.ok(weak in sw.lanes || sw.markerBib === weak, 'the weak-side cover is in the race for the switch');
});

test('SIDE_SWITCH: the ball goes from left to right; the weak side changes job, the shape re-forms, and nobody moves before she has seen it', () => {
  const R = rig({ carrier: 'GD', atk: { ...ATK, WA: [7, 0], GA: [5, 4] }, def: DEF });
  R.run(settle).pass('WD', [5, 0]).run(settle);
  assert.equal(R.zone().state, 'BALL_SIDE_SHIFT');
  const weakWas = R.job('weak_side_cover'), rolesWas = R.roles();
  assert.ok(weakWas);
  const stood = Object.fromEntries(Object.entries(R.court.def).map(([b, q]) => [b, [...q]]));
  /* The switch is thrown: the shape answers at the release, not the catch. */
  const from = [...R.court.atk.WD];
  zoneRelease(R.court, R.S, [5, 4]);
  assert.equal(R.zone().state, 'SWITCH_RESPONSE');
  assert.deepEqual(R.zone().frame.events, ['ball_switched']);
  assert.equal(R.zone().frame.side, 'right', 'ball side and weak side are worked out again');
  /* weak_side_cover_changes_responsibility */
  assert.notEqual(R.zone().jobs[weakWas].role, 'weak_side_cover', `was the weak side, now ${R.zone().jobs[weakWas].role}`);
  const moved = Object.keys(rolesWas).filter((b) => inShape(rolesWas[b]) && R.zone().jobs[b].role !== rolesWas[b]);
  assert.ok(moved.length >= 2, 'the shape reorganises: more than one job changes hands');
  /* reaction_delay_is_respected: each of them waits to see it, twice as long for a new job, and stands still meanwhile. */
  for (const b of moved) assert.ok(Math.abs(R.zone().hold[b] - 2 * zoneDelay(R.S, b)) < 1e-9, b);
  const first = Math.min(...moved.map((b) => R.zone().hold[b]));
  assert.ok(first > 0.2 && first < 1.5, `${first.toFixed(2)} s`);
  R.run(first - 0.01);
  for (const b of moved) assert.deepEqual(R.court.def[b], stood[b], `${b} has not moved yet`);
  /* It is caught on the right: somebody new has it, wide. */
  R.court.atk.GA = [5, 4]; R.court.ball = [5, 4]; R.S.carrier = 'GA'; R.S.ball = 2;
  zoneCatch(R.court, R.S, from, [5, 4]);
  assert.equal(R.zone().state, 'BALL_SIDE_SHIFT');
  assert.deepEqual(R.zone().frame.events, ['new_carrier_receives', 'ball_moves_wide']);
  /* defensive_shape_reorganises: the mirror image, and they get there. */
  R.run(settle);
  assert.ok(R.formed());
  assert.deepEqual(R.zone().jobs[R.job('ball_side_cover')].station, [7, 4]);
  assert.deepEqual(R.zone().jobs[R.job('weak_side_cover')].station, [7, 1]);
  assert.deepEqual(R.zone().jobs[R.job('central_screen')].station, [7, 2], 'the middle is still held');
  assert.ok(same(R.court.def[R.job('ball_pressure')], [5, 4]), 'the pressure has gone to the new carrier');
  assert.ok(R.job('circle_front_cover'), 'the front of the circle is still held');
});

test('FORWARD_LEAD: a lead into the area near the circle; the front of the circle is in that race, and her lane and her catch are two results', () => {
  /* Our C has it in the middle; our GA leads to the top of the circle's front area. */
  const R = rig({ carrier: 'GD', atk: { ...ATK, GA: [8, 2], WA: [7, 4] }, def: DEF });
  R.run(settle).pass('C', [5, 2]).run(settle);
  const front = R.job('circle_front_cover'), fj = R.zone().jobs[front];
  assert.deepEqual(fj.station, [9, 2]); assert.equal(AREAS[fj.area], 'near_circle_centre');
  assert.ok(same(R.court.def[front], [9, 2]));
  /* The pass to our GA at [8,2], in the area near the circle. */
  const pass = passOf([5, 2], [8, 2], [[6, 2], [7, 2], [8, 2]].map((cell) => ({ cell })));
  assert.equal(pass.destination_area, 'near_circle_centre');
  assert.deepEqual(influence(pass, fj.area), { lane: true, catch: true });
  const race = R.look('GA');
  assert.equal(markerOf(R.S, R.court, 'GA'), null, 'nobody marks her: her own marker is in the shape');
  /* circle_front_cover_influences_receiving_option: she is the first to the catch, and without her there is more room. */
  assert.equal(race.markerBib, front);
  const without = R.look('GA', { gone: [front] });
  assert.ok(without.sep > race.sep + 0.05, `with her ${race.sep.toFixed(2)} s, without ${without.sep.toFixed(2)} s`);
  /* catch_contest_is_resolved_independently: the same defender has a margin for the lane and another for the catch. */
  assert.ok(front in race.lanes, 'her lane');
  assert.notEqual(race.lanes[front], race.sep);
  /* A defender in the lane is not thereby at the catch: the screen, standing in the ball's path, is early to the lane and late to the catch. */
  const screen = R.job('central_screen');
  assert.ok(same(R.court.def[screen], [7, 2]));
  const alone = R.look('GA', { gone: [front] });
  assert.equal(alone.markerBib, screen);
  assert.ok(alone.sep > race.lanes[screen] + 0.1, `the screen: ${race.lanes[screen].toFixed(2)} s to the lane, ${alone.sep.toFixed(2)} s to the catch`);
  /* And being beaten in the lane takes nothing from the catch: the front's catch margin is the same whether or not the screen is there. */
  assert.equal(R.look('GA', { gone: [screen] }).sep, race.sep);
});

test('RECYCLE: the ball is played back; the shape is set where it stands, and nobody chases the ball', () => {
  const R = rig({ carrier: 'GD', atk: ATK, def: DEF });
  R.run(settle).pass('C', [5, 2]).run(settle);
  assert.equal(R.zone().state, 'BALL_PRESSURE');
  const press = R.job('ball_pressure');
  assert.ok(same(R.court.def[press], [5, 2]));
  const rolesWas = R.roles(), stationsWas = { ...R.zone().frame.stations }, stood = Object.fromEntries(Object.entries(R.court.def).map(([b, q]) => [b, [...q]]));
  /* Back to our GD. */
  R.pass('GD', [3, 2]);
  assert.equal(R.zone().state, 'SET_SHAPE');
  assert.deepEqual(R.zone().frame.events, ['attack_recycles']);
  /* defensive_shape_is_maintained: the same defenders, the same jobs, the line and the back where they were. */
  assert.deepEqual(R.roles(), rolesWas);
  for (const role of ['central_screen', 'ball_side_cover', 'weak_side_cover', 'circle_front_cover']) {
    const b = R.job(role);
    assert.deepEqual(R.zone().jobs[b].station, stationsWas[b], role);
  }
  assert.equal(R.zone().frame.ball, 'far_centre'); assert.equal(R.zone().frame.on, 'middle_centre', 'still formed where the ball was');
  /* defenders_do_not_unnecessarily_chase_ball: nobody's place is the new carrier's, and the point steps off, not after it. */
  R.run(settle);
  assert.ok(R.formed());
  for (const [b, j] of Object.entries(R.zone().jobs)) if (j.station) assert.ok(!same(j.station, [3, 2]) && j.station[0] >= 5, `${b} at ${j.station}`);
  assert.deepEqual(R.court.def[press], [6, 2]);
  for (const b of Object.keys(stood)) if (inShape(rolesWas[b]) && b !== press) assert.deepEqual(R.court.def[b], stood[b], `${b} has not moved`);
  /* The attack keeps the ball: the pass back to an unmarked player was open, and nothing was added to make it otherwise. */
  const R2 = rig({ carrier: 'GD', atk: ATK, def: DEF });
  R2.run(settle).pass('C', [5, 2]).run(settle);
  const back = R2.look('GD');
  assert.ok(back.first > 0.2, `the ball back: ${back.first.toFixed(2)} s clear`);
  /* It goes on being played back: still set, still there. */
  R.pass('GK', [1, 2]);
  assert.equal(R.zone().state, 'SET_SHAPE'); assert.equal(R.zone().frame.on, 'middle_centre');
  /* Brought forward again, the first ball caught is pressed. */
  R.pass('GD', [3, 2]);
  assert.equal(R.zone().state, 'BALL_PRESSURE');
});

test('RAPID_CIRCULATION: the ball goes left to right quickly; the shape is caught re-forming, and then it re-forms', () => {
  const lay = () => rig({ carrier: 'GD', atk: { ...ATK, WD: [5, 0], C: [5, 2], WA: [5, 4], GA: [7, 4] }, def: DEF });
  /* The same three passes, left, middle, right: once with the ball held, once moved on at once. */
  const slow = lay();
  slow.run(settle).pass('WD', [5, 0]).run(settle).pass('C', [5, 2]).run(settle).pass('WA', [5, 4]).run(settle);
  const quick = lay();
  quick.run(settle).pass('WD', [5, 0]).run(settle).pass('C', [5, 2]).pass('WA', [5, 4]);
  /* Both end in the same state, with the ball's side the right. */
  for (const R of [slow, quick]) { assert.equal(R.zone().state, 'BALL_SIDE_SHIFT'); assert.equal(R.zone().frame.side, 'right'); }
  /* Through the middle and out the other side is a switch: it is in the log, with what moved the state each time. */
  assert.deepEqual(quick.zone().log.slice(-3).map((l) => [l.at, l.state, l.events.join('+')]), [
    ['catch', 'BALL_SIDE_SHIFT', ''],
    ['release', 'SWITCH_RESPONSE', 'ball_switched'],
    ['catch', 'BALL_SIDE_SHIFT', 'new_carrier_receives+ball_moves_wide'],
  ]);
  /* defensive_coordination_delay_creates_transient_vulnerability: the quick ball finds the shape not yet formed... */
  assert.ok(slow.formed());
  assert.ok(!quick.formed());
  const waiting = Object.entries(quick.zone().hold).filter(([, h]) => h > 0).map(([b]) => b);
  assert.ok(waiting.length >= 1, 'somebody is still seeing her new job');
  /* ...so the pass up the right is clearer than it is against the formed shape: from where the defenders are, with nothing added. */
  const qr = quick.look('GA'), sr = slow.look('GA');
  assert.ok(qr.first > sr.first + 0.1, `up the right: ${qr.first.toFixed(2)} s clear after the quick ball, ${sr.first.toFixed(2)} s against the formed shape`);
  assert.notEqual(slow.cls(sr), 'OPEN');
  /* The carrier is not pressed yet either. */
  assert.ok(!same(quick.court.def[onBall(quick.S, quick.court)], [5, 4]));
  assert.ok(same(slow.court.def[onBall(slow.S, slow.court)], [5, 4]));
  /* responsibilities_eventually_reorganise: given time, the same shape. */
  quick.run(settle);
  assert.ok(quick.formed());
  assert.deepEqual(quick.places(), slow.places());
  const again = quick.look('GA');
  assert.ok(again.first < qr.first - 0.1, 'the gap has closed');
  assert.notEqual(quick.cls(again), 'OPEN');
});

test('two attackers where the defender on the ball stands: a pass between them is hers to contest, so it cannot go on for ever', () => {
  const R = rig({ carrier: 'GD', atk: { ...ATK, WA: [5, 2] }, def: DEF });
  R.run(settle).pass('C', [5, 2]).run(settle);
  const press = R.job('ball_pressure');
  assert.ok(same(R.court.def[press], [5, 2]));
  /* Our WA stands where our C has the ball, and so does the defender pressing it. */
  const near = R.look('WA');
  assert.equal(near.markerBib, press);
  assert.notEqual(R.cls(near), 'OPEN', `${near.first.toFixed(2)} s`);
  /* One leading in to the same cell from outside it meets her there as well. */
  R.court.atk.WA = [5, 3];
  const inTo = raceFor(R.court, R.S, 'WA', 2, 'out', { plain: true });
  assert.deepEqual(inTo.target, [5, 2], 'the lead toward the ball');
  assert.equal(inTo.markerBib, press);
  assert.ok(inTo.sep < RACE.CAP && R.cls(inTo) !== 'OPEN', `${inTo.sep.toFixed(2)} s`);
  /* A ball thrown out of the cell is not: her part in that is the tip. */
  const out = R.look('WA');
  assert.ok(!(press in out.lanes));
  assert.equal(out.sep, R.without(press).look('WA').sep);
  /* In play: no possession is passed round without end. */
  for (let k = 0; k < 3; k++) {
    const rng = mulberry32(k + 61);
    for (let i = 0; i < 120; i++) assert.ok(resolveChain(rng, { ...ctx(k, 'zone'), lean: true }, STARTS[i % 4]).passes < 40);
  }
});

/* ---- IN WHOLE POSSESSIONS ------------------------------------------------ */

const ctx = (k, style) => ({ attack: squad(100 + k, 14, 'H').onCourt, defence: squad(300 + k, 14, 'A').onCourt, repertoire: PLAYS, familiarity: 0.55, understanding: {}, sharpness: {}, defUnderstanding: {}, court: true, defPlan: { defenceStyle: style } });
const STARTS = [{ type: 'centre' }, { type: 'turnover', band: 1, carrier: 'GD' }, { type: 'turnover', band: 3, carrier: 'WA' }, { type: 'rebound', band: 0, carrier: 'GK' }];

test('in play: the state is in the trace, moves only along its transitions, and the same seed gives the same possession', () => {
  const run = (seed) => { const rng = mulberry32(seed); return Array.from({ length: 120 }, (_, i) => resolveChain(rng, ctx(i % 3, 'zone'), STARTS[i % 4])); };
  const ps = run(7);
  const seenStates = new Set(), seenEvents = new Set();
  for (const p of ps) {
    let prev = null;
    for (const t of p.chain) {
      const z = t.court?.zone;
      if (!t.court) continue;
      assert.ok(z, `${t.to}: the zone is in every frame`);
      assert.ok(STATES.includes(z.state));
      seenStates.add(z.state);
      for (const b of Object.keys(t.court.cells.def)) assert.ok(RESPONSIBILITIES[z.roles[b]], `${b}: ${z.roles[b]}`);
      if (prev && z !== prev) {
        /* What moved it is listed, and leads from the last state to this one. */
        let s = prev.state;
        for (const e of z.events) { assert.ok(TRANSITIONS[s][e], `${s} has no edge for ${e}`); s = TRANSITIONS[s][e]; seenEvents.add(e); }
        assert.equal(s, z.state);
      } else if (!prev) assert.equal(z.state, 'SET_SHAPE');
      prev = z;
      /* Every option the passer looks at has its class. */
      for (const c of t.candidates || []) if (c.race) assert.ok(['OPEN', 'CONTESTED', 'DENIED'].includes(c.race.cls));
    }
  }
  /* The possession keeps the zone's log: every forming of the shape, in order, each state reached from the last. */
  for (const p of ps) {
    const log = p.court.zone;
    assert.ok(log.length >= 1);
    assert.deepEqual([log[0].at, log[0].state, log[0].events], ['start', 'SET_SHAPE', []]);
    let s = 'SET_SHAPE', t = 0;
    for (const l of log) {
      for (const f of l.fired) { assert.equal(f.from, s); assert.equal(TRANSITIONS[f.from][f.event], f.to); s = f.to; }
      assert.equal(l.state, s);
      assert.ok(l.t >= t); t = l.t;
      assert.ok(['start', 'release', 'catch'].includes(l.at));
      for (const [b, q] of Object.entries(l.stations)) assert.ok(inShape(l.roles[b]) && q.length === 2, `${b} ${l.roles[b]}`);
    }
  }
  assert.deepEqual([...seenStates].sort(), [...STATES].sort(), 'every state is reached in play');
  assert.deepEqual([...seenEvents].sort(), [...EVENTS].sort(), 'every event happens in play');
  assert.deepEqual(run(7).map((p) => JSON.stringify(p.chain)), ps.map((p) => JSON.stringify(p.chain)));
});

test('in play: nobody is moved by a change of state; a defender covers no more ground than she can run', () => {
  let frames = 0;
  for (let k = 0; k < 3; k++) {
    const rng = mulberry32(k + 21);
    for (let i = 0; i < 80; i++) {
      const p = resolveChain(rng, { ...ctx(k, 'zone'), lean: true }, STARTS[i % 4]);
      let prev = null;
      for (const t of p.chain) {
        if (!t.court) continue;
        if (prev) {
          const dt = t.court.t - prev.t;
          for (const [b, q] of Object.entries(t.court.def)) {
            const was = prev.def[b];
            const d = Math.hypot(q[0] - was[0], q[1] - was[1]);
            /* Her top speed, and the cell she was part way across. */
            assert.ok(d <= (GRID.RUN_MIN + GRID.RUN_SPAN * 1.2) * dt + Math.hypot(GRID.ROW_L, GRID.CH_W) + 0.2, `${b} moved ${d.toFixed(1)} m in ${dt.toFixed(2)} s (${t.to})`);
          }
          frames++;
        }
        prev = t.court;
      }
    }
  }
  assert.ok(frames > 2000);
});

test('one on one is still there, untouched: no zone in its trace, markers on their players', () => {
  const rng = mulberry32(3);
  for (let i = 0; i < 40; i++) {
    const p = resolveChain(rng, ctx(i % 3, 'oneOnOne'), STARTS[i % 4]);
    for (const t of p.chain) {
      assert.equal(t.court?.zone, undefined);
      for (const c of t.candidates || []) if (c.race) { assert.equal(c.race.cls, undefined); assert.equal(c.race.mk, OPPOSITE[c.bib]); }
    }
  }
});

/* ---- WINNING THE BALL IN THE LANE ----------------------------------------- */

/* The middle channel, C on the ball, and a pass up it past the screen. */
const MIDDLE = {
  atk: { GK: [1, 2], GD: [3, 1], WD: [4, 3], C: [5, 2], WA: [8, 2], GA: [8, 0], GS: [11, 2] },
  def: { GS: [3, 2], GA: [4, 1], WA: [5, 2], C: [6, 2], WD: [7, 3], GD: [8, 1], GK: [11, 2] },
};

test('a spare defender has nobody to mark: only in a zone, and never one who has a player', () => {
  const r = rig({ carrier: 'C', ...MIDDLE });
  const spare = ATTACK_BIBS.filter((b) => isSpare(r.S, r.court, b));
  assert.ok(spare.length >= 2, `spare: ${spare}`);
  for (const b of spare) for (const a of ATTACK_BIBS) assert.notEqual(markerOf(r.S, r.court, a), b);
  assert.equal(isSpare(r.S, r.court, 'GK'), false, 'their GK has our GS to watch');
  const one = rig({ carrier: 'C', ...MIDDLE, style: 'oneOnOne' });
  for (const b of ATTACK_BIBS) assert.equal(isSpare(one.S, one.court, b), false, `one on one ${b} has a player`);
});

test('first to the ball in her lane, a spare defender wins it more often than a marker would; one on one does not move', () => {
  assert.equal(K.LANE_SPARE, 0.35);
  const lane = (style, size) => {
    const was = K.LANE_SPARE;
    K.LANE_SPARE = size;
    try {
      const r = rig({ carrier: 'C', ...MIDDLE, style });
      Object.assign(r.S, { grid: r.court, race: {}, sel: {}, defU: {}, habits: {}, team: {}, sharpness: {}, stale: 1, held: 0 });
      return passOdds(r.S, 'WA', 0.6, { race: raceFor(r.court, r.S, 'WA', 3, 'hold') });
    } finally { K.LANE_SPARE = was; }
  };
  assert.ok(lane('zone', 0).pLane > 0);
  assert.ok(lane('zone', 0.5).pLane > lane('zone', 0).pLane);
  assert.ok(lane('zone', 1).pLane > lane('zone', 0.5).pLane);
  assert.deepEqual(lane('oneOnOne', 1), lane('oneOnOne', 0));
  /* Not noticing her, the passer thinks the ball gets through more often. */
  const z = lane('zone', 0.5), o = lane('oneOnOne', 0.5);
  assert.ok(z.pSpare > 0 && z.unseenCaught > z.caught && z.unseenCaught <= 1);
  assert.ok(o.pSpare === 0 && o.unseenCaught === o.caught);
});

test('the passer may miss a spare defender: the better her vision the less often; never one on one; same seed, same play', () => {
  const missed = (style, d) => {
    let n = 0, all = 0;
    for (let k = 0; k < 2; k++) {
      const at = squad(700 + k, 11).onCourt, de = squad(800 + k, 11).onCourt;
      const attack = Object.fromEntries(Object.entries(at).map(([b, o]) => [b, { ...o, player: { ...o.player, attr: { ...o.player.attr, vision: d } } }]));
      for (let i = 0; i < 120; i++) {
        const go = (explain) => resolveChain(mulberry32(5000 + i), { attack, defence: de, repertoire: PLAYS, familiarity: 0.55, understanding: {}, sharpness: {}, defUnderstanding: {}, court: true, explain, defPlan: { defenceStyle: style } }, STARTS[i % 4]);
        const p = go(false);
        if (i < 15) assert.deepEqual(go(true).chain.map((t) => [t.to, t.carrier, t.t]), p.chain.map((t) => [t.to, t.carrier, t.t]), 'explaining a possession does not change it');
        for (const t of p.chain) for (const o of t.options || []) if (o.kind !== 'shoot') { all++; if (o.missed) n++; }
      }
    }
    return n / all;
  };
  const poor = missed('zone', 6), good = missed('zone', 17);
  assert.ok(good > 0 && poor > 2 * good, `missed: ${(100 * poor).toFixed(1)}% of options with poor vision, ${(100 * good).toFixed(1)}% with good`);
  assert.equal(missed('oneOnOne', 6), 0);
});

/* ---- WHO WON IT ----------------------------------------------------------- */

test('who won it: the defender who did, not the opposite number; and she may play where she has it', () => {
  const at = squad(700, 11).onCourt, de = squad(800, 11).onCourt;
  const play = (style, n) => Array.from({ length: n }, (_, i) => resolveChain(mulberry32(3000 + i), {
    attack: at, defence: de, repertoire: PLAYS, familiarity: 0.55, understanding: {}, sharpness: {}, defUnderstanding: {}, court: true, defPlan: { defenceStyle: style },
  }, [{ type: 'centre' }, { type: 'turnover', band: 2, carrier: 'C' }, { type: 'rebound', band: 0, carrier: 'GK' }][i % 3]));
  let tips = 0, catches = 0, others = 0;
  for (const p of play('zone', 700)) {
    if (p.outcome !== 'turnover') continue;
    const last = p.chain.at(-1);
    assert.ok(LEGAL[p.end.carrier].includes(p.end.band), `${p.end.carrier} may start in band ${p.end.band}`);
    assert.equal(p.end.carrier, last.winner);
    const i = p.chain.findLastIndex((t) => /^(RELEASE|CLEAR|FEED)$/.test(t.to));
    if (i < 0) continue;
    const thrown = p.chain[i], before = p.chain[i - 1].court.cells;
    if (/^(TIPPED|PRESSED)$/.test(last.to) || /^tipped/.test(last.how || '')) {
      tips++;
      assert.deepEqual(before.def[last.winner], before.atk[thrown.carrier], 'she stood on the passer');
    }
    if (last.to === 'CONTESTED' || last.how === 'contested') {
      const scan = p.chain.slice(0, i).findLast((t) => t.candidates);
      catches++;
      assert.equal(last.winner, scan.candidates.find((c) => c.bib === thrown.receiver).race.by, 'first to the catch');
      if (last.winner !== OPPOSITE[thrown.receiver]) others++;
    }
  }
  assert.ok(tips > 0 && catches > 20 && others > 0, `${tips} tips, ${catches} at the catch, ${others} not by the opposite number`);
});

test('who won it, one on one: the tip is the passer\'s marker\'s, the catch whoever got there first, a ball thrown away the marker\'s', () => {
  const at = squad(700, 11).onCourt, de = squad(800, 11).onCourt;
  let markers = 0, helpers = 0, away = 0;
  for (let i = 0; i < 700; i++) {
    const p = resolveChain(mulberry32(3000 + i), {
      attack: at, defence: de, repertoire: PLAYS, familiarity: 0.55, understanding: {}, sharpness: {}, defUnderstanding: {}, court: true, defPlan: { defenceStyle: 'oneOnOne' },
    }, [{ type: 'centre' }, { type: 'turnover', band: 2, carrier: 'C' }, { type: 'rebound', band: 0, carrier: 'GK' }][i % 3]);
    if (p.outcome !== 'turnover') continue;
    const last = p.chain.at(-1), j = p.chain.findLastIndex((t) => /^(RELEASE|CLEAR|FEED)$/.test(t.to));
    assert.ok(LEGAL[p.end.carrier].includes(p.end.band), `${p.end.carrier} may start in band ${p.end.band}`);
    assert.equal(p.end.carrier, last.winner);
    if (j < 0) continue;
    const thrown = p.chain[j], marker = OPPOSITE[thrown.receiver];
    if (/^(TIPPED|PRESSED)$/.test(last.to) || /^tipped/.test(last.how || '')) assert.equal(last.winner, OPPOSITE[thrown.carrier]);
    if (/^(WAYWARD|DROPPED)$/.test(last.to) || /^(astray|dropped|stepped)$/.test(last.how || '')) { away++; assert.equal(last.winner, marker, 'nobody won it: her marker takes it'); }
    if (last.to === 'CONTESTED' || last.how === 'contested') {
      const { by } = p.chain.slice(0, j).findLast((t) => t.candidates).candidates.find((c) => c.bib === thrown.receiver).race;
      assert.equal(last.winner, by, 'first to the catch');
      if (by === marker) markers++; else helpers++;
    }
  }
  assert.ok(markers > helpers && helpers > 0 && away > 0, `${markers} by the marker, ${helpers} by a help defender, ${away} thrown away`);
});

test('nobody is blamed for a free catch by a player she was not marking', () => {
  const catchOf = (mk) => digest({ outcome: 'goal', chain: [
    { to: 'RELEASE', carrier: 'C', receiver: 'WA', ball: 2, band: 3 }, { to: 'FLIGHT', carrier: 'C' },
    { to: 'ARRIVE', carrier: 'C', sep: 0.99, ...mk }, { to: 'CAUGHT', carrier: 'WA', by: 'WA', band: 3 }] }).tells.filter(([, , t]) => t === 'left_behind');
  assert.deepEqual(catchOf({}), [['def', 'WD', 'left_behind']], 'one on one: her marker');
  assert.deepEqual(catchOf({ mk: null }), [], 'in a zone, nobody\'s player');
  assert.deepEqual(catchOf({ mk: 'WD' }), [['def', 'WD', 'left_behind']], 'in a zone, still marked');
});
