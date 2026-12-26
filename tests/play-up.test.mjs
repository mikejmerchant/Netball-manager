/* Playing up: with more than two first-team girls out, development girls are
   called up by themselves, two at most a match. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/engine.js';

/* Twelve registered girls, all fit, and a development group of three. */
function club(seed = 11) {
  const L = E.makeLeague(seed);
  const you = E.playerClub(L);
  you.development = you.team.players.slice(0, 3).map((p, i) => ({ ...p, id: `dev-${i}`, name: `Dev Girl${i}` }));
  for (const p of [...you.team.players, ...you.development]) you.avail[p.id] = { status: 'fit', condition: 100 };
  return { L, you };
}
const out = (you, n) => {
  for (const p of you.team.players.slice(0, n)) you.avail[p.id] = { status: 'out', reason: 'holiday', matchesOut: 1 };
};

test('two girls out: nobody is called up', () => {
  const { L, you } = club();
  assert.equal(you.team.players.length, 12);
  out(you, 2);
  assert.equal(E.autoCallUps(L).called.length, 0);
});

test('three girls out: one is called up; five out: two, and no more', () => {
  const a = club();
  out(a.you, 3);
  const res = E.autoCallUps(a.L);
  assert.equal(res.called.length, 1);
  assert.ok(a.you.team.players.some((x) => x.id === res.called[0].id && x.playingUp), 'she is with the first team, playing up');
  assert.equal(res.news.length, 1);
  assert.equal(E.autoCallUps(a.L).called.length, 0, 'running it again calls up nobody more');

  const b = club();
  out(b.you, 5);
  assert.equal(E.autoCallUps(b.L).called.length, 2);
});

test('a girl who plays an absent girl’s position is called up first', () => {
  const { L, you } = club();
  // The development girls are copies of the first three, so they play the
  // absent girls' positions; make one of them play somewhere else.
  you.development[0].pos = you.team.players[0].pos === 'C' ? 'GK' : 'C';
  out(you, 3);
  const gaps = you.team.players.slice(0, 3).map((p) => p.pos);
  const res = E.autoCallUps(L);
  assert.ok(gaps.includes(res.called[0].pos));
});
