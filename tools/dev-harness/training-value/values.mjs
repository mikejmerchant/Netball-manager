/* Match value of each training currency, by paired-seed perturbation.
   Usage: node values.mjs <shard> <nshards> <reps> > out.<shard>.jsonl  (see README.md) */
import * as E from '../../../src/engine.js';

const [shard, nshards, reps] = process.argv.slice(2).map(Number);
const COND = 75;
const leagues = [101, 202, 303].map((s) => {
  const L = E.makeLeague(s);
  for (const c of L.clubs) for (const p of c.team.players) c.avail[p.id].condition = COND;
  return L;
});
const games = [];
for (const L of leagues) for (let i = 0; i < L.clubs.length; i++) for (let j = 0; j < L.clubs.length; j++) if (i !== j)
  for (let r = 0; r < reps; r++) games.push({ L, i, j, seed: (i * 131 + j * 17 + r * 7919 + L.clubs.length) >>> 0 });

const lineupOf = new Map();
const lu = (club) => { if (!lineupOf.has(club.id + club.name)) lineupOf.set(club.id + club.name, E.aiLineup(club.team, club.avail, null)); return lineupOf.get(club.id + club.name); };

const gd = (m) => m.score.home - m.score.away;
function run(task) {
  let sum = 0, sum2 = 0, n = 0, dsum = 0;
  for (const g of games) {
    const home0 = g.L.clubs[g.i], away = g.L.clubs[g.j];
    const base = structuredClone(home0);
    const pert = structuredClone(home0);
    const d = task.apply(pert, lu(home0));
    if (!d) continue;
    const play = (h) => E.playAIMatch(h, structuredClone(away), g.seed);
    const x = gd(play(pert)) - gd(play(base));
    sum += x; sum2 += x * x; n++; dsum += d;
  }
  const mean = sum / n, se = Math.sqrt((sum2 / n - mean * mean) / n);
  return { id: task.id, n, meanGD: +mean.toFixed(4), se: +se.toFixed(4), avgDelta: +(dsum / n).toFixed(4), perUnit: +(mean / (dsum / n)).toFixed(4) };
}

const tasks = [];
const ATTRS = ['shooting', 'leading', 'holding', 'driving', 'accuracy', 'vision', 'feed', 'marking', 'intercepting', 'rebounding', 'speed', 'stamina'];
const player = (club, lineup, pos) => club.team.players.find((p) => p.id === lineup[pos]);
for (const pos of E.POS_ORDER) for (const a of ATTRS) tasks.push({ id: `attr:${pos}:${a}`, apply: (c, l) => {
  const p = player(c, l, pos); if (!p) return 0; const was = p.attr[a]; p.attr[a] = Math.min(20, was + 2); return p.attr[a] - was; } });
/* Understanding: +1 tier on every starter (the engine averages over a unit), delta = change in tierFactor mean over the starters who count */
for (const k of E.UNDERSTANDING_KEYS) tasks.push({ id: `und:${k}`, apply: (c, l) => {
  let d = 0, n = 0;
  for (const pos of E.POS_ORDER) { const p = player(c, l, pos); if (!p) continue; const t = p.understanding[k] ?? 0;
    const nt = Math.min(3, t + 1); d += E.tierFactor(nt) - E.tierFactor(t); n++; p.understanding[k] = nt; }
  return d / n; } });   // per unit of mean tierFactor across all seven (unit subsets handled later)
for (const pos of E.POS_ORDER) for (const l of Object.keys(E.LAPSES)) tasks.push({ id: `lapse:${pos}:${l}`, apply: (c, lu_) => {
  const p = player(c, lu_, pos); if (!p) return 0;
  if (p.lapses.includes(l)) { p.lapses = p.lapses.filter((x) => x !== l); return -1; }
  p.lapses = [...p.lapses, l]; return 1; } });
for (const f0 of [30, 50, 62, 76, 92]) tasks.push({ id: `fam:${f0}`, apply: (c) => {
  const k = E.tacticsKey(c.tactics || E.DEFAULT_TACTICS); c.familiarity = { [k]: f0 + 16 }; return 16; },
  setupBoth: f0 });
tasks.push({ id: 'cond:-14', apply: (c) => { for (const p of c.team.players) c.avail[p.id].condition = COND - 14; return 14; } });
for (let t = 0; t < tasks.length; t++) {
  if (t % nshards !== shard) continue;
  const task = tasks[t];
  if (task.setupBoth !== undefined) {
    // baseline familiarity f0 for both copies: wrap apply
    /* Both copies start at familiarity f0: set it on every source club. */
    const f0 = task.setupBoth;
    for (const L of leagues) for (const c of L.clubs) { c._fam = c.familiarity; c.familiarity = { [E.tacticsKey(c.tactics || E.DEFAULT_TACTICS)]: f0 }; }
    console.log(JSON.stringify(run(task)));
    for (const L of leagues) for (const c of L.clubs) c.familiarity = c._fam;
    continue;
  }
  console.log(JSON.stringify(run(task)));
}
