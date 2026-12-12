/* THE MATCH ENGINE: a possession as a chain of passes up the court.

   Live since 12 Dec 2026: `createMatch` and `playAIMatch` (emulate-match.js)
   use `playMatchChain` unless given another `matchModel`. The earlier
   one-roll model, `playMatch` in emulate.js, is kept as the "classic"
   engine for comparison (pass it as `matchModel`). Same inputs, same output
   shape, plus each possession's chain of passes. The development notes are
   in docs/pass-chain-prototype.md; the harnesses in tools/dev-harness/pass-chain.

   What is different from the classic model:

   - A possession is a few steps through the thirds, not one roll. From a
     centre pass: into the centre third, into the attacking third, into the
     circle, the shot. From a ball won back: wherever it was won, so an
     interception in their circle becomes a short counter and a defensive
     rebound becomes a four-step bring-out.
   - Each step is a duel between named players. The receivers allowed in the
     target zone (the offside rules) lead against their direct opponents:
     her off-ball profile (A) against her marker's contesting profile (C). The
     thrower picks one, better with vision and ball choice. The pass then
     beats or loses to the interception chance: the thrower's on-ball profile
     (B) against the help defenders in that zone.
   - Profiles are weighted geometric means over each bib's skills, with a
     floor so one very low roll cannot sink her.
   - The shot reads her own marker for pressure; the rebound is GS and GA
     against GK and GD.
   - Who has the ball next follows from what happened, as on a court. The
     total number of possessions per quarter is kept, so the result can be
     compared with the live model.

   What is the same, borrowed from the classic model:
   the pictures (centre pass, fronted, one-on-one ...), calling a set play by
   familiarity, execution and the tactic edge, plan fit and confusion,
   fronting, transition, the concept edges, emphasis, venue, bad habits and
   the rushed shot. They act on the step they belong to: the centre-pass play
   on the first pass, the circle plays on the pass into the circle.

   Compare the engines with tools/dev-harness/pass-chain/compare.mjs. */
import * as EM from './emulate.js';
import { TACTICS, clamp, mulberry32, planFit } from './content.js';

/* ---- PROFILES ----------------------------------------------------------- */

/* A: off the ball, leading to receive. B: on the ball, passing. C: contesting.
   From docs/holistic-skills-plan.md, with shooting and rebounding taken out:
   the shot and the rebound read those directly. Weights are normalised. */
const PROFILE = {
  A: {
    GS: { leading: 0.20, driving: 0.10, holding: 0.35, vision: 0.05, speed: 0.05, stamina: 0.05 },
    GA: { leading: 0.25, driving: 0.20, holding: 0.10, vision: 0.15, speed: 0.12, stamina: 0.10 },
    WA: { leading: 0.25, driving: 0.20, holding: 0.10, vision: 0.20, speed: 0.12, stamina: 0.13 },
    C: { leading: 0.20, driving: 0.20, vision: 0.20, speed: 0.15, stamina: 0.25 },
    WD: { leading: 0.25, driving: 0.20, vision: 0.25, speed: 0.15, stamina: 0.15 },
    GD: { leading: 0.30, driving: 0.15, vision: 0.25, speed: 0.15, stamina: 0.15 },
    GK: { leading: 0.30, driving: 0.10, vision: 0.30, speed: 0.15, stamina: 0.15 },
  },
  B: {
    GS: { holding: 0.20, feed: 0.30, accuracy: 0.30, vision: 0.20 },
    GA: { holding: 0.10, feed: 0.35, accuracy: 0.30, vision: 0.25 },
    WA: { feed: 0.35, accuracy: 0.30, vision: 0.35 },
    C: { feed: 0.30, accuracy: 0.35, vision: 0.35 },
    WD: { feed: 0.20, accuracy: 0.45, vision: 0.35 },
    GD: { feed: 0.15, accuracy: 0.50, vision: 0.35 },
    GK: { feed: 0.10, accuracy: 0.55, vision: 0.35 },
  },
  C: {
    /* Reading the play (vision) takes a share of marking's weight since
       12 Dec 2026: marking alone carried 40-45% of every contest, and every
       pass has several, so a point of it was worth twice a point of passing. Now about a
       quarter, as much as reading the play. */
    GS: { marking: 0.24, intercepting: 0.40, speed: 0.15, vision: 0.21 },
    GA: { marking: 0.22, intercepting: 0.40, speed: 0.20, vision: 0.18 },
    WA: { marking: 0.22, intercepting: 0.35, speed: 0.25, vision: 0.18 },
    C: { marking: 0.22, intercepting: 0.35, speed: 0.25, vision: 0.18 },
    WD: { marking: 0.22, intercepting: 0.35, speed: 0.25, vision: 0.18 },
    GD: { marking: 0.24, intercepting: 0.35, speed: 0.20, vision: 0.21 },
    GK: { marking: 0.24, intercepting: 0.35, speed: 0.20, vision: 0.21 },
  },
};
const SKILL_FLOOR = 4;

/* What she brings to a profile right now: the geometric mean of her skills,
   times the same multipliers the live model puts on unit strength. */
/* Her skills and her fit for a bib do not change during a match, so the
   geometric mean and the fit are worked out once per girl, bib and profile.
   Keyed on the match's own agent, so next week's training is never stale. */
const BASE = new WeakMap();
function baseScore(agent, pos, kind) {
  let m = BASE.get(agent);
  if (!m) BASE.set(agent, (m = new Map()));
  const key = pos + kind;
  let v = m.get(key);
  if (v === undefined) {
    const w = PROFILE[kind][pos];
    let sw = 0, sl = 0;
    for (const k in w) { const x = w[k]; sw += x; sl += x * Math.log(Math.max(SKILL_FLOOR, agent.player.attr[k] || 10)); }
    v = Math.exp(sl / sw) * EM.fitFactor(agent.player, pos);
    m.set(key, v);
  }
  return v;
}

function score(agent, pos, kind, sit) {
  if (!agent) return 8;
  /* Her state of mind (mindOf): effort tightens or loosens her marking.
     Temperament acts through the dials, not as one multiplier on all of it. */
  const m = sit && sit.minds && kind === 'C' ? sit.minds.get(agent) : null;
  const mood = m ? 1 + P.EFF_C * m.eff : 1;
  /* "Fades in the last quarter": her marking loosens, on top of tiring. */
  const fades = kind === 'C' && sit && sit.quarter === 4 && (agent.player.lapses || []).includes('fades_late') ? 1 - P.FADES_LATE_MARK : 1;
  return fades * baseScore(agent, pos, kind) * (1 - 0.35 * (agent.fatigue || 0)) * mood * EM.trustConfidence(agent);
}

/* ---- THE COURT ---------------------------------------------------------- */

/* Zones from the attacking side's point of view, and who may be in each. */
const ALLOWED = {
  back: ['GK', 'GD', 'WD', 'C'],
  mid: ['GD', 'WD', 'C', 'WA', 'GA'],
  front: ['GA', 'WA', 'C', 'GS'],
  circle: ['GS', 'GA'],
};
/* The defending bibs in the same stretch of court. */
const DEF_IN = {
  back: ['GS', 'GA', 'WA', 'C'],
  mid: ['GA', 'WA', 'C', 'WD', 'GD'],
  front: ['GK', 'GD', 'WD', 'C'],
  circle: ['GK', 'GD'],
};
/* Direct opponents. */
const MARK = { GS: 'GK', GA: 'GD', WA: 'WD', C: 'C', WD: 'WA', GD: 'GA', GK: 'GS' };
/* Where a ball lost going into a zone leaves the other side. */
const LOST_TO = { back: 'front', mid: 'mid', front: 'back', circle: 'back' };
/* The steps still to go from where a possession starts. */
const ROUTE = {
  centre: ['cp', 'front', 'circle'],
  back: ['back', 'mid', 'front', 'circle'],
  mid: ['front', 'circle'],
  front: ['circle'],
};
const STEP_ZONE = { cp: 'mid', back: 'back', mid: 'mid', front: 'front', circle: 'circle' };
/* Where the ball is when each kind of possession starts. */
const START_ZONE = { centre: 'mid', back: 'back', mid: 'mid', front: 'front' };

/* ---- CALIBRATION -------------------------------------------------------- */

/* Base log-odds of each step coming off between two average sides.
   Every skill effect (the duels, the shot, the rebound, height, patience)
   was scaled by 0.72 on 12 Dec 2026, so that a point of squad strength is
   worth about 5 goals of margin, as live (4.6), not 6.4. Scaling them all
   alike keeps the centre court at 0.85 of the shooters.
   Scaled again by 0.62, later that day, once patience paid and pressure on
   the thrower became a duel (passing then counted for much more): the
   strength slope back to 5.8, with the bases up 0.08, the shot's base at
   0.65 and a pass's time at 3.5 s, for 43 goals a match from 57
   possessions a side at 64% shooting. Then the shot's slope raised to
   0.016 and the rest trimmed by 0.88, to keep the centre court at 0.85
   of the shooters (10 leagues; it had risen to 1.16). */
export const P = {
  BASE: { cp: 3.08, back: 3.28, mid: 2.88, front: 2.38, circle: 1.41, keep: 3.6 },
  LEAD_SCALE: 4,      // points of A-minus-C for one unit of lead
  LEAD_NOISE: 0.6,    // how much each lead varies attempt to attempt: girls moving
  K_LEAD: 0.12963,       // log-odds per unit of the chosen receiver's lead
  PASS_SCALE: 4,      // points of B-minus-defence for one unit of pass
  K_PASS: 0.14142,
  PRESS_DUEL: 1,      // 1: the thrower's passing counts against the girl pressing her
  W_PRESS: 0.55,      // share of the pass defence that is the thrower's own marker
  K_PRESS: 0.25534,      // and her own pull on top: hands over the ball, the lane blocked
  BETA: 1.4,          // how well an average thrower picks the open girl
  BETA_CHOICE: 0.7,   // plus this per unit of ball-choice understanding over average
  /* Working the ball. With no good forward lead, a side may pass back or
     square and try again; with a poor position in the circle, a shooter may
     pass out and be fed again. Better ball choice and composure make it more
     likely, and better passing makes it safer. */
  /* Patience that pays (12 Dec 2026). The side weighs the pass in front of
     it against starting again: a safe pass back, then a fresh look. It
     recycles when that is likelier to get the ball through, so a good side
     is patient only when nothing is on, and a poor one, whose pass back is
     itself a risk, forces more. It used to set a bar that rose with its
     passing, which made good passers turn down options their team-mates
     could use: passing skill was worth almost nothing. */
  WORK_K: 12,         // how sharply the choice turns on the difference in chance (per 1.0)
  WORK_CHOICE: 0.5,   // ball-choice understanding sharpens the judgement (per unit over average)
  WORK_EDGE: 0.1,     // starting again must be this much likelier to be worth a pass
  FRESH_GAIN: [0, 0, 0.56, 0.85, 1.03, 1.16],   // expected best of k fresh leads, in noise units
  MAX_WORK: 4,        // passes spent working the ball, a possession
  SHOT_READY: 0.15,   // a position in the circle below this is worth passing out of, for an average side
  SHOT_WORK_K: 2.0,   // how sharply that turns on how far below it she is
  K_POS: 0.02357,        // chance of scoring per unit of position in the circle
  LAPSE_STEP: 0.011,  // chance per pass that one habit of one involved girl shows
  LAPSE_ATK: 2.2,     // log-odds off when an attacker's habit shows
  LAPSE_DEF: 1.6,     // log-odds on when her marker's does
  KEEPER_K: 0.02182,     // chance off the shot per point of her marker's contest
  PLAY_MUL: 0.8,         // share of the live model's set-play edges carried over (the drilling dial)
  VENUE_MUL: 1,       // share of the live model's home edge carried over
  REB_K: 0.00786,        // rebound chance per point of rebounding difference
  SHOT_BASE: 0.65,    // an average shooter's chance from an average position, unpressed
  SHOT_SLOPE: 0.016,  // chance of scoring per point of shooting accuracy (live: 0.07):
                      // low, so the centre court is worth about what the shooters are
  /* Timing. How long the thrower holds the ball before releasing it, and
     what that costs: every lead fades while she holds. */
  DEC_BASE: 1.2,      // seconds an average thrower takes over an easy decision
  DEC_K: 0.35,        // faster by this (log) per unit of vision over average
  DEC_CHOICE: 0.2,    // ball-choice understanding counts as this many units of vision
  CLEAR: 0.5,         // a lead this good is plainly on: no hesitation
  HESITATE: 0.8,      // seconds more per unit of lead short of that
  FADE: 0.3,          // units of lead lost per second held
  HOLD_AT: -1.0,      // log-odds an average passer holds to let her side move again
  HOLD_K: 1.5,        // more likely per unit of her passing over average
  HOLD_SECS: 2,
  /* HEIGHT, in units of 10 cm between the two girls in a duel. Height
     cannot be trained, so each is about what 2-3 points of the matching
     skill is worth. */
  H_CIRCLE: 0.09821,     // units of lead for a shooter over her marker: the high ball in
  H_AIR: 0.01964,        // the same outside the circle, where speed and timing matter more
  H_SHOT: 0.01178,       // chance off the shot when her marker is taller
  H_REB: 0.01572,        // chance of the rebound, circle against circle
  /* CONCEPTS, acting through the mechanics rather than as a flat edge. In
     units of grasp over the league average (about -0.6 to +0.4). */
  LT_FADE: 0.12,       // lead timing: leads fade this much slower per unit
  SPACE_HELP: 0.15,    // spacing: help defence this much weaker per unit
  SWITCH_K: 0.55,      // switching: after a hold or a recycle, leads this much smaller per unit
  /* HABITS, acting through the mechanics. Chance a habit shows on a pass
     where it can. */
  HABIT_RATE: 0.2,
  NO_CLEAR: 0.6,      // "doesn't clear": units of lead lost on the next look, having just passed,
  NO_CLEAR_CLOG: 0.3, // and log-odds off the next pass: she and her marker clog the space
  BALL_LEAD: 0.4,     // "leads to the ball": units of lead lost, and the pass easier to read
  PANIC: 0.35,        // "panics on the count": log-odds off a pass thrown without looking
  FLAT_PASS: 0.5,     // "throws into traffic": log-odds off the forced pass
  FADES_LATE_MARK: 0.06, // "fades in the last quarter": share off her contest in the fourth
  /* PERSONALITY ON COURT. Each girl has four dials, set every possession by
     her temperament, the score, the clock, momentum, her own recent mistakes,
     her duel, her morale and who is beside her (mindOf). Around 0; about
     -1.5..+1.5 at the extremes. */
  COMP_HOLD: 0.35,    // composure: hold time multiplied by exp(-this x composure)
  COMP_PANIC: 0.12,   // chance a pressed pass is panicked, per unit of composure below 0
  COMP_SHOT: 0.05,    // chance of scoring per unit of the shooter's composure
  APP_LEAD: 0.35,     // appetite: units of lead per unit (does she want the ball?)
  EFF_C: 0.07,        // effort: share on her contest per unit
  RISK_BAR: 0.5,      // risk: the thrower's bar for forcing a pass falls this much per unit
  LEADER_LIFT: 0.12,  // a leader on court: composure for the others, per unit of pressure
  CAPTAIN_LIFT: 0.5,  // the armband: times CAPTAIN_SQUAD for her temperament
  MORALE_LOW: 45,     // morale below this costs effort and appetite
  MORALE_K: 0.6,      // effort lost at morale 0
  /* THE CLOCK AS A TACTIC. In the last minutes, a side ahead slows the game
     and one behind hurries; better ball choice manages it better. */
  CLOCK_LATE: 240,    // seconds left in the fourth quarter when it starts
  CLOCK_BAR: 0.6,     // ahead: the bar for forcing a pass rises (recycle, keep it)
  CLOCK_HOLD: 0.8,    // ahead: seconds more on the ball each pass
  CLOCK_RUSH: 0.6,    // behind: the bar falls, and the hold shortens by this share
  /* THE CLOCK, in seconds. A quarter is played until its time runs out. */
  QUARTER_SECS: 15 * 60,
  CENTRE_SECS: 12,    // setting up for a centre pass
  RESTART_SECS: 4,    // picking the ball up after a turnover or rebound
  PASS_SECS: 3.5,       // a pass's lead, flight and landing, besides the hold
  SHOT_SECS: 4,
};
/* Tuning runs override these with CHAIN_P (tools/dev-harness/pass-chain/chain.mjs). */

const sig = (x) => 1 / (1 + Math.exp(-x));

/* THE LIVE MODEL'S EDGES, KEPT WHOLE. Each of them (a set play, fronting, the
   plan, home) was fitted as an addition to the chance of reaching a shot. On
   a chain, putting one on a single step lets the other steps dilute it, and a
   step that already comes off 95% of the time cannot take it. So the
   possession's edges are added up and spread over every step on its route,
   as one shift in log-odds, sized so the chance of the whole route coming off
   moves by what it moves by in the live model. The drilling dial and the
   home edge carry over as fitted. */
function routeShift(start, edge) {
  if (!edge) return 0;
  const route = ROUTE[start].map((x) => P.BASE[x]);
  const chance = (x) => route.reduce((p, b) => p * sig(b + x), 1);
  const target = clamp(chance(0) + edge, 0.02, 0.98);
  let lo = -6, hi = 6;
  for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (chance(mid) < target) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}

const AVG_GRASP = 0.55;
const CONCEPT_AVERAGE = { spacing: 0.64, leadTiming: 0.67, circleWork: 0.68, switching: 0.69 };
const g = (m, k) => (m[k] ?? CONCEPT_AVERAGE[k]) - CONCEPT_AVERAGE[k];
const ATTACK_LAPSES = { drifts: 'bad_pass' };
/* Habits that act through the passing mechanics (see pass, look and holdFor). */
const HABIT_TURNOVER = { panics: 'bad_pass', flat_pass: 'intercept', no_clear: 'held_ball', ball_lead: 'intercept' };
const has = (agent, key) => !!(agent && (agent.player.lapses || []).includes(key));
const tall = (agent) => (agent && agent.player.heightCm) || 160;
const DEFENCE_LAPSES = { loses_mark: true, ball_watch: true, drifts: true };
const TRANSITION_LAPSES = { slow_recover: true, stops_watching: true };
const FRONTABLE = { fronted: true, one_on_one: true, held_shooter: true };
const HABIT_SUITS = {
  the_hold: ['fronted', 'held_shooter'], front_cut: ['one_on_one', 'fronted'],
  roll_off: ['one_on_one', 'held_shooter'], give_and_go: ['open', 'centre_pass', 'packed_circle'],
};
const TEAM_SUITS = { channelling: ['open', 'centre_pass', 'one_on_one'], circle_rotation: ['packed_circle', 'held_shooter', 'fronted'] };

/* ---- BORROWED FROM THE LIVE MODEL --------------------------------------- */

function circleMoment(rng, circleDef, front) {
  const sharp = clamp((circleDef - 9) / 6, 0, 1);
  const f = EM.FRONT_SHIFT * front;
  const r = rng();
  if (r < 0.14 + 0.16 * sharp + f) return 'fronted';
  if (r < 0.30 + 0.24 * sharp + f) return 'one_on_one';
  if (r < 0.40 + 0.28 * sharp + f) return 'packed_circle';
  if (r < 0.48 + 0.30 * sharp + f) return 'held_shooter';
  return 'open';
}

function selectTactic(rng, moment, repertoire, familiarity, u) {
  const wants = EM.MOMENTS[moment].wants;
  const have = wants && repertoire.includes(wants);
  const read = clamp(0.18 + 0.62 * familiarity + 0.20 * u.ballChoice, 0, 0.95);
  if (have && rng() < read) return { tactic: wants, suited: true };
  if (repertoire.length && rng() < EM.MISCALL_FULL * Math.min(1, repertoire.length / 5)) {
    const pick = repertoire[Math.floor(rng() * repertoire.length)];
    return { tactic: pick, suited: pick === wants };
  }
  return { tactic: null, suited: false };
}

function tacticEdgeOf(sel, sharpness, u, du) {
  if (!sel.tactic) return { edge: 0, execution: 0 };
  const sharp = clamp((sharpness[sel.tactic] || 0) / 100, 0, 1);
  const grasp = clamp(u[TACTICS[sel.tactic].teaches] ?? u.spacing, 0, 1);
  const execution = clamp(0.35 + 0.45 * sharp + 0.20 * grasp, 0, 1);
  const edge = sel.suited
    ? 0.34 * execution * (1 - EM.COVER_DAMP * ((du.helpCover ?? AVG_GRASP) - AVG_GRASP))
    : -0.16 * (0.4 + 0.6 * execution);
  return { edge, execution };
}

function standingEdge(habits, team, moment, sharpness, u) {
  let e = 0;
  for (const id of Object.values(habits || {})) {
    if (!HABIT_SUITS[id]) continue;
    const q = 0.3 + 0.5 * clamp((sharpness[id] || 0) / 100, 0, 1) + 0.2 * clamp(u[TACTICS[id]?.teaches] ?? 0.4, 0, 1);
    e += (HABIT_SUITS[id].includes(moment) ? 0.035 : 0.008) * q;
  }
  for (const id of team || []) {
    if (!TEAM_SUITS[id]) continue;
    const q = 0.3 + 0.5 * clamp((sharpness[id] || 0) / 100, 0, 1) + 0.2 * clamp(u[TACTICS[id]?.teaches] ?? 0.4, 0, 1);
    e += (TEAM_SUITS[id].includes(moment) ? 0.055 : 0.012) * q;
  }
  return e;
}

const pullOff = (f) => clamp((f - 0.3) / 0.6, 0, 1);
function shockAt(shock, i) {
  if (!shock || !(shock.amount > 0) || i < shock.from || i >= shock.from + shock.span) return 0;
  return shock.amount * (1 - (i - shock.from) / shock.span);
}

/* ---- ONE POSSESSION ------------------------------------------------------ */

function gauss(rng) {
  return Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());
}

function pickOne(rng, items, weights) {
  const total = weights.reduce((a, b) => a + b, 0);
  let r = rng() * total;
  for (let i = 0; i < items.length; i++) { r -= weights[i]; if (r <= 0) return items[i]; }
  return items[items.length - 1];
}

function habitShows(rng, agent, table) {
  for (const l of (agent && agent.player.lapses) || []) if (table[l] && rng() < P.LAPSE_STEP) return l;
  return null;
}

/* What the armband does for the side, by the captain's temperament: the same
   ranking as the career's CAPTAIN_SQUAD (src/career.js), where it moves the
   squad's mood each week. */
const CAPTAIN_SQUAD = { leader: 0.3, steady: 0.1, bigGame: 0.1, battler: 0.1, frontrunner: 0.05, nervy: -0.2 };

/* How much the moment weighs: a close score, late (shared with the game). */
function pressureOf(sit) {
  return sit ? EM.matchPressure(sit.margin, sit.quarter, sit.left != null ? sit.left / P.QUARTER_SECS : 0.5) : 0;
}

/* Her dials this possession: composure, appetite, effort and risk. */
function mindOf(agent, sit, lift) {
  const d = { comp: lift, app: 0, eff: 0, risk: 0 };
  if (!agent || !sit) return d;
  const pl = agent.player, id = pl.id;
  const t = (pl.hidden && pl.hidden.temperament) || 'steady';
  const pr = pressureOf(sit);
  const behind = clamp(-sit.margin / 8, 0, 1), ahead = clamp(sit.margin / 8, 0, 1);
  const run = sit.run || 0;                       // + her side's unanswered goals, - theirs
  const erred = sit.errs && sit.errs.has(id);     // lost the ball in the last few possessions
  const duel = sit.duels && sit.duels.get(id);
  const beaten = duel && duel.n >= 3 && duel.lost / duel.n >= 0.4;
  switch (t) {
    case 'nervy':
      d.comp += -1.0 * pr - (erred ? 0.5 : 0) - (run <= -3 ? 0.3 : 0) + (Math.abs(sit.margin) > 10 ? 0.1 : 0);
      d.app += -0.6 * pr - (erred ? 0.4 : 0);
      break;
    case 'frontrunner':
      d.comp += 0.35 * ahead + (run >= 3 ? 0.2 : 0) - (erred ? 0.5 : 0) - 0.4 * behind;
      d.app += 0.35 * ahead - 0.9 * behind + (run >= 3 ? 0.2 : 0) - (beaten ? 0.6 : 0);
      d.eff += -0.8 * behind;
      break;
    case 'battler':
      d.eff += 0.7 * behind; d.app += 0.6 * behind; d.risk += 0.6 * behind;
      break;
    case 'leader':
      d.comp += 0.2 * pr;
      break;
    case 'bigGame': {
      const g = sit.gap || 0;
      if (g < 0) d.comp += 0.5 * Math.min(1, -g / 2);
      else { d.eff -= 0.4 * Math.min(1, g / 2); d.app -= 0.2 * Math.min(1, g / 2); }
      break;
    }
    default: break;   // steady: no swings, and a mistake does not follow her
  }
  const mor = sit.morale && sit.morale[id];
  if (mor != null && mor < P.MORALE_LOW) {
    const low = (P.MORALE_LOW - mor) / P.MORALE_LOW;
    d.eff -= P.MORALE_K * low; d.app -= 0.5 * P.MORALE_K * low;
  }
  return d;
}

/* What the girls around her give: a leader steadies the side when it is
   tight and late, and after it concedes; the captain's armband carries her
   temperament, for good (a leader) or ill (a nervy girl). */
function sideLift(side, sit, afterConceding) {
  if (!sit) return 0;
  const pr = pressureOf(sit);
  let lift = 0;
  for (const a of Object.values(side)) {
    if (!a) continue;
    const t = (a.player.hidden && a.player.hidden.temperament) || 'steady';
    const captain = sit.captain === a.player.id;
    if (t === 'leader') lift += P.LEADER_LIFT * (captain ? 1 : 0.5) * (0.5 + pr) * (afterConceding ? 1.5 : 1);
    if (captain) lift += P.CAPTAIN_LIFT * (CAPTAIN_SQUAD[t] ?? 0) * (0.5 + pr);
  }
  return lift;
}

export function resolveChain(rng, ctx) {
  const { attack, defence, start, thrower: firstThrower, repertoire, familiarity, understanding: u,
    sharpness, habits, team, atVenue, atkPlan, defPlan, defFamiliarity = 0.5,
    atkMuddle = 0, defMuddle = 0, defUnderstanding, situation, atkEmphasis, defEmphasis } = ctx;
  const du = defUnderstanding || {};
  const dsit = situation ? { ...situation, margin: -situation.margin, gap: -situation.gap, run: -(situation.run || 0),
    captain: situation.oppCaptain, morale: situation.oppMorale } : null;
  /* Each girl's state of mind this possession (see mindOf). A centre pass
     comes straight after conceding, except to start a quarter. */
  const afterConceding = start === 'centre' && !(situation && situation.quarterStart);
  const minds = new Map();
  const liftA = sideLift(attack, situation, afterConceding), liftD = sideLift(defence, dsit, false);
  for (const a of Object.values(attack)) if (a) minds.set(a, mindOf(a, situation, liftA));
  for (const a of Object.values(defence)) if (a) minds.set(a, mindOf(a, dsit, liftD));
  if (situation) situation.minds = minds;
  if (dsit) dsit.minds = minds;
  const mind = (a) => (a && minds.get(a)) || { comp: 0, app: 0, eff: 0, risk: 0 };
  /* The clock as a tactic: in the last minutes, ahead slows it, behind hurries. */
  const lateGame = situation && situation.quarter === 4 && situation.left != null && situation.left < P.CLOCK_LATE
    && Math.abs(situation.margin) <= 8 && situation.margin !== 0;
  const manage = lateGame ? (situation.margin > 0 ? 1 : -1) * (1 + 0.5 * ((u.ballChoice ?? AVG_GRASP) - AVG_GRASP) * 3) : 0;

  /* Possession-wide edges, in the live model's units (a chance of a shot). */
  const fit = atkPlan && defPlan ? planFit(atkPlan, defPlan) : 0;
  const planEdge = (fit > 0 ? EM.FIT_EDGE * fit * pullOff(familiarity) : EM.FIT_EDGE * fit * pullOff(defFamiliarity))
    - EM.CONFUSION_EDGE * atkMuddle + EM.CONFUSION_EDGE * defMuddle;
  const transition = start !== 'centre' ? EM.TRANSITION_EDGE * ((u.transition || 0) - (du.transition || 0)) : 0;
  /* Spacing, lead timing and switching act through the passes (look, pass). */
  const concepts = 0;
  const roughEdge = 0;   // emphasis reads the unit edge; the chain has none, so its lever is the base
  /* Put on the pass into the circle, the step the whole possession is for. */
  const global = planEdge + transition + concepts + EM.emphasisEdge(atkEmphasis, defEmphasis, roughEdge)
    + (atVenue ? P.VENUE_MUL * EM.VENUE_EDGE : 0);

  /* The pictures and the plays called, decided as the possession starts: the
     centre-pass play for the first pass, a circle play for the pass in. */
  let selCP = null, cpEdge = 0;
  if (start === 'centre') {
    selCP = selectTactic(rng, 'centre_pass', repertoire, familiarity, u);
    cpEdge = P.PLAY_MUL * (tacticEdgeOf(selCP, sharpness, u, du).edge + standingEdge(habits, team, 'centre_pass', sharpness, u));
  }
  const circleDef = (score(defence.GK, 'GK', 'C', dsit) + score(defence.GD, 'GD', 'C', dsit)) / 2;
  const moment = circleMoment(rng, circleDef, du.denyFront || 0);
  const sel = selectTactic(rng, moment, repertoire, familiarity, u);
  const { edge: rawEdge, execution } = tacticEdgeOf(sel, sharpness, u, du);
  const tEdge = P.PLAY_MUL * rawEdge;
  const fronting = FRONTABLE[moment]
    ? -EM.FRONT_EDGE * ((du.denyFront ?? AVG_GRASP) - AVG_GRASP) * (sel.tactic && sel.suited ? 0.35 : 1) : 0;
  const circleWork = ['fronted', 'held_shooter', 'packed_circle'].includes(moment) ? EM.CIRCLE_EDGE * g(u, 'circleWork') : 0;
  const shift = routeShift(start, global + cpEdge + tEdge + fronting + circleWork + P.PLAY_MUL * standingEdge(habits, team, moment, sharpness, u));

  const chain = [];
  let thrower = firstThrower;
  let where = START_ZONE[start];
  let defLapse = null;
  let worked = 0, position = 0, secs = 0;
  const choice = (u.ballChoice ?? AVG_GRASP) - AVG_GRASP;
  /* Late in a close game, the side ahead keeps the ball and the side behind
     forces it (in units of lead, as the clock tactics were tuned). */
  const bar = manage > 0 ? P.CLOCK_BAR * manage : manage < 0 ? P.CLOCK_RUSH * manage : 0;
  const beta = P.BETA + P.BETA_CHOICE * choice;
  const coverMul = 1 + 0.6 * ((du.helpCover ?? AVG_GRASP) - AVG_GRASP) - P.SPACE_HELP * g(u, 'spacing');
  const fade = P.FADE * Math.max(0.2, 1 - P.LT_FADE * g(u, 'leadTiming'));
  let reset = false, lastThrower = null;
  const route = ROUTE[start];
  let s = 0;

  /* What the thrower sees when she lands: each girl allowed in the zone
     leading against her marker. A side that gets clear well (off-ball
     profile A) has good options at once; the noise is girls moving. */
  const look = (zone) => {
    const cands = ALLOWED[zone].filter((pos) => pos !== thrower && attack[pos]);
    const det = [];
    const leads = cands.map((pos) => {
      const a = attack[pos], d = defence[MARK[pos]];
      const duel = (score(a, pos, 'A', situation) - score(d, MARK[pos], 'C', dsit)) / P.LEAD_SCALE;
      det.push(duel);
      let l = duel + P.LEAD_NOISE * gauss(rng);
      if (d) l += (zone === 'circle' ? P.H_CIRCLE : P.H_AIR) * (tall(a) - tall(d)) / 10;
      if (reset) l -= P.SWITCH_K * g(du, 'switching');
      l += P.APP_LEAD * mind(a).app;
      if (pos === lastThrower && has(a, 'no_clear') && rng() < 3 * P.HABIT_RATE) l -= P.NO_CLEAR;
      if (has(a, 'ball_lead') && rng() < P.HABIT_RATE) l -= P.BALL_LEAD;
      return l;
    });
    /* What a fresh look would offer on average: the best of the girls'
       leads before the noise of who happens to be moving. */
    const k = Math.min(det.length, P.FRESH_GAIN.length - 1);
    const fresh = det.length ? Math.max(Math.max(...det), det.reduce((t, x) => t + x, 0) / det.length + P.LEAD_NOISE * P.FRESH_GAIN[k]) : -Infinity;
    return { cands, leads, best: leads.length ? Math.max(...leads) : -Infinity, fresh };
  };
  /* How long she holds before releasing: quick with vision and ball-choice
     understanding, slower when nothing is clearly on. Every lead fades while
     she holds: an early pass meets a receiver still clear of her marker. */
  const holdFor = (best) => {
    const t = attack[thrower];
    const dec = (t ? (t.player.attr.vision * (1 - 0.35 * (t.fatigue || 0)) - 10) / 4 : 0) + P.DEC_CHOICE * choice;
    let h = (P.DEC_BASE * Math.exp(-P.DEC_K * dec) + P.HESITATE * Math.max(0, P.CLEAR - best)) * Math.exp(-P.COMP_HOLD * mind(t).comp);
    if (manage < 0) h *= 1 + P.CLOCK_RUSH * 0.5 * manage;
    return clamp(h, 0.3, 3);
  };

  /* One pass: from where the ball is to a zone, on what she sees, the
     thrower against her own marker and the help. */
  const pass = (step, zone, base, view) => {
    const { cands, leads } = view;
    if (!cands.length) return { skip: true };
    /* "Panics on the count": pressed, she throws the first pass she sees. */
    const pressed = DEF_IN[where].includes(MARK[thrower]) && defence[MARK[thrower]];
    const habitPanic = step !== 'cp' && pressed && has(attack[thrower], 'panics') && rng() < 2 * P.HABIT_RATE;
    const nerves = Math.max(0, -mind(attack[thrower]).comp);
    const panic = habitPanic || (step !== 'cp' && pressed && nerves > 0 && rng() < P.COMP_PANIC * nerves);
    const hold = step === 'cp' ? P.DEC_BASE : panic ? 0.3 : holdFor(view.best);
    const receiver = pickOne(rng, cands, leads.map((l) => Math.exp((panic ? 0 : beta) * l)));
    const lead = leads[cands.indexOf(receiver)] - fade * hold;
    const flat = step !== 'keep' && has(attack[thrower], 'flat_pass') && lead < 0 && rng() < 3 * P.HABIT_RATE;
    const marker = MARK[receiver];
    /* The pass is defended by the thrower's own marker, if she is allowed
       where the thrower stands (the WD on the WA feeding the circle, the C on
       the C at the centre pass), and by the other defenders around the ball:
       in the zone it leaves and the zone it goes to. */
    const presser = MARK[thrower];
    const press = DEF_IN[where].includes(presser) && defence[presser] ? score(defence[presser], presser, 'C', dsit) : null;
    const around = [...new Set([...DEF_IN[where], ...DEF_IN[zone]])].filter((pos) => pos !== marker && pos !== presser && defence[pos]);
    const help = around.length ? around.reduce((t, pos) => t + score(defence[pos], pos, 'C', dsit), 0) / around.length : 10;
    const against = press == null ? help * coverMul : P.W_PRESS * press + (1 - P.W_PRESS) * help * coverMul;
    let logit = base + P.K_LEAD * lead + P.K_PASS * (score(attack[thrower], thrower, 'B', situation) - against) / P.PASS_SCALE
      /* Her own marker on the ball: a duel, so a fine passer beats the
         pressure as a fine presser forces the error (it was the presser's
         alone, which made marking worth several times passing). */
      - (press == null ? 0 : P.K_PRESS * (press - (P.PRESS_DUEL ? score(attack[thrower], thrower, 'B', situation) : 10)) / P.PASS_SCALE);
    if (flat) logit -= P.FLAT_PASS;
    if (panic) logit -= P.PANIC;
    const clog = lastThrower && has(attack[lastThrower], 'no_clear') && rng() < 2 * P.HABIT_RATE;
    if (clog) logit -= P.NO_CLEAR_CLOG;
    const atkL = (habitPanic && 'panics') || (flat && 'flat_pass') || (clog && 'no_clear')
      || habitShows(rng, attack[thrower], ATTACK_LAPSES) || habitShows(rng, attack[receiver], ATTACK_LAPSES);
    const defL = habitShows(rng, defence[marker], DEFENCE_LAPSES)
      || (chain.length === 0 && start !== 'centre' ? habitShows(rng, defence[marker], TRANSITION_LAPSES) : null);
    if (atkL && ATTACK_LAPSES[atkL]) logit -= P.LAPSE_ATK;
    if (defL) { logit += P.LAPSE_DEF; defLapse = { side: 'def', pos: marker, key: defL }; }
    const ok = rng() < sig(logit);
    /* Running the clock: time on the ball that is not hesitation, so the
       leads do not fade for it; the side has set itself to keep the ball. */
    secs += P.PASS_SECS + hold + (manage > 0 ? P.CLOCK_HOLD * manage : 0);
    chain.push({ step, zone, thrower, receiver, marker, ok, lead, hold, panic,
      throwerId: attack[thrower] ? attack[thrower].player.id : null,
      receiverId: attack[receiver].player.id, markerId: defence[marker] ? defence[marker].player.id : null,
      presserId: press != null ? defence[presser].player.id : null });
    if (ok) { lastThrower = thrower; thrower = receiver; where = zone; held = false; reset = step === 'keep'; return { lead }; }
    /* Lost: picked off by her marker, or by the girl on the thrower. */
    const forced = rng() < clamp(0.45 - 0.25 * lead + (flat || has(attack[receiver], 'ball_lead') ? 0.15 : 0), 0.15, 0.85);
    const by = forced ? (press != null && rng() < 0.35 ? presser : marker) : MARK[receiver];
    let kind = panic ? 'bad_pass' : forced ? 'intercept' : pickOne(rng, ['bad_pass', 'held_ball', 'footwork', 'contact', 'offside'], [24, 14, 12, 10, 6]);
    if (atkL) kind = ATTACK_LAPSES[atkL] || HABIT_TURNOVER[atkL];
    return { lost: { kind, atkL, zone, by, who: clog ? lastThrower : thrower } };
  };
  const turnover = (lost) => ({
    outcome: 'turnover', turnoverKind: lost.kind, moment: start === 'centre' ? 'centre_pass' : moment, circleMoment: moment,
    lapse: lost.atkL ? { side: 'atk', pos: lost.who, key: lost.atkL } : null,
    tactic: sel.tactic || (selCP && selCP.tactic), suited: sel.tactic ? sel.suited : !!(selCP && selCP.suited), execution,
    breakAt: clamp((s + 0.5) / route.length, 0, 1), shooter: null, made: false, chain, secs, worked, holds, pressure: pressureOf(situation),
    /* The other side's ball: where, and in whose hands. */
    next: { start: LOST_TO[lost.zone], thrower: lost.by },
  });
  /* With nothing good on, a fine passer can hold the ball (within her three
     seconds) and let her side move again: a fresh look, at a cost in time. */
  let held = false, holds = 0;
  const wantsToHold = () => {
    if (held || !attack[thrower] || has(attack[thrower], 'panics')) return false;
    return rng() < sig(P.HOLD_AT + P.HOLD_K * (score(attack[thrower], thrower, 'B', situation) - 10) / P.PASS_SCALE);
  };
  /* The chance a pass with this lead comes off, as the thrower judges it:
     the step's base, the lead, and her own passing. */
  const passOdds = (base, lead) => sig(base + P.K_LEAD * lead
    + P.K_PASS * (score(attack[thrower], thrower, 'B', situation) - 10) / P.PASS_SCALE);
  /* Is starting again likelier to get the ball through than forcing this?
     `now` and `again` are chances; a risk-taker forces more, and a side
     running the clock (or chasing it) leans the other way. */
  const judge = (now, again) => worked < P.MAX_WORK
    && !(has(attack[thrower], 'flat_pass') && rng() < 3 * P.HABIT_RATE)
    && rng() < sig(P.WORK_K * (1 + P.WORK_CHOICE * choice) * (again - now - P.WORK_EDGE)
      + P.SHOT_WORK_K * (bar - P.RISK_BAR * mind(attack[thrower]).risk));   // as when it was a bar, in units of lead
  const wantsToWork = (step, view) => {
    const keep = look(where);
    const back = passOdds(P.BASE.keep + shift, keep.fresh);
    return judge(passOdds(P.BASE[step] + shift, view.best), back * passOdds(P.BASE[step] + shift, view.fresh));
  };

  /* A shooter in a poor position may pass out and be fed again: the same
     judgement, on the shot. */
  const wantsBetterShot = (pos) => worked < P.MAX_WORK
    && !(has(attack[thrower], 'flat_pass') && rng() < 3 * P.HABIT_RATE)
    && rng() < sig(P.SHOT_WORK_K * (P.SHOT_READY + bar - P.RISK_BAR * mind(attack[thrower]).risk - pos));

  while (s < route.length) {
    const step = route[s];
    const zone = STEP_ZONE[step];
    let view = look(zone);
    /* The centre pass must go: there is nothing to work it from. */
    if (step !== 'cp' && view.best < view.fresh) {
      if (wantsToHold()) {
        held = true; holds++;
        secs += P.HOLD_SECS;
        reset = true;
        view = look(zone);
      }
      if (wantsToWork(step, view)) {
        worked++;
        const r = pass('keep', where, P.BASE.keep + shift, look(where));
        if (r.lost) return turnover(r.lost);
        continue;
      }
    }
    const r = pass(step, zone, P.BASE[step] + shift, view);
    if (r.skip) { s++; continue; }
    if (r.lost) return turnover(r.lost);
    if (step === 'circle') {
      position = r.lead;
      /* A poor position: pass back out to a feeder and be fed again. */
      if (position < P.SHOT_READY + bar && wantsBetterShot(position)) {
        worked++;
        const out = pass('keep', 'front', P.BASE.keep + shift, look('front'));
        if (out.lost) return turnover(out.lost);
        continue;   // s still points at the circle
      }
    }
    s++;
  }

  /* The shot, by whoever received in the circle. */
  const shooter = thrower === 'GA' ? 'GA' : 'GS';
  const sh = attack[shooter];
  const keeper = defence[MARK[shooter]];
  const acc = sh ? (sh.player.attr.shooting * 0.65 + sh.player.attr.accuracy * 0.35) * EM.fitFactor(sh.player, shooter)
    * EM.trustConfidence(sh) : 11;
  const pressure = clamp((score(keeper, MARK[shooter], 'C', dsit) - 10) * P.KEEPER_K
    + (keeper && sh ? P.H_SHOT * (tall(keeper) - tall(sh)) / 10 : 0), 0, 0.33);
  const tired = sh ? 0.20 * sh.fatigue : 0;
  let pGoal = clamp(P.SHOT_BASE + P.SHOT_SLOPE * (acc - 10) + P.COMP_SHOT * mind(sh).comp - pressure - tired + 0.10 * tEdge + P.K_POS * clamp(position, -1.5, 1.5), 0.15, 0.95);
  secs += P.SHOT_SECS;
  const rushed = !!(sh && (sh.player.lapses || []).includes('rush_shot') && rng() < EM.RUSH_SHOT_RATE);
  if (rushed) pGoal = Math.max(0.1, pGoal - EM.RUSH_SHOT_HIT);
  let made = rng() < pGoal;

  /* The rebound: the circle against the circle. */
  let putback = false;
  if (!made) {
    const reb = (a) => (a ? a.player.attr.rebounding : 10);
    const atk = reb(attack.GS) * 0.65 + reb(attack.GA) * 0.35;
    const def = reb(defence.GK) * 0.6 + reb(defence.GD) * 0.4;
    const hAtk = tall(attack.GS) * 0.65 + tall(attack.GA) * 0.35, hDef = tall(defence.GK) * 0.6 + tall(defence.GD) * 0.4;
    const pBack = clamp(EM.PUTBACK_BASE - EM.PUTBACK_BOX * ((du.reboundBox ?? AVG_GRASP) - AVG_GRASP) + P.REB_K * (atk - def)
      + P.H_REB * (hAtk - hDef) / 10, 0.03, 0.4);
    if (rng() < pBack) { putback = rng() < pGoal * 0.9; made = putback; }
  }
  return {
    outcome: made ? 'goal' : 'miss', turnoverKind: null, moment: start === 'centre' ? 'centre_pass' : moment, circleMoment: moment,
    tactic: sel.tactic || (selCP && selCP.tactic), suited: sel.tactic ? sel.suited : !!(selCP && selCP.suited), execution, breakAt: 1, shooter, made, rushed, putback,
    lapse: defLapse && made ? defLapse : null, chain, secs, worked, holds, position, pressure: pressureOf(situation),
    next: made ? { start: 'centre' } : { start: 'back', thrower: defence.GK ? 'GK' : 'GD' },
  };
}

/* ---- THE MATCH ------------------------------------------------------------ */

/* Same configuration and return shape as `playMatch` in src/emulate.js. */
export function playMatchChain(cfg) {
  const {
    seed, home, away, homeRepertoire = [], awayRepertoire = [], homeSharpness = {}, awaySharpness = {},
    homeFamiliarity = 0.5, awayFamiliarity = 0.5, homeUnderstanding = {}, awayUnderstanding = {},
    homeHabits = null, awayHabits = null, homeTeamTactics = null, awayTeamTactics = null,
    homePlan = null, awayPlan = null, homeHabit = 0, awayHabit = 0, homeShock = null, awayShock = null,
    homeTrust = null, homeCaptain = null, awayCaptain = null, homeMorale = null, awayMorale = null, homeEmphasis = null, awayEmphasis = null, onQuarterEnd = null, venue = null,
  } = cfg;
  const rng = mulberry32(seed >>> 0);
  const score = { home: 0, away: 0 };
  const stats = { home: { shots: 0, goals: 0, turnovers: 0 }, away: { shots: 0, goals: 0, turnovers: 0 } };
  const possessions = [];
  const other = (s) => (s === 'home' ? 'away' : 'home');
  const paper = (side) => {
    const on = side.onCourt || {};
    let t = 0, n = 0;
    for (const [pos, a] of Object.entries(on)) { t += (score_(a, pos, 'A') + score_(a, pos, 'B') + score_(a, pos, 'C')) / 3; n++; }
    return n ? t / n : 10;
  };
  const score_ = (a, pos, k) => (PROFILE[k][pos] ? scoreOf(a, pos, k) : 10);
  const homeGap = paper(home) - paper(away);
  let firstCentre = rng() < 0.5 ? 'home' : 'away';

  let gi = 0;
  /* What the girls remember during the match: the run of goals, who lost the
     ball lately (possession index), and each girl's duel this quarter. */
  let streak = { side: null, n: 0 };
  const errs = new Map();
  let duels = new Map();
  for (let q = 1; q <= EM.QUARTERS; q++) {
    duels = new Map();
    if (onQuarterEnd && q > 1) onQuarterEnd(q - 1, { home, away });
    let ball = { side: q % 2 === 1 ? firstCentre : other(firstCentre), start: 'centre', thrower: 'C' };
    /* The quarter runs until its clock does. A side that keeps the ball
       longer uses more of it. */
    let clock = 0, quarterStart = true;
    while (clock < P.QUARTER_SECS) {
      const side = ball.side, opp = other(side);
      const atk = side === 'home' ? home : away, def = side === 'home' ? away : home;
      const muddle = (s) => (s === 'home'
        ? Math.max(0, homeHabit - homeFamiliarity) + shockAt(homeShock, gi) * EM.trustSettles(homeTrust)
        : Math.max(0, awayHabit - awayFamiliarity) + shockAt(awayShock, gi));
      const H = side === 'home';
      /* Each possession has its own stream, so a change to one girl moves
         the possessions she touches and not the luck of the whole match. */
      const prng = mulberry32((seed ^ Math.imul(gi + 1, 0x9E3779B1)) >>> 0);
      gi++;
      const p = resolveChain(prng, {
        attack: atk.onCourt, defence: def.onCourt, start: ball.start,
        thrower: ball.start === 'centre' ? 'C' : (atk.onCourt[ball.thrower] ? ball.thrower : Object.keys(atk.onCourt)[0]),
        repertoire: H ? homeRepertoire : awayRepertoire, familiarity: H ? homeFamiliarity : awayFamiliarity,
        understanding: H ? homeUnderstanding : awayUnderstanding, sharpness: H ? homeSharpness : awaySharpness,
        habits: H ? homeHabits : awayHabits, team: H ? homeTeamTactics : awayTeamTactics, atVenue: side === venue,
        atkPlan: H ? homePlan : awayPlan, defPlan: H ? awayPlan : homePlan, defFamiliarity: H ? awayFamiliarity : homeFamiliarity,
        atkMuddle: muddle(side), defMuddle: muddle(opp), defUnderstanding: H ? awayUnderstanding : homeUnderstanding,
        atkEmphasis: H ? homeEmphasis : awayEmphasis, defEmphasis: H ? awayEmphasis : homeEmphasis,
        situation: {
          margin: score[side] - score[opp], gap: H ? homeGap : -homeGap, quarter: q, left: P.QUARTER_SECS - clock, quarterStart,
          run: streak.side === side ? streak.n : -streak.n,
          errs: new Set([...errs].filter(([, at]) => gi - at <= 6).map(([id]) => id)), duels,
          captain: H ? homeCaptain : awayCaptain, oppCaptain: H ? awayCaptain : homeCaptain,
          morale: H ? homeMorale : awayMorale, oppMorale: H ? awayMorale : homeMorale,
        },
      });
      quarterStart = false;
      p.margin = score[side] - score[opp]; p.left = P.QUARTER_SECS - clock;
      for (const c of p.chain || []) {
        if (c.receiverId && c.step !== 'keep') {
          const d = duels.get(c.receiverId) || { n: 0, lost: 0 };
          d.n++; if (!c.ok) d.lost++; duels.set(c.receiverId, d);
        }
      }
      const lastPass = p.chain && p.chain[p.chain.length - 1];
      if (p.outcome === 'turnover' && lastPass && lastPass.throwerId) errs.set(lastPass.throwerId, gi);
      if (p.outcome === 'goal') streak = streak.side === side ? { side, n: streak.n + 1 } : { side, n: 1 };
      p.secs += ball.start === 'centre' ? P.CENTRE_SECS : P.RESTART_SECS;
      clock += p.secs;
      p.quarter = q; p.side = side; p.index = possessions.length; p.start = ball.start;
      p.notability = EM.notability(p);
      if (p.outcome === 'goal') { score[side]++; stats[side].goals++; stats[side].shots++; }
      else if (p.outcome === 'miss') stats[side].shots++;
      else stats[side].turnovers++;
      possessions.push(p);
      ball = p.next.start === 'centre'
        ? { side: opp, start: 'centre', thrower: 'C' }
        : { side: opp, start: p.next.start, thrower: p.next.thrower };
    }
  }
  return { score, stats, possessions, seed };
}

/* Profile score with no match situation, for strength on paper. */
function scoreOf(a, pos, k) { return score(a, pos, k, null); }
/* A side's mean profile score over a lineup, with no fatigue or mood: for
   harnesses that sort matches by how well each side passes or defends. */
export function sideProfile(team, lineup, kind) {
  let t = 0, n = 0;
  for (const [pos, id] of Object.entries(lineup || {})) {
    const player = team.players.find((x) => x.id === id);
    if (!player || !PROFILE[kind][pos]) continue;
    t += score({ player, fatigue: 0 }, pos, kind, null); n++;
  }
  return n ? t / n : 10;
}
export { PROFILE, ALLOWED, MARK };
