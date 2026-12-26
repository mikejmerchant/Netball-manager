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

/* An older save meets decision speed: every player gets it, inside her
   ceiling, around her passing, and the same save always migrates the same. */
test('an old save gains decisions, the same way every time', () => {
  const old = () => {
    const league = makeLeague(77);
    for (const c of league.clubs) for (const p of c.team.players) { delete p.attr.decisions; delete p.hidden.potential.byAttr.decisions; }
    return { version: 13, savedAt: 'x', league: JSON.parse(JSON.stringify(league)) };
  };
  const a = migrateSave(old()), b = migrateSave(old());
  const players = a.league.clubs.flatMap((c) => c.team.players);
  for (const p of players) {
    assert.ok(p.attr.decisions >= 1 && p.attr.decisions <= 20, p.name);
    assert.ok(p.attr.decisions <= p.hidden.potential.byAttr.decisions, `${p.name} within her ceiling`);
    assert.ok(Math.abs(p.attr.decisions - (p.attr.vision + p.attr.accuracy) / 2) <= 7.5, `${p.name} near her passing (a late developer starts up to 4 lower)`);
  }
  assert.deepEqual(players.map((p) => p.attr.decisions), b.league.clubs.flatMap((c) => c.team.players).map((p) => p.attr.decisions));
  assert.ok(new Set(players.map((p) => p.attr.decisions)).size > 3, 'not all the same');
});

/* v15: a saved week naming a removed instruction drops it; the rest stay. */
test('an old save drops the instructions the review removed', () => {
  const league = JSON.parse(JSON.stringify(makeLeague(5)));
  const raw = { version: 14, savedAt: 'x', league, week: { instructions: { GK: 'box_out', WA: 'show_for_it', GS: 'read_the_feeder', C: 'take_the_safe_ball', WD: 'watch_the_gap', GD: 'force_her_wide' } } };
  assert.deepEqual(migrateSave(raw).week.instructions, { WA: 'show_for_it', C: 'take_the_safe_ball' });
});

/* v18/v19: the seven weak instructions, removed after re-measuring. */
test('a v17 save drops the seven weak instructions', () => {
  const league = JSON.parse(JSON.stringify(makeLeague(5)));
  const raw = { version: 17, savedAt: 'x', league, week: { instructions: { GK: 'cover_across', GD: 'front_her', WD: 'stay_goalside', C: 'wait_for_the_better_ball', WA: 'hold_width', GA: 'throw_it_early', GS: 'look_up_first' } } };
  raw.week.instructions.GA = 'give_her_room';
  assert.deepEqual(migrateSave(raw).week.instructions, { WD: 'stay_goalside' });
});
