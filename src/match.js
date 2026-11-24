/* ============================================================
   NETBALL MANAGER — MATCH
   What happens on court. Calls nothing in career.js, by measurement.

   Split from a single engine.js at step 12. The three files concatenate back
   into one, in the order content, match, career, and tools/bundle.mjs does
   exactly that for the browser build. tests/concat.mjs proves the two forms
   agree. Nothing here was rewritten: units were moved whole, in their original
   relative order, and the pinned fingerprint is the acceptance test.
   ============================================================ */

import {
  DEFAULT_TACTICS, HAND_LEFT_RATE, INSTRUCTIONS, POS_ORDER, TACTICS,
  TACTIC_SHARP, UNDERSTANDING_KEYS, clamp, familiarityOf, handOf, isAvailable,
  log, mulberry32, positionRating, snapshot, suitability, tacticsKey,
  tierFactor
} from './content.js';

/* ============================================================
   NETBALL MANAGER — ENGINE

   Pure simulation: no React, no DOM. Everything here can be run
   headlessly from node, which is how it is tested.
   See docs/DESIGN.md for the invariants this file must uphold.
   ============================================================ */


/* ============================================================
   NETBALL MANAGER — U13 match engine + animated court
   Court is modelled in metres: 30.5m long x 15.25m wide.
   Origin (0,0) = bottom-left. Your team attacks UPWARDS (+y).
   ============================================================ */

const COURT_L = 30.5;   // length (goal to goal)

const COURT_W = 15.25;  // width

const THIRD = COURT_L / 3;

const CIRCLE_R = 4.9;   // shooting circle radius

const TICK = 0.1;       // seconds per tick

const MARK_DIST = 0.9;  // 3 feet in metres


// Goalposts sit on the goal line, centred
const HOME_POST = { x: COURT_W / 2, y: COURT_L };

const AWAY_POST = { x: COURT_W / 2, y: 0 };


/* ---------- Position rules ----------
   Each position has permitted y-ranges (for the HOME team attacking +y)
   and whether they may enter each shooting circle.                     */

const POSITIONS = {
  GS: { name: 'Goal Shooter',  minT: 2, maxT: 2, attackCircle: true,  defCircle: false, colour: '#E2483D' },
  GA: { name: 'Goal Attack',   minT: 1, maxT: 2, attackCircle: true,  defCircle: false, colour: '#EE7A3A' },
  WA: { name: 'Wing Attack',   minT: 1, maxT: 2, attackCircle: false, defCircle: false, colour: '#E8B33C' },
  C:  { name: 'Centre',        minT: 0, maxT: 2, attackCircle: false, defCircle: false, colour: '#F2E6C9' },
  WD: { name: 'Wing Defence',  minT: 0, maxT: 1, attackCircle: false, defCircle: false, colour: '#5FB39A' },
  GD: { name: 'Goal Defence',  minT: 0, maxT: 1, attackCircle: false, defCircle: true,  colour: '#3E8FC4' },
  GK: { name: 'Goal Keeper',   minT: 0, maxT: 0, attackCircle: false, defCircle: true,  colour: '#6C63C4' },
};


// Who marks whom
const OPPOSITE = { GS: 'GK', GA: 'GD', WA: 'WD', C: 'C', WD: 'WA', GD: 'GA', GK: 'GS' };


/* ---------- Geometry helpers ---------- */
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);


/* Match-situation modifier from temperament, 0.82 – 1.18.
   margin: our score minus theirs. gap: our strength minus theirs.  */
function temperamentFactor(player, margin, gap, quarter) {
  const t = player.hidden ? player.hidden.temperament : 'steady';
  const late = quarter >= 3;
  const tight = Math.abs(margin) <= 6;

  switch (t) {
    case 'battler':
      // The further behind, the harder she works
      if (margin < -2) return 1.06 + Math.min(0.12, (-margin) * 0.012);
      return 0.99;
    case 'frontrunner':
      if (margin > 6) return 1.10;
      if (margin < -4) return 0.86;
      return 0.97;
    case 'nervy':
      if (tight && late) return 0.85;
      if (Math.abs(margin) > 12) return 1.04;
      return 0.96;
    case 'bigGame':
      // gap < 0 means we are the weaker side. Scale smoothly rather than
      // switching on at a threshold, so a modest gap still registers.
      if (gap < 0) return 1.0 + Math.min(0.14, (-gap) * 0.075);
      return 1.0 - Math.min(0.07, gap * 0.03);
    case 'leader':
      return tight && late ? 1.05 : 1.0;
    default:
      return 1.0;
  }
}


/* A leader on court lifts her team-mates a little. Returns a
   multiplier applied to everyone else on her side.                 */
function leadershipBonus(team, margin, quarter) {
  let best = 1.0;
  for (const a of team) {
    const h = a.player.hidden;
    if (!h || h.temperament !== 'leader') continue;
    const tight = Math.abs(margin) <= 6;
    best = Math.max(best, tight && quarter >= 3 ? 1.045 : 1.02);
  }
  return best;
}


/* Two players drawn at random are same-handed about four times in five. Every
   matchup term below is centred on that base rate, so handedness redistributes
   advantage between matchups without quietly raising or lowering scoring
   across the league. The common pairing gives up a little, the rare one gains,
   and over a season they cancel. */
const HAND_SAME_RATE = HAND_LEFT_RATE ** 2 + (1 - HAND_LEFT_RATE) ** 2;


/* How developed a girl must be before her hand is worth anything. Below the
   floor her technique is too raw for a preferred side to exist: she catches
   with both hands, throws off whichever foot she lands on, and shoots the same
   shot from everywhere. The curve is squared on purpose, so this is close to
   nothing at U13, noticeable at U17 and decisive in the senior game — which is
   how it actually goes. Everything else here is a multiplier on it. */
const HAND_FLOOR = 8;

const HAND_SPAN = 11;


/* The seven levers, all in one place. Each is the swing at full salience, so
   a real match sees a fraction of it. */
const HAND_BLOCK_MATCHUP = 0.13;  // reach over the shot, opposite hands vs same

const HAND_BLOCK_SIDE = 0.11;     // shooting from her strong side of the post

const HAND_REACH = 0.20;          // interception reach to her dominant side

const HAND_PASS = 0.40;           // preferring a receiver on her dominant side

const HAND_LEAD = 0.34;           // leading into her dominant side

const HAND_CIRCLE = 1.15;         // metres a shooter shifts across the circle

const HAND_DENY = 0.70;           // metres a marker leans onto the strong side


/* +1 right, -1 left. Used to flip a lateral term without branching. */
function handSign(player) { return handOf(player) === 'L' ? -1 : 1; }


/* Do these two favour opposite hands, expressed so that the population mean is
   zero. Opposite is the rare case and carries the larger number. */
function handMatchup(a, b) {
  return handOf(a) === handOf(b) ? -(1 - HAND_SAME_RATE) : HAND_SAME_RATE;
}


/* Which side of herself something sits on, from her point of view, given the
   direction she is facing. +1 is her right hand, -1 her left, 0 straight
   ahead. Top-down court: facing north, your right hand points east. */
function sideOf(facing, offset) {
  const fm = Math.hypot(facing.x, facing.y) || 1;
  const rx = facing.y / fm, ry = -facing.x / fm;
  const om = Math.hypot(offset.x, offset.y) || 1;
  return clamp((offset.x * rx + offset.y * ry) / om, -1, 1);
}


/* Which way is "her right" in court coordinates, for a player attacking the
   post her side attacks. The home side runs up the court, the away side down,
   so the sign flips between them. */
function handAxis(agent) {
  return handSign(agent.player) * (agent.isHome ? 1 : -1);
}


/* How hard the brief pushes her on court. A harder rung asks more of her and
   pays more when she can do it. Tier 2 keeps the value the game was balanced
   on; the other two rungs sit either side of it. */
const INSTRUCTION_WEIGHT = { 1: 0.23, 2: 0.33, 3: 0.43 };


function instructionOutcome(player, key) {
  const ins = INSTRUCTIONS[key];
  const have = player.understanding[ins.needs] ?? 0;
  if (have >= ins.tier) return 'executes';
  if (have === ins.tier - 1) return 'stretched';
  return 'flounders';
}


// Effect on the engine: a boost when she can do it, a penalty when she cannot
function instructionEffect(outcome) {
  if (outcome === 'executes') return 1.0;
  if (outcome === 'stretched') return 0.55;
  return -0.35;   // actively worse than leaving her alone
}



/* ---------- More geometry ---------- */
// Which third is a y-coordinate in, from the HOME team's perspective (0,1,2)
const thirdOf = (y) => clamp(Math.floor(y / THIRD), 0, 2);


// Legal y-range for a player. isHome flips the court.
function legalRange(pos, isHome) {
  const { minT, maxT } = POSITIONS[pos];
  if (isHome) return [minT * THIRD, (maxT + 1) * THIRD];
  return [COURT_L - (maxT + 1) * THIRD, COURT_L - minT * THIRD];
}


function inOwnAttackCircle(p, isHome) {
  const post = isHome ? HOME_POST : AWAY_POST;
  return dist(p, post) <= CIRCLE_R;
}


// Is this player allowed to stand at this point?
function isLegalPoint(pos, pt, isHome) {
  const [lo, hi] = legalRange(pos, isHome);
  if (pt.y < lo - 0.01 || pt.y > hi + 0.01) return false;
  if (pt.x < 0 || pt.x > COURT_W) return false;
  const atkPost = isHome ? HOME_POST : AWAY_POST;
  const defPost = isHome ? AWAY_POST : HOME_POST;
  if (dist(pt, atkPost) <= CIRCLE_R && !POSITIONS[pos].attackCircle) return false;
  if (dist(pt, defPost) <= CIRCLE_R && !POSITIONS[pos].defCircle) return false;
  return true;
}


/* ---------- Formation targets ----------
   Where each position wants to be, given phase of play.               */
function homeBase(pos, phase) {
  // phase: 'attack' | 'defend' | 'centre'
  const mid = COURT_W / 2;
  const T = THIRD;
  const map = {
    attack: {
      // Both shooters work INSIDE the circle (radius 4.9m from the post)
      GS: { x: mid, y: COURT_L - 2.0 },
      GA: { x: mid - 2.8, y: COURT_L - 3.8 },
      WA: { x: mid + 4.2, y: COURT_L - 7.2 },
      C:  { x: mid, y: COURT_L - 9.6 },
      // U13 defenders push up to the limit of their third hoping for the ball,
      // rather than sitting back protecting a lead they don't yet have.
      WD: { x: mid - 4.0, y: T * 2 - 1.2 },
      GD: { x: mid + 3.2, y: T * 2 - 2.0 },
      GK: { x: mid, y: T * 1.0 },
    },
    defend: {
      GS: { x: mid, y: COURT_L - 3.0 },
      GA: { x: mid + 2.0, y: COURT_L - 7.0 },
      WA: { x: mid - 2.0, y: T * 2.2 },
      C:  { x: mid, y: T * 1.6 },
      WD: { x: mid + 3.4, y: T * 0.9 },
      GD: { x: mid - 2.6, y: 4.6 },
      GK: { x: mid, y: 2.0 },
    },
    centre: {
      GS: { x: mid, y: COURT_L - 4.0 },
      GA: { x: mid - 2.4, y: T * 2 + 1.2 },
      WA: { x: mid + 3.0, y: T * 2 + 0.8 },
      C:  { x: mid, y: T * 1.5 },
      WD: { x: mid - 3.0, y: T * 2 - 0.8 },
      GD: { x: mid + 2.4, y: T * 1.2 },
      GK: { x: mid, y: 3.0 },
    },
  };
  return map[phase][pos];
}


function mirror(pt) { return { x: COURT_W - pt.x, y: COURT_L - pt.y }; }


/* Width-axis geometry, for set plays that key off which flank the ball is on.
   This is a different axis from `mirror` above: `mirror` flips the whole court
   end-to-end (the home/away transform), whereas these reflect left<->right
   about the width centre line and leave the up-court direction alone.

   `courtSide` returns -1 for the left of the court and +1 for the right, with a
   dead-centre ball resolving deterministically to the left so a play can never
   flicker between sides tick to tick. */
const SIDE_EPSILON = 0.15;

function courtSide(pt) {
  return (pt.x - COURT_W / 2) > SIDE_EPSILON ? 1 : -1;
}


/* Reflect a point across the width centre line. Used to take a play authored
   on the left and place it on the right (or vice versa) as a single rigid
   flip, so the whole shape — not just the anchor — moves across. */
function flipWidth(pt) { return { x: COURT_W - pt.x, y: pt.y }; }


/* Resolve a set-play target spec to a concrete point for this agent, on this
   match state. This is the one canonical resolver: the schema validator in
   tools/ imports it, the training animation will use it, and the live match
   integration below uses it, so all three place players identically. Named
   references keep a play end-neutral and side-neutral; see docs/TACTICS_SCHEMA. */
function resolvePoint(m, agent, spec) {
  if (!spec) return null;
  const isHome = agent.isHome;
  const post = isHome ? HOME_POST : AWAY_POST;
  const ownPost = isHome ? AWAY_POST : HOME_POST;
  let base;
  switch (spec.ref) {
    case 'post': base = { ...post }; break;
    case 'own_post': base = { ...ownPost }; break;
    case 'ball': base = m.ball ? { ...m.ball } : { ...post }; break;
    case 'carrier': base = m.ballCarrier ? { x: m.ballCarrier.x, y: m.ballCarrier.y } : { ...post }; break;
    case 'centre_circle': base = { x: COURT_W / 2, y: COURT_L / 2 }; break;
    case 'attack_circle_edge': {
      const dx = agent.x - post.x, dy = agent.y - post.y;
      const d = Math.hypot(dx, dy) || 1;
      base = { x: post.x + (dx / d) * CIRCLE_R, y: post.y + (dy / d) * CIRCLE_R };
      break;
    }
    case 'own_marker': {
      const mk = markerFor(m, agent);
      base = mk ? { x: mk.x, y: mk.y } : { x: agent.x, y: agent.y };
      break;
    }
    /* Two references that let a play be written about somebody else. A screen
       has to be set where a named defender wants to go, and a supporting run
       has to be made relative to the team-mate it supports. Both fall back to
       the agent's own position when the named player is not on court, so a
       rotation mid-play degrades to "stay where you are" rather than to a
       point at the origin. */
    case 'support': {
      /* WHERE DOES SHE BEST HELP? HER DECISION, NOT THE PLAY'S.

         Every one of the five plays leaves exactly one attacking bib out of its
         role list, and only four players may legally be in the attacking third
         at all. In feed_the_pocket that omission was the GA, and it was why the
         play lost the ball: while the WA travelled to the pocket, the C's only
         option was a GS pinned on the post and being fronted, which is
         precisely the shooter you must not throw to. She threw anyway, because
         she had nothing else.

         A young GA has two honest answers and a real coach would take either.
         SPLIT THE CIRCLE: take the far side of the post so both pockets are
         live and the defence cannot double the near one. That is the shape a
         pocket feed wants, and it asks her to read the picture and go away from
         the ball, which is hard. Or OFFER AT THE TOP: come to the top of the
         circle and give the feeder somewhere safe to put it. Less ambitious,
         always available, and what you ask of a GA who is not yet reading the
         split.

         So the play does not choose. It names the spot as "support the GS" and
         she resolves it out of her vision and her circle work. Deterministic: no
         die roll, the same girl in the same picture always does the same thing,
         which is what makes it teachable and what keeps the fingerprint
         meaningful. */
      const mate = homeAgentAt(m, spec.of);
      if (!mate) { base = { ...post }; break; }
      const vis = clamp((agent.player.attr.vision - 6) / 10, 0, 1);
      const work = clamp(uf(agent, 'circleWork'), 0, 1);
      const acuity = 0.55 * vis + 0.45 * work;

      /* The far pocket is the mirror of the side the shooter is holding. */
      const mateSide = courtSide(mate) >= 0 ? 1 : -1;
      const split = { x: post.x - mateSide * 5.7, y: post.y - 1.5 };
      const top = { x: post.x + (courtSide(m.ball || post) >= 0 ? 0.8 : -0.8), y: post.y - 6.4 };

      /* Splitting only pays if the far pocket is actually empty. Two attackers
         in one pocket is worse than none: they take each other's ground and the
         one defender covers both. */
      const crowded = m.home.some((a) => a !== agent && dist(a, split) < 2.2);
      base = (acuity >= 0.55 && !crowded) ? split : top;
      break;
    }
    case 'vacate': {
      /* GET OUT OF HER WAY WITHOUT GOING AWAY.

         Three plays left the goal shooter unnamed, which is the worst of the
         four omissions: she is standing in the ground the pattern is trying to
         clear, and general logic will happily walk her into it. Whether she
         holds or clears is the question those patterns turn on.

         A shooter has two honest answers and both are real netball. HOLD: deep
         on the post, on the opposite side to whoever is cutting, keeper on her
         back, be the finisher. Or PULL WIDE on the far side of the circle: give
         up the post but offer a second angle, so the defence cannot commit
         everything to the cut. The first is what you ask of a raw shooter and it
         is not wrong. The second needs her to read that the cut is the danger
         and she is the decoy, which is a lot to ask at twelve.

         Same treatment as the GA's `support`: the play names that she is
         involved and her own reading decides how. Deterministic. She will not
         pull wide into an occupied space, because two shooters on one side is
         the shape every keeper wants to see. */
      const mate = homeAgentAt(m, spec.of);
      if (!mate) { base = { ...post }; break; }
      const side = courtSide(mate) >= 0 ? 1 : -1;
      const hold = { x: post.x - side * 1.2, y: post.y - 1.3 };
      const wide = { x: post.x - side * 3.6, y: post.y - 3.0 };
      const vis = clamp((agent.player.attr.vision - 6) / 10, 0, 1);
      const work = clamp(uf(agent, 'circleWork'), 0, 1);
      const acuity = 0.5 * vis + 0.5 * work;
      const crowded = m.home.some((a) => a !== agent && dist(a, wide) < 2.2);
      base = (acuity >= 0.55 && !crowded) ? wide : hold;
      break;
    }
    case 'teammate': {
      const mate = spec.pos ? homeAgentAt(m, spec.pos) : null;
      base = mate ? { x: mate.x, y: mate.y } : { x: agent.x, y: agent.y };
      break;
    }
    case 'marker_of': {
      const mate = spec.pos ? homeAgentAt(m, spec.pos) : null;
      const mk = mate ? markerFor(m, mate) : null;
      base = mk ? { x: mk.x, y: mk.y } : (mate ? { x: mate.x, y: mate.y } : { x: agent.x, y: agent.y });
      break;
    }
    default: base = { x: agent.x, y: agent.y };
  }
  if (spec.offset) {
    const dir = isHome ? 1 : -1;
    base = { x: base.x + spec.offset[0], y: base.y + spec.offset[1] * dir };
  }
  // side: mirror the fully-resolved point (anchor + offset together) onto the
  // ball's flank, so a left-authored play runs on either side without
  // deforming. See the width helpers above and docs/TACTICS_SCHEMA.
  if (spec.side) {
    const ballSide = m && m.ball ? courtSide(m.ball) : -1;
    /* 'mover' mirrors onto the side the girl is already on, rather than onto
       the ball's. Some spots belong to whoever is nearest them: you take the
       pocket on your own side and the ball comes across to you. Sending the WA
       to the ball-side pocket was asking her for 9.5m on average and 16.3m at
       worst, a full court crossing, in two seconds. */
    const want = spec.side === 'far' ? -ballSide
      : spec.side === 'mover' ? courtSide(agent)
        : ballSide;
    if (want === 1) base = flipWidth(base);
  }
  // A resolved target is clamped to the bib's legal area — a play can ask, but
  // the rules still bind. This is also what stops a mis-authored offset from
  // ever putting a player somewhere illegal on court.
  base.x = clamp(base.x, 0.4, COURT_W - 0.4);
  if (agent.pos) {
    const [lo, hi] = legalRange(agent.pos, isHome);
    base.y = clamp(base.y, lo + 0.3, hi - 0.3);
  }
  return base;
}


/* ============================================================
   SET PLAY RUNTIME

   Short rehearsed patterns, described as data (docs/TACTICS_SCHEMA.md) and run
   here. The design guarantee, enforced by a regression test: when no play is
   active, none of this changes engine output. Every entry point below returns
   early on the null case.

   Only the home (manager's) side runs plays for now. The AI picks none, which
   keeps this a tool the manager reaches for rather than something done to her.
   ============================================================ */

// Plays available to run. Populated from validated JSON at load; empty here so
// the engine ships inert. registerPlay is the only way in, and it validates.
const SET_PLAYS = {};


function registerPlay(play) {
  // Minimal structural guard; the full validator lives in tools/ and runs in
  // the test suite. This stops an obviously broken play reaching the tick loop.
  if (!play || !play.id || !Array.isArray(play.roles)) return false;
  SET_PLAYS[play.id] = play;
  return true;
}


/* The play the runtime should read. Normally the registered one; the training
   rehearsal puts an illustrative script in `m.demoPlays` instead, so a demo can
   be interpreted by exactly this code without becoming selectable in a match.
   `stepSetPlays` only ever starts plays named in `m.homePlays`, so a demo
   cannot leak onto the court. */
function playById(m, id) {
  if (m && m.demoPlays && m.demoPlays[id]) return m.demoPlays[id];
  return SET_PLAYS[id];
}


/* The agent playing a given bib on the home side, or null. */
function homeAgentAt(m, pos) {
  return m.home.find((a) => a.pos === pos) || null;
}


/* One roll per role when a play starts: how cleanly this player executes it.
   Scales the *precision* of her targets, never whether the play runs — a badly
   drilled side should visibly fumble the pattern, not silently skip it. */
function rolePlayQuality(m, agent, play) {
  const attr = play.teaches ? play.teaches.attribute : null;
  const u = attr ? uf(agent, attr) : 0.5;
  return clamp(0.35 + u / 3 * 0.35 + 0.30 * playFamiliarity(m, agent, play) - agent.fatigue * 0.25, 0.1, 1);
}


/* How drilled the home side is in this specific play, 0..1. Reuses the same
   idea as tactical familiarity but keyed by play id, and lives on the match so
   it is per-save rather than a process-wide global. Absent data => modest. */
function playFamiliarity(m, agent, play) {
  if (!agent.isHome) return 0.4;
  const store = m.playFamiliarity && m.playFamiliarity.home;
  const f = store ? store[play.id] : undefined;
  return f === undefined ? 0.4 : clamp(f / 100, 0, 1);
}


/* Resolve the current step's target for an agent in the active play, or null
   if she has no live role right now. Also advances the per-role step machine.
   This is the function stepMovement calls for every agent every tick. */
/* The team-mate a live play wants the ball to reach, or null. Reads whichever
   role is currently on a `receive` or `feed`-target step. */
function setPlayReceiver(m, carrier) {
  const ap = m.activePlay;
  if (!ap || !carrier || !carrier.isHome) return null;
  const play = playById(m, ap.playId);
  if (!play) return null;
  for (const role of play.roles) {
    const rs = ap.roleStates[role.pos];
    if (!rs || rs.step >= role.steps.length) continue;
    const step = role.steps[rs.step];
    if (step.action === 'receive') return homeAgentAt(m, role.pos);
    if (step.action === 'feed' && step.target) return homeAgentAt(m, step.target);
  }
  return null;
}


/* How strongly the play should bias the pass, 0..1, from the mean execution
   quality of its roles. A well-drilled play pulls the ball to its receiver;
   a ragged one barely does. */
/* Is this girl currently ANCHORING the pattern rather than offering for it?

   A `hold`, a `screen` and a `clear` are jobs done away from the ball. The
   shooter holding on the post is occupying the keeper so that somebody else can
   move; she is not asking for it. Throwing to her is throwing into the one
   player the pattern has deliberately parked, and if she is being fronted, as
   feed_the_pocket's trigger requires, the keeper is in front of her when it
   arrives.

   Measured before this existed: of 61 turnovers in feed_the_pocket, the largest
   identified loss was the C throwing into the held GS while the WA travelled to
   the pocket. The play's own feed out of the pocket accounted for four. */
function anticipateAnchor(m, mate) {
  const ap = m.activePlay;
  if (!ap || !mate.isHome) return 0;
  const play = playById(m, ap.playId);
  const role = play && play.roles.find((r) => r.pos === mate.pos);
  const rs = role && ap.roleStates[mate.pos];
  if (!role || !rs || rs.step >= role.steps.length) return 0;
  const action = role.steps[rs.step].action;
  if (action !== 'hold' && action !== 'screen' && action !== 'clear') return 0;
  /* DRILLING: ANTICIPATION. Knowing where a team-mate will
     be is knowing where she will NOT be. A drilled feeder discounts the anchor
     almost entirely; a raw one cannot tell a hold from a lead and throws to
     whoever is nearest.

     The first cut returned the quality directly and it flattened the drilling
     ladder from +1.6 goals to +0.5, because not throwing to a parked player is
     simply a good idea and a raw side got almost all of the benefit. A good
     mechanism is not automatically a good drilling channel. Rescaled so that
     the bottom of the quality range gets nearly none of it and the top gets
     nearly all: this is a thing you learn by running the pattern, not a thing
     anybody can see. */
  return clamp(((rs.quality ?? 0.5) - 0.45) / 0.35, 0, 1);
}


function playReceiverWeight(m) {
  const ap = m.activePlay;
  if (!ap) return 0;
  const qs = Object.values(ap.roleStates).map((r) => r.quality ?? 0.5);
  return qs.length ? clamp(qs.reduce((a, b) => a + b, 0) / qs.length, 0, 1) : 0;
}


function setPlayTarget(m, agent) {
  const ap = m.activePlay;
  if (!ap) return null;                    // no play: the switchable guarantee
  if (!agent.isHome) return null;          // only the home side runs plays
  const play = playById(m, ap.playId);
  if (!play) return null;

  const role = play.roles.find((r) => r.pos === agent.pos);
  if (!role) return null;                  // this bib isn't in the play
  const rs = ap.roleStates[agent.pos];
  if (!rs || rs.step >= role.steps.length) return null; // done her part

  const step = role.steps[rs.step];
  rs.stepTick = (rs.stepTick || 0) + 1;

  // Does this step end now? Either its `until` is satisfied or it times out.
  if (stepComplete(m, ap, play, agent, step, rs)) {
    /* How far short of her spot was she when the step ended?

       This is the measurement that matters for maxTicks, and it is not the one
       the spec expects. `maxTicks` is a step ADVANCE timer, not a failure
       condition: the step increments here the moment the clock runs out, so a
       role is never still sitting past its limit when the `step_timeout`
       abandon check runs, and that check additionally requires every live role
       to be timed out at once. So acceleration limits do not produce a spike in
       abandons. They produce roles who move on to the next step from the wrong
       place, quietly, and a pattern that degrades without anything reporting
       it. Shortfall is what has to be watched instead. */
    if (m.playDiag !== false && (step.action === 'drive' || step.action === 'lead')) {
      const spec = step.to || step.at;
      if (spec) {
        const want = resolvePoint(m, agent, spec);
        recordShortfall(m, play.id, agent.pos, rs.step, dist(agent, want),
          rs.stepTick >= (step.maxTicks || Infinity));
      }
    }
    rs.step += 1;
    rs.stepTick = 0;
    rs.screenAt = null;   // a new step picks its own spot
    if (rs.step >= role.steps.length) return null;
  }

  const cur = role.steps[rs.step];
  return stepTarget(m, agent, cur, rs);
}


/* Turn one step into a concrete target. Actions that don't move a player
   (wait, receive, feed) hold her ground; the ones that do resolve a point. */
function stepTarget(m, agent, step, rs) {
  switch (step.action) {
    case 'wait':
    case 'receive':
    case 'feed':
      return { x: agent.x, y: agent.y };
    case 'clear': {
      // Move directly away from the attacking post to vacate space.
      const post = agent.isHome ? HOME_POST : AWAY_POST;
      const dx = agent.x - post.x, dy = agent.y - post.y;
      const d = Math.hypot(dx, dy) || 1;
      return { x: agent.x + (dx / d) * 3, y: agent.y + (dy / d) * 3 };
    }
    case 'screen': {
      /* A screen is legal only while she is stationary. Resolve the spot once,
         on the tick the step begins, and hold it — re-resolving every tick
         would have her tracking a moving defender, which is exactly the thing
         the umpire penalises. Execution quality decides how well she picked
         the spot, not how hard she chases it. */
      if (!rs.screenAt) {
        const spec = step.at || step.to;
        const pt = spec ? resolvePoint(m, agent, spec) : { x: agent.x, y: agent.y };
        const q = rs.quality ?? 1;
        const slack = (1 - q) * PLACEMENT_SLACK;
        if (slack > 0.01) {
          pt.x += (m.rng() - 0.5) * 2 * slack;
          pt.y += (m.rng() - 0.5) * 2 * slack;
        }
        rs.screenAt = pt;
      }
      return { x: rs.screenAt.x, y: rs.screenAt.y };
    }
    case 'drive':
    case 'lead':
    case 'hold':
    default: {
      const spec = step.at || step.to;
      if (!spec) return { x: agent.x, y: agent.y };
      const pt = resolvePoint(m, agent, spec);
      /* DRILLING: PLACEMENT. The comment here used
         to say a poor roll lands her short and off line, and then displaced the
         target symmetrically about the ideal, which is off line but never
         short: in expectation it moved her nowhere. Under-committing is
         directional. A girl who does not know the pattern aims at where she
         thinks it is, which is a bit closer to where she already stands, and
         the off-line part is what is left over. */
      const q = rs.quality ?? 1;
      const slack = (1 - q) * PLACEMENT_SLACK;
      if (slack > 0.01) {
        const dx = agent.x - pt.x, dy = agent.y - pt.y;
        const d = Math.hypot(dx, dy) || 1;
        const short = Math.min(slack * 0.7, d * 0.6);
        pt.x += (dx / d) * short + (m.rng() - 0.5) * slack * 0.6;
        pt.y += (dy / d) * short + (m.rng() - 0.5) * slack * 0.6;
      }
      return pt;
    }
  }
}


/* Has the current step finished? */
/* WHAT DRILLING A PLAY BUYS: FIVE NAMED SKILLS.

   Numbered channels were unreadable at a breakpoint, so they have coaching
   names. Each is a thing a drilled side does and a raw side does not, and each
   is named for the skill rather than the code.

     TIMING        goes ON the cue, not after it.            TIMING_CUE_LAG
     PLACEMENT     hits the spot instead of stopping short.  PLACEMENT_SLACK
     SELECTION     picks the moment the play is on.          SELECTION_*
     ANTICIPATION  knows who is NOT an option.               anticipateAnchor
     RECOVERY      reorganises after a breakdown.            RECOVERY_DRAG

   RECOVERY is withdrawn; see the abandon site for the measurement that
   condemned it. The rule the other four obey and it did not: a drilling skill
   must change the QUALITY of an attempt, not the NUMBER of attempts.

   SELECTION currently gates whether the play fires at all, which makes it a
   quantity lever too. Measured at the baseline: a drilled side runs 4.2 more
   plays a match at 3.5 SE while completion moves three points. It is being
   redesigned to grade the fit of the moment instead, so both sides fire about
   as often and only one picks well. */

/* TIMING. Eight ticks is 0.8s, which is most of a lead: a drilled cutter goes
   when the decoy has committed, a raw one goes when she has seen it happen and
   arrives after the ball. */
const TIMING_CUE_LAG = 8;

/* PLACEMENT. How far a raw girl's aim falls short of the spot at the bottom of
   the range, in metres. */
const PLACEMENT_SLACK = 1.8;

/* RECOVERY, withdrawn. How much longer a raw side took to be ready to run
   anything again after a pattern fell apart. See the abandon site. */
const RECOVERY_DRAG = 1.2;

function stepComplete(m, ap, play, agent, step, rs) {
  if (step.maxTicks && rs.stepTick >= step.maxTicks) return true;
  if (!step.until) return false;
  if (!conditionMet(m, ap, play, agent, step.until, rs)) return false;
  /* DRILLING: TIMING. Until step 12 the step advanced on the tick the cue
     arrived, however well or badly the side had rehearsed it. Knowing the
     pattern is knowing what happens next, so a drilled pair move together and a
     raw pair move in sequence. */
  if (rs.cueAt === undefined) rs.cueAt = rs.stepTick;
  const lag = Math.round((1 - (rs.quality ?? 1)) * TIMING_CUE_LAG);
  return rs.stepTick >= rs.cueAt + lag;
}


/* Evaluate a step `until` / sequencing condition. */
function conditionMet(m, ap, play, agent, cond, rs) {
  switch (cond.type) {
    case 'teammate_step': {
      const other = ap.roleStates[cond.pos];
      return other ? other.step >= cond.step : false;
    }
    case 'teammate_marked': {
      const mate = homeAgentAt(m, cond.pos);
      if (!mate) return false;
      const mk = markerFor(m, mate);
      return mk ? dist(mate, mk) <= (cond.within ?? 1.5) : false;
    }
    case 'arrived': {
      /* Reached the current step's target within a small tolerance.
         `rs` was not a parameter until step 12, so this case would have thrown
         a ReferenceError the first time any play used it. Nothing ever did:
         not one step in any of the five plays carried an `until`, so every
         drive and lead could only ever end on the clock. That is why shortfall
         read 100% clock-ended for every step of every play, and why the figure
         was never diagnostic of anything. */
      const step = play.roles.find((r) => r.pos === agent.pos)?.steps[rs?.step];
      const spec = step && (step.to || step.at);
      if (!spec) return true;
      return dist(agent, resolvePoint(m, agent, spec)) < 1.0;
    }
    default:
      return false;
  }
}


/* ---- trigger and abandon, called from tick ---- */

/* Should we start `play` right now? Reads the opposition and the manager's
   read (confidence, gated by the orchestrator's vision). */
function playTriggers(m, play) {
  const t = play.trigger;
  if (!t) return false;
  if (!evalTrigger(m, play, t)) return false;

  // The orchestrator has to *read* the moment. A hard read (low confidence)
  // with a young side mostly comes to nothing, which is the honest outcome.
  const orch = homeAgentAt(m, play.orchestrator);
  if (!orch) return false;
  const vision = eff(orch, 'vision') / 20;
  /* DRILLING: SELECTION. Her eyes tell her what is in front of
     her; rehearsal tells her what it means. Until step 12 a side that had never
     run the play spotted its moment exactly as often as one that had drilled it
     for eight weeks. */
  const drilled = 0.55 + 0.45 * playFamiliarity(m, orch, play);
  const chance = (t.confidence ?? 0.5) * (0.5 + vision * 0.7) * drilled;
  return m.rng() < chance;
}


function evalTrigger(m, play, node) {
  if (node.all) return node.all.every((c) => evalTrigger(m, play, c));
  if (node.any) return node.any.some((c) => evalTrigger(m, play, c));
  if (node.not) return !node.not.some((c) => evalTrigger(m, play, c));
  return evalPredicate(m, play, node);
}


function evalPredicate(m, play, p) {
  switch (p.type) {
    case 'possession':
      return p.who === 'us' ? m.possession === 'home' : m.possession === 'away';
    case 'ball_in_third': {
      if (!m.ball) return false;
      const t = m.ball.y / THIRD; // 0..3 up the court, home attacks high
      if (p.third === 'attack') return t >= 2;
      if (p.third === 'centre') return t >= 1 && t < 2;
      return t < 1;
    }
    case 'ball_incoming': {
      /* The ball is on its way to one of ours. This exists because a two-phase
         pattern cannot be run off a set feeder inside three seconds, and no
         team tries: the decoy goes while the ball is travelling, so that by the
         time the feeder is balanced and looking, the counter-cut is already
         breaking. A play triggered on `possession` alone starts the whole first
         phase on the feeder's held-ball clock and runs out of it.

         Measured before this was added: the double drive's choreography could
         take 33 ticks against a 26-tick held-ball abandon, and 11 of 45
         attempts died exactly there. */
      const f = m.flight;
      const inFlight = f && f.receiver && f.thrower && f.thrower.isHome && !f.intercepted
        && (!p.to || f.receiver.pos === p.to);
      /* Or she has only just caught it. "As I take the ball I can see it is
         on" is the commonest read in the game, and a condition that fires only
         while the ball is in the air misses it: measured, `ball_incoming`
         alone dropped clear_and_drive from 58 starts to none, which is worse
         than a play that starts and fails. `heldUnder` reopens the window for
         a few tenths after the catch without putting the pattern's first phase
         back on her three-second clock. */
      const c = m.ballCarrier;
      const justCaught = p.heldUnder != null && c && c.isHome
        && (!p.to || c.pos === p.to) && (m.heldFor ?? 99) < p.heldUnder;
      if (!inFlight && !justCaught) return false;
      const who = inFlight ? f.receiver : c;
      if (p.third) {
        const t = who.y / THIRD;
        if (p.third === 'attack' && t < 2) return false;
        if (p.third === 'centre' && (t < 1 || t >= 2)) return false;
        if (p.third === 'defence' && t >= 1) return false;
      }
      return true;
    }
    case 'defender_tight': {
      const mate = homeAgentAt(m, p.on);
      if (!mate) return false;
      const mk = markerFor(m, mate);
      return mk ? dist(mate, mk) <= (p.within ?? 1.6) : false;
    }
    case 'defender_loose': {
      const mate = homeAgentAt(m, p.on);
      if (!mate) return false;
      const mk = markerFor(m, mate);
      return mk ? dist(mate, mk) > (p.beyond ?? 2.5) : true;
    }
    case 'space_behind': {
      const mate = homeAgentAt(m, p.of);
      if (!mate) return false;
      // Clear metres between her and the nearest defender goal-side.
      const post = HOME_POST;
      let nearest = 99;
      for (const d of m.away) {
        if (d.y > mate.y) nearest = Math.min(nearest, dist(mate, d));
      }
      return nearest >= (p.atLeast ?? 3);
    }
    case 'defence_shape':
      return (m.awayTactics ? m.awayTactics.defenceStyle : 'oneOnOne') === p.shape;
    case 'score_margin': {
      const marg = m.score.home - m.score.away;
      return (p.min === undefined || marg >= p.min) && (p.max === undefined || marg <= p.max);
    }
    case 'quarter':
      return m.quarter === p.quarter;
    case 'phase':
      return (p.phase === 'centre') ? m.phase === 'centre' : m.phase !== 'centre';
    default:
      return false;
  }
}


/* Eight ticks, which is 0.8 seconds: about one stride and the start of a
   second. Long enough that a launched drive is not second-guessed, short
   enough that a play which never began does not sit there. Not tuned against
   an outcome; it is how long a twelve-year-old is committed for once she has
   pushed off. */
const COMMIT_TICKS = 8;

/* Conditions that are somebody's read rather than a fact about the match.
   These wait for the commitment window. Everything else applies at once. */
const DISCRETIONARY_ABANDONS = new Set(['receiver_covered', 'teammate_marked', 'defender_recovered']);


/* Is the active play dead? */
function playAbandoned(m, ap, play) {
  const ab = play.abandon;
  if (!ab) return true;
  const conds = ab.any || ab.all || [];

  /* THE COMMITMENT WINDOW.

     In netball you cannot un-drive. A decoy who checks her run has told the
     defence it was a decoy, so she is worse than useless; the receiver can
     decide not to cut, but only before she starts. Once two attackers are
     moving they are committed for about a second, and what ends the play is
     the feed going in, the ball being lost, or time running out.

     So conditions that express a JUDGEMENT about whether the play will come off
     are not asked during the first stride. Conditions that express a FACT —
     possession gone, three seconds up, a role stuck past its clock — apply from
     the first tick, because those are not decisions anybody is making.

     Without this, `receiver_covered` was killing the double drive at a rate of
     40 attempts in 125 inside two tenths of a second, 20 of them on the very
     first tick, while the girl was still standing in her holding lead waiting
     for the decoy to go. */
  const age = (m.tickCount || 0) - (ap.startedTick || 0);
  const committed = age < (ab.commitTicks ?? COMMIT_TICKS);

  const test = (c) => {
    if (committed && DISCRETIONARY_ABANDONS.has(c.type)) return false;
    switch (c.type) {
      case 'possession_lost': return m.possession !== 'home';
      case 'held_too_long': return m.heldFor >= (c.seconds ?? 2.6);
      case 'receiver_covered': {
        const r = homeAgentAt(m, c.pos);
        if (!r) return true;
        const mk = markerFor(m, r);
        return mk ? dist(r, mk) <= (c.within ?? 0.8) : false;
      }
      case 'step_timeout': {
        // A LIVE role is stuck on a step past its clock. Finished roles don't
        // count as timed out — completion is a separate, successful ending
        // handled in stepSetPlays. Requires at least one role still going, or
        // an all-finished play would read as a timeout here too.
        const live = play.roles.filter((role) => {
          const rs = ap.roleStates[role.pos];
          return rs && rs.step < role.steps.length;
        });
        if (!live.length) return false;
        return live.every((role) => {
          const rs = ap.roleStates[role.pos];
          const st = role.steps[rs.step];
          return st.maxTicks ? rs.stepTick >= st.maxTicks : false;
        });
      }
      default: return false;
    }
  };
  if (ab.any) {
    // Report WHICH condition killed it. Acceleration limits mean roles arrive
    // later than the servo did, so step_timeout is the abandon reason that
    // matters when re-tuning maxTicks, and it has to be countable rather than
    // inferred from a capped moment list.
    const hit = conds.find(test);
    if (hit) { m.lastAbandonReason = hit.type; return true; }
    return false;
  }
  const all = conds.every(test);
  if (all) m.lastAbandonReason = 'all';
  return all;
}


/* Per play, per role, per step: how far from her spot she was when the step
   ended, and whether the clock rather than arrival ended it. Diagnostic only;
   plain data, no randomness, nothing in the simulation reads it. */
function recordShortfall(m, playId, pos, stepIdx, gap, byClock) {
  if (!m.shortfall) m.shortfall = {};
  const key = `${playId}|${pos}|${stepIdx}`;
  const row = m.shortfall[key] || (m.shortfall[key] = { n: 0, sum: 0, clock: 0, worst: 0 });
  row.n += 1;
  row.sum += gap;
  if (byClock) row.clock += 1;
  if (gap > row.worst) row.worst = gap;
}


/* Plain-data tally of how set plays ended, keyed by play id then outcome.
   Diagnostic only: nothing in the simulation reads it, no randomness touches
   it, and it exists because "expect step_timeout abandons to spike until you
   re-tune maxTicks" is only actionable if the spike is countable. */
function bumpPlayDiag(m, id, outcome) {
  if (!m.playDiag) m.playDiag = {};
  const row = m.playDiag[id] || (m.playDiag[id] = {});
  row[outcome] = (row[outcome] || 0) + 1;
}


/* Start a play: roll each role's quality and set every role to step 0. */
function startPlay(m, play) {
  bumpPlayDiag(m, play.id, 'started');
  const roleStates = {};
  for (const role of play.roles) {
    const agent = homeAgentAt(m, role.pos);
    roleStates[role.pos] = {
      step: 0,
      stepTick: 0,
      quality: agent ? rolePlayQuality(m, agent, play) : 0.5,
    };
  }
  m.activePlay = { playId: play.id, startedTick: m.tickCount || 0, roleStates };
  log(m, `Set play: ${play.name}.`, 'play');
}


/* Called once per tick from tick(). Starts, or ends, the active play. */
function stepSetPlays(m) {
  if (m.playCooldown > 0) m.playCooldown -= 1;

  if (m.activePlay) {
    const play = playById(m, m.activePlay.playId);
    if (!play) { m.activePlay = null; m.playCooldown = 150; return; }

    // A play ends one of two ways, and they are different events. It COMPLETES
    // when every role has run out its steps — the pattern was seen through, and
    // the ball has usually just been fed to the receiver. It ABANDONS when a
    // condition kills it early: possession lost, receiver covered, time run
    // out. Conflating the two (as the first cut did) made a successful play
    // register as a failure and, worse, made "all roles finished" trip the
    // step_timeout abandon check, so completions looked like instant collapses.
    const complete = play.roles.every((role) => {
      const rs = m.activePlay.roleStates[role.pos];
      return !rs || rs.step >= role.steps.length;
    });

    if (complete) {
      m.activePlay = null;
      m.playCooldown = Math.max(200, (play.trigger && play.trigger.cooldownTicks) || 0);
      bumpPlayDiag(m, play.id, 'complete');
      armTacticCapture(m, play.id, play.name, 'complete', play);
    } else if (playAbandoned(m, m.activePlay, play)) {
      /* DRILLING: RECOVERY — WITHDRAWN. Read before the play is cleared,
         because the role states go with it.

         When a pattern falls apart, a drilled side clears the dead space,
         re-offers and is ready to go again; a raw one is still working out what
         happened. Expressed as how long before the side can run anything at
         all, which is what recovery means at the level of a pattern rather than
         a player.

         BUILT, RESCALED FROM THE START AS ANTICIPATION TAUGHT, AND WITHDRAWN. The
         ladder went from +3.6 goals to +0.2 and lost its monotonicity. The
         rescaling was not the problem; the lever was.

         Making a raw side wait longer means it runs FEWER plays, and fewer
         plays is not a cost while a play is roughly break-even. The undrilled
         rung actually improved by 3.2 goals, which is direct evidence that a
         raw side is currently better off not running the playbook at all.

         The general rule, which channels 1 to 4 obey and this one did not: a
         drilling channel must change the QUALITY OF AN ATTEMPT, not the NUMBER
         of attempts. Recovery could still be one, expressed as how quickly the
         girls re-offer and clear the dead ground after a breakdown rather than
         how long before the side may try again, but that needs a per-agent
         hesitation in the movement layer, which does not exist yet. */
      m.activePlay = null;
      bumpPlayDiag(m, play.id, m.lastAbandonReason || 'unknown');
      // Shorter than a completion: a play that fell apart can be tried again a
      // little sooner than one that was seen all the way through.
      m.playCooldown = Math.max(120, (play.trigger && play.trigger.cooldownTicks) || 0);
      armTacticCapture(m, play.id, play.name, 'abandoned', play);
    }
    return;
  }

  // No play running: consider starting one. Only the home side, and only from
  // its chosen repertoire. A team with no plays selected never enters here.
  const repertoire = m.homePlays || [];
  if (!repertoire.length || m.playCooldown > 0) return;
  for (const id of repertoire) {
    const play = SET_PLAYS[id];
    if (play && playTriggers(m, play)) { startPlay(m, play); break; }
  }
}


const TACTIC_KEYS = Object.keys(TACTICS);


/* Every `play` scope tactic is a set play, so hand it to the runtime at load.
   The id of the tactic and the id of the play are deliberately the same string:
   the training screen, the team sheet, `m.homePlays` and the replay list all
   key off it, and keeping two ids in step would be one more thing to get
   wrong. Registration is the only way into SET_PLAYS. */
for (const id of TACTIC_KEYS) {
  const t = TACTICS[id];
  if (t.scope !== 'play') continue;
  if (t.play.id !== id) throw new Error(`Tactic ${id} carries a play called ${t.play.id}`);
  registerPlay(t.play);
}


/* ============================================================
   TACTIC HOOKS

   Each function below is read at exactly one place in the engine, and every
   one of them returns zero when the playbook is empty. `m.tacticsOn` is the
   single gate: false unless the manager has selected something, so a side with
   no playbook produces byte-identical output to the engine before any of this
   existed. That guarantee is asserted in the regression suite and it is what
   keeps the whole feature switchable.

   The constants are all here rather than scattered through the movement code.
   Each is the swing at full quality against a fresh player; a real match sees
   a fraction of it.
   ============================================================ */

const CHANNEL_LOAD = 3.2;

const CHANNEL_GS_SHARE = 0.28;   // the shooter shades; she does not relocate        // extra metres toward the loaded flank

const CHANNEL_SWING = 0.8;       // pass-score bonus for the ball across the court

/* Circle rotation is an INTERVENTION, not a permanent style. Elite sides run a
   full rotation every three to eight attacking possessions, not continuously,
   and the reason showed up in this engine's own measurements: run it every tick
   and the defenders' opponent model learns it. Confidence in the two shooters
   rose from 0.45 to 0.55 across a match and their believed speed with it, so a
   continuously rotating side spends an hour teaching the defence exactly what it
   is about to do. The layer 3 opponent model was built for something else and
   turns out to punish predictability for free.

   The shape of one rotation, from the coaching literature: drift, then explode.
   Phase one is slow — players float, almost inviting the defenders to relax —
   and phase two is a single hard cut lasting about a second.

   That ordering is not decoration, it is aimed at the perception model. A
   drifting attacker gives her marker a belief of slow steady velocity, which
   dead reckoning extrapolates correctly and which never trips her cue threshold,
   so the defender settles into being confidently right. The burst is then a
   large velocity change measured from a state she was sure of. A shooter who
   simply stood still would be just as easy to extrapolate but would set up
   nothing: no confidence to exploit, and a smaller change when she goes. */
const CIRCLE_ROT_DRIFT = 1.6;      // s of float before the cut

const CIRCLE_ROT_BURST = 1.0;      // s of explosive exchange

const CIRCLE_ROT_COOL = 9.0;       // s minimum between full rotations

const CIRCLE_ROT_DRIFT_AMT = 0.18; // how far the float drifts, 0..1 of the way

const CIRCLE_ROT_SETTLED = 1.9;    // m: both shooters this tight counts as settled

const CIRCLE_ROT_STUCK = 1.8;      // s the feeder has looked with nothing on

/* Wide enough that the two of them genuinely trade shoulders. At 1.10 rad they
   swung in opposite phase from opposite sides of the post and never came within
   reach of each other: traffic actually FELL, 16% of circle ticks to 12%. A
   figure of eight requires swapping sides, and swapping sides requires most of
   a half turn. But widening it to 1.75 rad was worse again: it swings both
   shooters out through the sides of the circle, traffic fell to 11% and the
   side lost a further 15% of its shots. Held at 1.10, where it is close to
   inert and does no harm.

   The tactic does not work, and it cannot be made to work by tuning this
   number. Marking here is by bib and never hands over, so there is no handover
   to disrupt; and two shooters orbiting in mirror phase stay the same distance
   apart by construction. What it needs is a coordinated SWAP — GS takes GA's
   spot and GA takes hers — rather than two independent orbits, or a circle
   defence that can be made to hesitate over who has whom. Recorded as an open
   thread rather than tuned into a shape that flatters the measurement. */
const CIRCLE_ROT_PASS = 1.20;    // m they pass either side of each other at the crossing

const GNG_WINDOW = 1.5;          // seconds after her pass in which she is still going

const GNG_DRIVE = 2.4;

const GNG_PASS = 0.85;

const ROLL_CONTACT = 1.70;       // she can only read a defender who is leaning on her

const ROLL_GAIN = 1.50;          // metres of separation the roll is worth

const ROLL_HOLD = 0.9;           // seconds the roll keeps her round the back shoulder

const ROLL_COOLDOWN = 2.2;       // and how long before she can work the same trick again

const FRONT_CUT_GAP = 0.85;

const FRONT_CUT_BLEND = 0.55;

const FRONT_CUT_SAFETY = 0.22;   // proportion off the lane risk into a fronted shooter

const HOLD_DEPTH = 1.5;

const HOLD_BLEND = 0.30;

const HOLD_LOB = 0.80;

const SEAL_RELIEF = 0.45;       // how much of a contest a sealed defender loses


/* How cleanly this player runs this tactic right now. Same shape as the set
   play execution roll: what she understands, how sharp the side is on it, less
   what the match has taken out of her. The understanding term deliberately
   reads the tier directly rather than through uf(), which has the side effect
   of banking instruction time. */
function tacticBaseQuality(sharpness, agent, tactic) {
  const sharp = clamp((sharpness ?? 0) / TACTIC_SHARP, 0, 1);
  const u = tierFactor(agent.player.understanding ? (agent.player.understanding[tactic.teaches] ?? 0) : 0);
  return clamp(0.40 + u * 0.30 + sharp * 0.30, 0, 1);
}


/* Set up the agents for the playbook the manager has chosen. Called wherever
   initAgents is, so a substitution hands the bib's tactic to whoever takes it —
   the same rule instructions already follow. */
function refreshTacticState(m) {
  if (!m.tacticsOn) return;
  for (const a of m.home) {
    a.tactic = m.playerTactics ? (m.playerTactics[a.pos] || null) : null;
    a.tacticBase = {};
    const ids = [];
    if (a.tactic) ids.push(a.tactic);
    for (const id of m.teamTactics || []) {
      if (TACTICS[id] && TACTICS[id].involves.includes(a.pos)) ids.push(id);
    }
    for (const id of ids) {
      a.tacticBase[id] = tacticBaseQuality(m.tacticSharpness[id], a, TACTICS[id]);
    }
  }
}


function liveTacticQuality(m, a, id) {
  const base = a.tacticBase ? a.tacticBase[id] : undefined;
  if (base === undefined) return 0;
  return clamp(base - a.fatigue * 0.25, 0, 1);
}


function teamTactic(m, a, id) {
  if (!m.tacticsOn || !a.isHome) return 0;
  if (!m.teamTactics || m.teamTactics.indexOf(id) < 0) return 0;
  return liveTacticQuality(m, a, id);
}


function playerTactic(m, a, id) {
  if (!m.tacticsOn || !a || !a.isHome || a.tactic !== id) return 0;
  return liveTacticQuality(m, a, id);
}


/* Understanding the turnover moment.

   Two seconds, read off both sides of it. The side that has just won the ball
   commits up the court instead of waiting for shape; the side that has just
   lost it turns and recovers instead of watching. Returns a target displaced
   along the court, so it is visible from the sideline within a second of the
   whistle — which is the admissibility rule the ontology asks for.

   This is the only place `transition` is read, and it deliberately reads
   through uf() so that the three briefs attached to it actually teach. */
const TRANSITION_WINDOW = 2.0;

const TRANSITION_PUSH = 3.4;


function transitionTarget(m, a, attacking, tgt) {
  const since = m.clock - (attacking ? (a.lastWonPossession ?? -99) : (a.lastLostPossession ?? -99));
  if (since < 0 || since > TRANSITION_WINDOW) return tgt;
  const u = uf(a, 'transition');
  if (u <= 0.01) return tgt;
  /* Only for players who have court to cover. Pushing a goal shooter three
     metres toward a post she is already standing under is not a transition, it
     is a shove: it flattened her lateral set-up so much that the handedness
     regression stopped being able to see which hand she favoured. A break is
     about covering ground, so the hook applies to whoever has ground to cover. */
  const inFinalThird = attacking
    ? (a.isHome ? a.y > THIRD * 2 : a.y < THIRD)
    : (a.isHome ? a.y < THIRD : a.y > THIRD * 2);
  if (inFinalThird) return tgt;
  // Fades across the window: the urgency is in the first second, not the third.
  const fade = 1 - (since / TRANSITION_WINDOW);
  const post = attacking
    ? (a.isHome ? HOME_POST : AWAY_POST)      // go
    : (a.isHome ? AWAY_POST : HOME_POST);     // get back
  const dy = post.y - tgt.y;
  const push = Math.sign(dy) * Math.min(Math.abs(dy), TRANSITION_PUSH * u * fade);
  const [lo, hi] = legalRange(a.pos, a.isHome);
  return { x: tgt.x, y: clamp(tgt.y + push, lo + 0.4, hi - 0.4) };
}


/* H1. Channelling: load one flank. Three of them go to the ball side; the
   shooter holds the far post shoulder so there is something to swing to. */
/* Which flank the side is working, held for the whole possession.

   The first version read `courtSide(m.ball)` fresh every tick, which meant the
   load flipped the instant the ball crossed the halfway line and every attacker
   spent the match chasing a side that had already changed. Measured, that gave
   0.59m of load against a 2.4m constant: not a channel, jitter. A channel is a
   decision made once and stuck to, so it is committed when possession is won
   and only changes on a swing. */
function stepChannel(m) {
  if (!m.tacticsOn || !m.teamTactics || m.teamTactics.indexOf('channelling') < 0) return;
  if (m.possession !== 'home') { m.channelSide = 0; return; }
  if (!m.channelSide) m.channelSide = courtSide(m.ball);
}


function channelShift(m, a) {
  const q = teamTactic(m, a, 'channelling');
  if (q <= 0 || !m.channelSide) return 0;
  /* The three feeders load the flank; the shooter only shades the far shoulder
     so there is something to swing to. Giving her the full load moved her 3.2m
     across the circle and cost the side a fifth of its shots — the channel is
     supposed to be an arrangement of the feeders, not an eviction notice for
     the person who has to score. */
  const dir = a.pos === 'GS' ? -m.channelSide : m.channelSide;
  const share = a.pos === 'GS' ? CHANNEL_GS_SHARE : 1;
  return dir * q * CHANNEL_LOAD * share;
}


/* H1b. The swing. Worth taking only when the loaded side has actually drawn
   bodies across — otherwise this is just throwing the ball away from goal. */
function channelSwingBonus(m, carrier, mate) {
  const q = teamTactic(m, carrier, 'channelling');
  if (q <= 0) return 0;
  const ballSide = courtSide(m.ball);
  if (courtSide(mate) === ballSide) return 0;
  let crowd = 0;
  for (const d of oppOf(m, carrier.isHome)) if (dist(d, carrier) < 5.0) crowd += 1;
  if (crowd < 2) return 0;
  return CHANNEL_SWING * q;
}


/* H2. Circle rotation: the two shooters turn about the post in opposite
   phase, so every few seconds each defender has to decide whether to follow
   through the traffic or hand over. Nothing tells the defence this is
   happening; it simply has two moving targets instead of two standing ones. */
/* WHY THIS TACTIC DOES NOT WORK, AND WHAT WOULD BE NEEDED.

   Seven implementations, all measured, none of which produced separation. The
   reason is structural and worth writing down properly, because it applies to
   any future tactic built on movement deception.

   A defender in this engine is a position servo. Her target is defined as an
   offset from her attacker's CURRENT position — `px = opp.x + (gx/gmag) * gap`
   — recomputed every tick from perfect information, and she travels toward it
   with no velocity state and no acceleration limit. `vx` and `vy` exist on
   every agent and are never read by anything.

   The consequence is that her steady-state separation is pinned at `gap`,
   whatever the attacker does. Movement cannot shake a servo that has equal
   speed, zero latency and no inertia. That is why:

     - orbiting failed: concentric arcs actually FAVOUR the marker, who stands
       inside the turn and travels a shorter path
     - a square-wave cadence failed: a reversal only beats a tracker who has
       momentum or lag, and she has neither
     - swapping positions failed, and cost conversion, because it walks the
       shooter into the other defender
     - adding reaction lag of 0.4s raised baseline separation for everyone but
       still gave rotation no edge over standing still

   It also explains, in the same breath, why the front cut and the hold DO work.
   Neither tries to lose a marker. They change where the shooter stands relative
   to the BALL, and lane geometry is something the engine does model.

   So: this engine can express positional tactics and cannot express temporal
   ones. Circle rotation is purely temporal — it manufactures momentary windows
   — so it is inexpressible until separation becomes a contest with state rather
   than a servo offset. The minimum change is velocity and a turn cost on
   defenders, which would also make the double drive, the split line and the
   roll off pay off properly. That is a change to the core movement model, it
   will churn every balance figure in the suite, and it is not a tuning job.

   REWRITTEN AT LAYER 4. The prerequisite this comment names has been built:
   defenders now have velocity, acceleration limits, perception latency and an
   assignment that can change. So the attempt listed above as "swapping
   positions failed, and cost conversion, because it walks the shooter into the
   other defender" is worth making again, for the reason it failed. It walked
   her into a defender who was glued to her position and covered instantly. The
   other defender now has to notice, decide who has whom, and accelerate — and
   the assignment layer charges her for it.

   The constant-radius form is gone. It was a patch for an even earlier version
   that added raw cos/sin metres to the target and pushed shooters out to four
   metres, costing shot volume; freezing the radius stopped that but also
   removed the crossover, which is the entire tactic. Real shooters working a
   figure of eight are not preserving their distance from the post. They are
   exchanging stations, and both stations were already chosen by the attacking
   model, so shooting range is preserved by construction rather than by clamping.

   The two arc past each other on OPPOSITE sides rather than converging on the
   midpoint: one goes in front, one drops behind, which is what the phrase
   figure of eight actually describes and what stops them occupying the same
   square metre at the crossing. */
/* Decides WHEN to rotate. The triggers are the ones coaches actually name: the
   defenders have settled, or the feeder has run out of options. Both are already
   measurable here — the first is how tight the two circle defenders are holding,
   the second is how long the ball has been in one pair of hands. */
function updateCircleRotation(m) {
  if (!m.tacticsOn || !m.teamTactics || m.teamTactics.indexOf('circle_rotation') < 0) return;
  const r = m.rotation || (m.rotation = { state: 'idle', until: 0, cool: 0, side: 0, count: 0 });
  const clock = m.clock;
  if (m.possession !== 'home' || m.phase === 'centre') { r.state = 'idle'; return; }
  if (r.state === 'drift') {
    if (clock >= r.until) { r.state = 'burst'; r.until = clock + CIRCLE_ROT_BURST; }
    return;
  }
  if (r.state === 'burst') {
    if (clock >= r.until) {
      r.state = 'idle';
      r.side = 1 - r.side;        // the exchange PERSISTS; they have swapped
      r.cool = clock + CIRCLE_ROT_COOL;
      r.count += 1;
      if (m.rotationDiag) m.rotationDiag.push({ t: clock });
    }
    return;
  }
  if (clock < r.cool) return;
  const gs = m.home.find((a) => a.pos === 'GS'), ga = m.home.find((a) => a.pos === 'GA');
  if (!gs || !ga) return;
  const tight = (x) => {
    let best = Infinity;
    for (const d of m.away) { const dd = dist(d, x); if (dd < best) best = dd; }
    return best;
  };
  const settled = tight(gs) < CIRCLE_ROT_SETTLED && tight(ga) < CIRCLE_ROT_SETTLED;
  const stuck = (m.heldFor || 0) > CIRCLE_ROT_STUCK;
  if (settled || stuck) { r.state = 'drift'; r.until = clock + CIRCLE_ROT_DRIFT; }
}


function circleRotationTarget(m, a, tgt) {
  const q = teamTactic(m, a, 'circle_rotation');
  /* Her own station, recorded before any exchange is applied, so her partner
     reads where she is SUPPOSED to be rather than where the exchange has
     already put her. Without this the two blend toward each other's blended
     targets and the pair slowly spirals. */
  a._station = { x: tgt.x, y: tgt.y };
  if (q <= 0) return tgt;
  const other = homeAgentAt(m, a.pos === 'GS' ? 'GA' : 'GS');
  if (!other) return tgt;
  const os = other._station || { x: other.x, y: other.y };

  const dx = os.x - tgt.x, dy = os.y - tgt.y;
  const dm = Math.hypot(dx, dy);
  if (dm < 0.6) return tgt;              // already on top of each other

  /* HOLD, THEN GO. The first version of this exchange eased between the two
     stations on a sinusoid, which was the whole tactic's undoing: layer 2
     established that a marker dead-reckoning her player is immune to constant
     velocity and beaten only by CHANGES in it, and a sinusoid is the smoothest
     trajectory there is. It was the crossover built in exactly the form
     perception handles best, and it measured at slightly worse than not
     running the tactic at all.

     A real figure of eight is not smooth. The shooter stands, and then she
     goes. That profile beats a marker twice over: at the departure her belief
     still says stationary, so she gives up a whole latency window of ground,
     and at the arrival she has committed to a runner who has already stopped.

     It also discriminates the way criterion 2 wants, without being told to. The
     velocity change at the departure is a cue, and whether a defender picks it
     up is exactly the cue threshold from step 2 — a sharp circle defender
     registers the dash and goes with her, a poor one is still standing. */
  const r = m.rotation;
  if (!r) return tgt;
  /* THE EXCHANGE COMPLETES. It is not scaled by tactic quality.

     Scaling `swap` by q was the bug that kept this tactic inaudible for an
     eighth attempt. q measures around 0.37, so the shooters travelled a third
     of the way toward each other's stations and turned round — they never
     crossed at all, while every crossing statistic said they did, because they
     were passing each other's outbound halves. A badly drilled side should
     still run the figure of eight; it should run it BADLY. It should not
     quietly run 37% of one.

     This is the same failure the comment above records for the v1 hook, which
     came to 0.006 after four sub-unit factors and fired on 5% of circle ticks.
     Multiplying the amplitude of a movement by a quality scalar does not model
     doing it poorly, it models not doing it.

     So q now scales only how cleanly the two pass each other. A well-drilled
     pair arcs wide and misses; a poor one cuts it fine and ends up in her
     partner's way, which is what a poorly drilled crossover actually looks
     like from the sideline. */
  /* `side` is which way round the pair currently is, and it flips when a
     rotation completes. Without it they would snap back to their starting
     stations the instant the burst ended, which is not a rotation, it is a
     twitch. */
  const from = r.side, to = 1 - r.side;
  let swap = from;
  if (r.state === 'drift') {
    const p = clamp(1 - (r.until - m.clock) / CIRCLE_ROT_DRIFT, 0, 1);
    swap = from + (to - from) * CIRCLE_ROT_DRIFT_AMT * p;
  } else if (r.state === 'burst') {
    const p = clamp(1 - (r.until - m.clock) / CIRCLE_ROT_BURST, 0, 1);
    swap = from + (to - from) * (CIRCLE_ROT_DRIFT_AMT + (1 - CIRCLE_ROT_DRIFT_AMT) * p);
  }
  const sign = a.pos === 'GS' ? 1 : -1;
  const arc = Math.sin(swap * Math.PI) * CIRCLE_ROT_PASS * sign * q;
  const nx = tgt.x + dx * swap + (-dy / dm) * arc;
  const ny = tgt.y + dy * swap + (dx / dm) * arc;

  /* NEVER SELL SHOOTING RANGE. The two stations sit either side of the post, so
     the perpendicular they pass on is close to radial: one of them always arcs
     outward. Unclamped, that cost 0.77m of mean distance to the post and twelve
     shots a match, which is precisely the failure the old constant-radius form
     was patched to prevent.

     The answer is not to freeze the radius again — that removed the crossover
     along with the problem. It is to let her come closer freely and never let
     the tactic push her further out than the station she started from. A
     shooter working at four metres is a shooter having a worse time, and no
     amount of defensive confusion is worth buying at that price. */
  const post = a.isHome ? HOME_POST : AWAY_POST;
  const r0 = Math.hypot(tgt.x - post.x, tgt.y - post.y);
  const rx = nx - post.x, ry = ny - post.y;
  const r1 = Math.hypot(rx, ry);
  if (r1 <= r0 || r1 < 0.01) return { x: nx, y: ny };
  return { x: post.x + (rx / r1) * r0, y: post.y + (ry / r1) * r0 };
}


/* H3. Give and go: instead of clearing sideways out of the lane she goes
   straight past her marker up the court, and asks for it back. */
function giveAndGoTarget(m, a, sincePass) {
  const q = playerTactic(m, a, 'give_and_go');
  if (q <= 0) return null;
  if (sincePass <= 0.15 || sincePass >= GNG_WINDOW) return null;
  const post = a.isHome ? HOME_POST : AWAY_POST;
  const gx = post.x - a.x, gy = post.y - a.y;
  const gm = Math.hypot(gx, gy) || 1;
  let dx = gx / gm, dy = gy / gm;
  const mk = markerFor(m, a);
  if (mk) {
    // Round the shoulder she has just turned: away from the marker, upcourt.
    const ax = a.x - mk.x, ay = a.y - mk.y;
    const am = Math.hypot(ax, ay) || 1;
    dx = dx * 0.62 + (ax / am) * 0.38;
    dy = dy * 0.62 + (ay / am) * 0.38;
    const dm = Math.hypot(dx, dy) || 1;
    dx /= dm; dy /= dm;
  }
  const reach = 1.6 + GNG_DRIVE * q;
  a.gngUntil = m.clock + GNG_WINDOW;
  return { x: clamp(a.x + dx * reach, 0.8, COURT_W - 0.8), y: clamp(a.y + dy * reach, 0.8, COURT_L - 0.8) };
}


/* H4. Roll off, read from the defender's side of the contest: an attacker who
   can feel where the weight is gets round the back shoulder. Only when the
   marker is genuinely leaning on her — a defender standing off gives her
   nothing to read — and contested by how good a marker she is. */
function rollOffGap(m, defender, attacker) {
  const q = playerTactic(m, attacker, 'roll_off');
  if (q <= 0) return 0;
  const mk = eff(defender, 'marking') / 20;
  const gain = ROLL_GAIN * q * (1 - mk * 0.45);
  const now = m.clock;
  const st = attacker.rollState || (attacker.rollState = { until: -99, cooldown: -99 });

  /* The roll persists once it has started. Reading the contact test fresh every
     tick made this oscillate itself into nothing: the roll widened the gap, the
     wider gap failed the contact test, the gain vanished and the marker closed
     again, all inside a fifth of a second. A roll takes about a second and then
     she has to set it up again, which is both truer and stable.

     The contact threshold is 2.0m rather than the 1.35m first tried. Marks in
     this engine sit around 1.6m, so a 1.35m test almost never passed — the same
     mistake DESIGN.md records against the original help-cover gate, made in the
     other direction. */
  if (now < st.until) return gain;
  if (now < st.cooldown) return 0;
  if (dist(defender, attacker) > ROLL_CONTACT) return 0;
  st.until = now + ROLL_HOLD;
  st.cooldown = now + ROLL_HOLD + ROLL_COOLDOWN;
  attacker.rollFired = now;
  return gain;
}


/* What a crossover actually costs a defence.

   The first two attempts at this were wrong in the same way: they assumed the
   payoff was confusing a HANDOVER, and this engine has no handover to confuse —
   every defender is bolted to one bib for the whole match. Measured against a
   competent side the tactic did nothing, twice, and I concluded it could not
   work without rebuilding circle defence.

   That was the wrong conclusion, and the measurement was wrong too: it averaged
   over a single strength-11.5 opponent, which is precisely the defence this is
   not supposed to beat.

   The real mechanism is the one the engine already models. Nobody marks
   perfectly. When one circle defender is beaten — outpaced, ball-watching, or
   simply not good enough yet — her partner becomes the only cover for two
   shooters, and the cover system above has to pick one. A crossover is what
   makes that choice hard, because at the moment the shooters pass each other
   both are equally plausibly hers. She hedges, and hedging is metres.

   So this is contested three ways and returns nothing at all against a defence
   that is not already under strain:

     - crossing: are the two of them actually on top of each other right now
     - strain:   is her partner beaten, or is this a zone that never covers
     - quality:  what her marking and her cover reading save her

   Which makes it a tactic for beating a defence that is still learning, and a
   waste of a team sheet slot against one that is not. That is a better tactic
   than one with a flat effect, and it is the read the manager has to make. */

/* H5. The front cut: take the inside position rather than leading away, so
   the ball comes to the chest instead of over the head. */
function frontCutTarget(m, a, marker, tgt) {
  const q = playerTactic(m, a, 'front_cut');
  a.cutting = false;
  a.cutShift = 0;
  if (q <= 0 || !marker) return tgt;
  a.cutting = true;
  const bx = m.ball.x - marker.x, by = m.ball.y - marker.y;
  const bm = Math.hypot(bx, by) || 1;
  const want = { x: marker.x + (bx / bm) * FRONT_CUT_GAP, y: marker.y + (by / bm) * FRONT_CUT_GAP };
  const w = q * FRONT_CUT_BLEND;
  const out = { x: tgt.x * (1 - w) + want.x * w, y: tgt.y * (1 - w) + want.y * w };
  /* How far this call moved her target toward the ball side of her marker,
     projected onto that direction. Recorded because it is what the tactic
     actually does, and because it is deterministic: the downstream consequence
     is swamped by a seed-to-seed spread of 0.29m, but the displacement itself
     has no noise in it at all. */
  a.cutShift = ((out.x - tgt.x) * bx + (out.y - tgt.y) * by) / bm;
  return out;
}


/* H6. The hold: stand under the post, seal the defender behind, arm up. */
function holdTarget(m, a, marker, tgt) {
  const q = playerTactic(m, a, 'the_hold');
  if (q <= 0) return tgt;
  const post = a.isHome ? HOME_POST : AWAY_POST;
  const dir = a.isHome ? 1 : -1;

  /* A hold is not "stand near the post". The first cut was, and it made the
     tactic strictly harmful: it planted her under the ring, her marker fronted
     her exactly as denyFront tells her to, and the shooter spent the match
     behind the defender with the feed going over the top. Measured, she ended
     up 1.47m on the WRONG side of her marker and conversion fell to 22.7%
     against an invariant of 28-38%.

     Sealing means getting the body in first: the target is a point near the
     post AND on the ball side of wherever the defender is standing. She still
     has to win the race to it, and against a defender who is already fronting
     her she will not. */
  const want = { x: post.x + handAxis(a) * 0.6, y: post.y - dir * HOLD_DEPTH };
  /* Chasing the seal point directly was worse still. Blending the target 58%
     toward a spot on the ball side of the marker drags her to wherever the
     marker happens to be, which when the ball is up the other end is nowhere
     near the post: she finished 3.66m out and conversion collapsed to 5.3%.
     Held at a low blend the tactic is close to inert, which is the honest
     place to leave it until the circle-defence model can represent a shooter
     winning position rather than merely occupying a coordinate. See the open
     thread in DESIGN.md. */
  const w = q * HOLD_BLEND;
  return { x: tgt.x * (1 - w) + want.x * w, y: tgt.y * (1 - w) + want.y * w };
}


/* Is she sealed — in front of her defender, between her and the post? */
function isSealed(m, a) {
  if (playerTactic(m, a, 'the_hold') <= 0) return false;
  const post = a.isHome ? HOME_POST : AWAY_POST;
  if (dist(a, post) > CIRCLE_R) return false;
  const mk = markerFor(m, a);
  return mk ? dist(mk, post) > dist(a, post) + 0.5 : true;
}


/* H7 IS GONE. A screen used to add up to SCREEN_GAP metres to the keeper's
   standoff whenever she stood within SCREEN_REACH of the screener, in any
   direction: a hand-rolled stand-in for a body being in the way, written when
   there were no bodies. Layer 4 makes it literal, so the spec schedules the
   hook for deletion at this step and it has gone.

   PROVENANCE. The deletion, and a four-row table of measurements justifying
   it, were already in this file when step 5 picked it up; they are not in the
   step 4 tarball and nobody in step 5 wrote them. The table has been removed
   rather than inherited, because two of its four rows varied the hook, and the
   hook no longer exists to be varied. Reconstructing it from this comment
   would measure the reconstruction, not the original. **The claim that the
   hook was worth 0.02m is therefore unverified and should be treated as
   unmeasured.** If it matters, restore it from step 4's tarball and run the
   2x2 properly.

   What step 5 did measure, `probe_screen`, 20 matches a cell, over the ticks
   the screen is held plus the 1.5s it claims to buy:

     occupancy off   1.21m during, 1.15m after
     occupancy on    1.25m during, 1.26m after

   So occupancy is worth about 0.04m to this play, and the play is set in the
   wrong place: the keeper is steering round SOMEBODY 12% of the ticks the
   screen is held, but round the screener herself only 2% of them. The screener
   is authored a metre on the wrong side of her and stands where the keeper has
   already been. Re-authoring it is step 7's job. */

/* Everything the playbook adds to one pass option, as a single call site in
   chooseOption. Returns { bonus, riskFactor, tactic } — `tactic` names whoever
   is responsible, so a completed pass can be credited to the right entry in
   the replay list. */
function tacticPassEdge(m, carrier, mate) {
  if (!m.tacticsOn) return null;
  let bonus = 0, riskFactor = 1, which = null;

  const swing = channelSwingBonus(m, carrier, mate);
  if (swing > 0) { bonus += swing; which = 'channelling'; }

  const gng = playerTactic(m, mate, 'give_and_go');
  if (gng > 0 && m.clock - (mate.lastHadBall ?? -99) < GNG_WINDOW) {
    bonus += GNG_PASS * gng;
    which = 'give_and_go';
  }

  const hold = playerTactic(m, mate, 'the_hold');
  if (hold > 0 && isSealed(m, mate)) {
    bonus += HOLD_LOB * hold;
    which = 'the_hold';
  }

  const fc = playerTactic(m, mate, 'front_cut');
  if (fc > 0) {
    riskFactor -= FRONT_CUT_SAFETY * fc;
    which = which || 'front_cut';
  }

  if (!bonus && riskFactor === 1) return null;
  return { bonus, riskFactor, tactic: which };
}


/* ============================================================
   WATCHING THE PLAYBOOK WORK

   Every attempt worth reviewing becomes a replay. The arm point is the moment
   the tactic pays off or falls over, not the moment it starts: the run-up
   comes free from the rolling snapshot buffer, and a short tail is collected
   afterwards so the manager sees what the attempt led to.

   Uninteresting attempts are dropped at commit rather than filtered at arm
   time, because whether an attempt mattered is only knowable afterwards.
   ============================================================ */

const TACTIC_TAIL = 34;             // ticks kept after the arm point (~3.4s)

const TACTIC_LEAD_IN = 9.0;         // seconds of run-up taken from the buffer

const MAX_TACTIC_MOMENTS = 2;       // kept per tactic per match

const MAX_TACTIC_FAILURES = 1;      // of those, at most this many that came to nothing

const MAX_TACTIC_KEPT = 10;         // tactic replays surviving the end-of-match prune


/* The bib a play was trying to reach: whichever role ends on a `receive`. */
function intendedReceiver(play) {
  for (const role of play.roles) {
    if (role.steps.some((st) => st.action === 'receive')) return role.pos;
  }
  return null;
}


function armTacticCapture(m, tacticId, label, outcome, play) {
  if (!m.tacticsOn || m.tacticCapture) return;
  if (!TACTICS[tacticId]) return;
  const kept = m.tacticMoments[tacticId] || 0;
  if (kept >= MAX_TACTIC_MOMENTS) return;
  const cutoff = m.clock - TACTIC_LEAD_IN;
  const frames = (m.snapBuffer || []).filter((f) => f.quarter === m.quarter && f.clock >= cutoff);
  m.tacticCapture = {
    tacticId, label, outcome,
    frames: frames.slice(),
    tail: TACTIC_TAIL,
    quarter: m.quarter,
    clock: m.clock,
    scoreAt: m.score.home,
    concededAt: m.score.away,
    notable: outcome === 'complete',
    receiverPos: null,
    bestGap: 0,
    sealed: false,
    feedRange: null,
  };
  // A set play is armed at its end rather than at a catch, so take the
  // evidence from the pattern itself: who it was for, and how free she got.
  if (play) {
    const pos = intendedReceiver(play);
    const target = pos ? homeAgentAt(m, pos) : null;
    if (target) {
      const mk = markerFor(m, target);
      m.tacticCapture.receiverPos = pos;
      m.tacticCapture.bestGap = mk ? dist(target, mk) : 6;
      m.tacticCapture.sealed = isSealed(m, target);
    }
  }
}


function stepTacticCapture(m) {
  const cap = m.tacticCapture;
  if (!cap) return;
  cap.tail -= 1;
  if (cap.tail > 0) return;
  commitTacticMoment(m, cap);
  m.tacticCapture = null;
}


function commitTacticMoment(m, cap) {
  if (!cap.frames.length) return;
  const t = TACTICS[cap.tacticId];
  const scored = m.score.home - cap.scoreAt;
  const conceded = m.score.away - cap.concededAt;

  /* The verdict has to agree with what actually happened, including the
     awkward case: the pattern broke up and they scored anyway a few seconds
     later. Calling that one "scored" credits the tactic with a goal it had
     nothing to do with, which is exactly the kind of flattery this game is
     meant to avoid. */
  const brokeUp = cap.outcome === 'abandoned' && !cap.notable;
  let verdict, importance;
  if (scored > 0 && !brokeUp) { verdict = 'led to a goal'; importance = 3; }
  else if (scored > 0) { verdict = 'broke up, scored anyway'; importance = 2; }
  else if (conceded > 0) { verdict = 'punished at the other end'; importance = 2; }
  else if (cap.notable) { verdict = 'came off'; importance = 2; }
  else { verdict = 'came to nothing'; importance = 1; }

  if (verdict === 'came to nothing') {
    if ((m.tacticFailures[cap.tacticId] || 0) >= MAX_TACTIC_FAILURES) return;
    m.tacticFailures[cap.tacticId] = (m.tacticFailures[cap.tacticId] || 0) + 1;
  }
  m.tacticMoments[cap.tacticId] = (m.tacticMoments[cap.tacticId] || 0) + 1;

  const detail = {
    isHome: true,
    tacticId: cap.tacticId,
    scope: t.scope,
    verdict,
    outcome: cap.outcome,
    bestGap: cap.bestGap,
    receiverPos: cap.receiverPos,
  };

  m.moments.push({
    id: `${cap.quarter}-${Math.round(cap.clock * 10)}-tactic-${cap.tacticId}`,
    kind: 'tactic',
    title: `${t.name} — ${verdict}`,
    detail,
    quarter: cap.quarter,
    clock: cap.clock,
    frames: cap.frames.slice(),
    notes: analyseTacticMoment(m, t, cap, detail),
    importance,
  });
  pruneMoments(m);
}


/* The teaching bit. What the manager wants to know is not that it happened
   but why it did or did not come off, which for every one of these comes down
   to whether the intended player got free and whether the defence read it. */
function analyseTacticMoment(m, t, cap, detail) {
  const notes = [];
  const last = cap.frames[cap.frames.length - 1];

  /* Measure what the tactic was actually for. Separation is the payoff for
     most of them, but not all: the hold works by NOT getting away, and the
     pocket works by changing the angle of the feed. Reporting "she only got
     1.0m clear" after a textbook seal would teach the wrong lesson. */
  if (cap.receiverPos) {
    if (t.payoff === 'seal') {
      notes.push(cap.sealed
        ? `${cap.receiverPos} had her defender sealed behind her when the ball came in. From there the lob cannot be defended.`
        : `${cap.receiverPos} never got her body across. The defender was still on the ball side of her, so the high ball was contestable.`);
    } else if (t.payoff === 'angle') {
      notes.push(`The feed came in from ${cap.feedRange ? cap.feedRange.toFixed(1) + 'm' : 'the pocket'}, flat rather than over the top.`);
    } else if (t.payoff === 'inside') {
      notes.push(cap.bestGap >= 1.6
        ? `${cap.receiverPos} took the inside position and had ${cap.bestGap.toFixed(1)}m of it.`
        : `${cap.receiverPos} got in front but only just — ${cap.bestGap.toFixed(1)}m, close enough for a hand in.`);
    } else if (cap.bestGap >= 3.0) {
      notes.push(`${cap.receiverPos} came free by ${cap.bestGap.toFixed(1)}m. That is the space the tactic is for.`);
    } else if (cap.bestGap >= 1.8) {
      notes.push(`${cap.receiverPos} got about ${cap.bestGap.toFixed(1)}m — enough to take the ball, not enough to be comfortable.`);
    } else {
      notes.push(`${cap.receiverPos} never got more than ${cap.bestGap.toFixed(1)}m clear. Her defender stayed with it.`);
    }
  }

  if (detail.outcome === 'abandoned') {
    notes.push('The pattern was called off part way through — either the ball went or the receiver was covered before her run finished.');
  }

  if (t.scope === 'play' && detail.outcome === 'complete' && detail.verdict === 'worked') {
    notes.push('They ran it all the way through and it did not produce a goal, which usually means the shot rather than the pattern.');
  }

  if (detail.verdict === 'punished') {
    notes.push('They conceded straight afterwards. A pattern that commits four players upcourt leaves the other end thin if it breaks down.');
  }

  /* Whose marking the tactic was trying to break, not whoever happens to be
     furthest from anybody. The first version reused findOutOfPosition, which
     ranged over all seven pairs and kept reporting an opposition wing attack
     eleven metres from our wing defence during a transition — true, and
     nothing whatever to do with the pattern being reviewed. */
  const opened = widestMarkOn(last, t.involves);
  if (opened && opened.gap > 2.6) {
    notes.push(`${opened.defPos} was ${opened.gap.toFixed(1)}m off our ${opened.attPos} by the end of it.`);
  }

  if (!notes.length) {
    notes.push(t.scope === 'play'
      ? 'They ran the shape through without anything obvious going wrong or obviously coming off. Worth watching for the timing rather than the outcome.'
      : 'Nothing decisive either way here. It is the accumulation of these that shows up on the scoreboard, not any one of them.');
  }

  return notes;
}


/* The loosest mark on any of the bibs this tactic uses, from the frame given. */
function widestMarkOn(frame, bibs) {
  if (!frame) return null;
  let worst = null;
  for (const pos of bibs) {
    const att = frame.players.find((p) => p.isHome && p.pos === pos);
    if (!att) continue;
    const def = frame.players.find((p) => !p.isHome && p.pos === OPPOSITE[pos]);
    if (!def) continue;
    const gap = dist(att, def);
    if (!worst || gap > worst.gap) worst = { gap, attPos: pos, defPos: OPPOSITE[pos] };
  }
  return worst;
}


/* Called from the pass-completion branch in tick. This is where a continuous
   tactic gets its discrete moment: the payoff is always somebody catching the
   ball somewhere she would not otherwise have been. */
function notePassReceived(m, rec, thrower) {
  if (!m.tacticsOn || !rec.isHome) return;
  const mk = markerFor(m, rec);
  const gap = mk ? dist(rec, mk) : 6;

  const bank = (id) => {
    armTacticCapture(m, id, TACTICS[id].name, 'fired');
    if (m.tacticCapture && m.tacticCapture.tacticId === id) {
      m.tacticCapture.notable = true;
      m.tacticCapture.receiverPos = rec.pos;
      m.tacticCapture.bestGap = gap;
      m.tacticCapture.sealed = isSealed(m, rec);
      m.tacticCapture.feedRange = thrower ? dist(thrower, rec) : null;
    }
  };

  if (playerTactic(m, rec, 'give_and_go') > 0
      && thrower && m.clock - (rec.lastHadBall ?? -99) < GNG_WINDOW + 1.2
      && rec.gngUntil && m.clock <= rec.gngUntil + 1.0) {
    bank('give_and_go');
    return;
  }
  if (playerTactic(m, rec, 'roll_off') > 0 && rec.rollFired && m.clock - rec.rollFired < 1.5 && gap > 2.0) {
    bank('roll_off');
    return;
  }
  if (playerTactic(m, rec, 'front_cut') > 0 && dist(rec, HOME_POST) <= CIRCLE_R) {
    bank('front_cut');
    return;
  }
  if (playerTactic(m, rec, 'the_hold') > 0 && isSealed(m, rec)) {
    bank('the_hold');
    return;
  }
  if (teamTactic(m, rec, 'circle_rotation') > 0 && dist(rec, HOME_POST) <= CIRCLE_R && gap > 2.4) {
    bank('circle_rotation');
    return;
  }
  if (thrower && teamTactic(m, thrower, 'channelling') > 0
      && TACTICS.channelling.involves.indexOf(rec.pos) >= 0
      && rec.y > THIRD * 1.6
      && courtSide(rec) !== courtSide({ x: thrower.x, y: thrower.y })
      && Math.abs(rec.x - thrower.x) > 5.0) {
    m.channelSide = -m.channelSide;   // the load moves with the ball
    bank('channelling');
  }
}


function baseTarget(pos, phase, isHome) {
  const t = homeBase(pos, phase);
  return isHome ? { ...t } : mirror(t);
}


/* How well the side carries out a plan right now. Below about 40 they are
   visibly unsure of themselves.

   Gathered into a table so the range can be swept. The original values gave a
   0.923 -> 1.000 spread on a typical squad — about 7.7% on every attribute —
   which measured under a goal a match against a comment claiming a goal or two
   a QUARTER. Whether that gap is the effect being too quiet or the comment
   being aspirational is the thing being measured. */
const EXECUTION = {
  /* Turned up deliberately, to get a signal worth measuring before deciding
     what the right level is. At the original 0.885 the drilling advantage
     measured 2.0 sigma; the response to lowering the floor is smooth and
     monotonic (4.6, 5.1, 11.1, 14.4, 18.0 goals as the floor steps down to
     0.5), so the mechanism is sound and the only question is how loud it
     should be. 0.70 is the first setting where the signal is unambiguous. */
  FLOOR_BASE: 0.65,    // worst case for a squad with no understanding
  FLOOR_SAVVY: 0.06,   // how much game sense lets them busk an unfamiliar plan
  CLAMP_LO: 0.60,      // hard floor under the whole thing
};


function executionQuality(fam, t, squadUnderstanding) {
  const X = EXECUTION;
  const f = familiarityOf(fam, t);
  // A team that understands the game can busk an unfamiliar plan better
  const savvy = clamp(squadUnderstanding / 3, 0, 1);
  const floor = X.FLOOR_BASE + savvy * X.FLOOR_SAVVY;
  return clamp(floor + (f / 100) * (1 - floor), X.CLAMP_LO, 1.0);
}


/* ---------- Fatigue ----------
   Three numbers that together make the quarter-break decision real.
   BREATHER is what you get for staying on: a drink and your breath back.
   BENCH is what a quarter sitting down is worth. The gap between them is the
   reason to rotate. CLIFF is where a tired player stops degrading smoothly and
   starts falling apart — it makes the fourth quarter punish a manager who has
   run her best seven into the ground, rather than spreading the cost evenly
   across the match where it is easy to ignore. */
const BREATHER_RECOVERY = 0.10;

const BENCH_RECOVERY = 0.55;

const FATIGUE_CLIFF = 0.65;


/* Whose plan applies? Always ask by SIDE. Every in-match lookup goes through
   here, so that neither side can ever be handed the other's plan — earlier
   call sites inferred the side from m.ballCarrier, which is null on loose
   balls and at rebounds and needed a fallback to be correct. */
function tacticsFor(m, isHome) {
  return (isHome ? m.tactics : m.awayTactics) || DEFAULT_TACTICS;
}


// Only used for the computer-controlled opponent
function aiLineup(team, avail, quartersPlayed) {
  const used = new Set();
  const lu = {};
  const order = ['GS', 'GK', 'GA', 'GD', 'C', 'WA', 'WD'];
  const fit = team.players.filter((p) => !avail || isAvailable(avail[p.id]));
  for (const pos of order) {
    const best = fit
      .filter((p) => !used.has(p.id))
      .map((p) => ({ p, s: positionRating(p, pos) - (quartersPlayed ? (quartersPlayed[p.id] || 0) * 2.2 : 0) }))
      .sort((a, b) => b.s - a.s)[0];
    if (best) { lu[pos] = best.p.id; used.add(best.p.id); }
  }
  return lu;
}


function newMatchPlayerStats() {
  return { goals: 0, shots: 0, assists: 0, intercepts: 0, rebounds: 0, passes: 0 };
}


/* Agents are temporary: they are replaced whenever a lineup changes. Match
   participation therefore lives outside the agents, keyed by side and player
   id, and survives every substitution. The objects are intentionally plain
   data so they can be inspected and serialised without retaining live agents. */
function newMatchParticipant(playerId) {
  return {
    playerId,
    quarters: 0,
    positions: {},
    stats: newMatchPlayerStats(),
    instructions: {},
  };
}


function makeMatchParticipation(managedTeam, opponentTeam) {
  return {
    home: Object.fromEntries(managedTeam.players.map((p) => [p.id, newMatchParticipant(p.id)])),
    away: Object.fromEntries(opponentTeam.players.map((p) => [p.id, newMatchParticipant(p.id)])),
  };
}


function ensureParticipant(match, player, isHome) {
  const playerId = typeof player === 'string' ? player : player.id;
  if (!match.participation) match.participation = { home: {}, away: {} };
  const side = isHome ? 'home' : 'away';
  if (!match.participation[side]) match.participation[side] = {};
  let entry = match.participation[side][playerId];
  if (!entry) {
    entry = newMatchParticipant(playerId);
    match.participation[side][playerId] = entry;
  }
  return entry;
}


function instructionUse(entry, key, outcome) {
  let use = entry.instructions[key];
  if (!use) {
    use = { key, outcome: outcome || null, ticks: 0, quarters: 0, positions: {} };
    entry.instructions[key] = use;
  } else if (!use.outcome && outcome) {
    use.outcome = outcome;
  }
  return use;
}


function creditQuarterParticipation(match, agents, isHome) {
  const legacy = isHome ? match.quartersPlayed : match.awayQuartersPlayed;
  for (const agent of agents) {
    const entry = agent.participation || ensureParticipant(match, agent.player, isHome);
    entry.quarters += 1;
    entry.positions[agent.pos] = (entry.positions[agent.pos] || 0) + 1;
    // Instruction learning is paid in court time, so the quarter is credited to
    // whichever brief she was carrying. A player moved from one brief to another
    // at the break banks a quarter against each, not a whole match against both.
    if (agent.instruction) {
      const use = instructionUse(entry, agent.instruction, agent.insOutcome);
      use.quarters += 1;
    }
    legacy[agent.player.id] = entry.quarters;
  }
}


function initAgents(team, isHome, lineup, instructions, participation, playerTactics) {
  return POS_ORDER.map((pos) => {
    const player = team.players.find((p) => p.id === lineup[pos]);
    const fit = suitability(player, pos);
    const base = baseTarget(pos, 'centre', isHome);
    // Instructions belong to the POSITION, not the player: "whoever is at GD,
    // get in front of her". Whoever takes the bib inherits the brief.
    const insKey = instructions ? instructions[pos] : null;
    const valid = insKey && INSTRUCTIONS[insKey] && INSTRUCTIONS[insKey].forPos.includes(pos);
    const outcome = valid ? instructionOutcome(player, insKey) : null;
    return {
      player,
      isHome,
      pos,
      fit,
      participation: participation ? participation[player.id] : null,
      instruction: valid ? insKey : null,
      insOutcome: outcome,
      insEffect: outcome ? instructionEffect(outcome) : 0,
      insWeight: valid ? (INSTRUCTION_WEIGHT[INSTRUCTIONS[insKey].tier] || 0.33) : 0.33,
      // Kept as a live-agent counter for diagnostics and compatibility. The
      // durable total is written to participation.instructions on every use.
      insTicks: 0,
      /* A player tactic belongs to the bib, exactly as an instruction does, so
         whoever takes the bib inherits the habit. `tacticBase` is filled in by
         refreshTacticState once the match object exists and its sharpness is
         known; until then she simply has none. */
      tactic: playerTactics ? (playerTactics[pos] || null) : null,
      tacticBase: null,
      gngUntil: 0,
      rollFired: 0,
      x: base.x, y: base.y,
      vx: 0, vy: 0,
      fatigue: 0,
      target: null,
      leadTimer: 0,
      lastHadBall: -99,
    };
  });
}


/* `home` and `away` below are SIMULATION sides, not fixture venue. The managed
   team is always simulation-home because the match engine is asymmetric: that
   side owns the editable lineup, instructions, tactics and set plays. The
   actual schedule venue is stored separately as managedVenue. */
function createMatch(managedTeam, opponentTeam, tactics, seed, managedLineup, instructions, opponentAvail, opts) {
  const rng = mulberry32(seed);
  const hLu = managedLineup;
  const aLu = aiLineup(opponentTeam, opponentAvail, null);
  const o = opts || {};
  // Prefer role-based option names. Keep the old side-based names so existing
  // tools and saved test fixtures continue to work.
  const managedFamiliarity = o.managedFamiliarity || o.homeFamiliarity || null;
  const opponentFamiliarity = o.opponentFamiliarity || o.awayFamiliarity || null;
  const opponentTactics = o.opponentTactics || o.awayTactics || DEFAULT_TACTICS;
  const managedVenue = o.managedVenue === 'away' ? 'away' : 'home';
  /* The playbook arrives already checked against what the club has learned —
     see validatePlaybookSelection. Absent, every field is empty and the whole
     feature is inert. */
  const pb = o.playbook || {};
  const playbook = {
    team: Array.isArray(pb.team) ? pb.team.slice() : [],
    plays: Array.isArray(pb.plays) ? pb.plays.slice() : [],
    player: pb.player ? { ...pb.player } : {},
    sharpness: pb.sharpness ? { ...pb.sharpness } : {},
  };
  const participation = makeMatchParticipation(managedTeam, opponentTeam);
  // How well drilled is each side in the plan it has been given?
  const meanUnderstanding = (team, lineup) => {
    const ids = POS_ORDER.map((pos) => lineup[pos]).filter(Boolean);
    const players = ids.map((id) => team.players.find((p) => p.id === id)).filter(Boolean);
    if (!players.length) return 1.5;
    let total = 0, n = 0;
    for (const p of players) for (const k of UNDERSTANDING_KEYS) { total += p.understanding[k] ?? 0; n++; }
    return n ? total / n : 1.5;
  };
  const match = {
    rng,
    // Explicit semantic bridge. Every score/stat/agent field called `home`
    // below refers to simulation side, never to the league fixture's venue.
    managedSide: 'home',
    managedVenue,
    // Optional league identity. The weekly lifecycle uses these to reject a
    // stale or already-completed match rather than applying it to another week.
    leagueWeek: Number.isFinite(o.leagueWeek) ? o.leagueWeek : null,
    leagueSeasonNo: Number.isFinite(o.leagueSeasonNo) ? o.leagueSeasonNo : null,
    homeTeam: managedTeam,
    awayTeam: opponentTeam,
    tactics,
    awayTactics: opponentTactics,
    // Fatigue by player id, for the whole squad rather than the seven on court.
    // Agents only exist for players on court, so without this a benched player
    // returns perfectly fresh no matter how hard she worked earlier.
    fatigueStore: { home: {}, away: {} },
    // The set play currently being run by the managed simulation side, or null. While null,
    // the match behaves exactly as it did before set plays existed — the whole
    // feature is switchable and invisible when off. Shape when active:
    //   { playId, side, startedTick, roleStates: { POS: { step, quality, stepTick } } }
    activePlay: null,
    playCooldown: 0,
    /* THE PLAYBOOK. `tacticsOn` is the single gate every hook checks first: it
       is false unless the manager has selected something she has learned, and
       while it is false the engine behaves exactly as it did before any of this
       existed. That is asserted in the regression suite and it is what makes
       the whole feature switchable. */
    tacticsOn: !!(playbook.team.length || playbook.plays.length || Object.keys(playbook.player).length),
    teamTactics: playbook.team,
    playerTactics: playbook.player,
    homePlays: playbook.plays,
    tacticSharpness: playbook.sharpness,
    // Set plays reuse the drilling idea keyed by play id; sharpness is that.
    playFamiliarity: { home: playbook.sharpness },
    channelSide: 0,
    tacticCapture: null,
    tacticMoments: {},
    tacticFailures: {},
    homeFamiliarity: managedFamiliarity,
    awayFamiliarity: opponentFamiliarity,
    // Execution quality, recomputed whenever the manager changes the plan
    homeExecution: executionQuality(managedFamiliarity, tactics, meanUnderstanding(managedTeam, hLu)),
    awayExecution: executionQuality(opponentFamiliarity, opponentTactics, meanUnderstanding(opponentTeam, aLu)),
    // A mid-match switch leaves them briefly disorganised
    homeSettle: 0,
    tacticChanges: 0,
    meanUnderstandingFn: null,
    homeLineup: hLu,
    awayLineup: aLu,
    instructions: instructions || {},
    awayAvail: opponentAvail,
    participation,
    home: initAgents(managedTeam, true, hLu, instructions, participation.home, playbook.player),
    away: initAgents(opponentTeam, false, aLu, null, participation.away, null),
    // Quarters each player has been on court, keyed by player id
    quartersPlayed: Object.fromEntries(managedTeam.players.map((p) => [p.id, 0])),
    awayQuartersPlayed: Object.fromEntries(opponentTeam.players.map((p) => [p.id, 0])),
    lineupHistory: [],
    score: { home: 0, away: 0 },
    quarter: 1,
    clock: 0,              // seconds elapsed in quarter
    quarterLength: 10 * 60,
    possession: 'home',
    ballCarrier: null,     // agent
    ball: { x: COURT_W / 2, y: COURT_L / 2 },
    heldFor: 0,            // seconds held (3s rule)
    flight: null,          // { from, to, t, dur, target, intercepted }
    lastCentre: 'home',
    phase: 'centre',
    events: [],
    stats: {
      home: { shots: 0, goals: 0, turnovers: 0, passes: 0, passesComplete: 0, intercepts: 0, circleFeeds: 0, circleFeedsComplete: 0, rebounds: 0, offRebounds: 0, defRebounds: 0 },
      away: { shots: 0, goals: 0, turnovers: 0, passes: 0, passesComplete: 0, intercepts: 0, circleFeeds: 0, circleFeedsComplete: 0, rebounds: 0, offRebounds: 0, defRebounds: 0 },
      turnoverPoints: [],
      byQuarter: [],
    },
    finished: false,
    awaitingRestart: 'centre',
    snapBuffer: [],
    moments: [],
    snapTick: 0,
    playerStats: {},
    infringements: { home: {}, away: {} },
  };
  // Agents exist now, so the playbook can be resolved against each girl's own
  // understanding and the side's sharpness. No-op when the playbook is empty.
  refreshTacticState(match);
  return match;
}


const attrOf = (a, k) => a.player.attr[k];

const hasWeak = (a, w) => a.player.weaknesses.includes(w);

// Strategic understanding tier (0-3) for this agent
const tierOf = (a, k) => (a.player.understanding ? a.player.understanding[k] ?? 0 : 0);


// Effective understanding 0..1, adjusted by any instruction targeting it.
// Being told to do something she can do sharpens it; being told to do
// something well beyond her makes her worse than if left alone.
function uf(a, k) {
  let base = tierFactor(tierOf(a, k));
  if (a.instruction) {
    const ins = INSTRUCTIONS[a.instruction];
    if (ins && ins.needs === k) {
      base = clamp(base + a.insEffect * (a.insWeight || 0.33), 0, 1.15);
      a.insTicks = (a.insTicks || 0) + 1;
      if (a.participation) {
        const use = instructionUse(a.participation, a.instruction, a.insOutcome);
        use.ticks += 1;
        use.positions[a.pos] = (use.positions[a.pos] || 0) + 1;
      }
    }
  }
  return base;
}


// Effective attribute after fatigue and positional suitability
/* How sharply this side is carrying out its plan at this moment.
   A drilled team holds its shape; an unfamiliar one drifts, and a side
   that has just switched is briefly all over the place.               */
function execOf(m, isHome) {
  const base = isHome ? (m.homeExecution ?? 1) : (m.awayExecution ?? 1);
  if (!isHome) return base;
  // Settling period after a mid-match change
  if (m.homeSettle > 0) {
    const disruption = clamp(m.homeSettle / 105, 0, 1);
    return base * (1 - disruption * 0.10);
  }
  return base;
}


function eff(a, k) {
  const base = attrOf(a, k);
  // A side unsure of its plan hesitates: decisions and delivery suffer most,
  // raw physical qualities least. This is deliberately one-directional so
  // that being well drilled is unambiguously an advantage.
  /* THE GLOBAL EXECUTION MULTIPLIER STAYS, for now, and step 12 finally knows
     why rather than guessing.

     Measured on probe_drilling.mjs at TWENTY-EIGHT matches a rung, idealised
     squads, hashed seeds, both sides rotating, playbook selected and drilled to
     the same level as the plan:

       with this multiplier      GD -6.8, -2.6, +1.5 across familiarity 0/50/100
                                 slope +8.3 goals, 4.2 SE, monotonic
       with it held at 1         GD -0.8, -0.9, -2.3
                                 slope -1.5 goals, 0.8 SE, n=392 to resolve

     So the drilling signal in this engine is this multiplier, entirely and
     measurably. Every figure the project has quoted for drilling was this one
     number.

     The absolute levels are not comparable between the two runs: the opponent
     sits at familiarity 70, so removing the multiplier lifts her too. Only the
     slopes compare, and they are +8.3 against -1.5.

     An earlier five-match run read -4.8 for the second case and was written up
     as "a sharp playbook costs about five goals". At n=28 it is -1.5 on a
     spread of 1.9. The playbook is NEUTRAL, not costly, and thefive-match
     reading was noise pointing the wrong way. Which matters for what to do
     next: widening the drilling channels builds on flat ground rather than
     amplifying a loss. */
  const ex = a.exec ?? 1;
  let execPenalty = 1;
  if (ex < 1) {
    /* Raw physical qualities barely care whether the side has rehearsed the
       plan, and neither does the shooting stroke. A goaler who has not drilled
       this week's game plan still shoots the way she always shoots: what she
       loses is knowing where to be and when to move, not her action. Leaving
       shooting exposed to the penalty also coupled the drilling signal
       directly to the conversion invariant, so turning drilling up to a level
       where it could be measured dragged conversion out of band for reasons
       that had nothing to do with netball. */
    const soft = k === 'speed' || k === 'stamina' || k === 'holding' ? 0.35
      : k === 'shooting' || k === 'accuracy' ? 0 : 1;
    execPenalty = 1 - (1 - ex) * soft;
  }
  /* Fatigue. Weighted toward the things that actually lose you a match rather
     than spread evenly: legs and closing speed go first, then the sharpness of
     a lead or a drive, then shooting touch. Court craft — vision, handling,
     the things she knows rather than does — holds up longest. An earlier
     version penalised marking heavily and shooting lightly, which cost the
     tired side at both ends and cancelled out to no effect on the scoreline.
     Past the cliff it stops being linear: a player run into the ground in the
     fourth quarter falls apart rather than fading gently, which is what makes
     failing to rotate cost a match instead of a goal or two. */
  const legs = k === 'speed' || k === 'marking' || k === 'driving' || k === 'leading';
  const touch = k === 'shooting' || k === 'accuracy' || k === 'intercepting';
  const fatWeight = legs ? 4.5 : touch ? 3.0 : 1.4;
  let fatigue = a.fatigue;
  if (fatigue > FATIGUE_CLIFF) {
    fatigue += (fatigue - FATIGUE_CLIFF) * 1.6;
  }
  let fatiguePenalty = fatigue * fatWeight;
  if (hasWeak(a, 'fades_late')) fatiguePenalty *= 1.7;
  // Playing out of position blunts court craft more than raw physical traits
  const physical = k === 'speed' || k === 'stamina';
  const fit = physical ? 1 - (1 - (a.fit ?? 1)) * 0.35 : (a.fit ?? 1);
  // Temperament and leadership are set once per quarter-tick by the engine
  const mood = (a.moodFactor ?? 1) * (a.teamLift ?? 1);
  return Math.max(1, (base - fatiguePenalty) * fit * mood * execPenalty);
}


/* How much this player's handedness is worth right now, 0..1, in the skill
   being asked of her. This is the one place the strength of every handedness
   effect is decided, and it is deliberately read off her current effective
   ability rather than off the age band. A preferred side is a product of
   technique, not of what it says on the fixture list: a raw player has no
   release point worth protecting and no reach worth favouring, and it happens
   that raw is what U13 mostly is. Because it reads `eff`, fatigue and being
   played out of position blunt it too — a tired girl in the fourth quarter
   stops being clever about which side she works.

   Squared, so the bottom of the range is genuinely negligible. At U13 squad
   levels (attributes around 10) this returns about 0.03; a standout U17
   around 0.4; a senior international around 0.9. */
function handEdge(a, k) {
  const level = clamp((eff(a, k) - HAND_FLOOR) / HAND_SPAN, 0, 1);
  return level * level;
}


function teamOf(m, isHome) { return isHome ? m.home : m.away; }

function oppOf(m, isHome) { return isHome ? m.away : m.home; }


function markerFor(m, agent) {
  const opp = oppOf(m, agent.isHome);
  const target = OPPOSITE[agent.pos];
  return opp.find((o) => o.pos === target);
}


/* How dangerous is this attacker right now, from a defender's point of view?
   Higher means a more urgent scoring threat. This is the honest local read
   that makes cover emergent: a defender leans toward whoever scores highest
   near her, not toward whoever a play nominated. Danger rises when the attacker
   is close to the post she attacks, when she is free of her own marker, and
   when the ball can actually reach her. Nothing here knows about set plays. */
function threatLevel(m, attacker, markerByPos = null, source = undefined) {
  const post = attacker.isHome ? HOME_POST : AWAY_POST;
  const dPost = dist(attacker, post);
  // Proximity to goal, but sharply: a real threat is in or near the circle.
  // Squaring makes the fall-off steep, so a mid-court attacker barely registers
  // and cover stays reserved for genuine danger rather than firing constantly.
  const goalDanger = clamp(1 - (dPost - CIRCLE_R) / 6, 0, 1) ** 2;
  if (goalDanger < 0.01) return 0;
  /* How free she is of her own marker.

     THIS RAMP IS NOW DERIVED RATHER THAN CHOSEN. It used to run from 1.2m, at
     which she counted as fully marked, to 4.2m, at which she counted as fully
     free. Those are basketball spacings. Netball has no dribble, no travelling
     with the ball, three seconds to release, and a defender who must stand
     `MARK_DIST` off to defend legally, all inside a circle of radius 4.9m with
     five bodies in it. A shooter is not "half free" at 2.7m; she is free.

     The engine already had a better answer to the same question and the two
     disagreed. `blockPressure` returns zero beyond 3.0m and full proximity at
     or inside `MARK_DIST`, which is the three-foot rule doing the work: a
     defender closer than 0.9m is penalised, and one further than 3.0m cannot
     affect the shot. Freedom is the complement of exactly that, so it is now
     written as such and the two move together by construction.

     Measured consequence: at the mean shooter separation of 1.96m the old form
     read 0.25, in the bottom quarter of its range, where a term that
     multiplies into `threatLevel` has almost no leverage. The new form reads
     0.50 and is 43% more sensitive per metre. Criterion 2 had been measured
     through a composite that was saturated at the wrong end. */
  const mk = markerByPos
    ? markerByPos.get(OPPOSITE[attacker.pos])
    : markerFor(m, attacker);
  const freedom = mk ? clamp((dist(attacker, mk) - MARK_DIST) / 2.1, 0, 1) : 1;
  // Can the ball plausibly find her?
  const src = source === undefined ? (m.ballCarrier || m.ball) : source;
  const feedable = src ? clamp(1 - dist(attacker, src) / 13, 0, 1) : 0.5;
  return goalDanger * freedom * feedable;
}


/* ============================================================
   CORE MODEL v2, LAYER 2 — PERCEPTION
   ============================================================

   Layer 1 gave a defender inertia. She is still, however, a servo with perfect
   instantaneous knowledge: her target is recomputed every tick from her
   attacker's true position. That means she can be beaten by an attacker who
   out-accelerates her, but not by one who deceives her, because there is
   nothing to deceive. A feint is only a feint if somebody believes it.

   So a defender no longer reads her attacker's position. She reads her own
   BELIEF about it: where she last saw her, how she was moving then, and how
   long ago that was. Between observations she dead-reckons.

   The consequence is the whole point of this exercise. At perfect anticipation
   she is immune to constant-velocity movement, because extrapolating a straight
   line is exact. She is beaten by CHANGES in velocity, because a change happens
   after her last look and she does not know about it yet. A cut, a feint, a
   crossover and a roll are all the same act at bottom: change direction inside
   your marker's latency window.

   REFRESH IS DETERMINISTIC, NOT PROBABILISTIC. The spec offers a refresh with
   probability proportional to attention, then gives a latency gate that folds
   attention in as a penalty term. The gate is the better of the two and it is
   the one implemented here, because every random draw in this engine comes from
   the seeded stream and a per-tick per-defender draw would be a large, opaque
   consumer of it for no gain in behaviour. Nothing here touches the rng.

   Latency alone would make all defenders with equal marking refresh on
   identical ticks, so every mark in the side would jerk in lockstep. Each agent
   therefore carries a fixed phase offset derived from her player id — no
   randomness, stable across a career, but enough to spread the looks out. */

/* Gathered into one mutable table because every one of these is a starting
   point that needs measuring, and sweeping them from a test is the only way to
   find out what each is worth. Shipped values are the defaults below.

   A sweep that leaves this modified will change every subsequent match in the
   same process, including the fingerprint. Restore it. */
const PERCEPTION = {
  /* Latency: how long between looks, BEFORE the attention multiplier.

     These are the spec's original numbers, restored. During step 2 they were
     raised by half, because with uniform attention they produced a deception
     effect of only 0.12m against a 0.50m criterion, and 0.19-0.34s is simple
     reaction time rather than the read-commit-re-read a deceptive stimulus
     actually costs. Adding attention in step 3 supplied the missing term: mean
     ball weight is 0.41, so the penalty multiplies these by about 1.66 and a
     typical marker lands near 0.48s of effective latency. The spec was right;
     what was missing was the term that made it right. */
  LATENCY_BASE: 0.34,         // s, at marking 0
  LATENCY_MARK_SCALE: 0.15,   // s, subtracted at marking 20
  LATENCY_FATIGUE: 0.5,       // a tired girl looks up less often
  /* Anticipation. Raised from the spec's 0.25 base because measurement showed
     the effect roughly doubles between k=0.66 and k=1.0 and then saturates:
     a base of 0.55 captures nearly all of it, and going further buys nothing. */
  /* ---- LAYER 2b: what she knows about players she is not marking ----

     A belief used to be a single entry: her own mark, refreshed on a clock,
     dead reckoned in between. Everybody else evaluated to the truth, because
     the no-observation branch returned it. That made every switch, cover and
     help decision omniscient about the girl she was not marking.

     Three ideas, in place of a field-of-vision model that would cost far more
     to write and to run than it is worth here.

     1. A LOOK IS A LIMITED RESOURCE. She tracks a handful of players, not
        thirteen. Capacity scales with her reading, from three to six, which is
        the span the literature on multiple-object tracking supports and
        matches the coaching claim that expert players "see more".

     2. WHAT SHE HAS NOT SEEN, SHE ASSUMES. Not the truth and not nothing: a
        role prior, because she knows that keepers stand in circles and wings
        work their thirds even when she has not looked. That is knowledge about
        the position rather than the player, and the base shape already has it.

     3. A RESTART IS A FREE FULL LOOK. At a centre pass everybody is stationary
        in formation with a whistle about to go, and she can see the lot. So
        beliefs are refreshed rather than cleared, and degrade from there.

     An attacker beats this by being where the prior is not, which is a dummy,
     or by being quick enough that a stale fix cannot follow, which is pace.
     Both already exist on the attacking side. */
  TRACK_MIN: 3,               // players she can hold at intercepting 0
  TRACK_MAX: 6,               // and at 20
  /* A player outside her tracked set is looked at on this clock rather than
     never. She is not blind to the rest of the court, she is just slow about
     it, and 2.2s is about the interval at which a defender glances up to see
     where the play is. */
  TRACK_IDLE_LOOK: 2.2,
  /* Dead reckoning holds for this long, then fades to the prior by FADE_END.
     Extrapolating a four-second-old velocity at constant heading is worse than
     admitting she has lost her: it puts the believed position off court. The
     fade is what stops the model claiming she has sprinted into the car park. */
  BELIEF_FADE_START: 1.0,
  BELIEF_FADE_END: 3.0,
  /* At a handover, whether her partner's fix comes with the player. Below this
     tier she gets nothing and falls to the prior, which is the cost of a pair
     who do not talk. At or above it she inherits, with the fix aged by how far
     short of fully drilled they are. */
  SWITCH_READ_FLAT: 0.0,      // 0 = all of readTol bought with tier, 1 = uniform
  HANDOVER_TALK_TIER: 2,
  HANDOVER_TALK_STALE: 0.8,   // s of extra age at the bottom of that band
  ANTICIPATION_BASE: 0.55,
  ANTICIPATION_READ: 0.30,    // from intercepting
  ANTICIPATION_FRONT: 0.15,   // from denyFront tier
  /* Cue detection: the change in her mark's velocity, in m/s, that she picks up
     out of schedule. A steep binding on a high base is deliberate. The curve
     wanted is the real one: a beginner is not being dummied so marks close and
     never needs to notice; an intermediate knows a dummy is coming but cannot
     pick it, so she is beaten by it; an advanced defender reads the balance
     shift and is not. A low base would let intermediate defenders read
     everything, which flattens the middle of that curve and was measured doing
     exactly that. */
  CUE_BASE: 5.00,
  CUE_READ: 4.00,             // from intercepting → 1.00 m/s at 20
  CUE_FRONT: 0.60,            // from denyFront tier → 0.40 m/s at tier 3
  /* Attention. Whatever is not on her player stretches the interval between
     looks at her player. */
  ATTENTION_PENALTY: 1.6,
  BALL_WEIGHT_BASE: 0.25,
  BALL_WEIGHT_THIRD: 0.25,    // the ball is in her third
  BALL_WEIGHT_PRESSER: 0.20,  // she is the nearest defender to the carrier
  BALL_WEIGHT_FRONT: 0.10,    // denyFront tier 3 keeps her player in view
  BALL_WEIGHT_LAPSE: 0.75,    // the ball_watch lapse, as an attention bias
  /* Opponent model and standoff. */
  BEATEN_SEP: 3.40,           // m, separation at which she counts as beaten
  LEARN_RATE: 0.18,           // fraction of the lesson taken, before attention
  /* Per tick, toward the floor. Must be small: decay runs every tick a side is
     defending, roughly 12,000 of them, against perhaps 20 beatings. Set at
     0.0008 it swamped the learning completely — a defender facing an attacker
     of speed 17 and drive 18 ended the match believing she was 6.3 and 3.4. */
  THREAT_DECAY: 0.00012,
  THREAT_FLOOR: 3.0,          // what she settles on for a girl who never goes past
  THREAT_SPEED: 0.55,         // weight on how quick she is
  THREAT_DRIVE: 0.45,         // weight on how sharply she turns
  /* Metres at maximum believed threat and maximum caution. At 5.5 the shape was
     right and the magnitude was not: a poor marker facing a quick, deceptive
     attacker stood 1.89m off ON TOP of her base gap, which is not marking. */
  /* Set against the conversion invariant, not against the shape. At 5.5 a poor
     marker stood 1.89m off on top of her base gap, which is not marking. At 2.5
     the shape was good and conversion fell to 27.3%, below the 28% floor: mean
     standoff of 0.27m across the court loosens marking enough to add shots from
     worse positions. 1.25 is what the invariant allows. The mechanism is
     correspondingly smaller and this is the first number to revisit if the
     standoff is ever wanted to bite harder. */
  STANDOFF_GAIN: 1.25,
  /* Handover. The whole cost of a switch, paid in perception and nowhere else.
     A well-drilled pair is through it in 0.35s, a poor one takes 0.70s, and
     for the duration neither is properly watching anybody. */
  HANDOVER_BASE: 0.35,
  HANDOVER_SPAN: 0.35,
  HANDOVER_LATENCY_MULT: 2.0,
  SWITCH_LOOKAHEAD: 0.5,      // s ahead she reads the exchange
};


/* How long between looks. Attention is uniform at this step, so the attention
   penalty term from the spec is not yet present; nor is the handover
   multiplier, which needs layer 3 to have handovers at all. */
/* Attention. She has one pair of eyes and two things worth looking at: her
   player, and the ball. The split decides how often each gets a look.

   This replaces the `ball_watch` lapse's bespoke code, which used to drag her
   target 40% of the way toward the ball — a positional fudge for what is really
   a perceptual failure. Ball-watching now means exactly what it says: she is
   looking at the ball, so she looks at her player less, so her belief about her
   player is older and worse. The consequence falls out of the perception model
   instead of being painted on top of it. */
function attentionOf(m, a, opp) {
  const P = PERCEPTION;
  let ball = P.BALL_WEIGHT_BASE;
  // The ball being in her own third is the thing that pulls eyes off a player.
  if (m.ball && thirdOf(m.ball.y) === thirdOf(a.y)) ball += P.BALL_WEIGHT_THIRD;
  // Nearest defender to whoever has it has to account for the ball.
  if (m.ballCarrier && !m.ballCarrier.isHome !== !a.isHome) {
    const side = a.isHome ? m.home : m.away;
    let nearest = null, best = Infinity;
    for (const d of side) {
      const dd = dist(d, m.ballCarrier);
      if (dd < best) { best = dd; nearest = d; }
    }
    if (nearest === a) ball += P.BALL_WEIGHT_PRESSER;
  }
  // Fronting at tier 3 is precisely the discipline of keeping her in view.
  if (tierOf(a, 'denyFront') >= 3) ball -= P.BALL_WEIGHT_FRONT;
  // The lapse. Not a nudge: this is what ball-watching IS.
  if (hasWeak(a, 'ball_watch')) ball = Math.max(ball, P.BALL_WEIGHT_LAPSE);
  ball = clamp(ball, 0, 0.9);
  return { ball, mark: 1 - ball };
}


/* How long between looks at her mark. Neglect is whatever attention is not on
   her, and it stretches the interval. */
function latencyOf(a, neglect = 0, handover = false) {
  const P = PERCEPTION;
  /* Only `marking` shortens the routine glance. `intercepting` deliberately
     does not: it already buys a better projection between glances and a sharper
     eye for the twitch that triggers an early one. Paying it a third time, for
     plain vigilance, would be paying one underlying quality three times over. */
  const base = P.LATENCY_BASE - (eff(a, 'marking') / 20) * P.LATENCY_MARK_SCALE;
  return base
    * (1 + neglect * P.ATTENTION_PENALTY)
    * (handover ? P.HANDOVER_LATENCY_MULT : 1)
    * (1 + a.fatigue * P.LATENCY_FATIGUE);
}


/* How well she extrapolates what she last saw. 0 means she believes her
   attacker froze the moment she looked away; 1 means she projects the observed
   velocity exactly and is beaten only by a genuine change of direction.

   Both inputs already exist and are already coachable, so anticipation becomes
   something a manager develops rather than a hidden constant. */
function anticipationOf(a) {
  const P = PERCEPTION;
  return clamp(P.ANTICIPATION_BASE
    + (eff(a, 'intercepting') / 20) * P.ANTICIPATION_READ
    + tierFactor(tierOf(a, 'denyFront')) * P.ANTICIPATION_FRONT, 0, 1);
}


/* A stable per-agent phase offset in seconds, so looks are staggered rather
   than synchronised. Derived from the player id by a fixed hash: deterministic,
   no rng, and identical every time a career is reloaded. */
function lookPhase(a) {
  if (a._lookPhase !== undefined) return a._lookPhase;
  const s = String(a.player.id);
  let h = 0;
  for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0;
  a._lookPhase = (Math.abs(h) % 1000) / 1000;      // 0..1
  return a._lookPhase;
}


/* Take a fresh look at `target` and store what she sees, including how the
   target was moving at that instant — which is what makes dead reckoning
   possible and what makes a change of direction deceive her.

   `next` is when this look goes stale. Carrying it on the observation rather
   than on the agent keeps the staggering honest: the FIRST look is taken now,
   at the true position, and only the timing of the SECOND look is offset by the
   agent's phase. An earlier version staggered by backdating `at` instead, which
   recorded "I saw her here, a fifth of a second ago" while storing where she
   was standing at that instant — so dead reckoning extrapolated forward from an
   already-current position and overshot by a whole latency window. Since
   beliefs re-initialise on every change of possession, that error was landing
   on a large share of all samples. */
function observe(a, target, clock, dueIn) {
  if (!a.belief) a.belief = new Map();
  a.belief.set(target.player.id, {
    x: target.x, y: target.y,
    vx: target.vx || 0, vy: target.vy || 0,
    at: clock,
    next: clock + dueIn,
  });
}


/* Where she currently thinks `target` is. Dead reckoning from the last look,
   scaled by anticipation. Returns the true position if she has never looked,
   which only happens on the tick an agent first appears. */
/* WHERE SHE THINKS SOMEBODY IS WHEN SHE HAS NEVER LOOKED AT THEM.

   This used to return the target's true position, which meant "no belief"
   evaluated to "perfect knowledge". Harmless for her own mark, because she has
   an observation of that girl within a tick or two of the match starting. Not
   harmless for anybody else, and a switch, a cover and a help decision all ask
   about players she is not marking, so all three were being answered
   perfectly. It is very likely the reason nothing has been able to find
   criterion 4's missing mechanism.

   What she actually has instead is a role prior. She does not know where the
   opposition keeper is, but she is not lost either: keepers stand in their
   circle, wings work their third, and a centre pass puts everybody on a
   marked spot. That is knowledge about the position rather than the player,
   and it is what the base shape already encodes.

   A prior is a stationary target where the truth jitters, so it can make a
   defender look steadier rather than worse. That is the right way round. An
   attacker beats a prior by being somewhere it does not predict, which is what
   a dummy is, or by moving fast enough that being predicted does not help,
   which is what pace is. Both of those are things the attacking model can
   already do. */
function rolePrior(m, target) {
  const attacking = m
    && m.possession === (target.isHome ? 'home' : 'away');
  const phase = !m ? 'defend'
    : m.phase === 'centre' ? 'centre'
    : attacking ? 'attack' : 'defend';
  return baseTarget(target.pos, phase, target.isHome);
}


const BELIEF_STATS = { reads: 0, priors: 0 };

/* Feeds, so the cost of a handover can be read where a coach would read it.
   Step 7 measured post-handover recovery and found it is a movement problem:
   once she knows roughly where the player is, a better fix cannot make her run
   faster. Separation three seconds later is therefore the wrong place to look
   for the cost of a bad handover. The cost is that the ball goes in while she
   is adrift, and that is a feed, not a distance. */
function noteFeed(m, ok, why) {
  if (!m.feedDiag || !m.flight || !m.flight.isFeed) return;
  const rec = m.flight.receiver;
  const mk = markerOf(m, rec);
  m.feedDiag.push({
    t0: m.clock - m.flight.t,        // when it was thrown
    t: m.clock,
    rec: rec.player.id,
    isHome: m.flight.thrower.isHome,
    sep: mk ? dist(rec, mk) : null,
    risk: m.flight.risk,
    ok, why,
  });
}


function believedPos(a, target, clock, k, m) {
  const obs = a.belief && a.belief.get(target.player.id);
  BELIEF_STATS.reads++;
  if (!obs) {
    BELIEF_STATS.priors++;
    const p = rolePrior(m, target);
    /* No age, because there is no observation to be stale. Consumers that
       want to know they are being handed a guess test `obs === null`. */
    return { x: p.x, y: p.y, age: 0, obs: null, prior: true };
  }
  const age = clock - obs.at;
  let x = obs.x + obs.vx * age * k;
  let y = obs.y + obs.vy * age * k;
  /* Dead reckoning has a shelf life. Past it she is not extrapolating any more,
     she is guessing, and the honest guess is the role prior. */
  const P = PERCEPTION;
  if (age > P.BELIEF_FADE_START) {
    const span = P.BELIEF_FADE_END - P.BELIEF_FADE_START;
    const w = clamp((age - P.BELIEF_FADE_START) / span, 0, 1);
    const pr = rolePrior(m, target);
    x = x * (1 - w) + pr.x * w;
    y = y * (1 - w) + pr.y * w;
  }
  return { x, y, age, obs };
}


/* ============================================================
   CORE MODEL v2, LAYER 3 — THE OPPONENT MODEL AND THE STANDOFF
   ============================================================

   A defender's marking distance is not a fixed property of how good she is. It
   is a judgement about this particular attacker, and it follows a shape that
   anyone who has watched age-group netball will recognise:

   - A beginner is not being dummied, because the attackers cannot dummy yet.
     Marking tight is simply correct, and she marks tight.
   - As attackers learn to dummy, marking tight stops working. The defender
     knows a dummy is coming but cannot pick when, so the right answer is to
     STAND OFF and buy herself reaction time — more so the faster the attacker.
   - An advanced defender reads the balance shift and knows when it is coming,
     so she can close the distance again and mark tight without being sold.

   The middle of that curve is the part v1 could not express at all, because
   `gap` was monotonic in `marking`: a better marker always stood closer.

   HOW SHE LEARNS. Not by staring. She learns when she is beaten, play by play,
   and how much she takes from each beating depends on whether she was watching
   her player at the time. A defender who was ball-watching when the girl went
   past her knows only that she was beaten; a defender who was watching knows
   that the girl dropped her shoulder and went the other way. So attention does
   not gather the model directly — it sets how much each beating teaches.

   She also learns the RIGHT thing. Beaten by a straight burst and she revises
   her estimate of how quick this girl is; beaten by a change of direction and
   she revises how sharply she turns. Two different lessons from two different
   beatings.

   THE PRIOR IS THE LEAGUE AVERAGE, not caution. Before she has learned
   anything she assumes an ordinary attacker, which means she is wrong in both
   directions: too tight against someone quick and deceptive, too loose against
   someone slow and honest. That is what makes paying attention worth something
   in both directions, rather than collapsing into "watch more, mark tighter".

   Memory does not survive the final whistle. Every game starts new. It does
   survive a substitution, because it is keyed on the match rather than the
   agent, so a defender who has a rest and comes back on has not forgotten the
   girl she spent a quarter marking. */

const OPP_PRIOR = 10;               // league-average attribute, 0-20 scale


function oppModelFor(m, a, opp) {
  if (!m.oppModel) m.oppModel = new Map();
  const key = `${a.player.id}|${opp.player.id}`;
  let rec = m.oppModel.get(key);
  if (!rec) {
    rec = { conf: 0, speed: OPP_PRIOR, drive: OPP_PRIOR, beaten: 0, free: false };
    m.oppModel.set(key, rec);
  }
  return rec;
}


/* Was she just beaten, and if so what by? Called once per tick per defender.
   Separation crossing the "she is free enough to receive" line is the event;
   the hysteresis flag makes one beating count once rather than every tick she
   spends behind. */
function updateOppModel(m, a, opp, rec, sep, turned) {
  const P = PERCEPTION;
  /* Not being beaten is evidence too. Without this she never unlearns a threat
     that is not there: she only ever revises the attribute that beat her, so a
     girl who cannot dummy leaves her `drive` estimate sitting at the league
     prior for the whole match, and the beginner end of the curve never marks
     tight. Estimates therefore decay toward a low floor, and what she ends up
     believing reflects the RATE at which this attacker actually beats her
     rather than the fact that she once did. */
  rec.speed += (P.THREAT_FLOOR - rec.speed) * P.THREAT_DECAY;
  rec.drive += (P.THREAT_FLOOR - rec.drive) * P.THREAT_DECAY;
  if (sep < P.BEATEN_SEP * 0.75) rec.free = false;
  if (rec.free || sep < P.BEATEN_SEP) return;
  rec.free = true;
  rec.beaten += 1;
  // How much of this did she actually take in? That is attention.
  const w = clamp((a.attention ? a.attention.mark : 0.6) * P.LEARN_RATE, 0, 1);
  rec.conf += (1 - rec.conf) * w;
  // Learn the characteristic that did the damage.
  const key = turned ? 'drive' : 'speed';
  const truth = attrOf(opp, turned ? 'driving' : 'speed');
  rec[key] += (truth - rec[key]) * w;
}


/* How far off her she wants to stand, on top of the base marking distance.

   `caution` is how blind she is to a dummy: the ratio of her own cue threshold
   to the worst possible one. A top reader is near zero and stands tight; a
   defender who cannot pick a dummy is near one and gives herself room. It is
   multiplied by what she believes this attacker can do to her, so nobody
   stands off an attacker who has never beaten anybody. */
function standoffOf(a, rec) {
  const P = PERCEPTION;
  /* Threat is superlinear in what she believes this girl can do. A quick,
     deceptive attacker is not twice the problem of one half as quick, she is
     several times it: the ground lost scales with speed, and the chance of
     being sold scales with how sharply she can change. Squaring is the simplest
     honest form of that. Measured linearly, the estimates for an honest and an
     ordinary attacker sat only 1.3x apart, which was not enough for the middle
     of the development curve to stand off more than the beginner end. */
  const threat = Math.pow(rec.speed / 20, 2) * P.THREAT_SPEED
    + Math.pow(rec.drive / 20, 2) * P.THREAT_DRIVE;
  const caution = clamp(cueThresholdOf(a) / P.CUE_BASE, 0, 1);
  return threat * caution * P.STANDOFF_GAIN;
}


/* DEFENSIVE MORPHOLOGY — what shape is she actually holding?

   Netball defence has two shapes, not one. Goal-side, between her player and
   the post, denies the shot and the drive. Ball-side, fronting, denies the
   feed. Which one is right depends on the moment, and adjudicating that from
   outside would mean inventing a rule and then measuring whether the engine
   agreed with it.

   So this records the thing that is wrong in ANY netball: being neither. A
   defender who is not between her player and the post, and not between her
   player and the ball, has been turned or caught square. Nobody coaches that.

   In shape means anywhere on the ARC between the two, not within a cone around
   either one. A defender shading part-way from goal-side toward the ball is
   doing the most ordinary thing in defence, and an earlier version of this
   measure that tested the two cones separately scored her as out of position
   for it — which made a fronting tier-3 defender look worse than a poor one,
   because the engine's own fronting blend puts her precisely in the gap
   between the cones. The failure being counted is being off that arc
   altogether: turned, or on the wrong side entirely.

   Sixty degrees of tolerance beyond each end of the arc, because goal-side is
   a zone rather than a line.

   Plain data, recorded only when a consumer has asked for it. Nothing in the
   engine reads it. */
function recordDefShape(m, a, opp) {
  const d = m.defShape;
  if (!d) return;
  const ox = a.x - opp.x, oy = a.y - opp.y;
  const om = Math.hypot(ox, oy);
  /* Close enough that there is no side to be on. A defender half a metre from
     her player is marking her, and which way the tiny offset happens to point
     is noise that flips tick to tick. Without this floor the measure punished
     tight marking: a sharp defender sits at 1.5m and spends real time inside
     it, so she scored WORSE for shape than a poor marker standing off. */
  if (om < 1.0) return;
  const post = opp.isHome ? HOME_POST : AWAY_POST;
  const gx = post.x - opp.x, gy = post.y - opp.y;
  const gm = Math.hypot(gx, gy) || 1;
  const bx = m.ball.x - opp.x, by = m.ball.y - opp.y;
  const bm = Math.hypot(bx, by) || 1;
  const gux = gx / gm, guy = gy / gm, bux = bx / bm, buy = by / bm;
  const oux = ox / om, ouy = oy / om;
  const goal = oux * gux + ouy * guy > 0.5;
  const ball = oux * bux + ouy * buy > 0.5;
  // The arc from goal-side round to ball-side, widened by the tolerance.
  let sx = gux + bux, sy = guy + buy;
  const sm = Math.hypot(sx, sy);
  let inArc;
  if (sm < 1e-6) {
    inArc = goal || ball;                      // the two are opposed; no arc
  } else {
    sx /= sm; sy /= sm;
    const halfArc = Math.acos(clamp(gux * bux + guy * buy, -1, 1)) / 2;
    inArc = Math.acos(clamp(oux * sx + ouy * sy, -1, 1)) <= halfArc + Math.PI / 3;
  }
  const row = d[a.pos] || (d[a.pos] = { n: 0, goal: 0, ball: 0, out: 0 });
  row.n += 1;
  if (goal) row.goal += 1;
  if (ball) row.ball += 1;
  if (!inArc) row.out += 1;
  d.total = (d.total || 0) + 1;
  d.outTotal = (d.outTotal || 0) + (inArc ? 0 : 1);
}


const REASSIGN_PERIOD = 0.6;    // s between reassignment evaluations

const SWITCH_MARGIN = 1.2;      // m each must gain, for hysteresis
/* How much MORE each must gain when the side has not drilled the plan. An
   unfamiliar pair does not refuse to switch out of stubbornness; they hesitate,
   because neither is sure the other has heard her, so it takes an obvious
   mismatch before anyone commits. At the bottom of the familiarity range that
   turns a 1.2m bar into 3.0m, which in practice means crossing attackers go
   unswapped and the side gets beaten behind. Familiarity spans 0.885 to 1.0, so
   the shortfall is normalised onto that span. */
const EXEC_SPAN = 0.115;   // the range familiarity spans, 0.885 to 1.0

/* WHAT DRILLING THE PLAN ACTUALLY BUYS, from step 12.

   The first attempt bound familiarity to the switch MARGIN: an unfamiliar pair
   needing a bigger mismatch before committing. Measured, it inverted the
   drilling signal, from +10.3 goals to minus 1.6, because a threshold for
   acting is only worth lowering if acting pays, and at the time it did not.

   This binds it to something that cannot cut both ways. A pair who have drilled
   together complete the trade faster; a pair who have not are slower, and a
   slow handover is bad in every situation there is. At the bottom of the
   familiarity range the swap takes 80% longer, which is most of a second with
   two attackers already crossing.

   `switching` says how well she knows the lesson. This says how much the two of
   them have rehearsed it together. Different things, and a side can be strong
   in one and weak in the other.

   ALSO WITHDRAWN, and kept for the same reason as `switchMargin` below.
   Measured, it did not invert the signal, it erased it: the drilling advantage
   went from +8.6 to MINUS 0.3. Handovers are simply too rare for an 80% longer
   swap to be worth anything across a match. Unhooked from `t(d)`; the function
   is unused. */
const HANDOVER_DRILL_DRAG = 0.8;
function handoverDrag(d) {
  const slack = clamp((1 - (d.exec ?? 1)) / EXEC_SPAN, 0, 1);
  return 1 + slack * HANDOVER_DRILL_DRAG;
}
const SWITCH_HESITATION = 1.5;
/* TRIED AT STEP 12 AND WITHDRAWN, kept because the result is the finding.

   The plan was to delete the global execution multiplier, which scaled every
   attribute of every player by up to 11.5%, and rebind familiarity here
   instead: an unfamiliar pair hesitates before trading players, because
   neither is sure the other has heard her, so it takes an obvious mismatch
   before anyone commits. That is what an undrilled side actually looks like,
   and layer 3 is where v2 put the decision.

   Measured, it inverted the drilling signal. `well-drilled beats undrilled`
   went from +10.3 to MINUS 1.6: the drilled side became the worse side, and
   conversion fell out of band to 26.7%.

   The reason is the confound the step 4 handover flagged and nobody has cleared.
   Switching more readily is only an advantage if switching pays, and
   `helpCover`'s cover ceiling currently cancels the handover mechanism the same
   concept controls. So familiarity cannot be bound to switching until those two
   jobs are separated. Item 4's two halves are not independent: the helpCover
   split has to come first, and this function is the evidence. */
function switchMargin(a) {
  const slack = clamp((1 - (a.exec ?? 1)) / EXEC_SPAN, 0, 1);
  return SWITCH_MARGIN * (1 + slack * SWITCH_HESITATION);
}

const SWITCH_CROSS_NEAR = 2.6;  // m apart the two attackers must be to be crossing

const SWITCH_CROSS_SPEED = 2.2; // m/s combined: they must be moving through it

const SWITCH_COOL = 4.0;        // s before a pair will reconsider a handover

const SWITCH_READ_TOL = 4.2;    // m of shortfall she will accept on a partner's call


function handoverActive(a, clock) {
  return a.handoverUntil !== undefined && clock < a.handoverUntil;
}


/* Who she is actually marking. Falls back to the positional pairing, which is
   both the initial assignment and the answer for anyone who has never
   switched. Zone defenders have no assignment and are handled by the caller. */
function assignedMark(m, a) {
  const side = a.isHome ? m.away : m.home;
  if (a.assignment !== undefined && a.assignment !== null) {
    const found = side.find((o) => o.player.id === a.assignment);
    if (found) return found;
  }
  return side.find((o) => o.pos === OPPOSITE[a.pos]);
}


/* The reverse: who is marking this attacker. Read off assignments rather than
   positions, so that after a switch the attacker sees the defender who is
   actually on her. Without this an attacker would keep reacting to a marker
   who had handed her over, which would make a successful switch invisible to
   the side it was executed against. */
function markerOf(m, attacker) {
  const side = attacker.isHome ? m.away : m.home;
  for (const d of side) if (d.assignment === attacker.player.id) return d;
  /* Nobody is assigned to her. That is not a missing answer, it is the answer a
     successful crossover produces, and returning undefined here made every
     freed attacker invisible to anything that asked who was marking her. Fall
     back to the nearest defender: whoever would have to deal with her. */
  let near = null, best = Infinity;
  for (const d of side) { const dd = dist(d, attacker); if (dd < best) { best = dd; near = d; } }
  return near;
}


/* Proposes and executes switches. Runs before perception, so a defender who
   has just been handed a new player spends this tick's look on the right one. */
function updateAssignments(m) {
  const clock = m.clock;
  for (const isHome of [true, false]) {
    const defending = (m.possession === 'home') !== isHome;
    if (!defending) continue;
    const side = isHome ? m.home : m.away;
    const style = tacticsFor(m, isHome).defenceStyle;

    // Everyone starts on her positional pairing.
    for (const a of side) {
      if (a.assignment === undefined || a.assignment === null) {
        const opp = (isHome ? m.away : m.home).find((o) => o.pos === OPPOSITE[a.pos]);
        if (opp) { a.assignment = opp.player.id; a.assignedAt = clock; }
      }
    }
    /* A zone marks a space, so it has nothing to hand over and never pays for
       one. It also never gains the awareness a handover buys. That is the
       correct trade and it is what the zone description has always claimed. */
    if (style === 'zone') continue;
    if (m.nextReassign !== undefined && clock < m.nextReassign) continue;

    /* A pair that has just handed over does not immediately reconsider it.
       Without this, every completed switch changed the assignments that the
       next evaluation read, which triggered further switches off the back of
       it: at a workable read tolerance the cascade reached forty-six a match.
       You switch, you live with it for a few seconds. */
    const eligible = side.filter((a) => tierOf(a, 'helpCover') >= 2
      && !handoverActive(a, clock)
      && !(a.switchCool !== undefined && clock < a.switchCool));
    for (let i = 0; i < eligible.length; i++) {
      for (let j = i + 1; j < eligible.length; j++) {
        const a = eligible[i], b = eligible[j];
        const ma = assignedMark(m, a), mb = assignedMark(m, b);
        if (!ma || !mb || ma === mb) continue;
        /* YOU HAND OVER WHEN YOUR PLAYERS CROSS, not whenever somebody else's
           player happens to be nearer. Without this gate, making the handover
           fallible fired it constantly all over the court: switches went from a
           handful a match to seventy-five, and one-on-one marking started
           leaking almost as badly as a zone because half of those handovers
           broke. A switch is a response to two attackers occupying the same
           piece of ground, so that is the precondition. */
        /* A crossover, not merely two attackers standing near each other. Both
           conditions matter: close enough to be in each other's ground, and
           actually moving through it. Proximity alone had circle defenders
           considering a handover every half-second for the whole time the
           shooters worked the same pocket, which is how a rare decision that
           sometimes goes wrong turned into a constant one that went wrong
           forty times a match. */
        if (dist(ma, mb) > SWITCH_CROSS_NEAR) continue;
        const crossSpeed = Math.hypot(ma.vx || 0, ma.vy || 0) + Math.hypot(mb.vx || 0, mb.vy || 0);
        if (crossSpeed < SWITCH_CROSS_SPEED) continue;
        /* Judged on where the attackers are GOING, not where they are.
           Measured on current positions, the condition fires only once a
           crossover has finished and the two are apart again — by which point
           the handover is pointless. During the crossing itself both defenders
           are near-equidistant from both attackers, so nobody gains the margin
           at the one moment it matters.

           Projecting through her own belief also puts the read where it
           belongs: a defender who anticipates well sees the exchange coming and
           switches into it, while one who does not is still watching the girl
           who has already gone past her. Reading a switch is a perception
           skill and this is where that shows up. */
        /* `pa` IS a's BELIEF ABOUT HER OWN MARK AND `pb` IS b's ABOUT HERS, and
           each defender then measures her own distance to both. Step 6 changed
           this so that each read both attackers through her own belief map,
           on the grounds that the paragraph below claims the disagreement
           comes from two defenders holding different beliefs. That cost four
           balance tests and was reverted, and the reasoning was wrong anyway:
           a defender has no belief about the girl she is NOT marking, and
           `believedPos` returns the TRUTH when it has no observation, so
           asking her for it hands her a free perfect fix on a player she has
           never looked at. Sharing what each knows about her own player is
           also a fair model of a pair who talk to each other.

           The truth fallback is the thing to fix first. Until it does
           something sensible when she has no observation at all, nothing built
           on beliefs about unmarked players can be trusted. See the step 6
           handover.

           SCALING THE LOOKAHEAD WITH `helpCover` WAS TRIED HERE AND IS WRONG.
           Criterion 4 wants the cost of a handover to fall with drilling, and
           step 6 measured that it does not: tier 2 and tier 3 both claw back
           exactly 0.60m in three seconds, so nothing in the model makes
           drilling help. The obvious candidate was that a drilled pair reads
           the exchange further ahead, so `H` was scaled to double at tier 3.

           It made it worse by a metre: separation three seconds after a
           handover went from 3.39m to 4.50m. The reason is that `H` cannot
           make the switch happen sooner. `SWITCH_CROSS_NEAR` already gates
           when it may fire at all, so a longer horizon does not bring the call
           forward — it only commits her to where the attacker WILL be, from
           where she is now, and she starts further behind.

           There is a geometric fact underneath that, and it kills a whole
           family of fixes: the deficit is smallest AT the crossing, when the
           two attackers are closest and therefore both defenders are near both
           of them. Any change that makes a pair switch earlier makes the gap
           they must cover bigger, not smaller. Whatever makes a drilled
           handover cheap, it is not calling it sooner. */
        /* EACH DEFENDER READS BOTH ATTACKERS THROUGH HER OWN BELIEF MAP.

           This was tried at step 6 and reverted, because `believedPos` returned
           the TRUTH when it had no observation and a defender has no
           observation of the girl she is not marking. Asking her therefore
           handed her a free perfect fix, and it cost four balance tests.

           Layer 2b removed that objection. She now holds a real belief about
           the other attacker if she is inside her tracked set, a stale one
           fading toward the role prior if she has dropped out of it, and the
           prior alone if she has never looked. So her read of a crossover is
           only as good as her attention was, which is the point.

           The previous form built `pa` from a's belief and `pb` from b's and
           handed both to both of them, so a's decision was taken partly through
           a belief she does not hold, and the disagreement the paragraph below
           depends on could not arise from where it says it does. It does now. */
        const H = PERCEPTION.SWITCH_LOOKAHEAD;
        const ka = anticipationOf(a), kb = anticipationOf(b);
        const aOnMine = believedPos(a, ma, clock + H, ka, m);
        const aOnHers = believedPos(a, mb, clock + H, ka, m);
        const bOnMine = believedPos(b, mb, clock + H, kb, m);
        const bOnHers = believedPos(b, ma, clock + H, kb, m);
        const gainA = dist(a, aOnMine) - dist(a, aOnHers);
        const gainB = dist(b, bOnMine) - dist(b, bOnHers);
        const aWants = gainA >= SWITCH_MARGIN;
        const bWants = gainB >= SWITCH_MARGIN;
        if (!aWants && !bWants) continue;

        /* A HANDOVER IS TWO DECISIONS THAT HAVE TO AGREE.

           Requiring both defenders to want the switch before executing it made
           the handover infallible, and therefore made every crossover HELP the
           defence: a pair only wanted it when both would end up closer, so the
           latency charge was a small tax on a guaranteed gain. Measured, a side
           that switched conceded less separation than one that could not switch
           at all, which is the opposite of what a crossover is for.

           Each defender now judges it for herself, from her own belief. When
           both read it the same way the handover is clean. When only one does,
           she goes anyway — she has committed — and her partner stays. That
           leaves two defenders on one shooter and nobody on the other, which is
           what a crossover is actually trying to produce and what every coach
           of an under-13 side has watched happen.

           `helpCover` is what stops it. At tier 3 she reads her partner's call
           and goes with her even when her own read said otherwise, so the pair
           agrees and copes. At tier 2 she backs her own judgement and the
           handover breaks. Below tier 2 she never switches at all, so the
           crossover simply works on her — three distinct behaviours out of one
           understanding key, which is what the key was always meant to mean.

           No random draw anywhere. The disagreement comes from the two
           defenders holding different beliefs about the same moment, which is
           what layer 2 already gives them for free. */
        /* Whether she goes with her partner's call is graded, not a tier gate.
           A hard `tier >= 3` test made every tier-2 pair break every handover,
           which put a well-drilled side's failure rate at 55% — far too high for
           a defence that is supposed to cope. She now backs the call when her
           own read was merely short of the margin rather than against it, and
           how short it can be is what `helpCover` buys her. */
        /* HOW MUCH SHE WILL BACK A PARTNER AGAINST HER OWN READ.

           Step 4 scaled this with `helpCover` to stop tier-2 pairs breaking
           every handover, and it worked. But it buys agreement by having her
           accept a WORSE read, so a drilled pair commits from further away:
           measured at step 7, tier 3 starts a handover 2.15m adrift against
           tier 2's 1.50m, and that swamps the fact that tier 3 inherits a
           fresher fix. It is why criterion 4's cost rose with tier.

           A drilled pair should agree because they read the same situation
           similarly, not because one of them lowers her standards. Layer 2b
           supplies that: better `intercepting` means a larger tracked set and
           fresher fixes on both attackers, so two good defenders now converge
           on the same answer by seeing it properly. `SWITCH_READ_FLAT` is how
           much of the tolerance is uniform rather than bought with tier, and
           the experiment is whether the clean rate survives on belief quality
           alone. */
        const readTol = (d) => {
          const f = PERCEPTION.SWITCH_READ_FLAT;
          /* `switching`, not `helpCover`: how far she will back a partner's
             call against her own read is a switching lesson. Step 12. */
          const t = tierFactor(tierOf(d, 'switching'));
          return SWITCH_READ_TOL * (f + (1 - f) * t);
        };
        const aGoes = aWants || (bWants && gainA >= SWITCH_MARGIN - readTol(a));
        const bGoes = bWants || (aWants && gainB >= SWITCH_MARGIN - readTol(b));
        if (!aGoes && !bGoes) continue;

        if (m.switchDiag) {
          m.switchDiag.push({
            t: clock, a: a.pos, b: b.pos,
            /* Which side. Without it every consumer of this diagnostic counts
               both defences and attributes the total to whichever one it was
               manipulating, which is what made a tier-0 side that never
               switches appear to switch ten times a match. */
            home: a.isHome,
            clean: aGoes && bGoes,
          });
        }
        if (aGoes) { a.assignment = mb.player.id; a.assignedAt = clock; }
        if (bGoes) { b.assignment = ma.player.id; b.assignedAt = clock; }
        /* How long the trade takes is a switching lesson too. Until step 12
           this read `helpCover`, so the same dial that decided whether she
           would leave her player also decided how fast the swap completed, and
           the cover ceiling cancelled the handover it controlled. */
        const t = (d) => PERCEPTION.HANDOVER_BASE
          + PERCEPTION.HANDOVER_SPAN * (1 - tierFactor(tierOf(d, 'switching')));
        /* Beliefs do not transfer. She has been watching somebody else, so she
           starts on her new player with no idea where she is, which is most of
           what makes the moment cost anything. */
        /* DOES HER PARTNER'S FIX COME WITH THE PLAYER?

           Step 4 deleted the belief outright, on the grounds that she starts on
           her new player with no idea where she is. That was the intent and the
           code could not express it, because an absent belief evaluated to the
           truth: the deletion handed her perfect knowledge at the one moment it
           mattered most. With the prior in place it hands her the base position
           of a GA instead, which is wrong in the other direction, because she
           was watching the crossing a tick ago.

           What separates a drilled pair from an undrilled one is that they
           talk. At `HANDOVER_TALK_TIER` and above she inherits her partner's
           observation, aged by how far short of fully drilled the pair is.
           Below it she gets nothing and falls to the prior. That is criterion
           4's missing mechanism sitting where it belongs: not in how fast she
           runs, and not in calling it sooner, but in whether anybody told her.

           Note it is her PARTNER's fix on the player she is taking, not her
           own. Inheriting her own would be inheriting nothing. */
        const inherit = (d, from, newMark) => {
          if (!d.belief) d.belief = new Map();
          const tier = tierOf(d, 'switching');
          if (tier < PERCEPTION.HANDOVER_TALK_TIER
              || !from.belief || !from.belief.has(newMark.player.id)) {
            d.belief.delete(newMark.player.id);
            return;
          }
          const src = from.belief.get(newMark.player.id);
          const stale = PERCEPTION.HANDOVER_TALK_STALE * (1 - tierFactor(tier));
          d.belief.set(newMark.player.id, { ...src, at: src.at - stale });
        };
        if (aGoes) { a.handoverUntil = clock + t(a); inherit(a, b, mb); }
        if (bGoes) { b.handoverUntil = clock + t(b); inherit(b, a, ma); }
        a.switchCool = clock + SWITCH_COOL;
        b.switchCool = clock + SWITCH_COOL;
      }
    }
  }
  if (m.nextReassign === undefined || clock >= m.nextReassign) {
    m.nextReassign = clock + REASSIGN_PERIOD;
  }
}


/* Once per tick, before anybody moves: everyone whose look is overdue takes a
   fresh one. Only marking beliefs exist at this step. The carrier's beliefs
   about her team-mates are step 6, and the ball is read directly, on the
   grounds that it is the one object on court everybody is already watching.

   CUE DETECTION — the third stage of defensive skill.

   A routine look on a fixed clock models a beginner and an intermediate
   defender well enough. It does not model a good one. A good defender is not
   simply refreshing faster: she is reading the attacker's body, and she picks
   up the balance shift, the drop of the shoulder, the plant, at the moment it
   happens rather than at her next scheduled glance.

   So a look is also triggered out of schedule when the mark's velocity has
   diverged from the velocity the defender believes she has, by more than the
   defender can fail to notice. Velocity rather than position on purpose: a
   change of direction shows in the body before it shows in the gap, and a
   defender who has to wait for the gap to open has already been beaten.

   This is a signal-detection model, not omniscience. The world generates a cue
   whose strength is the size of the change; her threshold decides whether she
   registers it. A top reader picks up a change of about half a metre per
   second. A poor one needs the attacker to have committed completely, and
   mostly waits for her next look regardless.

   It matters because without it, anticipation is a pure liability. Extrapolating
   well means committing hard to a false read, so the better a defender predicts,
   the harder a dummy sells her — which is true of a real intermediate player and
   false of a real advanced one. Cue detection is what lets reading the game cut
   both ways, and is why an advanced defender can afford to mark close again. */
function cueThresholdOf(a) {
  const P = PERCEPTION;
  return Math.max(0.15, P.CUE_BASE
    - (eff(a, 'intercepting') / 20) * P.CUE_READ
    - tierFactor(tierOf(a, 'denyFront')) * P.CUE_FRONT);
}


/* How many players she can hold at once. */
function trackCapacityOf(a) {
  const P = PERCEPTION;
  const f = eff(a, 'intercepting') / 20;
  return Math.round(P.TRACK_MIN + f * (P.TRACK_MAX - P.TRACK_MIN));
}


/* Who she is tracking, in priority order, capped at her capacity.

   Deliberately not a field-of-vision cone. A cone needs a facing direction the
   model does not carry, occlusion tests nobody will be able to debug, and it
   would still get the answer this ordering gets for free: her own mark first
   because that is her job, the ball second because everyone watches the ball,
   then whoever is nearest to her or to the ball because that is what draws the
   eye. The opposition keeper never ranks for a circle defender, so she fades
   to her prior — which is the right answer arrived at by ordering rather than
   by a special case. */
function trackedSet(m, a) {
  const foes = a.isHome ? m.away : m.home;
  const mark = assignedMark(m, a);
  const cap = trackCapacityOf(a);
  const ranked = [];
  for (const o of foes) {
    if (o === mark) continue;
    let score = dist(a, o);
    if (m.ballCarrier === o) score -= 12;          // everyone watches the ball
    else score -= Math.max(0, 6 - dist(o, m.ball)) * 0.8;
    ranked.push({ o, score });
  }
  ranked.sort((p, q) => p.score - q.score);
  const out = mark ? [mark] : [];
  for (let i = 0; i < ranked.length && out.length < cap; i++) out.push(ranked[i].o);
  return out;
}


function refreshBeliefs(m) {
  const clock = m.clock;
  for (const a of [...m.home, ...m.away]) {
    const attacking = (m.possession === 'home') === a.isHome;
    if (attacking) continue;
    const opp = assignedMark(m, a);

    /* THE REST OF THE TRACKED SET, on a slower clock and without cue detection.
       She is glancing at them, not reading their hips: an out-of-schedule look
       is something she takes on the girl she is responsible for. Done before
       her mark so that the mark's own look below overwrites anything here. */
    if (a.belief) {
      const tracked = trackedSet(m, a);
      const keep = new Set(tracked.map((t) => t.player.id));
      for (const t of tracked) {
        if (t === opp) continue;
        const ob = a.belief.get(t.player.id);
        if (!ob || clock >= ob.next) observe(a, t, clock, PERCEPTION.TRACK_IDLE_LOOK);
      }
      /* Anybody who has dropped out of the set keeps her last fix and lets it
         go stale, which the fade then walks back to the prior. Nothing is
         deleted, because forgetting is gradual. */
      void keep;
    }

    if (!opp) continue;
    const obs = a.belief && a.belief.get(opp.player.id);
    a.attention = attentionOf(m, a, opp);
    /* Did this girl just beat her, and by what? Recorded before the look, so
       the attention that gates the lesson is the attention she was paying while
       it happened rather than the look she takes because of it. */
    const rec = oppModelFor(m, a, opp);
    const ovx = opp.vx || 0, ovy = opp.vy || 0;
    const ospd = Math.hypot(ovx, ovy);
    const prev = a._lastOppHead;
    const turned = !!(prev && ospd > 1.0 && prev.spd > 0.8
      && (ovx * prev.hx + ovy * prev.hy) / ospd < 0);
    if (ospd > 0.01) a._lastOppHead = { hx: ovx / ospd, hy: ovy / ospd, spd: ospd };
    updateOppModel(m, a, opp, rec, dist(a, opp), turned);
    if (m.phase !== 'centre') recordDefShape(m, a, opp);
    const lat = latencyOf(a, a.attention.ball, handoverActive(a, clock));
    if (!obs) { observe(a, opp, clock, lat * lookPhase(a)); continue; }
    if (clock >= obs.next) { observe(a, opp, clock, lat); continue; }
    // Out-of-schedule look: she has noticed the attacker do something.
    const dvx = (opp.vx || 0) - obs.vx, dvy = (opp.vy || 0) - obs.vy;
    if (Math.hypot(dvx, dvy) > cueThresholdOf(a)) observe(a, opp, clock, lat);
  }
}


/* A restart is a reset of knowledge as well as of position, and it is the one
   moment in a match when everybody genuinely can see everybody. Both sides are
   stationary, in formation, waiting on a whistle.

   This used to clear the map, which was right about the stale look and wrong
   about what replaced it: an empty map meant the old no-observation branch
   handed her the truth all game, and now means it hands her a prior. Neither
   is what a player has at a centre pass. She has looked at the lot.

   So every belief is written fresh, with the looks staggered by `lookPhase` so
   fourteen players do not come off the same clock. From there they decay: the
   tracked set gets refreshed and the rest fades to the prior, which is the
   shape of losing track of people rather than starting blind. */
function clearBeliefs(a, m) {
  if (!a.belief) a.belief = new Map();
  a.belief.clear();
  if (!m) return;
  const foes = a.isHome ? m.away : m.home;
  const lat = PERCEPTION.TRACK_IDLE_LOOK;
  for (const o of foes) observe(a, o, m.clock, lat * (0.5 + lookPhase(a)));
}


/* ============================================================
   CORE MODEL v2, LAYER 1 — KINEMATICS
   ============================================================

   v1 was a position servo: a player's target was recomputed every tick and she
   travelled straight at it, capped only by top speed, with no velocity state.
   She could reverse from full speed to full speed in one 0.1s tick for free.
   That is why no movement-based deception was expressible: a marker with equal
   speed, zero latency and no inertia cannot be beaten by moving.

   Players now carry live velocity and are limited in how fast they may change
   it. Everything above this layer still sets a *target*, which is layer 5's
   `intent` under another name; this layer decides how the body follows it.

   WHY THE NUMBERS ARE WHAT THEY ARE. `aMax` is the price of being wrong about
   where somebody is going, and it is the single most balance-sensitive constant
   in the model. Too low and nobody can mark anybody; too high and the servo is
   back. The range is derived from youth netball sprint data rather than picked:
   English regional academy under-15s run 5m from a standing start in about
   1.15s, and in 303 netballers aged 12.0-15.9 age had no measurable effect on
   sprint or change-of-direction speed, so under-15 figures are a fair proxy for
   under-13. Fitting a standard exponential velocity curve to that 5m time gives
   a mean acceleration near 9 m/s^2 over the first half-second and near 6 over
   the first second. Those are *test* conditions though: anticipated, straight,
   from a set position, by a selected player. A club under-13 in a game is
   moving unanticipated, often from a shuffle, usually watching the ball, in
   traffic. 4.5-7.5 is that test range discounted for the difference.

   Braking is dearer than accelerating in the literature and cheaper in the
   legs: high-intensity decelerations outnumber accelerations in most team
   sports, with match deceleration loads reported around 38% above acceleration
   loads. Hence `dMax > aMax`. But the multiplier has to be capped: 1.5x on top
   of an 8.5 ceiling implies 12.75 m/s^2, which is 1.3g of horizontal braking,
   above what elite adults sustain and far beyond a twelve-year-old. Capped at
   9.0, the sharpest girl on court brakes hard and nobody brakes impossibly.

   What this buys, per the arithmetic in the spec: a full 180 degree turn at
   4 m/s takes 1.52s for the bluntest mover and 0.98s for the sharpest. Half a
   second of difference, which at that speed is a bit over two metres of
   daylight. Measured mean speed in the match is about 1.9 m/s, so most turns
   happen in the cheaper part of that range. */

const A_MAX_BASE = 4.5;             // m/s^2 at driving 0

const A_MAX_SPAN = 3.0;             // + this much at driving 20

const D_MAX_MULT = 1.4;             // braking is dearer than accelerating

const D_MAX_CAP = 9.0;              // m/s^2; above this is not a U13's legs


/* Top speed. Unchanged from v1, and still read through `eff` so that fatigue,
   being played out of position, mood and execution all blunt it exactly as
   before. */
function vMaxOf(a) {
  return 2.6 + (eff(a, 'speed') / 20) * 3.4;      // 2.6-6.0 m/s
}


/* How hard she can change what her feet are doing. `driving` was previously
   read only for attacking movement; this gives it a second, universal meaning,
   and because it goes through `eff` it is in the "legs" fatigue group and so
   fades at the same rate as speed. A tired girl loses her first step. */
function aMaxOf(a) {
  return A_MAX_BASE + (eff(a, 'driving') / 20) * A_MAX_SPAN;   // 4.5-7.5 m/s^2
}


function dMaxOf(a) {
  return Math.min(aMaxOf(a) * D_MAX_MULT, D_MAX_CAP);
}


/* ============================================================
   CORE MODEL v2, LAYER 4 — OCCUPANCY
   ============================================================

   Until now a player was a point. Two girls could stand on the same square
   centimetre, and a defender following her attacker through a crowd went
   through everybody in it at full speed. That is the reason step 4 could not
   reach the second acceptance criterion: a weak defence does not switch, so it
   simply follows its players through a crossover, and following through
   traffic was free. The crossover had nothing to charge it.

   Bodies now have extent, and it costs two things.

   REPULSION stops co-location. Within two body radii the desired velocity
   picks up a term pushing away from whoever is there, scaling to a fraction of
   top speed at contact. It is added to the desire, not to the position, so it
   is paid for through the same acceleration limit as everything else in layer
   1: being shoved off a spot takes time, exactly as arriving at one does.

   DEFLECTION is the expensive one and it is what makes a screen a screen. If
   the straight line to where she is going passes close to somebody, she turns
   to go round rather than driving into them. She keeps her speed and loses her
   line — which is the honest cost, because the metres are lost to the distance
   she now has to run, not to a penalty applied to her legs.

   WHY THE CROSSOVER NOW COSTS THE DEFENCE AND NOT THE ATTACK. Two shooters
   exchanging stations pass either side of the post at `CIRCLE_ROT_PASS` apart,
   on paths chosen to miss each other. Their markers are goal-side of each, so
   the two defenders converge on the narrower point between the shooters and
   the post: the defence collapses into one square metre while the attack goes
   round the outside of it. Nobody wrote that. It falls out of standing
   goal-side, which the defence has been doing since v1.

   A defence that switches never enters the traffic at all, because after a
   clean handover each defender picks up the shooter coming toward her and
   stays on her own side of the post. That is the whole shape of criterion 2 in
   one mechanism, and it is why occupancy had to come before any more tuning.

   THE THREE-FOOT RULE IS NOT THIS. A defender inside `MARK_DIST` of the
   carrier is penalised by the rules code and always has been. Occupancy is a
   physical model and obstruction is a law; they are kept apart deliberately,
   and the numbers below are close enough to each other that it is worth saying
   so twice. */

const BODY_R = 0.42;                // m. Half a shoulder width, per the spec.

const BODY_PUSH = 0.60;             // of vMax, at contact

const BODY_CLEAR = BODY_R * 1.8;    // m of lane she needs to pass somebody

/* How far ahead she steers round a body. Not in the spec, and it has to exist:
   without a horizon she deflects around a girl fifteen metres away who will
   have moved long before she arrives, and the whole side of the court bends.
   2.6m is about three quarters of a second at the measured mean match speed of
   1.9 m/s, and roughly half a second at a run. */
const BODY_SEE = 2.6;


/* The frozen arrangement, same pattern as the threat pre-pass: everyone's
   position as it was before anybody moved. Without it the result depends on
   the order of the movement loop — the first agent integrated would dodge
   thirteen stationary bodies and the last would dodge thirteen that had
   already got out of her way. Module-level and reused so the hot loop does not
   allocate, and off the match object so it is not posted to the UI thread. */
/* Switchable, so that everything claimed for occupancy below is measured
   against the same engine with it off rather than against the step 4 numbers
   in the previous handover. Not a game setting; the probes turn it off. */
const OCCUPANCY = { on: true };


let CROWD = [];

function freezeCrowd(all) {
  if (CROWD.length !== all.length) CROWD = all.map(() => ({ a: null, x: 0, y: 0 }));
  for (let i = 0; i < all.length; i++) {
    const c = CROWD[i], a = all[i];
    c.a = a; c.x = a.x; c.y = a.y;
  }
  return CROWD;
}


/* Bend the desired velocity around the bodies in the way. Returns nothing and
   writes through `OCC`, which is a scratch pair rather than a fresh object
   because this runs fourteen times a tick for the length of a match. */
const OCC = { x: 0, y: 0 };

function occupancySteer(a, wantX, wantY, dTarget, crowd, vMax) {
  OCC.x = wantX; OCC.y = wantY;
  /* Left on the agent for the probes and, eventually, for the coaching
     overlay: the manager who wants to know why her GD was late has a better
     answer than "she is slow" if the engine can say she was going round
     somebody. */
  a.occDeflect = 0; a.occPush = 0; a.occBlocker = null;
  if (!crowd) return;
  const speed = Math.hypot(wantX, wantY);
  const dirX = speed > 1e-6 ? wantX / speed : 0;
  const dirY = speed > 1e-6 ? wantY / speed : 0;
  /* Only what lies between her and where she is going. A speed-based horizon
     was tried instead, on the argument that what you must avoid depends on how
     fast you are travelling; measured, it deflected a quarter to a half of all
     defender-ticks, broke `attackStyle changes attacking behaviour` outright
     and put `defenceStyle` daylight back where step 4 left it. The narrower
     rule is the one that measures, and the reason is in the handover: this
     layer is only as far-sighted as the intent layer above it. */
  const horizon = Math.min(BODY_SEE, dTarget);

  let pushX = 0, pushY = 0;
  let blocked = null, bestAlong = Infinity, bestPerp = 0, bestCross = 0;

  for (let i = 0; i < crowd.length; i++) {
    const o = crowd[i];
    if (o.a === a) continue;
    const rx = o.x - a.x, ry = o.y - a.y;
    const d2 = rx * rx + ry * ry;
    if (d2 > BODY_SEE * BODY_SEE) continue;
    const d = Math.sqrt(d2);

    // Repulsion: only inside two body radii, and hardest at contact.
    if (d < 2 * BODY_R) {
      const overlap = 1 - d / (2 * BODY_R);
      const mag = d > 1e-6 ? d : 1e-6;
      pushX -= (rx / mag) * overlap;
      pushY -= (ry / mag) * overlap;
    }

    // Deflection: the nearest body standing in the lane she wants to run down.
    if (speed > 1e-6) {
      const along = rx * dirX + ry * dirY;
      if (along <= 0 || along >= horizon || along >= bestAlong) continue;
      const cross = dirX * ry - dirY * rx;   // signed perpendicular offset
      if (Math.abs(cross) >= BODY_CLEAR) continue;
      blocked = o.a; bestAlong = along; bestPerp = Math.abs(cross); bestCross = cross;
    }
  }

  if (blocked) {
    /* Which way round. Normally the side she is already passing on, so she
       carries on round rather than cutting back across the body. Dead ahead
       there is no such side and she needs a tiebreak or she walks straight
       into her: hers is her handedness, which at least makes the same girl
       consistent instead of leaving it to a floating point sign. */
    const side = bestCross > 0 ? -1 : bestCross < 0 ? 1 : handSign(a.player);
    const w = (1 - bestPerp / BODY_CLEAR) * (1 - bestAlong / BODY_SEE);
    a.occDeflect = w; a.occBlocker = blocked;
    OCC.x += -dirY * side * speed * w;
    OCC.y += dirX * side * speed * w;
    // Turning her is the point; slowing her down is not. Hold the speed she
    // asked for and let the extra distance be the cost.
    const nm = Math.hypot(OCC.x, OCC.y);
    if (nm > 1e-6) { OCC.x = (OCC.x / nm) * speed; OCC.y = (OCC.y / nm) * speed; }
  }

  if (pushX !== 0 || pushY !== 0) {
    const pm = Math.hypot(pushX, pushY);
    // Three bodies do not shove three times as hard as one.
    const strength = Math.min(pm, 1);
    a.occPush = strength;
    OCC.x += (pushX / pm) * vMax * BODY_PUSH * strength;
    OCC.y += (pushY / pm) * vMax * BODY_PUSH * strength;
    const nm = Math.hypot(OCC.x, OCC.y);
    if (nm > vMax) { OCC.x = (OCC.x / nm) * vMax; OCC.y = (OCC.y / nm) * vMax; }
  }
}


/* Integrate one agent for one tick toward `tgt`.
 
   Arrival. The desired speed tapers inside the distance she would need to stop
   from full speed, so she decelerates into a target instead of through it. v1
   got this for free by clamping the step to the remaining distance; with
   velocity state that clamp would freeze a moving player the instant she came
   near her target, so it has to be a speed taper instead. Without it every
   agent orbits her own target for ever.

   Braking versus accelerating. The rate cap depends on whether this change
   reduces her speed *along her current heading*. That single test produces the
   right two-phase behaviour dynamically without needing to special-case a
   reversal: turning back on herself is charged the cheap braking rate while her
   velocity falls through zero, then the dear acceleration rate as she builds it
   up the other way. From a standing start there is no heading, so it is
   acceleration, which is correct.

   Returns the distance actually travelled, for fatigue. */
function integrateAgent(a, tgt, lo, hi, urgency = 1, crowd = null) {
  const dx = tgt.x - a.x, dy = tgt.y - a.y;
  const d = Math.hypot(dx, dy);
  const vMax = vMaxOf(a) * urgency;
  const aMax = aMaxOf(a);
  const dMax = dMaxOf(a);

  // Desired velocity: full pelt at the target, tapering to nothing on arrival.
  let wantX = 0, wantY = 0;
  if (d > 1e-6) {
    const slowR = (vMax * vMax) / (2 * dMax);     // stopping distance from vMax
    const speedWanted = vMax * (slowR > 1e-6 ? clamp(d / slowR, 0, 1) : 1);
    wantX = (dx / d) * speedWanted;
    wantY = (dy / d) * speedWanted;
  }

  /* LAYER 4. Bodies bend the desire, never the position. Everything below —
     the acceleration cap, the braking test, the legal clamps — then applies
     unchanged, so being shoved or having to go round somebody is charged at
     the same rate as any other change of mind. */
  if (crowd) {
    occupancySteer(a, wantX, wantY, d, crowd, vMax);
    wantX = OCC.x; wantY = OCC.y;
  }

  const vx = a.vx || 0, vy = a.vy || 0;
  const spd = Math.hypot(vx, vy);
  // Is this a slowing? Compare her speed now against the component of the
  // desired velocity along the way she is currently going.
  let slowing = false;
  if (spd > 1e-6) {
    const along = (wantX * vx + wantY * vy) / spd;
    slowing = along < spd;
  }
  const cap = (slowing ? dMax : aMax) * TICK;

  let ddx = wantX - vx, ddy = wantY - vy;
  const dmag = Math.hypot(ddx, ddy);
  if (dmag > cap) { ddx = (ddx / dmag) * cap; ddy = (ddy / dmag) * cap; }
  a.vx = vx + ddx;
  a.vy = vy + ddy;

  const beforeX = a.x, beforeY = a.y;
  a.x += a.vx * TICK;
  a.y += a.vy * TICK;

  // Hard safety clamps: a player may never finish a tick in illegal territory.
  // Each clamp must also kill the velocity component that drove her into it,
  // or she presses against the line, banks velocity she cannot spend, and
  // springs off it the moment her target moves.
  const cy = clamp(a.y, lo + 0.35, hi - 0.35);
  if (cy !== a.y) { a.y = cy; a.vy = 0; }
  const cx = clamp(a.x, 0.45, COURT_W - 0.45);
  if (cx !== a.x) { a.x = cx; a.vx = 0; }
  const aPost = a.isHome ? HOME_POST : AWAY_POST;
  const dPost = a.isHome ? AWAY_POST : HOME_POST;
  for (const [post, allowed] of [[aPost, POSITIONS[a.pos].attackCircle], [dPost, POSITIONS[a.pos].defCircle]]) {
    if (allowed || dist(a, post) >= CIRCLE_R + 0.15) continue;
    const ox = a.x - post.x, oy = a.y - post.y;
    const om = Math.hypot(ox, oy) || 1;
    a.x = clamp(post.x + (ox / om) * (CIRCLE_R + 0.2), 0.45, COURT_W - 0.45);
    a.y = clamp(post.y + (oy / om) * (CIRCLE_R + 0.2), lo + 0.35, hi - 0.35);
    // Remove the inward radial component; she may still run around the arc.
    const nx = ox / om, ny = oy / om;
    const radial = a.vx * nx + a.vy * ny;
    if (radial < 0) { a.vx -= radial * nx; a.vy -= radial * ny; }
  }
  return Math.hypot(a.x - beforeX, a.y - beforeY);
}


/* A hard event: she has stopped, or been put somewhere by the rules. Velocity
   must not survive it. Without this a player carries her pre-goal momentum
   into the centre-pass formation and slingshots off the centre circle, and a
   girl who has just caught the ball resumes her old run when she releases it. */
function haltAgent(a) { a.vx = 0; a.vy = 0; }


/* ---------- Movement ---------- */
function stepMovement(m) {
  /* Perception runs first, for everybody, before anybody moves. Doing it inside
     the movement step rather than in `tick` keeps the ordering visible: look,
     then decide, then move. Every belief consumed below was formed at or before
     this instant, never after. */
  updateCircleRotation(m);
  updateAssignments(m);
  refreshBeliefs(m);
  const all = [...m.home, ...m.away];
  /* Layer 4. Frozen before a single agent moves, for the same reason the threat
     pre-pass is: every body is in one place for everyone who has to get round
     it. */
  const crowd = OCCUPANCY.on ? freezeCrowd(all) : null;
  const attackingHome = m.possession === 'home';

  // Positions are fixed roles for the lifetime of this set of agents. Indexing
  // them once avoids repeated seven-player scans throughout this hot loop.
  const homeByPos = new Map(m.home.map((a) => [a.pos, a]));
  const awayByPos = new Map(m.away.map((a) => [a.pos, a]));
  const oppositionByPos = (isHome) => isHome ? awayByPos : homeByPos;
  const markerInFrame = (a) => markerOf(m, a);

  // Cover pre-pass. Work out, for every defender, whether she is leaving her
  // own mark to cover a bigger threat — BEFORE anyone computes their target,
  // so the scramble below reads a consistent picture rather than depending on
  // loop order. This is pure assessment; it moves no one. It is the mechanism
  // that lets an overload work: if a defender is pulled off her mark, the
  // freed attacker becomes the biggest loose threat in a team-mate's area, and
  // that team-mate — if drilled enough — scrambles onto her. If nobody is
  // drilled enough, the gap simply stays open. Emergent both ways.
  if (m.phase !== 'centre') {
    const attackers = attackingHome ? m.home : m.away;
    const defenders = attackingHome ? m.away : m.home;
    const defenderByPos = attackingHome ? awayByPos : homeByPos;
    const attackerByPos = attackingHome ? homeByPos : awayByPos;
    const source = m.ballCarrier || m.ball;

    // Every defender assesses the same frozen arrangement before movement. The
    // old loop recalculated each attacker's goal danger, freedom and feedability
    // once per nearby defender. Calculate it once instead; this is behaviourally
    // identical because no agent moves during this assessment pass.
    const threatByAttacker = new Map();
    for (const attacker of attackers) {
      threatByAttacker.set(attacker, threatLevel(m, attacker, defenderByPos, source));
    }

    for (const a of all) {
      a.coveringOff = null;
      const defending = a.isHome !== attackingHome;
      if (!defending) continue;
      if (tacticsFor(m, a.isHome).defenceStyle === 'zone') continue;
      if (tierOf(a, 'helpCover') < 2) continue;
      const opp = attackerByPos.get(OPPOSITE[a.pos]);
      if (!opp) continue;
      const mineThreat = threatByAttacker.get(opp);
      let best = null, bestT = Math.max(mineThreat, 0.15) + 0.25; // clear-threat bar + hysteresis
      for (const att of attackers) {
        if (att === opp || dist(a, att) > 6.5) continue;
        const t = threatByAttacker.get(att);
        if (t > bestT) { bestT = t; best = att; }
      }
      if (best) {
        a.coverTarget = best;
        a.coverUrgency = clamp(bestT - mineThreat, 0, 1);
      } else {
        a.coverTarget = null;
      }
    }
  }

  for (const a of all) {
    const attacking = a.isHome === attackingHome;
    const phase = m.phase === 'centre' ? 'centre' : attacking ? 'attack' : 'defend';
    let tgt = baseTarget(a.pos, phase, a.isHome);

    // While a shot is in the air, everyone in the circle contests the rebound.
    // Defenders box out goal-side; attackers crash toward the post.
    if (m.shotFlight) {
      const sf = m.shotFlight;
      const post = sf.shooter.isHome ? HOME_POST : AWAY_POST;
      const canContest = (a.isHome === sf.shooter.isHome)
        ? POSITIONS[a.pos].attackCircle
        : POSITIONS[a.pos].defCircle;
      if (canContest && dist(a, post) < CIRCLE_R + 2.5) {
        const eager = 0.4 + (eff(a, 'rebounding') / 20) * 0.6;
        // Aim just short of the post, where most rebounds fall
        const bx = post.x + (a.x - post.x) * (1 - eager) * 0.55;
        const by = post.y + (a.y - post.y) * (1 - eager) * 0.55;
        const [rlo, rhi] = legalRange(a.pos, a.isHome);
        a.target = { x: clamp(bx, 0.5, COURT_W - 0.5), y: clamp(by, rlo + 0.4, rhi - 0.4) };
        /* Crashing for a rebound obeys the same physics as everything else.
           In v1 this branch had its own integration and `continue`d past the
           main one, so a player contesting a rebound reverted to servo movement
           inside the shooting circle: the one patch of court where contested
           movement matters most. */
        integrateAgent(a, a.target, rlo, rhi, 1, crowd);
        continue;
      }
    }

    if (attacking && m.phase !== 'centre') {
      // Attacking movement: lead into space, or hold in circle
      const carrier = m.ballCarrier;
      const ballPt = m.ball;

      if (carrier === a) {
        // Carrier is pivoting — barely moves
        tgt = { x: a.x, y: a.y };
      } else {
        const marker = markerInFrame(a);
        // Both sides follow their own chosen channel, and a side that has
        // not drilled the plan drifts off it.
        const sideT = tacticsFor(m, a.isHome);
        const rawShift = sideT.attackSide === 'left' ? -1.8 : sideT.attackSide === 'right' ? 1.8 : 0;
        const shift = rawShift * (a.exec ?? 1);
        // H1. Channelling loads one flank harder than the plain attacking
        // channel does, and leaves the far-side shooter out wide as the swing.
        tgt = { ...tgt, x: clamp(tgt.x + shift + channelShift(m, a), 0.8, COURT_W - 0.8) };

        // Lead: move toward open space away from marker, biased toward ball
        if (marker) {
          const away = { x: a.x - marker.x, y: a.y - marker.y };
          const mag = Math.hypot(away.x, away.y) || 1;
          const leadQual = eff(a, 'leading') / 20;

          if (hasWeak(a, 'ball_lead')) {
            // Runs AT the ball rather than into space — reduces separation
            tgt = {
              x: a.x + (ballPt.x - a.x) * 0.35,
              y: a.y + (ballPt.y - a.y) * 0.35,
            };
          } else {
            // (a) skill sets how far and fast she can go;
            // (b) understanding sets whether she goes to the right place.
            const uLead = uf(a, 'leadTiming');
            const uSpace = uf(a, 'spacing');
            const leadDist = 1.6 + leadQual * 2.4 + uLead * 1.0;
            // A lead is not simply "run away from my marker" — that pushes
            // players into corners. Blend the escape direction with the
            // direction of the attacking goal so leads open a passing lane.
            const post = a.isHome ? HOME_POST : AWAY_POST;
            const gx = post.x - a.x, gy = post.y - a.y;
            const gmag = Math.hypot(gx, gy) || 1;
            const escX = away.x / mag, escY = away.y / mag;
            const goalX = gx / gmag, goalY = gy / gmag;
            // Better leaders weight the escape more; weaker ones just drift upfield
            const w = 0.45 + leadQual * 0.25;
            let lx = escX * w + goalX * (1 - w);
            let ly = escY * w + goalY * (1 - w);

            // Tier 2+ spacing: hold width rather than collapsing into the middle
            if (tierOf(a, 'spacing') >= 2) {
              const widthPull = (a.x - COURT_W / 2) >= 0 ? 1 : -1;
              lx += widthPull * uSpace * 0.55;
            }
            // Tier 3 lead timing: a double lead, feinting before taking space
            if (tierOf(a, 'leadTiming') >= 3) {
              const phaseShift = Math.sin(m.clock * 2.2 + a.x) * 0.4;
              lx += -escY * phaseShift;
              ly += escX * phaseShift;
            }

            /* She takes the ball on her strong hand, so given a choice of two
               equally open leads she takes the one that puts her on that side.
               Passive rather than clever: nobody decides this, it is just how
               the lead comes out. It is also why a squad of right-handers
               quietly crowds one channel and one left-hander opens the other,
               which is a thing the manager can see on the court view before
               anybody explains it to her. */
            lx += handAxis(a) * HAND_LEAD * handEdge(a, 'leading');

            const lmag = Math.hypot(lx, ly) || 1;
            lx /= lmag; ly /= lmag;
            tgt = {
              x: clamp(tgt.x + lx * leadDist, 0.8, COURT_W - 0.8),
              y: clamp(tgt.y + ly * leadDist, 0.8, COURT_L - 0.8),
            };

            // Circle work: every shooter works close to the post; understanding
            // determines how cleanly she finds the good spot, not whether she
            // gets there. Low tiers mean a shallower, more static position.
            if (POSITIONS[a.pos].attackCircle) {
              const uCircle = uf(a, 'circleWork');
              const toPost = { x: post.x - a.x, y: post.y - a.y };
              const tpm = Math.hypot(toPost.x, toPost.y) || 1;
              // Aim to be roughly 1.2-2.2m from the post: shooting range.
              const wantGap = 2.2 - uCircle * 1.0;
              const pull = clamp(tpm - wantGap, -1.0, 3.5);
              tgt = {
                x: clamp(tgt.x + (toPost.x / tpm) * pull, 0.8, COURT_W - 0.8),
                y: clamp(tgt.y + (toPost.y / tpm) * pull, 0.8, COURT_L - 0.8),
              };
              /* Which side of the post she sets up on. A right-hander works
                 the right, where her shooting arm is on the outside and the
                 defender ends up on her weak shoulder. She still goes where
                 the ball and the space are — this only decides which of two
                 equally good spots she takes. The payoff is in the shot
                 itself: see handShotEdge. */
              tgt = {
                ...tgt,
                x: clamp(tgt.x + handAxis(a) * HAND_CIRCLE * handEdge(a, 'shooting'),
                         0.8, COURT_W - 0.8),
              };

              /* PLAYBOOK, circle edition. Three of these can be on at once and
                 they compose in a fixed order: rotation decides roughly where
                 in the circle she is working, the front cut decides which side
                 of her defender she takes, and the hold overrides both by
                 planting her under the post. Each returns the target unchanged
                 when its tactic is off. */
              tgt = circleRotationTarget(m, a, tgt);
              tgt = frontCutTarget(m, a, marker, tgt);
              tgt = holdTarget(m, a, marker, tgt);
            }
          }
        }

        // Clear after passing: move OUT of the passing lane, not backwards.
        // Clearing straight away from the goal is what drove players into corners.
        // She holds her follow-through for a beat before going, otherwise the
        // ball appears to leave from an empty patch of court.
        tgt = transitionTarget(m, a, true, tgt);

        const sincePass = m.clock - a.lastHadBall;
        const clearWindow = 1.6 + uf(a, 'spacing') * 0.5;
        // H3. Give and go replaces the clear entirely: she is not getting out
        // of the lane, she is running up it. Checked first so the two rules
        // cannot both fire and average each other into a diagonal amble.
        const gng = giveAndGoTarget(m, a, sincePass);
        if (gng) {
          tgt = gng;
        } else if (sincePass > 0.35 && sincePass < clearWindow && !hasWeak(a, 'no_clear')) {
          const post = a.isHome ? HOME_POST : AWAY_POST;
          const gx = post.x - a.x, gy = post.y - a.y;
          const gmag = Math.hypot(gx, gy) || 1;
          // Perpendicular to the goal direction = sideways out of the lane.
          // Pick the side with more room.
          let px = -gy / gmag, py = gx / gmag;
          if (a.x + px * 2.5 < 1.5 || a.x + px * 2.5 > COURT_W - 1.5) { px = -px; py = -py; }
          const clearDist = 2.5 + uf(a, 'spacing') * 1.2;
          tgt = {
            x: clamp(a.x + px * clearDist, 1.0, COURT_W - 1.0),
            y: clamp(a.y + py * clearDist - gy / gmag * 0.8, 0.8, COURT_L - 0.8),
          };
        }

        // Anchor to formation LAST, so no rule can strand a player in a corner.
        // Shooters working the circle get more latitude: the circle IS their shape.
        const anchor = baseTarget(a.pos, phase, a.isHome);
        const adx = tgt.x - anchor.x, ady = tgt.y - anchor.y;
        const adist = Math.hypot(adx, ady);
        const maxDrift = POSITIONS[a.pos].attackCircle ? 7.5 : 5.0;
        if (adist > maxDrift) {
          tgt = {
            x: anchor.x + (adx / adist) * maxDrift,
            y: anchor.y + (ady / adist) * maxDrift,
          };
        }
      }
    } else if (!attacking && m.phase !== 'centre') {
      // Defending
      const opp = assignedMark(m, a);
      const style = tacticsFor(m, a.isHome).defenceStyle;
      if (style === 'zone') {
        tgt = baseTarget(a.pos, 'defend', a.isHome);
      } else if (opp) {
        const mk = eff(a, 'marking') / 20;
        /* SHE MARKS WHAT SHE BELIEVES, NOT WHAT IS THERE.
           Every positional read below is taken from `seen` rather than `opp`.
           Attribute reads stay on `opp`: she knows who she is marking and what
           that girl is like, she just does not know exactly where she is this
           instant. This one substitution is what makes a change of direction
           worth anything. */
        const k = anticipationOf(a);
        const seen = believedPos(a, opp, m.clock, k, m);
        /* Diagnostic: the error she is actually acting on, recorded at the
           instant she acts on it. Measuring this from outside the engine gets
           it wrong, because by the end of a tick everybody has moved and a
           belief formed at the start of it looks a tick stale when it is not. */
        if (m.beliefDiag) {
          m.beliefDiag.push({
            att: opp.player.id, def: a.player.id, t: m.clock, age: seen.age, k,
            /* No entry in her belief map at all, which is a different state
               from a stale one and has to be distinguishable here. */
            blind: seen.obs === null,
            /* The quantity criterion 4 is actually about, recorded on the same
               axis as the error she is acting on, so the two can be aligned on
               an event instead of averaged over a match. */
            sep: dist(a, opp),
            /* Whether she is being pulled off this player to cover somebody
               else, which is the other thing `helpCover` controls. */
            coverT: !!a.coverTarget,
            coverU: a.coverUrgency || 0,
            err: Math.hypot(seen.x - opp.x, seen.y - opp.y),
            spd: Math.hypot(opp.vx || 0, opp.vy || 0),
          });
        }
        // Stand goal-side of the attacker: between her and the post she attacks.
        // opp is on the other team, so the post SHE attacks is ours to protect.
        const threatPost = opp.isHome ? HOME_POST : AWAY_POST;
        const gx = threatPost.x - seen.x, gy = threatPost.y - seen.y;
        const gmag = Math.hypot(gx, gy) || 1;

        // (b) Fronting: tier 2+ steps in FRONT of the attacker to deny the ball,
        // rather than merely staying goal-side of her.
        const uFront = uf(a, 'denyFront');
        const front = tierOf(a, 'denyFront') >= 2;
        // Closer marking = smaller gap. Poor markers trail further off.
        let gap = 2.2 - mk * 1.5 - uFront * 0.25; // ~0.45m (tight) to 2.2m (loose)

        /* THE ADAPTIVE STANDOFF. On top of the base distance, room bought
           against what she believes this attacker can do to her, scaled by how
           badly she reads a dummy. See the layer 3 block above for the shape
           this produces and why the base alone could not produce it. */
        gap += standoffOf(a, oppModelFor(m, a, opp));

        // (d) A mark is held, not set once. The longer the ball is held, the
        // more work the attacker gets through and the more a marker is dragged
        // out of position — this is what makes patient build-up worth choosing,
        // since waiting only pays if the extra seconds actually open something.
        // It is a contest: a sharp marker with good awareness gives up very
        // little over three seconds, a poor one is left for dead. Bounded so a
        // held ball can never simply free everybody.
        if (m.heldFor > 0.6) {
          const worked = clamp((m.heldFor - 0.6) / 1.9, 0, 1);
          const holdOn = clamp(mk * 0.75 + uf(a, 'helpCover') * 0.25, 0, 1);
          gap += worked * (1.15 - holdOn * 0.95);
        }

        // (c) Loses her mark: the attacker slides away and she doesn't follow
        if (hasWeak(a, 'loses_mark')) {
          const drift = 0.5 + Math.sin(m.clock * 0.7 + seen.x) * 0.5;
          gap += drift * 1.6;
        }

        /* PLAYBOOK, defender's side. Both of these are things the ATTACKER is
           doing, read here because the gap is where they show up. A roll needs
           the marker to be leaning on her, so it fires only at contact range;
           a screen needs a body in the way, so it fires only near the screener.
           Both are contested and both return zero with no playbook. */
        gap += rollOffGap(m, a, opp);

        let px, py;
        if (front) {
          // Between the attacker and the BALL: denying the feed. Only a
          // partial blend — fully fronting would make passing impossible.
          const bx = m.ball.x - seen.x, by = m.ball.y - seen.y;
          const bm = Math.hypot(bx, by) || 1;
          const blend = uFront * 0.5;
          px = seen.x + ((bx / bm) * blend + (gx / gmag) * (1 - blend)) * gap;
          py = seen.y + ((by / bm) * blend + (gy / gmag) * (1 - blend)) * gap;
        } else {
          px = seen.x + (gx / gmag) * gap;
          py = seen.y + (gy / gmag) * gap;
        }

        /* Showing her onto the other hand. A marker who has watched her
           attacker for five minutes stands a half-step to the side the ball
           keeps going to, so the next one has to come to the weak hand. This
           is the active use of handedness, and it is a contest: it is worth
           what the marker can read, less whatever the attacker has learned
           about disguising which side she wants. Under a metre either way, so
           it never replaces standing goal-side — it only tilts which part of
           goal-side she takes. */
        const denyLean = HAND_DENY * handEdge(a, 'marking')
                       * (1 - handEdge(opp, 'leading') * 0.6);
        if (denyLean > 0.01) px += handAxis(opp) * denyLean;

        /* The `ball_watch` positional fudge that used to sit here — dragging her
           target 40% of the way to the ball — is gone. Ball-watching is now an
           attention bias (see `attentionOf`), so it costs her looks at her
           player rather than teleporting her toward the ball. Appendix B of the
           spec lists this deletion. */
        if (style === 'pressureFeed' && ['GD', 'GK'].includes(a.pos)) {
          px = px * 0.75 + m.ball.x * 0.25;
          py = py * 0.75 + m.ball.y * 0.25;
        }

        // (b) Emergent cover, from the pre-pass. If a bigger loose threat than
        // my own mark sits near me, lean toward it. helpCover sets how far.
        if (a.coverTarget) {
          const best = a.coverTarget;
          const ceiling = tierOf(a, 'helpCover') >= 3 ? 0.95 : 0.5;
          const commit = clamp(uf(a, 'helpCover') * a.coverUrgency * 1.6, 0, ceiling);
          px = px * (1 - commit) + best.x * commit;
          py = py * (1 - commit) + best.y * commit;
          a.coveringOff = commit > 0.35 ? opp : null;
        }

        // (b2) The scramble. If a TEAM-MATE has left her mark to cover, that
        // freed attacker is now dangerous. A defender whose own mark is the
        // lesser threat switches onto her — this is what closes the overload,
        // and only a side drilled in cover manages it. If no team-mate reads
        // the switch, the freed attacker stays open and the overload scores:
        // the gap is real, exactly as asked for.
        if (!a.coverTarget && tierOf(a, 'helpCover') >= 2) {
          let freed = null;
          for (const mate of (a.isHome ? m.home : m.away)) {
            if (mate === a || !mate.coveringOff) continue;
            // Would picking up mate's abandoned mark be a better use of me than
            // staying on my own? Only if her freed player is the bigger threat
            // and is closer to me than to her covering team-mate.
            const cand = mate.coveringOff;
            if (dist(a, cand) > 9) continue;
            if (threatLevel(m, cand) <= threatLevel(m, opp)) continue;
            if (!freed || dist(a, cand) < dist(a, freed)) freed = cand;
          }
          if (freed) {
            const grab = clamp(uf(a, 'helpCover') * 0.7, 0, tierOf(a, 'helpCover') >= 3 ? 0.9 : 0.55);
            px = px * (1 - grab) + freed.x * grab;
            py = py * (1 - grab) + freed.y * grab;
          }
        }

        tgt = { x: px, y: py };
        // Getting back after losing it. Same two seconds as the attackers'
        // break, read off the other side of the whistle.
        tgt = transitionTarget(m, a, false, tgt);
      }

      // (c) Slow to recover: after her team loses the ball she dawdles back
      if (hasWeak(a, 'slow_recover') && m.clock - (a.lastLostPossession ?? -99) < 2.5) {
        const anchor = baseTarget(a.pos, 'defend', a.isHome);
        tgt = { x: (tgt.x + anchor.x) / 2, y: (tgt.y + anchor.y) / 2 };
      }
    }

    // Drift weakness: pulls toward illegal territory, then gets clamped (loses shape)
    if (hasWeak(a, 'drifts')) {
      const pull = a.isHome ? 1.4 : -1.4;
      tgt = { ...tgt, y: tgt.y + pull };
    }

    // Clamp target to legal area for this position
    const [lo, hi] = legalRange(a.pos, a.isHome);
    tgt = { x: clamp(tgt.x, 0.5, COURT_W - 0.5), y: clamp(tgt.y, lo + 0.4, hi - 0.4) };
    const atkPost = a.isHome ? HOME_POST : AWAY_POST;
    const defPost = a.isHome ? AWAY_POST : HOME_POST;
    if (dist(tgt, atkPost) <= CIRCLE_R && !POSITIONS[a.pos].attackCircle) {
      const d = { x: tgt.x - atkPost.x, y: tgt.y - atkPost.y };
      const mg = Math.hypot(d.x, d.y) || 1;
      tgt = { x: atkPost.x + (d.x / mg) * (CIRCLE_R + 0.3), y: atkPost.y + (d.y / mg) * (CIRCLE_R + 0.3) };
    }
    if (dist(tgt, defPost) <= CIRCLE_R && !POSITIONS[a.pos].defCircle) {
      const d = { x: tgt.x - defPost.x, y: tgt.y - defPost.y };
      const mg = Math.hypot(d.x, d.y) || 1;
      tgt = { x: defPost.x + (d.x / mg) * (CIRCLE_R + 0.3), y: defPost.y + (d.y / mg) * (CIRCLE_R + 0.3) };
    }
    tgt = { x: clamp(tgt.x, 0.5, COURT_W - 0.5), y: clamp(tgt.y, lo + 0.4, hi - 0.4) };

    // SET PLAY OVERRIDE. If a play is running and this agent has a live role in
    // it, her target comes from the play's current step instead of the phase
    // base above. Everything downstream — the footwork rule, contest logic —
    // still applies, so a play never lets a player break the rules or run
    // through a defender. When no play is active this whole block is skipped
    // and movement is byte-identical to before the feature existed.
    const playTgt = setPlayTarget(m, a);
    if (playTgt) tgt = playTgt;

    a.target = tgt;

    // FOOTWORK RULE: a player in possession may pivot but may not travel.
    // This applies to whoever holds the ball, on either team, anywhere on
    // court — not just to attackers, and not just inside the circle.
    if (m.ballCarrier === a) {
      a.target = { x: a.x, y: a.y };
      // She has caught it and landed. Momentum does not wait for her to throw:
      // without this she resumes her old run the tick after she releases.
      haltAgent(a);
      continue;
    }

    /* Integration is now unconditional. v1 gated it on being more than 5cm
       from target, which was safe when there was no velocity to carry; with
       state, that gate would freeze a moving player the moment she came close
       and stop deceleration happening at all. */
    const step = integrateAgent(a, tgt, lo, hi, 1, crowd);

    // Fatigue accrues with distance covered, mitigated by stamina. Calibrated
    // so a full-match player finishes tired, not exhausted from Q2 onward.
    if (step > 0) {
      a.fatigue = Math.min(1, a.fatigue + (step * 0.00045) * (1.6 - attrOf(a, 'stamina') / 20));
    }
  }
}


/* ---------- Pass evaluation ---------- */
function laneRisk(m, from, to, defenders) {
  let risk = 0;
  const dx = to.x - from.x, dy = to.y - from.y;
  const len = Math.hypot(dx, dy) || 1;
  for (const d of defenders) {
    // Distance from defender to the pass line segment
    const t = clamp(((d.x - from.x) * dx + (d.y - from.y) * dy) / (len * len), 0, 1);
    const px = from.x + dx * t, py = from.y + dy * t;
    const perp = Math.hypot(d.x - px, d.y - py);
    let reach = 0.7 + (eff(d, 'intercepting') / 20) * 1.5;
    /* She goes further, and gets there sooner, to her dominant side: it is one
       hand and a lead leg rather than a reach across the body. So a ball thrown
       past a defender's strong hand is the one she takes. Which side that is
       depends on where she is looking, and she is looking at the ball. */
    const salience = handEdge(d, 'intercepting');
    if (salience > 0.01) {
      const lane = sideOf({ x: from.x - d.x, y: from.y - d.y }, { x: px - d.x, y: py - d.y });
      reach *= 1 + HAND_REACH * salience * lane * handSign(d.player);
    }
    if (perp < reach) risk += (1 - perp / reach) * (0.5 + eff(d, 'intercepting') / 40);
  }
  return risk;
}


/* ============================================================
   CORE MODEL v2, LAYER 5 — THE FEEDER WHO IS WAITING FOR IT
   ============================================================

   Steps 4 to 8 built an assignment layer, occupancy, and a belief system, and
   none of it moved a single outcome. Step 9 found why, and it is not on the
   defensive side at all.

   There is a surplus of uncontested shooting opportunity, and it is smaller
   than step 9 first claimed. Measured at 0.4s of sustain it looked like 1.5 to
   2.2 per attacking possession, which is what drove this layer being built. But
   a fed shot needs the opening to survive 0.45s of flight and 0.9s of settling,
   so 0.4s counts chances the model cannot convert. At 1.35s the rate is **0.98
   per possession against a weak defence and 0.53 against a strong one**,
   against 0.67 shots per possession.

   So the surplus is about 50%, not threefold. Real, and not the yawning gap
   that justified reaching for the feeder first.

   So every tactic measured against the CREATION of opportunity was measuring
   the wrong side of the ledger. Circle Rotation creates none extra because
   there is nothing to add to; occupancy created traffic nobody cashed; the
   handover opened a window the ball never arrived in.

   THE CARRIER THROWS ON A STOPWATCH. She holds until `m.heldFor` passes a
   patience threshold of 1.9 to 2.5 seconds and only then looks up. Whether a
   shooter is open has no bearing on when she looks.

   STEP 8 TRIED THIS AND KEYED IT ON THE WRONG SIGNAL. The first version fired
   when a shooter had more daylight than her own five-second average. That is
   noise: ordinary movement hands out a handover-sized swing on 4.4% of ticks,
   so it fired over a hundred times a match at every margin from 1.1m to 3.2m,
   lifted goals from 24.8 to between 27.6 and 32.9, and did not change what she
   threw at.

   The signal was in `blockPressure` the whole time. Not "she has more room than
   usual", which is a change and is noisy, but "she cannot be contested", which
   is a level, is bounded, is what `tryShot` already consumes, and is abundant
   without being constant.

   THREE GUARDS, each because the step 8 version failed without it:

   - SUSTAINED. A flicker is not an opportunity. She must have been clear for
     `openFor` seconds, and how long she needs scales with her: a good feeder
     reads a fleeting one, a poor one needs it obvious and by then it has gone.
     That is where the skill lives, rather than in a probability roll.
   - REACHABLE. The chance has to be hers. A shooter open at the far post is
     not an opportunity for a carrier who cannot get it there.
   - THE LANE HAS TO BE ON. `laneRisk`, the same function `chooseOption`
     already scores with, so a feeder cannot be prompted into a pass the
     existing model would rate as reckless.

   IT MUST NOT TOUCH THE RANDOM STREAM. `chooseOption` draws once per option, so
   it cannot be called every tick to test: she would re-roll her judgement noise
   ten times a second and pick the luckiest read, quietly making every feeder in
   the league high-vision. Everything below is arithmetic. It decides WHEN she
   looks up; what she sees when she does is unchanged. */

/* OFF, AND THE MEASUREMENTS ARE WHY.

   Three versions, all net negative, kept switchable rather than deleted because
   the idea is reasonable enough that it will otherwise be built a fourth time.

   1. Keyed on a CHANGE in daylight (step 8). Noise. Ordinary movement hands a
      shooter a handover-sized swing on 4.4% of ticks, so it fired over a
      hundred times a match at every margin from 1.1m to 3.2m and lifted goals
      from 24.8 to between 27.6 and 32.9.
   2. Keyed on CONTESTABILITY alone. Fed shooters who could not be contested
      because nobody was near them, at the circle edge, with no shot on. Cost 22
      shots a match against a weak defence.
   3. Contestability plus a quality gate anchored on `shouldShoot`. Best of the
      three and still negative: more feeds (95 to 117), better completion (76.9%
      to 79.2%), FEWER shots (91 to 79), from the same 136 possessions with
      identical turnovers.

   Version 3's diagnosis is the useful part and it survives the failure.
   Feeding a shooter earlier is not a gain, it is churn: the ball reaches her
   before she can use it, `shouldShoot` requires 0.9s of settling on top of the
   0.45s flight, she resets, and the possession has spent its structure.
   Requiring the opening to outlast that was tried too, sweeping the sustain
   from 0.3s to 2.2s: shots come back (79 to 87) and goals never recover.

   Which suggests the patience threshold is not the defect steps 7 and 8 took it
   for. Every version of this made the attack quicker and worse, and that is a
   result rather than three unrelated failures. */
const LAYER5 = { on: false };


const FEED_OPEN_BLOCK = 0.10;     // blockPressure below which she cannot be contested

const FEED_OPEN_MIN = 0.6;        // s: the carrier has to have taken the ball first

const FEED_OPEN_HOLD = { lo: 0.30, hi: 0.85 };  // s of sustained opening; swept in step 9

const FEED_OPEN_RANGE = 9.0;      // m: she has to be able to reach her

const FEED_OPEN_RISK = 0.95;      // and the lane has to be no worse than this

const FEED_OPEN_RATIO = 0.40;     // the shot must be one she would take, per shouldShoot      // and the lane has to be no worse than this


/* Per tick: how long each circle attacker has been genuinely unable to be
   contested. Reset the moment she is closed down, so this is a run length and
   not an average. */
function updateOpenness(m) {
  for (const a of [...m.home, ...m.away]) {
    const attacking = (m.possession === 'home') === a.isHome;
    if (!attacking || !POSITIONS[a.pos].attackCircle
        || !inOwnAttackCircle(a, a.isHome) || m.phase === 'centre') {
      a.openFor = 0;
      continue;
    }
    const clear = blockPressure(m, a, shotContester(m, a)) < FEED_OPEN_BLOCK;
    a.openFor = clear ? (a.openFor || 0) + TICK : 0;
  }
}


/* Is there a chance on, now, that this carrier can see and can take? */
function feedChanceOpen(m, c) {
  if (!LAYER5.on) return false;
  if (m.heldFor < FEED_OPEN_MIN) return false;
  const skill = clamp(eff(c, 'vision') / 20 * 0.6 + uf(c, 'ballChoice') * 0.4, 0, 1);
  const need = FEED_OPEN_HOLD.hi - skill * (FEED_OPEN_HOLD.hi - FEED_OPEN_HOLD.lo);
  const defs = oppOf(m, c.isHome);
  for (const mate of teamOf(m, c.isHome)) {
    if (mate === c) continue;
    if ((mate.openFor || 0) < need) continue;
    if (dist(c, mate) > FEED_OPEN_RANGE) continue;
    /* AND IT HAS TO BE A CHANCE, NOT MERELY AN UNMARKED PLAYER. Without this
       the first cut of layer 5 fed whoever could not be contested, which at the
       circle edge is a shooter with nobody near her and no shot. It cost 22
       shots a match against a weak defence, because the possession ended before
       it had built anything. `FEED_OPEN_RATIO` is not chosen: it is the same
       0.40 `shouldShoot` requires, so she releases exactly on the chances her
       shooter would take. */
    if (shotRatio(m, mate) < FEED_OPEN_RATIO) continue;
    if (laneRisk(m, c, mate, defs) > FEED_OPEN_RISK) continue;
    return true;
  }
  return false;
}


function chooseOption(m, carrier) {
  const mates = teamOf(m, carrier.isHome).filter((a) => a !== carrier);
  const defs = oppOf(m, carrier.isHome);
  const post = carrier.isHome ? HOME_POST : AWAY_POST;
  const vision = eff(carrier, 'vision') / 20;
  const panicking = m.heldFor > 2.0;
  const atkT = tacticsFor(m, carrier.isHome);
  // Computed once rather than per option: she is pivoting, so her frame does
  // not change while she reads the court.
  const handWeight = handEdge(carrier, 'accuracy');
  const carrierFacing = { x: post.x - carrier.x, y: post.y - carrier.y };

  const options = mates.map((mate) => {
    const d = dist(carrier, mate);
    if (d > 16 || d < 1.2) return null;

    const marker = markerFor(m, mate);
    const openness = marker ? clamp(dist(mate, marker) / 4, 0, 1) : 1;
    let risk = laneRisk(m, carrier, mate, defs);

    /* PLAYBOOK, one call site. The swing across a channelled court, the return
       ball to a girl who has just given and gone, and the high one to a sealed
       shooter all read as a bonus; the front cut reads as a safer lane, which
       is the honest shape of it — she has not become more open, she has put
       herself where the ball does not have to travel over anybody. Returns
       null with no playbook, so nothing below changes. */
    const edge = tacticPassEdge(m, carrier, mate);
    if (edge) risk *= edge.riskFactor;

    // Progression: does this advance toward the post?
    const prog = (dist(carrier, post) - dist(mate, post)) / 10;

    // Is this a circle feed?
    const isFeed = inOwnAttackCircle(mate, mate.isHome) && POSITIONS[mate.pos].attackCircle;

    /* Rung 1 is taking the safe ball rather than the exciting one, which is
       simply respecting the risk term more. A girl who understands nothing
       here weights danger at 1.8 and throws it anyway. */
    const riskWeight = 1.8 + uf(carrier, 'ballChoice') * 0.85;
    let score = openness * 1.5 + prog * 1.2 - risk * riskWeight;
    if (edge) score += edge.bonus;
    if (isFeed) score += 0.9;
    if (atkT.attackStyle === 'fast') score += prog * 0.8;
    else score += openness * 0.5;

    /* The ball on her dominant side goes sooner and straighter. Passing the
       other way means turning the shoulders through, or reaching across the
       body and telegraphing it, and a defender reading a feeder knows which
       one she would rather throw. She is pivoting and facing the post she
       attacks, so that is the frame. Small, but it is why a squad of
       right-handers keeps finding the same channel, and why one left-hander
       in the mid-court opens the other one. */
    if (handWeight > 0.01) {
      score += HAND_PASS * handWeight
             * sideOf(carrierFacing, { x: mate.x - carrier.x, y: mate.y - carrier.y })
             * handSign(carrier.player);
    }

    /* THE PLAY NO LONGER COMPELS THE PASS.

       It used to add up to 1.1 to the intended receiver's score, described as
       "bounded, so the play influences the passer's read without overriding a
       genuinely bad option". Measured with the scenario harness, 1.1 was enough
       to override a judgement that was right: free play put an attacker in the
       pocket in 100% of possessions and threw from there in 0% of them, and the
       play raised that to 15-30% while shot rate fell from 68% to 30%. The
       carrier's own read had already declined that pass, correctly.

       A play is team SHAPE, not a script for the ball. Drilling teaches the
       girls to form a dangerous shape together rather than to be dangerous
       individually; where the ball goes out of that shape is still the read of
       whoever is holding it. So the pattern positions people and says nothing
       about the release.

       What survives is `anticipateAnchor` below, which is the other half of the
       same knowledge and does not compel anything: knowing a team-mate is
       holding the pattern together tells you she is NOT asking for it. That is
       information, not instruction. */
    const wanted = setPlayReceiver(m, carrier);
    /* And the other half of the same read: she is not an option while she is
       holding the pattern together. Bounded at the same 1.1, so a drilled
       feeder discounts the anchor about as strongly as she favours the
       receiver, and a raw one does neither. */
    if (wanted !== mate) score -= 1.1 * anticipateAnchor(m, mate);

    return { mate, score, risk, openness, d, isFeed, prog };
  }).filter(Boolean);

  if (!options.length) return null;

  // Vision determines how well the carrier ranks options
  const noise = (1 - vision) * 1.8 + (panicking ? 1.2 : 0) + (hasWeak(carrier, 'flat_pass') ? 0.7 : 0);
  const ranked = options.map((o) => ({ ...o, judged: o.score + (m.rng() - 0.5) * 2 * noise }))
    .sort((a, b) => b.judged - a.judged);

  return ranked[0];
}


/* ---------- Shooting ----------
   U13 shooting is genuinely poor. A shooter who converts a third of her
   attempts is doing well; most goals come from a second or third look after
   an offensive rebound. Defenders contest with height, timing and reach.   */

// The defender contesting a shot: whoever is closest and allowed in the circle
function shotContester(m, shooter) {
  const defs = oppOf(m, shooter.isHome).filter((d) => POSITIONS[d.pos].defCircle);
  if (!defs.length) return null;
  return defs.reduce((best, d) => (dist(d, shooter) < dist(best, shooter) ? d : best));
}


/* Handedness at the shot, as a signed adjustment to the defender's reach.
   Two separate things, both of which a coach would recognise.

   The matchup. A shooter releases from above her dominant shoulder. The
   defender has to get an arm over that side, and the arm that goes up highest
   and quickest is her own dominant one. Standing face to face those are
   opposite hands: a left-handed defender's strong arm covers a right-handed
   shooter's release, and vice versa. So the awkward pairing for a shooter is
   the one against a defender of the other hand — which, since most players are
   right-handed, means a left-handed keeper troubles almost everybody and a
   left-handed shooter is a problem almost nobody has practised against.

   The side of the post. A right-hander shooting from the right of the circle
   has her shooting arm on the outside, away from the traffic, and can turn her
   shoulder into the defender to shield the ball. From the left she is reaching
   back across her own body with a defender in the way. Left-handers, the
   mirror. This is what pays off the circle positioning below, and it is the
   part the manager can act on: it is decided by where the shooter works.

   Both terms are centred, so neither raises nor lowers scoring on average. */
function handShotEdge(m, shooter, defender) {
  const salience = (handEdge(defender, 'marking') + handEdge(shooter, 'shooting')) / 2;
  if (salience < 0.01) return 0;
  const matchup = handMatchup(defender.player, shooter.player);
  const post = shooter.isHome ? HOME_POST : AWAY_POST;
  // Which side of the post she is shooting from, in her own frame.
  const strongSide = clamp((shooter.x - post.x) / CIRCLE_R, -1, 1) * handAxis(shooter);
  return salience * (HAND_BLOCK_MATCHUP * matchup - HAND_BLOCK_SIDE * strongSide);
}


// How much a defender disrupts the shot: 0 = free shot, 1 = smothered
function blockPressure(m, shooter, defender) {
  if (!defender) return 0;
  const gap = dist(shooter, defender);
  // Netball's 3-foot rule: she cannot stand closer than 0.9m, so she defends
  // over the ball with height and a timed jump rather than by crowding.
  if (gap > 3.0) return 0;
  const proximity = clamp(1 - (gap - MARK_DIST) / 2.1, 0, 1);
  const reach = (eff(defender, 'marking') / 20) * 0.45
              + (eff(defender, 'rebounding') / 20) * 0.30
              + clamp((defender.player.heightCm - shooter.player.heightCm) / 30, -0.25, 0.30)
              + handShotEdge(m, shooter, defender);
  // A good defender troubles a shot; she rarely smothers it outright
  return clamp(proximity * reach * 0.85 * tacticShotRelief(m, shooter, defender), 0, 0.85);
}


/* What inside position is actually worth at the shot.

   The front cut and the hold both work by getting the shooter's body between
   the defender and the ball. The first cut of both implemented the movement
   and stopped there, which made them strictly harmful: the shooter ended up
   standing closer to her defender, blockPressure read the smaller gap, and a
   full playbook dropped conversion to 22.7% against an invariant of 28-38%.
   Standing in front of somebody is only an advantage if being behind you is a
   disadvantage, so this is the other half of it.

   Read off geometry rather than off the tactic, so it cannot be claimed
   without being earned: the relief is the extent to which the defender is
   genuinely behind the shooter on the line from the shooter to the ball.
   Bounded, and worth nothing at all to a shooter who has not got in front. */
function tacticShotRelief(m, shooter, defender) {
  if (!m.tacticsOn) return 1;
  const q = Math.max(playerTactic(m, shooter, 'front_cut'), playerTactic(m, shooter, 'the_hold'));
  if (q <= 0) return 1;
  const bx = m.ball.x - shooter.x, by = m.ball.y - shooter.y;
  const bm = Math.hypot(bx, by);
  if (bm < 0.3) return 1;
  // Positive when the defender sits on the far side of the shooter from the
  // ball, i.e. she has been sealed out of the lane.
  const behind = -((defender.x - shooter.x) * bx + (defender.y - shooter.y) * by) / bm;
  const sealed = clamp(behind / 1.2, 0, 1);
  return 1 - SEAL_RELIEF * q * sealed;
}


function tryShot(m, carrier) {
  const post = carrier.isHome ? HOME_POST : AWAY_POST;
  const d = dist(carrier, post);
  const defender = shotContester(m, carrier);
  const block = blockPressure(m, carrier, defender);

  // Close in and unopposed a U13 shooter is decent; range and a body in
  // front of her both bite quickly. Shooting skill is the dominant term.
  const base = 0.14 + (eff(carrier, 'shooting') / 20) * 0.74;
  const distPenalty = clamp((d - 1.2) / CIRCLE_R, 0, 1) ** 1.3 * 0.42;
  let p = base - distPenalty - block * 0.34;
  if (hasWeak(carrier, 'rush_shot')) p -= 0.07;
  // Fatigue tells in the shooting arm late on
  p -= carrier.fatigue * 0.06;
  return clamp(p, 0.04, 0.80);
}


/* How good a look this is, as a fraction of the best she could ever have:
   right under the post, unopposed, fresh. A weak shooter who waited for an
   absolute 30% look would simply never shoot, so the judgement has to be
   relative to her.

   Pulled out of `shouldShoot` so that layer 5's feeder and the shooter herself
   agree about what a chance is worth. A feeder who releases on chances her
   shooter would decline is not feeding, she is guessing. */
function shotRatio(m, shooter) {
  const p = tryShot(m, shooter);
  const bestPossible = 0.14 + (shooter.player.attr.shooting / 20) * 0.74;
  return p / Math.max(0.05, bestPossible);
}


function shouldShoot(m, carrier) {
  if (!POSITIONS[carrier.pos].attackCircle) return false;
  if (!inOwnAttackCircle(carrier, carrier.isHome)) return false;
  const ratio = shotRatio(m, carrier);
  // U13 shooters who get the ball in the D generally shoot. Only a genuinely
  // poor look (long range, well blocked) gets passed back out.
  const need = hasWeak(carrier, 'rush_shot') ? 0.28 : 0.40;
  // She must set her feet first — netball shooters do not fire on the catch.
  const settled = m.heldFor > (hasWeak(carrier, 'rush_shot') ? 0.5 : 0.9);
  return settled && (ratio > need || m.heldFor > 2.2);
}


function turnover(m, reason, at) {
  const losing = m.possession;
  m.stats[losing].turnovers += 1;
  m.stats.turnoverPoints.push({ x: at.x, y: at.y, team: losing, q: m.quarter });
  // Mark the moment for players who are slow to recover
  for (const a of teamOf(m, losing === 'home')) a.lastLostPossession = m.clock;
  m.possession = losing === 'home' ? 'away' : 'home';
  // And for the side that has just won it. `transition` is read off both: one
  // side has to turn round and the other has to go, and they are the same two
  // seconds.
  for (const a of teamOf(m, m.possession === 'home')) a.lastWonPossession = m.clock;
  m.heldFor = 0;
  m.flight = null;
  // Nearest legal opponent goes to collect it. The ball stays where it was
  // lost and she has to run it down — it does not teleport to her hands.
  const takers = teamOf(m, m.possession === 'home');
  const legal = takers.filter((a) => isLegalPoint(a.pos, at, a.isHome));
  const pool = legal.length ? legal : takers;
  pool.sort((a, b) => dist(a, at) - dist(b, at));
  const recoverer = pool[0];
  // She gathers it where it was lost. Modelling a genuine chase would need a
  // loose-ball phase that the rest of the engine does not yet understand, so
  // the ball goes to her hands and she starts her count from there.
  m.ballCarrier = recoverer;
  m.ball = { x: recoverer.x, y: recoverer.y };
  m.phase = 'open';
  log(m, reason, 'turnover');
}


function centrePass(m) {
  const team = m.lastCentre === 'home' ? 'away' : 'home';
  m.lastCentre = team;
  m.possession = team;
  m.phase = 'centre';
  // Reset everyone to centre-pass formation. This is a teleport, roughly a
  // hundred times a match, so velocity has to go with it: a player who carries
  // her pre-goal momentum into the formation slingshots off the centre circle
  // on the whistle.
  for (const a of [...m.home, ...m.away]) {
    const t = baseTarget(a.pos, 'centre', a.isHome);
    a.x = t.x; a.y = t.y;
    haltAgent(a);
    clearBeliefs(a, m);
  }
  const centre = teamOf(m, team === 'home').find((a) => a.pos === 'C');
  centre.x = COURT_W / 2; centre.y = COURT_L / 2;
  haltAgent(centre);
  m.ballCarrier = centre;
  m.ball = { x: centre.x, y: centre.y };
  m.heldFor = 0;
  m.flight = null;
  m.awaitingRestart = null;
}


/* Per-player match statistics, needed for the individual awards. Statistics
   live in the participation ledger so replacing an agent cannot discard them.
   playerStats remains a flat compatibility view used by older UI/tests. */
function bumpStat(m, subject, key, by = 1, sideHint) {
  const agent = subject && subject.player && typeof subject.isHome === 'boolean' ? subject : null;
  const player = agent ? agent.player : subject;
  if (!player || !player.id) return null;

  let isHome = agent ? agent.isHome : sideHint;
  if (typeof isHome !== 'boolean') {
    const inHome = m.homeTeam && m.homeTeam.players.some((p) => p.id === player.id);
    const inAway = m.awayTeam && m.awayTeam.players.some((p) => p.id === player.id);
    isHome = inHome || !inAway;
  }

  const entry = agent && agent.participation
    ? agent.participation
    : ensureParticipant(m, player, isHome);
  const stats = entry.stats;
  stats[key] += by;

  if (!m.playerStats) m.playerStats = {};
  m.playerStats[player.id] = stats;
  return stats;
}


function goal(m, shooter, shotDetail) {
  const t = shooter.isHome ? 'home' : 'away';
  m.score[t] += 1;
  m.stats[t].goals += 1;
  bumpStat(m, shooter, 'goals');
  // The player who fed the shooter gets the assist, provided the goal came
  // reasonably promptly from her pass.
  if (m.lastFeed && m.lastFeed.to === shooter.player.id
      && m.clock - m.lastFeed.at < 6
      && m.lastFeed.from !== shooter.player.id) {
    bumpStat(m, { id: m.lastFeed.from }, 'assists', 1, m.lastFeed.isHome);
  }
  log(m, `GOAL — ${shooter.player.name} (${shooter.pos}) scores. ${m.homeTeam.name} ${m.score.home} - ${m.score.away} ${m.awayTeam.name}`, 'goal');
  captureMoment(m, 'goal',
    `${shooter.player.name} scores for ${shooter.isHome ? m.homeTeam.name : m.awayTeam.name}`,
    { isHome: shooter.isHome, block: shotDetail ? shotDetail.block : 0, scorer: shooter.player.name, pos: shooter.pos });
  // Freeze play briefly so the goal is visible, and record it for the renderer
  const post = shooter.isHome ? HOME_POST : AWAY_POST;
  m.celebration = {
    t: 0,
    dur: 2.6,
    isHome: shooter.isHome,
    scorer: shooter.player.name,
    pos: shooter.pos,
    at: { x: post.x, y: post.y },
    score: { ...m.score },
  };
  centrePass(m);
}


function applyLineup(m, newLineup, instructions) {
  // Fatigue lives in m.fatigueStore, keyed by player id, so a player who has
  // been benched carries her earlier exertion back on with her rather than
  // returning as though she had never played. Recovery itself is applied at
  // the quarter break, where we know who was resting.
  for (const a of m.home) m.fatigueStore.home[a.player.id] = a.fatigue;

  if (instructions) m.instructions = instructions;
  m.homeLineup = newLineup;
  m.home = initAgents(m.homeTeam, true, newLineup, m.instructions, m.participation && m.participation.home, m.playerTactics);
  for (const a of m.home) {
    a.fatigue = m.fatigueStore.home[a.player.id] ?? 0;
  }

  // AI rotates too, favouring whoever has played least
  const aLu = aiLineup(m.awayTeam, m.awayAvail, m.awayQuartersPlayed);
  for (const a of m.away) m.fatigueStore.away[a.player.id] = a.fatigue;
  m.awayLineup = aLu;
  m.away = initAgents(m.awayTeam, false, aLu, null, m.participation && m.participation.away);
  for (const a of m.away) {
    a.fatigue = m.fatigueStore.away[a.player.id] ?? 0;
  }

  m.awaitingLineup = false;
  // Whoever has just come on picks up the bib's tactic at her own understanding.
  refreshTacticState(m);
  centrePass(m);
}

/* ============================================================
   PIVOTAL MOMENT CAPTURE

   The engine keeps a rolling buffer of court snapshots. When something
   decisive happens, the preceding seconds are frozen as a replay, along
   with an analysis of WHY it happened — which is the teaching bit.
   ============================================================ */

const SNAP_EVERY = 2;      // capture a frame every 2 ticks (0.2s)

const SNAP_BUFFER = 40;    // ~8 seconds of history

const MAX_MOMENTS = 14;


// Count attackers vs defenders inside a circle at a given frame
function circleCount(frame, isHomeAttacking) {
  const post = isHomeAttacking ? HOME_POST : AWAY_POST;
  let att = 0, def = 0;
  const attNames = [], defNames = [];
  for (const p of frame.players) {
    if (dist(p, post) > CIRCLE_R) continue;
    if (p.isHome === isHomeAttacking) { att++; attNames.push(p.pos); }
    else { def++; defNames.push(p.pos); }
  }
  return { att, def, attNames, defNames };
}


// Find a defender who is a long way from the player she should be marking
function findOutOfPosition(frame, defendingIsHome) {
  const defs = frame.players.filter((p) => p.isHome === defendingIsHome);
  const atts = frame.players.filter((p) => p.isHome !== defendingIsHome);
  let worst = null;
  for (const d of defs) {
    const target = atts.find((a) => a.pos === OPPOSITE[d.pos]);
    if (!target) continue;
    const gap = dist(d, target);
    if (!worst || gap > worst.gap) worst = { def: d, att: target, gap };
  }
  return worst && worst.gap > 3.4 ? worst : null;
}


function analyseMoment(m, kind, detail, frames) {
  if (!frames.length) return [];
  const last = frames[frames.length - 1];
  // For a shot or goal the decisive geometry is when the ball left her hands,
  // not where everyone ended up. Find the first frame of the shot flight.
  const shotFrame = frames.find((f) => f.shot) || last;
  const notes = [];

  if (kind === 'goal' || kind === 'shot') {
    const attackingIsHome = detail.isHome;
    const post = attackingIsHome ? HOME_POST : AWAY_POST;
    const cc = circleCount(shotFrame, attackingIsHome);

    // Who was actually free? A defender counts as covering an attacker only
    // if she is within about 2m of her.
    const attackers = shotFrame.players.filter((p) => p.isHome === attackingIsHome && dist(p, post) <= CIRCLE_R);
    const defenders = shotFrame.players.filter((p) => p.isHome !== attackingIsHome && dist(p, post) <= CIRCLE_R);
    const free = attackers.filter((at) => !defenders.some((d) => dist(d, at) < 2.2));

    if (free.length && defenders.length < attackers.length) {
      notes.push(`${free.map((f) => f.pos).join(' and ')} unmarked in the circle — ${attackers.length} attackers against ${defenders.length} defenders.`);
    } else if (free.length) {
      notes.push(`${free.map((f) => f.pos).join(' and ')} was left free even though the numbers were even.`);
    } else if (cc.def > cc.att) {
      notes.push(`Circle crowded ${cc.def} defenders to ${cc.att} attackers — a hard place to score from.`);
    }

    // Where did the defence come apart?
    const oop = findOutOfPosition(shotFrame, !attackingIsHome);
    if (oop) {
      notes.push(`${oop.def.name} (${oop.def.pos}) was ${oop.gap.toFixed(1)}m away from ${oop.att.pos} — that is the gap the attack used.`);
    }

    if (detail.block > 0.6) {
      notes.push(`Well contested — the defender got ${Math.round(detail.block * 100)}% pressure on the shot, so this one was earned.`);
    } else if (detail.block < 0.15) {
      notes.push('Nobody got a hand near the shot.');
    }

    // Distance is the other thing she can control. The shooter is recorded on
    // the shot frame; measure to the post SHE was attacking.
    const shooterId = shotFrame.shot && shotFrame.shot.shooter;
    const shooterNow = shooterId ? shotFrame.players.find((p) => p.id === shooterId) : null;
    if (shooterNow) {
      const herPost = shooterNow.isHome ? HOME_POST : AWAY_POST;
      const sd = dist(shooterNow, herPost);
      if (sd <= CIRCLE_R) {
        if (sd < 1.6) notes.push(`Taken from ${sd.toFixed(1)}m — right under the post, which is why it went in.`);
        else if (sd > 3.4) notes.push(`Taken from ${sd.toFixed(1)}m out, a long way for this age group.`);
      }
    }

    if (frames.length > 8) {
      const early = frames[0];
      const travelled = dist(early.ball, shotFrame.ball);
      const secs = Math.max(0.1, shotFrame.clock - early.clock);
      if (travelled > 12 && secs < 5) {
        notes.push(`Quick transition — the ball travelled ${travelled.toFixed(0)}m in ${secs.toFixed(1)}s, faster than the defence could reset.`);
      }
    }
  }

  if (kind === 'turnover' || kind === 'intercept') {
    if (kind === 'intercept') {
      notes.push(`${detail.by} read the pass and stepped into the lane.`);
    }
    if (detail.pressured) notes.push('The passer was closed down and forced into it.');
    const oop = findOutOfPosition(last, detail.wonBy === 'home');
    if (oop) {
      notes.push(`${oop.def.name} (${oop.def.pos}) had drifted ${oop.gap.toFixed(1)}m off ${oop.att.pos}.`);
    }
  }

  if (kind === 'rebound') {
    const cc = circleCount(shotFrame, detail.isHome);
    notes.push(detail.offensive
      ? `Second chance won — ${cc.att} attacker${cc.att === 1 ? '' : 's'} crashed the post against ${cc.def} defender${cc.def === 1 ? '' : 's'}.`
      : 'The defence claimed it by getting bodies between the shooter and the ring.');
  }

  return notes;
}


function captureMoment(m, kind, title, detail) {
  if (!m.snapBuffer || !m.snapBuffer.length) return;
  const frames = m.snapBuffer.slice(-SNAP_BUFFER);
  const notes = analyseMoment(m, kind, detail, frames);
  m.moments.push({
    id: `${m.quarter}-${Math.round(m.clock * 10)}-${kind}`,
    kind, title, detail,
    quarter: m.quarter,
    clock: m.clock,
    // Snapshots are already immutable plain data. Reusing them avoids a second
    // deep copy of every player in every replay frame.
    frames: frames.slice(),
    notes: notes || [],
    importance: kind === 'goal' ? 3 : kind === 'intercept' ? 2 : 1,
  });
  pruneMoments(m);
}


/* Keep the list watchable without letting one kind crowd out another.

   Goals are importance 3 and there are a lot of them, so a plain sort by
   importance quietly deleted every playbook replay in the match — which is
   the one thing the manager went to that screen to see. Tactic moments are
   already capped at source, so they are ranked and trimmed in their own lane
   and the general moments fill what is left. */
function pruneMoments(m) {
  if (m.moments.length <= MAX_MOMENTS * 3) return;
  const byRecency = (a, b) => b.importance - a.importance || b.clock - a.clock;
  const tactic = m.moments.filter((x) => x.kind === 'tactic').sort(byRecency).slice(0, MAX_TACTIC_KEPT);
  const rest = m.moments.filter((x) => x.kind !== 'tactic').sort(byRecency)
    .slice(0, MAX_MOMENTS * 2 - tactic.length);
  m.moments = [...tactic, ...rest].sort((a, b) => a.quarter - b.quarter || a.clock - b.clock);
}


/* ---------- Main tick ---------- */
/* Temperament in play: recompute each side's mood from the current
   score and the strength gap. This is what makes a battler surge when
   the team is behind, and a front-runner shrink.                     */
/* Change the plan mid-match. A well-drilled side adjusts almost at once;
   an unfamiliar plan leaves them scrambling for a good minute and a half. */
function changeTactics(m, next) {
  const before = tacticsKey(m.tactics);
  if (before === tacticsKey(next)) return null;

  const ids = POS_ORDER.map((pos) => m.homeLineup[pos]).filter(Boolean);
  const players = ids.map((id) => m.homeTeam.players.find((p) => p.id === id)).filter(Boolean);
  let total = 0, n = 0;
  for (const p of players) for (const k of UNDERSTANDING_KEYS) { total += p.understanding[k] ?? 0; n++; }
  const savvy = n ? total / n : 1.5;

  const fam = familiarityOf(m.homeFamiliarity, next);
  m.tactics = { ...next };
  m.homeExecution = executionQuality(m.homeFamiliarity, next, savvy);
  m.tacticChanges = (m.tacticChanges || 0) + 1;

  // How long they take to settle. Drilled plans barely register; a plan they
  // have never practised costs them the best part of two minutes.
  const drilled = fam / 100;
  const understanding = clamp(savvy / 3, 0, 1);
  const settle = 105 * (1 - drilled * 0.7) * (1 - understanding * 0.35);
  m.homeSettle = Math.max(m.homeSettle || 0, settle);

  const severity = settle > 70 ? 'heavy' : settle > 35 ? 'some' : 'slight';
  log(m, severity === 'heavy'
    ? `Change of plan: ${tacticsLabel(next)}. They look completely unsure of it.`
    : severity === 'some'
    ? `Change of plan: ${tacticsLabel(next)}. It takes them a while to settle.`
    : `Change of plan: ${tacticsLabel(next)}. They switch smoothly.`,
    'tactics');
  return { settle: Math.round(settle), familiarity: Math.round(fam), severity };
}


function updateMood(m) {
  // Tactical execution: how sharply each side is carrying out its plan
  const hx = execOf(m, true), ax = execOf(m, false);
  for (const a of m.home) a.exec = hx;
  for (const a of m.away) a.exec = ax;
  if (m.homeSettle > 0) m.homeSettle = Math.max(0, m.homeSettle - TICK);

  if (!m.teamStrength) {
    const rate = (team) => team.reduce((s, a) =>
      s + Object.values(a.player.attr).reduce((x, y) => x + y, 0) / 12, 0) / team.length;
    m.teamStrength = { home: rate(m.home), away: rate(m.away) };
  }
  const gapHome = m.teamStrength.home - m.teamStrength.away;
  const marginHome = m.score.home - m.score.away;

  const homeLift = leadershipBonus(m.home, marginHome, m.quarter);
  const awayLift = leadershipBonus(m.away, -marginHome, m.quarter);

  for (const a of m.home) {
    a.moodFactor = temperamentFactor(a.player, marginHome, gapHome, m.quarter);
    // A leader lifts everyone but herself
    a.teamLift = (a.player.hidden && a.player.hidden.temperament === 'leader') ? 1 : homeLift;
  }
  for (const a of m.away) {
    a.moodFactor = temperamentFactor(a.player, -marginHome, -gapHome, m.quarter);
    a.teamLift = (a.player.hidden && a.player.hidden.temperament === 'leader') ? 1 : awayLift;
  }
}


function tick(m) {
  if (m.finished) return;
  // Waiting for the manager to pick the next quarter's seven
  if (m.awaitingLineup) return;

  // Goal celebration: the clock stops while the umpire resets the centre pass
  if (m.celebration) {
    m.celebration.t += TICK;
    if (m.celebration.t >= m.celebration.dur) m.celebration = null;
    return;
  }

  // Update how each player is feeling about the game. Cheap enough to do
  // every tick, and it means a comeback genuinely changes who plays well.
  updateMood(m);

  // Start or end any set play before movement is computed this tick.
  stepSetPlays(m);
  // Which flank the side is working this possession.
  stepChannel(m);
  // Close out any replay the playbook has armed. Runs after stepSetPlays so a
  // play that ends this tick arms its capture before the window is stepped.
  stepTacticCapture(m);

  m.clock += TICK;
  if (m.clock >= m.quarterLength) {
    m.stats.byQuarter.push({ q: m.quarter, home: m.score.home, away: m.score.away });
    // Credit everyone who was on court for this quarter. The participation
    // ledger is authoritative; quartersPlayed remains a compatibility view.
    creditQuarterParticipation(m, m.home, true);
    creditQuarterParticipation(m, m.away, false);
    m.lineupHistory.push({ q: m.quarter, lineup: { ...m.homeLineup } });

    if (m.quarter >= 4) {
      m.finished = true;
      log(m, `Full time. ${m.homeTeam.name} ${m.score.home} - ${m.score.away} ${m.awayTeam.name}`, 'whistle');
      return;
    }
    m.quarter += 1;
    m.clock = 0;
    /* Recovery at the break. A player who stays on gets a drink and her breath
       back — not much. A player who sits out a quarter recovers properly. That
       gap is the whole reason to rotate: before this, everyone recovered the
       same 0.25 whether they played or not, so keeping your best seven on cost
       nothing and the quarter-break decision was free. Bench recovery is
       applied in applyLineup, where we know who is actually sitting out. */
    for (const a of [...m.home, ...m.away]) {
      a.fatigue = Math.max(0, a.fatigue - BREATHER_RECOVERY);
    }
    // Park the on-court figures so applyLineup can tell who has been resting.
    for (const a of m.home) m.fatigueStore.home[a.player.id] = a.fatigue;
    for (const a of m.away) m.fatigueStore.away[a.player.id] = a.fatigue;
    // Everyone not on court gets the full sit-down. Seed from the whole squad,
    // not just from whoever already has a stored value — on the first break the
    // bench has never been on court and so has no entry yet.
    for (const [side, team] of [['home', m.homeTeam], ['away', m.awayTeam]]) {
      const onCourt = new Set((side === 'home' ? m.home : m.away).map((a) => a.player.id));
      for (const p of team.players) {
        if (onCourt.has(p.id)) continue;
        const cur = m.fatigueStore[side][p.id] ?? 0;
        m.fatigueStore[side][p.id] = Math.max(0, cur - BENCH_RECOVERY);
      }
    }
    log(m, `End of quarter ${m.quarter - 1}. Rotate your squad for Q${m.quarter}.`, 'whistle');
    // Halt until the manager confirms the next seven
    m.awaitingLineup = true;
    return;
  }

  stepMovement(m);

  // Rolling snapshot buffer for replays
  m.snapTick = (m.snapTick || 0) + 1;
  if (m.snapTick % SNAP_EVERY === 0) {
    const frame = snapshot(m);
    m.snapBuffer.push(frame);
    if (m.snapBuffer.length > SNAP_BUFFER * 2) m.snapBuffer = m.snapBuffer.slice(-SNAP_BUFFER);
    // The same immutable frame object, not a second copy: an armed capture is
    // collecting the aftermath of an attempt it has already taken the run-up
    // for out of the buffer above.
    if (m.tacticCapture) m.tacticCapture.frames.push(frame);
  }

  // Shot in the air — this is the moment the rebound is won or lost
  if (m.shotFlight) {
    const sf = m.shotFlight;
    sf.t += TICK;
    const p = clamp(sf.t / sf.dur, 0, 1);
    // Arc the ball upward toward the ring
    m.ball = {
      x: sf.from.x + (sf.to.x - sf.from.x) * p,
      y: sf.from.y + (sf.to.y - sf.from.y) * p,
    };
    if (p < 1) return;

    m.shotFlight = null;
    if (sf.scored) { goal(m, sf.shooter, sf); return; }

    log(m, `${sf.shooter.player.name} (${sf.shooter.pos}) shoots and misses.`, 'play');

    // Rebound contest at the landing point. Netball rebounding is about being
    // in the right place before the ball comes off, then out-jumping for it.
    const post = sf.shooter.isHome ? HOME_POST : AWAY_POST;
    const eligible = [...m.home, ...m.away]
      .filter((a) => (a.isHome === sf.shooter.isHome)
        ? POSITIONS[a.pos].attackCircle
        : POSITIONS[a.pos].defCircle);
    const contenders = eligible.filter((a) => dist(a, post) < CIRCLE_R + 1.2);

    if (!contenders.length) {
      // Nobody in range: the nearest eligible circle player chases it down
      const chaser = eligible.sort((a, b) => dist(a, m.ball) - dist(b, m.ball))[0];
      if (!chaser) { centrePass(m); return; }
      m.ballCarrier = chaser;
      m.possession = chaser.isHome ? 'home' : 'away';
      m.ball = { x: chaser.x, y: chaser.y };
      m.heldFor = 0;
      m.phase = 'open';
      if (chaser.isHome !== sf.shooter.isHome) {
        m.stats[sf.shooter.isHome ? 'home' : 'away'].turnovers += 1;
      }
      log(m, `The rebound drops loose — ${chaser.player.name} (${chaser.pos}) chases it down.`, 'rebound');
      return;
    }

    const scored = contenders.map((a) => {
      const gap = dist(a, m.ball);
      const positioning = clamp(1 - gap / 4.0, 0, 1);          // where she already stood
      const jump = eff(a, 'rebounding') / 20;                   // timing off the floor
      const height = clamp((a.player.heightCm - 155) / 20, -0.4, 0.6);
      // (b) Boxing out is understanding, not athleticism: putting your body
      // between the attacker and the post before the ball comes off.
      const defending = a.isHome !== sf.shooter.isHome;
      const box = uf(a, 'reboundBox') * (defending ? 0.30 : 0.18);
      // Defenders start goal-side and get first look at the ball: in real
      // netball the defence claims roughly two thirds of rebounds.
      const goalSide = defending ? 0.28 : 0;
      const shooterEdge = a === sf.shooter ? 0.18 : 0;
      let w = positioning * 1.5 + jump * 0.8 + height * 0.45 + box + goalSide + shooterEdge;
      if (hasWeak(a, 'ball_watch') && defending) w -= 0.25;
      if (hasWeak(a, 'stops_watching')) w -= 0.20;
      return { a, w: w + m.rng() * 1.1 };
    }).sort((x, y) => y.w - x.w);

    const win = scored[0].a;
    const attackingRebound = win.isHome === sf.shooter.isHome;
    m.ballCarrier = win;
    m.possession = win.isHome ? 'home' : 'away';
    m.ball = { x: win.x, y: win.y };
    m.heldFor = 0;
    m.phase = 'open';

    const wt = win.isHome ? 'home' : 'away';
    m.stats[wt].rebounds = (m.stats[wt].rebounds || 0) + 1;
    bumpStat(m, win, 'rebounds');
    if (attackingRebound) {
      m.stats[wt].offRebounds = (m.stats[wt].offRebounds || 0) + 1;
      log(m, `${win.player.name} (${win.pos}) grabs the offensive rebound — another shot coming.`, 'rebound');
      captureMoment(m, 'rebound',
        `${win.player.name} (${win.pos}) wins a second chance`,
        { offensive: true, isHome: win.isHome });
    } else {
      m.stats[wt].defRebounds = (m.stats[wt].defRebounds || 0) + 1;
      const lt = sf.shooter.isHome ? 'home' : 'away';
      m.stats[lt].turnovers += 1;
      log(m, `${win.player.name} (${win.pos}) claims the defensive rebound.`, 'rebound');
    }
    return;
  }

  // Ball in flight
  if (m.flight) {
    m.flight.t += TICK;
    const p = clamp(m.flight.t / m.flight.dur, 0, 1);
    m.ball = {
      x: m.flight.from.x + (m.flight.to.x - m.flight.from.x) * p,
      y: m.flight.from.y + (m.flight.to.y - m.flight.from.y) * p,
    };

    // Interception check along the way. The lane risk computed when the pass
    // was chosen is used here, so a ball thrown into a crowded lane is
    // genuinely more likely to be picked off than a clean one. Without this
    // the risk was calculated, stored and then ignored, which made forcing the
    // early ball cost nothing.
    const defs = oppOf(m, m.flight.thrower.isHome);
    const laneMult = 0.7 + clamp(m.flight.risk, 0, 1.6) * 0.85;
    for (const d of defs) {
      if (dist(d, m.ball) < 0.45 + (eff(d, 'intercepting') / 20) * 0.35) {
        // Per-tick chance, so keep it low — the ball passes through in ~2 ticks
        const chance = (0.020 + (eff(d, 'intercepting') / 20) * 0.045) * laneMult;
        if (m.rng() < chance) {
          const tm = m.flight.thrower.isHome ? 'home' : 'away';
          const dm = d.isHome ? 'home' : 'away';
          m.stats[dm].intercepts += 1;
          bumpStat(m, d, 'intercepts');
          m.stats[tm].turnovers += 1;
          m.stats.turnoverPoints.push({ x: m.ball.x, y: m.ball.y, team: tm, q: m.quarter });
          log(m, `${d.player.name} (${d.pos}) reads it and intercepts.`, 'turnover');
          captureMoment(m, 'intercept',
            `${d.player.name} (${d.pos}) intercepts`,
            { wonBy: dm, by: `${d.player.name} (${d.pos})`, pressured: m.flight.wasPanic });
          noteFeed(m, false, 'intercepted');
          m.possession = dm;
          m.ballCarrier = d;
          m.ball = { x: d.x, y: d.y };
          m.flight = null;
          m.heldFor = 0;
          m.phase = 'open';
          return;
        }
      }
    }

    if (p >= 1) {
      const rec = m.flight.receiver;
      const thrower = m.flight.thrower;
      const tm = thrower.isHome ? 'home' : 'away';
      // Did the pass land? Accuracy vs. distance
      const acc = eff(thrower, 'accuracy') / 20;
      let landP = 0.93 + acc * 0.06 - clamp(m.flight.dist / 70, 0, 0.10);
      if (m.flight.wasPanic) landP -= 0.07;
      if (hasWeak(thrower, 'flat_pass') && m.flight.risk > 0.5) landP -= 0.09;
      landP = clamp(landP, 0.78, 0.99);

      // Judge against where the receiver actually is now, not the frozen aim point
      const reachable = dist(rec, m.ball) < 3.2 + (eff(rec, 'leading') / 20) * 1.8;
      if (m.rng() < landP && reachable) {
        m.stats[tm].passesComplete += 1;
        if (m.flight.isFeed) m.stats[tm].circleFeedsComplete += 1;
        bumpStat(m, m.flight.thrower, 'passes');
        // Remember who fed whom, so a goal can be credited as an assist
        m.lastFeed = {
          from: m.flight.thrower.player.id,
          to: rec.player.id,
          isHome: m.flight.thrower.isHome,
          at: m.clock,
        };
        noteFeed(m, true, 'complete');
        m.ballCarrier = rec;
        m.ball = { x: rec.x, y: rec.y };
        m.flight = null;
        m.heldFor = 0;
        m.phase = 'open';
        // A standing tactic has no start and no end, so the catch is its
        // moment: somebody has the ball somewhere she would not otherwise be.
        notePassReceived(m, rec, thrower);
      } else {
        noteFeed(m, false, 'overthrown');
        m.flight = null;
        turnover(m, `${thrower.player.name} (${thrower.pos}) overthrows ${rec.pos} — pass goes out.`, m.ball);
      }
    }
    return;
  }

  // Someone has the ball
  const c = m.ballCarrier;
  if (!c) { centrePass(m); return; }

  // Layer 5. Run lengths first, so the test below reads this instant.
  updateOpenness(m);


  m.ball = { x: c.x, y: c.y };
  m.heldFor += TICK;
  c.lastHadBall = m.clock;

  // Three-second rule
  if (m.heldFor >= 3.0) {
    // Held ball is an infringement; repeat offenders risk a suspension
    const t = c.isHome ? 'home' : 'away';
    m.infringements[t][c.player.id] = (m.infringements[t][c.player.id] || 0) + 1;
    turnover(m, `Held ball — ${c.player.name} (${c.pos}) kept it too long.`, { x: c.x, y: c.y });
    return;
  }

  // Shoot?
  if (shouldShoot(m, c)) {
    const tm = c.isHome ? 'home' : 'away';
    m.stats[tm].shots += 1;
    bumpStat(m, c, 'shots');
    const post = c.isHome ? HOME_POST : AWAY_POST;
    const defender = shotContester(m, c);
    const block = blockPressure(m, c, defender);
    const p = tryShot(m, c);
    const scored = m.rng() < p;

    // Where the miss lands: short shots drop near the post, long ones rebound
    // further out, and a heavily contested shot is knocked off line.
    const shotDist = dist(c, post);
    const ang = m.rng() * Math.PI * 2;
    const spray = (0.7 + shotDist * 0.22 + block * 1.1) * (0.5 + m.rng() * 0.9);
    const landing = {
      x: clamp(post.x + Math.cos(ang) * spray, 0.5, COURT_W - 0.5),
      y: clamp(post.y + Math.sin(ang) * spray * (post.y > COURT_L / 2 ? -1 : 1) * 0.7
               + (post.y > COURT_L / 2 ? -0.6 : 0.6), 0.5, COURT_L - 0.5),
    };

    m.shotFlight = {
      t: 0,
      dur: 0.85,
      from: { x: c.x, y: c.y },
      to: scored ? { x: post.x, y: post.y } : landing,
      scored,
      shooter: c,
      defender,
      block,
      p,
    };
    m.ballCarrier = null;
    m.heldFor = 0;
    if (block > 0.35 && defender) {
      log(m, `${c.player.name} (${c.pos}) shoots under pressure from ${defender.player.name} (${defender.pos}).`, 'play');
    }
    return;
  }

  // Decide whether to pass yet. Faster style releases sooner.
  // Netball's 3s limit means the ball moves every ~2-3s, so hold until a
  // good option appears rather than releasing at the first opportunity.
  const carrierT = tacticsFor(m, c.isHome);
  const holdTarget = carrierT.attackStyle === 'fast' ? 1.9 : 2.5;
  /* Rung 2 of ballChoice is waiting the extra second for the better option, so
     it buys patience. Vision is seeing the options; this is the discipline to
     leave the first one alone. It cannot override the count.

     Centred on the base rate: at tier 0 the multiplier is exactly 1 and nothing
     changes. The first cut used (0.85 + u*0.30), which quietly took 15% of the
     patience off every player in the league who had never been taught this,
     including all of them on day one. The handedness regression caught it,
     which is not what that test is for. It is the same uncentred-modifier trap
     the handedness work itself ran into, and the reason the ontology makes
     centring a lint rule. */
  const uBall = uf(c, 'ballChoice');
  const patience = (hasWeak(c, 'panics') ? holdTarget * 0.55 : holdTarget) * (1 + uBall * 0.26);
  /* SHE THROWS ON A STOPWATCH, AND STEP 8 ESTABLISHED THAT IT CANNOT BE FIXED
     HERE. Step 7 found that handovers and feeds almost never coincide: under 1%
     of circle feeds arrive within a second of the receiver's marker changing
     hands, and 95% of handovers are never followed by a feed to that shooter at
     all. This line looked like the reason. She holds for 1.9 to 2.5 seconds and
     only then looks up, while the window a crossover opens lasts about one and
     a half, so she throws when her timer says so.

     So an opening was allowed to interrupt the hold: a rng-free detector on how
     much more daylight a shooter had than her own five-second average, with the
     margin shrinking with vision and `ballChoice`. It worked and it did not
     help. Measured across margins from 1.1m to 3.2m of unexpected daylight, it
     fired over a hundred times a match at every setting, lifted goals from 24.8
     to between 27.6 and 32.9, and moved the coincidence rate not at all.

     The reason is a property of the shooters, not the feeder. Daylight is far
     too volatile for a handover to be a distinguishable event:

       shooter daylight   mean 1.96m, median 1.54m, p90 3.23m, p99 10.93m
       daylight above her own average by a handover's worth (1.7m): 4.4% of ticks

     Ordinary movement hands a shooter a handover-sized opening on 4.4% of
     ticks, which is roughly two per possession. Handovers arrive about once
     every three possessions. **The assignment layer's output sits six times
     below the noise floor of ordinary shooter movement**, so no feeder rule
     keyed on daylight can isolate it, and tuning the margin only trades false
     positives against missing it entirely.

     What follows from that is upstream: for a crossover to be worth reacting
     to it has to produce an opening that stands out from ordinary play, in size
     or in duration, and at 1.7m for 1.5s it does not. Reverted. */
  /* LAYER 5. The hold is broken by a chance, not only by the clock. */
  if (m.heldFor < patience && m.heldFor < 2.75) {
    if (!feedChanceOpen(m, c)) return;
    if (m.snapDiag) m.snapDiag.push({ t: m.clock, held: m.heldFor });
  }

  const opt = chooseOption(m, c);
  if (!opt) {
    if (m.heldFor > 2.6) turnover(m, `${c.player.name} (${c.pos}) has no options and runs out of time.`, { x: c.x, y: c.y });
    return;
  }

  const tm = c.isHome ? 'home' : 'away';
  m.stats[tm].passes += 1;
  if (opt.isFeed) m.stats[tm].circleFeeds += 1;

  /* DEFENSIVE MORPHOLOGY — how much daylight the receiver has at the instant
     the ball is released toward her. This is the moment defence is functionally
     for: denying a clean catch. Averaged across a whole match, separation is
     diluted by all the transit time when nothing is being contested, which is
     most of it. Recorded only when a consumer has asked for it. */
  if (m.feedSep) {
    const mk = oppOf(m, opt.mate.isHome).find((o) => o.pos === OPPOSITE[opt.mate.pos]);
    if (mk) m.feedSep.push({ sep: dist(opt.mate, mk), feed: !!opt.isFeed, pos: opt.mate.pos });
  }

  // Lead the pass: aim where she'll be, scaled by the passer's vision
  const flightTime = Math.max(0.2, opt.d / 13);
  /* Rung 3 is throwing it before the space opens. Vision still does most of
     the work; understanding is what turns seeing the run into leading it. */
  const leadSkill = clamp(eff(c, 'vision') / 20 + uBall * 0.25, 0, 1);
  const rt = opt.mate.target || { x: opt.mate.x, y: opt.mate.y };
  const rdx = rt.x - opt.mate.x, rdy = rt.y - opt.mate.y;
  const rmag = Math.hypot(rdx, rdy) || 1;
  const rspeed = 2.6 + (eff(opt.mate, 'speed') / 20) * 3.4;
  const leadAmt = Math.min(rmag, rspeed * flightTime) * leadSkill;

  m.flight = {
    from: { x: c.x, y: c.y },
    to: {
      x: clamp(opt.mate.x + (rdx / rmag) * leadAmt, 0.3, COURT_W - 0.3),
      y: clamp(opt.mate.y + (rdy / rmag) * leadAmt, 0.3, COURT_L - 0.3),
    },
    thrower: c,
    receiver: opt.mate,
    t: 0,
    dur: Math.max(0.2, opt.d / 13),
    dist: opt.d,
    risk: opt.risk,
    isFeed: opt.isFeed,
    wasPanic: m.heldFor > 2.0,
  };
  m.ballCarrier = null;
  m.heldFor = 0;
}
/* --- Exports --- */
export {
  AWAY_POST,
  BELIEF_STATS,
  BODY_CLEAR,
  BODY_R,
  BODY_SEE,
  CIRCLE_R,
  COURT_L,
  COURT_W,
  EXECUTION,
  FATIGUE_CLIFF,
  FEED_OPEN_HOLD,
  HOME_POST,
  LAYER5,
  MARK_DIST,
  MAX_MOMENTS,
  OCCUPANCY,
  OPPOSITE,
  PERCEPTION,
  POSITIONS,
  SET_PLAYS,
  SIDE_EPSILON,
  SNAP_BUFFER,
  SNAP_EVERY,
  TACTIC_KEYS,
  THIRD,
  TICK,
  aiLineup,
  analyseMoment,
  anticipationOf,
  applyLineup,
  assignedMark,
  attentionOf,
  attrOf,
  baseTarget,
  believedPos,
  blockPressure,
  bumpStat,
  captureMoment,
  centrePass,
  changeTactics,
  chooseOption,
  circleCount,
  courtSide,
  createMatch,
  cueThresholdOf,
  dist,
  eff,
  execOf,
  executionQuality,
  feedChanceOpen,
  findOutOfPosition,
  flipWidth,
  goal,
  handAxis,
  handEdge,
  handMatchup,
  handShotEdge,
  handSign,
  handoverActive,
  hasWeak,
  homeBase,
  inOwnAttackCircle,
  initAgents,
  instructionEffect,
  instructionOutcome,
  isLegalPoint,
  laneRisk,
  latencyOf,
  leadershipBonus,
  legalRange,
  markerFor,
  markerOf,
  mirror,
  oppModelFor,
  oppOf,
  playById,
  playTriggers,
  recordDefShape,
  registerPlay,
  resolvePoint,
  setPlayReceiver,
  setPlayTarget,
  shotContester,
  shouldShoot,
  standoffOf,
  startPlay,
  stepMovement,
  stepSetPlays,
  teamOf,
  teamTactic,
  temperamentFactor,
  thirdOf,
  threatLevel,
  tick,
  tierOf,
  trackCapacityOf,
  trackedSet,
  tryShot,
  turnover,
  uf,
  updateMood,
};
