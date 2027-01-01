/* The GA's role and the C's as part of a team plan: chosen by the manager for her team,
   and by each computer's coach from the seven she starts with.

   What a role is worth, how often each is used and the GA's share of the
   shots are deliberately not tested: they follow from the players (the
   designer, December 2026). */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/engine.js';
import { coachGaRole, GA_ROLE_CHOICES, gaRoleOf, coachCRole, C_ROLE_CHOICES, cRoleOf, tacticsKey, DEFAULT_TACTICS } from '../src/content.js';
import { GA_ROLES, C_ROLES } from '../src/chain.js';
import { aiLineup, changeTactics } from '../src/emulate-match.js';

const girl = (skills) => ({ attr: { shooting: 10, holding: 10, feed: 10, vision: 10, leading: 10, driving: 10, marking: 10, intercepting: 10, ...skills } });
const pick = (ga, gs = {}, wa = {}) => coachGaRole({ GA: girl(ga), GS: girl(gs), WA: girl(wa) });

test('a coach picks the role from who shoots, holds, feeds and gets free best', () => {
  assert.equal(pick({ shooting: 12, holding: 12 }), 'scorer');
  assert.equal(pick({ shooting: 12, holding: 8 }), 'dual');
  assert.equal(pick({ shooting: 8, holding: 12 }), 'dual');
  assert.equal(pick({ shooting: 9, feed: 12 }), 'playmaker');
  assert.equal(pick({ shooting: 9, feed: 11, driving: 13 }), 'link');
  assert.equal(pick({ shooting: 9, driving: 9 }), 'decoy');
  assert.equal(pick({}), 'secondary', 'no better at anything: the second shooter');
  assert.equal(coachGaRole({}), 'secondary', 'a short side');
});

test('a coach picks the C’s role from whether she feeds better than the WA or defends better than the WD', () => {
  const c = (skills, wa = {}, wd = {}) => coachCRole({ C: girl(skills), WA: girl(wa), WD: girl(wd) });
  assert.equal(c({ feed: 12 }), 'attacking');
  assert.equal(c({ marking: 12 }), 'holding');
  assert.equal(c({ feed: 12, marking: 14 }), 'holding', 'the bigger difference');
  assert.equal(c({}), 'balanced', 'no better at either');
  assert.equal(c({ feed: 12 }, { vision: 14 }), 'balanced');
  assert.equal(coachCRole({}), 'balanced', 'a short side');
});

test('the choices on the plan screen are the roles the engine plays', () => {
  assert.deepEqual(Object.keys(GA_ROLE_CHOICES).sort(), Object.keys(GA_ROLES).sort());
  assert.equal(gaRoleOf(DEFAULT_TACTICS), 'secondary');
  assert.equal(gaRoleOf({ gaRole: 'no such role' }), 'secondary');
  assert.deepEqual(Object.keys(C_ROLE_CHOICES).sort(), Object.keys(C_ROLES).sort());
  assert.equal(cRoleOf(DEFAULT_TACTICS), 'balanced');
});

const league = E.makeLeague(4242);
const [home, away] = league.clubs.filter((c) => !c.isPlayer);
const lineup = aiLineup(home.team, home.avail, null);
const start = (plan, opts = {}) => E.createMatch(home.team, away.team, plan, 77, lineup, {}, away.avail,
  { headless: true, managedAvail: home.avail, opponentTactics: away.tactics, ...opts });

test('the computer chooses for its own teams only, and the club’s plan is left as it was', () => {
  const plan = { ...home.tactics }, theirs = { ...away.tactics };
  const m = start(plan);
  assert.equal(m.tactics.gaRole, undefined, 'the manager’s own team keeps the plan she gave it');
  assert.equal(m.tactics.cRole, undefined);
  assert.ok(GA_ROLE_CHOICES[m.awayTactics.gaRole], 'the other team has a role');
  assert.ok(C_ROLE_CHOICES[m.awayTactics.cRole], 'and one for its C');
  assert.deepEqual(away.tactics, theirs);
  assert.ok(GA_ROLE_CHOICES[start(plan, { homeIsAI: true }).tactics.gaRole], 'both, when the computer runs both');
  assert.equal(start(plan, { opponentTactics: { ...theirs, gaRole: 'link' } }).awayTactics.gaRole, 'link', 'a role already in the plan stays');
  assert.equal(start(plan, { opponentTactics: { ...theirs, cRole: 'holding' } }).awayTactics.cRole, 'holding');
});

for (const role of [{ gaRole: 'scorer' }, { cRole: 'holding' }]) test(`changing only a role (${Object.values(role)}) is no change of plan: it needs no practice and confuses nobody`, () => {
  const m = start({ ...home.tactics });
  const before = JSON.stringify(m.possessions.map((p) => p.real?.route));
  const next = { ...m.tactics, ...role };
  assert.equal(tacticsKey(next), tacticsKey(m.tactics));
  const known = m.homeFamiliarity;
  assert.deepEqual(changeTactics(m, next), { changed: false });
  assert.equal(m.homeFamiliarity, known);
  assert.equal(m.shock.home, null);
  assert.notEqual(JSON.stringify(m.possessions.map((p) => p.real?.route)), before, 'but it does change what is played');
});
