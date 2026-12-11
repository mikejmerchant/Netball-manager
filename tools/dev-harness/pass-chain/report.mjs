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
  const from = (st) => mine.filter((p) => p.start === st);
  const goalsFrom = (st) => from(st).filter((p) => p.outcome === 'goal').length;
  console.log(`${clubs[side].name} in attack`);
  console.log(`  goals from centre passes ${goalsFrom('centre')} of ${from('centre').length}, from the ball won back ${mine.length - from('centre').length ? mine.filter((p) => p.start !== 'centre' && p.outcome === 'goal').length : 0} of ${mine.length - from('centre').length}`);
  console.log(`  lost the ball: ${Object.entries(lost).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${v} ${{ cp: 'off the centre pass', back: 'bringing it out', mid: 'in the centre third', front: 'into the attacking third', circle: 'feeding the circle' }[k]}`).join(', ')}`);
  const rows = Object.entries(duels).sort((a, b) => (b[1].won + b[1].lost) - (a[1].won + a[1].lost)).slice(0, 6);
  for (const [k, v] of rows) {
    const [rid, r, mid, mk] = k.split('|');
    const rate = v.won / (v.won + v.lost);
    console.log(`  ${name(clubs[side], rid)} (${r}) against ${name(clubs[opp], mid)} (${mk}): received ${v.won} of the ${v.won + v.lost} passes meant for her${rate < 0.75 ? '  <- losing this duel' : ''}`);
  }
  console.log('');
}
