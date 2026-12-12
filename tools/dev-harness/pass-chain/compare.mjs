/* The pass-chain engine against the classic one-roll model, on the targets the live model
   is fitted to, plus what only the chain can report.
   Usage: node compare.mjs [leagues=10] [classic|chain|both]  */
import * as E from '../../../src/engine.js';
import { createMatch, applyLineup, tick } from '../../../src/emulate-match.js';
import { playMatchChain, sideProfile, classic } from './chain.mjs';

const LEAGUES = Number(process.argv[2] || 10);
const WHICH = process.argv[3] || 'both';
const MODELS = { live: classic, classic, chain: playMatchChain };

const strength = (c) => {
  const s = c.team.players.map((p) => Object.values(p.attr).reduce((a, b) => a + b, 0) / 12).sort((a, b) => b - a).slice(0, 7);
  return s.reduce((a, b) => a + b, 0) / s.length;
};
const q = (xs, p) => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(p * s.length)]; };
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
function slope(xs, ys) {
  const mx = mean(xs), my = mean(ys);
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < xs.length; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; syy += (ys[i] - my) ** 2; }
  return { b: sxy / sxx, r2: (sxy * sxy) / (sxx * syy) };
}

/* A drilled side against a raw copy of itself: every set play at 85 and the
   plan at 92, against no plays and the plan at 25. Both ways round, so the
   venue cancels. */
const PLAYS = Object.keys(E.TACTICS).filter((k) => E.TACTICS[k].scope === 'play');
function playDrill(club, seed, homeDrilled, model) {
  const h = structuredClone(club), a = structuredClone(club);
  const key = E.tacticsKey(h.tactics || E.DEFAULT_TACTICS);
  const drilled = { fam: { [key]: 92 }, pb: { plays: PLAYS, team: [], player: {}, sharpness: Object.fromEntries(PLAYS.map((k) => [k, 85])) } };
  const raw = { fam: { [key]: 25 }, pb: { plays: [], team: [], player: {}, sharpness: {} } };
  const H = homeDrilled ? drilled : raw, A = homeDrilled ? raw : drilled;
  const lineup = E.aiLineup(h.team, h.avail, null);
  const m = createMatch(h.team, a.team, h.tactics || E.DEFAULT_TACTICS, seed, lineup, {}, a.avail, {
    headless: true, matchModel: model, managedVenue: 'home', managedAvail: h.avail,
    managedFamiliarity: H.fam, opponentFamiliarity: A.fam, opponentTactics: h.tactics || E.DEFAULT_TACTICS,
    opponentPlaybook: { plays: A.pb.plays, sharpness: A.pb.sharpness }, playbook: H.pb,
  });
  let n = 0;
  while (!m.finished && n++ < 1e6) { if (m.awaitingLineup) applyLineup(m, E.aiLineup(h.team, h.avail, m.quartersPlayed), {}); else tick(m); }
  return m.score.home - m.score.away;
}

function run(name) {
  const model = MODELS[name];
  const goals = [], margins = [], diffs = [];
  const t = { shots: 0, goals: 0, turnovers: 0, poss: 0, cp: 0, cpGoals: 0, gain: 0, gainGoals: 0, matches: 0, intercept: 0 };
  const where = {}, touches = {}, starts = {};
  let drill = 0, drillN = 0;
  const bySkill = [];   // one row a match, for the home side: see where it is filled
  let passes = 0, worked = 0, secs = 0, holds = 0;
  const allPoss = [];
  const t0 = Date.now();
  for (let s = 1; s <= LEAGUES; s++) {
    const L = E.makeLeague(s * 37);
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
      if (i === j) continue;
      const seed = s * 1000 + i * 8 + j;
      const m = E.playAIMatch(structuredClone(L.clubs[i]), structuredClone(L.clubs[j]), seed, { matchModel: model });
      goals.push(m.score.home + m.score.away);
      margins.push(m.score.home - m.score.away);
      diffs.push(strength(L.clubs[i]) - strength(L.clubs[j]));
      t.matches++;
      if (model !== classic) {
        /* The ball game: passing (B) and getting clear (A), home against away. */
        const game = (tm, lu) => (sideProfile(tm, lu, 'B') + sideProfile(tm, lu, 'A')) / 2;
        const gap = game(m.homeTeam, m.homeLineup) - game(m.awayTeam, m.awayLineup);
        const hp = m.possessions.filter((p) => p.side === 'home');
        const passes = hp.flatMap((p) => (p.chain || []).filter((c) => c.step !== 'cp'));
        const shots = hp.filter((p) => p.outcome !== 'turnover');
        const direct = shots.filter((p) => !p.worked);
        bySkill.push([gap,
          mean(passes.map((c) => c.hold || 0)),
          hp.filter((p) => p.turnoverKind === 'intercept').length / Math.max(1, passes.length),
          direct.length / Math.max(1, shots.length),
          mean(direct.map((p) => p.chain.length)),
          mean(direct.map((p) => p.secs)),
          mean(hp.map((p) => (p.worked || 0) + (p.holds || 0))),
          mean(shots.map((p) => p.position || 0)),
          shots.filter((p) => p.made).length / Math.max(1, shots.length),
          shots.length / hp.length]);
      }
      if (model !== classic) allPoss.push(...m.possessions);
      for (const p of m.possessions) {
        t.poss++;
        passes += (p.chain || []).length; worked += p.worked || 0; secs += p.secs || 0; holds += p.holds || 0;
        const cp = p.moment === 'centre_pass';
        if (cp) t.cp++; else t.gain++;
        if (p.outcome === 'goal') { t.goals++; t.shots++; if (p.putback) t.shots++; if (cp) t.cpGoals++; else t.gainGoals++; }
        else if (p.outcome === 'miss') t.shots++;
        else { t.turnovers++; if (p.turnoverKind === 'intercept') t.intercept++; }
        if (p.start) starts[p.start] = (starts[p.start] || 0) + 1;
        for (const c of p.chain || []) {
          touches[c.receiver] = (touches[c.receiver] || 0) + 1;
          if (!c.ok) where[c.step] = (where[c.step] || 0) + 1;
        }
      }
    }
    for (let i = 0; i < 8; i++) {
      const c = L.clubs[i];
      drill += (playDrill(c, s * 77 + i, true, model) - playDrill(c, s * 77 + i, false, model)) / 2; drillN++;
    }
  }
  const sl = slope(diffs, margins);
  const per = (x) => (x / t.matches / 2).toFixed(1);
  console.log(`\n== ${name}  (${t.matches} matches, ${((Date.now() - t0) / t.matches).toFixed(1)} ms a match)`);
  console.log(`goals a match        ${mean(goals).toFixed(1)}   80% between ${q(goals, 0.1)} and ${q(goals, 0.9)}`);
  console.log(`home edge            ${mean(margins).toFixed(2)}`);
  console.log(`shooting accuracy    ${(100 * t.goals / t.shots).toFixed(0)}%   shots a side ${per(t.shots)}   turnovers a side ${per(t.turnovers)}   (intercepts ${(100 * t.intercept / t.turnovers).toFixed(0)}%)`);
  console.log(`possessions a side   ${per(t.poss)}   centre passes ${per(t.cp)}, won back ${per(t.gain)}`);
  console.log(`conversion           centre pass ${(100 * t.cpGoals / t.cp).toFixed(0)}%   ball won back ${(100 * t.gainGoals / t.gain).toFixed(0)}%`);
  console.log(`strength slope       ${sl.b.toFixed(2)} goals of margin a point of squad strength (r² ${sl.r2.toFixed(2)})`);
  console.log(`drilling dial        ${(drill / drillN).toFixed(2)} goals, drilled against raw, same squad (${drillN} pairs)`);
  if (Object.keys(touches).length) {
    const tt = Object.values(touches).reduce((a, b) => a + b, 0);
    console.log(`passes received      ${['GS', 'GA', 'WA', 'C', 'WD', 'GD', 'GK'].map((b) => `${b} ${(100 * (touches[b] || 0) / tt).toFixed(0)}%`).join('  ')}`);
    const tw = Object.values(where).reduce((a, b) => a + b, 0);
    console.log(`passes a possession  ${(passes / t.poss).toFixed(2)}   of which recycling ${(worked / t.poss).toFixed(2)}   holds ${(holds / t.poss).toFixed(2)}   seconds a possession ${(secs / t.poss).toFixed(1)}`);
    console.log(`where it was lost    ${['cp', 'back', 'mid', 'front', 'circle', 'keep'].map((k) => `${k} ${(100 * (where[k] || 0) / tw).toFixed(0)}%`).join('  ')}`);
    const ts = Object.values(starts).reduce((a, b) => a + b, 0);
    const sorted = [...bySkill].sort((a, b) => a[0] - b[0]);
    const third = Math.floor(sorted.length / 3);
    console.log('home side by ball game (passing and getting clear) against the opponent:');
    console.log('                 gap  hold a pass  intercepted  shots direct  passes, secs to a direct shot  recycles+holds  shot position  scored  possessions to a shot');
    for (const [label, part] of [['worse', sorted.slice(0, third)], ['level', sorted.slice(third, 2 * third)], ['better', sorted.slice(2 * third)]]) {
      const avg = (k) => mean(part.map((r) => r[k]));
      console.log(`  ${label.padEnd(8)} ${avg(0).toFixed(2).padStart(6)}  ${avg(1).toFixed(2).padStart(8)} s  ${(100 * avg(2)).toFixed(1).padStart(9)}%  ${(100 * avg(3)).toFixed(0).padStart(10)}%  ${avg(4).toFixed(2).padStart(10)}, ${avg(5).toFixed(1).padStart(4)} s  ${avg(6).toFixed(2).padStart(18)}  ${avg(7).toFixed(2).padStart(13)}  ${(100 * avg(8)).toFixed(0).padStart(5)}%  ${(100 * avg(9)).toFixed(0).padStart(10)}%`);
    }
    const late = (sgn) => allPoss.filter((p) => p.quarter === 4 && p.left < 240 && Math.sign(p.margin) === sgn && Math.abs(p.margin) <= 8);
    for (const [label, sgn] of [['ahead', 1], ['behind', -1]]) {
      const ps = late(sgn);
      if (!ps.length) continue;
      const passes = ps.flatMap((p) => (p.chain || []).filter((c) => c.step !== 'cp'));
      console.log(`last 4 minutes, ${label.padEnd(6)} by 1-8: ${(mean(ps.map((p) => p.secs))).toFixed(1)} s a possession, hold ${(mean(passes.map((c) => c.hold || 0))).toFixed(2)} s, recycles ${(mean(ps.map((p) => p.worked || 0))).toFixed(2)}, turnovers ${(100 * ps.filter((p) => p.outcome === 'turnover').length / ps.length).toFixed(0)}%, scored ${(100 * ps.filter((p) => p.outcome === 'goal').length / ps.length).toFixed(0)}% (${ps.length})`);
    }
    console.log(`possession starts    ${Object.entries(starts).map(([k, v]) => `${k} ${(100 * v / ts).toFixed(0)}%`).join('  ')}`);
  }
}
for (const name of WHICH === 'both' ? ['classic', 'chain'] : [WHICH]) run(name);
