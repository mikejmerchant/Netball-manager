/* What +2 in each skill, for each bib, is worth on the pass-chain model, by
   paired seeds: the same match with one girl better. The home side keeps its
   lineup. Same method as ../training-value/values.mjs.
   Usage: node cells.mjs <shard> <nshards> <reps> [live] > cells.<shard>.jsonl */
import * as E from '../../../src/engine.js';
import { createMatch, applyLineup, tick, aiBriefsFor } from '../../../src/emulate-match.js';
import { playMatchChain, classic } from './chain.mjs';

const [shard, nshards, reps] = process.argv.slice(2, 5).map(Number);
const model = process.argv[5] === 'live' || process.argv.includes('classic') ? classic : playMatchChain;
const only = process.argv[6] ? new RegExp(process.argv[6]) : null;   // e.g. 'WA:feed|WD:marking'
const leagues = [101, 202, 303].map((s) => { const L = E.makeLeague(s); for (const c of L.clubs) for (const p of c.team.players) c.avail[p.id].condition = 75; return L; });
const games = [];
for (const L of leagues) for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) if (i !== j)
  for (let r = 0; r < reps; r++) games.push({ L, i, j, seed: (i * 131 + j * 17 + r * 7919 + 8) >>> 0 });
const lineupOf = new WeakMap();
const lu = (c) => { if (!lineupOf.has(c)) lineupOf.set(c, E.aiLineup(c.team, c.avail, null)); return lineupOf.get(c); };
const PLAYS = Object.keys(E.TACTICS).filter((k) => E.TACTICS[k].scope === 'play');
function play(home, away, seed, lineup) {
  const plan = home.tactics || E.DEFAULT_TACTICS;
  const level = Math.round(E.familiarityOf(home.familiarity, plan));
  const briefs = aiBriefsFor(home.team, lineup, seed);
  const m = createMatch(home.team, away.team, plan, seed, lineup, briefs, away.avail, {
    headless: true, matchModel: model, managedVenue: 'home', managedAvail: home.avail,
    managedFamiliarity: home.familiarity, opponentFamiliarity: away.familiarity,
    opponentTactics: away.tactics || E.DEFAULT_TACTICS, opponentPlaybook: null,
    playbook: { plays: PLAYS, team: [], player: {}, sharpness: Object.fromEntries(PLAYS.map((k) => [k, level])) },
  });
  let n = 0;
  while (!m.finished && n++ < 1e6) { if (m.awaitingLineup) applyLineup(m, lineup, briefs); else tick(m); }
  return m.score.home - m.score.away;
}
const ATTRS = ['shooting', 'leading', 'holding', 'driving', 'accuracy', 'vision', 'feed', 'marking', 'intercepting', 'rebounding', 'speed', 'stamina'];
const tasks = [];
for (const pos of E.POS_ORDER) for (const a of ATTRS) tasks.push({ pos, a });
for (let t = 0; t < tasks.length; t++) {
  if (t % nshards !== shard) continue;
  const { pos, a } = tasks[t];
  if (only && !only.test(`${pos}:${a}`)) continue;
  let sum = 0, sum2 = 0, n = 0;
  for (const g of games) {
    const h0 = g.L.clubs[g.i], away = g.L.clubs[g.j], l = lu(h0);
    const pert = structuredClone(h0);
    const pl = pert.team.players.find((p) => p.id === l[pos]);
    if (!pl || pl.attr[a] >= 20) continue;
    const d = Math.min(20, pl.attr[a] + 2) - pl.attr[a];
    pl.attr[a] += d;
    const x = (play(pert, structuredClone(away), g.seed, l) - play(structuredClone(h0), structuredClone(away), g.seed, l)) * 2 / d;
    sum += x; sum2 += x * x; n++;
  }
  const mean = sum / n, se = Math.sqrt((sum2 / n - mean * mean) / n);
  console.log(JSON.stringify({ pos, a, n, perTwo: +mean.toFixed(4), se: +se.toFixed(4) }));
}
