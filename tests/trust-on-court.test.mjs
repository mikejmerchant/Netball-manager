/* Trust, phase 5 (docs/trust-plan.html): trust on court, and trust in words.
   What trust does in a match is small (the feelings budget, A4); 0.5 and no
   trust at all are exactly neutral; AI sides carry none. In words, trust
   shows as what girls do, never as a number or the word itself. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/engine.js';
import { trustConfidence, trustSettles } from '../src/emulate.js';
import { aiBriefsFor } from '../src/emulate-match.js';
import { quarterObservations, TRUST_YES, TRUST_NO } from '../src/observations.js';

function squad(seed = 5) {
  const L = E.makeLeague(seed);
  const you = E.playerClub(L);
  you.morale = {};
  for (const p of [...you.team.players, ...(you.development || [])]) you.morale[p.id] = { value: 70, reasons: [] };
  return { L, you };
}

/* Set her trust level to exactly `tau`. */
function setTau(you, p, tau) {
  you.morale[p.id].trustRecord = tau - E.trustBaseline(p);
  assert.ok(Math.abs(E.trustLevel(you, p) - tau) < 1e-9);
}

/* Words a trust line must never use. */
const SAYS_TOO_MUCH = /\btrust|\d|%|feel|happy|unhappy|upset|angry/i;

test('the feelings budget (A4): each girl\'s trust moves her by at most 1%', () => {
  for (const t of [0, 0.25, 0.75, 1]) {
    const f = trustConfidence({ trust: t });
    assert.ok(f >= 0.99 && f <= 1.01, `confidence ${f} at trust ${t}`);
  }
  assert.equal(trustConfidence({ trust: 0.5 }), 1);
  assert.equal(trustConfidence({}), 1, 'no trust read is neutral');
  assert.equal(trustConfidence(null), 1);
  // A plan change muddles a wary side a little more, a trusting one a little less.
  assert.ok(trustSettles(0) > 1 && trustSettles(1) < 1);
  assert.ok(trustSettles(0) <= 1.05 && trustSettles(1) >= 0.95);
  assert.equal(trustSettles(0.5), 1);
  assert.equal(trustSettles(null), 1);
});

/* Each girl a brief one rung beyond her: she is stretched by it. */
function stretching(team, lineup) {
  const out = {};
  for (const [pos, id] of Object.entries(lineup)) {
    const p = team.players.find((x) => x.id === id);
    const key = p && Object.keys(E.INSTRUCTIONS).find((k) => E.INSTRUCTIONS[k].forPos.includes(pos) && E.INSTRUCTIONS[k].tier === (p.understanding?.[E.INSTRUCTIONS[k].needs] ?? 0) + 1);
    if (key) out[pos] = key;
  }
  return out;
}

function play(trust, seed = 7, stretch = false) {
  const L = E.makeLeague(123);
  const [a, b] = L.clubs;
  const lineup = E.aiLineup(a.team, a.avail, null);
  const briefs = stretch ? stretching(a.team, lineup) : aiBriefsFor(a.team, lineup, seed);
  const m = E.createMatch(a.team, b.team, a.tactics, seed, lineup, briefs, b.avail,
    { managedAvail: a.avail, trust });
  E.centrePass(m);
  m.lastCentre = 'away';
  const notes = [];
  while (!m.finished) {
    if (m.awaitingLineup) {
      notes.push(...quarterObservations(m));
      E.applyLineup(m, lineup, m.instructions);
    }
    E.tick(m);
  }
  return { m, notes, a };
}

test('trust of exactly 0.5 plays the same match as no trust at all', () => {
  const L = E.makeLeague(123);
  const half = Object.fromEntries(L.clubs[0].team.players.map((p) => [p.id, 0.5]));
  assert.deepEqual(play(half).m.score, play(null).m.score);
});

test('trust reaches the girls on court, and AI sides carry none', () => {
  const L = E.makeLeague(123);
  const map = Object.fromEntries(L.clubs[0].team.players.map((p) => [p.id, 0.8]));
  const { m } = play(map);
  assert.ok(m.home.every((a) => a.trust === 0.8));
  assert.ok(m.away.every((a) => a.trust == null));
  // An AI match does not read trust at all: the same as before trust existed.
  const L2 = E.makeLeague(123);
  const was = E.matchEngine();
  E.setMatchEngine('emulate');
  try {
    assert.deepEqual(E.playAIMatch(L2.clubs[0], L2.clubs[1], 42).score, { home: 20, away: 15 });   // engine.test.mjs FINGERPRINT.ab42
  } finally { E.setMatchEngine(was); }
  const L3 = E.makeLeague(123);
  assert.deepEqual(E.playAIMatch(L3.clubs[0], L3.clubs[1], 42).score, { home: 21, away: 11 });   // CHAIN_FINGERPRINT.ab42
});

test('the quarter-break note about trust tells what she does, never a number', () => {
  for (const line of [...TRUST_YES, ...TRUST_NO]) assert.ok(!SAYS_TOO_MUCH.test(line), line);
  const L = E.makeLeague(123);
  const ids = L.clubs[0].team.players.map((p) => p.id);
  const tail = (list) => list.map((l) => l.replace('{n}', ''));
  const isOne = (list, text) => tail(list).some((t) => text.endsWith(t));
  const notes = (t) => [7, 8, 9].flatMap((seed) => play(Object.fromEntries(ids.map((id) => [id, t])), seed, true).notes);
  // A wary squad, stretched by its briefs in week one, does its own thing.
  const wary = notes(0.05);
  assert.ok(wary.some((n) => isOne(TRUST_NO, n.text) && n.tone === 'warn'), 'a wary girl is noticed');
  assert.ok(!wary.some((n) => isOne(TRUST_YES, n.text)));
  // A middling squad gets no trust note at all.
  assert.ok(!notes(0.5).some((n) => isOne(TRUST_YES, n.text) || isOne(TRUST_NO, n.text)));
});

test('trust keeps an unhappy girl (E6), and never makes a happy one leave', () => {
  const { you } = squad();
  const p = you.team.players[0];
  const mor = you.morale[p.id];
  mor.value = 10;
  setTau(you, p, 0.1);
  const wary = E.departureRisk(mor, p);
  setTau(you, p, 0.5);
  const middling = E.departureRisk(mor, p);
  setTau(you, p, 0.95);
  const trusting = E.departureRisk(mor, p);
  assert.ok(wary > middling && middling > trusting, `${wary} > ${middling} > ${trusting}`);
  mor.value = 60;
  setTau(you, p, 0);
  assert.equal(E.departureRisk(mor, p), 0);
});

test('after a defeat, the report says what a trusting or a wary girl did', () => {
  const { you } = squad();
  const [p, q, r] = you.team.players;
  for (const g of [p, q, r]) setTau(you, g, 0.5);
  assert.equal(E.defeatTrustLine(null, you, [p, q, r], 1), null, 'nobody stands out: no line');
  setTau(you, q, 0.9);
  const high = E.defeatTrustLine(null, you, [p, q, r], 1);
  assert.ok(high.startsWith(q.name.split(' ')[0]), high);
  setTau(you, r, 0.02);
  const low = E.defeatTrustLine(null, you, [p, q, r], 1);
  assert.ok(low.startsWith(r.name.split(' ')[0]), 'the girl who stands out most');
  for (const line of [high, low]) assert.ok(!SAYS_TOO_MUCH.test(line), line);
  assert.equal(E.defeatTrustLine(null, you, [p, q, r], 1), low, 'chosen by hash: the same every time');
});

test('the season review: two trusting girls share a double high-five', () => {
  const { L, you } = squad();
  const girls = you.team.players;
  for (const g of girls) setTau(you, g, 0.5);
  assert.deepEqual(E.seasonTrustLines(L, you), []);
  setTau(you, girls[0], 0.85);
  setTau(you, girls[1], 0.8);
  setTau(you, girls[2], 0.1);
  const lines = E.seasonTrustLines(L, you);
  const first = (g) => g.name.split(' ')[0];
  assert.equal(lines[0], `${first(girls[0])} and ${first(girls[1])} both give you double high-fives on the way out.`);
  assert.ok(lines[1].startsWith(first(girls[2])));
  for (const line of lines) assert.ok(!SAYS_TOO_MUCH.test(line), line);
});

test('the season review notices the girl who came round', () => {
  const { L, you } = squad();
  const girls = you.team.players;
  for (const g of girls) setTau(you, g, 0.5);
  const p = girls[3];
  you.morale[p.id].tauStart = { seasonNo: L.seasonNo, tau: 0.3 };
  const lines = E.seasonTrustLines(L, you);
  assert.equal(lines.length, 1);
  assert.ok(lines[0].startsWith(p.name.split(' ')[0]));
  // Last season's start does not count.
  you.morale[p.id].tauStart = { seasonNo: L.seasonNo - 1, tau: 0.3 };
  assert.deepEqual(E.seasonTrustLines(L, you), []);
});

test('a long losing run gets to a trusting girl less (E4)', () => {
  const after = (tau) => {
    const { you } = squad();
    const p = you.team.players[0];
    setTau(you, p, tau);
    const mor = you.morale[p.id];
    mor.lossRun = 8;
    E.updateMorale(p, mor, you.dev[p.id], { quartersPlayed: 4, quartersAvailable: 4, result: 'loss', rank: 3 });
    assert.ok(mor.reasons.includes('losing'));
    return mor.value;
  };
  const wary = after(0.05);
  const middling = after(0.5);
  const trusting = after(0.95);
  assert.ok(trusting > middling && middling > wary, `${wary} < ${middling} < ${trusting}`);
});

test('A5: a girl at 0.1 comes back within two seasons of kept promises', () => {
  const { L, you } = squad();
  const p = you.team.players[0];
  p.hidden = p.hidden || {};
  p.hidden.temperament = 'battler';
  E.outlookOf(p).drive = 'steady';
  setTau(you, p, 0.1);
  L.trustLogOn = false;
  const weeks = 28;                                   // two seasons
  for (let w = 1; w <= weeks; w++) {
    L.week = ((w - 1) % 14) + 1;
    // Three promises a season, each kept within a few weeks.
    if ([2, 6, 10].includes(L.week)) E.createExpectation(L, you, p, 'MINUTES', { strength: 1 });
    E.settleExpectations(L, you, p, { available: true, quarters: 4, positions: { [p.pos]: 4 }, inFirst: true,
      together: false, lastWeek: L.week === 14, seasonNo: L.seasonNo });
    E.trustWeek(L, you);
  }
  const tau = E.trustLevel(you, p);
  assert.ok(tau >= 0.4, `back to ${tau.toFixed(2)}`);
});
