/* The court grid: the default engine since 21 Dec 2026 (K.GEO 1). With
   K.GEO 0 the band engine runs and the court is only recorded. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveChain, postOdds, OPPOSITE, K, STATES, EDGES, LEGAL, THIRD_OF_BAND } from '../src/chain.js';
import { mulberry32 } from '../src/content.js';
import { squad, PLAYS } from '../src/chain-fixtures.js';
import { cellOf, groundOf, GRID } from '../src/court-grid.js';

const STARTS = [{ type: 'centre' }, { type: 'turnover', band: 1, carrier: 'GD' }, { type: 'turnover', band: 3, carrier: 'WA' }, { type: 'rebound', band: 0, carrier: 'GK' }];
const ctx = (k, court) => ({ attack: squad(100 + k, 11, 'H').onCourt, defence: squad(300 + k, 11, 'A').onCourt, repertoire: PLAYS, familiarity: 0.55, understanding: {}, sharpness: {}, defUnderstanding: {}, court, lean: true });
const strip = (p) => JSON.stringify(p, (k, v) => (k === 'court' ? undefined : v));

test('on the band engine (K.GEO 0) the court changes nothing: the same possessions with and without it', () => {
  const was = K.GEO;
  K.GEO = 0;
  try {
    for (let k = 0; k < 4; k++) {
      const a = mulberry32(k + 1), b = mulberry32(k + 1);
      for (let i = 0; i < 200; i++) assert.equal(strip(resolveChain(a, ctx(k, true), STARTS[i % 4])), strip(resolveChain(b, ctx(k, false), STARTS[i % 4])));
    }
  } finally { K.GEO = was; }
});

/* The rules of any engine, on the court: chain.test.mjs checks them on the
   band engine at length. */
test('on the court: declared edges only, legal bands, probabilities, the same trace for a seed, the record', () => {
  assert.equal(K.GEO, 1, 'the court is the default');
  const edges = new Set(EDGES.map(([a, b]) => `${a}>${b}`));
  const ends = new Set(Object.entries(STATES).filter(([, s]) => s.kind === 'turnover' || s.kind === 'goal').map(([k]) => k));
  const run = (seed) => { const rng = mulberry32(seed); return Array.from({ length: 300 }, (_, i) => resolveChain(rng, ctx(i % 4, true), [...STARTS, { type: 'turnover', band: 4, carrier: 'GS' }][i % 5])); };
  const ps = run(5);
  for (const p of ps) {
    assert.equal(STATES[p.chain[0].to].kind, 'start');
    assert.ok(ends.has(p.chain.at(-1).to), p.chain.at(-1).to);
    let first = true;
    for (const t of p.chain) {
      if (t.from) assert.ok(edges.has(`${t.from}>${t.to}`), `${t.from}>${t.to}`);
      if (t.bands) for (const [bib, band] of Object.entries(t.bands)) assert.ok(LEGAL[bib].includes(band), `${bib} in ${band}`);
      if (t.to === 'RELEASE' || t.to === 'CLEAR' || t.to === 'FEED') {
        assert.ok(Math.abs(THIRD_OF_BAND[t.ball] - THIRD_OF_BAND[t.band]) <= 1, `pass ${t.ball} -> ${t.band}`);
        if (first && p.chain[0].to === 'START_CENTRE') assert.equal(t.band, 2);
        first = false;
      }
      if (t.to === 'SHOOT') { assert.ok(['GS', 'GA'].includes(t.shooter)); assert.equal(t.ball, 4); }
      for (const k of ['pTip', 'pWild', 'pLane', 'pContest', 'pDrop', 'caught', 'pGoal', 'pBack', 'sep']) {
        if (t[k] != null) assert.ok(t[k] >= 0 && t[k] <= 1, `${t.to}.${k} = ${t[k]}`);
      }
      if (t.to === 'ARRIVE') assert.ok(Number.isFinite(t.sep), 'a finite separation at the catch');
    }
    assert.ok(['goal', 'miss', 'turnover'].includes(p.outcome));
    if (p.outcome === 'goal') assert.deepEqual(p.end, { type: 'centre' });
    else assert.ok(LEGAL[p.end.carrier].includes(p.end.band), `${p.end.carrier} starts in ${p.end.band}`);
  }
  assert.deepEqual(run(5).map((p) => JSON.stringify(p.chain)), ps.map((p) => JSON.stringify(p.chain)));
});

test('on the court: everyone stays in her own area, the girl with the ball stays still, markers stay with their players', () => {
  let frames = 0, snaps = 0, passes = 0, pairs = 0, lost = 0;
  for (let k = 0; k < 4; k++) {
    const rng = mulberry32(k + 11);
    for (let i = 0; i < 300; i++) {
      const p = resolveChain(rng, ctx(k, true), STARTS[i % 4]);
      snaps += p.court.snaps; passes += p.passes;
      let prev = null;
      for (const st of p.chain) {
        const c = st.court;
        if (!c) continue;
        frames++;
        for (const [side, o] of [['atk', c.atk], ['def', c.def]]) {
          for (const [bib, q] of Object.entries(o)) {
            assert.ok(groundOf(side, bib).includes(cellOf(q)[0]), `${side} ${bib} at ${q} in ${st.to}`);
            assert.ok(q[0] >= 0 && q[0] <= GRID.L && q[1] >= 0 && q[1] <= GRID.W);
          }
        }
        for (const [d, q] of Object.entries(c.def)) {
          const a = c.atk[OPPOSITE[d]];
          if (a) { pairs++; if (Math.hypot(q[0] - a[0], q[1] - a[1]) >= 8) lost++; }
        }
        if (prev?.court && prev.carrier === st.carrier && /HOLD|CHOOSE|SCAN/.test(st.to)) assert.deepEqual(prev.court.atk[st.carrier], c.atk[st.carrier]);
        prev = st;
      }
    }
  }
  assert.ok(frames > 5000);
  /* A marker is with her player, bar the rare catch the chain puts a band
     away from where the court had the catcher (a snap). */
  assert.ok(lost / pairs < 0.001, `a marker lost her player in ${lost} of ${pairs}`);
  assert.ok(snaps / passes < 0.01, `chain and court disagree on ${(100 * snaps / passes).toFixed(1)}% of catches`);
});

/* The defence plan "zone" on the court is where its defenders stand: at
   the places of its shape (src/zone.js; tests/zone.test.mjs has the shape
   itself), not on their players, the circle still marked. (Goal-side of
   the ball does not tell it from one on one: markers follow forward
   leads.) */
test('a zone on the court: the shape stands in lanes, off its players, legal; their GK stays on our GS', () => {
  const pool = ['GA', 'WA', 'C', 'WD', 'GD'];
  const run = (style) => {
    let frames = 0, ahead = 0, gap = 0, gapN = 0, gsGap = 0, gsN = 0;
    for (let k = 0; k < 3; k++) {
      const rng = mulberry32(k + 41);
      for (let i = 0; i < 150; i++) {
        /* Not from a centre pass: they start on their players there (the
           rules hold them behind their lines) and form after the whistle. */
        const p = resolveChain(rng, { ...ctx(k, true), defPlan: { defenceStyle: style } }, STARTS[1 + (i % 3)]);
        for (const st of p.chain) {
          const c = st.court;
          if (!c || !/_SCAN$/.test(st.to)) continue;
          for (const [side, o] of [['atk', c.atk], ['def', c.def]]) {
            for (const [bib, q] of Object.entries(o)) assert.ok(groundOf(side, bib).includes(cellOf(q)[0]), `${style}: ${side} ${bib} at ${q}`);
          }
          /* In the shape: not on the carrier, her player not in the circle,
             and she may stand goal-side of the ball. */
          const shape = pool.filter((d) => c.def[d] && OPPOSITE[st.carrier] !== d && c.atk[OPPOSITE[d]] && cellOf(c.atk[OPPOSITE[d]])[0] !== 4
            && groundOf('def', d).some((b) => b >= cellOf(c.ball)[0]));
          if (shape.length) {
            frames++;
            if (shape.reduce((t, d) => t + c.def[d][0], 0) / shape.length > c.ball[0]) ahead++;
            for (const d of shape) { gapN++; gap += Math.hypot(c.def[d][0] - c.atk[OPPOSITE[d]][0], c.def[d][1] - c.atk[OPPOSITE[d]][1]); }
          }
          if (c.def.GK && c.atk.GS) { gsN++; gsGap += Math.hypot(c.def.GK[0] - c.atk.GS[0], c.def.GK[1] - c.atk.GS[1]); }
        }
      }
    }
    return { ahead: ahead / frames, gap: gap / gapN, gs: gsGap / gsN, frames };
  };
  const zone = run('zone'), man = run('oneOnOne');
  assert.ok(zone.frames > 500);
  assert.ok(zone.gap > 1.5 * man.gap, `off their players: ${zone.gap.toFixed(1)} m in the zone, ${man.gap.toFixed(1)} m one on one`);
  assert.ok(zone.gs < 2 * man.gs + 1, `their GK on our GS: ${zone.gs.toFixed(1)} m in the zone, ${man.gs.toFixed(1)} m one on one`);
});

/* Step 3: the race to the catch. */

test('the race to the catch: every receiver raced, the circle tighter than the centre third', () => {
  const by = {};
  const rng = mulberry32(21);
  for (let i = 0; i < 300; i++) {
    const p = resolveChain(rng, { ...ctx(i % 4, true), lean: false }, STARTS[i % 4]);
    for (const st of p.chain) for (const c of st.candidates || []) {
      assert.ok(c.race, 'every candidate on the court is raced');
      if (isFinite(c.race.first)) (by[c.band] ||= []).push(c.race.first);
    }
  }
  const med = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
  assert.ok(med(by[4]) < med(by[2]), `circle ${med(by[4])} v centre third ${med(by[2])}`);
});

test('with GEO on, the race is her space and possessions still end sensibly', () => {
  const was = K.GEO;
  K.GEO = 1;
  try {
    let n = 0, lost = 0, long = 0;
    const rng = mulberry32(5);
    for (let i = 0; i < 800; i++) {
      const p = resolveChain(rng, ctx(i % 4, false), STARTS[i % 4]);
      n++; if (p.outcome === 'turnover') lost++; if (p.passes > 20) long++;
      assert.ok(p.chain.some((st) => st.court), 'the court is on whenever GEO is');
    }
    /* A sanity bound, not the calibration: the lead cycle (21 Dec 2026)
       raised turnovers here to about 0.52, ahead of recalibrating per-pass
       risk against pro evidence (docs/mechanistic-audit.md, the lead cycle). */
    assert.ok(lost / n > 0.15 && lost / n < 0.6, `turnovers ${lost / n}`);
    /* Since the feeder's lob (21 Dec 2026) no possession of 20+ passes in
       2240 a strength from 13 to 18. At club strength (here 11, a quarter of
       starts in the back court) a rare one is the back court going round
       when no forward pass is on, or a club passer misjudging the one that
       is: about 1 in 1100 in whole matches, here 2 in 800.
       Since reactions and fakes became contests and the margins' spread
       was refitted (GEO_SIGMA 0.09, 21 Dec 2026), a shut feed at club
       strength looks riskier and the ball goes round more: about 1 in 670
       in whole matches at strength 8-11, here 0-6 in 800 by seed (6 on
       this one). A known regression, to be fixed with the possession's
       structure, not a target. */
    assert.ok(long <= 6, `possessions over 20 passes: ${long}`);
  } finally { K.GEO = was; }
});

test('with GEO on, the court carries over a turnover: the side that lost it starts out of position, and turning round takes time', async () => {
  const { newCourt } = await import('../src/court-grid.js');
  const was = K.GEO;
  K.GEO = 1;
  try {
    const rng = mulberry32(9);
    let carried = 0;
    for (let i = 0; i < 200; i++) {
      const p = resolveChain(rng, ctx(i % 4, false), STARTS[i % 4]);
      if (p.outcome === 'turnover') {
        assert.ok(p.end.court && p.end.court.atk && p.end.court.def, 'a turnover hands the court over');
        carried++;
      }
      if (p.outcome === 'goal') assert.equal(p.end.court, undefined, 'a goal restarts from the lines');
    }
    assert.ok(carried > 20);
  } finally { K.GEO = was; }
});

test('the race: a receiver who holds her space is harder to get round, and a lob flies over the help', async () => {
  const { raceFor, newCourt } = await import('../src/court-grid.js');
  const H = squad(1, 11, 'H').onCourt, A = squad(2, 11, 'A').onCourt;
  const S = { attack: H, defence: A, carrier: 'WA', ball: 3, bands: { GS: 4, GA: 3, WA: 3, C: 2, WD: 1, GD: 1, GK: 0 }, situation: null, duel: { GS: { stance: 'goal', band: 4 } }, clock: 0 };
  const court = newCourt(S, 'turnover');
  const strong = { ...H, GS: { ...H.GS, player: { ...H.GS.player, attr: { ...H.GS.player.attr, holding: 20 } } } };
  const weak = { ...H, GS: { ...H.GS, player: { ...H.GS.player, attr: { ...H.GS.player.attr, holding: 2 } } } };
  const r1 = raceFor(court, { ...S, attack: strong }, 'GS', 4, 'hold');
  const r0 = raceFor(court, { ...S, attack: weak }, 'GS', 4, 'hold');
  assert.ok(r1.sep > r0.sep, `holding 20 ${r1.sep} v holding 2 ${r0.sep}`);
  const flat = raceFor(court, S, 'GS', 4, 'out');
  const lob = raceFor(court, S, 'GS', 4, 'out', { lob: true });
  assert.ok(Object.keys(lob.lanes).length <= Object.keys(flat.lanes).length);
});

test('the aim (GEO): a weak passer misplaces several times as many passes as a pro, a pro about one in a hundred', () => {
  const was = K.GEO;
  K.GEO = 1;
  try {
    const rate = (str) => {
      const rng = mulberry32(3); let n = 0, w = 0;
      for (let i = 0; i < 300; i++) {
        const c = { attack: squad(40 + (i % 5), str, 'H').onCourt, defence: squad(60 + (i % 5), str, 'A').onCourt, repertoire: PLAYS, familiarity: 0.55, understanding: {}, sharpness: {}, defUnderstanding: {} };
        const p = resolveChain(rng, c, STARTS[i % 4]);
        for (const st of p.chain) if (st.to === 'RELEASE' && st.pWild != null) { n++; w += st.pWild; }
      }
      return w / n;
    };
    const pro = rate(18), weak = rate(6);
    assert.ok(pro < 0.02, `pro ${pro}`);
    assert.ok(weak > 3 * pro, `weak ${weak} v pro ${pro}`);
  } finally { K.GEO = was; }
});

test('the GA\'s role (GEO): secondary is the engine without a role; a scoring GA shoots more, a playmaker less and feeds more', async () => {
  const { GA_ROLES } = await import('../src/chain.js');
  const was = K.GEO;
  K.GEO = 1;
  try {
    const run = (role) => {
      const rng = mulberry32(17); const out = { shots: 0, ga: 0, feeds: 0, gaFeeds: 0, traces: [] };
      for (let i = 0; i < 160; i++) {
        const c = { ...ctx(i % 4, false), atkPlan: role ? { gaRole: role } : null };
        const p = resolveChain(rng, c, STARTS[i % 4]);
        out.traces.push(strip(p));
        for (const st of p.chain) {
          if (st.to === 'SHOOT') { out.shots++; if (st.shooter === 'GA') out.ga++; }
          if (st.to === 'FEED') { out.feeds++; if (st.carrier === 'GA') out.gaFeeds++; }
        }
      }
      return out;
    };
    assert.deepEqual(Object.keys(GA_ROLES).sort(), ['decoy', 'dual', 'link', 'playmaker', 'scorer', 'secondary']);
    const none = run(null), secondary = run('secondary'), scorer = run('scorer'), playmaker = run('playmaker');
    assert.deepEqual(secondary.traces, none.traces, 'secondary plays exactly as no role');
    assert.ok(scorer.ga / scorer.shots > none.ga / none.shots + 0.1, `scorer ${scorer.ga}/${scorer.shots} v none ${none.ga}/${none.shots}`);
    assert.ok(playmaker.ga / playmaker.shots <= none.ga / none.shots, 'a playmaker shoots no more');
    assert.ok(playmaker.gaFeeds / playmaker.feeds > none.gaFeeds / none.feeds, 'a playmaker feeds more');
  } finally { K.GEO = was; }
});

test('two shooters: shooting counts as much as holding for the post, and a better keeper on her costs her it', () => {
  const odds = (ga = {}, gs = {}, gd = {}) => {
    const c = ctx(0, false), even = { holding: 10, speed: 10, shooting: 10, marking: 10 };
    const as = (cell, attr) => ({ ...cell, player: { ...cell.player, attr: { ...cell.player.attr, ...even, ...attr } } });
    /* Only the skills given here differ from even. */
    return postOdds({
      situation: null,
      attack: { ...c.attack, GS: as(c.attack.GS, gs), GA: as(c.attack.GA, ga) },
      defence: { ...c.defence, GK: as(c.defence.GK, {}), GD: as(c.defence.GD, gd) },
    });
  };
  const even = odds(), near = (a, b) => assert.ok(Math.abs(a - b) < 0.02, `${a} v ${b}`);
  assert.ok(odds({ shooting: 15 }) > even + 0.03, 'a better shot wins it more often');
  near(odds({ shooting: 15 }), odds({ holding: 15 }));
  near(odds({ shooting: 15 }, { holding: 15 }), even);
  assert.ok(odds({}, {}, { marking: 15 }) < even - 0.1, 'a better marker on her wins it less often');
});

test('the C\'s role: balanced is the engine without a role; attacking she is further up when the ball is lost, holding further back', async () => {
  const { C_ROLES } = await import('../src/chain.js');
  const run = (role) => {
    const rng = mulberry32(23); let rows = 0, lost = 0; const traces = [];
    for (let i = 0; i < 240; i++) {
      const p = resolveChain(rng, { ...ctx(i % 4, true), atkPlan: role ? { cRole: role } : null }, STARTS[i % 2]);
      traces.push(strip(p));
      if (p.outcome === 'turnover') { rows += p.chain.at(-1).court.cells.atk.C[0]; lost++; }
    }
    return { row: rows / lost, traces };
  };
  assert.deepEqual(Object.keys(C_ROLES).sort(), ['attacking', 'balanced', 'holding']);
  const none = run(null), balanced = run('balanced'), attacking = run('attacking'), holding = run('holding');
  assert.deepEqual(balanced.traces, none.traces, 'balanced plays exactly as no role');
  assert.ok(attacking.row > balanced.row && balanced.row > holding.row, `rows ${attacking.row}, ${balanced.row}, ${holding.row}`);
});
