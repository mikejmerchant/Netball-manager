/* The pass-chain engine, live: the engine option, what the stats and the
   picture take from the real passes, the re-roll from the real score, and
   the sideline's tells. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/engine.js';
import { playChainLive, CLOCK, QUARTER_SECONDS } from '../src/chain-live.js';
import { buildPicture, breakdownBibs, passPlan } from '../src/picture.js';
import { quarterObservations, OUR_TELLS, THEIR_TELLS } from '../src/observations.js';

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

test('there is one engine, and the old one cannot be asked for', () => {
  assert.equal(E.setMatchEngine, undefined);
  assert.equal(E.MATCH_ENGINES, undefined);
  const L = E.makeLeague(5);
  const [a, b] = L.clubs;
  const lu = E.aiLineup(a.team, a.avail, null);
  assert.equal(E.createMatch(a.team, b.team, a.tactics, 1, lu, {}, b.avail, { engine: 'emulate' }).engine, 'chain');
  const m = E.playAIMatch(a, b, 3);
  assert.equal(m.engine, 'chain');
  // Every possession carries what really happened.
  assert.ok(m.possessions.every((p) => p.real && Array.isArray(p.tells) && !p.chain));
});

test('a rebound belongs to whoever caught it: the record, the picture and the next attack agree', () => {
  const L = E.makeLeague(9);
  let taken = 0, back = 0;
  const by = new Set();
  for (let s = 1; s <= 6; s++) {
    const m = E.playAIMatch(L.clubs[0], L.clubs[1], s);
    let recorded = 0;
    for (const p of m.possessions) {
      const seen = p.real.route.filter((r) => r.k === 'rebound').map((r) => r.by);
      assert.deepEqual(seen, p.reboundBy ? [p.reboundBy] : []);
      assert.equal(!!p.reboundBy, p.outcome === 'miss');
      assert.equal(p.putback, p.wonBack.length > 0);
      recorded += p.wonBack.length + (p.reboundBy ? 1 : 0);
      if (p.reboundBy) { taken++; by.add(p.reboundBy); assert.ok(['GK', 'GD'].includes(p.reboundBy)); }
      for (const w of p.wonBack) { back++; assert.ok(['GS', 'GA'].includes(w.by) && ['GS', 'GA'].includes(w.from)); }
    }
    const stats = ['home', 'away'].flatMap((k) => Object.values(m.participation[k])).reduce((t, e) => t + e.stats.rebounds, 0);
    assert.equal(stats, recorded, 'every rebound is in one player\'s record');
  }
  assert.ok(taken > back && back > 0, `defence ${taken}, attack ${back}`);
  assert.equal(by.size, 2, 'both circle defenders take some');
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
  /* Twenty possessions into the second quarter: inside a quarter, whatever
     the first one came to. */
  const cut = first.possessions.findIndex((p) => p.quarter === 2) + 20;
  const past = first.possessions.slice(0, cut);
  const q = past.at(-1).quarter;
  const again = playChainLive({ ...cfg, seed: 99, past, fromQuarter: q });
  // A quarter already over is not extended, and the new play starts where
  // the real play stopped.
  const inQ = (ps, n) => ps.filter((p) => p.quarter === n).length;
  for (let n = 1; n < q; n++) assert.equal(inQ(again.possessions, n), inQ(first.possessions, n));
  const next = again.possessions[cut];
  assert.equal(next.quarter, q);
  const last = past.at(-1);
  assert.ok(Math.abs(next.clockAt - (last.clockAt + last.secs)) < 0.11, `${next.clockAt} after ${last.clockAt} + ${last.secs}`);
  for (let i = 0; i < cut; i++) {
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

test('the match clock: each quarter ends at the hooter, and time comes from the play', () => {
  const L = E.makeLeague(31);
  const [a, b] = L.clubs;
  const lu = (c) => Object.fromEntries(Object.entries(E.aiLineup(c.team, c.avail, null)).map(([pos, id]) => [pos, { player: c.team.players.find((p) => p.id === id), fatigue: 0 }]));
  const counts = new Set();
  for (const seed of [1, 2, 3, 4, 5]) {
    const { possessions } = playChainLive({ home: { onCourt: lu(a) }, away: { onCourt: lu(b) }, seed });
    for (let q = 1; q <= 4; q++) {
      const ps = possessions.filter((p) => p.quarter === q);
      counts.add(ps.length);
      assert.equal(ps[0].clockAt, 0, 'each quarter starts at the whistle');
      for (let i = 1; i < ps.length; i++) {
        assert.ok(Math.abs(ps[i].clockAt - (ps[i - 1].clockAt + ps[i - 1].secs)) < 0.11, 'possessions follow on');
        assert.ok(ps[i].secs >= ps[i].liveSecs, 'restart and play');
        if (ps[i - 1].outcome === 'goal') assert.ok(ps[i].secs - ps[i].liveSecs >= CLOCK.CENTRE - 1e-6, 'a centre pass after a goal');
      }
      const last = ps.at(-1);
      assert.ok(last.clockAt + last.secs <= QUARTER_SECONDS, 'nothing after the hooter');
    }
  }
  assert.ok(counts.size > 3, `quarters vary in length of play: ${[...counts]}`);
});

test('centre passes alternate, whoever scored, and so does the first of each quarter', () => {
  let scorerAgain = 0;
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const L = E.makeLeague(seed);
    const ps = E.playAIMatch(L.clubs[0], L.clubs[1], seed).possessions;
    const opener = {};
    let last = null, q = 0;
    ps.forEach((p, i) => {
      if (p.quarter !== q) { q = p.quarter; last = null; }
      if (p.real.route[0].type === 'centre') {
        if (last) assert.notEqual(p.side, last, `seed ${seed}: two centre passes in a row for ${p.side}`);
        last = p.side;
        opener[q] ??= p.side;
      }
      if (p.outcome === 'goal' && ps[i + 1]?.quarter === p.quarter && ps[i + 1].side === p.side) scorerAgain++;
    });
    assert.ok(opener[1] === opener[3] && opener[2] === opener[4] && opener[1] !== opener[2], `seed ${seed}: quarter openers`);
  }
  assert.ok(scorerAgain > 0, 'a side that scores from a won ball can have the next centre pass too');
});

test('the picture draws the real passes end to end: every catch where the chain put it, the ball always with its holder', () => {
  const BAND_Y = [[0, 5.5], [0, 10.17], [10.17, 20.33], [20.33, 30.5], [25, 30.5]];
  let catches = 0;
  for (let s = 1; s <= 4; s++) {
    const L = E.makeLeague(s);
    const m = E.playAIMatch(L.clubs[0], L.clubs[1], s);
    for (const p of m.possessions) {
      assert.ok(p.real && p.real.route && p.real.route.length, 'each possession carries its route');
      const pic = buildPicture(p, { seed: 1 });
      assert.ok(pic.real, 'drawn from the real passes');
      assert.ok(pic.duration > 0 && pic.duration < 400, `duration ${pic.duration}`);
      for (const f of pic.frames) {
        if (!f.holder || f.flight) continue;
        const [tm, b] = f.holder.split(':');
        const q = f[tm][b];
        assert.ok(Math.hypot(q[0] - f.ball[0], q[1] - f.ball[1]) < 0.6, 'ball with its holder');
      }
      let ti = 0;
      const sent = pic.events.filter(e => e.kind === 'pass' && e.to && e.to.startsWith('att:'));
      for (const r of p.real.route.filter(r => r.k === 'pass')) {
        const e = sent.find(e => e.from === `att:${r.from}` && e.to === `att:${r.to}` && e.t >= ti);
        if (!e) continue;
        ti = e.t + 1;
        const f = pic.frames.find((f, t) => t > e.t && f.holder === `att:${r.to}`);
        if (!f) continue;
        const y = f.att[r.to][1];
        const [lo, hi] = BAND_Y[r.toBand];
        assert.ok(y >= lo - 1 && y <= hi + 1, `${r.to} caught at y=${y.toFixed(1)}, band ${r.toBand}`);
        catches++;
      }
      if (p.outcome === 'goal' || p.outcome === 'miss') assert.ok(pic.shot, 'a shot is drawn');
    }
  }
  assert.ok(catches > 300, `checked ${catches} catches`);
});

test('a computer side picks its priority from the score and the clock', async () => {
  const { aiIntent } = await import('../src/chain-live.js');
  /* Early on, nothing short of a rout moves it. */
  assert.equal(aiIntent(-8, 50 * 60), null);
  assert.equal(aiIntent(8, 50 * 60), null);
  /* Late, a few goals behind it chases; a few ahead it protects the lead. */
  assert.equal(aiIntent(-3, 4 * 60), 'attack');
  assert.equal(aiIntent(3, 4 * 60), 'defence');
  assert.equal(aiIntent(-2, 4 * 60), null);
  /* With 20 minutes left it takes about seven. */
  assert.equal(aiIntent(-7, 20 * 60), 'attack');
  assert.equal(aiIntent(-6, 20 * 60), null);
});

/* A possession going nowhere goes stale (STALE, SETTLE, URGE): the ball has
   to go forward sooner or later. More than 20 passes is too long for
   netball. On the junior engine none ran past 16 (20 Dec 2026). On the
   court, fitted 21 Dec 2026, about 2 in 1,000 do (the designer accepted
   it): a pair passing back and forth across the attacking-third line while
   nothing opens. Rare, never routine, and never past 30. */
test('possessions past 20 passes are rare', () => {
  let longest = 0, over = 0, n = 0;
  for (let s = 1; s <= 12; s++) {
    const L = E.makeLeague(s);
    const m = E.playAIMatch(L.clubs[0], L.clubs[1], s);
    for (const p of m.possessions) {
      const passes = p.real.route.filter((r) => r.k === 'pass').length;
      longest = Math.max(longest, passes); n++;
      if (passes > 20) over++;
    }
  }
  assert.ok(over / n < 0.005, `${over} of ${n} possessions past 20 passes`);
  assert.ok(longest <= 30, `longest possession ${longest} passes`);
});
