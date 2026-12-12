import * as E from '../../../src/engine.js';
import { createMatch, applyLineup, tick, aiBriefsFor } from '../../../src/emulate-match.js';
const [shard, nshards, reps] = process.argv.slice(2).map(Number);
const COND = 75;
const leagues = [101, 202, 303].map((s) => { const L = E.makeLeague(s); for (const c of L.clubs) for (const p of c.team.players) c.avail[p.id].condition = COND; return L; });
const luCache = new WeakMap();   // by object: names repeat across leagues
const lu = (c) => { if (!luCache.has(c)) luCache.set(c, E.aiLineup(c.team, c.avail, null)); return luCache.get(c); };
function play(home, away, seed, sel, fam) {
  const lineup = lu(home); const briefs = aiBriefsFor(home.team, lineup, seed);
  const m = createMatch(home.team, away.team, E.DEFAULT_TACTICS, seed, lineup, briefs, away.avail, {
    headless: true, managedVenue: 'home', managedAvail: home.avail,
    managedFamiliarity: { [E.tacticsKey(E.DEFAULT_TACTICS)]: fam }, opponentFamiliarity: away.familiarity,
    opponentTactics: E.DEFAULT_TACTICS, opponentPlaybook: null, playbook: sel });
  let g = 0; while (!m.finished && g++ < 1e6) { if (m.awaitingLineup) applyLineup(m, lineup, briefs); else tick(m); }
  return m.score.home - m.score.away;
}
const empty = () => ({ team: [], plays: [], player: {}, sharpness: {} });
const tasks = [];
const plays = ['split_line', 'overload_double_drive', 'clear_and_drive', 'screen_and_free', 'feed_the_pocket'];
for (const sh of [35, 70]) {
  for (const id of plays) tasks.push({ id: `play:${id}:${sh}`, sel: () => ({ ...empty(), plays: [id], sharpness: { [id]: sh } }) });
  for (const id of ['channelling', 'circle_rotation']) tasks.push({ id: `team:${id}:${sh}`, sel: () => ({ ...empty(), team: [id], sharpness: { [id]: sh } }) });
  for (const [id, pos] of [['the_hold', 'GS'], ['front_cut', 'GS'], ['roll_off', 'GA'], ['give_and_go', 'C']])
    tasks.push({ id: `player:${id}@${pos}:${sh}`, sel: () => ({ ...empty(), player: { [pos]: id }, sharpness: { [id]: sh } }) });
}
/* all five plays at once, and a full kit */
tasks.push({ id: 'allplays:70', sel: () => ({ ...empty(), plays, sharpness: Object.fromEntries(plays.map((p) => [p, 70])) }) });
for (const fam of [62, 92]) for (const t of tasks.slice()) if (fam === 92 && t.fam === undefined) tasks.push({ ...t, id: t.id + '@fam92', fam: 92 });
for (let t = 0; t < tasks.length; t++) {
  if (t % nshards !== shard) continue;
  const task = tasks[t]; const fam = task.fam ?? 62;
  let s = 0, s2 = 0, n = 0;
  for (const L of leagues) for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) if (i !== j) for (let r = 0; r < reps; r++) {
    const seed = (i * 131 + j * 17 + r * 7919 + 5) >>> 0;
    const h = L.clubs[i], a = L.clubs[j];
    const x = play(h, a, seed, task.sel(), fam) - play(h, a, seed, empty(), fam);
    s += x; s2 += x * x; n++;
  }
  const m = s / n; console.log(JSON.stringify({ id: task.id, n, meanGD: +m.toFixed(3), se: +Math.sqrt((s2 / n - m * m) / n).toFixed(3) }));
}
