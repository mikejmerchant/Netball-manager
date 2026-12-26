/* Player generation must give the same players for the same seed in every
   JavaScript engine (Node, Chrome, Safari, Firefox). It once used
   sort(() => rng() - 0.5) to shuffle lapses; how often sort calls its
   comparator is up to the engine, so every draw after it differed between
   Node and Chromium. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeTeam, shuffled, makeLeague, migrateSave } from '../src/career.js';
import { mulberry32 } from '../src/content.js';

test('the seeded shuffle is a permutation that uses exactly n - 1 draws', () => {
  for (const n of [0, 1, 2, 5, 12]) {
    const xs = Array.from({ length: n }, (_, i) => i);
    let draws = 0;
    const base = mulberry32(n + 1);
    const rng = () => { draws++; return base(); };
    const out = shuffled(rng, xs);
    assert.equal(draws, Math.max(0, n - 1), `draws for ${n}`);
    assert.deepEqual([...out].sort((a, b) => a - b), xs, 'same elements');
    assert.deepEqual(xs, Array.from({ length: n }, (_, i) => i), 'input untouched');
  }
  assert.deepEqual(shuffled(mulberry32(1), ['a', 'b', 'c', 'd', 'e']), ['e', 'c', 'b', 'a', 'd']);
});

/* GOLDEN. If this changes, every generated league changes for every seed:
   only do that on purpose, and say so in the commit. Decisions (16 Dec 2026)
   draws from its own stream: it was added without changing anything else.
   Heights changed 21 Dec 2026 (adult heights, the same one draw): the
   attributes did not. The adult game (26 Dec 2026): players are made at
   their adult age, so their ceilings are set for it.
test('a generated team is pinned for its seed', () => {
  const t = makeTeam(4242, 'T', 11, '#000');
  const got = t.players.slice(0, 3).map((p) => ({ name: p.name, pos: p.pos, heightCm: p.heightCm, lapses: p.lapses, attr: p.attr }));
  assert.deepEqual(got, [
    { name: 'Brooke Speakman', pos: 'GS', heightCm: 180, lapses: ['loses_mark'], attr: { leading: 14, holding: 10, driving: 13, accuracy: 13, vision: 9, decisions: 14, feed: 12, marking: 9, intercepting: 9, rebounding: 9, speed: 9, stamina: 9, shooting: 9 } },
    { name: 'Chloe Lockwood', pos: 'GA', heightCm: 181, lapses: ['rush_shot'], attr: { leading: 12, holding: 14, driving: 10, accuracy: 11, vision: 13, decisions: 14, feed: 12, marking: 8, intercepting: 12, rebounding: 10, speed: 12, stamina: 8, shooting: 12 } },
    { name: 'Amber Hodgson', pos: 'WA', heightCm: 169, lapses: ['fades_late'], attr: { leading: 12, holding: 12, driving: 9, accuracy: 12, vision: 10, decisions: 9, feed: 9, marking: 11, intercepting: 9, rebounding: 12, speed: 14, stamina: 8, shooting: 12 } },
  ]);
});

/* The junior game's save migrations (decisions, removed instructions) went
   with it: the adult game reads only its own saves (saves.test.mjs). */
test('a junior save, from version 20 or before, is not read', () => {
  const league = JSON.parse(JSON.stringify(makeLeague(5)));
  for (const version of [13, 14, 17, 20]) assert.equal(migrateSave({ version, savedAt: 'x', league }), null, `v${version}`);
});
