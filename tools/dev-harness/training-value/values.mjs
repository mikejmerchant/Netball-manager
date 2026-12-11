/* Match value of each training currency, by paired-seed perturbation.
   Usage: node values.mjs <shard> <nshards> <reps> [id-regex] > out.<shard>.jsonl  (see README.md) */
import * as E from '../../../src/engine.js';
import { createMatch, applyLineup, tick, aiBriefsFor } from '../../../src/emulate-match.js';

const [shard, nshards, reps] = process.argv.slice(2, 5).map(Number);
const only = process.argv[5] ? new RegExp(process.argv[5]) : null;   // e.g. '^und:' to rerun just those
const COND = 75;
const leagues = [101, 202, 303].map((s) => {
  const L = E.makeLeague(s);
  for (const c of L.clubs) for (const p of c.team.players) c.avail[p.id].condition = COND;
  return L;
});
const games = [];
for (const L of leagues) for (let i = 0; i < L.clubs.length; i++) for (let j = 0; j < L.clubs.length; j++) if (i !== j)
  for (let r = 0; r < reps; r++) games.push({ L, i, j, seed: (i * 131 + j * 17 + r * 7919 + L.clubs.length) >>> 0 });

/* Keyed by the club object: names and ids repeat across leagues. */
const lineupOf = new WeakMap();
const lu = (club) => { if (!lineupOf.has(club)) lineupOf.set(club, E.aiLineup(club.team, club.avail, null)); return lineupOf.get(club); };

const gd = (m) => m.score.home - m.score.away;
/* The home side plays the lineup it would have picked BEFORE the change, all
   match. playAIMatch re-picks it, and a girl made better at leading would be
   moved from WA to GA in place of a better shooter, so the figure measured
   the reshuffle rather than the skill. A manager picks her own lineup.
   Otherwise as playAIMatch: AI briefs, every set play at the plan's
   familiarity. */
const PLAYS = Object.keys(E.TACTICS).filter((k) => E.TACTICS[k].scope === 'play');
function playFixed(home, away, seed, lineup) {
  const plan = home.tactics || E.DEFAULT_TACTICS;
  const level = Math.round(Math.min(100, Math.max(0, E.familiarityOf(home.familiarity, plan))));
  const briefs = aiBriefsFor(home.team, lineup, seed >>> 0);
  const m = createMatch(home.team, away.team, plan, seed, lineup, briefs, away.avail, {
    headless: true, managedVenue: 'home', managedAvail: home.avail,
    managedFamiliarity: home.familiarity, opponentFamiliarity: away.familiarity,
    opponentTactics: away.tactics || E.DEFAULT_TACTICS, opponentPlaybook: null,
    playbook: { plays: PLAYS, team: [], player: {}, sharpness: Object.fromEntries(PLAYS.map((k) => [k, level])) },
  });
  let g = 0;
  while (!m.finished && g++ < 1e6) { if (m.awaitingLineup) applyLineup(m, lineup, briefs); else tick(m); }
  return m;
}
function run(task) {
  let sum = 0, sum2 = 0, n = 0, dsum = 0;
  for (const g of games) {
    const home0 = g.L.clubs[g.i], away = g.L.clubs[g.j];
    const base = structuredClone(home0);
    const pert = structuredClone(home0);
    const d = task.apply(pert, lu(home0));
    if (!d) continue;
    const play = (h) => playFixed(h, structuredClone(away), g.seed, lu(home0));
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
/* Understanding: +1 tier on every starter the engine reads the concept from
   (CONCEPT_UNIT in emulate-match.js); delta = change in that unit's mean tier
   factor, the number the engine uses. */
const UNIT = { denyFront: ['GK', 'GD', 'WD'], helpCover: ['GK', 'GD', 'WD', 'C'], reboundBox: ['GK', 'GD'],
  switching: ['GK', 'GD', 'WD', 'C'], circleWork: ['GS', 'GA'], leadTiming: ['GS', 'GA', 'WA', 'C'] };
for (const k of E.UNDERSTANDING_KEYS) tasks.push({ id: `und:${k}`, apply: (c, l) => {
  let d = 0; const unit = UNIT[k] || E.POS_ORDER;
  for (const pos of unit) { const p = player(c, l, pos); if (!p) continue; const t = p.understanding[k] ?? 0;
    const nt = Math.min(3, t + 1); d += E.tierFactor(nt) - E.tierFactor(t); p.understanding[k] = nt; }
  return d / unit.length; } });
for (const pos of E.POS_ORDER) for (const l of Object.keys(E.LAPSES)) tasks.push({ id: `lapse:${pos}:${l}`, apply: (c, lu_) => {
  const p = player(c, lu_, pos); if (!p) return 0;
  if (p.lapses.includes(l)) { p.lapses = p.lapses.filter((x) => x !== l); return -1; }
  p.lapses = [...p.lapses, l]; return 1; } });
for (const f0 of [30, 50, 62, 76, 92]) tasks.push({ id: `fam:${f0}`, apply: (c) => {
  const k = E.tacticsKey(c.tactics || E.DEFAULT_TACTICS); c.familiarity = { [k]: f0 + 16 }; return 16; },
  setupBoth: f0 });
/* What a conditioning session takes off her before Saturday. */
const CC = E.TRAINING.conditioning.condCost;
tasks.push({ id: `cond:-${CC}`, apply: (c) => { for (const p of c.team.players) c.avail[p.id].condition = COND - CC; return CC; } });
for (let t = 0; t < tasks.length; t++) {
  if (t % nshards !== shard) continue;
  const task = tasks[t];
  if (only && !only.test(task.id)) continue;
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
