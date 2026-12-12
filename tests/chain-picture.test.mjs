/* THE CHAIN ON COURT. A possession from the pass-chain engine is drawn pass by
   pass as it was played (src/picture.js, buildPicture), and drawing it never
   changes it. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/engine.js';
import { buildPicture, COURT } from '../src/picture.js';

const matches = () => {
  const L = E.makeLeague(11);
  return [0, 2, 4].map((i) => E.playAIMatch(structuredClone(L.clubs[i]), structuredClone(L.clubs[i + 1]), 7 + i));
};

test('every completed pass of the chain is drawn, in order, from her hands to hers', () => {
  for (const m of matches()) {
    for (const p of m.possessions) {
      const before = JSON.stringify(p);
      const pic = buildPicture(p, { seed: 3 });
      assert.equal(JSON.stringify(p), before, 'drawing never touches the possession');
      const drawn = pic.events.filter((e) => e.kind === 'pass' && e.from.startsWith('att:') && e.to.startsWith('att:'))
        .map((e) => `${e.from.slice(4)}>${e.to.slice(4)}`);
      const played = p.chain.filter((c) => c.ok).map((c) => `${c.thrower}>${c.receiver}`);
      assert.deepEqual(drawn.slice(0, played.length), played);
      assert.equal(pic.frames[0].holder, `att:${p.chain[0].thrower}`, 'she starts with the ball');
    }
  }
});

test('no drawn pass crosses a whole third, and the ball never jumps', () => {
  const T = COURT.l / 3;
  for (const m of matches()) {
    for (const p of m.possessions) {
      const pic = buildPicture(p, { seed: 3 });
      const F = pic.frames;
      for (const e of pic.events.filter((x) => x.kind === 'pass' && x.from.startsWith('att:') && x.to.startsWith('att:'))) {
        const a = F[e.t].att[e.from.slice(4)];
        const land = F.find((f, k) => k > e.t && f.holder === e.to);
        if (!land) continue;
        const b = land.att[e.to.slice(4)];
        assert.ok(!(a[1] < T && b[1] > 2 * T) && !(a[1] > 2 * T && b[1] < T), `${e.from}->${e.to} crosses a third`);
      }
      for (let t = 1; t < F.length; t++) {
        assert.ok(Math.hypot(F[t].ball[0] - F[t - 1].ball[0], F[t].ball[1] - F[t - 1].ball[1]) < 8, `ball jumps at ${t}`);
      }
    }
  }
});

/* Both sides' temperament and morale reach the engine. A girl's state of mind
   is worked out for every girl on court, attacking or defending; morale used
   to reach it for the managed side only, so low morale never hurt an
   opponent. */
test("each side's morale reaches the match engine", () => {
  const L = E.makeLeague(11);
  const [h, a] = [structuredClone(L.clubs[1]), structuredClone(L.clubs[2])];
  const m = E.playAIMatch(h, a, 9);
  const id = a.team.players[0].id;
  assert.equal(m.awayMorale[id], a.morale[id].value);
  assert.equal(m.morale[h.team.players[0].id], h.morale[h.team.players[0].id].value);
  // An away side at rock-bottom morale plays worse than the same side content.
  let low = 0, ok = 0;
  for (let s = 1; s <= 30; s++) {
    const a2 = structuredClone(a);
    for (const k of Object.keys(a2.morale)) a2.morale[k].value = 10;
    const x = E.playAIMatch(structuredClone(h), a2, s), y = E.playAIMatch(structuredClone(h), structuredClone(a), s);
    low += x.score.away - x.score.home; ok += y.score.away - y.score.home;
  }
  assert.ok(low < ok, `low morale ${low / 30} against ${ok / 30}`);
});
