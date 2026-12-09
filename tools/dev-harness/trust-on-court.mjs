/* Trust on court: the feelings budget (trust plan A3, A4, phase 5).
   Plays the managed side's match many times with the whole squad at trust
   0, at the starting 0.5, and at 1, and once more at 0.5 with every
   attribute 2% higher. Trust's whole effect on court must be no bigger than
   that 2% (A3: "all effects together capped at ±2% of her effectiveness").

   Two settings: an ordinary match with bib habits (E3 confidence and E1, the
   habit run more faithfully), and one where the plan is changed to an
   unpractised one at the first whistle (adds E2, settling after a change).

   The score is read from the match as first rolled, before any substitution,
   so a match takes milliseconds and nothing but trust differs between runs.

   Run: node tools/dev-harness/trust-on-court.mjs [--matches 1500] [--only habits|change]
   About ten minutes at 1500. */
import * as E from '../../src/engine.js';

const arg = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : dflt;
};
const N = Number(arg('matches', 1500));
const HABITS = { GS: 'the_hold', GA: 'give_and_go', C: 'give_and_go', WA: 'front_cut' };

function boosted(team, f) {
  return { ...team, players: team.players.map((p) => ({ ...p, attr: Object.fromEntries(Object.entries(p.attr).map(([k, v]) => [k, v * f])) })) };
}

const leagues = new Map();
const leagueOf = (k) => leagues.get(k) || leagues.set(k, E.makeLeague(1000 + k)).get(k);

function margin(seed, setting, condition) {
  const L = leagueOf(seed % 25);
  const you = E.playerClub(L);
  const opp = L.clubs.filter((c) => !c.isPlayer)[seed % (L.clubs.length - 1)];
  const team = condition === 'attr' ? boosted(you.team, 1.02) : you.team;
  const tau = condition === 'low' ? 0 : condition === 'high' ? 1 : null;
  const trust = tau === null ? null : Object.fromEntries(team.players.map((p) => [p.id, tau]));
  const lineup = E.aiLineup(team, null, null);
  const plan = { attackStyle: 'patient', defenceStyle: 'oneOnOne' };
  const m = E.createMatch(team, opp.team, plan, seed * 2654435761 >>> 0, lineup, {}, null, {
    trust,
    playbook: { player: HABITS, plays: [], team: [], sharpness: { the_hold: 60, give_and_go: 60, front_cut: 60 } },
    managedFamiliarity: setting === 'change' ? { 'patient|oneOnOne': 95 } : null,
  });
  if (setting === 'change') E.changeTactics(m, { attackStyle: 'fast', defenceStyle: 'zone' });
  let gd = 0;
  for (const p of m.possessions) if (p.outcome === 'goal') gd += p.side === 'home' ? 1 : -1;
  return gd;
}

const ONLY = arg('only', null);
for (const setting of ['habits', 'change'].filter((x) => !ONLY || x === ONLY)) {
  const mean = {};
  for (const c of ['base', 'low', 'high', 'attr']) {
    let t = 0;
    for (let i = 0; i < N; i++) t += margin(i, setting, c);
    mean[c] = t / N;
  }
  const up = mean.high - mean.base;
  const down = mean.base - mean.low;
  const budget = mean.attr - mean.base;
  console.log(`${setting.padEnd(7)} goal difference a match: trust 0 ${mean.low.toFixed(2)}, 0.5 ${mean.base.toFixed(2)}, 1 ${mean.high.toFixed(2)};`
    + ` attributes +2% ${mean.attr.toFixed(2)}`);
  console.log(`        trust 0.5→1 is worth ${up.toFixed(2)} goals, 0→0.5 ${down.toFixed(2)}; 2% of ability is worth ${budget.toFixed(2)}.`
    + ` ${Math.max(up, down) <= budget ? 'Inside' : 'OUTSIDE'} the budget (${(100 * Math.max(up, down) / budget).toFixed(0)}% of it).`);
}
