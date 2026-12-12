/* THE PASS-CHAIN MODEL — a prototype, not wired into the game.

   Spec: docs/pass-chain-engine.md. Visualiser: chain.html.

   WHERE IT SITS. The live match engine is `emulate.js`: a possession is one
   probability draw, decided from the management state, and the picture is
   invented afterwards (`picture.js` makes up the passes). This module resolves
   the SAME possession as a chain of passes. It takes the same context object as
   `resolvePossession` and returns the same record, plus a `chain` trace of
   every state it visited and why. So it can be swapped in behind
   `playMatch` without the adapter, the UI or the safety property noticing,
   and the picture could later draw the passes that really happened.

   WHAT IT KEEPS FROM THE EMULATION BRANCH, on purpose:
     - the moment (the defence's picture) and the tactic call, drawn the same
       way, because drilling acts on SELECTION, never on ability;
     - a suited play is worth real value and a wrong one run faithfully costs;
     - bad habits (`player.lapses`) bite at the moment that matters;
     - the calibration targets: ~112 possessions, 40-60 goals, about two in
       three shots scored, about 26 turnovers a side.

   THE STATE (what makes it Markov): who has the ball, which band of the court
   it is in, how free she was when she caught it, how long she has held it,
   which play is running and at which step, who passed last (give-and-go),
   which lapse is still to show, and how many passes have been made. Nothing
   else is remembered.

   Pure and seeded: every draw comes from the rng passed in. No DOM. */

import { TACTICS, clamp } from './content.js';
import { fitFactor, temperamentOnCourt, trustConfidence, MOMENTS } from './emulate.js';

/* ---- THE COURT, AS FIVE BANDS ------------------------------------------- */

/* Always seen from the attacking side: 0 is the circle it defends, 4 the one
   it shoots into. A defender's band is the same physical place, so the
   pairings mirror cleanly (a GS in band 4 is marked by a GK in band 4). */
export const BANDS = ['D circle', 'D third', 'Centre third', 'A third', 'A circle'];
export const THIRD_OF_BAND = [0, 0, 1, 2, 2];

/* The rules of netball, in the attacking side's frame. A defender's legal
   bands are the mirror of her bib's (GK = 4 - GS's), which is the same set
   as her opposite number's, so a marker can always follow her player. */
export const LEGAL = {
  GS: [3, 4], GA: [2, 3, 4], WA: [2, 3], C: [1, 2, 3], WD: [1, 2], GD: [0, 1, 2], GK: [0, 1],
};
export const LEGAL_DEF = {
  GK: [3, 4], GD: [2, 3, 4], WD: [2, 3], C: [1, 2, 3], WA: [1, 2], GA: [0, 1, 2], GS: [0, 1],
};
export const OPPOSITE = { GS: 'GK', GA: 'GD', WA: 'WD', C: 'C', WD: 'WA', GD: 'GA', GK: 'GS' };
export const ATTACK_BIBS = ['GS', 'GA', 'WA', 'C', 'WD', 'GD', 'GK'];

/* The ball may not cross a whole third without being touched. */
export const legalPass = (from, to) => Math.abs(THIRD_OF_BAND[from] - THIRD_OF_BAND[to]) <= 1;

/* Where each attacker stands, given where the ball is: the attack pushes
   forward, inside what the rules allow. `ahead` is the band she aims for
   relative to the ball. Shape, not physics — the separation score carries
   the rest. */
const AHEAD = { GS: 2, GA: 1, WA: 1, C: 0, WD: -1, GD: -1, GK: -2 };
export function bandOf(bib, ball) {
  const want = clamp(ball + AHEAD[bib], 0, 4);
  const legal = LEGAL[bib];
  let best = legal[0];
  for (const b of legal) if (Math.abs(b - want) < Math.abs(best - want)) best = b;
  return best;
}

/* ---- TUNABLE CONSTANTS -------------------------------------------------- */

/* One object, so the visualiser can show and adjust them live. Every number
   here is a first guess to be fitted against the emulation's targets
   (tools/chain-compare.mjs), not a claim about netball. */
export const K = {
  /* Separation (how free a receiver is), as a logistic of her freeing score
     against her marker's denial score, both 0..1. */
  SEP_SLOPE: 5.0,
  SEP_BIAS: 0.35,
  SEP_NOISE: 0.55,          // per-scan randomness, in logit units
  SEP_DRIVE: 0.9,           // what each half-second of driving is worth, in logit units, at full gap
  SEP_FORWARD: 0.32,        // a receiver further up the court is harder to free (more defenders goal-side)
  SEP_CIRCLE: 0.25,         // ...and the circle hardest of all
  /* The moment: how much the defence's picture tightens the bibs it names. */
  MOMENT_TIGHT: 0.7,
  /* Tactics and habits, in logit units on the separation of the girls they free. */
  PLAY_SUITED: 2.4,         // times execution, on the play's receiver
  PLAY_UNSUITED: 0.9,       // committed to the wrong shape: off everyone else
  HABIT: 0.45,              // a player habit, in a moment it suits
  TEAM_TACTIC: 0.25,        // channelling / circle rotation, where they suit
  GIVE_GO: 0.6,             // the passer, straight after her pass
  DEFENCE_FRONT: 0.9,       // per unit of denyFront above average, on a fronted bib
  LAPSE_SEP: 1.6,           // a lapse's effect on a separation, either way
  /* The pass. */
  RELEASE_BASE: 0.018,      // tipped at release by the passer's own marker
  RELEASE_SLOPE: 4.0,
  LANE_BASE: [0.006, 0.016, 0.035], // per help defender in the lane, by band distance 0/1/2
  WILD_BASE: 0.012,         // uncontested and still off target
  CONTEST_SLOPE: 4.0,       // marker against receiver when the ball arrives
  CONTEST_BIAS: -1.0,
  DROP_BASE: 0.014,
  FOOTWORK_BASE: 0.008,
  OFFSIDE_BASE: 0.004,
  DEF_CONTACT: 0.035,       // defender's contact: a penalty pass, the attack keeps it
  ATK_CONTACT: 0.008,
  /* The choice. */
  VALUE: [0.24, 0.32, 0.40, 0.50, 0.56],   // chance a possession with the ball here becomes a goal
  PERCEIVE_NOISE: 0.12,     // how wrong a passer with no vision is about a pass's value
  ACCEPT_START: -0.045,      // she wants this much better than holding before she lets go...
  ACCEPT_DROP: 0.06,        // ...and wants less of it every half-second
  PATIENCE: [-0.08, 0.0, 0.03, 0.05],      // ballChoice tier: how much more she waits for
  PLAY_PULL: 0.12,          // a drilled side looks for the play's receiver
  MAX_HELD: 3.0,            // seconds: the three-second rule
  HALF: 0.5,                // seconds per scan
  FLIGHT: 0.9,              // seconds a pass is in the air, roughly
  /* The shot (from emulate.js, with the defender named). */
  SHOT_BASE: 0.70,
  SHOT_SLOPE: 0.07,
  SHOT_SEP: 0.20,           // a shooter who caught it free shoots better
  SHOT_PRESSURE: 0.22,      // at most, from the circle defender
  SHOT_TIRED: 0.20,
  SHOT_RANGE_GA: 0.04,      // the GA shoots from further out, on average
  PUTBACK_BASE: 0.16,
  PUTBACK_BOX: 0.30,
  RUSH_RATE: 0.3, RUSH_HIT: 0.22,
  SHOOT_BIAS: 0.06,         // shooters are told to shoot: a pass inside the circle has to be clearly better
  /* Bad habits: chance per possession that one habit on one girl shows. */
  LAPSE_RATE: 0.022,
};

/* ---- READING A PLAYER --------------------------------------------------- */

/* How much each skill tires. Legs go first, hands later, the head last; how
   fast the head goes depends on the girl. */
const PHYSICAL = new Set(['speed', 'driving', 'leading', 'stamina', 'rebounding']);
const MENTAL_FADE = { nervy: 0.25, frontrunner: 0.15, bigGame: 0.10, steady: 0.05, leader: 0.05, battler: 0 };

/* Skill k of agent a, 0..1, with fatigue, bib fit, temperament and trust. */
export function eff(a, k, pos, situation) {
  if (!a) return 0.5;
  const raw = (a.player.attr?.[k] ?? 10) / 20;
  const fade = PHYSICAL.has(k) ? 0.35 : k === 'vision' ? MENTAL_FADE[a.player.hidden?.temperament || 'steady'] ?? 0.05 : 0.15;
  const mood = situation ? temperamentOnCourt(a.player, situation.margin, situation.gap, situation.quarter) : 1;
  return clamp(raw * (1 - fade * (a.fatigue || 0)) * fitFactor(a.player, pos) * mood * trustConfidence(a), 0, 1.2);
}

/* Understanding tier of agent a in concept k, 0..1, fading like the head. */
export function grasp(a, k) {
  if (!a) return 0.4;
  const t = (a.player.understanding?.[k] ?? 1) / 3;
  const fade = MENTAL_FADE[a.player.hidden?.temperament || 'steady'] ?? 0.05;
  return clamp(t * (1 - fade * (a.fatigue || 0)), 0, 1);
}

export const heightOf = (a) => (a ? clamp((a.player.heightCm - 145) / 30, 0, 1) : 0.5);
const avg = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;
const sig = (x) => 1 / (1 + Math.exp(-x));
const logit = (p) => Math.log(p / (1 - p));

function gauss(rng) {
  const u = Math.max(1e-9, rng());
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
}

/* ---- THE MOMENT AND THE CALL -------------------------------------------- */

/* Mirrors `readMoment` and `selectTactic` in emulate.js, deliberately copied
   rather than imported so the live engine's internals stay private. */
const FRONT_SHIFT = 0.03;
export function readMoment(rng, startType, defSharp, front) {
  if (startType === 'centre') return 'centre_pass';
  const f = FRONT_SHIFT * front;
  const r = rng();
  if (r < 0.14 + 0.16 * defSharp + f) return 'fronted';
  if (r < 0.30 + 0.24 * defSharp + f) return 'one_on_one';
  if (r < 0.40 + 0.28 * defSharp + f) return 'packed_circle';
  if (r < 0.48 + 0.30 * defSharp + f) return 'held_shooter';
  return 'open';
}
export function selectTactic(rng, moment, repertoire, familiarity, ballChoice) {
  const wants = MOMENTS[moment].wants;
  const have = wants && repertoire.includes(wants);
  const read = clamp(0.18 + 0.62 * familiarity + 0.20 * ballChoice, 0, 0.95);
  if (have && rng() < read) return { tactic: wants, suited: true };
  if (repertoire.length && rng() < 0.55) {
    const pick = repertoire[Math.floor(rng() * repertoire.length)];
    return { tactic: pick, suited: pick === wants };
  }
  return { tactic: null, suited: false };
}

/* Which bibs a moment tightens: the defence's picture, made concrete. */
const MOMENT_TIGHTENS = {
  fronted: ['GS'], held_shooter: ['GS', 'GA'], one_on_one: ['GA', 'WA', 'C'],
  packed_circle: ['GS', 'GA'], centre_pass: [], open: [],
};

/* What each set play is, as a short script of receptions: the bib meant to
   catch, and where. The step pointer lives in the state. */
export const PLAY_SCRIPTS = {
  split_line: [{ bib: 'WA', band: 2 }, { bib: 'GA', band: 3 }],
  overload_double_drive: [{ bib: 'GA', band: 3 }, { bib: 'WA', band: 3 }],
  clear_and_drive: [{ bib: 'GA', band: 4 }],
  screen_and_free: [{ bib: 'GS', band: 4 }],
  feed_the_pocket: [{ bib: 'WA', band: 3 }, { bib: 'GS', band: 4 }],
};
const HABIT_SUITS = {
  the_hold: ['fronted', 'held_shooter'], front_cut: ['one_on_one', 'fronted'],
  roll_off: ['one_on_one', 'held_shooter'], give_and_go: ['open', 'centre_pass', 'packed_circle'],
};
const TEAM_SUITS = {
  channelling: ['open', 'centre_pass', 'one_on_one'],
  circle_rotation: ['packed_circle', 'held_shooter', 'fronted'],
};

/* Bad habits, and the event each one bites on. */
export const LAPSE_EVENT = {
  flat_pass: 'choose', panics: 'choose', ball_lead: 'separation', drifts: 'separation',
  no_clear: 'separation', loses_mark: 'separation', ball_watch: 'separation',
  slow_recover: 'separation', stops_watching: 'separation',
};
const ATK_LAPSES = new Set(['flat_pass', 'ball_lead', 'panics', 'no_clear', 'drifts']);
const DEF_LAPSES = new Set(['loses_mark', 'ball_watch', 'drifts']);
const TRANSITION_LAPSES = new Set(['slow_recover', 'stops_watching']);

function drawLapse(rng, attack, defence, startType) {
  const cands = [];
  for (const pos of ['GS', 'GA', 'WA', 'C']) {
    for (const l of attack[pos]?.player.lapses || []) if (ATK_LAPSES.has(l)) cands.push({ side: 'atk', pos, key: l });
  }
  for (const pos of ['GK', 'GD', 'WD', 'C']) {
    for (const l of defence[pos]?.player.lapses || []) if (DEF_LAPSES.has(l)) cands.push({ side: 'def', pos, key: l });
  }
  if (startType === 'turnover') {
    for (const pos of ATTACK_BIBS) {
      for (const l of defence[pos]?.player.lapses || []) if (TRANSITION_LAPSES.has(l)) cands.push({ side: 'def', pos, key: l });
    }
  }
  const i = Math.floor(rng() / K.LAPSE_RATE);
  return i < cands.length ? cands[i] : null;
}

/* ---- THE STATE MACHINE, DECLARED ---------------------------------------- */

/* The graph the engine walks, as data, so the visualiser draws exactly what
   the code does. `layer` and `row` place it on the page. */
export const STATES = {
  START_CENTRE: { label: 'Centre pass', layer: 0, row: 0, kind: 'start', what: 'After a goal, and at each quarter. C in the centre third; the first catch must be in the centre third.' },
  START_TURNOVER: { label: 'Gained ball', layer: 0, row: 1, kind: 'start', what: 'Won it where it was lost: an interception, a loose ball, a free pass. The girl who won it is the carrier, in that band.' },
  START_REBOUND: { label: 'Defensive rebound', layer: 0, row: 2, kind: 'start', what: 'A missed shot taken by the defending circle pair. GK or GD carries from the circle.' },
  READ: { label: 'Read the moment', layer: 1, row: 1, kind: 'step', what: 'The defence sets its picture (fronted, one-on-one, packed circle...). The attack calls a play, or does not. Drilling acts here and only here: it changes WHICH play is called, not how good anyone is. A bad habit may be drawn, to show later.' },
  SCAN: { label: 'Scan', layer: 2, row: 1, kind: 'step', what: 'For every legal receiver: where she is, how free she is (separation, 0..1) against her marker, and the chance a pass to her arrives. Separation is a logistic of freeing (speed, leading, driving; lead timing, spacing, circle work) against denial (marking, speed; fronting), plus the moment, the play, habits and any lapse.' },
  CHOOSE: { label: 'Choose', layer: 3, row: 1, kind: 'step', what: 'She sees as many options as her vision allows, forward ones first. Each is valued as P(arrives) x value of the ball there, less the cost of losing it there. Her estimate is noisy by vision. She lets go if the best beats holding by her threshold, which falls every half-second (desperation); the threshold depends on her ballChoice tier.' },
  HOLD: { label: 'Hold', layer: 3, row: 0, kind: 'step', what: 'Nothing good enough yet. Half a second passes; drivers keep working and separation is re-drawn, better for the girl who out-drives her marker.' },
  HELD_BALL: { label: 'Held ball (3s)', layer: 4, row: 0, kind: 'turnover', what: 'Three seconds gone. Free pass to the other side, to her marker.' },
  SHOOT: { label: 'Shoot', layer: 4, row: 3, kind: 'step', what: 'GS or GA in the circle, and shooting beats every pass. pGoal from her shooting and accuracy, how free she caught it, the circle defender\'s pressure and height, fatigue, and rushing the shot.' },
  RELEASE: { label: 'Release', layer: 4, row: 1, kind: 'step', what: 'The passer\'s own marker, at three feet, tries to tip it: marking, intercepting and reach against the passer\'s accuracy, feed and vision.' },
  TIPPED: { label: 'Tipped at release', layer: 5, row: 0, kind: 'turnover', what: 'Her marker got a hand to it. Turnover to the marker, in the passer\'s band.' },
  FLIGHT: { label: 'In flight', layer: 5, row: 1, kind: 'step', what: 'Off target with nobody near it (accuracy), or picked off by a help defender standing in the lane (intercepting, team shape; longer passes cross more court).' },
  WAYWARD: { label: 'Wayward / out', layer: 6, row: 0, kind: 'turnover', what: 'Off target. Out of court or loose; the receiver\'s marker restarts it.' },
  LANE_INT: { label: 'Lane interception', layer: 6, row: 2, kind: 'turnover', what: 'A help defender read it. Turnover to her, in the band where it happened.' },
  ARRIVE: { label: 'Arrives', layer: 6, row: 1, kind: 'step', what: 'If she is not free, her marker contests it: marking, intercepting and height against her holding, leading and height. A lob into the circle weights height more. Then she must hold it.' },
  CONTESTED: { label: 'Won by marker', layer: 7, row: 0, kind: 'turnover', what: 'The marker took it off her. Turnover to the marker.' },
  DROPPED: { label: 'Dropped', layer: 7, row: 1, kind: 'turnover', what: 'Arrived clean, and she fumbled it (holding). Loose ball to her marker.' },
  CAUGHT: { label: 'Caught', layer: 7, row: 2, kind: 'step', what: 'She has it, with the separation she caught it with. Infringements here: footwork and offside lose it; the defender\'s contact gives a penalty pass and the attack keeps it. The play moves on a step if she was its receiver.' },
  INFRINGE: { label: 'Footwork / offside', layer: 8, row: 1, kind: 'turnover', what: 'Free pass to the other side.' },
  PENALTY: { label: 'Penalty pass', layer: 8, row: 2, kind: 'step', what: 'The defender made contact. The attack keeps it, and the offender stands out of play for the next pass.' },
  GOAL: { label: 'GOAL', layer: 5, row: 4, kind: 'goal', what: 'Centre pass to the other side.' },
  MISS: { label: 'Missed', layer: 5, row: 3, kind: 'step', what: 'Off the ring. The attack wins its own rebound unless the defence boxes out (reboundBox, rebounding).' },
  PUTBACK: { label: 'Offensive rebound', layer: 6, row: 4, kind: 'step', what: 'The attack has it back, in the circle.' },
  DEF_REBOUND: { label: 'Defence rebounds', layer: 6, row: 3, kind: 'turnover', what: 'Possession ends; the other side starts from its own circle.' },
};

export const EDGES = [
  ['START_CENTRE', 'READ'], ['START_TURNOVER', 'READ'], ['START_REBOUND', 'READ'],
  ['READ', 'SCAN'],
  ['SCAN', 'CHOOSE'],
  ['CHOOSE', 'HOLD'], ['CHOOSE', 'RELEASE'], ['CHOOSE', 'SHOOT'],
  ['HOLD', 'SCAN'], ['HOLD', 'HELD_BALL'],
  ['RELEASE', 'TIPPED'], ['RELEASE', 'FLIGHT'],
  ['FLIGHT', 'WAYWARD'], ['FLIGHT', 'LANE_INT'], ['FLIGHT', 'ARRIVE'],
  ['ARRIVE', 'CONTESTED'], ['ARRIVE', 'DROPPED'], ['ARRIVE', 'CAUGHT'],
  ['CAUGHT', 'INFRINGE'], ['CAUGHT', 'PENALTY'], ['CAUGHT', 'SCAN'],
  ['PENALTY', 'SCAN'],
  ['SHOOT', 'GOAL'], ['SHOOT', 'MISS'],
  ['MISS', 'PUTBACK'], ['MISS', 'DEF_REBOUND'],
  ['PUTBACK', 'SHOOT'],
];
const EDGE_SET = new Set(EDGES.map(([a, b]) => `${a}>${b}`));

/* ---- THE PIECES --------------------------------------------------------- */

/* How free attacker `bib` is, in band `band`, this half-second. Returns the
   separation and every term that went into it, so the visualiser can show
   the sum. */
export function separation(rng, S, bib, band, opts = {}) {
  const { attack, defence, moment, sel, execution, situation, defU } = S;
  const a = attack[bib];
  const d = defence[OPPOSITE[bib]];
  const inCircle = band === 4;
  const free = 0.6 * avg([eff(a, 'speed', bib, situation), eff(a, 'leading', bib, situation), eff(a, 'driving', bib, situation)])
    + 0.4 * avg([grasp(a, 'leadTiming'), inCircle ? grasp(a, 'circleWork') : grasp(a, 'spacing')]);
  const dSit = situation ? { ...situation, margin: -situation.margin, gap: -situation.gap } : null;
  const deny = 0.6 * avg([eff(d, 'marking', OPPOSITE[bib], dSit), eff(d, 'speed', OPPOSITE[bib], dSit)])
    + 0.4 * grasp(d, 'denyFront');
  const terms = [];
  terms.push(['freeing − denial', K.SEP_SLOPE * (free - deny)]);
  terms.push(['base', K.SEP_BIAS]);
  if (band >= 3) terms.push(['up the court', -K.SEP_FORWARD * (band - 2)]);
  if (inCircle) terms.push(['in the circle', -K.SEP_CIRCLE]);
  if (MOMENT_TIGHTENS[moment]?.includes(bib)) {
    terms.push([`moment: ${moment}`, -K.MOMENT_TIGHT]);
    if (moment === 'fronted' || moment === 'held_shooter' || moment === 'one_on_one') {
      const f = (defU.denyFront ?? 0.55) - 0.55;
      if (f) terms.push(['defence fronts', -K.DEFENCE_FRONT * f * (sel.suited ? 0.35 : 1)]);
    }
  }
  /* The play: its receiver is freed if it suits the picture; if it does not,
     four girls are in the wrong shape and everyone else pays. */
  if (sel.tactic && PLAY_SCRIPTS[sel.tactic]) {
    const step = PLAY_SCRIPTS[sel.tactic][S.playStep];
    if (step && step.bib === bib) {
      if (sel.suited) terms.push([`play: ${sel.tactic}`, K.PLAY_SUITED * execution * (1 - 0.38 * ((defU.helpCover ?? 0.55) - 0.55))]);
      else terms.push([`wrong play: ${sel.tactic}`, K.PLAY_SUITED * 0.2 * execution]);
    } else if (!sel.suited && step) {
      terms.push(['wrong play, wrong shape', -K.PLAY_UNSUITED * (0.4 + 0.6 * execution)]);
    }
  }
  /* A habit she carries, in a picture it suits. */
  const habit = S.habits?.[bib];
  if (habit && HABIT_SUITS[habit]?.includes(moment) && habit !== 'give_and_go') {
    const sharp = clamp((S.sharpness[habit] || 0) / 100, 0, 1);
    terms.push([`habit: ${habit}`, K.HABIT * (0.3 + 0.5 * sharp + 0.2 * grasp(a, TACTICS[habit]?.teaches || 'spacing'))]);
  }
  if (bib === S.lastPasser && S.habits?.[bib] === 'give_and_go') {
    terms.push(['give and go', K.GIVE_GO * (0.3 + 0.7 * clamp((S.sharpness.give_and_go || 0) / 100, 0, 1))]);
  }
  for (const id of S.team || []) {
    if (!TEAM_SUITS[id]?.includes(moment)) continue;
    if (id === 'circle_rotation' && band < 4) continue;
    if (id === 'channelling' && band === 4) continue;
    terms.push([`team: ${id}`, K.TEAM_TACTIC * (0.3 + 0.7 * clamp((S.sharpness[id] || 0) / 100, 0, 1))]);
  }
  /* The defender who stood out of play for a penalty pass. */
  if (S.penaltyOff && S.penaltyOff === OPPOSITE[bib]) terms.push(['marker out of play', 2.0]);
  /* A girl who did not clear after passing clogs the space. */
  if (S.clogged && bib !== S.carrier) terms.push(['passer did not clear', -0.35]);
  /* A lapse, if it is this girl's and still to show. */
  const L = S.lapse;
  if (L && !L.shown && LAPSE_EVENT[L.key] === 'separation') {
    if (L.side === 'atk' && L.pos === bib) { terms.push([`lapse: ${L.key}`, -K.LAPSE_SEP]); if (!opts.dry) L.shown = true; }
    if (L.side === 'def' && L.pos === OPPOSITE[bib]) { terms.push([`lapse (marker): ${L.key}`, K.LAPSE_SEP]); if (!opts.dry) L.shown = true; }
  }
  /* Driving while the ball is held: the better driver gains with every
     half-second. */
  if (S.held > 0) {
    const gap = eff(a, 'driving', bib, situation) - eff(d, 'marking', OPPOSITE[bib], dSit);
    terms.push([`drives ${S.held.toFixed(1)}s`, K.SEP_DRIVE * gap * (S.held / K.HALF) * 0.5]);
  }
  const noise = opts.noNoise ? 0 : gauss(rng) * K.SEP_NOISE;
  terms.push(['this moment (noise)', noise]);
  const z = terms.reduce((s, t) => s + t[1], 0);
  return { s: sig(z), z, terms, free, deny };
}

/* The help defenders standing between `from` and `to`: those whose band lies
   on the way, other than the two markers already counted. */
function laneDefenders(S, from, to, receiverBib) {
  const lo = Math.min(from, to), hi = Math.max(from, to);
  const out = [];
  for (const bib of ATTACK_BIBS) {
    if (bib === OPPOSITE[receiverBib] || bib === OPPOSITE[S.carrier]) continue;
    const d = S.defence[bib];
    if (!d) continue;
    /* The defender of attacker X stands near X. */
    const atkBib = Object.keys(OPPOSITE).find((k) => OPPOSITE[k] === bib);
    const b = S.bands[atkBib];
    if (b >= lo && b <= hi) out.push(bib);
  }
  return out;
}

/* Every way a pass from the carrier to `bib` can end, with its probability.
   Analytic, so CHOOSE can value it and FLIGHT can then draw it. */
export function passOdds(S, bib, sep, opts = {}) {
  const { attack, defence, situation } = S;
  const passer = attack[S.carrier];
  const recv = attack[bib];
  const from = S.ball, to = S.bands[bib];
  const dist = Math.abs(to - from);
  const pMark = defence[OPPOSITE[S.carrier]];
  const rMark = defence[OPPOSITE[bib]];
  const lob = to === 4 && (S.moment === 'fronted' || S.moment === 'held_shooter');

  const throwQ = avg([eff(passer, 'accuracy', S.carrier, situation), eff(passer, 'feed', S.carrier, situation), eff(passer, 'vision', S.carrier, situation)]);
  const tipQ = 0.4 * eff(pMark, 'marking', OPPOSITE[S.carrier]) + 0.35 * eff(pMark, 'intercepting', OPPOSITE[S.carrier]) + 0.25 * heightOf(pMark);
  const pTip = S.penaltyOff === OPPOSITE[S.carrier] ? 0
    : sig(logit(K.RELEASE_BASE) + K.RELEASE_SLOPE * (tipQ - throwQ));

  const acc = eff(passer, 'accuracy', S.carrier, situation);
  const pWild = clamp(K.WILD_BASE * (1.6 - acc) * (1 + 0.5 * dist) * (lob ? 1.4 : 1), 0, 0.4);

  const helpers = laneDefenders(S, from, to, bib);
  let pLaneClear = 1;
  const lane = [];
  for (const h of helpers) {
    const hd = defence[h];
    const read = eff(hd, 'intercepting', h) * (0.6 + 0.8 * grasp(hd, 'helpCover')) * (S.moment === 'packed_circle' && to === 4 ? 1.5 : 1);
    /* A free receiver can be fed with a flat, quick ball; a marked one needs
       a ball that hangs, and the help has time to read it. */
    const p = clamp(K.LANE_BASE[Math.min(2, dist)] * read * 1.6 * (1.5 - sep), 0, 0.5);
    lane.push([h, p]);
    pLaneClear *= 1 - p;
  }
  /* `flat_pass` (throws into traffic): she does not see the lane at all, so
     her own estimate leaves it out; the draw does not. */
  const pLane = 1 - pLaneClear;

  const hRecv = lob ? 0.55 : 0.30;
  const contestA = (1 - hRecv) * avg([eff(recv, 'holding', bib, situation), eff(recv, 'leading', bib, situation)]) + hRecv * heightOf(recv);
  const contestD = (1 - hRecv) * avg([eff(rMark, 'marking', OPPOSITE[bib]), eff(rMark, 'intercepting', OPPOSITE[bib])]) + hRecv * heightOf(rMark);
  const pContestWin = sig(K.CONTEST_BIAS + K.CONTEST_SLOPE * (contestD - contestA));
  /* Squared: a girl half free is contested a quarter of the time, one who
     is tightly marked nearly always. This is where separation earns its keep. */
  const pContest = (1 - sep) ** 2 * pContestWin;
  const pDrop = clamp(K.DROP_BASE * (1.6 - eff(recv, 'holding', bib, situation)), 0, 0.3);

  const tipped = pTip;
  const wayward = (1 - pTip) * pWild;
  const laneInt = (1 - pTip) * (1 - pWild) * pLane;
  const arrive = (1 - pTip) * (1 - pWild) * (1 - pLane);
  const contested = arrive * pContest;
  const dropped = arrive * (1 - pContest) * pDrop;
  const caught = arrive * (1 - pContest) * (1 - pDrop);
  const perceivedCaught = opts.blindLane ? caught / Math.max(1e-6, 1 - pLane) : caught;
  return {
    to, dist, lob, helpers: lane,
    pTip, pWild, pLane, pContest, pContestWin, pDrop,
    tipped, wayward, laneInt, contested, dropped, caught, perceivedCaught,
  };
}

/* The shot, from the emulation's formula, with the circle defender named
   instead of the whole defending unit. */
export function shotOdds(S, bib, sep) {
  const { attack, defence, situation } = S;
  const sh = attack[bib];
  const d = defence[OPPOSITE[bib]];
  const p = sh.player;
  const acc = (p.attr.shooting * 0.65 + p.attr.accuracy * 0.35) * fitFactor(p, bib)
    * (situation ? temperamentOnCourt(p, situation.margin, situation.gap, situation.quarter) : 1) * trustConfidence(sh);
  const press = K.SHOT_PRESSURE * clamp(0.5 * eff(d, 'marking', OPPOSITE[bib]) + 0.2 * eff(d, 'intercepting', OPPOSITE[bib])
    + 0.3 * heightOf(d) - 0.25 * (heightOf(sh) - 0.5), 0, 1) * (1 - 0.6 * sep);
  const tired = K.SHOT_TIRED * (sh.fatigue || 0);
  const pGoal = clamp(K.SHOT_BASE + K.SHOT_SLOPE * (acc - 10) + K.SHOT_SEP * (sep - 0.5) - press - tired
    - (bib === 'GA' ? K.SHOT_RANGE_GA : 0), 0.15, 0.95);
  return { pGoal, acc, press, tired };
}

/* ---- ONE POSSESSION ----------------------------------------------------- */

/* `ctx` is resolvePossession's context. `start` says where this possession
   begins: { type: 'centre' | 'turnover' | 'rebound', band, carrier }. Band
   and carrier are in the attacking side's frame. Returns the emulation's
   record, plus `chain` (the trace) and `end` (where the next possession
   starts, in the OTHER side's frame). */
export function resolveChain(rng, ctx, start = { type: 'centre' }) {
  const {
    attack, defence, repertoire = [], familiarity = 0.5, understanding = {}, sharpness = {},
    habits = null, team = null, situation = null, defUnderstanding = null,
  } = ctx;
  const defU = defUnderstanding || {};
  const trace = [];
  let state = null;
  const go = (to, detail = {}) => {
    if (state && !EDGE_SET.has(`${state}>${to}`)) throw new Error(`chain: no edge ${state} -> ${to}`);
    trace.push({ from: state, to, t: +S.clock.toFixed(2), ball: S.ball, carrier: S.carrier, ...detail });
    state = to;
  };

  const startType = start.type === 'centre' ? 'centre' : 'turnover';
  const S = {
    attack, defence, situation, defU, habits, team, sharpness,
    carrier: start.carrier || 'C', ball: start.band ?? 2,
    bands: {}, held: 0, clock: 0, passes: 0,
    lastPasser: null, penaltyOff: null, clogged: false, sepAtCatch: 0.5,
    moment: null, sel: null, execution: 0, playStep: 0, lapse: null,
  };
  const startState = start.type === 'centre' ? 'START_CENTRE' : start.type === 'rebound' ? 'START_REBOUND' : 'START_TURNOVER';
  go(startState, { note: start.why || '' });

  /* READ. */
  const defSharp = clamp((avg(['GK', 'GD', 'WD', 'C'].map((p) => avg(['marking', 'intercepting', 'speed'].map((k) => eff(defence[p], k, p))))) * 20 - 9) / 6, 0, 1);
  S.moment = readMoment(rng, startType, defSharp, defU.denyFront || 0);
  S.sel = selectTactic(rng, S.moment, repertoire, familiarity, understanding.ballChoice ?? 0.4);
  if (S.sel.tactic) {
    const sharp = clamp((sharpness[S.sel.tactic] || 0) / 100, 0, 1);
    const g = clamp(understanding[TACTICS[S.sel.tactic]?.teaches] ?? understanding.spacing ?? 0.4, 0, 1);
    S.execution = clamp(0.35 + 0.45 * sharp + 0.20 * g, 0, 1);
  }
  S.lapse = drawLapse(rng, attack, defence, startType);
  /* The turnover moment: whoever reacts first has the better of it. */
  S.transitionEdge = startType === 'turnover' ? 0.8 * ((understanding.transition || 0) - (defU.transition || 0)) : 0;
  go('READ', { moment: S.moment, tactic: S.sel.tactic, suited: S.sel.suited, execution: +S.execution.toFixed(2), lapse: S.lapse ? { ...S.lapse } : null });

  const placeAttack = () => { for (const b of ATTACK_BIBS) S.bands[b] = bandOf(b, S.ball); S.bands[S.carrier] = S.ball; };
  placeAttack();
  /* A centre pass must be caught in the centre third, so the four who may
     take it (GA, WA, WD, GD) break into it from the line. */
  let centreFirst = start.type === 'centre';
  if (centreFirst) for (const b of ['GA', 'WA', 'WD', 'GD']) S.bands[b] = 2;

  let result = null;
  let shooter = null, made = false, rushed = false, putback = false, sepAtShot = 0;
  let turnoverKind = null, endBand = null, endCarrier = null, lostBy = null, breakAt = 1;

  const turnover = (kind, stateName, band, winnerBib, detail) => {
    go(stateName, { ...detail, kind, winner: winnerBib });
    turnoverKind = kind; result = 'turnover'; endBand = band; endCarrier = winnerBib;
  };

  for (let guard = 0; guard < 200 && !result; guard++) {
    /* SCAN */
    const cands = [];
    for (const bib of ATTACK_BIBS) {
      if (bib === S.carrier || !attack[bib]) continue;
      const band = S.bands[bib];
      if (!legalPass(S.ball, band)) continue;
      if (centreFirst && band !== 2) continue;
      const sp = separation(rng, S, bib, band);
      if (S.transitionEdge) { sp.z += S.transitionEdge; sp.s = sig(sp.z); sp.terms.push(['turnover moment', S.transitionEdge]); }
      cands.push({ bib, band, sep: sp.s, terms: sp.terms.map(([k, v]) => [k, +v.toFixed(3)]) });
    }
    go('SCAN', { held: S.held, bands: { ...S.bands }, candidates: cands.map((c) => ({ bib: c.bib, band: c.band, sep: +c.sep.toFixed(3), terms: c.terms })) });

    /* CHOOSE */
    const P = attack[S.carrier];
    const vision = eff(P, 'vision', S.carrier, situation);
    const tier = P.player.understanding?.ballChoice ?? 1;
    const L = S.lapse;
    const lapseNow = L && !L.shown && L.side === 'atk' && L.pos === S.carrier && LAPSE_EVENT[L.key] === 'choose' ? L.key : null;
    /* Forward first: low vision sees only the first few. */
    const order = [...cands].sort((x, y) => y.band - x.band || y.sep - x.sep);
    const sees = Math.max(1, Math.min(order.length, 1 + Math.round(1 + vision * 4.5)));
    const seen = order.slice(0, sees);
    const loseCost = (band) => K.VALUE[4 - band];
    const options = [];
    for (const c of seen) {
      const o = passOdds(S, c.bib, c.sep, { blindLane: lapseNow === 'flat_pass' });
      const ev = o.caught * K.VALUE[c.band] - (1 - o.caught) * loseCost(c.band);
      const pev = o.perceivedCaught * K.VALUE[c.band] - (1 - o.perceivedCaught) * loseCost(c.band);
      let pull = 0;
      if (S.sel.tactic && PLAY_SCRIPTS[S.sel.tactic]?.[S.playStep]?.bib === c.bib) pull = K.PLAY_PULL * familiarity;
      const noise = gauss(rng) * K.PERCEIVE_NOISE * (1 - 0.75 * vision);
      options.push({ kind: 'pass', bib: c.bib, band: c.band, sep: c.sep, odds: o, ev, seenEv: pev + pull + noise, terms: c.terms });
    }
    if ((S.carrier === 'GS' || S.carrier === 'GA') && S.ball === 4) {
      const so = shotOdds(S, S.carrier, S.sepAtCatch);
      const back = so.pGoal + (1 - so.pGoal) * 0.15 * so.pGoal;
      const ev = back - (1 - back) * 0.85 * K.VALUE[0];
      options.push({ kind: 'shoot', bib: S.carrier, band: 4, ev, seenEv: ev + K.SHOOT_BIAS + gauss(rng) * 0.03, odds: so });
    }
    options.sort((x, y) => y.seenEv - x.seenEv);
    const best = options[0];
    /* What holding is worth: the ball where it is, less a little for the
       clock. Her threshold falls as the count goes on. */
    const holdValue = K.VALUE[S.ball];
    const threshold = (lapseNow === 'panics' ? -9 : K.ACCEPT_START + K.PATIENCE[tier] - K.ACCEPT_DROP * (S.held / K.HALF));
    /* She lets go when the best option she sees beats keeping the ball where
       it is by her threshold, or when the count is about to run out. */
    const willGo = best && (best.kind === 'shoot' || best.seenEv - holdValue >= threshold || S.held + K.HALF >= K.MAX_HELD);
    const optView = options.map((o) => ({
      kind: o.kind, bib: o.bib, band: o.band, sep: o.sep != null ? +o.sep.toFixed(3) : null,
      pArrive: o.kind === 'pass' ? +o.odds.caught.toFixed(3) : +o.odds.pGoal.toFixed(3),
      ev: +o.ev.toFixed(3), seen: +o.seenEv.toFixed(3),
    }));
    if (lapseNow) L.shown = true;

    if (!willGo) {
      go('CHOOSE', { vision: +vision.toFixed(2), tier, sees, options: optView, threshold: +threshold.toFixed(3), decision: 'hold' });
      S.held += K.HALF; S.clock += K.HALF;
      if (S.held >= K.MAX_HELD) {
        go('HOLD', { held: S.held });
        turnover('held_ball', 'HELD_BALL', S.ball, OPPOSITE[S.carrier], {});
        break;
      }
      go('HOLD', { held: S.held });
      continue;
    }

    if (best.kind === 'shoot') {
      go('CHOOSE', { vision: +vision.toFixed(2), tier, sees, options: optView, threshold: +threshold.toFixed(3), decision: 'shoot' });
      /* SHOOT, MISS, PUTBACK loop */
      shooter = S.carrier; sepAtShot = S.sepAtCatch;
      for (let tries = 0; tries < 3; tries++) {
        const so = shotOdds(S, shooter, sepAtShot);
        let pGoal = so.pGoal;
        const rushDraw = rng();
        rushed = (attack[shooter].player.lapses || []).includes('rush_shot') && rushDraw < K.RUSH_RATE;
        if (rushed) pGoal = Math.max(0.1, pGoal - K.RUSH_HIT);
        go('SHOOT', { shooter, pGoal: +pGoal.toFixed(3), rushed, press: +so.press.toFixed(3) });
        if (rng() < pGoal) { go('GOAL', { shooter }); made = true; result = 'goal'; break; }
        const gs = eff(attack.GS, 'rebounding', 'GS') * 20;
        const box = defU.reboundBox ?? 0.55;
        const pBack = clamp(K.PUTBACK_BASE - K.PUTBACK_BOX * (box - 0.55) + 0.012 * (gs - 10), 0.03, 0.4);
        go('MISS', { pBack: +pBack.toFixed(3) });
        if (rng() < pBack) {
          putback = true;
          go('PUTBACK', {});
          sepAtShot = 0.3;
          continue;
        }
        go('DEF_REBOUND', { winner: 'GK' });
        result = 'miss'; endBand = 4; endCarrier = rng() < 0.6 ? 'GK' : 'GD';
        break;
      }
      if (!result) { result = 'miss'; endBand = 4; endCarrier = 'GK'; }
      break;
    }

    go('CHOOSE', { vision: +vision.toFixed(2), tier, sees, options: optView, threshold: +threshold.toFixed(3), decision: `pass to ${best.bib}`, chosen: best.bib });

    /* RELEASE → FLIGHT → ARRIVE, drawn from the same odds that were valued. */
    const o = passOdds(S, best.bib, best.sep);
    S.passes++; S.clock += K.FLIGHT;
    const oddsView = {
      receiver: best.bib, band: best.band, lob: o.lob,
      pTip: +o.pTip.toFixed(3), pWild: +o.pWild.toFixed(3), pLane: +o.pLane.toFixed(3),
      helpers: o.helpers.map(([h, p]) => [h, +p.toFixed(3)]),
      pContest: +o.pContest.toFixed(3), pDrop: +o.pDrop.toFixed(3), caught: +o.caught.toFixed(3),
    };
    breakAt = Math.min(1, 0.15 + 0.12 * S.passes);
    if (rng() < o.pTip) { go('RELEASE', oddsView); turnover('intercept', 'TIPPED', S.ball, OPPOSITE[S.carrier], {}); break; }
    go('RELEASE', oddsView);
    if (rng() < o.pWild) { go('FLIGHT', {}); turnover('bad_pass', 'WAYWARD', best.band, OPPOSITE[best.bib], {}); break; }
    let picked = null;
    for (const [h, p] of o.helpers) if (!picked && rng() < p) picked = h;
    if (picked) {
      go('FLIGHT', {});
      /* She picks it off between the two bands; call it the nearer one to her. */
      const atkOf = Object.keys(OPPOSITE).find((k) => OPPOSITE[k] === picked);
      turnover('intercept', 'LANE_INT', S.bands[atkOf], picked, {});
      break;
    }
    go('FLIGHT', {});
    if (rng() < o.pContest) { go('ARRIVE', { sep: +best.sep.toFixed(3) }); turnover('intercept', 'CONTESTED', best.band, OPPOSITE[best.bib], {}); break; }
    if (rng() < o.pDrop) { go('ARRIVE', { sep: +best.sep.toFixed(3) }); turnover('bad_pass', 'DROPPED', best.band, OPPOSITE[best.bib], {}); break; }
    go('ARRIVE', { sep: +best.sep.toFixed(3) });

    /* CAUGHT */
    const passer = S.carrier;
    S.clogged = !!(L && !L.shown && L.side === 'atk' && L.key === 'no_clear' && L.pos === passer);
    if (S.clogged) L.shown = true;
    S.lastPasser = passer;
    S.carrier = best.bib; S.ball = best.band; S.sepAtCatch = best.sep;
    S.held = 0; S.penaltyOff = null; centreFirst = false;
    S.transitionEdge *= 0.4;
    const playAdvance = S.sel.tactic && PLAY_SCRIPTS[S.sel.tactic]?.[S.playStep]?.bib === best.bib;
    if (playAdvance) S.playStep++;
    placeAttack();
    go('CAUGHT', { by: best.bib, band: best.band, playStep: S.playStep });
    const holdQ = eff(attack[best.bib], 'holding', best.bib, situation);
    const pFoot = K.FOOTWORK_BASE * (1.6 - holdQ) * (best.sep < 0.4 ? 1.5 : 1);
    if (rng() < pFoot + K.OFFSIDE_BASE + K.ATK_CONTACT) {
      const r = rng() * (pFoot + K.OFFSIDE_BASE + K.ATK_CONTACT);
      const kind = r < pFoot ? 'footwork' : r < pFoot + K.OFFSIDE_BASE ? 'offside' : 'contact';
      turnover(kind, 'INFRINGE', S.ball, OPPOSITE[S.carrier], {});
      break;
    }
    if (rng() < K.DEF_CONTACT * (best.sep < 0.4 ? 1.6 : 0.6)) {
      S.penaltyOff = OPPOSITE[S.carrier];
      go('PENALTY', { offender: S.penaltyOff });
    }
    S.clock += 0.4;
  }

  /* The emulation's record, so playMatch and the picture need not change. */
  const atkLapse = S.lapse && S.lapse.side === 'atk' && S.lapse.shown && result === 'turnover' ? S.lapse : null;
  const defLapse = S.lapse && S.lapse.side === 'def' && S.lapse.shown && made ? S.lapse : null;
  lostBy = result === 'turnover' ? S.carrier : null;
  return {
    outcome: result === 'goal' ? 'goal' : result === 'miss' ? 'miss' : 'turnover',
    turnoverKind, moment: S.moment, lapse: atkLapse || defLapse,
    tactic: S.sel.tactic, suited: S.sel.suited, execution: S.execution,
    breakAt: result === 'turnover' ? breakAt : 1,
    shooter, made, rushed, putback,
    /* New. */
    passes: S.passes, seconds: +S.clock.toFixed(1), lostBy,
    chain: trace,
    /* Where the other side starts, in ITS frame: band b here is 4 - b there. */
    end: result === 'goal' ? { type: 'centre' }
      : { type: result === 'miss' ? 'rebound' : 'turnover', band: 4 - endBand, carrier: endCarrier, why: turnoverKind || 'rebound' },
  };
}

/* ---- A MATCH ------------------------------------------------------------ */

/* The same shape as emulate.js's playMatch, for the parts the prototype
   needs: two sides' on-court agents, repertoires, understanding. Possessions
   alternate exactly as there (14 a quarter each), so the two are comparable
   possession for possession; the difference is that a turnover now starts
   the next possession where it happened, with the girl who won it. */
export const POSSESSIONS_PER_QUARTER = 14;

export function playChainMatch(cfg, rng) {
  const side = (s) => ({
    onCourt: cfg[s].onCourt, repertoire: cfg[`${s}Repertoire`] || [], sharpness: cfg[`${s}Sharpness`] || {},
    familiarity: cfg[`${s}Familiarity`] ?? 0.5, understanding: cfg[`${s}Understanding`] || {},
    habits: cfg[`${s}Habits`] || null, team: cfg[`${s}TeamTactics`] || null,
  });
  const H = side('home'), A = side('away');
  const score = { home: 0, away: 0 };
  const stats = {
    home: { shots: 0, goals: 0, turnovers: 0, passes: 0, seconds: 0, intercepts: 0 },
    away: { shots: 0, goals: 0, turnovers: 0, passes: 0, seconds: 0, intercepts: 0 },
  };
  const possessions = [];
  let att = rng() < 0.5 ? 'home' : 'away';
  for (let q = 1; q <= 4; q++) {
    let start = { type: 'centre' };
    for (let i = 0; i < POSSESSIONS_PER_QUARTER * 2; i++) {
      const me = att === 'home' ? H : A, them = att === 'home' ? A : H;
      const other = att === 'home' ? 'away' : 'home';
      const p = resolveChain(rng, {
        attack: me.onCourt, defence: them.onCourt, repertoire: me.repertoire, familiarity: me.familiarity,
        understanding: me.understanding, sharpness: me.sharpness, habits: me.habits, team: me.team,
        defUnderstanding: them.understanding,
        situation: { margin: score[att] - score[other], gap: 0, quarter: q },
      }, start);
      p.quarter = q; p.side = att;
      const st = stats[att];
      st.passes += p.passes; st.seconds += p.seconds;
      if (p.outcome === 'goal') { score[att]++; st.goals++; st.shots++; }
      else if (p.outcome === 'miss') st.shots++;
      else { st.turnovers++; if (p.turnoverKind === 'intercept') stats[other].intercepts++; }
      possessions.push(p);
      start = p.end;
      att = other;
    }
  }
  return { score, stats, possessions };
}
