import test from 'node:test';
import assert from 'node:assert/strict';
import { makeLeague, playerClub, playAIMatch } from '../src/engine.js';
import { MEASURES, barsFromOldRecap, bestNumber, matchBars, sum, teamBy, topOf, whoDid } from '../src/match-bars.js';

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
