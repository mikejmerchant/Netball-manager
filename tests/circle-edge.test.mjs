/* The plan "protect the circle edge" (key 'pressureFeed'): one on one until
   the ball is in the attacking third, then their WD and C hold the edge of
   the circle (src/zone.js edgeOf, src/court-grid.js edgeOn). And how the
   attack looks ahead against a defence holding a space (chain.js goesWith). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveChain, passOdds, goesWith, K, OPPOSITE, ATTACK_BIBS } from '../src/chain.js';
import { mulberry32 } from '../src/content.js';
import { squad, PLAYS } from '../src/chain-fixtures.js';
import { newCourt, raceFor, zoneRelease, zoneCatch, onBall, markerOf, isSpare, zoneOn, edgeOn, bandOfCell } from '../src/court-grid.js';
import { EDGE, EDGE_FROM, edgeOf } from '../src/zone.js';

const H = squad(1, 14, 'H').onCourt, A = squad(2, 14, 'A').onCourt;
const same = (a, b) => a[0] === b[0] && a[1] === b[1];
const onEdge = (q) => EDGE.some((e) => same(e, q));
const cells = [];
for (let r = 0; r < 12; r++) for (let c = 0; c < 5; c++) cells.push([r, c]);

/* Our C has it in the centre third; everyone one on one. */
const MIDDLE = {
  atk: { GS: [11, 2], GA: [8, 1], WA: [8, 4], C: [6, 2], WD: [4, 1], GD: [3, 3], GK: [1, 2] },
  def: { GS: [1, 2], GA: [3, 3], WA: [4, 1], C: [6, 2], WD: [8, 4], GD: [8, 1], GK: [11, 2] },
};
function rig(style, carrier, { atk, def } = MIDDLE) {
  const S = {
    attack: H, defence: A, carrier, ball: bandOfCell(atk[carrier]), bands: Object.fromEntries(ATTACK_BIBS.map((b) => [b, bandOfCell(atk[b])])),
    situation: null, duel: {}, clock: 0, dead: true, realTime: true, defPlan: { defenceStyle: style }, defPull: 0.65,
    race: {}, sel: {}, defU: {}, habits: {}, team: {}, sharpness: {}, stale: 1, held: 0,
  };
  const court = newCourt(S, 'turnover', { atk, def });
  S.grid = court;
  const pass = (bib, cell) => {
    const from = [...court.atk[S.carrier]];
    zoneRelease(court, S, cell, bib);
    court.atk[bib] = [...cell]; court.ball = [...cell];
    S.carrier = bib; S.ball = bandOfCell(cell); S.bands[bib] = S.ball;
    zoneCatch(court, S, from, cell);
  };
  return { S, court, pass };
}

test('the edge: every cell outside the circle that touches it, in order round it', () => {
  const inside = cells.filter((q) => bandOfCell(q) === 4);
  const touching = cells.filter((q) => bandOfCell(q) !== 4 && inside.some((i) => Math.abs(i[0] - q[0]) + Math.abs(i[1] - q[1]) === 1));
  assert.deepEqual(EDGE.map(String).sort(), touching.map(String).sort());
  for (let i = 1; i < EDGE.length; i++) assert.ok(Math.max(Math.abs(EDGE[i][0] - EDGE[i - 1][0]), Math.abs(EDGE[i][1] - EDGE[i - 1][1])) === 1);
});

test('two places on the edge, whatever the ball does in the attacking third', () => {
  for (const q of cells.filter((x) => x[0] >= EDGE_FROM && bandOfCell(x) !== 4)) {
    for (const side of [-1, 1]) {
      const [first, second] = edgeOf(q, side).map((x) => x.station);
      assert.ok(onEdge(first) && onEdge(second) && !same(first, second), `ball ${q}: ${first}, ${second}`);
      /* The feeder on the edge: the first goes to her; if she already has a
         marker, one stands either side of her. */
      if (onEdge(q)) {
        assert.ok(same(first, q));
        const pair = edgeOf(q, side, true).map((x) => x.station);
        assert.ok(pair.every((x) => onEdge(x) && !same(x, q)) && !same(...pair));
      }
    }
  }
  /* The ball wide on the right: the pass in crosses the edge on the right. */
  assert.deepEqual(edgeOf([8, 4], 1).map((x) => x.station), [[9, 3], [9, 2]]);
  assert.deepEqual(edgeOf([8, 0], -1).map((x) => x.station), [[9, 1], [9, 2]]);
});

test('one on one until the ball is near the circle; then WD and C hold its edge, and go back when it goes out', () => {
  const r = rig('pressureFeed', 'C');
  assert.ok(edgeOn(r.S) && !zoneOn(r.S));
  for (const b of ATTACK_BIBS) assert.equal(markerOf(r.S, r.court, b), OPPOSITE[b]);
  r.pass('WA', [8, 4]);
  assert.ok(zoneOn(r.S), 'they hold the edge');
  const jobs = r.court.zone.jobs;
  assert.deepEqual(ATTACK_BIBS.filter((b) => jobs[b].station).sort(), ['C', 'WD']);
  assert.deepEqual([jobs.WD.station, jobs.C.station].map(String).sort(), ['9,2', '9,3']);
  for (const b of ['GS', 'GA', 'WD', 'GD', 'GK']) assert.equal(markerOf(r.S, r.court, b), OPPOSITE[b], `${b} keeps her marker`);
  assert.ok(r.court.zone.hold.WD > 0 && r.court.zone.hold.C > 0, 'they have to see it before they go');
  r.pass('C', [6, 2]);
  assert.ok(!zoneOn(r.S), 'back to their players');
  for (const b of ATTACK_BIBS) assert.equal(markerOf(r.S, r.court, b), OPPOSITE[b]);
  assert.equal(onBall(r.S, r.court), 'C');
});

test('a defender free on the edge wins no more of the balls she reaches than any other: the rate is the zone\'s', () => {
  const lane = (style, size) => {
    const was = K.LANE_SPARE;
    K.LANE_SPARE = size;
    try {
      const r = rig(style, 'WA', { atk: MIDDLE.atk, def: { ...MIDDLE.def, WD: [9, 3], C: [9, 2] } });
      const o = passOdds(r.S, 'GS', 0.6, { race: raceFor(r.court, r.S, 'GS', 4, 'hold') });
      return { o, spare: ['WD', 'C'].filter((b) => isSpare(r.S, r.court, b)) };
    } finally { K.LANE_SPARE = was; }
  };
  const a = lane('pressureFeed', 0), b = lane('pressureFeed', 1);
  assert.deepEqual(a.spare, ['WD', 'C']);
  assert.ok(a.o.pLane > 0, 'they are in the way of the feed');
  assert.deepEqual(a.o, b.o);
});

test('looking ahead, the attack takes a marker with her player, and leaves a defender holding a space where she is', () => {
  const one = rig('oneOnOne', 'WA');
  for (const b of ATTACK_BIBS) assert.equal(goesWith(one.S, b), OPPOSITE[b]);
  const edge = rig('pressureFeed', 'WA', { atk: MIDDLE.atk, def: { ...MIDDLE.def, WD: [9, 3], C: [9, 2] } });
  assert.equal(goesWith(edge.S, 'WA'), null);
  assert.equal(goesWith(edge.S, 'C'), null);
  assert.equal(goesWith(edge.S, 'GA'), 'GD');
});

test('in play: WD and C are on the edge far more than one on one; the same seed gives the same possession', () => {
  const play = (style, seed) => resolveChain(mulberry32(seed), {
    attack: H, defence: A, repertoire: PLAYS, familiarity: 0.55, understanding: {}, sharpness: {}, defUnderstanding: {},
    court: true, atkPlan: { attackStyle: 'patient' }, defPlan: { defenceStyle: style },
  }, { type: 'centre' });
  const both = (style) => {
    let looks = 0, n = 0;
    for (let i = 0; i < 120; i++) {
      for (const t of play(style, 900 + i).chain) {
        if (t.to !== 'A_SCAN' || t.held !== 0) continue;
        const { atk, def } = t.court.cells;
        if (!atk[t.carrier] || atk[t.carrier][0] < EDGE_FROM || bandOfCell(atk[t.carrier]) === 4) continue;
        looks++;
        if (onEdge(def.WD) && onEdge(def.C)) n++;
      }
    }
    return n / looks;
  };
  const edge = both('pressureFeed'), one = both('oneOnOne');
  assert.ok(edge > one + 0.2, `both on the edge: ${edge.toFixed(2)}, one on one ${one.toFixed(2)}`);
  assert.deepEqual(play('pressureFeed', 7), play('pressureFeed', 7));
});
