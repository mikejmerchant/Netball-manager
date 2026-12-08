/* The all-rounder: a rare girl who is happy to play anywhere. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/engine.js';
import { checkInStates } from '../src/checkin.js';

const everyone = () => {
  const out = [];
  for (let s = 0; s < 20; s++) for (const c of E.makeLeague(s, 0).clubs) out.push(...c.team.players);
  return out;
};

test('rare: about one girl in forty, the same answer every time', () => {
  const all = everyone();
  const ar = all.filter(E.isAllRounder);
  const share = ar.length / all.length;
  assert.ok(share > 0.01 && share < 0.04, `share ${share.toFixed(3)}`);
  for (const p of ar.slice(0, 5)) assert.equal(E.isAllRounder(JSON.parse(JSON.stringify(p))), true);
});

test('she gives her all in every bib and suits every one of them', () => {
  const ar = everyone().filter(E.isAllRounder);
  assert.ok(ar.length > 5);
  for (const p of ar) {
    assert.equal(E.attitudeToBibs(p), 'allrounder');
    const fits = E.POS_ORDER.map((pos) => E.suitability(p, pos));
    for (const pos of E.POS_ORDER) assert.equal(E.bibEffort(p, pos), 1);
    // Experience in the bib she has worn most still counts on top.
    assert.ok(Math.min(...fits) >= 0.8, `${p.name}: ${fits.map((f) => f.toFixed(2)).join(' ')}`);
  }
});

test('playing her anywhere keeps her happy, and there is no position to talk her into', () => {
  for (let s = 0; s < 60; s++) {
    const league = E.makeLeague(s, s % 8);
    const you = E.playerClub(league);
    const p = you.team.players.find(E.isAllRounder);
    if (!p) continue;
    const away = E.POS_ORDER.find((x) => x !== E.preferredPos(p));
    const mor = E.newMorale();
    const before = mor.value;
    E.updateMorale(p, mor, you.dev[p.id], { quartersPlayed: 4, quartersAvailable: 4, playedPos: away, result: 'win', rank: 6 });
    assert.ok(!mor.reasons.includes('outOfPos'), 'never out of position');
    assert.ok(mor.value >= before, `happy away from her usual bib (${before} -> ${mor.value})`);
    const st = E.positionTalkStatus(league, p.id);
    assert.equal(st.allRounder, true);
    const r = E.positionTalk(league, p.id, away);
    assert.equal(r.ok, false);
    assert.match(r.error, /anywhere/);
    assert.ok(checkInStates(league, you, p).includes('attitude:allrounder'));
    return;
  }
  assert.fail('no managed club with an all-rounder in 60 leagues');
});
