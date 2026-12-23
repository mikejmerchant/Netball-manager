/* Zone report: how a defensive system shapes the attack, on the court.
   [ZSET=KEY=VALUE,...] node tools/zone-report.mjs [possessions per cell] [attack profile] [--no-header] [--defence=name]

   Each cell is one defence system against one attack profile, the same
   squads and seeds throughout. Starts: a third each of centre passes,
   midcourt turnovers and rebounds in the attack's defensive third.

   Measures (per scan, pass or possession as named):
     fwd on     forward options on at a scan (her race won), of the forward
                options there were: 1 - this is "forward options denied"
     mid on     the same for options leading to the middle three channels
     back       passes that go backward (to a lower row)
     wide       passes caught on a sideline channel
     trap       passes into a zone's trap (the pass it showed)
     int/100    interceptions (tips, lanes, contested catches) per 100 passes
     held       held balls per 100 possessions
     long       passes over three or more rows (the clearing ball)
     circle     possessions that reached the circle
     goals      goals per possession */
import { resolveChain, K } from '../src/chain.js';
import { ZONE } from '../src/court-grid.js';
import { mulberry32 } from '../src/content.js';
import { squad, PLAYS } from '../src/chain-fixtures.js';

K.GEO = 1;
const N = +(process.argv[2] || 600);
const STARTS = [{ type: 'centre' }, { type: 'turnover', band: 2, carrier: 'C' }, { type: 'rebound', band: 0, carrier: 'GK' }];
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
const DEFENCES = {
  'one on one': { style: 'oneOnOne' },
  hybrid: { style: 'zone', zone: { CIRCLE: 0 } },
  'full zone': { style: 'zone', zone: { CIRCLE: 1 } },
};
const row = (q) => Math.floor(q[0] / 2.54);
const ch = (q) => Math.floor(q[1] / 3.05);

function cell(attack, defence) {
  const saved = { ...ZONE };
  Object.assign(ZONE, defence.zone || {});
  /* ZSET=KEY=VALUE,... overrides the zone's switches (experiments). */
  for (const kv of (process.env.ZSET || '').split(',').filter(Boolean)) { const [k, v] = kv.split('='); ZONE[k] = +v; }
  const m = { poss: 0, goals: 0, circle: 0, held: 0, passes: 0, ints: 0, back: 0, wide: 0, trap: 0, long: 0, fwd: 0, fwdOn: 0, mid: 0, midOn: 0 };
  const per = Math.ceil(N / 6);
  for (let k = 0; k < 6; k++) {
    const rng = mulberry32(900 + k);
    const at = ATTACKS[attack](squad(700 + k, 17).onCourt), de = squad(800 + k, 17).onCourt;
    for (let i = 0; i < per; i++) {
      const p = resolveChain(rng, { attack: at, defence: de, repertoire: PLAYS, familiarity: 0.55, understanding: {}, sharpness: {}, defUnderstanding: {}, court: true, defPlan: { defenceStyle: defence.style } }, STARTS[i % 3]);
      m.poss++;
      if (p.outcome === 'goal') m.goals++;
      if (p.turnoverKind === 'held_ball' || p.chain.at(-1)?.to === 'HELD_BALL') m.held++;
      if (p.chain.some((t) => t.to === 'FEED' || t.to === 'CIRCLE')) m.circle++;
      let scan = null;
      for (const t of p.chain) {
        if (/_SCAN$/.test(t.to) && t.candidates && t.court) {
          scan = t;
          const r0 = row(t.court.ball);
          for (const c of t.candidates) {
            if (!c.race?.at) continue;
            if (c.race.at[0] > r0) { m.fwd++; if (c.race.first > 0) m.fwdOn++; }
            if (c.race.at[1] >= 1 && c.race.at[1] <= 3) { m.mid++; if (c.race.first > 0) m.midOn++; }
          }
        }
        if ((t.to === 'RELEASE' || t.to === 'FEED') && t.receiver) {
          m.passes++;
          if (t.trap) m.trap++;
          const tgt = scan?.candidates?.find((c) => c.bib === t.receiver)?.race?.at;
          if (tgt && t.court) {
            const r0 = row(t.court.ball);
            if (tgt[0] < r0) m.back++;
            if (tgt[1] === 0 || tgt[1] === 4) m.wide++;
            if (Math.abs(tgt[0] - r0) >= 3) m.long++;
          }
        }
      }
      if (p.outcome === 'turnover' && p.turnoverKind === 'intercept') m.ints++;
    }
  }
  Object.assign(ZONE, saved);
  return m;
}

const pct = (a, b) => (b ? (100 * a / b).toFixed(1) : '-').padStart(6);
const only = process.argv[3] && !process.argv[3].startsWith('--') ? process.argv[3] : null;
if (!process.argv.includes('--no-header')) console.log(`${'attack'.padEnd(15)} ${'defence'.padEnd(10)}   fwd on  mid on    back    wide    trap int/100   held    long  circle   goals`);
for (const attack of Object.keys(ATTACKS).filter((a) => !only || a === only)) {
  const dOnly = process.argv.find((a) => a.startsWith('--defence='))?.slice(10);
  for (const defence of Object.keys(DEFENCES).filter((d) => !dOnly || d === dOnly)) {
    const m = cell(attack, DEFENCES[defence]);
    console.log(`${attack.padEnd(15)} ${defence.padEnd(10)} ${pct(m.fwdOn, m.fwd)}  ${pct(m.midOn, m.mid)}  ${pct(m.back, m.passes)}  ${pct(m.wide, m.passes)}  ${pct(m.trap, m.passes)}  ${pct(m.ints, m.passes)}  ${pct(m.held, m.poss)}  ${pct(m.long, m.passes)}  ${pct(m.circle, m.poss)}  ${pct(m.goals, m.poss)}`);
  }
}
