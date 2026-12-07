/* Playing a plan, and instructing the girls in it, teaches the side the plan. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/engine.js';

test('a whole match in a plan teaches it, and sideline instructions add to that', () => {
  const plain = E.planMatchGain(62, 4, 0);
  const coached = E.planMatchGain(62, 4, 28);
  assert.ok(plain >= 9, `a match with no instructions should be worth something real (${plain})`);
  assert.ok(coached > plain + 5, `instructions should add clearly (${plain} vs ${coached})`);
});

test('matches alone taper towards the cap and never pass it', () => {
  let fam = 62;
  const seen = [];
  for (let i = 0; i < 30; i++) { fam += E.planMatchGain(fam, 4, 28); seen.push(fam); }
  assert.ok(seen[3] > 80, `four coached matches should take a plan past 80 (${seen[3]})`);
  assert.ok(fam <= E.PLAN_MATCH_CAP + 1e-9);
  assert.equal(E.planMatchGain(E.PLAN_MATCH_CAP, 4, 28), 0);
});

test('a managed match records instructed quarters against the plan', () => {
  const L = E.makeLeague(321);
  const home = L.clubs[0], away = L.clubs[1];
  const lineup = E.aiLineup(home.team, home.avail, null);
  const briefs = { GS: 'stay_goalside', GK: 'stay_goalside' };
  const m = E.createMatch(home.team, away.team, home.tactics, 7, lineup, briefs, away.avail, { managedAvail: home.avail });
  E.centrePass(m);
  m.lastCentre = 'away';
  let ticks = 0;
  while (!m.finished && ticks < 200_000) {
    if (m.awaitingLineup) E.applyLineup(m, E.aiLineup(home.team, home.avail, m.quartersPlayed), briefs);
    E.tick(m); ticks++;
  }
  const rec = Object.values(m.planQuarters)[0];
  assert.equal(rec.quarters, 4);
  assert.equal(rec.briefs, 8);
});
