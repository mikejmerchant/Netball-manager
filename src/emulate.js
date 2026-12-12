/* THE POSSESSION MODEL — the emulation branch's match engine.

   WHY THIS EXISTS. The simulation branch built netball from the bottom up:
   acceleration limits, stale perception, occupancy, belief, assignment, set
   play choreography driving movement. It works as physics and it does not
   produce netball. Measured at step 12, with the scenario harness:

     free play already puts an attacker in the pocket in 100% of possessions,
     without being told to;
     every set play that fires costs its side between 7 and 35 points of shot
     rate against simply playing;
     the entire drilling signal is one global multiplier on ability.

   So the choreography that would LOOK like netball makes the simulation worse
   when it drives movement, and the movement that works produces no recognisable
   tactics. That is a statement about the architecture, not a list of bugs.

   THE INVERSION. This engine decides what happened, and the display is told
   afterwards. A possession resolves from the management state — who is on
   court, how fit they are, what they have been taught, which tactic was called
   and whether it suited the moment — into one of a small set of outcomes. The
   picture is selected by the outcome and can never influence it.

   That direction is the whole safety property of the branch. See
   `tests/emulate_guard.mjs`, which holds it.

   WHAT THE SIMULATION BRANCH BOUGHT US, and is spent here rather than thrown
   away:

     - Drilling belongs on SELECTION, not on ability. A drilled side picks the
       moment; it is not made better at netball. Two attempts to bind
       familiarity to ability-adjacent levers inverted or erased the drilling
       signal before that was understood.
     - A drilling lever must change the QUALITY of an attempt, not the NUMBER
       of attempts. Making a raw side try less often is not a penalty.
     - The tactic hierarchy: movement primitives, cooperative primitives,
       tactical patterns, with prerequisites. Kept whole.
     - The calibration targets, which this model is fitted to rather than
       hoping to emerge into: conversion 28-38%, 40-60 total goals, 28
       player-quarters, no position violations. */

/* Content only. This branch deliberately does NOT import from `match.js`: the
   simulation engine stays alive and untouched alongside it, and the two share
   the tables rather than any behaviour. `TACTIC_KEYS` is derived here rather
   than imported for that reason — it happens to live in `match.js`, and one
   convenience import would have tied the branches together. */
import {
  TACTICS, POS_ORDER, POS_KEY_ATTRS, UNDERSTANDING_KEYS,
  clamp, mulberry32, positionRating, planFit, suitability, bibEnthusiasm,
} from './content.js';

export const TACTIC_KEYS = Object.keys(TACTICS);

export const QUARTERS = 4;
/* Possessions per quarter, per side.

   This was 27 (216 a match), which is what the simulation branch produced.
   With scores held in band, that many possessions forced the model to waste
   most of them, and it wasted them as MISSED SHOTS: team shooting ran at 31%,
   about forty misses a side a match, and every one of them a defender's
   rebound. The new stats panel made that visible, and a netball player sees it
   at once — shooters in any real game convert far more than one in three.

   Halved to 14, with shooting accuracy raised to about two thirds (see
   `pGoal`). Measured over 1,500 matches of real generated squads:

                              before   after
     shooting accuracy          31%     66%
     missed shots / side         40      10
     turnovers / side            51      26
     infringements / side        21      11
     goals / match               35      39
     drilling signal (goals)    6.6     6.8    unchanged, as it should be
     +3 shooting for GS & GA    8.2     6.2    training shooters still pays

   The other way to fix accuracy — keep 27 and turn misses into turnovers —
   was measured and rejected: about eighty turnovers a side, infringements up
   by 60%, and the drilling signal inflated from 6.6 to 10.7 goals, because
   the tactic bonus is added to a much smaller chance of a shot.

   Centre pass alternates after every goal, so the count is close to symmetric
   and the model gives each side the same number of attempts; the difference
   comes out in what they do with them, which is how netball actually works. */
export const POSSESSIONS_PER_QUARTER = 14;

/* HOME ADVANTAGE. Small in junior netball but not nothing: the coaching
   record (`expectedMargin` in career.js) has always expected 1.5 goals for
   playing at home, and the AI-v-AI results give the home side 6% on its
   rating, but the managed match never applied any, so every home fixture
   counted against the manager by 1.5 goals and every away one for her.

   Applied as a little more chance of working the ball to a shot, which is
   where crowd, court and no travel would show. It was 0.041 (+1.5 goals),
   cut in Dec 2026 because home advantage should not be major in netball:
   0.016 gives the home side about +0.5 goals, measured over 560 AI fixtures
   with every pairing played both ways. */
export const VENUE_EDGE = 0.016;

/* ---- STRENGTH ----------------------------------------------------------- */

/* What the seven on court are worth in each phase. Weighted by the key
   attributes the career layer already uses for selection and scouting, so a
   manager's read of a player on the team sheet matches what she does in a
   match. */
/* POSITIONAL FIT ON COURT. How well the bib suits her (aptitude plus
   experience in it, `suitability` in content.js) tilts what her numbers are
   worth there. Gently: a natural with years in the bib plays at full value,
   and the worst fit (0.45) costs about 8%, so it tilts a match rather than
   decides it. A specialist away from her own bib gives up to another 5%
   (bibEnthusiasm). Before this the live match ignored fit entirely, and a keeper
   with good shooting numbers shot as well as a shooter with the same numbers. */
const FIT_FLOOR = 0.70;

export function fitFactor(player, pos) {
  return (FIT_FLOOR + (1 - FIT_FLOOR) * suitability(player, pos)) * bibEnthusiasm(player, pos);
}

/* TEMPERAMENT ON COURT (development plan P5.4). How the match situation
   suits her: the old simulation's temperamentFactor, ported here because this
   branch does not import match.js, at the simulation's own strength
   (0.82–1.18): halved, it moved scoring by under a point in a hundred, too
   little to notice or learn. It scales her unit's strength and, for the
   shooter, her accuracy. `margin` is her side's score minus the
   other's; `gap` her side's strength minus theirs (negative: the underdog). */
export function temperamentOnCourt(player, margin, gap, quarter) {
  const t = player.hidden ? player.hidden.temperament : 'steady';
  const late = quarter >= 3;
  const tight = Math.abs(margin) <= 6;
  let f = 1;
  switch (t) {
    case 'battler':
      f = margin < -2 ? 1.06 + Math.min(0.12, (-margin) * 0.012) : 0.99; break;
    case 'frontrunner':
      f = margin > 6 ? 1.10 : margin < -4 ? 0.86 : 0.97; break;
    case 'nervy':
      f = tight && late ? 0.85 : Math.abs(margin) > 12 ? 1.04 : 0.96; break;
    case 'bigGame':
      f = gap < 0 ? 1.0 + Math.min(0.14, (-gap) * 0.075) : 1.0 - Math.min(0.07, gap * 0.03); break;
    case 'leader':
      f = tight && late ? 1.05 : 1.0; break;
    default: f = 1;
  }
  return f;
}

/* TRUST ON COURT (trust plan, phase 5). A girl who trusts her coach plays
   with a little more confidence (E3), runs her bib's habit a little more
   faithfully (E1), and settles faster after a change of plan (E2). Every
   effect is written as 1 + k(τ − 0.5), so at the starting level, and for
   every AI girl (no trust given), it is exactly nothing. Together they stay
   inside 2% of what she brings (trust plan A3, A4), measured by
   tools/dev-harness/trust-on-court.mjs. */
const TRUST_CONFIDENCE = 0.02;   // E3: 0.99 to 1.01 (0.03 measured over budget)
const TRUST_LISTENS = 0.16;      // E1: her habit's quality, 0.92 to 1.08
const TRUST_SETTLES = 0.1;       // E2: a mid-match change's confusion, 1.05 to 0.95 (0.3 measured over budget)
export const trustConfidence = (a) => (a && a.trust != null ? 1 + TRUST_CONFIDENCE * (a.trust - 0.5) : 1);
const trustListens = (a) => (a && a.trust != null ? 1 + TRUST_LISTENS * (a.trust - 0.5) : 1);
export const trustSettles = (tau) => (tau != null ? 1 - TRUST_SETTLES * (tau - 0.5) : 1);

function unitStrength(agents, positions, attrs, situation = null) {
  let sum = 0, n = 0;
  for (const pos of positions) {
    const a = agents[pos];
    if (!a) continue;
    const keys = attrs || POS_KEY_ATTRS[pos];
    let s = 0;
    for (const k of keys) s += a.player.attr[k] || 10;
    const mood = situation ? temperamentOnCourt(a.player, situation.margin, situation.gap, situation.quarter) : 1;
    sum += (s / keys.length) * (1 - 0.35 * a.fatigue) * fitFactor(a.player, pos) * mood * trustConfidence(a);
    n++;
  }
  return n ? sum / n : 11;
}

const ATTACK_POS = ['GS', 'GA', 'WA', 'C'];
const DEFENCE_POS = ['GK', 'GD', 'WD', 'C'];

/* ---- THE MOMENT --------------------------------------------------------- */

/* Every possession presents a picture. Which picture is drawn from the
   defending side's shape and a little chance, and it decides which tactic would
   actually help: a fronted shooter wants the pocket ball, a tight one-on-one
   wants the double drive, a packed circle wants the clear.

   This is the hook the whole drilling model hangs on. A drilled side reads the
   moment and calls the tactic that suits it; a raw side calls whatever it
   happens to have picked. */
export const MOMENTS = {
  fronted: { label: 'shooter fronted', wants: 'feed_the_pocket' },
  one_on_one: { label: 'tight one-on-one', wants: 'overload_double_drive' },
  packed_circle: { label: 'circle packed', wants: 'clear_and_drive' },
  held_shooter: { label: 'shooter held', wants: 'screen_and_free' },
  centre_pass: { label: 'centre pass', wants: 'split_line' },
  open: { label: 'open court', wants: null },
};
const MOMENT_KEYS = Object.keys(MOMENTS);

/* THE PLAYER-SCOPE HABITS, which are four of the eleven tactics and did
   nothing at all until step 13.

   A habit belongs to a bib, not to a pattern: the manager tells her goal
   attack to roll off her marker and that is what she does, every possession,
   whether or not a set play is on. So they are not selected and cannot be
   mis-called — they simply pay in the pictures they suit.

   Smaller than a set play, because one girl beating her marker is worth less
   than four moving together, and because they are always on. */
const HABIT_SUITS = {
  the_hold: ['fronted', 'held_shooter'],
  front_cut: ['one_on_one', 'fronted'],
  roll_off: ['one_on_one', 'held_shooter'],
  give_and_go: ['open', 'centre_pass', 'packed_circle'],
};

/* THE TEAM-SCOPE TACTICS — `channelling` and `circle_rotation`, the side's
   standing approach rather than a pattern it calls. Like habits they are
   always on and cannot be mis-called; unlike habits they belong to the whole
   seven, so they are worth a little more. */
const TEAM_SUITS = {
  channelling: ['open', 'centre_pass', 'one_on_one'],
  circle_rotation: ['packed_circle', 'held_shooter', 'fronted'],
};

function teamEdge(team, moment, sharpness, understanding) {
  if (!team || !team.length) return 0;
  let edge = 0;
  for (const id of team) {
    if (!TEAM_SUITS[id]) continue;
    const sharp = clamp((sharpness[id] || 0) / 100, 0, 1);
    const grasp = clamp(understanding[TACTICS[id]?.teaches] ?? 0.4, 0, 1);
    const quality = 0.3 + 0.5 * sharp + 0.2 * grasp;
    edge += (TEAM_SUITS[id].includes(moment) ? 0.055 : 0.012) * quality;
  }
  return edge;
}

function habitEdge(habits, moment, sharpness, understanding, agents = null) {
  if (!habits) return 0;
  let edge = 0;
  for (const [pos, id] of Object.entries(habits)) {
    if (!id || !HABIT_SUITS[id]) continue;
    const sharp = clamp((sharpness[id] || 0) / 100, 0, 1);
    const grasp = clamp(understanding[TACTICS[id]?.teaches] ?? 0.4, 0, 1);
    const quality = (0.3 + 0.5 * sharp + 0.2 * grasp) * trustListens(agents && agents[pos]);
    edge += (HABIT_SUITS[id].includes(moment) ? 0.035 : 0.008) * quality;
  }
  return edge;
}

function readMoment(rng, startType, defenceStrength, front = 0) {
  if (startType === 'centre') return 'centre_pass';
  /* A sharper defence produces more of the awkward pictures. That is the whole
     of "a good defensive side makes you play badly" and it needs no emergence
     to be true. A side that fronts well turns more of them into a fronted
     shooter. */
  const sharp = clamp((defenceStrength - 9) / 6, 0, 1);
  const f = FRONT_SHIFT * front;
  const r = rng();
  if (r < 0.14 + 0.16 * sharp + f) return 'fronted';
  if (r < 0.30 + 0.24 * sharp + f) return 'one_on_one';
  if (r < 0.40 + 0.28 * sharp + f) return 'packed_circle';
  if (r < 0.48 + 0.30 * sharp + f) return 'held_shooter';
  return 'open';
}

/* ---- SELECTION: WHAT DRILLING BUYS -------------------------------------- */

/* Does the side call the tactic this moment wants?

   A fully drilled side with the right play on the team sheet reads it most of
   the time. A raw side is guessing. This is the only place familiarity acts,
   and it acts on WHICH tactic is called rather than on how well anybody plays.

   Measured on the simulation branch before this was understood: binding
   familiarity to ability inverted the drilling signal (+10.3 goals to -1.6),
   and binding it to how often a play fires erased it (+3.6 to +0.2). Selection
   is the lever that survives, because it changes the quality of an attempt
   without changing the number of them. */
export const MISCALL_FULL = 0.55;
const MISCALL_SET = 5;
function selectTactic(rng, moment, repertoire, familiarity, understanding) {
  const wants = MOMENTS[moment].wants;
  const have = wants && repertoire.includes(wants);
  /* `ballChoice` is the concept about picking the right option, so it reads
     here rather than anywhere else. */
  const read = clamp(0.18 + 0.62 * familiarity + 0.20 * understanding.ballChoice, 0, 0.95);
  if (have && rng() < read) return { tactic: wants, suited: true };
  /* Called something, and it is not the something this moment wanted. A raw
     side does this a lot; it is not a penalty for trying, it is the cost of not
     being able to read. How often depends on how many plays she has to
     mistake the moment for: MISCALL_FULL with a full set of five, a fifth of
     that with one. It used to be MISCALL_FULL whatever she knew, so a side
     with one play called it at the wrong moment far more often than the
     right one, and learning a first set play cost about two goals a match
     (docs/training-audit.md). */
  if (repertoire.length && rng() < MISCALL_FULL * Math.min(1, repertoire.length / MISCALL_SET)) {
    const pick = repertoire[Math.floor(rng() * repertoire.length)];
    return { tactic: pick, suited: pick === wants };
  }
  return { tactic: null, suited: false };
}

/* ---- THE TEAM PLAN ------------------------------------------------------ */

/* THREE THINGS THE PLAN DOES ON COURT, beyond helping a side read which play
   to call (that is `selectTactic`, through familiarity).

   FIT. The attacking style against the defending style (`planFit` in
   content.js): +1 where the attack has the better of it, -1 where the
   defence does, plus the attacking style's own lean. It pays only if the
   side it favours is drilled enough to pull it off: nothing below 30
   familiarity, all of it from 90.

   CONFUSION. A side playing a plan it knows less well than its habitual one
   is muddled, in proportion to the gap. An inexperienced side has no strong
   habit, so an unfamiliar plan costs it little; a well-drilled side asked to
   play something new pays for it, at both ends of the court.

   SHOCK. Changing plan during a match adds a spell of confusion that fades
   over the following possessions: worse, and longer, the less the side knows
   the new plan and the stronger its habit. Built by the adapter
   (`changeTactics`) and passed in as { from, amount, span } over the match's
   possession index.

   Fitted, not guessed: 1,500-2,000 matches per case between identical
   squads (sharpness 55, understanding 0.6, all five plays known).

     style fit, both sides drilled to 90     a good fit about +2.5 goals,
                                             the extremes about +-3.5; no plan
                                             better than +-0.3 on average
     style fit, both sides drilled to 30     nothing (within 0.1)
     experienced side (habit 85) made to     -7.1 goals, of which about -2.3 is
       play a plan it knows at 15            confusion and the rest the poorer
                                             read of the moment
     inexperienced side (habit 25), same     -4.8, almost all of it the read
     half-time switch, habit 85, to a plan   -1.4 at 10, -0.6 at 45, -0.1 at 85
       (the change itself, on top)           (and -0.4 for a habit of 25)
     AI-v-AI league matches                  48 goals a match and +1.8 at home,
                                             unchanged; a clear fit is worth
                                             about 2.5 goals either way */
export const FIT_EDGE = 0.035;
export const CONFUSION_EDGE = 0.05;

function pullOff(familiarity) {
  return clamp((familiarity - 0.3) / 0.6, 0, 1);
}

function shockAt(shock, g) {
  if (!shock || !(shock.amount > 0) || g < shock.from || g >= shock.from + shock.span) return 0;
  return shock.amount * (1 - (g - shock.from) / shock.span);
}

/* ---- BAD HABITS --------------------------------------------------------- */

/* A girl's bad habits (`player.lapses`) show on court now and then, at the
   moment that matters, and when one does it decides the possession: an
   attacker's habit loses the ball, a defender's gives the attack a free run
   at goal. At most one shows per possession, and the commentary names her.

   Which habits bite where:
     in attack (GS, GA, WA, C)       throws into traffic, leads to the ball,
                                     panics on the count, doesn't clear,
                                     drifts out of position
     in defence (GK, GD, WD, C)      loses her mark, ball-watches, drifts
     defending a turnover (anyone)   slow to recover, stops on the whistle
     shooting (GS, GA)               rushes the shot (see the shot)
     the last quarter                fades late (the adapter's fatigue)

   LAPSE_RATE is the chance per possession that one particular habit on one
   particular girl shows. Fitted with the rest; see the note on the defence. */
export const LAPSE_RATE = 0.022;
export const LAPSE_ATTACK_HIT = 0.4;   // off the chance of reaching a shot
export const LAPSE_DEFENCE_HIT = 0.32;  // on to the attack's chance of a shot
export const RUSH_SHOT_RATE = 0.3;      // of her shots
export const RUSH_SHOT_HIT = 0.22;      // off the chance of scoring it

const ATTACK_LAPSES = { flat_pass: 'intercept', ball_lead: 'intercept', panics: 'bad_pass', no_clear: 'held_ball', drifts: 'bad_pass' };
const DEFENCE_LAPSES = { loses_mark: true, ball_watch: true, drifts: true };
const TRANSITION_LAPSES = { slow_recover: true, stops_watching: true };
const ALL_POS = ['GS', 'GA', 'WA', 'C', 'WD', 'GD', 'GK'];

/* One draw, every possession, whether or not anyone has a habit, so that a
   girl shaking one off changes nothing else about the match's luck. */
function drawLapse(rng, attack, defence, startType) {
  const cands = [];
  for (const pos of ['GS', 'GA', 'WA', 'C']) {
    const a = attack[pos];
    for (const l of (a && a.player.lapses) || []) if (ATTACK_LAPSES[l]) cands.push({ side: 'atk', pos, key: l });
  }
  for (const pos of ['GK', 'GD', 'WD', 'C']) {
    const a = defence[pos];
    for (const l of (a && a.player.lapses) || []) if (DEFENCE_LAPSES[l]) cands.push({ side: 'def', pos, key: l });
  }
  if (startType === 'turnover') {
    for (const pos of ALL_POS) {
      const a = defence[pos];
      for (const l of (a && a.player.lapses) || []) if (TRANSITION_LAPSES[l]) cands.push({ side: 'def', pos, key: l });
    }
  }
  const r = rng();
  const i = Math.floor(r / LAPSE_RATE);
  return i < cands.length ? cands[i] : null;
}

/* ---- THE DEFENCE'S OWN GAME --------------------------------------------- */

/* What the defending side understands, and what each concept does:
     fronting (denyFront)     a shooter marked tight (fronted, held, or
                              one-on-one) is harder to find, unless the attack
                              calls the right play for the picture; and a
                              little more of the play becomes a fronted shooter
     cover (helpCover)        takes some of the sting out of a well-chosen,
                              well-run play
     the turnover moment      after a turnover, the side that reacts first has
       (transition)           the better of it: attack and defence both count
     boxing out (reboundBox)  fewer second chances: without it, attackers win
                              some of their own missed shots back
   Read from the defending unit (GK, GD, WD, and C for cover); transition from
   all seven. */
export const FRONT_SHIFT = 0.03;
const FRONTABLE = { fronted: true, one_on_one: true, held_shooter: true };
/* Each defending concept is measured against an ordinary defence, which
   understands about this much (a real squad averages 0.5-0.65), so an average
   side neither gains nor loses by it and only a better or worse one shows. */
const AVERAGE_GRASP = 0.55;
export const FRONT_EDGE = 0.36;
export const COVER_DAMP = 0.38;
export const TRANSITION_EDGE = 0.055;
/* HEIGHT, in the circle only: the high ball in over the marker, a hand up at
   the shot, and the rebound. Per 10 cm between the girls, about two
   standard deviations of an under-13 squad. Height cannot be trained, so it
   is sized to tilt a duel, not decide a match: 10 cm at a circle bib is
   worth 0.1-0.3 goals a match (about 2-3 points of rebounding), against 2.3
   for a whole-player +2 at the GS. Midcourt height counts for nothing; there
   it is speed and timing. Measured with
   tools/dev-harness/pass-chain/features.mjs 3 8 live 'cm'. */
export const HEIGHT_FEED = 0.009;   // chance of reaching a shot, shooters against their markers
export const HEIGHT_SHOT = 0.018;   // chance off the shot when her marker is taller
export const HEIGHT_REB = 0.045;    // chance of the attack's own rebound, circle against circle
const cm = (a) => (a && a.player.heightCm) || 160;
/* The circle's height, shooters against their markers, weighted by how often
   each shoots or is fed (the GS about three shots in five). */
function circleHeightGap(attack, defence) {
  return (0.62 * (cm(attack.GS) - cm(defence.GK)) + 0.38 * (cm(attack.GA) - cm(defence.GD))) / 10;
}
function reboundHeightGap(attack, defence) {
  return ((0.65 * cm(attack.GS) + 0.35 * cm(attack.GA)) - (0.6 * cm(defence.GK) + 0.4 * cm(defence.GD))) / 10;
}

export const PUTBACK_BASE = 0.16;
export const PUTBACK_BOX = 0.3;

/* THE ATTACK'S OWN CONCEPTS, and switching. These four used to count only
   through a called set play that teaches them (switching not at all), so a
   week of Court spacing or Circle craft was worth almost nothing on court
   (docs/training-audit.md). Now each counts on every possession, measured
   against an ordinary side like the defending concepts, so an average side
   is unchanged:
     spacing (all seven)          a spread side finds a free pass more often
     lead timing (GS GA WA C)     the lead arrives when the passer is ready
     circle work (GS GA)          the shooters work free in a crowded circle:
                                  fronted, held or packed
     switching (GK GD WD C)       a defence that hands players over cleanly
                                  leaves fewer gaps
   Sized so a tier across the side is worth about what a tier of cover or
   fronting is. Each is measured against an ordinary side (CONCEPT_AVERAGE),
   so an average side neither gains nor loses by it. */
export const SPACING_EDGE = 0.032;
export const LEAD_EDGE = 0.014;
export const CIRCLE_EDGE = 0.2;
export const SWITCH_EDGE = 0.04;
const CIRCLE_MOMENTS = { fronted: true, held_shooter: true, packed_circle: true };
/* What an ordinary side understands of each, measured over the starting
   sevens of generated leagues (mean tier factor), so these four leave the
   league's scoring where it was. */
const CONCEPT_AVERAGE = { spacing: 0.64, leadTiming: 0.67, circleWork: 0.68, switching: 0.69 };
function conceptEdge(moment, u, du) {
  const g = (m, k) => (m[k] ?? CONCEPT_AVERAGE[k]) - CONCEPT_AVERAGE[k];
  return SPACING_EDGE * g(u, 'spacing') + LEAD_EDGE * g(u, 'leadTiming')
    + (CIRCLE_MOMENTS[moment] ? CIRCLE_EDGE * g(u, 'circleWork') : 0)
    - SWITCH_EDGE * g(du, 'switching');
}

/* The chance of working the ball to a shot, all else even. Was 0.50 while
   every AI side knew all five set plays from its first match; raised when
   AI sides began learning theirs over time, so that a league in its first
   season, with one or two plays a side, still scores in the 40-60 band, and a
   mature one, with four or five, stays inside it. */
/* Retuned from 0.535 when positional fit began to count (development plan
   P2.3): fit trims every unit a little, and this restores the average of
   about 42 goals an AI match (80% between 34 and 52). */
export const BASE_SHOT = 0.555;

/* ---- OUTCOME ------------------------------------------------------------ */

export const TURNOVER_KINDS = ['intercept', 'bad_pass', 'held_ball', 'footwork', 'contact', 'offside'];

/* One possession, start to finish. Returns a record; changes nothing about who
   is on court, which is the caller's business. */
/* PRIORITISING ATTACK OR DEFENCE. A side told to push numbers forward gets
   more of its own possessions to a shot and leaves more space behind; a side
   told to sit back gives up some of its own attacking for fewer chances
   against. The price is always paid in full; the gain is bigger where the
   unit doing the work is already on top, so it is worth doing when it suits
   the match and costs when it does not. Positive is good for the attack. */
export const EMPHASIS_COST = 0.035;
const EMPHASIS_BASE = 0.03;
const EMPHASIS_LEVER = 0.12;
export function emphasisEdge(atkEmphasis, defEmphasis, edge) {
  const lever = Math.min(0.3, Math.max(0, edge));      // the attack on top
  const leverD = Math.min(0.3, Math.max(0, -edge));    // the defence on top
  let e = 0;
  if (atkEmphasis === 'attack') e += EMPHASIS_BASE + EMPHASIS_LEVER * lever;
  else if (atkEmphasis === 'defence') e -= EMPHASIS_COST;
  if (defEmphasis === 'defence') e -= EMPHASIS_BASE + EMPHASIS_LEVER * leverD;
  else if (defEmphasis === 'attack') e += EMPHASIS_COST;
  return e;
}

export function resolvePossession(rng, ctx) {
  const {
    attack, defence, startType, repertoire, familiarity, understanding, sharpness,
    habits, team, atVenue,
    atkPlan = null, defPlan = null, defFamiliarity = 0.5,
    atkMuddle = 0, defMuddle = 0,
    defUnderstanding = null,
    /* The match situation for the attacking side: its margin, its strength
       against the other side's, and the quarter. Null leaves temperament out. */
    situation = null,
    /* Each side's emphasis from the sideline: 'attack', 'defence' or null. */
    atkEmphasis = null, defEmphasis = null,
  } = ctx;
  const du = defUnderstanding || {};

  const aStr = unitStrength(attack, ATTACK_POS, null, situation);
  const dStr = unitStrength(defence, DEFENCE_POS, null,
    situation ? { margin: -situation.margin, gap: -situation.gap, quarter: situation.quarter } : null);
  const moment = readMoment(rng, startType, dStr, du.denyFront || 0);
  const sel = selectTactic(rng, moment, repertoire, familiarity, understanding);

  /* How well the called tactic is run, if one was called. Sharpness is per
     tactic and comes from the training screen; understanding is the girls'
     grasp of the concepts behind it. Neither makes them better at netball in
     general — both only matter because a tactic was called. */
  const sharp = sel.tactic ? clamp((sharpness[sel.tactic] || 0) / 100, 0, 1) : 0;
  const grasp = sel.tactic
    ? clamp(understanding[TACTICS[sel.tactic].teaches] ?? understanding.spacing, 0, 1) : 0;
  const execution = sel.tactic ? clamp(0.35 + 0.45 * sharp + 0.20 * grasp, 0, 1) : 0;

  /* The tactic's effect on this possession. Suited and well run, it is worth
     real value. Called at the wrong moment it costs, because four players are
     committed to a pattern that does not fit the picture — which is exactly
     what the scenario harness measured on the simulation branch, and the one
     finding from it that transfers directly. */
  let tacticEdge = 0;
  if (sel.tactic) {
    tacticEdge = sel.suited
      ? 0.34 * execution * (1 - COVER_DAMP * ((du.helpCover ?? AVERAGE_GRASP) - AVERAGE_GRASP))   // the right call, run well, less what cover takes
      : -0.16 * (0.4 + 0.6 * execution);    // the wrong call, run faithfully: worse

    /* Those two coefficients are the drilling dial for the whole game, and
       they were fitted rather than guessed: they put a fully drilled side
       about seven goals ahead of a raw one at equal strength, which is what the
       simulation branch measured for its own drilling signal (+8.3 at n=28) and
       is about right for under-13 netball — worth doing, never decisive.

       Note the asymmetry. Calling the wrong pattern and running it FAITHFULLY
       is worse than running it raggedly, because four girls commit to a shape
       that does not fit the picture. That is the one finding from the scenario
       harness that transfers to this branch unchanged. */
  }

  /* Reach a shot at all. Base is the balance of the two units; the tactic
     moves it; a mismatched moment against a sharp defence hurts. */
  const edge = (aStr - dStr) / 22;
  /* RECALIBRATED against real generated squads, which is what the game
     actually feeds this model. The first fit used a fictional squad with every
     understanding concept at 0.5; a real one averages about 0.65, which raises
     `execution`, raises the share of suited calls through `ballChoice`, and
     carried a match to 64 goals against a target band of 40 to 60. Fitted to
     the path that ships, through the adapter, rather than to a convenient
     stand-in. */
  const standing = habitEdge(habits, moment, sharpness, understanding, attack)
    + teamEdge(team, moment, sharpness, understanding);
  /* The team plans: how the styles fit, and any confusion on either side. */
  const fit = atkPlan && defPlan ? planFit(atkPlan, defPlan) : 0;
  const planEdge = (fit > 0 ? FIT_EDGE * fit * pullOff(familiarity) : FIT_EDGE * fit * pullOff(defFamiliarity))
    - CONFUSION_EDGE * atkMuddle + CONFUSION_EDGE * defMuddle;
  /* The defence's own game: fronting, and the turnover moment. */
  /* Fronting presses whenever a shooter is being marked tight: fronted, held,
     or one-on-one. The right play for the picture (the pocket feed against a
     fronted shooter, say) takes most of the sting out, but not all of it. */
  const fronting = FRONTABLE[moment]
    ? -FRONT_EDGE * ((du.denyFront ?? AVERAGE_GRASP) - AVERAGE_GRASP) * (sel.tactic && sel.suited ? 0.35 : 1) : 0;
  const transition = startType === 'turnover'
    ? TRANSITION_EDGE * ((understanding.transition || 0) - (du.transition || 0)) : 0;
  let pShot = clamp(BASE_SHOT + 0.55 * edge + tacticEdge + standing + planEdge + fronting + transition
    + conceptEdge(moment, understanding, du)
    + emphasisEdge(atkEmphasis, defEmphasis, edge)
    + (atVenue ? VENUE_EDGE : 0)
    + HEIGHT_FEED * circleHeightGap(attack, defence), 0.12, 0.94);

  /* A bad habit, if one shows. */
  const lapse = drawLapse(rng, attack, defence, startType);
  if (lapse) pShot = lapse.side === 'atk' ? Math.max(0.04, pShot - LAPSE_ATTACK_HIT) : Math.min(0.97, pShot + LAPSE_DEFENCE_HIT);

  if (rng() >= pShot) {
    /* Lost it. Which way it was lost is flavour for the commentary and the
       picture, but it is drawn here so that the display never has to invent
       one. */
    const r = rng();
    let kind = r < 0.34 ? 'intercept'
      : r < 0.58 ? 'bad_pass'
        : r < 0.72 ? 'held_ball'
          : r < 0.84 ? 'footwork'
            : r < 0.94 ? 'contact' : 'offside';
    /* An attacker's habit that showed is how the ball was lost; a defender's
       habit did not matter. */
    const atkLapse = lapse && lapse.side === 'atk' ? lapse : null;
    if (atkLapse) kind = ATTACK_LAPSES[atkLapse.key];
    return {
      outcome: 'turnover', turnoverKind: kind, moment, lapse: atkLapse,
      tactic: sel.tactic, suited: sel.suited, execution,
      /* Where in the pattern it broke, 0..1, so the picture knows how much of
         the choreography to play before it falls apart. */
      breakAt: 0.25 + 0.6 * rng(),
      shooter: null, made: false,
    };
  }

  /* A shot. Who takes it, and does it go in. */
  const shooter = (attack.GA && rng() < 0.38) ? 'GA' : 'GS';
  const sh = attack[shooter];
  const acc = sh ? (sh.player.attr.shooting * 0.65 + sh.player.attr.accuracy * 0.35) * fitFactor(sh.player, shooter)
    * (situation ? temperamentOnCourt(sh.player, situation.margin, situation.gap, situation.quarter) : 1)
    * trustConfidence(sh) : 11;
  /* Under pressure from the keeper, and tired legs late on. */
  const marker = defence[shooter === 'GA' ? 'GD' : 'GK'];
  const pressure = clamp((dStr - 10) / 18 + (sh && marker ? HEIGHT_SHOT * (cm(marker) - cm(sh)) / 10 : 0), 0, 0.33);
  const tired = sh ? 0.20 * sh.fatigue : 0;
  /* About two in three for an average junior shooter, more for a good one.
     Was 0.325 + 0.040 per point, capped at 0.88; see POSSESSIONS_PER_QUARTER
     for why. The steeper slope keeps a better shooter worth having now that
     she takes half as many shots. */
  let pGoal = clamp(0.65 + 0.070 * (acc - 10) - pressure - tired + 0.10 * tacticEdge, 0.15, 0.95);
  /* Rushing the shot: one draw for every shot, so a shooter who shakes the
     habit changes nothing else about the match's luck. */
  const rushDraw = rng();
  const rushed = !!(sh && (sh.player.lapses || []).includes('rush_shot') && rushDraw < RUSH_SHOT_RATE);
  if (rushed) pGoal = Math.max(0.1, pGoal - RUSH_SHOT_HIT);
  let made = rng() < pGoal;

  /* A second chance: the attack wins its own rebound, unless the defence
     boxes out. The circle's height and rebounding help. */
  let putback = false;
  if (!made) {
    const gs = attack.GS ? attack.GS.player.attr.rebounding : 10;
    const pBack = clamp(PUTBACK_BASE - PUTBACK_BOX * ((du.reboundBox ?? AVERAGE_GRASP) - AVERAGE_GRASP) + 0.012 * (gs - 10)
      + HEIGHT_REB * reboundHeightGap(attack, defence), 0.03, 0.4);
    if (rng() < pBack) {
      putback = rng() < pGoal * 0.9;
      made = putback;
    }
  }
  /* A defender's habit only counts if it cost a goal. */
  const defLapse = lapse && lapse.side === 'def' && made ? lapse : null;

  return {
    outcome: made ? 'goal' : 'miss', turnoverKind: null, moment,
    tactic: sel.tactic, suited: sel.suited, execution,
    breakAt: 1, shooter, made, rushed, putback, lapse: defLapse,
  };
}

/* ---- NOTABILITY: WHAT IS WORTH WATCHING --------------------------------- */

/* The court view shows everything that leads to a goal, and enough breakdowns
   to teach the manager why a tactic is failing. Uneventful middles are not
   worth anybody's time.

   Returns 0..1. The caller takes everything above its own threshold, so the
   rule about what is shown lives in one place and can be tuned without
   touching the model. */
/* PRESSURE: how much a possession weighs. A close score, late: within 4
   goals counts in full and within 7 by half; the third quarter by half, the
   fourth in full and its last fifth half as much again. `shareLeft` is how
   much of the quarter is still to play, 0..1. Shared by the live model (for
   the record), the pass-chain model (for temperament on court) and the
   career's weekly personality update (pressure moments). */
export function matchPressure(margin, quarter, shareLeft = 0.5) {
  const m = Math.abs(margin);
  const tight = m <= 4 ? 1 : m <= 7 ? 0.5 : 0;
  const late = quarter >= 4 ? (shareLeft < 0.2 ? 1.5 : 1) : quarter === 3 ? 0.5 : 0.2;
  return tight * late;
}
/* A pressure moment, for the record and the personality update. */
export const PRESSURE_MOMENT = 1;

export function notability(p, ctx = {}) {
  if (p.outcome === 'goal') return 1;
  /* A tactic called at the wrong moment and faithfully executed into a
     turnover is the single most instructive thing a manager can watch, because
     it is the picture of a drilling problem rather than a personnel one. */
  if (p.outcome === 'turnover' && p.tactic && !p.suited) return 0.85;
  /* A suited tactic that still broke down: worth showing sometimes, because it
     is either bad luck or a squad not yet good enough to run it. */
  if (p.outcome === 'turnover' && p.tactic && p.suited) return 0.55;
  if (p.outcome === 'miss' && p.tactic && p.suited) return 0.40;
  if (p.outcome === 'turnover') return 0.25;
  return 0.1;
}

/* ---- A MATCH ------------------------------------------------------------ */

/* Plays a whole match as a list of possessions. No positions, no ticks, no
   movement: those belong to the display and are generated from this, never
   the other way round. */
export function playMatch(cfg) {
  const {
    seed, home, away, homeRepertoire = [], awayRepertoire = [],
    homeSharpness = {}, awaySharpness = {},
    homeFamiliarity = 0.5, awayFamiliarity = 0.5,
    homeUnderstanding = {}, awayUnderstanding = {},
    homeHabits = null, awayHabits = null,
    homeTeamTactics = null, awayTeamTactics = null,
    /* The two team plans ({ attackStyle, defenceStyle }), each side's habit
       (familiarity with the plan it knows best, 0..1), and any shock from a
       change of plan during the match. */
    homePlan = null, awayPlan = null, homeHabit = 0, awayHabit = 0,
    homeShock = null, awayShock = null,
    /* The managed seven's average trust in the coach, for how quickly they
       settle after a change of plan (E2). Null: neutral. */
    homeTrust = null,
    /* 'attack', 'defence' or null for each side. */
    homeEmphasis = null, awayEmphasis = null,
    onQuarterEnd = null,
    /* 'home' or 'away': which side is playing at its own court. Null for a
       neutral venue. */
    venue = null,
  } = cfg;

  const rng = mulberry32(seed >>> 0);
  const score = { home: 0, away: 0 };
  const stats = {
    home: { shots: 0, goals: 0, turnovers: 0 },
    away: { shots: 0, goals: 0, turnovers: 0 },
  };
  const possessions = [];
  /* The toss for the first centre pass. It used to be 'home' every time, and
     the manager is always `home` in the match object, so she took the first
     centre in every match she ever played: worth about 0.2 goals a match. */
  let centre = rng() < 0.5 ? 'home' : 'away';
  /* Each side's strength on paper, for temperament's "who is the underdog". */
  const paper = (side) => {
    const on = side.onCourt || {};
    return (unitStrength(on, ATTACK_POS) + unitStrength(on, DEFENCE_POS)) / 2;
  };
  const homeGap = paper(home) - paper(away);

  for (let q = 1; q <= QUARTERS; q++) {
    if (onQuarterEnd && q > 1) onQuarterEnd(q - 1, { home, away });
    for (let i = 0; i < POSSESSIONS_PER_QUARTER * 2; i++) {
      const side = i % 2 === 0 ? centre : (centre === 'home' ? 'away' : 'home');
      const atk = side === 'home' ? home : away;
      const def = side === 'home' ? away : home;
      const g = (q - 1) * POSSESSIONS_PER_QUARTER * 2 + i;
      const muddle = (s) => (s === 'home'
        ? Math.max(0, homeHabit - homeFamiliarity) + shockAt(homeShock, g) * trustSettles(homeTrust)
        : Math.max(0, awayHabit - awayFamiliarity) + shockAt(awayShock, g));
      const other = side === 'home' ? 'away' : 'home';
      const p = resolvePossession(rng, {
        attack: atk.onCourt, defence: def.onCourt,
        startType: i % 2 === 0 ? 'centre' : 'turnover',
        repertoire: side === 'home' ? homeRepertoire : awayRepertoire,
        familiarity: side === 'home' ? homeFamiliarity : awayFamiliarity,
        understanding: side === 'home' ? homeUnderstanding : awayUnderstanding,
        sharpness: side === 'home' ? homeSharpness : awaySharpness,
        habits: side === 'home' ? homeHabits : awayHabits,
        team: side === 'home' ? homeTeamTactics : awayTeamTactics,
        atVenue: side === venue,
        atkPlan: side === 'home' ? homePlan : awayPlan,
        defPlan: side === 'home' ? awayPlan : homePlan,
        defFamiliarity: side === 'home' ? awayFamiliarity : homeFamiliarity,
        atkMuddle: muddle(side), defMuddle: muddle(other),
        defUnderstanding: side === 'home' ? awayUnderstanding : homeUnderstanding,
        atkEmphasis: side === 'home' ? homeEmphasis : awayEmphasis,
        defEmphasis: side === 'home' ? awayEmphasis : homeEmphasis,
        situation: {
          margin: score[side] - score[other],
          gap: side === 'home' ? homeGap : -homeGap,
          quarter: q,
        },
      });
      p.quarter = q; p.side = side; p.index = possessions.length;
      p.notability = notability(p);
      if (p.outcome === 'goal') { score[side]++; stats[side].goals++; stats[side].shots++; }
      else if (p.outcome === 'miss') stats[side].shots++;
      else stats[side].turnovers++;
      possessions.push(p);
      /* Netball: the side that conceded takes the next centre pass. */
      if (p.outcome === 'goal') centre = side === 'home' ? 'away' : 'home';
    }
  }
  return { score, stats, possessions, seed };
}
