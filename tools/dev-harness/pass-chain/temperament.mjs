/* What a temperament does: the same matches twice, one home girl steady and
   then of the given temperament, and how she plays when it matters (pressure:
   a close score, late) against when it does not. Pass `live` to measure the
   live model's margin the same way.
   Usage: node temperament.mjs [bib=C] [leagues=3] [reps=4] [live] */
import * as E from '../../../src/engine.js';
import { playMatchChain, classic } from './chain.mjs';

const bib = process.argv[2] || 'C';
const [nl = 3, reps = 4] = process.argv.slice(3, 5).map(Number);
const model = process.argv[5] === 'live' || process.argv.includes('classic') ? classic : playMatchChain;
const leagues = Array.from({ length: nl }, (_, k) => E.makeLeague(101 + 101 * k));
const TYPES = ['steady', 'nervy', 'frontrunner', 'battler', 'leader', 'bigGame'];

function play(L, i, j, seed, temper) {
  const h = structuredClone(L.clubs[i]);
  const lu = E.aiLineup(h.team, h.avail, null);
  const pl = h.team.players.find((p) => p.id === lu[bib]);
  pl.hidden.temperament = temper;
  const m = E.playAIMatch(h, structuredClone(L.clubs[j]), seed, model ? { matchModel: model } : {});
  const t = { margin: m.score.home - m.score.away, hot: [0, 0, 0, 0, 0, 0], cool: [0, 0, 0, 0, 0, 0] };
  // [possessions, passes to her, her throws, her turnovers, her shots, her goals]
  for (const p of m.possessions) {
    if (p.side !== 'home') continue;
    const b = (p.pressure || 0) >= 1 ? t.hot : t.cool;
    b[0]++;
    for (const c of p.chain || []) {
      if (c.receiverId === pl.id) b[1]++;
      if (c.throwerId === pl.id) { b[2]++; if (!c.ok) b[3]++; }
    }
    const fed = p.outcome !== 'turnover' && (p.chain || []).filter((c) => c.ok).pop();
    if (fed && fed.receiverId === pl.id) { b[4]++; if (p.made) b[5]++; }
  }
  return t;
}
const out = {};
for (const temper of TYPES) {
  const r = { margin: 0, m2: 0, n: 0, hot: [0, 0, 0, 0, 0, 0], cool: [0, 0, 0, 0, 0, 0] };
  for (const L of leagues) for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) if (i !== j) for (let k = 0; k < reps; k++) {
    const seed = (i * 131 + j * 17 + k * 7919 + 21) >>> 0;
    const t = play(L, i, j, seed, temper);
    r.margin += t.margin; r.n++;
    for (let x = 0; x < 6; x++) { r.hot[x] += t.hot[x]; r.cool[x] += t.cool[x]; }
    if (temper !== 'steady') { const d = t.margin - out.steady.margins[r.n - 1]; r.m2 += d * d; r.diff = (r.diff || 0) + d; }
    (r.margins = r.margins || []).push(t.margin);
  }
  out[temper] = r;
  const f = (b) => `passes to her ${(b[1] / b[0]).toFixed(2)}/poss, her throws lost ${(100 * b[3] / Math.max(1, b[2])).toFixed(1)}%${b[4] ? `, shots ${(100 * b[5] / b[4]).toFixed(0)}% of ${b[4]}` : ''}`;
  const swing = temper === 'steady' ? '' : `${(r.diff / r.n).toFixed(2)} ±${Math.sqrt((r.m2 / r.n - (r.diff / r.n) ** 2) / r.n).toFixed(2)} goals against steady`;
  console.log(`${bib} ${temper.padEnd(12)} ${swing.padEnd(32)}\n    under pressure: ${f(r.hot)}\n    otherwise:      ${f(r.cool)}`);
}
