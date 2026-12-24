/* Pressure on the passer (court-grid.js pressureOf; chain.js ARMS_VISION and
   ARMS_THROW). The mechanism is built and its size is 0 until there is match
   data for it, so what is checked is that it is off as shipped, that it reads
   the board as it should, and that, switched on, it does what it says and no
   more: no seconds added to a release. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveChain, passOdds, K, ATTACK_BIBS } from '../src/chain.js';
import { mulberry32 } from '../src/content.js';
import { squad, PLAYS } from '../src/chain-fixtures.js';
import { newCourt, raceFor, pressureOf, bandOfCell, RACE } from '../src/court-grid.js';

const H = squad(1, 14, 'H').onCourt, A = squad(2, 14, 'A').onCourt;
/* A girl with these attributes set. */
const having = (side, bib, attr) => ({ ...side, [bib]: { ...side[bib], player: { ...side[bib].player, attr: { ...side[bib].player.attr, ...attr } } } });
const MARK = (v) => ({ marking: v, intercepting: v }), POISE = (v) => ({ vision: v, decisions: v });
const ATK = { GK: [1, 2], GD: [3, 1], WD: [4, 3], C: [6, 2], WA: [8, 3], GA: [9, 1], GS: [11, 2] };
const DEF = { GS: [1, 2], GA: [3, 1], WA: [4, 3], C: [6, 2], WD: [8, 3], GD: [9, 1], GK: [11, 2] };
/* C has the ball, one on one, everyone on her player; `at` moves C's marker. */
function rig({ attack = H, defence = A, at = DEF.C } = {}) {
  const S = {
    attack, defence, carrier: 'C', ball: bandOfCell(ATK.C), bands: Object.fromEntries(ATTACK_BIBS.map((b) => [b, bandOfCell(ATK[b])])),
    situation: null, duel: {}, clock: 0, held: 0, realTime: true, defPlan: { defenceStyle: 'oneOnOne' }, defPull: 0.65, race: {}, sel: {}, stale: 1, vScale: 1, defU: {}, habits: {}, team: {}, sharpness: {},
  };
  const court = newCourt(S, 'turnover', { atk: ATK, def: { ...DEF, C: at } });
  S.grid = court;
  return { S, court, race: (bib) => raceFor(court, S, bib, S.bands[bib], 'hold') };
}
/* The same thing with the sizes set, put back afterwards. */
function withArms(vision, thrown, fn) {
  const was = [K.GEO, K.ARMS_VISION, K.ARMS_THROW];
  [K.GEO, K.ARMS_VISION, K.ARMS_THROW] = [1, vision, thrown];
  try { return fn(); } finally { [K.GEO, K.ARMS_VISION, K.ARMS_THROW] = was; }
}
const play = (seed, style, n = 25) => {
  const at = squad(700, 17).onCourt, de = squad(800, 17).onCourt;
  return Array.from({ length: n }, (_, i) => resolveChain(mulberry32(seed + i), { attack: at, defence: de, repertoire: PLAYS, familiarity: 0.55, understanding: {}, sharpness: {}, defUnderstanding: {}, court: true, defPlan: { defenceStyle: style } }, { type: 'centre' }));
};

test('as shipped it is off: how hard she is pressed changes nothing', () => {
  assert.equal(K.ARMS_VISION, 0);
  assert.equal(K.ARMS_THROW, 0);
  withArms(0, 0, () => {
    const weak = rig({ defence: having(A, 'C', MARK(4)) }), strong = rig({ defence: having(A, 'C', MARK(20)) });
    assert.ok(pressureOf(strong.S, strong.court) > pressureOf(weak.S, weak.court));
    assert.equal(wild(strong), wild(weak));
  });
});
const wild = (r, bib = 'WA') => passOdds(r.S, bib, 0.6, { race: r.race(bib) }).pWild;

test('the pressure: only from a girl who is there and in play, and a contest of marker and passer', () => {
  const p = (o, off = null) => { const r = rig(o); r.S.penaltyOff = off; return pressureOf(r.S, r.court); };
  assert.equal(p({ at: [7, 2] }), 0, 'a cell away: nobody on her');
  assert.equal(p({}, 'C'), 0, 'penalised: she stands out of it');
  assert.ok(p({}) > 0);
  assert.ok(p({ defence: having(A, 'C', MARK(18)) }) > p({ defence: having(A, 'C', MARK(10)) }), 'a better marker presses more');
  assert.ok(p({ attack: having(H, 'C', POISE(18)) }) < p({ attack: having(H, 'C', POISE(10)) }), 'a more poised passer feels it less');
});

test('the throw: pressed beyond an even contest she misses by more, with nobody on her by less, and an even contest is the engine as fitted', () => {
  const hard = () => rig({ defence: having(A, 'C', MARK(20)), attack: having(H, 'C', POISE(8)) }), free = () => rig({ attack: having(H, 'C', POISE(8)), at: [7, 2] });
  const off = withArms(0, 0, () => [wild(hard()), wild(free())]);
  const on = withArms(0, 1, () => [wild(hard()), wild(free())]);
  assert.ok(on[0] > off[0], 'hurried');
  assert.ok(on[1] < off[1], 'unmarked');
  /* An even contest: whatever the size, the same odds. */
  let lo = 1, hi = 20;
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2, q = rig({ defence: having(A, 'C', MARK(m)) }); if (pressureOf(q.S, q.court) < RACE.REACT_EVEN) lo = m; else hi = m; }
  const level = () => rig({ defence: having(A, 'C', MARK(hi)) });
  assert.ok(Math.abs(pressureOf(level().S, level().court) - RACE.REACT_EVEN) < 1e-6);
  assert.ok(Math.abs(withArms(0, 2, () => wild(level())) - withArms(0, 0, () => wild(level()))) < 1e-6);
});

test('no seconds are added: the race for a pass is the same however hard the passer is pressed and whatever the sizes', () => {
  const at = (v, t) => withArms(v, t, () => { const { sep, flight, first } = rig().race('WA'); return { sep, flight, first }; });
  assert.deepEqual(at(3, 3), at(0, 0));
});

test('her eyes: pressed beyond an even contest she sees fewer options, below it more', () => {
  /* The same seed: what she sees at her first look. */
  const seen = (size, marker, poise) => withArms(size, 0, () => {
    const at = Object.fromEntries(Object.entries(squad(700, 14).onCourt).map(([b, o]) => [b, having({ [b]: o }, b, POISE(poise))[b]]));
    const de = Object.fromEntries(Object.entries(squad(800, 14).onCourt).map(([b, o]) => [b, having({ [b]: o }, b, MARK(marker))[b]]));
    const p = resolveChain(mulberry32(5), { attack: at, defence: de, repertoire: PLAYS, familiarity: 0.55, understanding: {}, sharpness: {}, defUnderstanding: {}, court: true, defPlan: { defenceStyle: 'oneOnOne' } }, { type: 'centre' });
    const c = p.chain.find((t) => /_CHOOSE$/.test(t.to));
    return [c.press > RACE.REACT_EVEN, c.sees];
  });
  /* The second is a passer who does not see everyone to begin with. */
  const [hard, sees] = seen(1, 18, 10), [soft, more] = seen(1, 2, 6);
  assert.equal(hard, true);
  assert.equal(soft, false);
  assert.ok(sees < seen(0, 18, 10)[1]);
  assert.ok(more > seen(0, 2, 6)[1]);
});

test('in play, switched on: the same seed gives the same possession, every possession ends, the three seconds hold', () => {
  for (const style of ['oneOnOne', 'zone']) {
    const a = withArms(0.5, 0.5, () => play(900, style)), b = withArms(0.5, 0.5, () => play(900, style));
    assert.deepEqual(a, b);
    for (const p of a) {
      assert.ok(p.outcome);
      for (const t of p.chain) if (t.held != null) assert.ok(t.held <= K.MAX_HELD);
    }
  }
});
