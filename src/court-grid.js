/* THE COURT GRID: where the fourteen players are (mechanistic engine, step 2).

   Runs alongside the pass chain and changes nothing in it yet: the chain
   still decides every pass from its bands. This module only keeps
   positions, so the shapes can be checked against netball before anything
   depends on them (docs/mechanistic-audit.md).

   Frame: the attacking side's. x runs the length of the court, 0 at the end
   the attack defends and GRID.L at the post it attacks; y runs across, 0
   on its left. Metres, on a real court (30.5 × 15.25).

   The grid the engine will read: the chain's five bands (own circle, own
   third, centre third, attacking third, attacking circle) by three
   channels (left, middle, right). A cell is [band, channel].

   Nothing here draws a random number, so the chain's results are exactly
   what they were without it. */

import { LEGAL, OPPOSITE, ATTACK_BIBS, eff, grasp, attentionOf, heightOf, handSalience } from './chain.js';
import { handOf } from './content.js';

export const GRID = {
  L: 30.5, W: 15.25,
  THIRD: 30.5 / 3,
  CIRCLE_R: 4.9,
  /* Band edges along the length: own circle, own third, centre, attacking
     third, attacking circle. The circles are drawn as their depth. */
  EDGES: [0, 4.9, 30.5 / 3, 2 * 30.5 / 3, 30.5 - 4.9, 30.5],
  CHANNELS: 3,
  /* Real seconds per chain second off the court (the match clock runs 2.5
     times the chain's clock: chain-live CLOCK.LIVE). On the court (GEO) the
     chain's clock is real seconds and this is not used. */
  REAL: 2.5,
  /* Running speed, metres a second, from her speed (0..1). */
  RUN_MIN: 3.5, RUN_SPAN: 4.0,
  /* How far a marker stands from her player, and from the passer (the
     obstruction rule's 0.9 m). */
  MARK_GAP: 1.0, PASSER_GAP: 0.9,
  /* A marker dropped off goal-side, and one shaded across to a hand. */
  DEEP_GAP: 2.0, SHADE: 0.8,
  /* How far a girl who breaks early is up the court when the ball is won. */
  GO_STEP: 2.0,
  /* The furthest a defender drops off her player to help (help sag). */
  SAG_MAX: 3.0,
};

const POST = [GRID.L, GRID.W / 2];

/* Where a band starts and ends along the length. */
export const bandSpan = (b) => [GRID.EDGES[b], GRID.EDGES[b + 1]];
export function bandAt(x) {
  for (let b = 0; b < 5; b++) if (x < GRID.EDGES[b + 1]) return b;
  return 4;
}
export const channelAt = (y) => Math.min(GRID.CHANNELS - 1, Math.max(0, Math.floor(y / (GRID.W / GRID.CHANNELS))));
export const cellOf = ([x, y]) => [bandAt(x), channelAt(y)];

/* Where a player may go, as bands in the attacking frame. A defender's own
   bands are seen from the other end. */
export const groundOf = (side, bib) => (side === 'atk' ? LEGAL[bib] : LEGAL[bib].map((b) => 4 - b));

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
function keepLegal(side, bib, [x, y]) {
  const g = groundOf(side, bib);
  const lo = bandSpan(Math.min(...g))[0], hi = bandSpan(Math.max(...g))[1];
  const cx = clamp(x, lo + 0.05, hi - 0.05);
  /* Inside a circle she is within its width. */
  const b = bandAt(cx);
  const inCircle = b === 0 || b === 4;
  const half = inCircle ? GRID.CIRCLE_R - 0.1 : GRID.W / 2 - 0.1;
  return [cx, clamp(y, GRID.W / 2 - half, GRID.W / 2 + half)];
}

/* Each bib's usual line across the court, for the side with the ball. */
const LINE = { GS: 7.6, GA: 5.0, WA: 11.5, C: 7.6, WD: 3.8, GD: 10.0, GK: 7.6 };
const bandMid = (b) => (GRID.EDGES[b] + GRID.EDGES[b + 1]) / 2;

/* Where an attacker means to be: in the band the chain has her in, on her
   line. */
function attackTarget(S, bib) {
  const band = S.duel?.[bib]?.band ?? S.bands?.[bib] ?? LEGAL[bib][0];
  return keepLegal('atk', bib, [bandMid(band), LINE[bib]]);
}

const toward = ([x, y], [tx, ty], d) => {
  const dx = tx - x, dy = ty - y, n = Math.hypot(dx, dy) || 1;
  return [x + (dx / n) * d, y + (dy / n) * d];
};

/* Where a marker means to be, from where her player is: goal-side (between
   her and the post), in front (between her and the ball), or beside. On the
   passer: at the obstruction distance, goal-side. */
function defendTarget(S, court, dBib, ball) {
  const aBib = OPPOSITE[dBib];
  const a = court.atk[aBib];
  if (!a) return court.def[dBib];
  if (aBib === S.carrier) return keepLegal('def', dBib, toward(a, POST, GRID.PASSER_GAP));
  const du = S.duel?.[aBib];
  const spot = markSpot(a, du?.stance, ball, du?.shadeY);
  const sag = sagOf(S, court, dBib, aBib, a, ball);
  (court.sagNow ||= {})[dBib] = sag;
  return keepLegal('def', dBib, sag ? toward(spot, ball, sag) : spot);
}

/* HELP SAG (on the court only). Off the ball, a defender drops off her
   player toward the ball, into the lanes, but only as far as she can afford:
   the time she would have to spare against her player's lead if she stood
   tight (the race's margin for her, at the last look), at her burst. So she
   drops off a girl she has the beating of, and stays tight on one who is
   beating her. How much of that room she takes is her grasp of help
   defending (helpCover), with her attention: one who does not understand
   it stays tight on her player. Dropping off is not free: if the lead is
   better than it looked, her player starts it with more room (the race
   starts her marker further off), while the lanes to everyone else get a
   defender in them. Nobody drops off before a first look has been taken. */
function sagOf(S, court, dBib, aBib, a, ball) {
  if (!S.realTime || !ball) return 0;
  const d = S.defence?.[dBib], last = court.margins?.[aBib];
  if (!d || !last) return 0;
  const dSit = S.situation ? { ...S.situation, gap: -(S.situation.gap || 0) } : null;
  const judge = clamp(grasp(d, 'helpCover') * attentionOf(d, dSit), 0, 1);
  const v = runSpeed(d, dBib, dSit) * RACE.BURST;
  /* Her margin had she been tight: the one raced, less what her drop cost. */
  const tight = last.marker - last.sag / v;
  return clamp(judge * v * Math.max(0, -tight), 0, Math.min(GRID.SAG_MAX, dist(a, ball) / 2));
}

/* Where a marker stands for a stance, from her player at `a`: in front
   (toward the ball), goal-side (toward the post), or caught half way,
   beside her. */
export function markSpot(a, stance, ball, shadeY = 0) {
  if (stance === 'front') return toward(a, ball, GRID.MARK_GAP);
  /* Dropped off goal-side (a brief: stay goal-side): further back, the
     space behind her shut. */
  if (stance === 'deep') return toward(a, POST, GRID.DEEP_GAP);
  const goal = toward(a, POST, GRID.MARK_GAP);
  /* Goal-side and shaded across to her strong hand (a brief: force her
     onto her weak side). */
  if (stance === 'shade') return [goal[0], goal[1] + shadeY * GRID.SHADE];
  if (stance !== 'muddled') return goal;
  const f = toward(a, ball, GRID.MARK_GAP);
  return toward(a, [(goal[0] + f[0]) / 2, (goal[1] + f[1]) / 2], GRID.MARK_GAP);
}

/* Where everyone stands for a centre pass (the rules): the C in the centre
   circle, everyone else in a third she may play in, behind the transverse
   lines, ready to break into the centre third. */
const CENTRE_START = { GS: 23.5, GA: 21.0, WA: 21.0, C: 15.25, WD: 9.5, GD: 9.5, GK: 5.5 };

/* A fresh court for a possession: for a centre pass, everyone behind her
   line; otherwise everyone where she means to be. (Carried over from the
   last possession in a later step.) */
export function newCourt(S, startType, from = null) {
  const court = { t: 0, atk: {}, def: {}, ball: null, snaps: 0, snapDist: 0, wait: { atk: {}, def: {} } };
  /* After a turnover or a rebound everyone is where the last possession
     left her (`from`, already in this side's frame): the side that has
     just lost it is up the court, out of position. Nobody moves until she
     has seen it change hands (her reaction, TRANS_*). */
  const carried = startType !== 'centre' && from;
  for (const bib of ATTACK_BIBS) {
    if (!S.attack[bib]) continue;
    court.atk[bib] = startType === 'centre' ? keepLegal('atk', bib, [CENTRE_START[bib], LINE[bib]])
      : carried && from.atk[bib] ? keepLegal('atk', bib, from.atk[bib]) : attackTarget(S, bib);
  }
  court.ball = court.atk[S.carrier] ? [...court.atk[S.carrier]] : [GRID.L / 2, GRID.W / 2];
  for (const bib of ATTACK_BIBS) {
    if (!S.defence[bib]) continue;
    court.def[bib] = carried && from.def[bib] ? keepLegal('def', bib, from.def[bib]) : defendTarget(S, court, bib, court.ball);
  }
  if (carried) {
    for (const [side, ag] of [['atk', S.attack], ['def', S.defence]]) {
      for (const bib of Object.keys(court[side])) {
        if (side === 'atk' && bib === S.carrier) continue;
        /* She broke the moment it was won (go at once): already going. */
        if (side === 'atk' && from.gone?.includes(bib)) continue;
        court.wait[side][bib] = turnReaction(ag[bib]);
      }
    }
  }
  return court;
}

/* How long she takes to see the ball change hands and go: quicker the better
   she understands transition. */
export const TRANS = { MIN: 0.2, SPAN: 0.6 };
const turnReaction = (a) => TRANS.MIN + TRANS.SPAN * (1 - grasp(a, 'transition'));

/* The court at the end of a possession, as the other side sees it: their
   attack is this side's defence, and the court turned round. */
export function handOver(court) {
  const turn = ([x, y]) => [Math.round((GRID.L - x) * 100) / 100, Math.round((GRID.W - y) * 100) / 100];
  const side = (o) => Object.fromEntries(Object.entries(o).map(([b, q]) => [b, turn(q)]));
  return { atk: side(court.def), def: side(court.atk), gone: [...(court.gone || [])] };
}

/* A defender breaks early, before the ball is won (go at once): she is
   GO_STEP up the court towards her own goal, out of the lane, and if the
   ball is not won she has to get back. */
export function breakEarly(court, bib, inTime = true) {
  const D = court.def[bib];
  if (!D) return;
  if (!inTime) return;               // too late: out of the lane, no step gained
  court.def[bib] = keepLegal('def', bib, [D[0] - GRID.GO_STEP, D[1]]);
  (court.gone ||= new Set()).add(bib);
}

const runSpeed = (agent, bib, sit) => GRID.RUN_MIN + GRID.RUN_SPAN * clamp(agent ? eff(agent, 'speed', bib, sit) : 0.5, 0, 1.2);

/* Move everyone on to the chain's clock (S.clock, chain seconds). The girl
   with the ball does not move (footwork). The others run toward where they
   mean to be at their speed. A girl the chain has catching the ball is put
   in the band it says she caught it in: how far that moved her is kept, a
   measure of how far the chain and the court disagree. */
export function advanceCourt(court, S) {
  const dt = Math.max(0, (S.clock - court.t) * (S.realTime ? 1 : GRID.REAL));
  court.t = S.clock;
  const carrier = S.carrier;
  if (court.atk[carrier]) {
    const [x, y] = court.atk[carrier];
    const [lo, hi] = bandSpan(S.ball);
    if (x < lo || x >= hi) {
      const nx = clamp(x, lo + 0.05, hi - 0.05);
      court.snaps++; court.snapDist += Math.abs(nx - x);
      court.atk[carrier] = keepLegal('atk', carrier, [nx, y]);
    }
  }
  const ball = court.atk[carrier] || court.ball;
  /* Her time to move: what is left of dt once she has reacted. */
  const moving = (side, bib) => {
    const w = court.wait?.[side]?.[bib] || 0;
    if (w) court.wait[side][bib] = Math.max(0, w - dt);
    return Math.max(0, dt - w);
  };
  for (const bib of ATTACK_BIBS) {
    if (!court.atk[bib] || bib === carrier) continue;
    const t = moving('atk', bib);
    court.atk[bib] = toward(court.atk[bib], attackTarget(S, bib),
      Math.min(Math.hypot(...attackTarget(S, bib).map((v, i) => v - court.atk[bib][i])), runSpeed(S.attack[bib], bib, S.situation) * t));
  }
  for (const bib of ATTACK_BIBS) {
    if (!court.def[bib]) continue;
    const t = moving('def', bib);
    const tgt = defendTarget(S, court, bib, ball);
    const d = Math.hypot(tgt[0] - court.def[bib][0], tgt[1] - court.def[bib][1]);
    court.def[bib] = toward(court.def[bib], tgt, Math.min(d, runSpeed(S.defence[bib], bib, null) * t));
  }
  court.ball = [...ball];
}

/* A snapshot for the trace and the visualiser: positions rounded to 10 cm,
   and the cell each one is in. */
export function courtFrame(court) {
  const r = ([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
  const side = (o) => Object.fromEntries(Object.entries(o).map(([b, p]) => [b, r(p)]));
  return { t: +court.t.toFixed(2), ball: r(court.ball), atk: side(court.atk), def: side(court.def) };
}

/* THE RACE TO THE CATCH (step 3). A lead, done as a run: the receiver
   cuts and runs for RACE.LEAD seconds and the ball is thrown to arrive
   where she gets to, the catch point, presented at arm's length on the
   side away from her marker. Every defender races the ball to the line it
   flies on:
   - her marker starts when she reads the lead (her reaction, which the
     receiver's disguise slows);
   - the others watch the ball, so they start when it is thrown;
   - anyone still turning round from a change of possession adds what is
     left of her reaction (court.wait);
   - a defender who has to turn her back on the ball loses RACE.TURN;
   - nobody runs through the receiver: her body, and her arms when she
     holds her space (holding), are a disc to go round;
   - within her reach (an arm, from her height, and a lunge) of the ball
     she can get a hand to it;
   - a lob goes over everyone's reach except near its two ends, and flies
     slower.

   A margin is in seconds: how long after the ball a defender would get
   there. Above zero the ball beats her; below it she is in time. The
   catch margin (`sep`) is the first defender to the last part of the
   flight, where the catch is contested; the lane margins (`lanes`) are
   each help defender's best chance earlier on, where she picks it off.

   Each number is a claim about bodies on a court (a burst of a second, a
   reaction of a fifth to half a second, an arm of 0.6 to 1 m, a pass of
   12 m/s), not a fit to results. Nothing here draws a random number. */
export const RACE = {
  LEAD: 1.0, BURST: 0.7,
  CUT_MIN: 0.1, CUT_SPAN: 0.3,
  REACT_MIN: 0.15, REACT_SPAN: 0.35, DISGUISE: 0.35, FEINT: 0.15,
  TURN: 0.3, ARM_MIN: 0.6, ARM_SPAN: 0.4, LUNGE: 0.3,
  BODY: 0.3, SEAL_SPAN: 0.4,
  PASS_SPEED: 12, LOB_SPEED: 8, LOB_LOW: 0.2,
  /* The safe ball (a brief: take the safe ball): thrown at this pace, so
     it is placed better (RACE.AIM_*) and gives the defence longer. */
  SAFE_SPEED: 9,
  /* The double move's first half; hesitation, as a brief she only half
     knows (stretched: half of it) or does not know (floundering). */
  DOUBLE: 0.4, MISTIME: 0.25,
  /* How much less far a wholly one-sided girl reaches on her weak hand. */
  WEAK_REACH: 0.4,
  /* THE AIM. A throw leaves the hand a little off line: its error at the
     catch is spread round the target with a standard deviation of
     AIM_MIN + AIM_SPAN × (1 − accuracy) radians, times the distance, times
     its pace against a flat 12 m/s pass (a slower ball is easier to place).
     It is missed if it lands beyond her reach (Rayleigh: exp(−R²/2σ²)).
     Set from the evidence (docs/mechanistic-audit.md): a pro (18-20)
     misplaces about 0.5-1% of passes, a good semi-pro (13-15) about 2%, an
     average club player (10) 3-5%, a weak one (5-6) 8-12%. */
  AIM_MIN: 0.052, AIM_SPAN: 0.085, ADJUST: 1.0,
  CATCH_PART: 0.75, STEPS: 8,
  /* Margins past this (seconds) are all the same: nobody near. */
  CAP: 1.5,
  /* THE TIP (tipRace). The throwing arm's swing, which the passer's marker
     can read (seconds: SWING_MIN for the quickest release, more for a
     less skilled passer, by her accuracy); how fast a defender's raised
     hands move across (m/s); how far beyond her arm a passer can move the
     ball sideways to release it (a pivot and a lean). Physical estimates. */
  SWING_MIN: 0.1, SWING_SPAN: 0.1, HAND_SPEED: 3.0, PIVOT: 0.3,
  /* A lob's flight over the passer's marker (tipRace): released overhead
     (RELEASE_K × the passer's height), caught overhead (CATCH_K × the
     receiver's), under gravity at LOB_SPEED across the ground. The marker's
     raised hand reaches REACH_K × her height, and a jump of up to JUMP more
     if she has RISE seconds to get up. Body proportions and a female
     athlete's jump, estimates. */
  RELEASE_K: 1.25, CATCH_K: 1.3, REACH_K: 1.33, JUMP: 0.4, RISE: 0.3, G: 9.81,
};

const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const unit = ([x, y]) => { const n = Math.hypot(x, y); return n ? [x / n, y / n] : [0, 0]; };
const avg2 = (x, y) => (x + y) / 2;
const armOf = (a) => RACE.ARM_MIN + RACE.ARM_SPAN * heightOf(a);

/* The way round a disc (centre O, radius r) from D to P: straight if the
   line misses it; otherwise along the tangents and the arc between. A
   point inside the disc is reached at its edge. (Scalars: it runs for
   every defender at every point of every pass weighed.) */
function around(dx, dy, px, py, ox, oy, r) {
  const dOx = dx - ox, dOy = dy - oy, dO = Math.sqrt(dOx * dOx + dOy * dOy);
  if (dO <= r) return Math.hypot(px - dx, py - dy);
  let qx = px, qy = py, qO = Math.hypot(px - ox, py - oy);
  if (qO < r) { const k = qO ? r / qO : 0; qx = ox + (px - ox) * k; qy = oy + (py - oy) * k; qO = r; }
  const vx = qx - dx, vy = qy - dy, L2 = vx * vx + vy * vy;
  if (!L2) return 0;
  let t = (-dOx * vx - dOy * vy) / L2;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const nx = dx + vx * t - ox, ny = dy + vy * t - oy;
  if (nx * nx + ny * ny >= r * r - 1e-9) return Math.sqrt(L2);
  const a1 = Math.acos(Math.min(1, r / dO)), a2 = Math.acos(Math.min(1, r / qO));
  const cos = ((dOx / dO) * ((qx - ox) / qO) + (dOy / dO) * ((qy - oy) / qO));
  const between = Math.acos(clamp(cos, -1, 1));
  return Math.sqrt(dO * dO - r * r) + Math.sqrt(Math.max(0, qO * qO - r * r)) + r * Math.max(0, between - a1 - a2);
}

/* Which way she runs for a lead. Across is towards the middle of the court
   (or, from the middle, the ball's side). */
function leadDir(A, lead, ball) {
  if (lead === 'forward') return [1, 0];
  if (lead === 'roll') return unit(sub(POST, A));
  if (lead === 'back') return [-1, 0];
  if (lead === 'out') return unit(sub(ball, A));
  if (lead === 'hold') return [0, 0];
  const dy = GRID.W / 2 - A[1];
  return [0, Math.abs(dy) > 1 ? Math.sign(dy) : Math.sign(ball[1] - A[1]) || 1];
}

/* The race for receiver `bib` making `lead`, to be caught in `band`.
   `opts.markerAt` puts her marker somewhere else (to weigh a stance);
   `opts.lob` throws it high. */
/* How long a pass to her would fly from where she stands (the lead cycle's
   timing, chain.js leadPhase). */
export function flightGuess(court, S, bib) {
  const A = court.atk[bib], ball = court.atk[S.carrier] || court.ball;
  return A && ball ? dist(A, ball) / RACE.PASS_SPEED : K_FLIGHT0;
}
const K_FLIGHT0 = 0.55;

export function raceFor(court, S, bib, band, lead, opts = {}) {
  const A = court.atk[bib];
  const ball = court.atk[S.carrier] || court.ball;
  if (!A || !ball) return null;
  const a = S.attack[bib], sit = S.situation;
  const inCircle = band === 4;
  lead ||= inCircle ? 'hold' : 'across';
  const holds = lead === 'hold';
  const late = court.wait?.atk?.[bib] || 0;
  /* Her disguise: the dummy she sells before she goes. It costs her the
     time it takes (FEINT) and holds her marker for as long as she is taken
     in by it (DISGUISE, less the better she reads a lead). A plain lead
     (show for it) sells nothing. */
  const disguise = opts.plain || opts.double ? 0 : (inCircle ? grasp(a, 'circleWork') : grasp(a, 'leadTiming')) * attentionOf(a, sit);
  const cut = late + (opts.late || 0) + RACE.FEINT * disguise + RACE.CUT_MIN + RACE.CUT_SPAN * (1 - clamp(eff(a, holds ? 'holding' : 'leading', bib, sit), 0, 1));
  const run = runSpeed(a, bib, sit) * RACE.BURST * Math.max(0, RACE.LEAD - cut);
  const u = leadDir(A, lead, ball);
  const [lo, hi] = bandSpan(band);
  /* The double move (a brief: work the circle): first RACE.DOUBLE seconds
     the other way, which her marker follows once she has reacted to it;
     then the real lead, from there, against a marker who has to react
     again. The dummy is the double move itself. */
  let M0 = opts.markerAt || court.def[OPPOSITE[bib]];
  let From = A;
  if (opts.double && M0) {
    const back = runSpeed(a, bib, sit) * RACE.BURST * RACE.DOUBLE;
    From = keepLegal('atk', bib, [A[0] - u[0] * back, A[1] - u[1] * back]);
    const dm0 = S.defence[OPPOSITE[bib]];
    const r0 = dm0 ? avg2(clamp(eff(dm0, 'marking', OPPOSITE[bib], null), 0, 1), grasp(dm0, 'denyFront')) * attentionOf(dm0, null) : 0.5;
    const follow = Math.max(0, RACE.DOUBLE - (RACE.REACT_MIN + RACE.REACT_SPAN * (1 - r0))) * runSpeed(dm0, OPPOSITE[bib], null) * RACE.BURST;
    const moved = dist(A, From);
    const k = moved ? Math.min(1, follow / moved) : 0;
    M0 = keepLegal('def', OPPOSITE[bib], [M0[0] + (From[0] - A[0]) * k, M0[1] + (From[1] - A[1]) * k]);
    /* Following the dummy, she carries on the wrong way while she reacts to
       the cut back, slowing to a stop (half her speed over her reaction). */
    if (follow > 0) {
      const carry = runSpeed(dm0, OPPOSITE[bib], null) * RACE.BURST * (RACE.REACT_MIN + RACE.REACT_SPAN * (1 - r0)) / 2;
      M0 = keepLegal('def', OPPOSITE[bib], [M0[0] - u[0] * carry, M0[1] - u[1] * carry]);
    }
  }
  let C = keepLegal('atk', bib, [From[0] + u[0] * run, From[1] + u[1] * run]);
  C = keepLegal('atk', bib, [clamp(C[0], lo + 0.05, hi - 0.05), C[1]]);
  const dBib = OPPOSITE[bib];
  const M = M0;
  /* She takes it at arm's length on the side away from her marker. */
  const away = M ? unit(sub(C, M)) : unit(sub(ball, C));
  /* On her weak hand she reaches less far, the more one-sided she is
     (her hand matters more the more skilled she is: handSalience). Facing
     the post, her right is +y. */
  const strong = handOf(a?.player) === 'L' ? -1 : 1;
  const weakSide = away[1] * strong < 0 ? Math.abs(away[1]) : 0;
  const arm = armOf(a) * (1 - RACE.WEAK_REACH * weakSide * handSalience(a, 'leading', bib, sit));
  const T = [C[0] + away[0] * arm * 0.7, C[1] + away[1] * arm * 0.7];
  /* Holding her space, the seal is as wide as she wins the push: her
     holding and height against her marker's marking and height. */
  const dm = S.defence[dBib], dSit0 = sit ? { ...sit, gap: -(sit.gap || 0) } : null;
  const push = holds ? clamp(0.5 + (clamp(eff(a, 'holding', bib, sit), 0, 1) + heightOf(a)) / 2
    - (dm ? (clamp(eff(dm, 'marking', dBib, dSit0), 0, 1) + heightOf(dm)) / 2 : 0.5), 0, 1) : 0;
  const body = RACE.BODY + RACE.SEAL_SPAN * push;
  const lob = !!opts.lob;
  const flight = Math.max(0.2, dist(ball, T) / (lob ? RACE.LOB_SPEED : opts.speed || RACE.PASS_SPEED));
  const release = RACE.LEAD - flight;
  const dSit = sit ? { ...sit, gap: -(sit.gap || 0) } : null;
  let sep = Infinity, marker = Infinity;
  const lanes = {};
  for (const db of ATTACK_BIBS) {
    const d = S.defence[db];
    let D = db === dBib ? M : court.def[db];
    if (!D || !d) continue;
    if (OPPOSITE[S.carrier] === db) continue; // on the passer: the tip, in the chain
    if (opts.gone?.includes(db)) continue;    // broke early, out of the lane
    const mine = db === dBib;
    const attD = attentionOf(d, dSit);
    const read = mine
      ? avg2(clamp(eff(d, 'marking', db, dSit), 0, 1), grasp(d, 'denyFront')) * attD
      : avg2(clamp(eff(d, 'intercepting', db, dSit), 0, 1), grasp(d, 'helpCover')) * attD;
    const wait = court.wait?.def?.[db] || 0;
    let react = wait + RACE.REACT_MIN + RACE.REACT_SPAN * (1 - read) + (mine ? RACE.DISGUISE * disguise * (1 - clamp(read, 0, 1)) : 0);
    const v = runSpeed(d, db, dSit) * RACE.BURST;
    let start = Math.max(0, release);
    /* Her marker cannot see a pass before it is thrown. Until the release
       she shadows her player: once she has read the lead she runs to keep
       the place she had beside her (goal-side, in front), at her burst. At
       the release she sees the ball, reads it (as a help defender does) and
       goes for it from wherever the shadowing has left her. */
    if (mine) {
      const vA = runSpeed(a, bib, sit) * RACE.BURST;
      const leg = dist(From, C), uu = unit(sub(C, From));
      const ran = Math.min(leg, vA * Math.max(0, start - cut));
      const Ar = [From[0] + uu[0] * ran, From[1] + uu[1] * ran];
      const want = [Ar[0] + D[0] - From[0], Ar[1] + D[1] - From[1]];
      const can = v * Math.max(0, start - react);
      D = toward(D, want, Math.min(can, dist(D, want)));
      react = wait * (start > 0 ? 0 : 1) + RACE.REACT_MIN + RACE.REACT_SPAN * (1 - read);
    }
    const reach = armOf(d) + RACE.LUNGE;
    /* Too far from the ball's whole line to matter: skip her. */
    const lv = sub(T, ball), ll = Math.hypot(...lv) || 1;
    const tt = clamp(((D[0] - ball[0]) * lv[0] + (D[1] - ball[1]) * lv[1]) / (ll * ll), 0, 1);
    const dSeg = dist(D, [ball[0] + lv[0] * tt, ball[1] + lv[1] * tt]);
    if (start + react + Math.max(0, dSeg - reach) / v - RACE.LEAD >= RACE.CAP) { if (mine) marker = RACE.CAP; continue; }
    const tbx = ball[0] - D[0], tby = ball[1] - D[1];
    let bestCatch = Infinity, bestLane = Infinity;
    for (let i = 0; i <= RACE.STEPS; i++) {
      const s = i / RACE.STEPS;
      if (lob && s > RACE.LOB_LOW && s < 1 - RACE.LOB_LOW) continue;
      const px = ball[0] + (T[0] - ball[0]) * s, py = ball[1] + (T[1] - ball[1]) * s;
      const wx = px - D[0], wy = py - D[1];
      const turn = wx * tbx + wy * tby < 0 ? RACE.TURN : 0;
      const path = around(D[0], D[1], px, py, C[0], C[1], body);
      const m = start + react + turn + Math.max(0, path - reach) / v - (RACE.LEAD - (1 - s) * flight);
      if (mine || s >= RACE.CATCH_PART) { if (m < bestCatch) bestCatch = m; }
      else if (m < bestLane) bestLane = m;
    }
    bestCatch = Math.min(bestCatch, RACE.CAP);
    if (mine) marker = bestCatch;
    sep = Math.min(sep, bestCatch);
    if (!mine && bestLane < RACE.CAP) lanes[db] = bestLane;
  }
  sep = Math.min(sep, RACE.CAP);
  /* Her marker's margin on this lead, for the help sag (her own race only,
     not a variant the passer weighs). */
  if (!opts.speed && !opts.gone && !opts.markerAt) (court.margins ||= {})[bib] = { marker, sag: court.sagNow?.[dBib] || 0 };
  const first = Math.min(sep, ...Object.values(lanes));
  /* For the throw's aim (chain.js passOdds): how far, how fast, and how
     far she can reach for it. */
  return { catchAt: C, target: T, flight, lead, lob, marker, sep, first, lanes,
    dist: dist(ball, T), pace: lob ? RACE.LOB_SPEED : opts.speed || RACE.PASS_SPEED,
    /* Her reach for a ball off line: her arm, and as far as she can move to
       it while it flies once she has read it, up to a step and a lean. */
    reach: arm + Math.min(RACE.ADJUST, runSpeed(a, bib, sit) * RACE.BURST * Math.max(0, flight - RACE.REACT_MIN - RACE.REACT_SPAN * (1 - clamp(attentionOf(a, sit), 0, 1)))) };
}

/* THE TIP. The passer's marker stands off her (0.9 m, the rule) with her
   hands up: her arms cover the ball's line where it passes her. The passer
   releases from where she likes within her arm and a pivot (PIVOT), and so
   from the side away from her marker, less far on her weak hand. If the
   line still passes within the marker's arm, or close enough for her hands
   to get across in time, it can be tipped. Her time: her reaction to the
   release (slowed by the passer's fake, less the better she reads it) and
   the move across at HAND_SPEED. The ball's: the arm's swing (SWING) and
   its flight to her. Returns her margin in seconds (below zero, her hand
   gets there first), or null when the ball goes away from her or over her.
   A lob goes over her unless her hand, raised and with what jump she has
   time for, gets as high as the ball where it passes her. */
export function tipRace(court, S, target, opts = {}) {
  const pBib = S.carrier, mBib = OPPOSITE[pBib];
  const P = court.atk[pBib], M = court.def[mBib];
  const p = S.attack[pBib], d = S.defence[mBib];
  if (!P || !M || !p || !d || !target) return null;
  const L = dist(P, target);
  if (L < 0.01) return null;
  const u = unit(sub(target, P)), n = [-u[1], u[0]];
  const rel = sub(M, P);
  const along = rel[0] * u[0] + rel[1] * u[1];
  if (along <= 0 || along >= L) return null;
  const off = rel[0] * n[0] + rel[1] * n[1];
  const sit = S.situation, dSit = sit ? { ...sit, gap: -(sit.gap || 0) } : null;
  /* She releases on the side away from her marker: her right is +n. */
  const away = off >= 0 ? -1 : 1;
  const strong = handOf(p.player) === 'L' ? -1 : 1;
  const reachP = (armOf(p) * 0.7 + RACE.PIVOT) * (away === strong ? 1 : 1 - RACE.WEAK_REACH * handSalience(p, 'accuracy', pBib, sit));
  const gap = Math.abs(off) + reachP * (1 - along / L);
  const need = Math.max(0, gap - armOf(d));
  const read = avg2(clamp(eff(d, 'marking', mBib, dSit), 0, 1), clamp(eff(d, 'intercepting', mBib, dSit), 0, 1)) * attentionOf(d, dSit);
  const fake = avg2(clamp(eff(p, 'vision', pBib, sit), 0, 1), clamp(eff(p, 'decisions', pBib, sit), 0, 1)) * attentionOf(p, sit);
  const react = (court.wait?.def?.[mBib] || 0) + RACE.REACT_MIN + RACE.REACT_SPAN * (1 - read) + RACE.DISGUISE * fake * (1 - clamp(read, 0, 1));
  const ball = swingOf(p, pBib, sit) + along / (opts.pace || RACE.PASS_SPEED);
  if (opts.lob) {
    const cm = (x) => (x?.player?.heightCm || 175) / 100;
    const t = L / RACE.LOB_SPEED, tau = along / RACE.LOB_SPEED;
    const h0 = RACE.RELEASE_K * cm(p), h1 = RACE.CATCH_K * cm(opts.receiver);
    const vz = (h1 - h0) / t + RACE.G * t / 2;
    const hBall = h0 + vz * tau - RACE.G * tau * tau / 2;
    const hHand = RACE.REACH_K * cm(d) + RACE.JUMP * clamp((ball - react) / RACE.RISE, 0, 1);
    if (hHand < hBall) return null;
  }
  return react + need / RACE.HAND_SPEED - ball;
}

/* How long her throwing arm takes to let it go: a quick release is a skill. */
export const swingOf = (p, bib, sit) => RACE.SWING_MIN + RACE.SWING_SPAN * (1 - clamp(p ? eff(p, 'accuracy', bib, sit) : 0.5, 0, 1));
