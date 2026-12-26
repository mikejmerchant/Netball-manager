/* Plays one match at a time for make-saves.mjs, in a worker thread, so that a
   round's four matches can be played side by side. Each is played from its own
   seed, so it comes out the same wherever and whenever it is played. */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parentPort } from 'node:worker_threads';

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src');
const C = await import(path.join(SRC, 'content.js'));
const E = await import(path.join(SRC, 'emulate-match.js'));

/* The manager's match: her best seven, resting whoever has played most. */
function managed({ you, opp, seed, venue, week, seasonNo }) {
  const pick = (m) => {
    const l = {}, used = new Set();
    for (const pos of C.POS_ORDER) {
      const b = you.team.players.filter((p) => !used.has(p.id) && C.isAvailable(you.avail[p.id]))
        .map((p) => ({ p, s: C.positionRating(p, pos) - ((m && m.quartersPlayed[p.id]) || 0) * 2.2 }))
        .sort((a, b) => b.s - a.s)[0];
      if (b) { l[pos] = b.p.id; used.add(b.p.id); }
    }
    return l;
  };
  const m = E.createMatch(you.team, opp.team, C.DEFAULT_TACTICS, seed, pick(), {}, opp.avail, {
    // Nobody watches it, so only the quarter being played is worked out.
    headless: true,
    managedVenue: venue, leagueWeek: week, leagueSeasonNo: seasonNo, managedAvail: you.avail,
    opponentFamiliarity: opp.familiarity, opponentTactics: opp.tactics, opponentPlaybook: E.clubPlaybook(opp), playbook: { team: [], plays: [], player: {} },
  });
  for (let i = 0; i < 60000 && !m.finished; i++) { E.tick(m); if (m.awaitingLineup) E.applyLineup(m, pick(m), {}); }
  return m;
}

parentPort.on('message', (job) => {
  E.setMatchEngine(job.engine);
  const { rng: _r, ...match } = job.you ? managed(job) : E.playAIMatch(job.home, job.away, job.seed);
  parentPort.postMessage(match);
});
