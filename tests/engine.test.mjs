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

/* G1 (fixed). The live match graded briefs with names the career layer never
   read, so a girl at or above a brief's tier learned nothing from it and was
   reported as floundering. */
test('briefs are graded with the names the career layer pays on', () => {
  const brief = 'front_her'; // needs denyFront, tier 2
  const need = E.INSTRUCTIONS[brief].needs;
  const at = (tier) => E.instructionOutcome({ understanding: { [need]: tier } }, brief);
  assert.equal(at(3), 'executes');
  assert.equal(at(2), 'executes');
  assert.equal(at(1), 'stretched');
  assert.equal(at(0), 'flounders');
});

test('a girl at a brief\'s tier carries it out in a live match and learns from it', () => {
  const L = E.makeLeague(123);
  const club = L.clubs.find((c) => c.isPlayer);
  const opp = L.clubs.find((c) => !c.isPlayer);
  const lineup = E.aiLineup(club.team, club.avail, null);
  const brief = 'front_her';
  const need = E.INSTRUCTIONS[brief].needs;
  const id = lineup.GD;
  const p = club.team.players.find((x) => x.id === id);
  p.understanding[need] = 2;           // exactly the brief's tier
  p.hidden.tierCap[need] = 3;          // room to learn
  club.dev[id].tierProg[need] = 0;

  const m = E.createMatch(club.team, opp.team, club.tactics, 11, lineup, { GD: brief }, opp.avail,
    { managedAvail: club.avail });
  E.centrePass(m);
  m.lastCentre = 'away';
  while (!m.finished) {
    if (m.awaitingLineup) E.applyLineup(m, m.homeLineup, { GD: brief });
    E.tick(m);
  }
  assert.equal(m.participation.home[id].instructions[brief].outcome, 'executes');

  const news = E.processMatchEnd(E.makeSeededRng(1), m, club);
  const text = JSON.stringify(news);
  assert.ok(!text.includes(`${p.name} could not carry out`), 'not reported as floundering');
  assert.ok(club.dev[id].tierProg[need] > 0 || p.understanding[need] > 2, 'she learned from it');
});

/* G2 (fixed). Growth used to be clamped to the old ceiling before graduation
   opened it, so a girl already at her ceiling gained nothing from a spurt. */
test('a girl at her speed ceiling still gains from growing', () => {
  const L = E.makeLeague(123);
  let checked = 0;
  for (const club of L.clubs) {
    for (const src of club.team.players) {
      const p = structuredClone(src);
      p.age = 12;
      p.hidden.potential.byAttr.speed = p.attr.speed; // at her ceiling
      const before = p.attr.speed;
      const ch = E.agePlayer(E.makeSeededRng(7), p, 2);
      const expected = Math.min(20, before + Math.round(ch.grew * 0.28));
      assert.equal(p.attr.speed, expected, `${p.name}: grew ${ch.grew} cm`);
      if (expected > before) checked++;
    }
  }
  assert.ok(checked > 10, `enough girls actually grew (${checked})`);
});

/* G4 (fixed). Every quarter used to be credited to the bib she wore most, so
   two quarters at WA and two at C taught only one of them. */
test('match experience credits every bib she wore', () => {
  const L = E.makeLeague(123);
  const club = L.clubs.find((c) => c.isPlayer);
  const opp = L.clubs.find((c) => !c.isPlayer);
  const lineup = E.aiLineup(club.team, club.avail, null);
  const id = lineup.WA;
  const p = club.team.players.find((x) => x.id === id);
  for (const k of Object.keys(p.attr)) p.hidden.potential.byAttr[k] = 20; // room everywhere
  const dev = club.dev[id];
  for (const k of Object.keys(p.attr)) dev.skillProg[k] = 0;

  const m = E.createMatch(club.team, opp.team, club.tactics, 5, lineup, {}, opp.avail,
    { managedAvail: club.avail });
  E.centrePass(m);
  m.lastCentre = 'away';
  while (!m.finished) {
    if (m.awaitingLineup) {
      // At half time she swaps WA for C.
      const lu = { ...m.homeLineup };
      if (m.quartersPlayed[id] === 2) [lu.WA, lu.C] = [lu.C, lu.WA];
      E.applyLineup(m, lu, {});
    }
    E.tick(m);
  }
  assert.deepEqual(m.participation.home[id].positions, { WA: 2, C: 2 });

  const before = { ...p.attr };
  E.processMatchEnd(E.makeSeededRng(3), m, club);
  const gained = (k) => (p.attr[k] - before[k]) * 100 + (dev.skillProg[k] || 0);
  for (const k of ['leading', 'feed', 'driving']) assert.ok(gained(k) > 0, `WA's ${k} gained`);
  for (const k of ['stamina', 'accuracy']) assert.ok(gained(k) > 0, `C's ${k} gained`);
  assert.equal(gained('marking'), 0, 'nothing for a bib she did not wear');
});
