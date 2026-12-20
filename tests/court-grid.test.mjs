/* The court grid (mechanistic engine, step 2): kept alongside the chain,
   read by nothing yet. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveChain, OPPOSITE } from '../src/chain.js';
import { mulberry32 } from '../src/content.js';
import { squad, PLAYS } from '../src/chain-fixtures.js';
import { cellOf, groundOf, GRID } from '../src/court-grid.js';

const STARTS = [{ type: 'centre' }, { type: 'turnover', band: 1, carrier: 'GD' }, { type: 'turnover', band: 3, carrier: 'WA' }, { type: 'rebound', band: 0, carrier: 'GK' }];
const ctx = (k, court) => ({ attack: squad(100 + k, 11, 'H').onCourt, defence: squad(300 + k, 11, 'A').onCourt, repertoire: PLAYS, familiarity: 0.55, understanding: {}, sharpness: {}, defUnderstanding: {}, court, lean: true });
const strip = (p) => JSON.stringify(p, (k, v) => (k === 'court' ? undefined : v));

test('the court changes nothing: the same possessions with and without it', () => {
  for (let k = 0; k < 4; k++) {
    const a = mulberry32(k + 1), b = mulberry32(k + 1);
    for (let i = 0; i < 200; i++) assert.equal(strip(resolveChain(a, ctx(k, true), STARTS[i % 4])), strip(resolveChain(b, ctx(k, false), STARTS[i % 4])));
  }
});

test('on the court: everyone stays in her own area, the girl with the ball stays still, markers stay with their players', () => {
  let frames = 0, snaps = 0, passes = 0;
  for (let k = 0; k < 4; k++) {
    const rng = mulberry32(k + 11);
    for (let i = 0; i < 300; i++) {
      const p = resolveChain(rng, ctx(k, true), STARTS[i % 4]);
      snaps += p.court.snaps; passes += p.passes;
      let prev = null;
      for (const st of p.chain) {
        const c = st.court;
        if (!c) continue;
        frames++;
        for (const [side, o] of [['atk', c.atk], ['def', c.def]]) {
          for (const [bib, q] of Object.entries(o)) {
            assert.ok(groundOf(side, bib).includes(cellOf(q)[0]), `${side} ${bib} at ${q} in ${st.to}`);
            assert.ok(q[0] >= 0 && q[0] <= GRID.L && q[1] >= 0 && q[1] <= GRID.W);
          }
        }
        for (const [d, q] of Object.entries(c.def)) {
          const a = c.atk[OPPOSITE[d]];
          if (a) assert.ok(Math.hypot(q[0] - a[0], q[1] - a[1]) < 8, `${d} lost her player`);
        }
        if (prev?.court && prev.carrier === st.carrier && /HOLD|CHOOSE|SCAN/.test(st.to)) assert.deepEqual(prev.court.atk[st.carrier], c.atk[st.carrier]);
        prev = st;
      }
    }
  }
  assert.ok(frames > 5000);
  assert.ok(snaps / passes < 0.01, `chain and court disagree on ${(100 * snaps / passes).toFixed(1)}% of catches`);
});
