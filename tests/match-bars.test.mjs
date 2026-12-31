import test from 'node:test';
import assert from 'node:assert/strict';
import { makeLeague, playerClub, playAIMatch } from '../src/engine.js';
import { MEASURES, barsFromOldRecap, bestNumber, counted, matchBars, sum, teamBy, topOf, whoDid } from '../src/match-bars.js';
import { digest } from '../src/chain-live.js';

const league = makeLeague(4242);
const m = playAIMatch(playerClub(league), league.clubs.find((c) => !c.isPlayer), 77);
const bars = matchBars(m);

test('the quarters add up to what each player did', () => {
  assert.equal(bars.quarters, 4);
  for (const side of ['home', 'away']) {
    assert.equal(bars.players[side].length, Object.keys(m.participation[side]).length);
    for (const p of bars.players[side]) {
      for (const { id } of MEASURES) {
        assert.equal(sum(p.by[id]), m.participation[side][p.id].stats[id] || 0, `${p.name} ${id}`);
        assert.ok((p.by[id] || []).every((v) => v >= 0));
      }
    }
  }
});

test('goals by quarter match the score at each hooter', () => {
  for (const side of ['home', 'away']) {
    const at = m.quarterScores.map((q, i) => q[side] - (i ? m.quarterScores[i - 1][side] : 0));
    assert.deepEqual(teamBy(bars, side, 'goals'), at);
  }
});

test('the scale ends at the most by anyone on either team, and lists run most first', () => {
  for (const { id } of MEASURES) {
    const all = ['home', 'away'].flatMap((s) => bars.players[s].map((p) => sum(p.by[id])));
    assert.equal(topOf(bars, id), Math.max(1, ...all));
    const v = whoDid(bars, 'away', id).map((p) => sum(p.by[id]));
    assert.deepEqual(v, [...v].sort((a, b) => b - a));
  }
});

test('part-way through a quarter the running quarter counts; at a break the next one does not', () => {
  const cut = { ...m, finished: false, quarterMarks: m.quarterMarks.slice(0, 2) };
  assert.equal(matchBars(cut).quarters, 3);
  assert.equal(matchBars({ ...cut, awaitingLineup: true }).quarters, 2);
});

test('a match with no quarter marks still gives plain bars', () => {
  const old = matchBars({ ...m, quarterMarks: undefined });
  const p = whoDid(old, 'home', 'goals')[0];
  assert.deepEqual(p.by.goals, [m.participation.home[p.id].stats.goals]);
});

test('a week kept before the bars still shows what was kept', () => {
  const t = (s) => ({ goals: s.goals, shots: s.shots, intercepts: s.intercepts, turnovers: s.turnovers, cp: s.cp, cpGoals: s.cpGoals });
  const b = barsFromOldRecap({ teams: { us: t(m.stats.home), them: t(m.stats.away) },
    performances: [{ player: { id: 'x', name: 'X' }, pos: 'GS', quarters: 4, stats: { goals: 9, shots: 11 } }] });
  assert.deepEqual(teamBy(b, 'away', 'goals'), [m.stats.away.goals]);
  assert.equal(teamBy(b, 'away', 'passes'), null);
  assert.equal(bestNumber(b, b.players.home[0]), '9 goals');
});

test('whoever scored is labelled GS or GA, whatever else she played', () => {
  for (const side of ['home', 'away']) for (const p of whoDid(bars, side, 'shots')) assert.match(p.shotAs || p.pos, /^G[SA]$/);
});

test('passes denied are counted for the marker, the ones into the circle among them', () => {
  const total = { denied: 0, deniedCircle: 0 };
  for (const side of ['home', 'away']) for (const e of Object.values(m.participation[side])) {
    assert.ok(e.stats.deniedCircle <= e.stats.denied);
    for (const k of Object.keys(total)) total[k] += e.stats[k];
  }
  assert.ok(total.deniedCircle > 0);
  assert.ok(total.denied > total.deniedCircle);
  const x = MEASURES.find((v) => v.id === 'denied');
  assert.equal(counted(bars, x), true);
  // A week kept before this was counted has no row and no point on the star.
  const before = { ...bars, players: { home: bars.players.home.map((p) => ({ ...p, by: { goals: p.by.goals } })), away: [] } };
  assert.equal(counted(before, x), false);
  assert.equal(counted(before, MEASURES[0]), true);
});

test('a pass is denied when the passer looks forward, sees her covered, and plays it back', () => {
  const look = (decision, options, chosen) => ({ to: 'A_CHOOSE', ball: 3, carrier: 'WA', decision, chosen, options });
  const gs = (sep, x = {}) => ({ kind: 'feed', bib: 'GS', band: 4, sep, ...x });
  const back = { kind: 'pass', bib: 'C', band: 2, sep: 0.9 };
  const denied = (...chain) => digest({ chain, outcome: 'goal' }).real.denied;
  assert.deepEqual(denied(look('hold', [gs(0.1), back]), look('pass to C', [gs(0.1), back], 'C')), [{ by: 'GK', circle: true }]);
  // She was free, or covered flat but not over the top: nobody denied it.
  assert.equal(denied(look('pass to C', [gs(0.8), back], 'C')), undefined);
  assert.equal(denied(look('pass to C', [gs(0.1), gs(0.8, { lobbed: true }), back], 'C')), undefined);
  // It went forward anyway.
  assert.equal(denied(look('feed to GS', [gs(0.1), back], 'GS')), undefined);
  // Against a zone it is whoever is going with her, or nobody.
  assert.deepEqual(denied(look('pass to C', [gs(0.1, { mk: 'GD' }), back], 'C')), [{ by: 'GD', circle: true }]);
  assert.equal(denied(look('pass to C', [gs(0.1, { mk: null }), back], 'C')), undefined);
});
