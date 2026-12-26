/* The match plan: one quarter's line-up at a time, and how a planned
   quarter becomes the team sheet at a quarter break. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { placeInQuarter, lineupFromPlan } from '../src/matchplan.js';

const lu = (o) => ({ GS: null, GA: null, WA: null, C: null, WD: null, GD: null, GK: null, ...o });
const fit = { status: 'fit', condition: 100 };

test('placing a girl already on court swaps her', () => {
  const next = placeInQuarter(lu({ GS: 'a', GA: 'b' }), 'GA', 'a');
  assert.equal(next.GA, 'a');
  assert.equal(next.GS, 'b');
});

test('an empty choice clears the spot', () => {
  assert.equal(placeInQuarter(lu({ GS: 'a' }), 'GS', '').GS, null);
});

test('a quarter break follows the plan, skipping anyone who cannot play', () => {
  const avail = { a: fit, b: fit, c: fit, d: { status: 'out', reason: 'injured' } };
  const planned = lu({ GS: 'a', GA: 'd', WA: 'b' });
  const current = lu({ GS: 'b', GA: 'c' });
  const next = lineupFromPlan(planned, current, avail);
  assert.equal(next.GS, 'a');
  assert.equal(next.WA, 'b');
  assert.equal(next.GA, 'c', 'the gap is filled from who was on before');
  const ids = Object.values(next).filter(Boolean);
  assert.equal(new Set(ids).size, ids.length, 'nobody twice');
});
