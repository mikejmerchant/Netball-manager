/* The pass-chain engine (src/chain.js): the rules of netball hold, the
   trace only walks declared edges, it is deterministic, and it returns
   the record the adapter reads. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mulberry32 } from '../src/content.js';
import {
  resolveChain, playChainMatch, STATES, EDGES, LEGAL, THIRD_OF_BAND, OPPOSITE, ZONE_OF_BAND, K, K_INFO,
  insPull, shotOdds, placeOf, channelOf, reboundOdds,
} from '../src/chain.js';
import { INSTRUCTIONS } from '../src/content.js';
import { squad, cfgFor, drillOpts, PLAYS } from '../src/chain-fixtures.js';

/* These tests are the chain's own mechanics on the band engine (K.GEO 0):
   the reference the court was built from, with its junior-era numbers.
   The court is the default (21 Dec 2026); its versions of the rules that
   hold on any engine (declared edges, legal bands, probabilities,
   determinism, the record) are in court-grid.test.mjs. */
K.GEO = 0;

const H = squad(11, 11), A = squad(22, 11);
const ctx = (extra = {}) => ({
  ...extra,
  attack: H.onCourt, defence: A.onCourt, repertoire: PLAYS, familiarity: 0.55,
  understanding: H.understanding, sharpness: {}, defUnderstanding: A.understanding,
});
const STARTS = [{ type: 'centre' }, { type: 'turnover', band: 1, carrier: 'GD' },
  { type: 'turnover', band: 3, carrier: 'WA' }, { type: 'rebound', band: 0, carrier: 'GK' },
  { type: 'turnover', band: 4, carrier: 'GS' }];

function many(n, seed = 1) {
  const rng = mulberry32(seed);
  return Array.from({ length: n }, (_, i) => resolveChain(rng, ctx(), STARTS[i % STARTS.length]));
}

test('every step of every trace follows a declared edge from a start to an end', () => {
  const edges = new Set(EDGES.map(([a, b]) => `${a}>${b}`));
  const ends = new Set(Object.entries(STATES).filter(([, s]) => s.kind === 'turnover' || s.kind === 'goal').map(([k]) => k));
  for (const p of many(1500)) {
    assert.equal(STATES[p.chain[0].to].kind, 'start');
    for (const t of p.chain.slice(1)) assert.ok(edges.has(`${t.from}>${t.to}`), `${t.from}>${t.to}`);
    assert.ok(ends.has(p.chain.at(-1).to), p.chain.at(-1).to);
  }
});

test('every declared edge is reachable', () => {
  const seen = new Set();
  for (const p of many(6000, 3)) for (const t of p.chain) if (t.from) seen.add(`${t.from}>${t.to}`);
  /* Holding the ball in the circle is rare by design (a shooter with it nearly
     always shoots or passes): look for it from circle starts. */
  const rng = mulberry32(3);
  for (let i = 0; i < 30000 && !seen.has('CIRCLE>CIRCLE_HOLD'); i++) {
    for (const t of resolveChain(rng, ctx(), { type: 'turnover', band: 4, carrier: 'GS' }).chain) if (t.from) seen.add(`${t.from}>${t.to}`);
  }
  const missing = EDGES.map(([a, b]) => `${a}>${b}`).filter((k) => !seen.has(k));
  /* A held ball needs three seconds with no legal option, which is rare by design. */
  assert.deepEqual(missing.filter((k) => !k.endsWith('>HELD_BALL')), []);
});

test('the rules: legal bands, no pass over a whole third, centre pass caught in the centre third', () => {
  for (const p of many(1500, 5)) {
    let first = true;
    for (const t of p.chain) {
      if (t.bands) for (const [bib, band] of Object.entries(t.bands)) assert.ok(LEGAL[bib].includes(band), `${bib} in ${band}`);
      if (t.to === 'RELEASE' || t.to === 'CLEAR' || t.to === 'FEED') {
        assert.ok(Math.abs(THIRD_OF_BAND[t.ball] - THIRD_OF_BAND[t.band]) <= 1, `pass ${t.ball} -> ${t.band}`);
        if (first && p.chain[0].to === 'START_CENTRE') assert.equal(t.band, 2);
        first = false;
      }
      if (t.to === 'SHOOT') { assert.ok(['GS', 'GA'].includes(t.shooter)); assert.equal(t.ball, 4); }
      /* The zone-specific states only ever run in their own zone. */
      const lane = STATES[t.to].lane;
      if (/_(SCAN|CHOOSE|HOLD)$/.test(t.to) || t.to === 'CIRCLE') assert.equal(ZONE_OF_BAND[t.ball], lane, `${t.to} with the ball in ${t.ball}`);
      if (t.to === 'CLEAR') { assert.ok(t.ball <= 1 && t.band >= 2); }
      if (t.to === 'FEED') { assert.ok(t.ball === 2 || t.ball === 3); assert.equal(t.band, 4); }
    }
  }
});

test('probabilities stay probabilities', () => {
  for (const p of many(800, 7)) {
    for (const t of p.chain) {
      for (const k of ['pTip', 'pWild', 'pLane', 'pContest', 'pDrop', 'caught', 'pGoal', 'pBack', 'sep']) {
        if (t[k] != null) assert.ok(t[k] >= 0 && t[k] <= 1, `${t.to}.${k} = ${t[k]}`);
      }
    }
  }
});

test('deterministic for a seed', () => {
  const a = many(200, 9).map((p) => JSON.stringify(p.chain));
  const b = many(200, 9).map((p) => JSON.stringify(p.chain));
  assert.deepEqual(a, b);
});

test('returns the record the adapter reads, and where the next possession starts', () => {
  const keys = ['outcome', 'turnoverKind', 'moment', 'lapse', 'tactic', 'suited', 'execution', 'breakAt', 'shooter', 'made', 'rushed', 'putback'];
  for (const p of many(400, 11)) {
    for (const k of keys) assert.ok(k in p, k);
    assert.ok(['goal', 'miss', 'turnover'].includes(p.outcome));
    if (p.outcome === 'goal') assert.deepEqual(p.end, { type: 'centre' });
    else {
      /* The girl who won it may stand where she won it. */
      assert.ok(LEGAL[p.end.carrier].includes(p.end.band), `${p.end.carrier} starts in ${p.end.band}`);
    }
    if (p.outcome === 'turnover') assert.ok(Object.values(OPPOSITE).includes(p.end.carrier));
  }
});

test('a match lands near the emulation\'s calibration band', () => {
  let goals = 0, turnovers = 0, shots = 0, made = 0;
  const N = 40;
  for (let i = 0; i < N; i++) {
    const m = playChainMatch(cfgFor(squad(100 + i, 11), squad(500 + i, 11)), mulberry32(i + 1));
    goals += m.score.home + m.score.away;
    turnovers += m.stats.home.turnovers + m.stats.away.turnovers;
    shots += m.stats.home.shots + m.stats.away.shots; made += m.stats.home.goals + m.stats.away.goals;
  }
  assert.ok(goals / N > 34 && goals / N < 60, `goals ${goals / N}`);
  assert.ok(made / shots > 0.55 && made / shots < 0.75, `accuracy ${made / shots}`);
  assert.ok(turnovers / N / 2 > 15 && turnovers / N / 2 < 32, `turnovers ${turnovers / N / 2}`);
});

test('every constant says what it does and which states read it', () => {
  for (const k of Object.keys(K)) {
    assert.ok(K_INFO[k], `K.${k} has no K_INFO entry`);
    assert.ok(K_INFO[k].tip.length > 10, k);
    for (const st of K_INFO[k].states) assert.ok(STATES[st], `K.${k} names unknown state ${st}`);
  }
});

test('an instruction pulls in full, stretched by half, and floundering the wrong way', () => {
  const key = 'stay_goalside';   // rung 2
  const agent = (tier) => ({ player: { understanding: { [INSTRUCTIONS[key].needs]: tier } } });
  assert.equal(insPull(agent(3), key).grade, 'executes');
  assert.equal(insPull(agent(1), key).grade, 'stretched');
  assert.equal(insPull(agent(0), key).grade, 'flounders');
  assert.ok(insPull(agent(3), key).f > insPull(agent(1), key).f);
  assert.ok(insPull(agent(0), key).f < 0);
  assert.ok(INSTRUCTIONS[key]);
});

function rate(n, seed, extra, start, f) {
  const rng = mulberry32(seed);
  let hits = 0;
  for (let i = 0; i < n; i++) if (f(resolveChain(rng, ctx(extra), start))) hits++;
  return hits / n;
}

test('a patient plan passes more and loses less per pass than a fast one', () => {
  const run = (plan) => {
    const rng = mulberry32(21);
    let p = 0, lost = 0;
    for (let i = 0; i < 4000; i++) {
      const r = resolveChain(rng, ctx({ atkPlan: { attackStyle: plan }, familiarity: 0.9 }), STARTS[1]);
      p += r.passes; if (r.outcome === 'turnover') lost++;
    }
    return { p: p / 4000, perPass: lost / p };
  };
  const pat = run('patient'), fast = run('fast');
  assert.ok(pat.p > fast.p, `passes: patient ${pat.p}, fast ${fast.p}`);
  assert.ok(pat.perPass < fast.perPass, `lost per pass: patient ${pat.perPass}, fast ${fast.perPass}`);
});

test('off the court: protecting the circle edge loses more feeds; a zone picks off more early balls', () => {
  const lostFeed = (style) => rate(4000, 31, { defPlan: style && { defenceStyle: style }, defFamiliarity: 0.9 }, STARTS[2],
    (p) => p.chain.some((t) => t.to === 'FEED_LOST'));
  assert.ok(lostFeed('pressureFeed') > lostFeed('oneOnOne'));
  assert.ok(lostFeed('pressureFeed') > lostFeed(null));
  const laneInt = (style) => rate(4000, 33, { defPlan: { defenceStyle: style }, defFamiliarity: 0.9 }, STARTS[1],
    (p) => p.chain.some((t) => t.to === 'LANE_INT'));
  assert.ok(laneInt('zone') > laneInt('oneOnOne'));
});

test('"take the safe ball": never the long pass', () => {
  /* Executed, she does not try a pass longer than one band: from her own
     circle, no clear straight into the centre third. Left alone she does. */
  const gk = { ...H.onCourt.GK, player: { ...H.onCourt.GK.player, understanding: { ...H.onCourt.GK.player.understanding, ballChoice: 3 } } };
  const attack = { ...H.onCourt, GK: gk };
  const longest = (ins) => {
    const rng = mulberry32(41);
    let far = 0;
    for (let i = 0; i < 1500; i++) {
      const p = resolveChain(rng, { ...ctx(), attack, instructions: ins }, { type: 'rebound', band: 0, carrier: 'GK' });
      const c = p.chain.find((t) => t.to === 'D_CHOOSE' && t.chosen);
      if (c) far = Math.max(far, c.options.find((o) => o.bib === c.chosen).band);
    }
    return far;
  };
  assert.ok(longest({ GK: 'take_the_safe_ball' }) <= 1, 'one band at most');
  assert.ok(longest({}) >= 2, 'left alone she sometimes throws it long');
});

test('temperament: the chain uses the live engine\'s factor, for attackers and (mirrored) defenders', async () => {
  const { temperamentOnCourt } = await import('../src/emulate.js');
  const { temperamentRule, moodOf, mirror } = await import('../src/chain.js');
  for (const t of ['steady', 'battler', 'frontrunner', 'nervy', 'bigGame', 'leader']) {
    const player = { hidden: { temperament: t } };
    for (const margin of [-14, -5, -3, 0, 4, 7, 13]) for (const gap of [-2, 0, 1.5]) for (const quarter of [1, 4]) {
      const sit = { margin, gap, quarter };
      const live = temperamentOnCourt(player, margin, gap, quarter);
      assert.equal(temperamentRule(player, sit).f, live, `${t} ${margin} ${gap} Q${quarter}`);
      assert.equal(moodOf(player, sit), live);
      assert.equal(moodOf(player, mirror(sit)), temperamentOnCourt(player, -margin, -gap, quarter));
    }
  }
});

test('explain adds the no-temperament view without changing what happens', () => {
  const sit = { margin: -1, gap: -1.2, quarter: 4 };
  const run = (explain) => {
    const rng = mulberry32(77);
    return Array.from({ length: 300 }, (_, i) => resolveChain(rng, { ...ctx(), situation: sit, explain }, STARTS[i % STARTS.length]));
  };
  const plain = run(false), explained = run(true);
  assert.deepEqual(explained.map((p) => p.chain.map((t) => t.to).join()), plain.map((p) => p.chain.map((t) => t.to).join()));
  const ch = explained.flatMap((p) => p.chain).find((t) => t.noTemper);
  assert.ok(ch && ch.noTemper.decision && ch.noTemper.options, 'a choice carries its no-temperament assessment');
  assert.ok(explained[0].chain[1].moods.atk.GS.trait, 'READ lists every girl\'s temperament');
});

test('with temperament off, nobody is moved by the situation', () => {
  const sit = { margin: -9, gap: -2, quarter: 4 };
  const keep = K.TEMPER;
  K.TEMPER = 0;
  try {
    const p = resolveChain(mulberry32(3), { ...ctx(), situation: sit }, { type: 'centre' });
    for (const side of ['atk', 'def']) for (const m of Object.values(p.chain[1].moods[side])) assert.equal(m.f, 1);
  } finally { K.TEMPER = keep; }
});

test('balance: strength matters less than it did, drilling more (junior netball)', () => {
  const N = 60;
  let strong = 0, drilled = 0;
  for (let i = 0; i < N; i++) {
    const s = playChainMatch(cfgFor(squad(1000 + i, 13), squad(5000 + i, 9)), mulberry32(300 + i));
    strong += s.score.home - s.score.away;
    const d = playChainMatch(cfgFor(squad(1000 + i, 11), squad(5000 + i, 11), { homeSharp: 90, homeFam: 0.9, awaySharp: 10, awayFam: 0.1 }), mulberry32(300 + i));
    drilled += d.score.home - d.score.away;
  }
  /* The live engine: about 19 for 13 v 9, about 5 for drilling. */
  assert.ok(strong / N > 8 && strong / N < 21, `13 v 9 margin ${strong / N}`);
  assert.ok(drilled / N > 3, `drilled margin ${drilled / N}`);
});

test('home advantage is a small edge on the shot, for the side at its own venue only', () => {
  const S = { attack: H.onCourt, defence: A.onCourt, situation: null, sel: null };
  const away = shotOdds(S, 'GS', 0.5).pGoal;
  const home = shotOdds({ ...S, atVenue: true }, 'GS', 0.5).pGoal;
  assert.ok(Math.abs(home - away - K.VENUE_EDGE) < 1e-9);
  assert.ok(K.VENUE_EDGE > 0 && K.VENUE_EDGE < 0.02);
});

test('a suited play run to its end improves the shot by PLAY_SHOT x execution', () => {
  const S = { attack: H.onCourt, defence: A.onCourt, situation: null, sel: { tactic: 'screen_and_free', suited: true }, execution: 0.8 };
  const before = shotOdds({ ...S, playStep: 0 }, 'GS', 0.5).pGoal;
  const done = shotOdds({ ...S, playStep: 2 }, 'GS', 0.5).pGoal;
  assert.ok(Math.abs(done - before - K.PLAY_SHOT * 0.8) < 1e-9);
});

test('drilling: a drilled side beats a raw one, familiarity carries more than sharpness, and it is worth about two strength points', () => {
  const N = 80;
  const margin = (mk) => {
    let m = 0;
    for (let i = 0; i < N; i++) { const c = playChainMatch(mk(i), mulberry32(900 + i)); m += c.score.home - c.score.away; }
    return m / N;
  };
  const even = (h, a, x) => (i) => cfgFor(squad(1000 + i, 11), squad(5000 + i, 11), drillOpts(h, a, x));
  const dr = margin(even('drilled', 'raw'));
  const ar = margin(even('average', 'raw'));
  const fam = margin(even('average', 'average', { homeFam: 0.9, awayFam: 0.1 }));
  const sharp = margin(even('average', 'average', { homeSharp: 90, awaySharp: 10 }));
  const up = margin((i) => cfgFor(squad(1000 + i, 11), squad(5000 + i, 13), drillOpts('drilled', 'raw')));
  /* About 7 over 160 matches since a possession going nowhere goes stale
     (20 Dec 2026); these 80 read 5.7. */
  assert.ok(dr > 5 && dr < 13, `drilled v raw ${dr}`);
  assert.ok(ar > 2 && ar < dr, `average v raw ${ar}`);
  assert.ok(fam > sharp + 2, `familiarity ${fam} v sharpness ${sharp}`);
  assert.ok(Math.abs(up) < 5, `drilled 11 v raw 13: ${up}`);
});

test('handedness: centred on the population, slight at U13, growing with skill', async () => {
  const { handSalience, handRarity, handFacing, handLead } = await import('../src/chain.js');
  const { HAND_LEFT_RATE } = await import('../src/content.js');
  const E = await import('../src/engine.js');
  const base = E.makeTeam(5, 'x', 11, '#000').players[0];
  const girl = (pos, v, hand) => {
    const p = structuredClone(base); p.pos = pos; p.hand = hand;
    for (const k in p.attr) p.attr[k] = v;
    return { player: p, fatigue: 0 };
  };
  // Each matchup term averages to zero over random girls.
  const L = HAND_LEFT_RATE, R = 1 - L;
  const rarity = L * handRarity(girl('GA', 10, 'L')) + R * handRarity(girl('GA', 10, 'R'));
  assert.ok(Math.abs(rarity) < 1e-12);
  let facing = 0;
  for (const [ha, pa] of [['L', L], ['R', R]]) for (const [hb, pb] of [['L', L], ['R', R]]) facing += pa * pb * handFacing(girl('GA', 10, ha), girl('GD', 10, hb));
  assert.ok(Math.abs(facing) < 1e-12);
  // Salience: near nothing at U13 skill, rising steeply with skill.
  const sal = (v) => handSalience(girl('GA', v, 'R'), 'leading', 'GA', null);
  assert.ok(sal(10) < 0.05 && sal(14.5) > 0.25 && sal(17) > 0.6, `${sal(10)} ${sal(14.5)} ${sal(17)}`);
  // A left-hander's lead gains, a right-hander's gives up a little, and more
  // so the better they are.
  const lead = (v, h) => handLead({ attack: { GA: girl('GA', v, h) }, defence: { GD: girl('GD', v, 'R') }, situation: null }, 'GA');
  assert.ok(lead(16, 'L') > lead(12, 'L') && lead(12, 'L') > 0 && lead(16, 'R') < 0);
});

test('team intent moves the WA and GA: high when attacking, deep when defending, unchanged when balanced', async () => {
  const { placeOf } = await import('../src/chain.js');
  const at = (atkEmphasis, bib, ball, gaIn = false) => placeOf({ atkEmphasis, ball, gaIn }, bib);
  /* Balanced: the GA is in the circle only once the ball is in the attacking third. */
  assert.equal(at(null, 'GA', 2), 3);
  assert.equal(at(null, 'GA', 3), 4);
  assert.equal(at(null, 'WA', 1), 2);
  /* Attacking: the GA hangs across the attacking transverse line while the
     ball is in defence, and is in the circle once it is out; the WA keeps her
     shape, a pass away at the top of the centre third. */
  assert.equal(at('attack', 'GA', 0), 3);
  assert.equal(at('attack', 'GA', 1), 3);
  assert.equal(at('attack', 'GA', 2), 4);
  /* ...unless her GD has beaten her this phase. */
  assert.equal(placeOf({ atkEmphasis: 'attack', ball: 2, gaHold: false }, 'GA'), 3);
  assert.equal(at('attack', 'WA', 1), 2);
  /* Their attacking intent pins this side's GD in her defensive third. */
  assert.equal(placeOf({ defEmphasis: 'attack', ball: 3 }, 'GD'), 1);
  assert.equal(placeOf({ defEmphasis: null, ball: 3 }, 'GD'), 2);
  /* Defending: the WA level with the ball, the GA on the edge until her double-lead gets her in. */
  assert.equal(at('defence', 'WA', 2), 2);
  assert.equal(at('defence', 'GA', 3), 3);
  assert.equal(at('defence', 'GA', 3, true), 4);
  /* Nobody else moves. */
  for (const e of ['attack', 'defence']) for (const b of ['GS', 'C', 'WD', 'GD', 'GK'].concat(e === 'attack' ? ['WA'] : [])) for (const ball of [0, 1, 2, 3, 4]) {
    assert.equal(at(e, b, ball), at(null, b, ball));
  }
});

test('the duel: the stance picks the contest, skill decides it, and a lead back costs ground', async () => {
  const { duelOf, K } = await import('../src/chain.js');
  const h = squad(11, 11, 'H'), a = squad(12, 11, 'A');
  const S = { attack: h.onCourt, defence: a.onCourt, ball: 2, situation: null, clock: 1 };
  const rng = mulberry32(5);
  const seen = new Set();
  for (let i = 0; i < 300; i++) {
    /* The WA in the attacking third: a lead back is caught in the centre third. */
    const wa = duelOf(rng, S, 'WA', 3);
    assert.equal(wa.band, wa.lead === 'back' ? 2 : 3);
    /* Goal-side, a lead into her is the body battle, any other she sees. */
    if (wa.stance === 'goal') assert.equal(wa.contest, wa.lead === 'forward' ? 'body' : 'sighted');
    /* Fronting with the ball behind: the run behind her is blind. */
    if (wa.stance === 'front' && wa.lead === 'forward') assert.equal(wa.contest, 'blind');
    seen.add(wa.lead);
    /* The GS may not leave the attacking third: no ground to give. */
    assert.equal(duelOf(rng, { ...S, ball: 3 }, 'GS', 3).band, 3);
  }
  assert.equal(seen.size, 3);
  /* In the circle: out behind a goal-side keeper is caught further out, the
     keeper coming round when she chooses; sealed or rolling behind one in
     front only a lob gets there. */
  for (let i = 0; i < 200; i++) {
    const c = duelOf(rng, { ...S, ball: 3 }, 'GS', 4);
    if (c.stance === 'goal' && c.lead === 'out') { assert.equal(c.path, 'side'); assert.equal(c.range, -K.C_RANGE); assert.equal(c.contest, 'sighted'); }
    const f = duelOf(rng, { ...S, ball: 3, moment: 'fronted' }, 'GS', 4);
    assert.equal(f.stance, 'front');
    assert.equal(f.lob, f.lead !== 'out');
    if (f.lob) assert.equal(f.contest, 'blind');
  }
  /* Keepers dropped deep never front; just after a turnover nobody has a stance. */
  assert.equal(duelOf(null, { ...S, ball: 3, moment: 'fronted', defEmphasis: 'defence' }, 'GS', 4).stance, 'goal');
  const c0 = duelOf(null, { ...S, counter: true, clock: 0 }, 'WA', 3);
  assert.equal(c0.stance, 'none');
  assert.equal(c0.contest, 'speed');
});

test('attention: a nervy girl watches worse late in a tight match, and worse again tired; a leader better', async () => {
  const { attentionOf } = await import('../src/chain.js');
  const girl = (temperament, fatigue = 0) => ({ player: { hidden: { temperament }, attr: {} }, fatigue });
  const tight = { margin: 1, gap: 0, quarter: 4 };
  assert.equal(attentionOf(girl('steady'), tight), 1);
  assert.ok(attentionOf(girl('nervy'), tight) < 0.8);
  assert.ok(attentionOf(girl('nervy', 0.6), tight) < attentionOf(girl('nervy'), tight));
  assert.ok(attentionOf(girl('leader'), tight) > 1);
});

test('duel briefs override the team and change the move, not the separation', async () => {
  const { duelOf } = await import('../src/chain.js');
  const h = squad(11, 11, 'H'), a = squad(12, 11, 'A');
  const sure = (side, bib, need) => ({ ...side, [bib]: { ...side[bib], player: { ...side[bib].player, understanding: { ...side[bib].player.understanding, [need]: 3 } } } });
  const lost = (side, bib, need) => ({ ...side, [bib]: { ...side[bib], player: { ...side[bib].player, understanding: { ...side[bib].player.understanding, [need]: 0 } } } });
  const S = { attack: h.onCourt, defence: sure(sure(a.onCourt, 'WD', 'denyFront'), 'GK', 'denyFront'), ball: 2, situation: null, clock: 1, ins: {}, defIns: {} };
  const rng = mulberry32(9);
  for (let i = 0; i < 200; i++) {
    /* Her own brief beats the zone and the fronted moment. */
    assert.equal(duelOf(rng, { ...S, ball: 3, moment: 'fronted', defIns: { GK: 'stay_goalside' } }, 'GS', 4).stance, 'goal');
    /* Forced onto her weak side: the duel carries it, the stance is her own. */
    assert.equal(duelOf(rng, { ...S, defIns: { WD: 'force_her_weak_side' } }, 'WA', 3).weak, 'on');
    /* Told to stay goal-side, she is there even on their break. */
    assert.equal(duelOf(rng, { ...S, counter: true, clock: 0, defIns: { WD: 'stay_goalside' } }, 'WA', 3).stance, 'goal');
    assert.equal(duelOf(rng, { ...S, counter: true, clock: 0 }, 'WA', 3).stance, 'none');
  }
  /* Two tiers short, she is caught half in front: every lead is out of her sight. */
  const m = duelOf(rng, { ...S, defence: lost(S.defence, 'WD', 'denyFront'), defIns: { WD: 'stay_goalside' } }, 'WA', 3);
  assert.equal(m.stance, 'muddled');
  assert.equal(m.contest, 'blind');
  const att = (bib, need) => sure(h.onCourt, bib, need);
  /* Show for the ball: the plain lead, no guesswork, no disguise. Against a
     given stance she makes the same lead every time; left to herself, a girl
     who cannot time a lead varies it. */
  const leads = (ins, attack) => {
    const seen = {};
    for (let i = 0; i < 200; i++) { const d = duelOf(rng, { ...S, attack, ins }, 'WA', 3); (seen[d.stance] ||= new Set()).add(d.lead); }
    return seen;
  };
  for (const set of Object.values(leads({ WA: 'show_for_it' }, att('WA', 'leadTiming')))) assert.equal(set.size, 1);
  /* Showing for the ball she never runs away from it (the ball is behind her), and the duel says so. */
  for (let i = 0; i < 50; i++) { const d = duelOf(rng, { ...S, attack: att('WA', 'leadTiming'), ins: { WA: 'show_for_it' } }, 'WA', 3); assert.notEqual(d.lead, 'forward'); assert.equal(d.shows, true); }
  assert.ok(Object.values(leads({}, lost(h.onCourt, 'WA', 'leadTiming'))).some((set) => set.size > 1));
  for (let i = 0; i < 200; i++) {
    /* Work the circle: never the body battle. */
    const w = duelOf(rng, { ...S, ball: 3, attack: att('GS', 'circleWork'), ins: { GS: 'work_the_circle' } }, 'GS', 4);
    if (w.stance === 'goal' || w.stance === 'front') assert.notEqual(w.contest, 'body');
  }
});

/* The review of December 2026 removed thirteen instructions. None may come
   back by accident, and nothing in the chain may still ask for one. */
test('removed instructions are gone, and switching is the defence\'s own understanding', async () => {
  const { INSTRUCTIONS } = await import('../src/content.js');
  const { INS_EFFECT, K } = await import('../src/chain.js');
  const gone = ['turn_and_go_back', 'organise_the_cover', 'turn_and_find', 'box_out', 'take_it_high', 'take_the_call',
    'switch_call', 'trade_early', 'clear_early', 'time_your_lead', 'double_lead', 'hold_the_front', 'read_the_feeder', 'watch_the_gap',
    'wait_for_the_better_ball', 'throw_it_early', 'look_up_first', 'front_her', 'cover_across', 'hold_width', 'give_her_room'];
  for (const k of gone) { assert.equal(INSTRUCTIONS[k], undefined, k); assert.equal(INS_EFFECT[k], undefined, k); }
  for (const k of Object.keys(INSTRUCTIONS)) assert.ok(INS_EFFECT[k], `${k} says what it does`);
  for (const k of ['INS_BOX', 'INS_SWITCH', 'INS_DECOY', 'INS_TIMING_W', 'WAIT_CLOSE', 'EARLY_GO', 'HURRY_WILD', 'HURRY_Q', 'DOUBLE_SEP', 'DOUBLE_LEAVE', 'WIDE_PULL', 'WIDE_WILD', 'WIDE_CLOSE', 'ROOM_SPACE', 'ROOM_LANE']) assert.equal(K[k], undefined, k);
  assert.ok(K.SWITCH_READ > 0);
});

test('a brief without the ball moves her: go only on the break', () => {
  const S = (offA, extra = {}) => ({ ball: 1, atkEmphasis: null, offA, counter: false, passes: 0, ...extra });
  const plain = placeOf(S({}), 'WA');
  assert.equal(placeOf(S({ WA: { key: 'go_at_once' } }), 'WA'), plain, 'defends in her usual place');
  assert.equal(placeOf(S({ WA: { key: 'go_at_once' } }, { counter: true }), 'WA'), plain + 1, 'gone on the break');
  assert.equal(placeOf(S({ WA: { key: 'go_at_once' } }, { counter: true, passes: K.BREAK_PASSES }), 'WA'), plain, 'the break is over');
});

test('forcing wide is a habit of the skilled marker, and "force her onto her weak side" turns it off', async () => {
  const { duelOf } = await import('../src/chain.js');
  const tier = (t) => ({ player: { understanding: { denyFront: t }, hidden: {} }, fatigue: 0 });
  assert.equal(channelOf(tier(1)), 0);
  assert.ok(channelOf(tier(2)) > 0 && channelOf(tier(2)) < channelOf(tier(3)));
  assert.equal(channelOf(tier(3)), 1);
  const h = squad(11, 11, 'H'), a = squad(12, 11, 'A');
  const skilled = { ...a.onCourt, WD: { ...a.onCourt.WD, player: { ...a.onCourt.WD.player, understanding: { ...a.onCourt.WD.player.understanding, denyFront: 3 } } } };
  const S = { attack: h.onCourt, defence: skilled, ball: 2, situation: null, clock: 1, ins: {}, defIns: {} };
  const rng = mulberry32(4);
  let chans = 0;
  for (let i = 0; i < 100; i++) {
    if (duelOf(rng, S, 'WA', 3).channel) chans++;
    assert.equal(duelOf(rng, { ...S, defIns: { WD: 'force_her_weak_side' } }, 'WA', 3).channel, null);
  }
  assert.equal(chans, 100);
});

/* The contest for a missed shot, on its own: identical players in the circle,
   the same distance from the post, unless a case says otherwise. */
const upFor = (over = {}, cells = {}) => {
  const pl = (bib) => {
    const { heightCm = 178, rebounding = 11 } = over[bib] || {};
    const a = squad(3, 11).onCourt[bib];
    return { ...a, fatigue: 0, player: { ...a.player, heightCm, attr: { ...a.player.attr, rebounding }, hidden: { ...a.player.hidden, temperament: 'steady' }, aptitude: undefined, naturalPos: bib } };
  };
  const at = (b) => cells[b] || [10, 2];
  return {
    attack: { GS: pl('GS'), GA: pl('GA') }, defence: { GK: pl('GK'), GD: pl('GD') },
    situation: { margin: 0, gap: 0, quarter: 1 },
    grid: { atk: { GS: at('GS'), GA: at('GA') }, def: { GK: at('GK'), GD: at('GD') } },
  };
};
test('a rebound is a contest: height, rebounding and closeness to the post each help whoever has them', (t) => {
  K.GEO = 1;   // where they stand is read from the court
  t.after(() => { K.GEO = 0; });
  const even = reboundOdds(upFor()).pBack;
  assert.ok(Math.abs(even - K.PUTBACK_BASE) < 0.01, `between equals, the base rate: ${even}`);
  for (const b of ['GS', 'GA']) {
    assert.ok(reboundOdds(upFor({ [b]: { heightCm: 190 } })).pBack > even + 0.01, `a taller ${b}`);
    assert.ok(reboundOdds(upFor({ [b]: { rebounding: 17 } })).pBack > even + 0.01, `a ${b} who rebounds better`);
    assert.ok(reboundOdds(upFor({}, { [b]: [9, 0] })).pBack < even - 0.01, `a ${b} far from the post`);
  }
  for (const b of ['GK', 'GD']) {
    assert.ok(reboundOdds(upFor({ [b]: { heightCm: 190 } })).pBack < even - 0.01, `a taller ${b}`);
    assert.ok(reboundOdds(upFor({ [b]: { rebounding: 17 } })).pBack < even - 0.01, `a ${b} who rebounds better`);
    assert.ok(reboundOdds(upFor({}, { [b]: [9, 0] })).pBack > even + 0.01, `a ${b} far from the post`);
  }
  assert.ok(reboundOdds(upFor(), 0.9).pBack < even, 'boxing out keeps the attack off it');
  // Whoever is nearer has the bigger claim of the pair.
  const { atk } = reboundOdds(upFor({}, { GA: [9, 0] }));
  assert.ok(atk[0][1] > atk[1][1]);
});
