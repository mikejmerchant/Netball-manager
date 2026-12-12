/* The pass-chain engine, live: the engine option, what the stats and the
   picture take from the real passes, the re-roll from the real score, and
   the sideline's tells. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/engine.js';
import { playChainLive } from '../src/chain-live.js';
import { buildPicture, breakdownBibs, passPlan } from '../src/picture.js';
import { quarterObservations, OUR_TELLS, THEIR_TELLS } from '../src/observations.js';

const withEngine = (engine, fn) => {
  const was = E.matchEngine();
  E.setMatchEngine(engine);
  try { return fn(); } finally { E.setMatchEngine(was); }
};

function managed(seed, opts = {}) {
  const L = E.makeLeague(200 + seed);
  const [home, away] = L.clubs;
  const lineup = E.aiLineup(home.team, home.avail, null);
  const m = E.createMatch(home.team, away.team, home.tactics, seed, lineup, {}, away.avail,
    { managedAvail: home.avail, ...opts });
  E.centrePass(m);
  m.lastCentre = 'away';
  const notes = [];
  for (let t = 0; t < 300000 && !m.finished; t++) {
    if (m.awaitingLineup) {
      notes.push(...quarterObservations(m));
      E.applyLineup(m, E.aiLineup(home.team, home.avail, m.quartersPlayed), {});
    }
    E.tick(m);
  }
  return { m, notes };
}

test('the state machine is the default engine, and the old one can be chosen', () => {
  assert.equal(E.matchEngine(), 'chain');
  assert.deepEqual(E.MATCH_ENGINES, ['chain', 'emulate']);
  assert.equal(E.setMatchEngine('nonsense'), 'chain');
  const L = E.makeLeague(5);
  const [a, b] = L.clubs;
  assert.equal(E.playAIMatch(a, b, 3).engine, 'chain');
  assert.equal(withEngine('emulate', () => E.playAIMatch(a, b, 3)).engine, 'emulate');
  // A match passed an engine keeps it, whatever the default.
  const lu = E.aiLineup(a.team, a.avail, null);
  assert.equal(E.createMatch(a.team, b.team, a.tactics, 1, lu, {}, b.avail, { engine: 'emulate' }).engine, 'emulate');
  // Only chain possessions carry what really happened.
  assert.ok(E.playAIMatch(a, b, 3).possessions.every((p) => p.real && Array.isArray(p.tells) && !p.chain));
  assert.ok(withEngine('emulate', () => E.playAIMatch(a, b, 3)).possessions.every((p) => !p.real));
});

test('real passes: each starts where the last one ended, and the feeder threw the last ball to the shooter', () => {
  const L = E.makeLeague(9);
  for (let s = 1; s <= 6; s++) {
    const m = E.playAIMatch(L.clubs[0], L.clubs[1], s);
    for (const p of m.possessions) {
      const r = p.real;
      // After an offensive rebound either shooter may have it back.
      if (!p.putback) {
        for (let i = 1; i < r.completed.length; i++) assert.equal(r.completed[i][0], r.completed[i - 1][1]);
        if (r.failed && r.completed.length) assert.equal(r.failed[0], r.completed[r.completed.length - 1][1]);
      }
      if (p.shooter && r.feeder) {
        const last = [...r.completed].reverse().find(([, to]) => to === p.shooter);
        assert.equal(last[0], r.feeder);
      }
      if (p.outcome === 'turnover') assert.ok(r.winner, `a turnover has a winner (${p.turnoverKind})`);
    }
  }
});

test('the stats add up from the real passes', () => {
  const { m } = managed(4);
  for (const side of ['home', 'away']) {
    const st = m.stats[side];
    const byGirl = Object.values(m.participation[side]).reduce((t, e) => t + e.stats.passes, 0);
    assert.equal(byGirl, st.passesComplete, `${side}: every completed pass belongs to a girl`);
    assert.ok(st.passesComplete <= st.passes);
    const goals = Object.values(m.participation[side]).reduce((t, e) => t + e.stats.goals, 0);
    assert.equal(goals, m.score[side]);
  }
});

test('a re-roll starts from what really happened', () => {
  const L = E.makeLeague(31);
  const [a, b] = L.clubs;
  const lu = (c) => Object.fromEntries(Object.entries(E.aiLineup(c.team, c.avail, null)).map(([pos, id]) => [pos, { player: c.team.players.find((p) => p.id === id), fatigue: 0 }]));
  const cfg = { home: { onCourt: lu(a) }, away: { onCourt: lu(b) } };
  const first = playChainLive({ ...cfg, seed: 11 });
  const past = first.possessions.slice(0, 40);
  const again = playChainLive({ ...cfg, seed: 99, past });
  assert.equal(again.possessions.length, first.possessions.length);
  for (let i = 0; i < 40; i++) {
    assert.equal(again.possessions[i].outcome, past[i].outcome);
    assert.equal(again.possessions[i].side, past[i].side);
  }
  // The rest is new, and the score counts both.
  const goals = (ps, side) => ps.filter((p) => p.side === side && p.outcome === 'goal').length;
  assert.equal(again.score.home, goals(again.possessions, 'home'));
  assert.equal(again.score.away, goals(again.possessions, 'away'));
});

test('the picture draws every real possession, and shows the girl who was penalised when it can', () => {
  const L = E.makeLeague(14);
  let shown = 0;
  for (let s = 1; s <= 12; s++) {
    const m = E.playAIMatch(L.clubs[s % 4], L.clubs[(s + 1) % 4], s);
    for (const p of m.possessions) {
      const pic = buildPicture(p, { seed: 1 });
      assert.ok(pic);
      const plan = passPlan(p);
      assert.deepEqual(plan.completed, p.real.completed);
      const bb = breakdownBibs(p);
      if (p.turnoverKind === 'footwork' && ['GS', 'GA', 'WA', 'C'].includes(bb.culprit)) {
        const cue = JSON.stringify(pic.events || pic);
        assert.ok(cue.includes(`[att ${bb.culprit}] moved her landing foot`), 'the picture shows who stepped');
        shown++;
      }
    }
  }
  assert.ok(shown > 0);
});

/* No numbers, no mechanism: what a watcher sees. */
const GIVES_IT_AWAY = /\d|%|temperament|nervy|battler|frontrunner|big-game|cohesion|familiar|sharpness|separation|probab|trait|rating|attribute/i;

test('the tells read like the sideline, never like the engine', () => {
  for (const r of [...OUR_TELLS, ...THEIR_TELLS]) {
    for (const line of r.lines) assert.ok(!GIVES_IT_AWAY.test(line), line);
  }
});

test('the sideline notices how girls are playing, not only the scoresheet', () => {
  const lines = new Set([...OUR_TELLS, ...THEIR_TELLS].flatMap((r) => r.lines.map((l) => l.split('{n}').join('').split('{m}').join(''))));
  const isTell = (text) => [...lines].some((l) => {
    const bits = l.split(/\s{2,}|^ | $/).filter((x) => x.length > 12);
    return bits.length && bits.every((b) => text.includes(b.trim()));
  });
  let breaks = 0, told = 0;
  for (const seed of [1, 2, 3, 5, 8]) {
    const { notes } = managed(seed);
    breaks += 3;
    told += notes.filter((n) => isTell(n.text)).length;
    for (const n of notes) assert.ok(!/undefined|NaN|\{n\}|\{m\}/.test(n.text), n.text);
  }
  assert.ok(told >= breaks / 3, `tells at ${told} of ${breaks} breaks`);
});
