/* What each player feature is worth: the same matches twice, the home side
   changed in one way, and the swing in margin. Height, a concept for the
   whole side, a bad habit for one girl.
   Usage: node features.mjs [leagues=3] [reps=4] [live|chain] [feature-regex] */
import * as E from '../../../src/engine.js';
import { playMatchChain, classic } from './chain.mjs';

const [nl = 3, reps = 4] = process.argv.slice(2, 4).map(Number);
const model = process.argv[4] === 'live' || process.argv.includes('classic') ? classic : playMatchChain;
const only = process.argv[5] ? new RegExp(process.argv[5]) : null;
const leagues = Array.from({ length: nl }, (_, k) => E.makeLeague(101 + 101 * k));
for (const L of leagues) for (const c of L.clubs) for (const p of c.team.players) c.avail[p.id].condition = 75;
const opts = model ? { matchModel: model } : {};
const margin = (h, a, seed) => { const m = E.playAIMatch(h, a, seed, { ...opts, morale: h.devMorale || null }); return m.score.home - m.score.away; };

const at = (club, bib) => club.team.players.find((p) => p.id === E.aiLineup(club.team, club.avail, null)[bib]);
const taller = (bib) => (club) => { at(club, bib).heightCm += 10; };
const concept = (key) => (club) => { for (const p of club.team.players) p.understanding[key] = Math.min(3, (p.understanding[key] ?? 0) + 1); };
const habit = (bib, key) => (club) => { const p = at(club, bib); p.lapses = [...new Set([...(p.lapses || []), key])]; p.weaknesses = p.lapses; };
const habitAll = (key) => (club) => { for (const p of club.team.players) { p.lapses = [...new Set([...(p.lapses || []), key])]; p.weaknesses = p.lapses; } };
/* The armband on the C, with a temperament, against the same C steady and
   captain: changes only what the armband and her temperament do. */
const captainC = (t) => (club) => { const p = at(club, 'C'); p.hidden.temperament = t; club.captainId = p.id; };
const morale = (v) => (club) => { club.devMorale = Object.fromEntries(club.team.players.map((p) => [p.id, v])); };
const FEATURES = {
  'GS 10 cm taller': taller('GS'), 'GA 10 cm taller': taller('GA'), 'GK 10 cm taller': taller('GK'), 'GD 10 cm taller': taller('GD'),
  'WA 10 cm taller': taller('WA'),
  'lead timing +1 tier': concept('leadTiming'), 'spacing +1 tier': concept('spacing'), 'switching +1 tier': concept('switching'),
  'ball choice +1 tier': concept('ballChoice'),
  'C panics on the count': habit('C', 'panics'), 'WA throws into traffic': habit('WA', 'flat_pass'),
  "GA doesn't clear": habit('GA', 'no_clear'), 'WA leads to the ball': habit('WA', 'ball_lead'),
  'GD fades in the last quarter': habit('GD', 'fades_late'),
  'C captain, a leader': captainC('leader'), 'C captain, nervy': captainC('nervy'), 'C captain, steady': captainC('steady'),
  'squad morale 20': morale(20), 'squad morale 40': morale(40), 'squad morale 70': morale(70),
  /* The same habits on the whole side: big enough to see against the noise. */
  'all panic on the count': habitAll('panics'), 'all throw into traffic': habitAll('flat_pass'),
  "all don't clear": habitAll('no_clear'), 'all lead to the ball': habitAll('ball_lead'),
  'all fade in the last quarter': habitAll('fades_late'), 'all drift': habitAll('drifts'),
};
for (const [name, change] of Object.entries(FEATURES)) {
  if (only && !only.test(name)) continue;
  let sum = 0, sum2 = 0, n = 0;
  for (const L of leagues) for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) if (i !== j) for (let r = 0; r < reps; r++) {
    const seed = (i * 131 + j * 17 + r * 7919 + 9) >>> 0;
    const h2 = structuredClone(L.clubs[i]);
    change(h2);
    const x = margin(h2, structuredClone(L.clubs[j]), seed) - margin(structuredClone(L.clubs[i]), structuredClone(L.clubs[j]), seed);
    sum += x; sum2 += x * x; n++;
  }
  const mu = sum / n, se = Math.sqrt((sum2 / n - mu * mu) / n);
  console.log(`${name.padEnd(30)} ${mu.toFixed(2).padStart(6)} ±${se.toFixed(2)}`);
}
