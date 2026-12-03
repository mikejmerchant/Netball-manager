/* Engine tests. Run with `npm test` (Node's built-in test runner, no extra packages).

   These check the engine the app actually ships: league generation, AI fixtures,
   a managed match driven the way match-worker.js drives it, and saves. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/engine.js';

const json = (x) => JSON.stringify(x);

/* Drive a managed match to full time the way match-worker.js does. */
function playManaged(home, away, seed) {
  const lineup = E.aiLineup(home.team, home.avail, null);
  const m = E.createMatch(home.team, away.team, home.tactics, seed, lineup, {}, away.avail,
    { managedAvail: home.avail });
  E.centrePass(m);
  m.lastCentre = 'away';
  let ticks = 0;
  let breaks = 0;
  while (!m.finished) {
    assert.ok(ticks < 200_000, 'managed match never reached full time');
    if (m.awaitingLineup) {
      breaks++;
      E.applyLineup(m, E.aiLineup(home.team, home.avail, m.quartersPlayed), {});
    }
    E.tick(m);
    ticks++;
  }
  return { m, breaks };
}

test('save version is 10', () => {
  assert.equal(E.SAVE_VERSION, 10);
});

test('league generation is deterministic', () => {
  assert.equal(json(E.serialiseLeague(E.makeLeague(123))), json(E.serialiseLeague(E.makeLeague(123))));
  assert.notEqual(json(E.serialiseLeague(E.makeLeague(123))), json(E.serialiseLeague(E.makeLeague(124))));
});

test('a new league is well formed', () => {
  const L = E.makeLeague(123);
  assert.equal(L.clubs.length, 8);
  assert.equal(L.clubs.filter((c) => c.isPlayer).length, 1);
  assert.equal(new Set(L.clubs.map((c) => c.id)).size, L.clubs.length, 'club ids are unique');
  for (const c of L.clubs) {
    assert.ok(c.team.players.length >= 7, `${c.name} can field seven`);
  }
  assert.ok(L.fixtures.length > 0);
  assert.equal(E.leagueTable(L).length, L.clubs.length);
});

test('AI fixtures finish with sane, repeatable scores', () => {
  const L = E.makeLeague(123);
  const [a, b] = L.clubs;
  for (const seed of [1, 42, 999]) {
    const m = E.playAIMatch(a, b, seed);
    assert.ok(m.finished);
    for (const side of ['home', 'away']) {
      assert.ok(Number.isInteger(m.score[side]) && m.score[side] >= 0 && m.score[side] < 150,
        `score.${side} = ${m.score[side]}`);
    }
    assert.ok(m.score.home + m.score.away > 0, 'someone scored');
    assert.deepEqual(E.playAIMatch(a, b, seed).score, m.score, 'same seed, same result');
  }
});

test('a managed match runs to full time with three quarter breaks', () => {
  const L = E.makeLeague(123);
  const [a, b] = L.clubs;
  const { m, breaks } = playManaged(a, b, 7);
  assert.equal(breaks, 3);
  const s = E.managedMatchSummary(m);
  assert.equal(s.ourScore, m.score.home);
  assert.equal(s.theirScore, m.score.away);
  assert.equal(playManaged(a, b, 7).m.score.home, m.score.home, 'same seed, same result');
});

test('a league survives serialise → JSON → revive', () => {
  const L = E.makeLeague(321);
  const raw = JSON.parse(json(E.serialiseLeague(L)));
  const back = E.reviveLeague(raw);
  assert.equal(json(E.serialiseLeague(back)), json(E.serialiseLeague(L)));
});

test('saves are stamped with the current version and older saves migrate', () => {
  const save = E.makeSave('test', E.makeLeague(5), { name: 'Coach' });
  assert.equal(save.version, E.SAVE_VERSION);
  const old = JSON.parse(json({ ...save, version: 9 }));
  assert.equal(E.migrateSave(old).version, E.SAVE_VERSION);
});

/* FINGERPRINT. Pins exact results, so any change to the engine's behaviour
   fails here. That is the point: if the change was intended, update these
   numbers in the same commit and say why in the message. */
test('engine fingerprint', () => {
  const L = E.makeLeague(123);
  const [a, b, c] = L.clubs;
  const got = {
    ab42: E.playAIMatch(a, b, 42).score,
    bc7: E.playAIMatch(b, c, 7).score,
    managed7: playManaged(a, b, 7).m.score,
  };
  assert.deepEqual(got, FINGERPRINT);
});

const FINGERPRINT = {
  ab42: { home: 21, away: 13 },
  bc7: { home: 11, away: 23 },
  managed7: { home: 19, away: 19 },
};

/* DOUBLING UP IS DELIBERATE (decided 3 Dec 2026, plan item G3). When a girl's
   individual focus is the same session as the squad session, BOTH slots get the
   ×1.35 focus bonus: 2.7 squad sessions' worth, not 2.35. Keep this unless the
   decision changes. */
test('doubling up on one session counts the focus bonus in both slots', () => {
  const L = E.makeLeague(123);
  const club = L.clubs[0];
  const attr = 'accuracy';
  const p = club.team.players.find((pl) => !E.atCeiling(pl, attr) && pl.hidden.potential.byAttr[attr] - pl.attr[attr] >= 3);
  assert.ok(p, 'a girl with room to improve accuracy');
  const progress = (team, indiv) => {
    const player = structuredClone(p);
    const dev = structuredClone(club.dev[p.id]);
    dev.skillProg[attr] = 0;
    const avail = { ...club.avail[p.id], condition: 100 };
    E.trainPlayer(() => 0.5, player, dev, avail, team, indiv);
    assert.equal(player.attr[attr], p.attr[attr], 'no point gained mid-test');
    return dev.skillProg[attr];
  };
  const squadOnly = progress('passing_drill', null);
  const doubled = progress('passing_drill', 'passing_drill');
  assert.ok(squadOnly > 0);
  assert.ok(Math.abs(doubled / squadOnly - 2.7) < 1e-9, `ratio ${doubled / squadOnly}`);
});
