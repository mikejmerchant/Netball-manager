/* A player the coach gives no extra work chooses her own (ownFocusFor), so
   nobody does nothing in individual focus. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/engine.js';

test('every girl left to herself picks a session for her own position', () => {
  const league = E.makeLeague(31, 7);
  let n = 0;
  for (const club of league.clubs) {
    for (const p of club.team.players) {
      const pos = E.preferredPos(p);
      const k = E.ownFocusFor(p, 'passing_drill');
      assert.ok(k, `${p.name} chose something`);
      const t = E.TRAINING[k];
      assert.ok(t.skills, 'a skills session');
      assert.ok(!t.condCost, 'never the tiring fitness session');
      assert.ok(!t.appliesTo || t.appliesTo.includes(pos), 'one her position can use');
      assert.ok(Object.keys(t.skills).some((a) => E.POS_KEY_ATTRS[pos].includes(a)), 'it works on a key skill of her position');
      if (k === 'passing_drill') {
        // Only when nothing else works on her position's key skills (a Centre).
        const others = E.TRAINING_KEYS.filter((o) => o !== 'passing_drill' && E.TRAINING[o].skills && !E.TRAINING[o].condCost
          && (!E.TRAINING[o].appliesTo || E.TRAINING[o].appliesTo.includes(pos))
          && Object.keys(E.TRAINING[o].skills).some((a) => E.POS_KEY_ATTRS[pos].includes(a)));
        assert.deepEqual(others, [], `${pos}: not the squad session again when she has another choice`);
      }
      assert.equal(E.ownFocusFor(p, 'passing_drill'), k, 'the same choice every time she is asked');
      n++;
    }
  }
  assert.ok(n > 50);
});

test('a training week uses her own choice when the coach leaves it blank', () => {
  const run = (individualFor) => {
    const league = E.makeLeague(31, 7);
    const you = E.playerClub(league);
    const individual = individualFor(you);
    E.prepareWeeklyLifecycle(E.mulberry32(5), league, { teamSession: 'composure_work', individual });
    return JSON.stringify(you.team.players.map((p) => [p.attr, you.dev[p.id].skillProg]));
  };
  const blank = run(() => ({}));
  const chosen = run((you) => Object.fromEntries(you.team.players.map((p) => [p.id, E.ownFocusFor(p, 'composure_work')])));
  const nothing = run((you) => Object.fromEntries(you.team.players.map((p) => [p.id, 'composure_work'])));
  assert.equal(blank, chosen, 'leaving it blank is the same as choosing her own pick');
  assert.notEqual(blank, nothing);
});
