/* THE CHOREOGRAPHY LAYER — turning an outcome into a picture.

   THE ONE SAFETY PROPERTY OF THIS BRANCH. Everything here is downstream of a
   resolved possession. A picture is SELECTED BY an outcome and can never
   influence one. `tests/emulate_guard.mjs` holds that: it resolves a match,
   generates every picture, resolves the same match again, and requires the two
   to be identical. Nothing in this file writes to a possession record.

   WHAT A PICTURE NOW CONTAINS. The first version drew four attackers and the
   three defenders marking them, starting already in the attacking third, with
   each girl allowed exactly one move. Six of the fourteen stood still for every
   highlight, the ball teleported between hands, turnovers and shots had no
   picture of their own, and away goals were drawn as home players shooting at
   the home post. This version draws the whole possession:

     1. CENTRE PASS. Whistle, a lead into the centre third, the ball worked into
        the attacking third.
     2. THE PATTERN. The set play's beats, as before. A girl may now move as
        many times as her script says, not just once.
     3. THE FINISH, which is where the outcome lives:
          goal / miss  the feed into the circle, the shooter's marker steps up
                       to defend the shot, the ball's flight; a miss comes off
                       the ring and is rebounded.
          turnover     each kind has its own picture: the interceptor stepping
                       into the line, a pass skidding out of court, a held ball,
                       a travelling landing, contact, a player over a line. The
                       other side then breaks the other way with the ball.

   A POSSESSION FROM THE PASS-CHAIN ENGINE (chain.js, the live engine since
   12 Dec 2026) replaces 1 and 2 with the chain itself: it starts where the
   ball was won (a centre pass, a rebound or interception in defence, a turn
   over in the middle or in their third), and every pass is drawn as played.
   The receiver leads into the zone the pass goes to, quickly if she won her
   lead and slowly if her marker stayed with her. The thrower holds the ball
   for as long as she took to decide, and the rest of the side moves up
   behind the ball. A recycle comes back out of the circle, and a lost pass
   stops where it was lost. The finish (3) is the same, on the chain's girls.

   All fourteen players are drawn every frame. The defenders chase rather than
   mirror: each one is pulled toward a goal-side spot on her opponent and closes
   only part of the gap each tick, so a sharp lead visibly gets an attacker
   free. Everybody off the ball drifts a little, because nobody in netball
   stands still. The ball holder does not drift: she can pivot, not run.

   COORDINATES. A picture is built with the attack going UP the court (toward
   y = COURT.l). An away possession is the same picture rotated half a turn;
   `toWorld` does that, so the model-side code never cares which way is up.

   Frames are `{ att: {bib: [x, y]}, def: {bib: [x, y]}, ball: [x, y],
   holder: 'att:GS' | 'def:GK' | null, flight: {from, to} | null }`. */

import { clamp, mulberry32 } from './content.js';

export const COURT = { w: 15.25, l: 30.5 };
export const POST = { x: COURT.w / 2, y: COURT.l };

const W = COURT.w;
const L = COURT.l;
const THIRD = L / 3;
const CIRCLE_R = 4.9;
const TOP = [W / 2, L];
const BOTTOM = [W / 2, 0];
const BIBS = ['GS', 'GA', 'WA', 'C', 'WD', 'GD', 'GK'];
const OPP = { GS: 'GK', GA: 'GD', WA: 'WD', C: 'C', WD: 'WA', GD: 'GA', GK: 'GS' };

/* Ticks. Shot flight matches the 0.85 s flight `CourtSVG` draws at 0.1 s a
   tick, so the ball and the dashed line arrive together. */
const FLIGHT = 3;
export const SHOT_TICKS = 9;
const T_WHISTLE = 4;
const T_CENTRE = 6;
const T_SECOND = 15;
const P0 = 19;
const P_SPAN = 34;

/* ---- small geometry ----------------------------------------------------- */

const ease = (u) => u * u * (3 - 2 * u);
const lerp2 = (a, b, u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const unit = (v) => {
  const d = Math.hypot(v[0], v[1]);
  return d < 1e-6 ? [0, 1] : [v[0] / d, v[1] / d];
};
const r2 = (q) => [+q[0].toFixed(2), +q[1].toFixed(2)];

/* Where each bib may go, for a side attacking UP the court. `circle` is the
   goal circle she may enter: the one she attacks, the one she defends, or
   neither. */
const ZONE = {
  GS: { y: [2 * THIRD, L], circle: 'attack' },
  GA: { y: [THIRD, L], circle: 'attack' },
  WA: { y: [THIRD, L], circle: null },
  C: { y: [0, L], circle: null },
  WD: { y: [0, 2 * THIRD], circle: null },
  GD: { y: [0, 2 * THIRD], circle: 'defend' },
  GK: { y: [0, THIRD], circle: 'defend' },
};

/* Keep a spot inside the bib's legal area. `team` is 'att' (attacking up) or
   'def' (attacking down). `free` skips the zone, for the one picture that is
   ABOUT a player being somewhere she should not be. */
function legalise(team, pos, pt, free = false) {
  let [x, y] = pt;
  if (!free) {
    const z = ZONE[pos];
    let [lo, hi] = z.y;
    if (team === 'def') [lo, hi] = [L - hi, L - lo];
    if (lo > 0) lo += 0.2;
    if (hi < L) hi -= 0.2;
    y = clamp(y, lo, hi);
    const circles = [
      { c: TOP, kind: team === 'att' ? 'attack' : 'defend' },
      { c: BOTTOM, kind: team === 'att' ? 'defend' : 'attack' },
    ];
    for (const { c, kind } of circles) {
      if (z.circle === kind) continue;
      let dx = x - c[0];
      let dy = y - c[1];
      let d = Math.hypot(dx, dy);
      if (d >= CIRCLE_R + 0.25) continue;
      if (d < 0.01) { dx = 0; dy = c[1] > 0 ? -1 : 1; d = 1; }
      const k = (CIRCLE_R + 0.3) / d;
      x = c[0] + dx * k;
      y = c[1] + dy * k;
    }
  }
  return [clamp(x, 0.35, W - 0.35), clamp(y, 0.35, L - 0.35)];
}

/* A picture coordinate in court coordinates for the side in possession. */
export function toWorld(q, attSide) {
  if (!q) return null;
  return attSide === 'home' ? [q[0], q[1]] : [W - q[0], L - q[1]];
}

/* ---- the set-up shapes -------------------------------------------------- */

/* At the centre pass: C in the centre circle, everyone else in her own goal
   third, ready to break on the whistle. */
const SET_ATT = {
  C: [W / 2, L / 2], GS: [7.2, 22.6], GA: [10.6, 21.1], WA: [4.4, 21.0],
  WD: [10.6, 9.3], GD: [4.8, 8.9],
};
const SET_DEF_GS = [7.8, 8.0];

/* The attacking-third shape a pattern starts from. */
const OPENING = { GS: [7.6, 27.4], GA: [10.4, 25.2], WA: [4.8, 25.6], C: [7.6, 23.0] };

/* ---- the chain's court ------------------------------------------------- */

/* Where a possession from the chain engine starts: `start` is its
   `p.start`, read from the attacking side's point of view. */
const CHAIN_START_ZONE = { centre: 'mid', back: 'back', mid: 'mid', front: 'front' };
const START_CUE = {
  back: (b) => `Ball won back — [att ${b}] brings it out`,
  mid: (b) => `Turned over in the middle — [att ${b}] has it`,
  front: (b) => `Won back in their third — [att ${b}] goes for goal`,
};

/* The side's shape while the ball is in each zone: up behind it, the
   shooters waiting ahead, the keeper at home. `legalise` keeps each girl in
   her own areas, so a spot here may be a little outside them. x is for the
   left-hand picture; `mx` mirrors it. */
const SHAPE = {
  back: {
    GS: [8.0, 21.6], GA: [10.6, 15.4], WA: [4.2, 14.2], C: [7.4, 11.4],
    WD: [11.9, 7.8], GD: [4.4, 5.6], GK: [7.6, 2.6],
  },
  mid: {
    GS: [8.2, 24.4], GA: [11.0, 19.6], WA: [3.6, 19.0], C: [8.4, 15.4],
    WD: [12.0, 12.0], GD: [4.6, 9.8], GK: [7.4, 6.0],
  },
  front: {
    GS: [8.4, 27.6], GA: [10.8, 23.8], WA: [3.2, 24.2], C: [8.6, 21.0],
    WD: [11.8, 16.8], GD: [5.0, 14.6], GK: [7.6, 8.8],
  },
};

/* Where she leads to, to take a pass into each zone. 'keep' is the ball
   back out of the circle to start again. A girl not listed for a zone uses
   the shape's spot. */
const LEAD_SPOT = {
  back: { GK: [5.8, 3.4], GD: [10.6, 5.8], WD: [3.4, 8.6], C: [9.6, 9.4] },
  mid: { GD: [4.2, 11.6], WD: [11.6, 13.6], C: [7.2, 16.4], WA: [3.0, 18.6], GA: [11.4, 18.8] },
  front: { GA: [11.2, 22.6], WA: [2.8, 23.8], C: [8.6, 21.6], GS: [8.0, 24.8] },
  circle: { GS: [8.2, 28.4], GA: [5.2, 27.0] },
  keep: { GA: [12.0, 23.4], WA: [3.0, 22.6], C: [7.0, 21.4], GS: [9.4, 25.0] },
};
function chainSpot(zone, bib, i, rng) {
  const spot = (LEAD_SPOT[zone] && LEAD_SPOT[zone][bib]) || (SHAPE[zone] || SHAPE.mid)[bib] || [W / 2, L / 2];
  /* A little different every time, and the second lead of a possession
     comes from the other side of her marker. */
  const flip = i % 2 ? -1 : 1;
  return [clamp(spot[0] + flip * (rng() - 0.5) * 2.4, 0.6, W - 0.6), spot[1] + (rng() - 0.5) * 1.6];
}

/* Named end points a script step can aim at. Kept small on purpose: a picture
   needs to be legible, not accurate. */
function resolveSpot(name, side) {
  const s = side === 'left' ? -1 : 1;
  switch (name) {
    case 'post': return [POST.x, POST.y - 1.2];
    case 'pocket': return [POST.x + s * 5.4, POST.y - 1.6];
    case 'far_pocket': return [POST.x - s * 5.4, POST.y - 1.6];
    case 'circle_edge': return [POST.x + s * 2.4, POST.y - 5.2];
    case 'top': return [POST.x, POST.y - 6.6];
    case 'wide': return [POST.x + s * 6.2, POST.y - 4.4];
    case 'clear_out': return [POST.x - s * 6.4, POST.y - 7.8];
    default: return [POST.x, POST.y - 4.0];
  }
}

/* THE PICTURES. One per tactic, plus a fallback for possessions with no tactic
   called. Each is a list of beats: who moves, where to, and when. Deliberately
   hand-written rather than derived from the simulation's role scripts. */
const PICTURES = {
  feed_the_pocket: {
    label: 'Feed the pocket',
    beats: [
      { at: 0.00, pos: 'GS', to: 'post', note: 'GS holds, keeper fronting' },
      { at: 0.10, pos: 'WA', to: 'pocket', note: 'WA drives to the pocket' },
      { at: 0.30, pos: 'GA', to: 'far_pocket', note: 'GA splits the circle' },
      { at: 0.45, pass: ['C', 'WA'], note: 'ball wide to the pocket' },
      { at: 0.52, pos: 'C', to: 'circle_edge', note: 'C follows her pass in' },
      { at: 0.70, pass: ['WA', 'GS'], note: 'flat ball in, under the arms' },
    ],
    shooter: 'GS',
  },
  overload_double_drive: {
    label: 'Overload double drive',
    beats: [
      { at: 0.00, pos: 'GA', to: 'circle_edge', note: 'GA holds her lead' },
      { at: 0.12, pos: 'WA', to: 'wide', note: 'WA drives hard, takes her marker' },
      { at: 0.34, pos: 'GA', to: 'pocket', note: 'GA counter-cuts into the space' },
      { at: 0.55, pass: ['C', 'GA'], note: 'ball to the counter-cut' },
      { at: 0.62, pos: 'C', to: 'top', note: 'C backs up at the top' },
      { at: 0.75, pass: ['GA', 'GS'], note: 'quick ball to the post' },
    ],
    shooter: 'GS',
  },
  clear_and_drive: {
    label: 'Clear and drive',
    beats: [
      { at: 0.00, pos: 'GA', to: 'clear_out', note: 'GA clears the circle' },
      { at: 0.25, pos: 'WA', to: 'circle_edge', note: 'WA drives into the space' },
      { at: 0.50, pass: ['C', 'WA'], note: 'ball into the cleared ground' },
      { at: 0.58, pos: 'C', to: 'circle_edge', note: 'C drives in behind her' },
      { at: 0.72, pass: ['WA', 'GS'], note: 'feed to the shooter' },
    ],
    shooter: 'GS',
  },
  screen_and_free: {
    label: 'Screen and free',
    beats: [
      { at: 0.00, pos: 'GA', to: 'post', note: 'GA sets the screen' },
      { at: 0.12, pos: 'C', to: 'top', note: 'C offers at the top' },
      { at: 0.22, pos: 'GS', to: 'circle_edge', note: 'GS runs off the screen' },
      { at: 0.50, pass: ['WA', 'GS'], note: 'ball to the free shooter' },
    ],
    shooter: 'GS',
  },
  split_line: {
    label: 'Split line',
    beats: [
      { at: 0.00, pos: 'WA', to: 'wide', note: 'WA splits left' },
      { at: 0.02, pos: 'GA', to: 'clear_out', note: 'GA splits right' },
      { at: 0.34, pass: ['C', 'WA'], note: 'pass to the split' },
      { at: 0.44, pos: 'C', to: 'top', note: 'C drives through to the circle edge' },
      { at: 0.62, pos: 'GS', to: 'post', note: 'GS holds the post' },
      { at: 0.72, pass: ['WA', 'GS'], note: 'straight down the court' },
    ],
    shooter: 'GS',
  },
  open_play: {
    label: 'Open play',
    beats: [
      { at: 0.05, pos: 'WA', to: 'circle_edge', note: 'WA offers at the edge' },
      { at: 0.12, pos: 'GA', to: 'wide', note: 'GA pulls wide' },
      { at: 0.30, pass: ['C', 'WA'], note: 'ball into the third' },
      { at: 0.38, pos: 'C', to: 'top', note: 'C follows the ball up' },
      { at: 0.55, pos: 'GS', to: 'post', note: 'GS takes up the post' },
      { at: 0.70, pass: ['WA', 'GS'], note: 'feed to the shooter' },
    ],
    shooter: 'GS',
  },
};

/* How a breakdown reads. */
const BREAKDOWNS = {
  intercept: 'read it and picked it off',
  bad_pass: 'thrown into traffic and out of court',
  held_ball: 'held too long, nobody free',
  footwork: 'stepped on the landing',
  contact: 'contact',
  offside: 'over the line',
};

/* Which bib a penalised breakdown belongs to. Shared with the adapter, which
   charges the infringement to this girl, so the one the picture shows doing it
   is the one who is penalised. */
export const BLAME = { held_ball: 'C', contact: 'GA', footwork: 'WA', offside: 'WD' };

/* ---- WHO IS INVOLVED IN A BREAKDOWN ------------------------------------- */

/* Read from the possession alone — no seed, no randomness — so the adapter can
   ask the same question when it credits an interception and get the girl the
   picture showed making it. */
function scriptPlan(p) {
  const script = PICTURES[p.tactic] || PICTURES.open_play;
  const cut = p.outcome === 'turnover' ? clamp(p.breakAt ?? 0.6, 0.15, 0.95) : 1;
  const passes = script.beats.filter((b) => b.pass);
  const first = passes[0]?.pass[0] || 'C';
  const before = passes.filter((b) => b.at <= cut);
  const holderAtCut = before.length ? before[before.length - 1].pass[1] : first;
  const next = passes.find((b) => b.at > cut);
  let target = next ? next.pass[1] : (p.shooter || script.shooter);
  if (target === holderAtCut) target = holderAtCut === 'GS' ? 'GA' : 'GS';
  return { script, cut, first, holderAtCut, target, shooter: p.shooter || script.shooter };
}

/* `winner` is the defending bib who ends up with the ball; `culprit` the
   attacking bib at fault, if anybody is. */
export function breakdownBibs(p) {
  if (!p || p.outcome !== 'turnover') return null;
  const cb = chainBreakdown(p);
  if (cb) return cb;
  const sp = scriptPlan(p);
  const kind = BREAKDOWNS[p.turnoverKind] ? p.turnoverKind : 'bad_pass';
  /* Lost to a girl's bad habit: she is the one who lost it, whatever the
     pattern would otherwise say. */
  if (p.lapse && p.lapse.side === 'atk') {
    const culprit = p.lapse.pos;
    return { kind, culprit, winner: kind === 'intercept' ? OPP[sp.target] : OPP[culprit], target: sp.target };
  }
  if (kind === 'intercept') return { kind, culprit: null, winner: OPP[sp.target], target: sp.target };
  if (kind === 'bad_pass') return { kind, culprit: sp.holderAtCut, winner: OPP[sp.target], target: sp.target };
  const culprit = BLAME[kind];
  return { kind, culprit, winner: OPP[culprit], target: sp.target };
}

/* The pass-chain engine (chain.js) records who really threw the ball that
   was lost, to whom, and who came away with it, so the possession answers
   for itself. `holder` is the girl with the ball when it went: the picture
   moves the ball to her first. A pass picked off is the defence being good,
   so nobody is the culprit; for everything else the girl on the ball is,
   unless a bad habit names someone else. */
function chainBreakdown(p) {
  const last = p.chain && p.chain[p.chain.length - 1];
  if (!last || last.ok) return null;
  const kind = BREAKDOWNS[p.turnoverKind] ? p.turnoverKind : 'bad_pass';
  const holder = last.thrower;
  const winner = (p.next && p.next.thrower) || OPP[last.receiver];
  const culprit = p.lapse && p.lapse.side === 'atk' ? p.lapse.pos : kind === 'intercept' ? null : holder;
  return { kind, culprit, winner, target: last.receiver, holder };
}

/* ---- WHO PASSED, AND WHO FED THE SHOOTER -------------------------------- */

/* The passes `buildPicture` draws, read from the possession alone, so a
   possession the court skipped is credited exactly as if it had been shown.
   `completed` is a list of [from, to] bibs; `failed` is the pass that was lost,
   if the possession ended on one; `feeder` is the bib whose pass the shooter
   caught. Mirrors the picture's own order: centre pass, the ball into the
   third, the pattern's passes up to the break, and the ball into the shooter. */
export function passPlan(p) {
  /* The chain engine's own passes, when it played the possession. */
  if (p.chain && p.chain.length) {
    const completed = p.chain.filter((c) => c.ok).map((c) => [c.thrower, c.receiver]);
    const last = p.chain[p.chain.length - 1];
    const failed = last.ok ? null : [last.thrower, last.receiver];
    const feeder = p.shooter && last.ok && last.receiver === p.shooter && last.thrower !== p.shooter ? last.thrower : null;
    return { completed, failed, feeder, shooter: p.shooter };
  }
  const sp = scriptPlan(p);
  const F = sp.first;
  const R1 = F === 'WA' ? 'GA' : 'WA';
  const completed = [['C', R1], [R1, F]];
  let holder = F;
  for (const b of sp.script.beats) {
    if (b.at > sp.cut) break;
    if (b.pass) { completed.push([b.pass[0], b.pass[1]]); holder = b.pass[1]; }
  }
  let failed = null;
  let feeder = null;
  if (p.outcome === 'turnover') {
    if (p.turnoverKind === 'intercept' || p.turnoverKind === 'bad_pass') failed = [holder, sp.target];
  } else {
    if (holder !== sp.shooter) completed.push([holder, sp.shooter]);
    for (let i = completed.length - 1; i >= 0; i--) {
      if (completed[i][1] === sp.shooter) { feeder = completed[i][0]; break; }
    }
  }
  return { completed, failed, feeder, shooter: sp.shooter };
}

/* ---- MOVEMENT ----------------------------------------------------------- */

/* Walk one player through her waypoints. A waypoint that falls while she has
   the ball waits until she has released it — she can pivot, not run — unless
   it is marked `travel`, which is the footwork picture. */
function runWaypoints(team, pos, start, list, D, isHolding = () => false) {
  const ws = [...list].sort((a, b) => a.t - b.t);
  const out = [];
  let cur = [...start];
  let active = null;
  let pending = null;
  let qi = 0;
  for (let t = 0; t <= D; t++) {
    while (qi < ws.length && ws[qi].t <= t) pending = ws[qi++];
    const hold = isHolding(t);
    if (hold && active && !active.travel) { pending = pending || active.src; active = null; }
    if (pending && (!hold || pending.travel)) {
      const raw = typeof pending.to === 'function' ? pending.to(cur) : pending.to;
      active = {
        from: [...cur], to: legalise(team, pos, raw, pending.free),
        t0: t, dur: pending.dur, travel: pending.travel, src: pending,
      };
      pending = null;
    }
    if (active) {
      const u = clamp((t - active.t0) / active.dur, 0, 1);
      cur = lerp2(active.from, active.to, ease(u));
      if (u >= 1) active = null;
    }
    out.push(cur);
  }
  return out;
}

/* Who has the ball, tick by tick, from the ball plan. */
function holdersOf(plan, D) {
  const items = [...plan].sort((a, b) => a.t0 - b.t0);
  const out = new Array(D + 1).fill(null);
  items.forEach((it, i) => {
    const end = i + 1 < items.length ? items[i + 1].t0 - 1 : D;
    for (let t = it.t0; t <= Math.min(end, D); t++) {
      if (it.kind === 'hold') out[t] = it.key;
      else if (it.kind === 'pass') out[t] = t === it.t0 ? it.from : t >= it.t1 ? it.to : null;
      else if (it.kind === 'path') {
        out[t] = t === it.t0 && typeof it.a === 'string' ? it.a : t >= it.t1 ? (it.then || null) : null;
      }
    }
  });
  return { items, holders: out };
}

/* ---- BUILD A PICTURE ---------------------------------------------------- */

/* Turn one resolved possession into keyframes the court view can play.
   `p` is READ-ONLY. Nothing in this function writes to it, and nothing it
   returns is fed back into the model. */
export function buildPicture(p, opts = {}) {
  const { seed = 1 } = opts;
  const rng = mulberry32(((p.index + 1) * 2654435761 + seed) >>> 0);
  const side = rng() < 0.5 ? 'left' : 'right';
  const s = side === 'left' ? -1 : 1;
  const mx = (pt) => [W / 2 + s * (pt[0] - W / 2), pt[1]];

  const sp = scriptPlan(p);
  const { script, cut } = sp;
  const F = sp.first;
  const R1 = F === 'WA' ? 'GA' : 'WA';
  const exec = typeof p.execution === 'number' ? p.execution : 0.6;

  /* A raggedly executed pattern is drawn ragged: the girls arrive late and a
     little off their spots, and their markers stay tighter. This is the
     display READING `execution` and `suited`, never setting them. */
  const slop = p.tactic ? (1 - exec) * 1.4 : 0.7;
  const lag = p.tactic ? (1 - exec) * 0.10 : 0.06;
  const gap = (p.suited && p.tactic ? 1.5 : 0.8) + (p.tactic ? 0.9 * exec : 0.3);
  const jit = () => (rng() - 0.5) * 2 * slop;

  const events = [];
  /* A possession from the pass-chain engine (chain.js) is drawn pass by pass,
     as it was played; one without a chain is drawn from its set play. */
  const chain = p.chain && p.chain.length ? p.chain : null;
  const ballPlan = [{ kind: 'hold', t0: 0, key: `att:${chain ? chain[0].thrower : 'C'}` }];
  const wp = { GS: [], GA: [], WA: [], C: [], WD: [], GD: [] };
  if (chain) wp.GK = [];   // the keeper brings the ball out too
  const defGsWp = [];
  const overrides = Object.fromEntries(BIBS.map((b) => [b, []]));

  const go = (pos, t, to, dur = 7, o = {}) => {
    wp[pos].push({ t, to, dur, travel: !!o.travel, free: !!o.free });
  };
  const key = (k) => (k.includes(':') ? k : `att:${k}`);
  const pass = (t, from, to, note, o = {}) => {
    const fl = o.flight || FLIGHT;
    ballPlan.push({ kind: 'pass', t0: t, t1: t + fl, from: key(from), to: key(to) });
    events.push({ t, kind: 'pass', from: key(from), to: key(to), note, cue: o.cue });
    return t + fl;
  };

  let holder, lastCatch, lastBeat;
  let stop = false;
  const startAt = {};
  if (chain) {
    /* THE CHAIN. Each pass as it was played: the receiver leads into the zone
       the pass goes to (a sharp lead quickly, a smothered one slowly, so her
       marker stays with her), the thrower holds the ball for as long as she
       took to decide, and everyone else shifts up the court behind the ball.
       A recycle comes back out of the circle; a lost pass stops where it was
       lost, and the finish below draws how. */
    const startZone = CHAIN_START_ZONE[p.start] || 'mid';
    const first = chain[0].thrower;
    for (const pos of Object.keys(wp)) {
      startAt[pos] = p.start === 'centre' && SET_ATT[pos] ? mx(SET_ATT[pos]) : mx(SHAPE[startZone][pos]);
    }
    if (p.start !== 'centre') startAt[first] = mx(chainSpot(startZone, first, 0, rng));
    else startAt.GK = mx(SHAPE.back.GK);
    if (p.start === 'centre') {
      events.push({ t: 0, kind: 'setup', cue: script.label === 'Open play' ? 'Centre pass' : `${script.label}` });
      events.push({ t: T_WHISTLE, kind: 'whistle', note: 'centre pass', cue: 'Whistle — centre pass' });
    } else {
      events.push({ t: 0, kind: 'setup', cue: START_CUE[p.start] ? START_CUE[p.start](first) : `[att ${first}] has it` });
    }
    holder = first;
    lastCatch = p.start === 'centre' ? T_CENTRE - 1 : 2;
    lastBeat = lastCatch;
    let zoneNow = startZone;
    chain.forEach((c, i) => {
      if (stop) return;
      const think = clamp(Math.round(2 + 3 * (c.hold || 0)), 2, 12);
      const dur = c.lead > 0.4 ? 4 : c.lead < -0.4 ? 9 : 6;
      /* She breaks on the whistle at a centre pass, otherwise as soon as the
         last pass is caught; the ball goes once she is nearly there. */
      const leadT = i === 0 && p.start === 'centre' ? T_WHISTLE : lastCatch + 1;
      const throwT = Math.max(i === 0 && p.start === 'centre' ? T_CENTRE : lastCatch + think, leadT + dur - FLIGHT + 1);
      const spot = chainSpot(c.step === 'keep' && c.zone === 'front' ? 'keep' : c.step === 'cp' ? 'mid' : c.zone, c.receiver, i, rng);
      if (wp[c.receiver]) go(c.receiver, leadT, mx([spot[0] + jit() * 0.3, spot[1] + jit() * 0.3]), dur);
      /* The rest of the side moves up behind the ball (or back, for a recycle). */
      const shape = SHAPE[c.zone === 'circle' ? 'front' : c.zone] || SHAPE.mid;
      if (c.zone !== zoneNow || i === 0) {
        for (const pos of Object.keys(wp)) {
          if (pos === holder || pos === c.receiver) continue;
          go(pos, lastCatch + 1, mx(shape[pos]), 9);
        }
        zoneNow = c.zone;
      }
      if (c.hold > 1.6 && i > 0) {
        events.push({ t: lastCatch + 2, kind: 'pressure', cue: `[att ${holder}] holds it — nothing on yet` });
      }
      if (!c.ok) {
        /* Lost: the finish draws this pass and what became of it. */
        lastBeat = Math.max(lastBeat, throwT - 2);
        stop = true;
        return;
      }
      const cue = c.step === 'cp' ? `[att ${c.thrower}] finds [att ${c.receiver}] on the lead`
        : c.step === 'keep' ? `Back out to [att ${c.receiver}] — start again`
          : c.panic ? `[att ${c.thrower}] gets rid of it — to [att ${c.receiver}]`
            : c.zone === 'circle' ? `Into the circle — [att ${c.receiver}]`
              : c.lead > 0.6 ? `[att ${c.receiver}] gets clear — [att ${c.thrower}] finds her`
                : `[att ${c.thrower}] to [att ${c.receiver}]`;
      lastCatch = pass(throwT, c.thrower, c.receiver, c.step === 'cp' ? 'centre pass' : c.step, { cue });
      lastBeat = lastCatch;
      holder = c.receiver;
    });
  } else {
    /* 1. CENTRE PASS --------------------------------------------------------- */
    events.push({ t: 0, kind: 'setup', cue: script.label === 'Open play' ? 'Centre pass' : `${script.label}` });
    events.push({ t: T_WHISTLE, kind: 'whistle', note: 'centre pass', cue: 'Whistle — centre pass' });
    go(R1, T_WHISTLE, mx(R1 === 'WA' ? [W / 2 - 3.6, 18.0] : [W / 2 + 3.4, 18.4]), 4);
    pass(T_CENTRE, 'C', R1, 'centre pass', { cue: `[att C] finds [att ${R1}] on the lead` });
    go('C', T_CENTRE + 1, mx([W / 2 + 0.8, 21.9]), 7);
    if (F !== 'C') go(F, 8, mx(F === 'WA' ? [W / 2 - 3.0, 22.6] : [W / 2 + 3.0, 22.4]), 6);
    lastCatch = pass(T_SECOND, R1, F, 'into the attacking third', {
      cue: `[att ${R1}] moves it on to [att ${F}]`,
    });

    go('GS', T_WHISTLE, mx([W / 2 + 0.6, 25.4]), 8);
    go('GS', 13, mx(OPENING.GS), 6);
    if (R1 !== 'GA' && F !== 'GA') {
      go('GA', T_WHISTLE + 1, mx([W / 2 + 3.0, 23.2]), 8);
      go('GA', 14, mx(OPENING.GA), 6);
    }
    go(R1, T_SECOND + 2, mx(OPENING[R1]), 7);
    if (F !== 'C') go('C', T_SECOND + 1, mx(OPENING.C), 6);

    /* The back line comes up behind the play and keeps offering. */
    go('WD', T_WHISTLE, mx([W / 2 + 3.2, 13.8]), 8);
    go('WD', 18, mx([W / 2 + 3.6, 18.8]), 9);
    go('WD', 34, mx([W / 2 + 1.4, 19.6]), 10);
    go('GD', T_WHISTLE + 1, mx([W / 2 - 2.8, 12.2]), 8);
    go('GD', 21, mx([W / 2 - 1.6, 17.0]), 9);
    go('GD', 38, mx([W / 2 - 3.2, 18.4]), 10);

    /* Their shooter waits at the far end for a turnover. */
    defGsWp.push({ t: 8, to: mx([W / 2 - 1.0, 9.4]), dur: 10 });
    defGsWp.push({ t: 32, to: mx([W / 2 + 1.4, 8.8]), dur: 12 });

    /* 2. THE PATTERN --------------------------------------------------------- */
    holder = F;
    lastBeat = P0;
    const beatT = (at) => Math.round(P0 + (at + lag) * P_SPAN);
    for (const b of script.beats) {
      if (b.at > cut) break;
      const t = Math.max(beatT(b.at), b.pass ? lastCatch + 1 : 0);
      lastBeat = Math.max(lastBeat, t);
      if (b.pos) {
        const spot = resolveSpot(b.to, side);
        go(b.pos, t, [spot[0] + jit(), spot[1] + jit()], 8);
        events.push({ t, kind: 'move', pos: b.pos, note: b.note, cue: b.note });
      }
      if (b.pass) {
        lastCatch = pass(t, b.pass[0], b.pass[1], b.note, { cue: b.note });
        holder = b.pass[1];
      }
    }
  }

  /* The other side breaks the other way with the ball; ours turn and chase. */
  const breakAway = (tWin, winner) => {
    const outlet = winner === 'C' ? 'WD' : 'C';
    for (const pos of BIBS) {
      if (pos === winner) continue;
      const dy = 4 + rng() * 3;
      overrides[pos].push({
        t0: tWin + 1, dur: pos === outlet ? 4 : 8,
        to: (ctx) => { const q = ctx.def(pos, tWin); return [q[0] + (rng() - 0.5) * 2, q[1] - dy]; },
      });
    }
    for (const pos of Object.keys(wp)) {
      go(pos, tWin + 2, (cur) => [cur[0], cur[1] - 3.5], 8);
    }
    pass(tWin + 5, `def:${winner}`, `def:${outlet}`, 'outlet', {
      cue: `[def ${winner}] gets it away — [def ${outlet}] takes it up the court`,
    });
  };

  /* 3. THE FINISH ---------------------------------------------------------- */
  let D;
  let shotInfo = null;
  if (p.outcome !== 'turnover') {
    const shooter = sp.shooter;
    /* The girl who really fed her, when the engine says. */
    const feeder = p.chain ? passPlan(p).feeder : null;
    if (feeder && holder !== feeder && holder !== shooter && wp[feeder]) {
      lastCatch = pass(Math.max(lastCatch + 2, lastBeat + 1), holder, feeder, 'to the feeder', { cue: `Out to [att ${feeder}]` });
      holder = feeder;
    }
    if (holder !== shooter) {
      lastCatch = pass(Math.max(lastCatch + 2, lastBeat + 1), holder, shooter, 'into the shooter', {
        cue: 'Into the circle',
      });
      holder = shooter;
    }
    const catchT = lastCatch;

    /* A shot is only legal from inside the circle, and a picture should look
       like one. Her last move before the catch is pulled inside it and made
       early enough to finish before the ball arrives. */
    const before = wp[shooter].filter((w) => w.t < catchT);
    const latest = Math.max(1, catchT - 9);
    for (const w of before) if (w.t > latest) w.t = latest;
    let last = before.sort((a, b) => a.t - b.t).pop();
    if (!last) { last = { t: latest, to: [W / 2, L - 2.6], dur: 7 }; wp[shooter].push(last); }
    if (typeof last.to !== 'function') {
      const d = Math.hypot(last.to[0] - TOP[0], last.to[1] - TOP[1]);
      if (d > 4.0) {
        const u = unit(sub(last.to, TOP));
        last.to = [TOP[0] + u[0] * 3.4, TOP[1] + u[1] * 3.4];
      }
    }
    last.dur = Math.min(last.dur, 8);

    const shotT = catchT + 4;
    const made = p.outcome === 'goal';
    const marker = OPP[shooter];
    const target = made ? [...TOP] : [W / 2 + (rng() < 0.5 ? -1 : 1) * 0.45, L - 0.35];

    overrides[marker].push({
      t0: catchT - 1, dur: 3,
      to: (ctx) => {
        const a = ctx.att(shooter, catchT);
        const u = unit(sub(TOP, a));
        return [a[0] + u[0] * 0.95, a[1] + u[1] * 0.95];
      },
    });
    events.push({
      t: catchT, kind: 'defend', pos: marker, note: 'defending the shot',
      cue: `[att ${shooter}] has it in the circle — [def ${marker}] up to defend the shot`,
    });
    events.push({
      t: shotT, kind: 'shot', pos: shooter, made, target,
      note: made ? 'goal' : 'off the ring', cue: `[att ${shooter}] shoots…`,
    });
    ballPlan.push({ kind: 'path', t0: shotT, t1: shotT + SHOT_TICKS, a: `att:${shooter}`, b: target, then: null });
    shotInfo = { t: shotT, pos: shooter, made, target };

    const tLand = shotT + SHOT_TICKS;
    if (made) {
      events.push({ t: tLand, kind: 'goal', cue: 'GOAL — [att ' + shooter + ']' });
      for (const pos of Object.keys(wp)) {
        if (pos !== shooter) go(pos, tLand + 1, (cur) => [cur[0], cur[1] - 2.5], 8);
      }
      for (const pos of BIBS) {
        overrides[pos].push({
          t0: tLand + 2, dur: 8,
          to: (ctx) => { const q = ctx.def(pos, tLand); return [q[0], q[1] - 2.0]; },
        });
      }
      D = tLand + 16;
    } else {
      const rs = rng() < 0.5 ? -1 : 1;
      const reb = [W / 2 + rs * (1.2 + rng() * 1.2), L - 1.6 - rng() * 1.4];
      const other = shooter === 'GS' ? 'GA' : 'GS';
      overrides[marker].push({ t0: tLand - 1, dur: 4, to: () => reb });
      overrides[OPP[other]].push({ t0: shotT + 2, dur: 6, to: () => [reb[0] - 0.5 * rs, reb[1] + 0.4] });
      go(other, shotT + 2, [reb[0] + 0.9 * rs, reb[1] - 1.0], 6);
      go(shooter, tLand, [reb[0] - 0.8 * rs, reb[1] - 0.7], 4);
      ballPlan.push({ kind: 'path', t0: tLand, t1: tLand + 3, a: target, b: reb, then: `def:${marker}` });
      events.push({ t: tLand, kind: 'miss', cue: 'Off the ring!' });
      events.push({ t: tLand + 3, kind: 'rebound', pos: marker, cue: `[def ${marker}] takes the rebound` });
      breakAway(tLand + 3, marker);
      D = tLand + 3 + 14;
    }
  } else {
    const bb = breakdownBibs(p);
    let H = holder;
    /* The chain names who had the ball: get it to her first. */
    if (bb.holder && bb.holder !== H && BIBS.includes(bb.holder)) {
      lastCatch = pass(Math.max(lastCatch + 2, lastBeat + 1), H, bb.holder, 'moved on', { cue: `To [att ${bb.holder}]` });
      H = bb.holder; holder = H;
    }
    const X = bb.culprit && wp[bb.culprit] ? bb.culprit : null;   // the girl penalised, drawn doing it
    const tT = chain ? Math.max(lastCatch + 2, lastBeat + 2) : Math.max(Math.round(P0 + cut * P_SPAN), lastCatch + 2, lastBeat + 2);
    const winner = bb.winner;
    const R = bb.target;
    const note = BREAKDOWNS[bb.kind];
    let tWin;

    switch (bb.kind) {
      case 'intercept': {
        overrides[winner].push({
          t0: tT - 1, dur: FLIGHT + 1,
          to: (ctx) => lerp2(ctx.att(H, tT), ctx.att(R, tT + FLIGHT), 0.62),
        });
        ballPlan.push({ kind: 'pass', t0: tT, t1: tT + FLIGHT, from: `att:${H}`, to: `def:${winner}` });
        events.push({ t: tT, kind: 'pass', from: `att:${H}`, to: `att:${R}`, cue: `[att ${H}] looks for [att ${R}]…` });
        tWin = tT + FLIGHT;
        events.push({
          t: tWin, kind: 'turnover', turnoverKind: bb.kind, by: winner,
          note, cue: `INTERCEPTED — [def ${winner}] ${note}`,
        });
        break;
      }
      case 'held_ball': {
        const c = X || 'C';
        const tH = H === c ? tT : pass(tT, H, c, `back to ${c}`, { cue: `Back to [att ${c}]` });
        overrides[OPP[c]].push({
          t0: tH - 1, dur: 3,
          to: (ctx) => { const q = ctx.att(c, tH); const u = unit(sub(TOP, q)); return [q[0] + u[0] * 0.95, q[1] + u[1] * 0.95]; },
        });
        events.push({ t: tH + 1, kind: 'pressure', cue: `[att ${c}] looks for an option — nobody is free` });
        events.push({
          t: tH + 6, kind: 'turnover', turnoverKind: bb.kind, by: winner,
          note, cue: 'WHISTLE — held ball, over three seconds. Free pass.',
        });
        tWin = pass(tH + 7, `att:${c}`, `def:${winner}`, 'free pass', { flight: 4 });
        break;
      }
      case 'footwork': {
        const c = X || 'WA';
        const tH = H === c ? tT : pass(tT, H, c, `to ${c}`, { cue: `To [att ${c}]` });
        go(c, tH + 1, (cur) => [cur[0] + 0.7 * s, cur[1] + 1.3], 2, { travel: true });
        events.push({
          t: tH + 3, kind: 'turnover', turnoverKind: bb.kind, by: winner,
          note, cue: `WHISTLE — stepping. [att ${c}] moved her landing foot. Free pass.`,
        });
        tWin = pass(tH + 5, `att:${c}`, `def:${winner}`, 'free pass', { flight: 4 });
        break;
      }
      case 'contact': {
        const c = X || 'GA', d = OPP[c];
        go(c, tT, (cur) => { const u = unit(sub(TOP, cur)); return [cur[0] + u[0] * 2.0, cur[1] + u[1] * 2.0]; }, 3);
        overrides[d].push({
          t0: tT + 1, dur: 2,
          to: (ctx) => { const g = ctx.att(c, tT + 3); return [g[0] + 0.3, g[1] + 0.35]; },
        });
        events.push({
          t: tT + 3, kind: 'turnover', turnoverKind: bb.kind, by: winner,
          note, cue: `WHISTLE — contact, [att ${c}] into [def ${d}]. Penalty pass.`,
        });
        tWin = pass(tT + 5, `att:${H}`, `def:${winner}`, 'penalty pass', { flight: 3 });
        break;
      }
      case 'offside': {
        const c = X || 'WD';
        /* The WD over the transverse line, as before; anyone else a stride
           into a third or a circle she may not enter. */
        go(c, tT - 3, c === 'WD' ? (cur) => [cur[0], 2 * THIRD + 1.3] : (cur) => [cur[0], Math.min(L - 0.5, cur[1] + 2.5)], 4, { free: true });
        events.push({
          t: tT + 1, kind: 'turnover', turnoverKind: bb.kind, by: winner,
          note, cue: `WHISTLE — offside, [att ${c}] ${c === 'WD' ? 'over the transverse line' : 'where she may not go'}. Free pass.`,
        });
        tWin = pass(tT + 3, `att:${H}`, `def:${winner}`, 'free pass', { flight: 3 });
        break;
      }
      default: { /* bad_pass */
        if (wp[R]) go(R, tT + 1, (cur) => [cur[0] < W / 2 ? cur[0] - 2.2 : cur[0] + 2.2, cur[1] + 0.6], 4);   // the GK has no run
        const outPt = (ctx) => {
          const a = ctx.att(H, tT);
          const r = ctx.att(R, tT + 4);
          const u = unit(sub(r, a));
          return [r[0] < W / 2 ? -0.4 : W + 0.4, clamp(r[1] + u[1] * 3, 1, L - 1)];
        };
        ballPlan.push({ kind: 'path', t0: tT, t1: tT + 5, a: `att:${H}`, b: outPt, then: null });
        events.push({ t: tT, kind: 'pass', from: `att:${H}`, to: `att:${R}`, cue: `[att ${H}] forces it toward [att ${R}]…` });
        events.push({
          t: tT + 5, kind: 'turnover', turnoverKind: bb.kind, by: winner,
          note, cue: 'BAD PASS — out of court. Their throw-in.',
        });
        overrides[winner].push({
          t0: tT + 3, dur: 5,
          to: (ctx) => { const q = outPt(ctx); return [clamp(q[0], 0.4, W - 0.4), q[1]]; },
        });
        ballPlan.push({ kind: 'path', t0: tT + 8, t1: tT + 9, a: outPt, b: (ctx) => ctx.def(winner, tT + 9), then: `def:${winner}` });
        tWin = tT + 9;
      }
    }
    breakAway(tWin, winner);
    D = tWin + 14;
  }

  /* ---- TRACKS ----------------------------------------------------------- */

  const { items: ballItems, holders } = holdersOf(ballPlan, D);
  const att = {};
  for (const pos of Object.keys(wp)) {
    att[pos] = runWaypoints('att', pos, startAt[pos] || mx(SET_ATT[pos]), wp[pos], D,
      (t) => holders[t] === `att:${pos}`);
  }
  const defGs = runWaypoints('def', 'GS', mx(SET_DEF_GS), defGsWp, D);

  /* Defenders: each pulled toward a goal-side spot on her opponent, closing
     only part of the gap per tick, so a sharp lead gets free and the marker
     arrives late. On the ball she closes to the legal 0.9 m. */
  const SHADOW = { GK: 'GS', GD: 'GA', WD: 'WA', C: 'C', WA: 'WD', GA: 'GD' };
  const def = Object.fromEntries(BIBS.map((b) => [b, []]));
  const attGK = chain ? [...att.GK] : [];
  const at = (arr, t) => arr[clamp(t, 0, arr.length - 1)];
  const ctx = {
    att: (pos, t) => at(pos === 'GK' ? attGK : att[pos], t),
    def: (pos, t) => at(def[pos], t),
  };
  for (const pos of BIBS) overrides[pos].sort((a, b) => a.t0 - b.t0);

  for (let t = 0; t <= D; t++) {
    for (const pos of BIBS) {
      let desired;
      let k = 0.4;
      if (pos === 'GS' && !chain) { desired = defGs[t]; k = 1; }
      else {
        const tgt = chain && pos === 'GS' ? 'GK' : SHADOW[pos];
        const A = att[tgt][t];
        const onBall = holders[t] === `att:${tgt}`;
        const g = onBall ? 0.95 : gap;
        const u = unit(sub(TOP, A));
        desired = legalise('def', pos, [A[0] + u[0] * g, A[1] + u[1] * g]);
        if (onBall) k = 0.6;
      }
      const prev = t ? def[pos][t - 1] : desired;
      let q = t ? lerp2(prev, desired, k) : desired;
      let ov = null;
      for (const o of overrides[pos]) if (o.t0 <= t) ov = o;
      if (ov) {
        if (!ov.resolved) {
          ov.from = prev;
          ov.resolved = legalise('def', pos, typeof ov.to === 'function' ? ov.to(ctx) : ov.to);
        }
        q = lerp2(ov.from, ov.resolved, ease(clamp((t - ov.t0) / ov.dur, 0, 1)));
      }
      def[pos].push(q);
    }
    /* Our keeper stands between their waiting shooter and our post (unless
       the chain has her in the play, when she has her own track). */
    if (chain) continue;
    const G = def.GS[t];
    const u = unit(sub(BOTTOM, G));
    const want = legalise('att', 'GK', [G[0] + u[0] * 1.0, G[1] + u[1] * 1.0]);
    attGK.push(t ? lerp2(attGK[t - 1], want, 0.4) : want);
  }
  if (!chain) att.GK = attGK;

  /* ---- LIFE: nobody off the ball stands still --------------------------- */

  const phase = {};
  BIBS.forEach((b, i) => { phase[`att:${b}`] = i * 1.7 + rng() * 6; phase[`def:${b}`] = i * 2.3 + rng() * 6; });
  const near = (k, t) => {
    let d = 5;
    for (let j = Math.max(0, t - 4); j <= Math.min(D, t + 4); j++) {
      if (holders[j] === k) d = Math.min(d, Math.abs(j - t));
    }
    return d;
  };
  const fin = { att: {}, def: {} };
  for (const team of ['att', 'def']) {
    const src = team === 'att' ? att : def;
    for (const pos of BIBS) {
      const k = `${team}:${pos}`;
      const amp = team === 'att' ? 0.3 : 0.2;
      fin[team][pos] = src[pos].map((q, t) => {
        const f = Math.min(1, near(k, t) / 4);
        if (f === 0) return r2(q);
        const ph = phase[k];
        return r2([
          clamp(q[0] + Math.sin(t * 0.55 + ph) * amp * f, 0.3, W - 0.3),
          clamp(q[1] + Math.cos(t * 0.41 + ph * 1.3) * amp * 0.8 * f, 0.3, L - 0.3),
        ]);
      });
    }
  }

  /* ---- THE BALL --------------------------------------------------------- */

  const P = (k, t) => { const [team, pos] = k.split(':'); return at(fin[team][pos], t); };
  const endpoint = (spec, t) => (typeof spec === 'string' ? P(spec, t)
    : typeof spec === 'function' ? spec(ctx) : spec);
  const ball = new Array(D + 1);
  const flight = new Array(D + 1).fill(null);
  ballItems.forEach((it, i) => {
    const end = i + 1 < ballItems.length ? ballItems[i + 1].t0 - 1 : D;
    for (let t = it.t0; t <= Math.min(end, D); t++) {
      if (it.kind === 'hold') ball[t] = P(it.key, t);
      else if (it.kind === 'pass') {
        if (t < it.t1) {
          ball[t] = lerp2(P(it.from, it.t0), P(it.to, it.t1), (t - it.t0) / (it.t1 - it.t0));
          flight[t] = { from: it.from, to: it.to };
        } else ball[t] = P(it.to, t);
      } else {
        if (t < it.t1) ball[t] = lerp2(endpoint(it.a, it.t0), endpoint(it.b, it.t1), (t - it.t0) / (it.t1 - it.t0));
        else ball[t] = it.then ? P(it.then, t) : endpoint(it.b, it.t1);
      }
    }
  });

  const frames = [];
  for (let t = 0; t <= D; t++) {
    const fa = {};
    const fd = {};
    for (const pos of BIBS) { fa[pos] = fin.att[pos][t]; fd[pos] = fin.def[pos][t]; }
    frames.push({ att: fa, def: fd, ball: r2(ball[t]), holder: holders[t], flight: flight[t] });
  }

  return {
    label: script.label,
    tactic: p.tactic,
    suited: p.suited,
    side,
    duration: D,
    frames,
    events: events.sort((a, b) => a.t - b.t),
    outcome: p.outcome,
    shot: shotInfo,
  };
}

/* ---- WHAT GETS SHOWN ---------------------------------------------------- */

/* Everything that led to a goal, plus enough breakdowns to teach the manager
   why a tactic is failing. Uneventful middles are skipped. */
export function selectHighlights(match, opts = {}) {
  const { side = 'home', maxBreakdowns = 6 } = opts;
  const mine = match.possessions.filter((p) => p.side === side);
  const goals = mine.filter((p) => p.outcome === 'goal');
  const rest = mine.filter((p) => p.outcome !== 'goal')
    .sort((a, b) => b.notability - a.notability)
    .slice(0, maxBreakdowns);
  return [...goals, ...rest].sort((a, b) => a.index - b.index);
}
