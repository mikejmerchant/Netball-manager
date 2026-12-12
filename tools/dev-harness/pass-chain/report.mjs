/* One match on the pass-chain model, and the report only it can write: every
   duel by name, where each side lost the ball, and where goals came from.
   Usage: node report.mjs [league-seed=101] [home=0] [away=1] [match-seed=7] */
import * as E from '../../../src/engine.js';
import { playMatchChain } from './chain.mjs';

const [ls = 101, hi = 0, ai = 1, seed = 7] = process.argv.slice(2).map(Number);
const L = E.makeLeague(ls);
const home = L.clubs[hi], away = L.clubs[ai];
const m = E.playAIMatch(structuredClone(home), structuredClone(away), seed, { matchModel: playMatchChain });
const name = (club, id) => {
  const p = club.team.players.find((x) => x.id === id);
  return p ? p.name.split(' ')[0] : '?';
};
const clubs = { home, away };
/* Whose marker a thrower has: the attacking bib each defending bib marks. */
const MARK_ON = { GS: 'GK', GA: 'GD', WA: 'WD', C: 'C', WD: 'WA', GD: 'GA', GK: 'GS' };

console.log(`${home.name} ${m.score.home} – ${m.score.away} ${away.name}\n`);
for (const side of ['home', 'away']) {
  const opp = side === 'home' ? 'away' : 'home';
  const mine = m.possessions.filter((p) => p.side === side);
  const duels = {};
  const lost = {};
  for (const p of mine) for (const c of p.chain || []) {
    const k = `${c.receiverId}|${c.receiver}|${c.markerId}|${c.marker}`;
    duels[k] = duels[k] || { won: 0, lost: 0 };
    duels[k][c.ok ? 'won' : 'lost']++;
    if (!c.ok) lost[c.step] = (lost[c.step] || 0) + 1;
  }
  /* The girl on the ball: who pressed the thrower, and what came of it. */
  const press = {};
  for (const p of mine) for (const c of p.chain || []) if (c.presserId) {
    const k = `${c.presserId}|${MARK_ON[c.thrower] || '?'}|${c.step}`;
    press[k] = press[k] || { n: 0, lost: 0 };
    press[k].n++; if (!c.ok) press[k].lost++;
  }
  const secs = mine.reduce((t, p) => t + (p.secs || 0), 0);
  const passes = mine.reduce((t, p) => t + (p.chain || []).length, 0);
  const worked = mine.reduce((t, p) => t + (p.worked || 0), 0);
  const from = (st) => mine.filter((p) => p.start === st);
  const goalsFrom = (st) => from(st).filter((p) => p.outcome === 'goal').length;
  console.log(`${clubs[side].name} in attack`);
  console.log(`  goals from centre passes ${goalsFrom('centre')} of ${from('centre').length}, from the ball won back ${mine.length - from('centre').length ? mine.filter((p) => p.start !== 'centre' && p.outcome === 'goal').length : 0} of ${mine.length - from('centre').length}`);
  console.log(`  lost the ball: ${Object.entries(lost).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${v} ${{ cp: 'off the centre pass', back: 'bringing it out', mid: 'in the centre third', front: 'into the attacking third', circle: 'feeding the circle', keep: 'working the ball' }[k]}`).join(', ')}`);
  console.log(`  on the ball ${Math.floor(secs / 60)} min ${Math.round(secs % 60)} s over ${mine.length} possessions, ${passes} passes (${worked} spent working the ball or the shooter's position)`);
  for (const [k, v] of Object.entries(press).filter(([k]) => k.includes('|WD|')).sort((a, b) => b[1].n - a[1].n)) {
    const [pid, , step] = k.split('|');
    console.log(`  ${name(clubs[opp], pid)} (WD) pressed the WA on ${v.n} passes ${{ cp: 'at the centre pass', mid: 'in the centre third', front: 'into the attacking third', circle: 'feeding the circle', keep: 'working the ball' }[step] || step}: ${v.lost} lost`);
  }
  const rows = Object.entries(duels).sort((a, b) => (b[1].won + b[1].lost) - (a[1].won + a[1].lost)).slice(0, 6);
  for (const [k, v] of rows) {
    const [rid, r, mid, mk] = k.split('|');
    const rate = v.won / (v.won + v.lost);
    console.log(`  ${name(clubs[side], rid)} (${r}) against ${name(clubs[opp], mid)} (${mk}): received ${v.won} of the ${v.won + v.lost} passes meant for her${rate < 0.75 ? '  <- losing this duel' : ''}`);
  }
  console.log('');
}
