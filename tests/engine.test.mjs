/* Engine tests. Run with `npm test` (Node's built-in test runner, no extra packages).

   These check the engine the app actually ships: league generation, AI fixtures,
   a managed match driven the way match-worker.js drives it, and saves. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/engine.js';
import { fitFactor, temperamentOnCourt } from '../src/emulate.js';
import { aiBriefsFor, AI_SUIT_MIN } from '../src/emulate-match.js';
import { briefSuits } from '../src/content.js';

const json = (x) => JSON.stringify(x);

/* Drive a managed match to full time the way match-worker.js does. */
function playManaged(home, away, seed, trust = null) {
  const lineup = E.aiLineup(home.team, home.avail, null);
  const m = E.createMatch(home.team, away.team, home.tactics, seed, lineup, {}, away.avail,
    { managedAvail: home.avail, trust });
  E.centrePass(m);
  m.lastCentre = 'away';
  let ticks = 0;
  let breaks = 0;
  while (!m.finished) {
    assert.ok(ticks < 200_000, 'managed match never reached full time');
    if (m.awaitingLineup) {
      breaks++;
      E.applyLineup(m, E.aiLineup(home.team, home.avail, m.quartersPlayed), {});
    }
    E.tick(m);
    ticks++;
  }
  return { m, breaks };
}

test('save version is 21, the adult game', () => {
  assert.equal(E.SAVE_VERSION, 21);
});

test('league generation is deterministic', () => {
  assert.equal(json(E.serialiseLeague(E.makeLeague(123))), json(E.serialiseLeague(E.makeLeague(123))));
  assert.notEqual(json(E.serialiseLeague(E.makeLeague(123))), json(E.serialiseLeague(E.makeLeague(124))));
});

test('a new league is well formed', () => {
  const L = E.makeLeague(123);
  assert.equal(L.clubs.length, 8);
  assert.equal(L.clubs.filter((c) => c.isPlayer).length, 1);
  assert.equal(new Set(L.clubs.map((c) => c.id)).size, L.clubs.length, 'club ids are unique');
  for (const c of L.clubs) {
    assert.ok(c.team.players.length >= 7, `${c.name} can field seven`);
  }
  assert.ok(L.fixtures.length > 0);
  assert.equal(E.leagueTable(L).length, L.clubs.length);
});

test('AI fixtures finish with sane, repeatable scores', () => {
  const L = E.makeLeague(123);
  const [a, b] = L.clubs;
  for (const seed of [1, 42, 999]) {
    const m = E.playAIMatch(a, b, seed);
    assert.ok(m.finished);
    for (const side of ['home', 'away']) {
      assert.ok(Number.isInteger(m.score[side]) && m.score[side] >= 0 && m.score[side] < 150,
        `score.${side} = ${m.score[side]}`);
    }
    assert.ok(m.score.home + m.score.away > 0, 'someone scored');
    assert.deepEqual(E.playAIMatch(a, b, seed).score, m.score, 'same seed, same result');
  }
});

test('a managed match runs to full time with three quarter breaks', () => {
  const L = E.makeLeague(123);
  const [a, b] = L.clubs;
  const { m, breaks } = playManaged(a, b, 7);
  assert.equal(breaks, 3);
  const s = E.managedMatchSummary(m);
  assert.equal(s.ourScore, m.score.home);
  assert.equal(s.theirScore, m.score.away);
  assert.equal(playManaged(a, b, 7).m.score.home, m.score.home, 'same seed, same result');
});

test('a league survives serialise → JSON → revive', () => {
  const L = E.makeLeague(321);
  const raw = JSON.parse(json(E.serialiseLeague(L)));
  const back = E.reviveLeague(raw);
  assert.equal(json(E.serialiseLeague(back)), json(E.serialiseLeague(L)));
});

test('saves are stamped with the current version; junior-game saves are not read', () => {
  const save = E.makeSave('test', E.makeLeague(5), { name: 'Coach' });
  assert.equal(save.version, E.SAVE_VERSION);
  assert.equal(E.migrateSave(JSON.parse(json(save))).version, E.SAVE_VERSION);
  for (const v of [9, 12, 13]) assert.equal(E.migrateSave(JSON.parse(json({ ...save, version: v }))), null, `v${v}`);
});

test('the bib record survives a save and reload', () => {
  const L = E.makeLeague(8);
  const p = L.clubs[0].team.players[0];
  E.addBibQuarters(p, 'C', 7);
  const back = E.reviveLeague(JSON.parse(json(E.serialiseLeague(L))));
  assert.equal(back.clubs[0].team.players[0].bibQuarters.C, 7);
});

test('a girl comes to prefer the bib she plays, and grows at home in it', () => {
  const p = structuredClone(E.makeLeague(9).clubs[0].team.players.find((x) => x.pos === 'WD'));
  assert.equal(E.preferredPos(p), 'WD');
  const before = E.bibFamiliarity(p, 'GD');
  assert.equal(before, 0);
  E.addBibQuarters(p, 'GD', 40);                 // most of a season
  assert.equal(E.preferredPos(p), 'WD', 'not yet');
  assert.ok(E.bibFamiliarity(p, 'GD') > 0.07);
  E.addBibQuarters(p, 'GD', 30);                 // past her years at WD
  assert.equal(E.preferredPos(p), 'GD');
  assert.ok(E.suitability(p, 'GD') > E.suitability({ ...p, bibQuarters: { WD: 60 } }, 'GD'));
});

test('new girls usually suit their own bib best', () => {
  let gems = 0, n = 0;
  for (let s = 1; s <= 20; s++) for (const c of E.makeLeague(s * 31).clubs) for (const p of c.team.players) {
    const a = p.hidden.aptitude;
    if (E.POS_ORDER.some((pos) => a[pos] > a[p.pos])) gems++;
    n++;
  }
  const share = gems / n;
  assert.ok(share > 0.06 && share < 0.15, `hidden better bib for ${(100 * share).toFixed(1)}%`);
});

/* FINGERPRINT. Pins exact results, so any change to the engine's behaviour
   fails here. That is the point: if the change was intended, update these
   numbers in the same commit and say why in the message. */
const fingerprint = () => {
  const L = E.makeLeague(123);
  const [a, b, c] = L.clubs;
  return {
    ab42: E.playAIMatch(a, b, 42).score,
    bc7: E.playAIMatch(b, c, 7).score,
    managed7: playManaged(a, b, 7).m.score,
    wary10: playManaged(a, b, 10, Object.fromEntries(a.team.players.map((p) => [p.id, 0]))).m.score,
  };
};
/* Under each engine the manager can choose (the options panel). */
const withEngine = (engine, fn) => {
  const was = E.matchEngine();
  E.setMatchEngine(engine);
  try { return fn(); } finally { E.setMatchEngine(was); }
};
test('engine fingerprint', () => {
  assert.deepEqual(withEngine('emulate', fingerprint), FINGERPRINT);
  assert.deepEqual(withEngine('chain', fingerprint), CHAIN_FINGERPRINT);
});

/* Updated for development plan phase 2 (3 Dec 2026): new aptitude rolls,
   experience in a bib, positional fit in the live match, BASE_SHOT 0.555.
   Updated for phase 5: temperament in the live match.
   Updated 5 Dec 2026 for attitude to other bibs: a girl who is not in her
   preferred bib brings less of herself to it if she is a specialist.
   Updated 6 Dec 2026: fatigue depends on the bib (POSITION_WORKLOAD): the C
   tires fastest, GS and GK slowest. Goals per AI match 40.6 -> 41.1.
   Updated 8 Dec 2026: the all-rounder (about 1 girl in 40), who suits every
   bib nearly as well as her best and gives full effort in all of them. One
   of these clubs has one, and the AI coach now plays her where she is
   needed.
   Updated 9 Dec 2026 for trust plan phase 5: trust on court. ab42, bc7 and
   managed7 do not move, because AI sides carry no trust and a managed side
   with no trust map plays exactly as before (0.5 is neutral). wary10 is new:
   a managed match (seed 10) with a squad that does not trust the coach at all,
   so a change to how trust plays shows here.
   Updated 9 Dec 2026 for sister bibs (WD-C, C-WA, GA-GS, GD-GK): a girl in a
   sister of her own bib keeps most of her fit and minds it less. Goals per
   AI match 40.2 -> 40.7.
   Updated 12 Dec 2026: players are generated with a seeded Fisher-Yates
   shuffle (career.js `shuffled`) instead of sort(() => rng() - 0.5), whose
   number of draws depended on the JavaScript engine. Every generated player
   after the first lapse shuffle differs, so league 123's squads, and these
   scores, are new. The match engine is unchanged.
   Updated 14 Dec 2026 for the adult game: every player is 18 to 30, made
   straight at her age (makeAdult) with her skills as rolled, so the emulate
   scores are back to what they were for the same players as juniors. The
   chain engine's change is height: it is now read on the adult scale
   (chain.js heightOf). Goals per AI match at the bottom level 43.1. */
const FINGERPRINT = {
  ab42: { home: 20, away: 15 },
  bc7: { home: 27, away: 11 },
  managed7: { home: 19, away: 14 },
  wary10: { home: 14, away: 17 },
};
/* The same four matches under the pass-chain engine (chain.js through
   chain-live.js), the default since 12 Dec 2026.
   Updated 12 Dec 2026 for handedness in the pass chain. At U13 its terms are
   a few hundredths of a logit, but any that tips one draw changes the rest of
   the match: wary10 moves most. League scoring is unchanged (measured over
   300 paired matches at four levels).
   Updated 13 Dec 2026 for the match clock: a quarter ends at the hooter
   instead of after 28 possessions, so these matches have a different number
   of possessions. Goals per AI match 41.1 -> 41.2 over 200 fixtures.
   Updated 13 Dec 2026: centre passes alternate, as in netball, instead of
   going to the side that conceded. Goals per AI match 41.2 -> 40.8; the mean
   winning margin 4.7 -> 6.2, because a goal from a won ball is now often
   followed by the scorer's own centre pass.
   Updated 14 Dec 2026: team intent. A GA who is no threat in the circle lets
   her GD double the GS; the old blanket emphasis bonuses are gone; and a
   computer side picks its own priority from the score and the clock. Goals
   per AI match 40.8 -> 40.1; mean winning margin 6.2 -> 5.1.
   Updated 15 Dec 2026: any ball into the circle is a feed, and one from the
   centre third is read better and arrives less free (LONG_FEED, LONG_CLOSE);
   the screen takes time to form, and a side hanging high is caught out on
   the break. Goals per AI match 40.1 -> 37.6; mean winning margin 5.1 -> 4.7.
   Updated 15 Dec 2026: a defending side's keepers drop deep and its screen
   is a wall at the attacking transverse line (computer sides defending a
   late lead). Then the attacking GA holds her place in the circle only by
   beating her GD, and team intent tires the bibs that do the running.
   Goals per AI match 37.6 -> 37.3.
   Updated 15 Dec 2026: a side protecting a lead with defence set runs the
   clock (protecting, MANAGE_*).
   Updated 15 Dec 2026: in flight the receiver's marker closes the gap,
   more for a long ball and less for a short one (CLOSE_RATE, CLOSE_SPEED,
   replacing LONG_CLOSE for long feeds only).
   Updated 15 Dec 2026: outside the circle each receiver and her marker play
   a duel (duelOf): the marker's stance, goal-side or fronting, against the
   receiver's lead, back, across or forward, sets her separation and whether
   the marker is in the ball's path. It replaces PATIENT_SHOW, ZONE_GIVE and
   INTENT_SUPPORT. Goals per AI match 37.3 -> 41.6.
   Updated 15 Dec 2026: a help defender reads a pass by how far it has flown
   when it reaches her, and adults make half the unforced errors of the
   under-13s the bases were fitted to (MATURITY). Possessions lost 41% -> 34%;
   goals per AI match 41.6 -> 43.8.
   Updated 15 Dec 2026: the duel in the circle (keeper behind or in front,
   shooter out, holding or rolling), and every duel counted against par
   (DUEL_PAR) so that it adds no separation on average. Keepers dropped deep
   play behind their shooters. Goals per AI match 43.8 -> 45.5.
   Updated 15 Dec 2026: the duel gives nobody a step. The stance picks the
   contest (sighted, blind, body, speed) and skill and attention decide it;
   attention comes from temperament and tiredness; a lead back is caught a
   band nearer her own end. INTENT_SHOW removed. Goals per AI match 45.5 -> 44.9.
   Updated 15 Dec 2026: the fronting, leading and circle briefs act in the
   duel (her stance, or her move) instead of adding separation; a goal-side
   marker who sees the lead is level with the catch, not behind it; a ball
   to the run behind a fronting marker is a lob; MATURITY 0.5 -> 0.35.
   Updated 16 Dec 2026: decision speed, a new attribute. A passer's
   misjudgement on her first look grows or shrinks with her decisions
   (DECIDE_W) and fades with every half-second she holds (DECIDE_LOOK).
   "Show for the ball" is the plain lead. Possessions lost 34.2% -> 34.1%.
   Updated 19 Dec 2026: thirteen instructions removed after the review with
   the designer (docs/instructions-review.md); a marker's own switching
   understanding now takes a share off a set play's bonus (SWITCH_READ), as
   the switching briefs did. Possessions lost 34.1% -> 34.2%.
   Updated 19 Dec 2026: the on-ball briefs rebuilt to the review (safe ball:
   no long pass; wait and look up first: read every option and hold until
   the picture is clear; throw it early: a hurried release), the defence
   settles while the ball is held (HOLD_CLOSE) and the turnover edge fades
   while it is held (TRANSITION_FADE). Possessions lost 34.2% -> 35.7%, all
   of it from AI coaches giving these briefs where they do not suit.
   Updated 19 Dec 2026: a passer's judgement counts for more. Her
   misjudgement grows with the square of how far her vision is short of
   perfect (JUDGE_TOP 1.0, JUDGE_POW 2) and her decisions weigh more
   (DECIDE_W 0.6 -> 1.0). An average side plays as before (possessions lost
   35.7% -> 35.9%); a side with vision and decisions 16 against one with 4
   now scores 14 more goals per 100 possessions, not 6. Her misjudgement of
   each option is drawn once per catch and shrinks as she holds (a second
   look corrects the first), and "wait for the better ball" holds only on a
   close call (WAIT_CLOSE). Possessions lost 35.8%.
   Updated 19 Dec 2026: AI coaches brief by suitability (briefSuits), not by
   the teaching ladder, and read who each girl is up against. A careful
   coach's briefs now gain the side about half a goal per 100 possessions at
   each end (they cost 0.4 before). Possessions lost 35.8%, the same as with
   no briefs at all.
   Updated 19 Dec 2026: an AI coach sees the right brief only as often as
   her judgement allows (coachJudgement: grows with her seasons coaching,
   never above 80%); otherwise she gives one within reach, or none,
   regardless of whether it suits.
   Updated 19 Dec 2026: the briefs without the ball rebuilt to the review
   (go the moment we win it, cover across, give her room, hold the width).
   "Watch for trouble" was dropped, and with it the idea that a side losing
   the ball has its C and WD caught upfield: the girls they mark were being
   marked by them until the ball was lost.
   Updated 20 Dec 2026, stage 4: outside the circle a marker reads the duel
   and chooses her stance (STANCE_NOISE) instead of drawing it; "Get in front
   of her" (now tier 1) takes the guess away, "Stay goal-side" (now tier 2)
   holds even on the break, "Force her onto her weak side" replaces "Front
   her and force her wide", and "Show for the ball" makes her the obvious
   option for the passer. Markers who read the duel won more of it
   (possessions lost 34.5% -> 36.0%); SEP_BIAS 0.35 -> 0.45 brings it back.
   Updated 20 Dec 2026, stage 5: forcing wide is the default habit of a WD
   or GD who understands denying the front well enough (CHAN_MIN), with its
   counters: the inside roll, the pocket feed, the give-and-go and
   penalties. Possessions lost 34.8%.
   Updated 20 Dec 2026: "Cover across" judged a defender's ground in the
   attacking side's bands, so a GD could double a GA only where the GA could
   not go. Fixed (defGround).
   Updated 20 Dec 2026: six instructions that never showed their benefit
   were removed (Wait for the better ball, Throw it early, Look up first,
   Get in front of her, Cover across, Hold the width), so AI coaches brief
   differently. SEP_BIAS 0.45 -> 0.47 keeps possessions lost at 34.7%.
   Updated 20 Dec 2026: a possession going nowhere goes stale anywhere on
   court, not only in the attacking third (STALE): the pass sideways or
   back is easier to read (SETTLE) and she risks more to go forward (URGE).
   A possession of 40 to 70 passes was about one in 1,000; the longest in
   41,000 is now 16. Possessions lost 34.3%.
   Updated 21 Dec 2026: adult heights, constant, by position (career.js
   adultHeight), and height measured over the adult range (heightOf: 160 to
   195 cm). Possessions lost 34.1% -> 33.7% over 24 AI matches.
   Updated 22 Dec 2026: the court is the default engine (K.GEO 1), fitted to
   the adult evidence on 21 Dec 2026: an adult match, about 180 possessions
   and 80 goals. (The managed side in these matches has no playbook, no
   drilling and no briefs, so it trails the AI side on either engine.)
   Updated 22 Dec 2026: the team priority on the court is what the players
   do, each when it suits (placeOf), with no intent terms; AI coaches set
   one when chasing or protecting late, so every match here moves.
   Updated 24 Dec 2026: a ball won at the catch belongs to the defender who
   got there first, not always to the receiver's marker, so another girl can
   start the next possession. No odds changed: over 160 matches no fitted
   figure moved beyond its noise (docs/mechanistic-audit.md).
   Updated 26 Dec 2026: "protect the circle edge" is a real plan on the court.
   Only bc7 moves: its away club is the one here that plays it. The size of
   that move is chance: over 280 pairs of club matches the side playing it let
   in 1.0 ± 0.5 fewer goals than one on one (docs/pressure-the-feed.md).
   Updated 26 Dec 2026: each computer's coach chooses a role for its GA
   (content.js coachGaRole). The engine is unchanged: with every GA a second
   shooter, ab42 and bc7 are still 43-46 and 46-42. */
const CHAIN_FINGERPRINT = {
  ab42: { home: 34, away: 27 },   // 26 Dec 2026: the home club is Trafford Thunder now (it was Trafford Juniors); the name seeds the match. Nothing else moved.
  bc7: { home: 21, away: 47 },
  managed7: { home: 43, away: 32 },
  wary10: { home: 35, away: 39 },
};

test('centre court tires fastest, and stamina matters most there', () => {
  const w = E.POSITION_WORKLOAD;
  assert.ok(w.C > w.WA && w.WA > w.GA && w.GA > w.GS, 'C > WA > GA > GS');
  const mean = E.POS_ORDER.reduce((a, p) => a + w[p], 0) / E.POS_ORDER.length;
  assert.ok(Math.abs(mean - 1) < 0.03, `average workload ${mean.toFixed(3)} stays about 1`);
  // A fit and an unfit girl: the gap between them is widest at C.
  const cost = (pos, stamina) => E.workloadOf(pos) * (1.45 - 0.045 * stamina);
  assert.ok(cost('C', 6) - cost('C', 18) > cost('GK', 6) - cost('GK', 18));
  assert.ok(E.workloadAcross({ C: 2, GK: 2 }) === (w.C + w.GK) / 2);
});

test('height is shown as a word, against adult netballers', () => {
  assert.equal(E.heightWord(175, 25), 'Medium');
  assert.equal(E.heightWord(160, 25), 'Very short');
  assert.equal(E.heightWord(190, 25), 'Very tall');
  // Adults: her age does not change the word.
  assert.equal(E.heightWord(183, 19), E.heightWord(183, 31));
});

/* DOUBLING UP IS DELIBERATE (decided 3 Dec 2026, plan item G3). When a girl's
   individual focus is the same session as the squad session, BOTH slots get the
   ×1.35 focus bonus: 2.7 squad sessions' worth, not 2.35. Keep this unless the
   decision changes. */
test('doubling up on one session counts the focus bonus in both slots', () => {
  const L = E.makeLeague(123);
  const club = L.clubs[0];
  const attr = 'accuracy';
  const p = club.team.players.find((pl) => !E.atCeiling(pl, attr) && pl.hidden.potential.byAttr[attr] - pl.attr[attr] >= 3);
  assert.ok(p, 'a girl with room to improve accuracy');
  const progress = (team, indiv) => {
    const player = structuredClone(p);
    const dev = structuredClone(club.dev[p.id]);
    dev.skillProg[attr] = 0;
    const avail = { ...club.avail[p.id], condition: 100 };
    E.trainPlayer(() => 0.5, player, dev, avail, team, indiv);
    assert.equal(player.attr[attr], p.attr[attr], 'no point gained mid-test');
    return dev.skillProg[attr];
  };
  const squadOnly = progress('passing_drill', null);
  const doubled = progress('passing_drill', 'passing_drill');
  assert.ok(squadOnly > 0);
  assert.ok(Math.abs(doubled / squadOnly - 2.7) < 1e-9, `ratio ${doubled / squadOnly}`);
});

/* G1 (fixed). The live match graded briefs with names the career layer never
   read, so a girl at or above a brief's tier learned nothing from it and was
   reported as floundering. */
test('briefs are graded with the names the career layer pays on', () => {
  const brief = 'stay_goalside'; // needs denyFront, tier 2
  const need = E.INSTRUCTIONS[brief].needs;
  const at = (tier) => E.instructionOutcome({ understanding: { [need]: tier } }, brief);
  assert.equal(at(3), 'executes');
  assert.equal(at(2), 'executes');
  assert.equal(at(1), 'stretched');
  assert.equal(at(0), 'flounders');
});

test('a girl at a brief\'s tier carries it out in a live match', () => {
  const L = E.makeLeague(123);
  const club = L.clubs.find((c) => c.isPlayer);
  const opp = L.clubs.find((c) => !c.isPlayer);
  const lineup = E.aiLineup(club.team, club.avail, null);
  const brief = 'stay_goalside';
  const need = E.INSTRUCTIONS[brief].needs;
  const id = lineup.GD;
  const p = club.team.players.find((x) => x.id === id);
  p.understanding[need] = 2;           // exactly the brief's tier
  p.hidden.tierCap[need] = 3;          // room to learn
  club.dev[id].tierProg[need] = 0;

  const m = E.createMatch(club.team, opp.team, club.tactics, 11, lineup, { GD: brief }, opp.avail,
    { managedAvail: club.avail });
  E.centrePass(m);
  m.lastCentre = 'away';
  while (!m.finished) {
    if (m.awaitingLineup) E.applyLineup(m, m.homeLineup, { GD: brief });
    E.tick(m);
  }
  assert.equal(m.participation.home[id].instructions[brief].outcome, 'executes');

  const news = E.processMatchEnd(E.makeSeededRng(1), m, club);
  const text = JSON.stringify(news);
  assert.ok(!text.includes(`${p.name} could not carry out`), 'not reported as floundering');
});

/* Adults (21 Dec 2026): her height is her own and constant. Ageing her
   changes neither her height nor, through growth, her speed. */
test('an adult does not grow: her height is constant as she ages', () => {
  const L = E.makeLeague(123);
  for (const club of L.clubs) {
    for (const src of club.team.players) {
      const p = structuredClone(src);
      const h = p.heightCm;
      const ch = E.agePlayer(E.makeSeededRng(7), p, 3);
      assert.equal(p.heightCm, h, `${p.name} kept her height`);
      assert.equal(ch.grew, 0);
    }
  }
});

/* G4 (fixed). Every quarter used to be credited to the bib she wore most, so
   two quarters at WA and two at C taught only one of them. */
test('match experience credits every bib she wore', () => {
  const L = E.makeLeague(123);
  const club = L.clubs.find((c) => c.isPlayer);
  const opp = L.clubs.find((c) => !c.isPlayer);
  const lineup = E.aiLineup(club.team, club.avail, null);
  const id = lineup.WA;
  const p = club.team.players.find((x) => x.id === id);
  for (const k of Object.keys(p.attr)) p.hidden.potential.byAttr[k] = 20; // room everywhere
  const dev = club.dev[id];
  for (const k of Object.keys(p.attr)) dev.skillProg[k] = 0;

  const m = E.createMatch(club.team, opp.team, club.tactics, 5, lineup, {}, opp.avail,
    { managedAvail: club.avail });
  E.centrePass(m);
  m.lastCentre = 'away';
  while (!m.finished) {
    if (m.awaitingLineup) {
      // At half time she swaps WA for C.
      const lu = { ...m.homeLineup };
      if (m.quartersPlayed[id] === 2) [lu.WA, lu.C] = [lu.C, lu.WA];
      E.applyLineup(m, lu, {});
    }
    E.tick(m);
  }
  assert.deepEqual(m.participation.home[id].positions, { WA: 2, C: 2 });

  const before = { ...p.attr };
  E.processMatchEnd(E.makeSeededRng(3), m, club);
  const gained = (k) => (p.attr[k] - before[k]) * 100 + (dev.skillProg[k] || 0);
  for (const k of ['leading', 'feed', 'driving']) assert.ok(gained(k) > 0, `WA's ${k} gained`);
  for (const k of ['stamina', 'accuracy']) assert.ok(gained(k) > 0, `C's ${k} gained`);
  // Since P3.1 a little reaches every attribute, but far less than her bibs' own.
  assert.ok(gained('marking') < gained('feed') / 3, 'little for a bib she did not wear');
});

test('the news says a girl improved, not where she improved', () => {
  const L = E.makeLeague(123);
  const club = L.clubs.find((c) => c.isPlayer);
  const opp = L.clubs.find((c) => !c.isPlayer);
  const lineup = E.aiLineup(club.team, club.avail, null);
  for (const id of Object.values(lineup)) {
    const p = club.team.players.find((x) => x.id === id);
    for (const k of Object.keys(p.attr)) { p.hidden.potential.byAttr[k] = 20; club.dev[id].skillProg[k] = 99.9; }
  }
  const m = E.createMatch(club.team, opp.team, club.tactics, 5, lineup, {}, opp.avail, { managedAvail: club.avail });
  E.centrePass(m);
  while (!m.finished) { if (m.awaitingLineup) E.applyLineup(m, { ...m.homeLineup }, {}); E.tick(m); }
  const news = E.processMatchEnd(E.makeSeededRng(3), m, club) || [];
  const texts = (Array.isArray(news) ? news : news.news || []).map((n) => n.text || '');
  assert.ok(texts.some((t) => / up to \d+\.$/.test(t)), 'some skill went up');
  for (const t of texts) assert.ok(!/match experience|learned from doing|in the middle of the match/.test(t), t);
});

/* P2.3: positional fit counts in the live match. */
test('a girl plays her own bib at full value and a strange one for less', () => {
  for (const c of E.makeLeague(77).clubs) for (const p of c.team.players) {
    const own = fitFactor(p, p.pos);
    assert.ok(own > 0.97, `${p.name} at ${p.pos}: ${own}`);
    for (const pos of E.POS_ORDER) {
      const f = fitFactor(p, pos);
      /* 0.83 was the floor before attitude to bibs: a specialist in a bib
         that is not hers now gives up to 5% more. */
      assert.ok(f >= 0.79 && f <= 1, `${p.name} at ${pos}: ${f}`);
    }
  }
  const p = structuredClone(E.makeLeague(77).clubs[0].team.players.find((x) => x.pos === 'GK'));
  p.hidden.aptitude.GS = 0.6;
  assert.ok(fitFactor(p, 'GS') < 0.92, 'a keeper at goal shooter is worth less');
  E.addBibQuarters(p, 'GS', 80);
  assert.ok(fitFactor(p, 'GS') > fitFactor({ ...p, bibQuarters: { GK: 60 } }, 'GS'), 'experience at GS helps');
});

/* P3.1: a match teaches by what it was. */
import { matchLessonValue, matchLesson, instructionNews } from '../src/career.js';

test('the first quarter of a match teaches most, and four quarters are worth four', () => {
  assert.equal(matchLessonValue(4, null), 1);
  assert.equal(matchLessonValue(1, null), 1.15);
  assert.ok(Math.abs(matchLessonValue(4, { involvement: 1.1, challenge: 1.2 }) - 1.32) < 1e-9);
});

test('match growth reaches beyond her bib\'s key attributes, mostly not', () => {
  const p = structuredClone(E.makeLeague(4).clubs[0].team.players.find((x) => x.pos === 'GS'));
  for (const k of Object.keys(p.attr)) { p.attr[k] = 8; p.hidden.potential.byAttr[k] = 20; }
  const dev = { skillProg: {}, matchMinutes: 0 };
  E.applyMatchExperience(() => 0.5, p, dev, 4, 'GS');
  const keys = E.POS_KEY_ATTRS.GS;
  const key = keys.reduce((s, k) => s + (dev.skillProg[k] || 0), 0);
  const all = Object.values(dev.skillProg).reduce((s, v) => s + v, 0);
  assert.ok(dev.skillProg.marking > 0, 'a goal shooter learns a little marking');
  assert.ok(Math.abs(key / all - 0.85) < 0.02, `key share ${(key / all).toFixed(3)}`);
});

test('involvement and challenge stay in their ranges', () => {
  const L = E.makeLeague(123);
  const [a, b] = L.clubs;
  const m = E.playAIMatch(a, b, 42);
  for (const [isHome, team] of [[true, a.team], [false, b.team]]) {
    for (const p of team.players) {
      const part = m.participation[isHome ? 'home' : 'away'][p.id];
      if (!part || !part.quarters) continue;
      const { involvement, challenge } = matchLesson(m, p, part, isHome);
      assert.ok(involvement >= 0.85 && involvement <= 1.15, `involvement ${involvement}`);
      assert.ok(challenge >= 0.9 && challenge <= 1.2, `challenge ${challenge}`);
    }
  }
});

/* December 2026: understanding is learned by playing and in training, never
   from a brief. A quarter in a bib teaches what that bib lives with, less at
   each tier, as a session does. */
test('match experience teaches her bib\'s understanding, less at each tier; a brief teaches nothing', () => {
  const run = (pos, cur) => {
    const p = structuredClone(E.makeLeague(6).clubs[0].team.players[0]);
    for (const k of Object.keys(p.understanding)) { p.understanding[k] = cur; p.hidden.tierCap[k] = 3; }
    const dev = { skillProg: {}, tierProg: {}, matchMinutes: 0 };
    E.applyMatchExperience(() => 0.5, p, dev, 4, pos);
    return dev.tierProg;
  };
  const gk = run('GK', 0), gs = run('GS', 0), gk2 = run('GK', 2);
  assert.ok(gk.reboundBox > 0 && gk.denyFront > 0, 'a keeper learns to box out and front');
  assert.equal(gk.circleWork, undefined, 'a keeper learns nothing about working the circle');
  assert.ok(gs.circleWork > 0 && gs.reboundBox === undefined);
  assert.ok(Math.abs(gk2.denyFront / gk.denyFront - 1 / 2.1) < 1e-9, `tier 2 vs 0: ${gk2.denyFront / gk.denyFront}`);

  const L = E.makeLeague(6);
  const club = L.clubs.find((c) => c.isPlayer);
  const p = club.team.players[0];
  const before = structuredClone(club.dev[p.id].tierProg);
  const brief = (outcome) => ({ participation: { home: { [p.id]: {
    playerId: p.id, quarters: 4, instructions: { stay_goalside: { key: 'stay_goalside', outcome, ticks: 1, quarters: 4 } },
  } } } });
  assert.deepEqual(instructionNews(brief('stretched'), club), []);
  assert.equal(instructionNews(brief('flounders'), club).length, 1, 'a brief beyond her is reported');
  assert.deepEqual(club.dev[p.id].tierProg, before);
});

/* Phase 4: real time. Three seasons a year, a birthday each, bands by age. */
test('a new squad is all adults, 18 to 30', () => {
  const ages = E.makeLeague(31).clubs.flatMap((c) => c.team.players.map((p) => p.age));
  assert.ok(ages.every((a) => a >= 18 && a <= 30), `ages ${Math.min(...ages)}-${Math.max(...ages)}`);
  assert.ok(new Set(ages).size >= 8, 'a spread of ages');
  const heights = E.makeLeague(31).clubs.flatMap((c) => c.team.players.map((p) => p.heightCm));
  assert.ok(Math.min(...heights) >= 155 && Math.max(...heights) <= 200, `heights ${Math.min(...heights)}-${Math.max(...heights)}`);
});

test('every start level offers Trafford, at that level\'s strength', () => {
  E.START_LEVELS.forEach((lvl, i) => {
    const L = E.makeLeague(7, 0, i);
    assert.equal(L.tier, lvl.tier);
    assert.equal(L.division, lvl.div);
    assert.equal(E.playerClub(L).name, E.HOME_CLUB);
    assert.ok(E.HOME_CLUB.startsWith('Trafford'));
    assert.deepEqual(L.clubs.map((c) => c.name), E.startingClubNames(i));
  });
  const low = E.startingStrengths(0), high = E.startingStrengths(3);
  assert.ok(high[0] > low[7], 'the weakest national side is stronger than the best local one');
});

test('every player is a year older after each season, wherever she is', () => {
  const L = E.makeLeague(32);
  const you = E.playerClub(L);
  const extra = structuredClone(L.clubs[1].team.players[0]);
  you.development = [extra];
  const all = () => L.clubs.flatMap((c) => E.everyGirlOf(c));
  const before = new Map(all().map((p) => [p.id, p.age]));
  E.advanceSeason(L);
  for (const p of all()) {
    if (!before.has(p.id)) continue;             // replacements and new clubs
    assert.equal(p.age, before.get(p.id) + 1, `${p.name}`);
  }
});

test('adults do not grow: a birthday never changes her height', () => {
  const p = structuredClone(E.makeLeague(51).clubs[0].team.players[0]);
  const h = p.heightCm;
  const rng = E.makeSeededRng(3);
  for (let i = 0; i < 12; i++) assert.equal(E.agePlayer(rng, p, 1).grew, 0);
  assert.equal(p.heightCm, h);
  const L = E.makeLeague(52);
  const before = new Map(L.clubs.flatMap((c) => c.team.players).map((p) => [p.id, p.heightCm]));
  for (let s = 0; s < 6; s++) {
    const r = E.advanceSeason(L);
    assert.deepEqual(r.growth, [], 'nobody grew');
  }
  for (const p of L.clubs.flatMap((c) => c.team.players)) if (before.has(p.id)) assert.equal(p.heightCm, before.get(p.id), p.name);
});

test('an adult is made at her age: skills as rolled, room to improve shrinking with age', () => {
  const players = [0, 1, 2, 3, 4].flatMap((s) => E.makeLeague(60 + s).clubs.flatMap((c) => c.team.players));
  const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const avg = (k) => mean(players.map((p) => p.attr[k]));
  assert.ok(Math.abs(avg('speed') - avg('shooting')) < 0.5, `speed ${avg('speed')} v shooting ${avg('shooting')}: growing up must not inflate the physical skills`);
  const room = (p) => mean(Object.keys(p.attr).map((k) => p.hidden.potential.byAttr[k] - p.attr[k]));
  const young = mean(players.filter((p) => p.age <= 21).map(room));
  const old = mean(players.filter((p) => p.age >= 29).map(room));
  assert.ok(young > 3 && old < 1.5, `room: ${young.toFixed(1)} at 18-21, ${old.toFixed(1)} at 29+`);
  const team = E.makeTeam(9, 'T', 11, '#000');
  assert.ok(team.players.every((p) => p.age >= 18 && p.heightCm >= 155), 'makeTeam makes adults');
});

test('one season a year, with birthdays spread across its weeks', () => {
  assert.equal(E.SEASONS_PER_YEAR, 1);
  const players = E.makeLeague(54).clubs.flatMap((c) => c.team.players);
  const weeks = new Set(players.map((p) => E.birthWeekOf(p)));
  assert.ok([...weeks].every((w) => w >= 1 && w <= 14) && weeks.size > 10, 'birthdays spread across the season');
});

test('rivals go up and down by the table when the managed club stays put', () => {
  const L = E.makeLeague(55, 0, 1);   // County League Division 2
  const table = E.leagueTable(L);
  const you = E.playerClub(L);
  // Put the managed club mid-table, as if she finished fourth.
  const order = [table[0], table[1], table[2], you, ...table.filter((c) => c !== you).slice(3)].filter((c, i, a) => a.indexOf(c) === i);
  const before = order.map((c) => c.name);
  const moves = E.moveRivals(E.makeSeededRng(2), L, order, 2, 'D2');
  // County D2: the top two go up, the bottom two drop to the Local League.
  assert.deepEqual(moves.map((m) => m.action), ['PROMOTE', 'PROMOTE', 'RELEGATE', 'RELEGATE']);
  assert.deepEqual(moves.map((m) => m.outgoing), [before[0], before[1], before[6], before[7]]);
  const names = L.clubs.map((c) => c.name);
  assert.equal(new Set(names).size, 8, 'no club twice');
  for (const m of moves) { assert.ok(names.includes(m.incoming)); assert.ok(!names.includes(m.outgoing)); }
  assert.ok(names.includes(you.name) && you.isPlayer);
  for (const c of L.clubs.filter((c) => moves.some((m) => m.incoming === c.name))) {
    assert.ok(c.team.players.every((p) => c.avail[p.id] && c.dev[p.id] && p.age >= 18));
  }
});

test('no age groups: a club climbs the levels by winning its league', () => {
  assert.deepEqual(E.applyMovement(1, 'D2', 1), { action: 'PROMOTE', tier: 1, div: 'D1' });
  assert.deepEqual(E.applyMovement(1, 'D2', 8), { action: 'RETAIN', tier: 1, div: 'D2' });
  assert.deepEqual(E.applyMovement(1, 'D1', 2), { action: 'PROMOTE', tier: 2, div: 'D2' });
  assert.deepEqual(E.applyMovement(2, 'D2', 7), { action: 'RELEGATE', tier: 1, div: 'D1' });
  assert.deepEqual(E.applyMovement(3, 'D1', 1), { action: 'PROMOTE', tier: 4, div: 'D2' });
  assert.deepEqual(E.applyMovement(4, 'D2', 8), { action: 'RELEGATE', tier: 3, div: 'D1' });
  assert.deepEqual(E.applyMovement(4, 'D1', 1), { action: 'PROMOTE', tier: 4, div: 'NSL' });
  assert.deepEqual(E.applyMovement(4, 'NSL', 8), { action: 'RELEGATE', tier: 4, div: 'D1' });
  assert.equal(E.divisionName(4, 'NSL'), 'Premiership');

  const L = E.makeLeague(4242);
  for (let s = 1; s <= 9; s++) assert.equal(E.advanceSeason(L).graduated, false);
});

test('stepping up a level brings a new league from further afield', () => {
  const L = E.makeLeague(4243);
  L.division = 'D1';
  const you = E.playerClub(L);
  you.record.pts = 99;                       // top of the table
  const r = E.advanceSeason(L);
  assert.equal(L.tier, 2);
  assert.equal(L.division, 'D2');
  assert.ok(r.levelChange);
  assert.equal(E.playerClub(L).name, E.HOME_CLUB);
  const county = E.CLUB_POOLS.county.clubs;
  for (const c of L.clubs.filter((x) => !x.isPlayer)) assert.ok(county.includes(c.name), c.name);
});

test('seniors peak, then decline; vision keeps opening longer', () => {
  const p = structuredClone(E.makeLeague(35).clubs[0].team.players[0]);
  E.setAge(E.makeSeededRng(1), p, 28);
  for (const k of Object.keys(p.attr)) { p.attr[k] = 15; p.hidden.potential.byAttr[k] = 15; }
  const rng = E.makeSeededRng(2);
  for (let i = 0; i < 8; i++) E.agePlayer(rng, p, 1);   // 28 to 36
  const physical = ['speed', 'stamina', 'driving', 'rebounding'];
  assert.ok(physical.reduce((s, k) => s + p.attr[k], 0) < 60, 'physical decline by 36');
  assert.equal(p.attr.vision, 15, 'vision does not decline');
  assert.ok(p.hidden.potential.byAttr.vision >= 15);
  assert.equal(E.headroomForYear(30, false), 0);
  assert.ok(E.headroomForYear(30, true) > 0, 'craft ceilings still open at 30');
});

test('retirement starts at 30 and rises', () => {
  assert.equal(E.retireChance(29), 0);
  assert.ok(Math.abs(E.retireChance(30) - 0.15) < 1e-9);
  assert.ok(E.retireChance(33) > E.retireChance(31));
  assert.equal(E.retireChance(50), 0.8);
});

test('your squad loses at most two to retirement a year, and keeps ten', () => {
  const L = E.makeLeague(36);
  L.tier = 4; L.seasonNo = 3;
  const you = E.playerClub(L);
  for (const p of you.team.players) p.age = 40;
  const r = E.advanceSeason(L);
  assert.ok(r.retired.length <= 2 && r.retired.length > 0, `${r.retired.length} retired`);
  assert.ok(you.team.players.length >= 10);
});

/* P4.3: soft ceilings. */
test('work past a ceiling still pays, slowly, and lifts the ceiling', () => {
  const p = structuredClone(E.makeLeague(37).clubs[0].team.players[0]);
  p.attr.accuracy = 12; p.hidden.potential.byAttr.accuracy = 12;
  const dev = { skillProg: {}, tierProg: {}, lapseProg: {}, seasonsTrained: 3, matchMinutes: 0 };
  const rate = E.learningRate(p, 'accuracy', dev);
  assert.ok(rate > 0 && rate < 0.3, `rate at the ceiling ${rate}`);
  for (let w = 0; w < 60 && p.attr.accuracy === 12; w++) {
    E.trainPlayer(() => 0.5, p, dev, { status: 'available', condition: 100 }, 'passing_drill', 'passing_drill');
  }
  assert.equal(p.attr.accuracy, 13);
  assert.equal(p.hidden.potential.byAttr.accuracy, 13);
});

/* Every reason a girl can be unavailable has a label, or the team sheet shows
   her as pickable with no reason given (found in a season play-through:
   'absent' had none). */
test('every absence reason the game sets has a label', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL('../src/career.js', import.meta.url), 'utf8');
  const set = new Set([...src.matchAll(/av\.reason = '([a-z_]+)'/g)].map((m) => m[1]));
  assert.ok(set.size >= 4);
  for (const r of set) assert.ok(E.ABSENCE_REASONS[r] && E.ABSENCE_REASONS[r].label, `no label for '${r}'`);
});

/* Phase 5: motivation. */
function stalledGirl(drive, form) {
  const p = structuredClone(E.makeLeague(41).clubs[0].team.players[0]);
  p.hidden.outlook = { drive, busy: 0, pointToProve: 0 };
  const mor = E.newMorale();
  const dev = { improvements: 0 };
  for (let w = 0; w < 6; w++) {
    E.updateMorale(p, mor, dev, { quartersPlayed: 4, quartersAvailable: 4, playedPos: E.preferredPos(p), result: 'draw', rank: 6, form });
  }
  return mor;
}

test('a girl at her ceiling who is playing well is not unhappy by default', () => {
  for (const drive of ['social', 'steady']) {
    const mor = stalledGirl(drive, 0.75);
    assert.ok(!mor.reasons.includes('stalled'), `${drive} playing well`);
    assert.ok(mor.value >= E.MORALE_START, `${drive}: mood ${mor.value}`);
  }
  assert.ok(stalledGirl('ambitious', 0.3).reasons.includes('stalled'), 'an ambitious girl playing badly minds');
  assert.ok(stalledGirl('ambitious', 0.75).value > stalledGirl('ambitious', 0.3).value);
  assert.ok(stalledGirl('social', 0.3).value > stalledGirl('ambitious', 0.3).value, 'social girls mind least');
});

test('a happy girl gets more from training than an unhappy one', () => {
  assert.equal(E.moodUptake(E.MORALE_START), 1);
  assert.equal(E.moodUptake(null), 1);
  const run = (mood) => {
    const p = structuredClone(E.makeLeague(42).clubs[0].team.players[0]);
    p.attr.accuracy = 8; p.hidden.potential.byAttr.accuracy = 20;
    const dev = { skillProg: { accuracy: 0 }, tierProg: {}, lapseProg: {}, seasonsTrained: 0 };
    E.trainPlayer(() => 0.5, p, dev, { status: 'fit', condition: 100 }, 'passing_drill', null, null, mood);
    return dev.skillProg.accuracy;
  };
  const ratio = run(95) / run(35);
  assert.ok(Math.abs(ratio - E.moodUptake(95) / E.moodUptake(35)) < 1e-9);
  assert.ok(ratio > 1.15 && ratio < 1.35, `happy vs unhappy ${ratio.toFixed(2)}`);
});

test('work ethic shifts a little with the season, within its limits', () => {
  const p = structuredClone(E.makeLeague(43).clubs[0].team.players[0]);
  const start = p.hidden.application.training;
  E.shiftWorkEthic(p, { seasonImprovements: 5 }, { value: 90, unusedWeeks: 0 });
  assert.ok(Math.abs(p.hidden.application.training - Math.min(1.6, start + 0.06)) < 1e-9, 'a good season lifts it');
  assert.equal(p.hidden.application.trainingBase, start);
  for (let i = 0; i < 40; i++) E.shiftWorkEthic(p, { seasonImprovements: 0 }, { value: 20, unusedWeeks: 6 });
  assert.equal(p.hidden.application.training, 0.45, 'never below the floor');
  const q = structuredClone(E.makeLeague(43).clubs[0].team.players[1]);
  const before = q.hidden.application.training;
  const d = E.shiftWorkEthic(q, { seasonImprovements: 0 }, { value: 20, unusedWeeks: 6 });
  assert.ok(Math.abs(d) <= 0.15 * before + 1e-9, 'at most 15% of where she started, in a season');
});

test('temperament shows on court', () => {
  const t = (temperament, margin, gap = 0, q = 2) => temperamentOnCourt({ hidden: { temperament } }, margin, gap, q);
  assert.ok(t('battler', -8) > 1.1, 'a battler behind lifts');
  assert.ok(t('frontrunner', -8) < 0.9, 'a front-runner behind fades');
  assert.ok(t('nervy', 1, 0, 4) < 0.9, 'a nervy girl in a tight finish');
  assert.ok(t('bigGame', 0, -2) > 1.1, 'a big-game player as the underdog');
  assert.equal(t('steady', -8), 1);
});

/* Regression: a girl taken off before the last quarter crashed the end of the
   match (processMatchEnd read match.lineupHistory, which live matches lack). */
test('a match with substitutions finishes the week without error', () => {
  const L = E.makeLeague(51);
  const club = E.playerClub(L);
  const opp = L.clubs.find((c) => !c.isPlayer);
  const lineup = E.aiLineup(club.team, club.avail, null);
  const bench = club.team.players.filter((p) => !Object.values(lineup).includes(p.id));
  const m = E.createMatch(club.team, opp.team, club.tactics, 9, lineup, {}, opp.avail, { managedAvail: club.avail });
  E.centrePass(m); m.lastCentre = 'away';
  while (!m.finished) {
    if (m.awaitingLineup) {
      const lu = { ...m.homeLineup };
      if (m.quartersPlayed[lineup.GS] === 3 && bench.length) lu.GS = bench[0].id;   // GS off for the last quarter
      E.applyLineup(m, lu, {});
    }
    E.tick(m);
  }
  assert.equal(m.lineupHistory, undefined);
  assert.doesNotThrow(() => E.processMatchEnd(E.makeSeededRng(2), m, club));
});

/* G16: AI clubs develop by the manager's rules. */
test('AI briefs suit the position, and an experienced coach gives ones that suit the girl more often', () => {
  const L = E.makeLeague(61);
  const club = L.clubs.find((c) => !c.isPlayer);
  const lineup = E.aiLineup(club.team, club.avail, null);
  const suited = (experience) => {
    club.team.coach = { name: club.team.name, quality: 0.6, experience };
    let n = 0, given = 0;
    for (let seed = 1; seed <= 60; seed++) {
      for (const [pos, key] of Object.entries(aiBriefsFor(club.team, lineup, seed))) {
        const ins = E.INSTRUCTIONS[key];
        assert.ok(ins.forPos.includes(pos), `${key} suits ${pos}`);
        const p = club.team.players.find((x) => x.id === lineup[pos]);
        given++;
        const mates = Object.fromEntries(Object.entries(lineup).map(([b, id]) => [b, club.team.players.find((x) => x.id === id)]));
        if (briefSuits(key, p, pos, null, { mates }) >= AI_SUIT_MIN && ins.tier <= (p.understanding[ins.needs] ?? 0) + 1) n++;
      }
    }
    return [n / given, given / (60 * 7)];
  };
  const [old, givenOld] = suited(20), [rookie] = suited(0);
  assert.ok(old > rookie + 0.2, `experienced ${old.toFixed(2)} vs new ${rookie.toFixed(2)}`);
  assert.ok(old < 0.95, 'nobody manages it every time');
  assert.ok(givenOld > 0.5, `most girls have something a brief answers (${givenOld.toFixed(2)})`);
});

test('AI girls train, more under a careful coach, and nobody is coached perfectly', () => {
  const gain = (quality) => {
    const L = E.makeLeague(62);
    const club = L.clubs.find((c) => !c.isPlayer);
    club.team.coach = { name: club.team.name, quality };
    const total = (p, d) => Object.values(d.skillProg).reduce((a, b) => a + b, 0) + Object.values(p.attr).reduce((a, b) => a + b, 0) * 100;
    const before = new Map(club.team.players.map((p) => [p.id, total(p, club.dev[p.id])]));
    const rng = E.makeSeededRng(3);
    for (let w = 0; w < 12; w++) E.aiTrain(rng, club);
    let sum = 0;
    for (const p of club.team.players) {
      const g = total(p, club.dev[p.id]) - before.get(p.id);
      assert.ok(g > 0, `${p.name} trained at some point`);
      sum += g;
    }
    return sum;
  };
  const careful = gain(0.85), careless = gain(0.30);
  assert.ok(careful > careless * 1.1, `careful ${careful.toFixed(0)} vs careless ${careless.toFixed(0)}`);
});

test('AI girls learn from the briefs they carry', () => {
  const L = E.makeLeague(63);
  const [a, b] = L.clubs.filter((c) => !c.isPlayer);
  const tierProg = (club) => club.team.players.reduce((s, p) =>
    s + Object.values(club.dev[p.id].tierProg || {}).reduce((x, y) => x + y, 0) + Object.values(p.understanding).reduce((x, y) => x + y, 0) * 100, 0);
  const before = tierProg(b);
  const m = E.playAIMatch(a, b, 17);
  assert.ok(Object.keys(m.awayInstructions).length > 0, 'the away side carried briefs');
  E.processAIMatchEnd(E.makeSeededRng(4), m, b, false);
  assert.ok(tierProg(b) > before, 'understanding progressed');
});

/* TALKING ABOUT HER POSITION. Agreement sets her preferred position; a second
   talk inside the gap is refused; trust follows morale; the review restores
   her old bib when the advice was bad. */
test('position talk: trust, agreement, cooldown and review', () => {
  const L = E.makeLeague(321);
  const club = E.playerClub(L);
  const p = club.team.players[0];
  const from = E.preferredPos(p);
  const target = E.POS_ORDER.find((pos) => pos !== from);
  club.morale[p.id] = { ...E.newMorale(), value: 95 };
  const high = E.managerTrust(club, p);
  club.morale[p.id].value = 20;
  assert.ok(E.managerTrust(club, p) < high, 'an unhappy girl trusts less');

  /* Talk to her in successive weeks until she agrees (deterministic per week). */
  club.morale[p.id] = { ...E.newMorale(), value: 100, trustRecord: 0.3 };
  let res = null;
  for (let w = 1; w <= 60 && !(res && res.outcome === 'agreed'); w += 4) {
    L.week = w;
    res = E.positionTalk(L, p.id, target);
    assert.ok(res.ok, res.error);
    assert.equal(E.positionTalk(L, p.id, target === 'C' ? 'GS' : 'C').ok, false, 'one talk per gap');
  }
  assert.equal(res.outcome, 'agreed');
  assert.equal(E.preferredPos(p), target);
  assert.equal(E.positionTalk(L, p.id, target).ok, false);

  /* Make it bad advice, play the trial, and review. */
  const mor = club.morale[p.id];
  mor.posTalk.fitFrom = 2;
  E.addBibQuarters(p, target, 8);
  const news = E.reviewPositionTalks(club);
  assert.equal(news.length, 1);
  assert.equal(E.preferredPos(p), from, 'she goes back to her old bib');
  assert.ok(mor.trustRecord < 0.3);
  assert.equal(E.reviewPositionTalks(club).length, 0, 'reviewed once');
});


/* ATTITUDE TO OTHER BIBS. Some girls commit fully to wherever they are put,
   some less, some (specialists) much less; everyone is at full effort in her
   own bib. It shows in match play, match experience, drills and mood. */
test('attitude to bibs: hidden, deterministic, spread, and full effort at home', () => {
  const L = E.makeLeague(5);
  const n = { adaptable: 0, willing: 0, specialist: 0, allrounder: 0 };
  for (const c of L.clubs) for (const p of c.team.players) {
    const a = E.attitudeToBibs(p);
    n[a]++;
    assert.equal(E.attitudeToBibs(p), a, 'same answer every time');
    const home = E.preferredPos(p);
    assert.equal(E.bibEffort(p, home), 1);
    assert.equal(E.bibEnthusiasm(p, home), 1);
    const away = E.POS_ORDER.find((x) => x !== home && !E.areSisterBibs(x, home));
    assert.equal(E.bibEffort(p, away), E.BIB_EFFORT_BANDS[a]);
  }
  for (const k of ['adaptable', 'willing', 'specialist']) assert.ok(n[k] > 10, `some ${k} girls (${n[k]})`);
});

/* SISTER BIBS: WD-C, C-WA, GA-GS, GD-GK. Swapped between sisters a girl
   adapts well and minds less, but still a little. */
test('sister bibs: the pairs, and only those', () => {
  const pairs = [['WD', 'C'], ['C', 'WA'], ['GA', 'GS'], ['GD', 'GK']];
  for (const [a, b] of pairs) {
    assert.ok(E.areSisterBibs(a, b) && E.areSisterBibs(b, a), `${a}-${b}`);
  }
  for (const [a, b] of [['WD', 'WA'], ['GA', 'WA'], ['WD', 'GD'], ['GS', 'GK'], ['C', 'C']]) {
    assert.ok(!E.areSisterBibs(a, b), `${a}-${b} are not sisters`);
  }
});

test('sister bibs: she minds a swap less than a real move, but still some', () => {
  const L = E.makeLeague(5);
  let checked = 0;
  for (const c of L.clubs) for (const p of c.team.players) {
    const a = E.attitudeToBibs(p);
    if (a !== 'specialist' && a !== 'willing') continue;
    const home = E.preferredPos(p);
    const sister = E.SISTER_BIBS[home][0];
    const far = E.POS_ORDER.find((x) => x !== home && !E.areSisterBibs(x, home));
    const sis = E.bibEffort(p, sister);
    assert.ok(sis < 1, 'still minds a little');
    assert.ok(sis > E.bibEffort(p, far), 'but less than a real move');
    checked++;
  }
  assert.ok(checked > 10);
});

test('sister bibs: she keeps most of her fit in a sister bib', () => {
  let sisterLoss = 0, farLoss = 0, n = 0;
  for (let s = 1; s <= 6; s++) for (const c of E.makeLeague(s * 17).clubs) for (const p of c.team.players) {
    if (E.isAllRounder(p)) continue;
    const home = E.preferredPos(p);
    const base = E.suitability(p, home);
    const sisters = E.SISTER_BIBS[home];
    const fars = E.POS_ORDER.filter((x) => x !== home && !E.areSisterBibs(x, home));
    sisterLoss += sisters.reduce((t, x) => t + base - E.suitability(p, x), 0) / sisters.length;
    farLoss += fars.reduce((t, x) => t + base - E.suitability(p, x), 0) / fars.length;
    n++;
  }
  assert.ok(sisterLoss / n < 0.08, `small loss in a sister bib (${(sisterLoss / n).toFixed(3)})`);
  assert.ok(sisterLoss < farLoss / 2, 'far less than in any other bib');
});

test('sister bibs: experience in one partly carries to the other', () => {
  const p = structuredClone(E.makeLeague(9).clubs[0].team.players.find((x) => x.pos === 'GK'));
  const fresh = { ...p, bibQuarters: { GK: 0 } };
  const seasoned = { ...p, bibQuarters: { GK: 120 } };
  assert.ok(E.suitability(seasoned, 'GD') > E.suitability(fresh, 'GD'));
});

test('attitude to bibs: experience, drills and morale follow it', () => {
  const L = E.makeLeague(6);
  const girls = L.clubs.flatMap((c) => c.team.players);
  const clone = (p) => JSON.parse(JSON.stringify(p));
  const fresh = () => ({ skillProg: {}, matchMinutes: 0, improvements: 0, tierProg: {}, seasonImprovements: 0 });
  const total = (d) => Object.values(d.skillProg).reduce((a, b) => a + b, 0);
  const awayOf = (p) => E.POS_ORDER.find((x) => x !== E.preferredPos(p));

  /* The same girl, with the same random draws, learns less in a bib that is
     not hers if she is a specialist, and the same if she is adaptable. */
  const learned = (p, pos) => {
    const q = clone(p);
    const d = fresh();
    E.applyMatchExperience(E.mulberry32(9), q, d, 4, pos);
    return total(d);
  };
  for (const a of ['adaptable', 'willing', 'specialist']) {
    const p = girls.find((x) => E.attitudeToBibs(x) === a);
    const home = learned(p, E.preferredPos(p));
    const off = learned(p, awayOf(p));
    assert.ok(home > 0 && off > 0);
    if (a === 'adaptable') assert.ok(Math.abs(off / learned(p, awayOf(p)) - 1) < 1e-9);
  }
  /* Same bib, same aptitude: only attitude differs, so scale one girl. */
  const base = girls.find((x) => E.attitudeToBibs(x) === 'specialist');
  const pos = awayOf(base);
  const asSpecialist = learned(base, pos);
  const q = clone(base); q.id = girls.find((x) => E.attitudeToBibs(x) === 'adaptable').id;
  const asAdaptable = learned(q, pos);
  assert.ok(asSpecialist < asAdaptable, 'a specialist learns less away from her bib');

  /* Morale: more hurt by a game away from her bib if she is a specialist, and
     happiest in her own. */
  const mood = (p, playedPos) => {
    const m = E.newMorale();
    E.updateMorale(clone(p), m, { improvements: 0 }, { quartersPlayed: 4, quartersAvailable: 4, playedPos, result: 'win', rank: 8 });
    return m.value;
  };
  const sp = clone(base);
  const ad = clone(base); ad.id = q.id;
  assert.ok(mood(ad, pos) >= mood(sp, pos), 'an adaptable girl minds a move less');
  assert.ok(mood(sp, E.preferredPos(sp)) > mood(sp, pos), 'happiest in her own bib');
  assert.ok(mood(ad, E.preferredPos(ad)) > mood(ad, pos), 'adaptable girls are happiest at home too');

  /* Drills: a drill for another bib she plays is worth her attitude's share. */
  const session = Object.keys(E.TRAINING).find((k) => E.TRAINING[k].appliesTo && E.TRAINING[k].skills);
  const t = E.TRAINING[session];
  const other = t.appliesTo[0];
  const gainOf = (p) => {
    const r = clone(p);
    r.prefPos = E.POS_ORDER.find((x) => !t.appliesTo.includes(x));
    E.addBibQuarters(r, other, 30);
    const d = fresh();
    E.trainPlayer(E.mulberry32(3), r, d, { condition: 100 }, session, null);
    return total(d);
  };
  const spDrill = gainOf(sp), adDrill = gainOf(ad);
  assert.ok(adDrill > spDrill, 'an adaptable girl commits to a drill for a bib she plays');
});

/* TIRED ARRIVALS. Now and then a girl turns up less recovered than the week
   explains: reasons fit her age, it costs condition, it is reported, and it
   shows in the match commentary at the whistle. */
test('tired arrivals: age-appropriate reasons, condition cost, rarity', () => {
  const rng = E.mulberry32(5);
  const mk = (age) => ({ id: `x${age}`, age });
  const seen = { work: 0, adult: 0, ill: 0, general: 0 };
  for (let i = 0; i < 600; i++) for (const age of [18, 24, 31]) {
    const t = E.tiredArrival(rng, mk(age));
    seen[t.cat]++;
    assert.ok(t.drop >= 10 && t.drop <= 32);
    assert.ok(E.ARRIVAL_REASONS[t.cat].includes(t.text));
    assert.ok(E.ARRIVAL_LABEL[t.cat], `${t.cat} has a label`);
  }
  assert.deepEqual(Object.keys(E.ARRIVAL_REASONS).sort(), Object.keys(seen).sort(), 'no sleepovers or revision');
  for (const k of Object.keys(seen)) assert.ok(seen[k] > 100, `${k} reasons turn up`);

  /* Over a season: occasional, never the whole squad, and it costs condition. */
  const L = E.makeLeague(11);
  const club = E.playerClub(L);
  const r2 = E.mulberry32(8);
  let arrivals = 0, weeks = 0;
  for (let w = 1; w <= 14; w++) {
    for (const p of club.team.players) club.avail[p.id] = E.newAvailability();
    const ev = E.prepareClubAvailability(r2, club.team.players, club.avail, w, club.dev);
    const a = ev.filter((e) => e.kind === 'arrival');
    arrivals += a.length; weeks++;
    for (const e of a) {
      const av = club.avail[e.player.id];
      assert.ok(av.arrival && av.condition <= 90, 'arrival costs condition');
      assert.ok(e.text.startsWith(e.player.name));
    }
    E.settleClubAvailability(club.team.players, club.avail);
    assert.ok(club.team.players.every((p) => !club.avail[p.id].arrival), 'and is over once the match is played');
  }
  const perWeek = arrivals / weeks;
  assert.ok(perWeek > 0.15 && perWeek < 1.5, `about ${perWeek.toFixed(2)} a week`);
});

test('tired arrivals: reported in the commentary at the whistle', () => {
  const L = E.makeLeague(3);
  const [a, b] = L.clubs;
  const lineup = E.aiLineup(a.team, a.avail, null);
  const pid = lineup.GS;
  a.avail[pid] = { ...a.avail[pid], condition: 60, arrival: { cat: 'adult', text: 'danced the night away and is wearing sunglasses indoors on principle', drop: 30, week: 1 } };
  const m = E.createMatch(a.team, b.team, E.DEFAULT_TACTICS, 5, lineup, {}, b.avail, { managedAvail: a.avail });
  const line = m.events.find((e) => e.kind === 'arrival');
  assert.ok(line && line.text.includes('danced the night away'), 'team news in the commentary');
  assert.ok(m.home.find((x) => x.player.id === pid).fatigue > 0.25, 'she starts the match tired');
});

/* IN THE PAPERS (press.js): the week's biggest story makes one cutting,
   from the right paper, with every placeholder filled. */
import * as P from '../src/press.js';
test('the papers: headlines, papers and placeholders', () => {
  for (const h of P.ALL_HEADLINES) assert.ok(!/\{(?!town|opp|us|them|margin|name|full|goals|n|coach|division|band)\w+\}/.test(h), h);
  const club = { name: 'Didsbury Darts U15s' };
  assert.equal(P.townOf(club), 'Didsbury Darts');
  assert.equal(P.outletName(club, 1), 'The Didsbury Courier');
  const week = (more) => ({ seasonNo: 2, week: 5, tier: 1, division: 'D2', divisionLabel: 'U13 Division 2',
    us: 20, them: 18, opponent: 'Sale', posBefore: 4, oppPos: 3, posAfter: 4, winRun: 1, ...more });
  // A title always makes the papers, one paper up from the league's own.
  const L = {};
  const t = P.weeklyPress(L, club, week({ season: { position: 1, action: 'PROMOTE', nextDivisionLabel: 'U13 Division 1' } }), 'Smith');
  assert.equal(t.story, 'title');
  assert.equal(t.tier, 2);
  assert.ok(!/\{|\}/.test(t.headline), t.headline);
  assert.equal(L.press.length, 1);
  // Super League champions are on the cover.
  const c = P.weeklyPress({}, club, week({ tier: 4, division: 'NSL', season: { position: 1, action: 'RETAIN' } }));
  assert.equal(c.tier, 4);
  // Going top always makes it; a quiet week makes nothing.
  assert.equal(P.weeklyPress({}, club, week({ posAfter: 1 })).story, 'leagueTop');
  assert.equal(P.weeklyPress({}, club, week({ us: 18, them: 15 })), null);
  // The same week gives the same paper (no game randomness involved).
  const a = P.weeklyPress({}, club, week({ us: 30, them: 12 }));
  const b = P.weeklyPress({}, club, week({ us: 30, them: 12 }));
  assert.deepEqual(a, b);
});

/* No overall Player of the Match: each team has a Players' Player of the
   Match (chosen by the other team) and a Coach's Player of the Match (chosen
   by its own coach; the manager's, for her side, in the week review). */
test('each team gets its own two awards, and there is no overall Player of the Match', async () => {
  const { recordMatch } = await import('../src/records.js');
  const L = E.makeLeague(123);
  const [a, b] = L.clubs;
  const { m } = playManaged(a, b, 7);
  assert.equal(m.playerOfMatch, undefined);
  const ids = (side) => Object.keys(m.participation[side]);
  assert.ok(ids('home').includes(m.awards.home.ppom.playerId), 'our PPOM is one of ours');
  assert.equal(m.awards.home.ppom.chosenBy, b.team.name);
  assert.ok(ids('away').includes(m.awards.away.ppom.playerId), 'their PPOM is one of theirs');
  assert.equal(m.awards.away.ppom.chosenBy, a.team.name);
  assert.ok(ids('away').includes(m.awards.away.cpom.playerId), 'their coach picks one of theirs');
  assert.equal(m.awards.home.cpom, undefined, 'our coach is the manager');
  const lines = m.events.filter((e) => e.kind === 'potm').map((e) => e.text);
  assert.equal(lines.length, 2);
  assert.ok(lines.every((t) => /Players' Player of the Match, chosen by/.test(t)));
  assert.ok(!m.events.some((e) => /^Player of the Match/.test(e.text)));
  // The record book counts both awards.
  const pick = ids('home').find((id) => m.participation.home[id].quarters > 0);
  recordMatch(L, m, a, b.team.name, pick);
  const rec = L.clubRecords.players;
  assert.equal(rec[m.awards.home.ppom.playerId].ppom, 1);
  assert.equal(rec[pick].cpom, 1);
});

/* PLAYERS' PLAYER OF THE MATCH. Judged against her own bib, so every
   position wins it sometimes and none wins it most of the time. It used to
   go to a GK nearly half the time and to a C almost never. */
/* The GA is left out of the floor: how often she wins it follows from how
   her side uses her (her role), and is never a target. */
test("players' player: every bib but the GA wins it sometimes, none most of the time", () => {
  const count = {}; let n = 0;
  for (let s = 1; s <= 20; s++) {
    const c = E.makeLeague(s * 19).clubs;
    for (let i = 0; i < 6; i++) {
      const m = E.playAIMatch(c[i % c.length], c[(i + 2) % c.length], s * 37 + i);
      for (const side of ['home', 'away']) {
        const a = m.awards[side].ppom;
        if (a) { count[a.pos] = (count[a.pos] || 0) + 1; n++; }
      }
    }
  }
  for (const pos of E.POS_ORDER) {
    const share = (count[pos] || 0) / n;
    assert.ok((pos === 'GA' || share > 0.04) && share < 0.3, `${pos} wins ${(100 * share).toFixed(1)}%`);
  }
});

test('reserves do extra work of their own: what the manager sets, or their own choice', () => {
  const L = E.makeLeague(56);
  const you = E.playerClub(L);
  const res = structuredClone(L.clubs[1].team.players.slice(0, 2)).map((p) => ({ ...p, id: `${p.id}-r` }));
  you.development = res;
  for (const p of res) {
    you.avail[p.id] = E.newAvailability(); you.dev[p.id] = E.newDevelopment(p);
    you.morale[p.id] = { ...E.newMorale(), value: 70 };
    E.outlookOf(p).busy = 0;          // she comes every week
  }
  const session = E.reserveSessionFor(L.week);
  const [a, b] = res;
  // Something other than the session and her own choice.
  const set = ['defensive_drill', 'rebound_drill', 'footwork_drill'].find((k) => k !== session && k !== E.ownFocusFor(a, session));
  const progress = (individual) => {
    const club = structuredClone(you);
    E.developmentWeek(E.makeSeededRng(4), club, L.week, individual);
    return club.dev;
  };
  const withSet = progress({ [a.id]: set });
  const without = progress({});
  const total = (dev, id, key) => Object.keys(E.TRAINING[key].skills).reduce((t, k) => t + (dev[id].skillProg[k] || 0), 0);
  assert.ok(total(withSet, a.id, set) > total(without, a.id, set), 'the extra work you set trains its skills');
  const own = E.ownFocusFor(b, session);
  assert.ok(own && own !== session, 'with nothing set, she picks her own');
  assert.ok(total(without, b.id, own) > 0, 'and does it');
});
