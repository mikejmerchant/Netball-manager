/* The pass-chain prototype (src/chain.js): the rules of netball hold, the
   trace only walks declared edges, it is deterministic, and its record has
   the shape emulate.js's resolvePossession returns. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mulberry32 } from '../src/content.js';
import {
  resolveChain, playChainMatch, STATES, EDGES, LEGAL, THIRD_OF_BAND, OPPOSITE,
} from '../src/chain.js';
import { squad, cfgFor, PLAYS } from '../src/chain-fixtures.js';

const H = squad(11, 11), A = squad(22, 11);
const ctx = () => ({
  attack: H.onCourt, defence: A.onCourt, repertoire: PLAYS, familiarity: 0.55,
  understanding: H.understanding, sharpness: {}, defUnderstanding: A.understanding,
});
const STARTS = [{ type: 'centre' }, { type: 'turnover', band: 1, carrier: 'GD' },
  { type: 'turnover', band: 3, carrier: 'WA' }, { type: 'rebound', band: 0, carrier: 'GK' }];

function many(n, seed = 1) {
  const rng = mulberry32(seed);
  return Array.from({ length: n }, (_, i) => resolveChain(rng, ctx(), STARTS[i % STARTS.length]));
}

test('every step of every trace follows a declared edge from a start to an end', () => {
  const edges = new Set(EDGES.map(([a, b]) => `${a}>${b}`));
  const ends = new Set(['GOAL', 'DEF_REBOUND', 'HELD_BALL', 'TIPPED', 'WAYWARD', 'LANE_INT', 'CONTESTED', 'DROPPED', 'INFRINGE']);
  for (const p of many(1500)) {
    assert.equal(STATES[p.chain[0].to].kind, 'start');
    for (const t of p.chain.slice(1)) assert.ok(edges.has(`${t.from}>${t.to}`), `${t.from}>${t.to}`);
    assert.ok(ends.has(p.chain.at(-1).to), p.chain.at(-1).to);
  }
});

test('every declared edge is reachable', () => {
  const seen = new Set();
  for (const p of many(6000, 3)) for (const t of p.chain) if (t.from) seen.add(`${t.from}>${t.to}`);
  const missing = EDGES.map(([a, b]) => `${a}>${b}`).filter((k) => !seen.has(k));
  /* A held ball needs three seconds with nothing on, which is rare by design. */
  assert.deepEqual(missing.filter((k) => k !== 'HOLD>HELD_BALL'), []);
});

test('the rules: legal bands, no pass over a whole third, centre pass caught in the centre third', () => {
  for (const p of many(1500, 5)) {
    let first = true;
    for (const t of p.chain) {
      if (t.to === 'SCAN') for (const [bib, band] of Object.entries(t.bands)) assert.ok(LEGAL[bib].includes(band), `${bib} in ${band}`);
      if (t.to === 'RELEASE') {
        assert.ok(Math.abs(THIRD_OF_BAND[t.ball] - THIRD_OF_BAND[t.band]) <= 1, `pass ${t.ball} -> ${t.band}`);
        if (first && p.chain[0].to === 'START_CENTRE') assert.equal(t.band, 2);
        first = false;
      }
      if (t.to === 'SHOOT') { assert.ok(['GS', 'GA'].includes(t.shooter)); assert.equal(t.ball, 4); }
    }
  }
});

test('probabilities stay probabilities', () => {
  for (const p of many(800, 7)) {
    for (const t of p.chain) {
      for (const k of ['pTip', 'pWild', 'pLane', 'pContest', 'pDrop', 'caught', 'pGoal', 'pBack', 'sep']) {
        if (t[k] != null) assert.ok(t[k] >= 0 && t[k] <= 1, `${t.to}.${k} = ${t[k]}`);
      }
    }
  }
});

test('deterministic for a seed', () => {
  const a = many(200, 9).map((p) => JSON.stringify(p.chain));
  const b = many(200, 9).map((p) => JSON.stringify(p.chain));
  assert.deepEqual(a, b);
});

test('returns the record emulate.js returns, and where the next possession starts', () => {
  const keys = ['outcome', 'turnoverKind', 'moment', 'lapse', 'tactic', 'suited', 'execution', 'breakAt', 'shooter', 'made', 'rushed', 'putback'];
  for (const p of many(400, 11)) {
    for (const k of keys) assert.ok(k in p, k);
    assert.ok(['goal', 'miss', 'turnover'].includes(p.outcome));
    if (p.outcome === 'goal') assert.deepEqual(p.end, { type: 'centre' });
    else {
      /* The girl who won it may stand where she won it. */
      assert.ok(LEGAL[p.end.carrier].includes(p.end.band), `${p.end.carrier} starts in ${p.end.band}`);
    }
    if (p.outcome === 'turnover') assert.ok(Object.values(OPPOSITE).includes(p.end.carrier));
  }
});

test('a match lands near the emulation\'s calibration band', () => {
  let goals = 0, turnovers = 0, shots = 0, made = 0;
  const N = 40;
  for (let i = 0; i < N; i++) {
    const m = playChainMatch(cfgFor(squad(100 + i, 11), squad(500 + i, 11)), mulberry32(i + 1));
    goals += m.score.home + m.score.away;
    turnovers += m.stats.home.turnovers + m.stats.away.turnovers;
    shots += m.stats.home.shots + m.stats.away.shots; made += m.stats.home.goals + m.stats.away.goals;
  }
  assert.ok(goals / N > 34 && goals / N < 60, `goals ${goals / N}`);
  assert.ok(made / shots > 0.55 && made / shots < 0.75, `accuracy ${made / shots}`);
  assert.ok(turnovers / N / 2 > 15 && turnovers / N / 2 < 32, `turnovers ${turnovers / N / 2}`);
});
