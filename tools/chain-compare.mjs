/* Compare the pass-chain prototype (src/chain.js) with the live possession
   model (src/emulate.js) on the same generated squads.

     node tools/chain-compare.mjs [matches=300] [seed=1]

   Prints the calibration targets side by side: goals, shots, shooting
   accuracy, turnovers and their kinds, passes and seconds per possession,
   and how the result moves with strength and drilling. */
import { mulberry32 } from '../src/content.js';
import { playMatch } from '../src/emulate.js';
import { playChainMatch } from '../src/chain.js';
import { squad, cfgFor, drillOpts } from '../src/chain-fixtures.js';

const N = +(process.argv[2] || 300);
const SEED = +(process.argv[3] || 1);

function run(label, mk) {
  const acc = { emu: [], chain: [] };
  for (let i = 0; i < N; i++) {
    const { cfg } = mk(i);
    const e = playMatch({ ...cfg, seed: SEED * 7919 + i });
    const c = playChainMatch(cfg, mulberry32(SEED * 104729 + i));
    acc.emu.push(e); acc.chain.push(c);
  }
  const sum = (list, f) => list.reduce((s, m) => s + f(m), 0) / list.length;
  const row = (name, f, fmt = (x) => x.toFixed(1)) => console.log(
    `  ${name.padEnd(28)} ${fmt(sum(acc.emu, f)).padStart(8)} ${fmt(sum(acc.chain, f)).padStart(8)}`);
  console.log(`\n${label}  (${N} matches)          emulate    chain`);
  row('goals / match', (m) => m.score.home + m.score.away);
  row('home margin', (m) => m.score.home - m.score.away);
  row('shots / side', (m) => (m.stats.home.shots + m.stats.away.shots) / 2);
  row('shooting %', (m) => 100 * (m.stats.home.goals + m.stats.away.goals) / Math.max(1, m.stats.home.shots + m.stats.away.shots));
  row('turnovers / side', (m) => (m.stats.home.turnovers + m.stats.away.turnovers) / 2);
  const kinds = {};
  for (const m of acc.chain) for (const p of m.possessions) if (p.turnoverKind) kinds[p.turnoverKind] = (kinds[p.turnoverKind] || 0) + 1;
  const tot = Object.values(kinds).reduce((s, v) => s + v, 0) || 1;
  console.log(`  chain turnover kinds         ${Object.entries(kinds).map(([k, v]) => `${k} ${(100 * v / tot).toFixed(0)}%`).join(', ')}`);
  const ps = acc.chain.flatMap((m) => m.possessions);
  console.log(`  chain passes / possession    ${(ps.reduce((s, p) => s + p.passes, 0) / ps.length).toFixed(2)}`);
  console.log(`  chain seconds / possession   ${(ps.reduce((s, p) => s + p.seconds, 0) / ps.length).toFixed(1)}`);
  const held = ps.flatMap((p) => p.chain.filter((t) => (t.to.endsWith('_CHOOSE') || t.to === 'CIRCLE') && t.decision !== 'hold')).length;
  const holds = ps.flatMap((p) => p.chain.filter((t) => t.to.endsWith('_HOLD'))).length;
  console.log(`  chain holds per release      ${(holds / Math.max(1, held)).toFixed(2)}`);
}

const team = (seed, str) => squad(seed, str);

run('EVEN, strength 11', (i) => ({ cfg: cfgFor(team(1000 + i, 11), team(5000 + i, 11)) }));
run('STRONGER HOME, 13 v 9', (i) => ({ cfg: cfgFor(team(1000 + i, 13), team(5000 + i, 9)) }));
run('DRILLING, home drilled 90 v raw 10', (i) => ({ cfg: cfgFor(team(1000 + i, 11), team(5000 + i, 11), drillOpts('drilled', 'raw')) }));

/* The drilling ladder: home margin only, the chain alone, with a full
   playbook (set plays, habits, team tactics). Drilled = sharpness 90 and
   familiarity 0.9, average 55 and 0.55, raw 10 and 0.1. */
function ladder(label, mk) {
  let m = 0;
  for (let i = 0; i < N; i++) {
    const c = playChainMatch(mk(i), mulberry32(SEED * 104729 + i));
    m += c.score.home - c.score.away;
  }
  console.log(`  ${label.padEnd(44)} ${(m / N).toFixed(1).padStart(6)}`);
}
console.log(`\nDRILLING LADDER (chain, ${N} matches)              home margin`);
const even = (h, a, x) => (i) => cfgFor(team(1000 + i, 11), team(5000 + i, 11), drillOpts(h, a, x));
ladder('drilled v raw', even('drilled', 'raw'));
ladder('drilled v average', even('drilled', 'average'));
ladder('average v raw', even('average', 'raw'));
ladder('familiarity only: 0.9 v 0.1 (sharpness 55)', even('average', 'average', { homeFam: 0.9, awayFam: 0.1 }));
ladder('sharpness only: 90 v 10 (familiarity 0.55)', even('average', 'average', { homeSharp: 90, awaySharp: 10 }));
ladder('drilled 11 v raw 13 (target: about even)', (i) => cfgFor(team(1000 + i, 11), team(5000 + i, 13), drillOpts('drilled', 'raw')));
