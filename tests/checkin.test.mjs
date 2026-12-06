/* The check-in database and the personality it reveals. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/engine.js';
import { checkIn, checkInStates, ALL_CHECKIN_LINES } from '../src/checkin.js';
import { CHECKIN_DB, linesOf } from '../src/checkin-lines.js';

function squad(seed = 5) {
  const L = E.makeLeague(seed);
  const you = E.playerClub(L);
  you.morale = {};
  for (const p of you.team.players) you.morale[p.id] = { value: 60, reasons: [] };
  return { L, you };
}

test('every check-in line names her and uses only placeholders its state can fill', () => {
  assert.ok(ALL_CHECKIN_LINES.length >= 600);
  for (const [tag, e] of Object.entries(CHECKIN_DB)) {
    assert.ok(e.group && e.when && e.reveals && e.manage, `${tag} is described`);
    for (const { t, age } of linesOf(e)) {
      assert.ok(t.includes('{n}'), `${tag}: ${t}`);
      for (const ph of t.match(/\{[^}]*\}/g) || []) assert.match(ph, /^\{(n|first|pos|pref|mate|gem)\}$/, `${tag}: ${ph}`);
      if (t.includes('{mate}')) assert.ok(tag.startsWith('friend:'), tag);
      if (t.includes('{gem}')) assert.equal(tag, 'gem');
      if (/\{(pos|pref)\}/.test(t)) assert.match(tag, /^(attitude:|reason:outOfPos)/);
      assert.ok(age === null || age === 'kid' || age === 'adult');
    }
  }
});

test('asking twice in a week gets the same answer, with no placeholder left in it', () => {
  const { L, you } = squad();
  const p = you.team.players[0];
  const a = checkIn(L, you, p);
  const b = checkIn(L, you, p);
  assert.equal(a.repeat, false);
  assert.equal(b.repeat, true);
  assert.equal(a.text, b.text);
  assert.doesNotMatch(a.text, /\{|\}/);
});

test('a squad checked in with every week rarely hears the same line twice in a season', () => {
  const { L, you } = squad(9);
  let said = 0;
  const heard = new Set();
  let repeats = 0;
  for (let week = 1; week <= 14; week++) {
    L.week = week;
    for (const p of you.team.players) {
      you.morale[p.id].value = 30 + ((week * 7 + said) % 60);
      checkIn(L, you, p);
      const t = you.morale[p.id].checkInSeen.at(-1);
      if (heard.has(t)) repeats++;
      heard.add(t);
      said++;
    }
  }
  assert.ok(repeats / said < 0.08, `${repeats} repeats in ${said}`);
});

test('her personality is among what she might talk about', () => {
  const { L, you } = squad();
  for (const p of you.team.players) {
    const states = checkInStates(L, you, p);
    assert.ok(states.includes(`temperament:${p.hidden.temperament}`), p.name);
  }
});

test('a fierce competitor feels a defeat more than an easygoing girl', () => {
  const { you } = squad();
  const find = (kind) => {
    for (let i = 0; i < 400; i++) {
      const p = { ...you.team.players[0], id: `probe-${kind}-${i}`, hidden: { ...you.team.players[0].hidden, temperament: 'steady' } };
      if (E.competitivenessOf(p) === kind) return p;
    }
    return null;
  };
  const fierce = find('fierce');
  const easy = find('easygoing');
  const after = (p) => E.updateMorale(p, { value: 60, reasons: [] }, { improvements: 1 },
    { quartersPlayed: 4, quartersAvailable: 4, playedPos: null, result: 'loss', rank: 8 }).value;
  assert.ok(after(fierce) < after(easy));
});

test('the same squad session counts up week by week, once per week', () => {
  const L = { seasonNo: 1, week: 1 };
  const club = {};
  assert.equal(E.noteSessionRun(club, L, 'shooting'), 1);
  assert.equal(E.noteSessionRun(club, L, 'shooting'), 1);
  L.week = 2;
  assert.equal(E.noteSessionRun(club, L, 'shooting'), 2);
  L.week = 3;
  assert.equal(E.noteSessionRun(club, L, 'shooting'), 3);
  L.week = 4;
  assert.equal(E.noteSessionRun(club, L, 'passing'), 1);
});

test('an inseparable girl has a best friend, and knows when they are split up', () => {
  const { you } = squad();
  const p = you.team.players.find((x) => E.closenessOf(x) === 'inseparable');
  if (!p) return;
  const ms = E.mateStatus(you, p);
  assert.ok(ms && ms.mate.id !== p.id);
  assert.equal(ms.together, true);
  you.development = [ms.mate];
  you.team.players = you.team.players.filter((x) => x.id !== ms.mate.id);
  const apart = E.mateStatus(you, p);
  assert.equal(apart.together, false);
});
