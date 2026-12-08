/* Trust story log (trust plan, "Seeing the hidden state").
   Plays weeks at one club with the story log on and writes every trust event
   as JSON Lines: one event a line, machine readable, for tuning and for
   reading one girl's season as a story.

   Each week the manager checks in with some of the squad and answers by a
   policy; the captain is chosen in week 2 and changed in week 8; trust fades
   each week. Matches are not played: this exercises what phase 1 built
   (replies and their pacing, captaincy, drift). Later phases add their
   events here.

   Run: node tools/dev-harness/trust-story.mjs [--seed 5] [--weeks 14]
          [--policy suit|reassure|leave|challenge|joke|straight] [--every 1] [--out file.jsonl]
   --every 2 checks in with each girl every other week. */
import { writeFileSync } from 'node:fs';
import * as E from '../../src/engine.js';
import { checkIn, replyToCheckIn, replyFit, REPLIES } from '../../src/checkin.js';

const arg = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : dflt;
};
const seed = Number(arg('seed', 5));
const weeks = Number(arg('weeks', 14));
const policy = arg('policy', 'suit');
const every = Math.max(1, Number(arg('every', 1)));
const out = arg('out', null);

const L = E.makeLeague(seed);
L.trustLogOn = true;
L.trustLog = [];
const you = E.playerClub(L);
you.morale = {};
for (const p of you.team.players) you.morale[p.id] = { value: 60 + ((p.id.length * 7) % 25), reasons: [] };
const squad = you.team.players;

/* The reply a policy gives. 'suit' reads her the way a careful manager
   learns to: the best-fitting reply for what she just said. */
function choose(p) {
  if (policy !== 'suit') return policy;
  const tag = you.morale[p.id].checkIn.tag;
  const s = { band: 'settled', temperament: p.hidden && p.hidden.temperament, drive: null, compete: null, ethic: null };
  let best = 'leave';
  let bestScore = -Infinity;
  for (const r of REPLIES) {
    const f = replyFit(s, tag, r.id);
    if (f.score > bestScore) { best = r.id; bestScore = f.score; }
  }
  return best;
}

for (let w = 1; w <= weeks; w++) {
  L.week = w;
  if (w === 2) E.setCaptain(L, squad[0].id);
  if (w === 8) E.setCaptain(L, squad[1].id);
  squad.forEach((p, i) => {
    if ((w + i) % every) return;
    checkIn(L, you, p);
    replyToCheckIn(L, you, p, choose(p));
  });
  E.trustWeek(L, you);
}

const lines = L.trustLog.map((e) => JSON.stringify(e)).join('\n') + '\n';
if (out) writeFileSync(out, lines);
else process.stdout.write(lines);
/* A one-line summary to stderr, so stdout stays pure JSON Lines. */
const snap = E.trustSnapshot(L);
const avg = snap.reduce((a, r) => a + r.tau, 0) / snap.length;
process.stderr.write(`${L.trustLog.length} events · policy ${policy} · every ${every} · squad average tau ${avg.toFixed(3)}\n`);
