/* The quarter-break notes from the sideline, and the priority the coach can
   give the team during a match. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as K from '../src/engine.js';
import * as C from '../src/content.js';
import * as E from '../src/emulate-match.js';
import { emphasisEdge } from '../src/emulate.js';
import { quarterObservations } from '../src/observations.js';
import { K as CHAIN_K, resolveChain } from '../src/chain.js';
import { squad, PLAYS } from '../src/chain-fixtures.js';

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

/* On the band engine (K.GEO 0, the reference) a priority is a set of
   terms, and attack makes a higher-scoring match than defence. */
test('band engine: over many matches, prioritising attack means more goals at both ends than defence', () => {
  const was = CHAIN_K.GEO;
  CHAIN_K.GEO = 0;
  try {
    const tot = { attack: 0, defence: 0 };
    for (const emph of ['attack', 'defence']) {
      for (let s = 0; s < 40; s++) {
        const { m, pick } = setup(s, emph);
        for (let i = 0; i < 60000 && !m.finished; i++) { E.tick(m); if (m.awaitingLineup) E.applyLineup(m, pick(m), {}); }
        tot[emph] += m.score.home + m.score.away;
      }
    }
    assert.ok(tot.attack > tot.defence + 40, `attack ${tot.attack} vs defence ${tot.defence}`);
  } finally { CHAIN_K.GEO = was; }
});

/* On the court (22 Dec 2026) a priority is what the players do, each when
   it suits: no term, no forced stance. Attacking first, the WD and GD step
   up level with the ball once it is out of their defensive third, and the
   GA runs on ahead early when two team-mates are already options; defending
   first, the GA stays on the edge to recycle the ball only when she is
   needed, and the keepers read the circle as ever. What each costs and pays
   follows from that (docs/mechanistic-audit.md): neither is a free win. */
test('on the court: a priority moves the players, never a term or a forced stance', () => {
  assert.equal(CHAIN_K.GEO, 1);
  const ctx = (k, extra) => ({ attack: squad(100 + k, 17, 'H').onCourt, defence: squad(300 + k, 17, 'A').onCourt, repertoire: PLAYS, familiarity: 0.55, understanding: {}, sharpness: {}, defUnderstanding: {}, ...extra });
  const starts = [{ type: 'centre' }, { type: 'turnover', band: 1, carrier: 'GD' }, { type: 'turnover', band: 3, carrier: 'WA' }];
  const look = (extra) => {
    const rng = C.mulberry32(9);
    let gd = 0, n = 0, front = 0, keep = 0, intentTerm = 0;
    for (let i = 0; i < 240; i++) {
      const p = resolveChain(rng, ctx(i % 3, extra), starts[i % 3]);
      for (const t of p.chain) {
        if (t.bands && t.ball >= 2 && t.ball <= 3 && t.carrier !== 'GD') { gd += t.bands.GD; n++; }
        for (const c of t.candidates || []) {
          if (c.terms?.some(([k]) => /^intent|their WA and GA|their midfield screen|their GK and GD deep/.test(k))) intentTerm++;
          if (c.band === 4 && c.race?.why?.stance) { keep++; if (c.race.why.stance !== 'goal') front++; }
        }
      }
    }
    return { gd: gd / n, front: front / Math.max(1, keep), intentTerm };
  };
  const none = look({}), atk = look({ atkEmphasis: 'attack', defEmphasis: 'attack' }), def = look({ atkEmphasis: 'defence', defEmphasis: 'defence' });
  assert.ok(atk.gd > none.gd + 0.1, `attacking first the GD steps up: ${atk.gd.toFixed(2)} v ${none.gd.toFixed(2)}`);
  assert.ok(def.front > 0.1, `defending first the keepers still read the circle: ${(100 * def.front).toFixed(0)}% not goal-side`);
  assert.equal(atk.intentTerm + def.intentTerm, 0, 'no intent term on the court');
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
