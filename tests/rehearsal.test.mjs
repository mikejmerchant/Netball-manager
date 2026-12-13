/* The training-screen rehearsal: every tactic animates, stays on court, and
   is the same every time it is watched. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/engine.js';

test('every tactic rehearses on court, the same every time', () => {
  for (const id of Object.keys(E.TACTICS)) {
    const r = E.rehearseTactic(id);
    assert.ok(r, `${id} rehearses`);
    assert.ok(r.frames.length > 5 && r.frames.length <= 150, `${id}: ${r.frames.length} frames`);
    assert.equal(r.captions.length, r.frames.length);
    for (const f of r.frames) {
      assert.equal(f.players.length, 14);
      for (const pl of f.players) {
        assert.ok(pl.x >= 0 && pl.x <= E.COURT_W && pl.y >= 0 && pl.y <= E.COURT_L, `${id}: ${pl.pos} off court`);
        const [lo, hi] = [E.POSITIONS[pl.pos].minT, E.POSITIONS[pl.pos].maxT + 1]
          .map((t) => (pl.isHome ? t * E.THIRD : E.COURT_L - t * E.THIRD)).sort((a, b) => a - b);
        assert.ok(pl.y >= lo - 0.01 && pl.y <= hi + 0.01, `${id}: ${pl.pos} outside her thirds`);
      }
    }
    assert.deepEqual(E.rehearseTactic(id).frames, r.frames, `${id} is deterministic`);
  }
});
