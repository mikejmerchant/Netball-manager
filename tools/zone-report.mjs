/* Zone report: a zone against one on one, on the court, possession for
   possession.

     node tools/zone-report.mjs [possessions per system] [--attack=name] [--json]

   The same possessions are played against each system: the same squads,
   the same start and the same seed, one seed a possession (paired). Every
   figure is a rate with its denominator named, and comes with a 95%
   interval; the difference between the systems has the interval of the
   paired difference (each possession's contribution to the rate under one
   system less the same possession's under the other), so what the two
   runs share cancels.

   Starts: a third each of centre passes, turnovers in the middle of the
   court and rebounds in the attack's defensive third. Six pairings of
   squads. Default 1800 possessions a system: fewer decide nothing.

   A LOOK is the carrier, outside the circle, weighing her options (a SCAN
   in the trace). A PASS is a ball thrown, a feed into the circle included.
   An option or a pass is OPEN, CONTESTED or DENIED by the race for it
   (zone.js classify): a label on the race, nothing the engine uses.

   PROGRESSION
     central / left / right forward options available
                    looks with an OPEN option up the court caught in that
                    channel                                   ÷ looks
     forward / backward / lateral pass frequency
                    passes by the rows from thrower to target ÷ passes
   DEFENSIVE PRESSURE
     ball carrier pressure rate
                    looks with a defender where the carrier stands ÷ looks
     contested catch rate
                    passes that reach the receiver with a defender in the
                    race for the catch (not clear of her)      ÷ passes that reach the receiver
     clean catch rate
                    passes caught clear of every defender      ÷ passes
     passing lane interception rate
                    passes tipped at the throw or taken on the way ÷ passes
     catch turnover rate
                    passes lost at the catch (taken or spilled) ÷ passes that reach the receiver
   TACTICAL EFFECTIVENESS
     successful switch frequency
                    passes caught on the other side of the court from the
                    side the ball was last on                  ÷ possessions
     switch completion
                    the same                                   ÷ such passes thrown
     circle feed attempts
                    passes thrown into the circle              ÷ possessions
     circle feed completion rate
                    of those, caught                           ÷ passes thrown into the circle
     circle entry   possessions with the ball caught in the circle ÷ possessions
     time to circle entry
                    seconds from the start to that catch       ÷ possessions that get there
     goals conceded per possession
                    goals                                      ÷ possessions

   Then the same by where the ball is (the ten areas of zone.js) for both
   systems, and for the zone by its state: the state the carrier looks at,
   and the state a pass is in the air under. */
import { resolveChain, K } from '../src/chain.js';
import { mulberry32 } from '../src/content.js';
import { squad, PLAYS } from '../src/chain-fixtures.js';
import { AREAS, CIRCLE, STATES, CLASS, areaIndex, sideOf, classify } from '../src/zone.js';

K.GEO = 1;
const args = process.argv.slice(2);
const flag = (name) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const N = +(args.find((a) => /^\d+$/.test(a)) || 1800);
const STARTS = [{ type: 'centre' }, { type: 'turnover', band: 2, carrier: 'C' }, { type: 'rebound', band: 0, carrier: 'GK' }];
const PAIRINGS = 6;
const OUTFIELD = (b) => b !== 'GK' && b !== 'GS';
const SHOOTERS = (b) => b === 'GS' || b === 'GA';
const tweak = (oc, which, mods) => Object.fromEntries(Object.entries(oc).map(([b, o]) => [b, which(b)
  ? { ...o, player: { ...o.player, attr: Object.fromEntries(Object.entries(o.player.attr).map(([k, v]) => [k, v + (mods[k] || 0)])) } } : o]));
const ATTACKS = {
  base: (oc) => oc,
  'strong passing': (oc) => tweak(oc, () => true, { vision: 4, decisions: 4, accuracy: 4, feed: 4 }),
  'weak passing': (oc) => tweak(oc, () => true, { vision: -4, decisions: -4, accuracy: -4, feed: -4 }),
  'good movement': (oc) => tweak(oc, OUTFIELD, { speed: 4, leading: 4, driving: 4 }),
  'poor movement': (oc) => tweak(oc, OUTFIELD, { speed: -4, leading: -4, driving: -4 }),
  'strong circle': (oc) => tweak(oc, SHOOTERS, { shooting: 4, holding: 4, leading: 4 }),
};
const attackName = flag('attack') || 'base';
if (!ATTACKS[attackName]) { console.error(`attack: one of ${Object.keys(ATTACKS).join(', ')}`); process.exit(1); }

const same = (a, b) => a[0] === b[0] && a[1] === b[1];
const CHANNEL = { '-1': 'L', 0: 'C', 1: 'R' };
const LANE_LOSS = new Set(['TIPPED', 'PRESSED', 'LANE_INT']), CATCH_LOSS = new Set(['CONTESTED', 'DROPPED']);
const FEED_HOW = { 'tipped by the feeder\'s marker': 'lane', 'picked off in the circle': 'lane', 'picked off on the way in': 'lane', astray: 'wayward', contested: 'catch', dropped: 'catch', stepped: 'caught' };
/* How a pass thrown at step `i` of the chain ended. */
function fateOf(chain, i) {
  for (let j = i + 1; j < chain.length; j++) {
    const to = chain[j].to;
    if (LANE_LOSS.has(to)) return 'lane';
    if (to === 'WAYWARD') return 'wayward';
    if (CATCH_LOSS.has(to)) return 'catch';
    if (to === 'FEED_LOST') return FEED_HOW[chain[j].how] || 'catch';
    if (to === 'CAUGHT' || to === 'CIRCLE' || to === 'PENALTY') return 'caught';
  }
  return 'caught';
}

/* One possession's counts: overall, and again under each stratum it falls
   in (`area:<where the ball is>`, `state:<the zone's state>`). */
function tally(p) {
  const c = { poss: 1, goal: p.outcome === 'goal' ? 1 : 0 };
  const add = (strata, key, n = 1) => { for (const s of strata) { const k = s ? `${s}/${key}` : key; c[k] = (c[k] || 0) + n; } };
  let look = null, strata = [''], side = 0;
  p.chain.forEach((t, i) => {
    const cells = t.court?.cells;
    if (cells && t.candidates) {
      const ball = cells.atk[t.carrier];
      look = { t, ball };
      strata = ['', `area:${AREAS[areaIndex(ball)]}`];
      if (t.court.zone) strata.push(`state:${t.court.zone.state}`);
      if (sideOf(ball)) side = sideOf(ball);
      if (/_SCAN$/.test(t.to)) {
        add(strata, 'looks');
        if (Object.values(cells.def).some((q) => same(q, ball))) add(strata, 'pressed');
        const open = {};
        for (const cd of t.candidates) {
          if (!cd.race?.at) continue;
          const cls = classify(Math.min(Infinity, ...Object.values(cd.race.lanes || {})), cd.race.sep, K.GEO_SIGMA);
          add(strata, 'options'); add(strata, `opt${cls}`);
          if (cls === 'OPEN' && cd.race.at[0] > ball[0]) open[CHANNEL[sideOf(cd.race.at)]] = 1;
        }
        for (const ch of Object.keys(open)) add(strata, `fwd${ch}`);
        if (Object.keys(open).length) add(strata, 'fwdAny');
      }
    }
    if (cells && !c.entered && (t.to === 'CAUGHT' || t.to === 'CIRCLE') && cells.atk[t.carrier] && areaIndex(cells.atk[t.carrier]) === CIRCLE) { c.entered = 1; c.entryT = t.t; }
    if ((t.to === 'RELEASE' || t.to === 'CLEAR' || t.to === 'FEED') && t.receiver && look) {
      const race = look.t.candidates.find((x) => x.bib === t.receiver)?.race;
      const to = race?.at;
      if (!to) return;
      const fate = fateOf(p.chain, i);
      /* Also under the state the zone is in while the ball is in the air
         (the release has moved it: PROTECT_PROGRESSION and SWITCH_RESPONSE
         last from a throw to its catch). */
      const ps = t.court?.zone ? [...strata, `air:${t.court.zone.state}`] : strata;
      add(ps, 'passes');
      add(ps, to[0] > look.ball[0] ? 'fwd' : to[0] < look.ball[0] ? 'back' : 'lat');
      if (fate === 'lane') add(ps, 'laneLost');
      if (fate === 'wayward') add(ps, 'wayward');
      const clear = race.sep > CLASS.CLEAR * K.GEO_SIGMA;
      if (fate === 'catch' || fate === 'caught') { add(ps, 'reach'); if (!clear) add(ps, 'contested'); }
      if (fate === 'catch') add(ps, 'catchLost');
      if (fate === 'caught') { add(ps, 'caught'); if (clear) add(ps, 'clean'); }
      const ts = sideOf(to);
      if (ts && side && ts === -side) { add(ps, 'switchTry'); if (fate === 'caught') add(ps, 'switchDone'); }
      if (areaIndex(to) === CIRCLE || t.to === 'FEED') { add(ps, 'feedTry'); if (fate === 'caught') add(ps, 'feedDone'); }
    }
  });
  return c;
}

function play(style) {
  const out = [];
  const per = Math.ceil(N / PAIRINGS);
  for (let k = 0; k < PAIRINGS; k++) {
    const at = ATTACKS[attackName](squad(700 + k, 17).onCourt), de = squad(800 + k, 17).onCourt;
    for (let i = 0; i < per; i++) {
      /* One seed a possession, the same under either system. */
      const rng = mulberry32(1000003 * (k + 1) + i);
      out.push(tally(resolveChain(rng, { attack: at, defence: de, repertoire: PLAYS, familiarity: 0.55, understanding: {}, sharpness: {}, defUnderstanding: {}, court: true, defPlan: { defenceStyle: style } }, STARTS[i % 3])));
    }
  }
  return out;
}

/* A rate over possessions: the sum of `num` over the sum of `den`, and each
   possession's contribution to it (the ratio's linearisation), from which
   its interval and a paired difference's interval come. */
function rate(rows, num, den) {
  let sn = 0, sd = 0;
  for (const r of rows) { sn += r[num] || 0; sd += r[den] || 0; }
  if (!sd) return { r: NaN, n: 0, u: null, half: NaN };
  const r = sn / sd, mean = sd / rows.length;
  const u = rows.map((x) => ((x[num] || 0) - r * (x[den] || 0)) / mean);
  return { r, n: sd, u, half: 1.96 * sdOf(u) / Math.sqrt(rows.length) };
}
const total = (rows, key) => rows.reduce((t, r) => t + (r[key] || 0), 0);
function sdOf(v) {
  const m = v.reduce((a, b) => a + b, 0) / v.length;
  return Math.sqrt(v.reduce((a, b) => a + (b - m) * (b - m), 0) / Math.max(1, v.length - 1));
}
function paired(a, b) {
  if (!a.u || !b.u) return { d: NaN, half: NaN };
  const d = a.u.map((x, i) => b.u[i] - x);
  return { d: b.r - a.r, half: 1.96 * sdOf(d) / Math.sqrt(d.length) };
}

const METRICS = [
  ['PROGRESSION'],
  ['central forward options available', 'fwdC', 'looks', '%', 'looks'],
  ['left forward options available', 'fwdL', 'looks', '%', 'looks'],
  ['right forward options available', 'fwdR', 'looks', '%', 'looks'],
  ['forward pass frequency', 'fwd', 'passes', '%', 'passes'],
  ['backward pass frequency', 'back', 'passes', '%', 'passes'],
  ['lateral pass frequency', 'lat', 'passes', '%', 'passes'],
  ['DEFENSIVE PRESSURE'],
  ['ball carrier pressure rate', 'pressed', 'looks', '%', 'looks'],
  ['contested catch rate', 'contested', 'reach', '%', 'passes reaching the receiver'],
  ['clean catch rate', 'clean', 'passes', '%', 'passes'],
  ['passing lane interception rate', 'laneLost', 'passes', '%', 'passes'],
  ['catch turnover rate', 'catchLost', 'reach', '%', 'passes reaching the receiver'],
  ['TACTICAL EFFECTIVENESS'],
  ['successful switch frequency', 'switchDone', 'poss', 'x', 'possessions'],
  ['switch completion', 'switchDone', 'switchTry', '%', 'switches thrown'],
  ['circle feed attempts', 'feedTry', 'poss', 'x', 'possessions'],
  ['circle feed completion rate', 'feedDone', 'feedTry', '%', 'feeds thrown'],
  ['circle entry', 'entered', 'poss', '%', 'possessions'],
  ['time to circle entry', 'entryT', 'entered', 's', 'possessions that get there'],
  ['goals conceded per possession', 'goal', 'poss', '%', 'possessions'],
];
const show = (v, unit, w = 7) => (Number.isFinite(v) ? (unit === '%' ? (100 * v).toFixed(1) : v.toFixed(2)) : '-').padStart(w);
const pm = (x, unit) => `${show(x.r, unit)} ±${show(x.half, unit, 5)}`;
const signed = (v, unit) => (Number.isFinite(v) ? (v >= 0 ? '+' : '') + (unit === '%' ? (100 * v).toFixed(1) : v.toFixed(2)) : '-').padStart(7);

const t0 = Date.now();
const man = play('oneOnOne'), zone = play('zone');
const secs = (Date.now() - t0) / 1000;

if (args.includes('--json')) {
  const out = { possessions: man.length, attack: attackName, metrics: {} };
  for (const [label, num, den, unit] of METRICS) {
    if (!num) continue;
    const a = rate(man, num, den), b = rate(zone, num, den), d = paired(a, b);
    out.metrics[label.replace(/ /g, '_')] = { unit, one_on_one: a.r, zone: b.r, difference: d.d, interval95: d.half, denominator_one_on_one: a.n, denominator_zone: b.n };
  }
  console.log(JSON.stringify(out, null, 1));
  process.exit(0);
}

console.log(`Zone against one on one: ${man.length} possessions a system, paired by seed; attack "${attackName}"; ${(1000 * secs / (2 * man.length)).toFixed(1)} ms a possession.`);
console.log('Rates with 95% intervals; the difference is zone less one on one, with the interval of the paired difference (* clear of zero).\n');
console.log(`${''.padEnd(36)} ${'one on one'.padStart(14)} ${'zone'.padStart(14)}   ${'difference'.padStart(15)}    of (one on one / zone)`);
for (const [label, num, den, unit, of] of METRICS) {
  if (!num) { console.log(`\n${label}`); continue; }
  const a = rate(man, num, den), b = rate(zone, num, den), d = paired(a, b);
  const clear = Number.isFinite(d.d) && Math.abs(d.d) > d.half ? '*' : ' ';
  console.log(`  ${label.padEnd(34)} ${pm(a, unit)} ${pm(b, unit)}   ${signed(d.d, unit)} ±${show(d.half, unit, 5)} ${clear}  ${of} (${Math.round(a.n)} / ${Math.round(b.n)})`);
}

/* By where the ball is. */
const AREA_COLS = [['pressed', 'looks', 'press'], ['fwdAny', 'looks', 'fwd open'], ['optOPEN', 'options', 'opt open'], ['optDENIED', 'options', 'opt denied'], ['fwd', 'passes', 'fwd pass'], ['laneLost', 'passes', 'lane int'], ['contested', 'reach', 'contested'], ['catchLost', 'reach', 'catch t/o']];
console.log('\n\nBY WHERE THE BALL IS (each cell: one on one / zone, %; * the paired difference is clear of zero)');
console.log(`  ${'area'.padEnd(20)} ${'looks'.padStart(11)}  ${AREA_COLS.map((x) => x[2].padStart(13)).join(' ')}`);
for (const area of AREAS) {
  const k = (x) => `area:${area}/${x}`;
  const la = total(man, k('looks')), lb = total(zone, k('looks'));
  if (!la && !lb && !total(man, k('passes')) && !total(zone, k('passes'))) continue;
  const cols = AREA_COLS.map(([num, den]) => {
    const a = rate(man, k(num), k(den)), b = rate(zone, k(num), k(den)), d = paired(a, b);
    return `${show(a.r, '%', 5)}/${show(b.r, '%', 5)}${Number.isFinite(d.d) && Math.abs(d.d) > d.half ? '*' : ' '}`.padStart(13);
  });
  console.log(`  ${area.padEnd(20)} ${`${la}/${lb}`.padStart(11)}  ${cols.join(' ')}`);
}
console.log('  press: looks with a defender on the carrier ÷ looks.  fwd open: looks with an OPEN forward option ÷ looks.');
console.log('  opt open / opt denied: options OPEN / DENIED ÷ options.  fwd pass: forward passes ÷ passes thrown from there.');
console.log('  lane int: passes tipped or taken on the way ÷ passes.  contested, catch t/o: ÷ passes reaching the receiver.');

/* By the zone's state (the state when the carrier looks; PROTECT_PROGRESSION
   and SWITCH_RESPONSE last from a throw to its catch, so a look seldom
   finds them). */
console.log('\n\nBY THE ZONE\'S STATE (zone only, % ± 95%)');
const STATE_COLS = [['pressed', 'looks', 'press'], ['fwdAny', 'looks', 'fwd open'], ['optOPEN', 'options', 'opt open'], ['optCONTESTED', 'options', 'opt contest'], ['optDENIED', 'options', 'opt denied'], ['laneLost', 'passes', 'lane int'], ['contested', 'reach', 'contested'], ['catchLost', 'reach', 'catch t/o']];
console.log(`  ${'state'.padEnd(20)} ${'looks'.padStart(7)} ${'share'.padStart(6)}  ${STATE_COLS.map((x) => x[2].padStart(12)).join(' ')}`);
const allLooks = total(zone, 'looks');
for (const st of STATES) {
  const k = (x) => `state:${st}/${x}`;
  const looks = total(zone, k('looks'));
  if (!looks) { console.log(`  ${st.padEnd(20)} ${'0'.padStart(7)}`); continue; }
  const cols = STATE_COLS.map(([num, den]) => { const a = rate(zone, k(num), k(den)); return `${show(a.r, '%', 5)} ±${show(a.half, '%', 4)}`.padStart(12); });
  console.log(`  ${st.padEnd(20)} ${String(looks).padStart(7)} ${show(looks / allLooks, '%', 6)}  ${cols.join(' ')}`);
}

console.log('\n\nBY THE STATE THE BALL IS IN THE AIR UNDER (zone only: the state after the release, % ± 95%)');
const AIR_COLS = [['fwd', 'passes', 'fwd pass'], ['laneLost', 'passes', 'lane int'], ['contested', 'reach', 'contested'], ['clean', 'passes', 'clean catch'], ['catchLost', 'reach', 'catch t/o']];
console.log(`  ${'state'.padEnd(20)} ${'passes'.padStart(7)} ${'share'.padStart(6)}  ${AIR_COLS.map((x) => x[2].padStart(12)).join(' ')}`);
const allPasses = total(zone, 'passes');
for (const st of STATES) {
  const k = (x) => `air:${st}/${x}`;
  const n = total(zone, k('passes'));
  if (!n) { console.log(`  ${st.padEnd(20)} ${'0'.padStart(7)}`); continue; }
  const cols = AIR_COLS.map(([num, den]) => { const a = rate(zone, k(num), k(den)); return `${show(a.r, '%', 5)} ±${show(a.half, '%', 4)}`.padStart(12); });
  console.log(`  ${st.padEnd(20)} ${String(n).padStart(7)} ${show(n / allPasses, '%', 6)}  ${cols.join(' ')}`);
}
