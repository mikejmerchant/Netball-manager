/* The quarter-break notes from the sideline, and the priority the coach can
   give the team during a match. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as K from '../src/engine.js';
import * as C from '../src/content.js';
import * as E from '../src/emulate-match.js';
import { emphasisEdge } from '../src/emulate.js';
import { quarterObservations } from '../src/observations.js';

function setup(seed, emphasis) {
  const league = K.makeLeague(100 + seed, seed % 8);
  const you = K.playerClub(league);
  const opp = league.clubs.filter((c) => c.id !== you.id)[seed % 7];
  const pick = (m) => {
    const l = {}, used = new Set();
    for (const pos of C.POS_ORDER) {
      const b = you.team.players.filter((p) => !used.has(p.id))
        .map((p) => ({ p, s: C.positionRating(p, pos) - ((m && m.quartersPlayed[p.id]) || 0) * 2.2 }))
        .sort((a, b) => b.s - a.s)[0];
      if (b) { l[pos] = b.p.id; used.add(b.p.id); }
    }
    return l;
  };
  const m = E.createMatch(you.team, opp.team, { ...C.DEFAULT_TACTICS, emphasis }, 900 + seed, pick(), {}, opp.avail,
    { managedVenue: 'home', opponentTactics: opp.tactics });
  return { m, pick };
}

test('the priority trades one end for the other, and pays most where the unit is on top', () => {
  assert.equal(emphasisEdge(null, null, 0.1), 0);
  assert.ok(emphasisEdge('attack', null, 0) > 0, 'pushing forward helps your own attack');
  assert.ok(emphasisEdge(null, 'attack', 0) > 0, 'and leaves space for theirs');
  assert.ok(emphasisEdge('defence', null, 0) < 0, 'sitting back costs your attack');
  assert.ok(emphasisEdge(null, 'defence', 0) < 0, 'and makes their shots harder');
  assert.ok(emphasisEdge('attack', null, 0.2) > emphasisEdge('attack', null, 0));
  assert.ok(emphasisEdge(null, 'defence', -0.2) < emphasisEdge(null, 'defence', 0));
});

test('changing the priority mid-match is no change of plan, and changes what happens next', () => {
  const { m, pick } = setup(3);
  for (let i = 0; i < 60000 && !m.awaitingLineup; i++) E.tick(m);
  const before = m.possessions.map((p) => p.outcome).join();
  const info = E.changeTactics(m, { ...m.tactics, emphasis: 'attack' });
  assert.equal(info.changed, false);
  assert.ok(!(m.shock && m.shock.home), 'no confusion from a change of priority');
  assert.equal(E.emphasisOf(m.tactics), 'attack');
  assert.notEqual(m.possessions.map((p) => p.outcome).join(), before, 'the rest of the match is replayed');
  E.applyLineup(m, pick(m), {});
  for (let i = 0; i < 60000 && !m.finished; i++) { E.tick(m); if (m.awaitingLineup) E.applyLineup(m, pick(m), {}); }
  assert.ok(m.finished);
});

test('over many matches, prioritising attack means more goals at both ends than defence', () => {
  const tot = { attack: 0, defence: 0 };
  for (const emph of ['attack', 'defence']) {
    for (let s = 0; s < 40; s++) {
      const { m, pick } = setup(s, emph);
      for (let i = 0; i < 60000 && !m.finished; i++) { E.tick(m); if (m.awaitingLineup) E.applyLineup(m, pick(m), {}); }
      tot[emph] += m.score.home + m.score.away;
    }
  }
  assert.ok(tot.attack > tot.defence + 40, `attack ${tot.attack} vs defence ${tot.defence}`);
});

test('each quarter break brings a few named notes about the players on court', () => {
  let seen = 0;
  for (let s = 0; s < 6; s++) {
    const { m, pick } = setup(s);
    for (let i = 0; i < 60000 && !m.finished; i++) {
      E.tick(m);
      if (m.awaitingLineup) {
        const notes = quarterObservations(m);
        assert.ok(notes.length <= 4);
        const names = Object.values(m.homeLineup).map((id) => m.homeTeam.players.find((p) => p.id === id).name);
        for (const n of notes) {
          assert.ok(['warn', 'good', 'info'].includes(n.tone));
          assert.ok(names.some((nm) => n.text.includes(nm)), `a note names one of ours: ${n.text}`);
          assert.ok(!/\d+\.\d|undefined|NaN/.test(n.text), n.text);
        }
        seen += notes.length;
        E.applyLineup(m, pick(m), {});
      }
    }
  }
  assert.ok(seen >= 12, `notes should be the usual thing at a break (${seen})`);
});
