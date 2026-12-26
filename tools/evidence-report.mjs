/* Sets the engine beside the match evidence.

     node tools/evidence-report.mjs               plays the matches, prints the table and writes src/evidence-data.js,
                                                  which the Help page "The game and real netball" draws (about 2 min)
     node tools/evidence-report.mjs --ga=dual     prints only: the same matches with both GAs in that role (chain.js GA_ROLES)
     node tools/evidence-report.mjs --each=8      fewer matches at each level (prints only)

   The evidence is docs/evidence/match-evidence.csv, compiled by the designer.
   IT IS A GUIDE, NOT A TARGET (designer, 26 Dec 2026): a scoreline comes from
   many mechanisms and from how the two teams differ, so no constant is to be
   fitted to these figures. How to read them: docs/mechanistic-audit.md, "Match
   evidence".

   The matches are the game's own (playAIMatch): plans, breaks, tiredness, line-
   ups. Squads are of professional standard, at the three strengths the engine
   was fitted at, 18 (the strongest), 17 and 16. Both teams in a match are made
   at the same strength, but no two squads are equal. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { makeLeague, playAIMatch, setMatchEngine } from '../src/engine.js';
import { makeTeam, newAvailability } from '../src/career.js';
import { matchPool } from './match-pool.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const CSV = path.join(ROOT, 'docs/evidence/match-evidence.csv');
const OUT = path.join(ROOT, 'src/evidence-data.js');

/* Which squads stand for which population. The evidence does not grade its
   teams, so this is a reading, not a measurement. */
export const LEVELS = { international: [18], elite_club: [17], national_league: [16] };
const ALL = [18, 17, 16];

export function readEvidence(text = fs.readFileSync(CSV, 'utf8')) {
  const [head, ...lines] = text.split(/\r?\n/).filter((l) => l.trim());
  const keys = head.split(',');
  return lines.map((l) => {
    const row = Object.fromEntries(l.split(',').map((v, i) => [keys[i], v]));
    for (const k of ['value', 'lower_bound', 'upper_bound']) row[k] = row[k] === '' ? null : Number(row[k]);
    return row;
  });
}

/* Match `i` at `strength`: two of the computer's clubs, with the plans and the
   drilling a new league gives them, and squads made at that strength. */
export function fixture(i, strength, gaRole = null) {
  const { clubs } = makeLeague(7000 + i);
  const rivals = clubs.filter((c) => !c.isPlayer), n = rivals.length;
  const pair = [rivals[i % n], rivals[(i + 1 + (Math.floor(i / n) % (n - 1))) % n]];
  pair.forEach((c, k) => {
    c.team = makeTeam(90000 + i * 2 + k, c.name, strength, c.colour);
    c.avail = Object.fromEntries(c.team.players.map((p) => [p.id, newAvailability()]));
    if (gaRole) c.tactics = { ...c.tactics, gaRole };
  });
  return { home: pair[0], away: pair[1], seed: 31000 + i, engine: 'chain' };
}

/* Shots and goals of whoever wore each bib. */
function shooting(match, side) {
  const out = { GS: [0, 0], GA: [0, 0] };
  for (const p of match.possessions) {
    if (p.side !== side) continue;
    let who = null;
    for (const e of p.real?.route || []) {
      if (e.k === 'shot') { who = e.who; out[who][0]++; } else if (e.k === 'goal' && who) out[who][1]++;
    }
  }
  return out;
}
const sum = (v) => v.reduce((a, x) => a + x, 0);
const mean = (v) => sum(v) / v.length;
function quantile(v, p) {
  const s = [...v].sort((a, b) => a - b), k = (s.length - 1) * p, i = Math.floor(k);
  return s[i] + (s[Math.min(i + 1, s.length - 1)] - s[i]) * (k - i);
}
const median = (v) => quantile(v, 0.5);

/* What the engine has to set beside each statistic: the numbers it is taken
   from, match by match, and how they are put together. An accuracy is goals
   over all shots: a shooter with few shots a match has no useful median. */
const ofBib = (bibs, k) => (m) => m.sides.flatMap((s) => bibs.map((b) => s[b][k]));
const accuracy = (bibs) => ({ rate: true, of: (m) => m.sides.flatMap((s) => bibs.map((b) => s[b])) });
const MEASURES = {
  team_goals: { mid: mean, of: (m) => m.score },
  total_match_goals: { mid: mean, of: (m) => [sum(m.score)] },
  winning_margin: { mid: mean, of: (m) => [Math.abs(m.score[0] - m.score[1])] },
  GS_goals: { mid: median, of: ofBib(['GS'], 1) },
  GA_goals: { mid: median, of: ofBib(['GA'], 1) },
  GS_attempts: { mid: median, of: ofBib(['GS'], 0) },
  GA_attempts: { mid: median, of: ofBib(['GA'], 0) },
  shooter_goals: { mid: median, of: ofBib(['GS', 'GA'], 1) },
  GS_accuracy: accuracy(['GS']),
  GA_accuracy: accuracy(['GA']),
  shooter_accuracy: accuracy(['GS', 'GA']),
};
/* Its value, its middle half, and one standard error (from resampling whole
   matches: a match's two teams are not independent). */
function measure(matches, { mid, of, rate }) {
  const value = (ms) => (rate ? 100 * sum(ms.flatMap(of).map((x) => x[1])) / sum(ms.flatMap(of).map((x) => x[0])) : mid(ms.flatMap(of)));
  let a = 12345;
  const rnd = () => { a = (Math.imul(a, 1103515245) + 12345) >>> 0; return (a >>> 8) / 16777216; };
  const again = Array.from({ length: 400 }, () => value(matches.map(() => matches[Math.floor(rnd() * matches.length)])));
  const m = mean(again), se = Math.sqrt(mean(again.map((x) => (x - m) ** 2)));
  const r1 = (x) => +x.toFixed(1);
  const all = rate ? null : matches.flatMap(of);
  return { value: r1(value(matches)), se: r1(se), ...(all ? { lower: r1(quantile(all, 0.25)), upper: r1(quantile(all, 0.75)) } : {}), matches: matches.length };
}

/* `probe` is the score of the first match played, so that a test can tell when
   the engine has moved on. */
export function write({ measured, matches, probe: score, rows }) {
  fs.writeFileSync(OUT, `/* GENERATED by tools/evidence-report.mjs from docs/evidence/match-evidence.csv
   and the engine. Do not edit: run the tool again. */
export const EVIDENCE = {
  measured: '${measured}',
  matches: ${matches},
  probe: ${JSON.stringify(score)},
  rows: [
${rows.map((r) => `    ${JSON.stringify(r)},`).join('\n')}
  ],
};
`);
}

async function main() {
  const arg = (k) => process.argv.find((x) => x.startsWith(`--${k}=`))?.split('=')[1];
  const each = Number(arg('each') || 48), gaRole = arg('ga') || null;
  const pool = matchPool();
  const played = await Promise.all(ALL.flatMap((strength) => Array.from({ length: each }, async (_, i) => {
    const m = await pool.play(fixture(i, strength, gaRole));
    return { strength, score: [m.score.home, m.score.away], sides: ['home', 'away'].map((s) => shooting(m, s)) };
  })));
  await pool.close();

  const rows = readEvidence().map((e) => {
    const how = MEASURES[e.metric];
    if (!how) return { ...e, engine: null };
    const levels = LEVELS[e.population] || ALL;
    return { ...e, engine: measure(played.filter((m) => levels.includes(m.strength)), how) };
  });
  for (const r of rows) {
    const ev = r.value ?? `${r.lower_bound} to ${r.upper_bound}`;
    const en = r.engine ? `${r.engine.value} ± ${r.engine.se}${r.engine.lower != null ? `  (middle half ${r.engine.lower} to ${r.engine.upper})` : ''}` : '-';
    console.log(r.metric.padEnd(24), r.population.padEnd(22), String(ev).padStart(12), '  ', en);
  }
  if (gaRole || arg('each')) return;
  write({ measured: new Date().toISOString().slice(0, 10), matches: played.length, probe: played[0].score, rows });
  console.log(`\n${played.length} matches; wrote ${path.relative(ROOT, OUT)}`);
}

/* The first match again, in this process: for the test. */
export function probe() {
  setMatchEngine('chain');
  const f = fixture(0, ALL[0]);
  const { score } = playAIMatch(f.home, f.away, f.seed);
  return [score.home, score.away];
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
