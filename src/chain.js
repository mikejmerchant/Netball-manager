/* THE PASS-CHAIN MODEL — the game's match engine.

   Spec: docs/pass-chain-engine.md. Visualiser: chain.html.

   WHERE IT SITS. It resolves one possession as a chain of passes and returns
   what came of it, with a `chain` trace of every state it visited and why.
   `chain-live.js` plays a whole match with it, `emulate-match.js` is the
   adapter the UI drives, and `picture.js` draws the passes that really
   happened. The engine the game launched with, where a possession was a single
   draw, was taken out on 28 Dec 2026 (`emulate.js` keeps what this reads).

   WHAT IT KEEPS FROM THE EMULATION BRANCH, on purpose:
     - the moment (the defence's picture) and the tactic call, drawn the same
       way: drilling changes what the side does together (which play,
       how well run, how well they know each other's runs), never a
       player's skill;
     - a suited play is worth real value and a wrong one run faithfully costs;
     - bad habits (`player.lapses`) bite at the moment that matters;
     - the calibration targets: ~112 possessions, 40-60 goals, about two in
       three shots scored, about 20-26 turnovers a side.

   THE COURT IN FOUR ZONES. The chain is not the same everywhere:
     defensive third   getting it out: the opposition's shooters press, and the
                       first ball over the line (the CLEAR) has its own risks;
     centre third      transit, and the centre pass;
     attacking third   the feeder on the circle edge and the shooters working
                       for position: the ball into the circle is a FEED, with
                       its own types (flat, lob, bounce) and its own defenders;
     circle            the shooter with the ball: shoot (and from where), pass
                       across to the other shooter, or recycle it out.

   THE STATE (what makes it Markov): who has the ball, which band of the court
   it is in, how free she was when she caught it, how long she has held it,
   which play is running and at which step, who passed last (give-and-go,
   clearing), which lapse is still to show, and how many passes have been made
   (a zone defence tires of a patient attack). Nothing else is remembered.

   Pure and seeded: every draw comes from the rng passed in. No DOM. */

import { GRID, newCourt, advanceCourt, courtFrame, raceFor, raceWhy, markSpot, handOver, breakEarly, flightGuess, tipRace, turnToPost, shotDistance, swingOf, outfox, centre, groundOf, bandOfCell, cellDist, RACE, isSpare, zoneOn, edgeOn, zoneRelease, zoneCatch, markerOf, onBall, pressureOf } from './court-grid.js';
import { classify } from './zone.js';
import { TACTICS, INSTRUCTIONS, POS_KEY_ATTRS, HAND_LEFT_RATE, clamp, handOf, instructionOutcome } from './content.js';
import { fitFactor, temperamentOnCourt, trustConfidence, MOMENTS } from './emulate.js';

/* ---- THE COURT, AS FIVE BANDS ------------------------------------------- */

/* Always seen from the attacking side: 0 is the circle it defends, 4 the one
   it shoots into. A defender's band is the same physical place, so the
   pairings mirror cleanly (a GS in band 4 is marked by a GK in band 4). */
export const BANDS = ['D circle', 'D third', 'Centre third', 'A third', 'A circle'];
export const THIRD_OF_BAND = [0, 0, 1, 2, 2];
/* Which part of the chain runs with the ball in each band. */
export const ZONE_OF_BAND = ['D', 'D', 'C', 'A', 'CIRCLE'];
export const ZONES = { D: 'Defensive third', C: 'Centre third', A: 'Attacking third', CIRCLE: 'Shooting circle' };

/* The rules of netball, in the attacking side's frame. A defender's legal
   bands are the mirror of her bib's (GK = 4 - GS's), which is the same set
   as her opposite number's, so a marker can always follow her player. */
export const LEGAL = {
  GS: [3, 4], GA: [2, 3, 4], WA: [2, 3], C: [1, 2, 3], WD: [1, 2], GD: [0, 1, 2], GK: [0, 1],
};
export const OPPOSITE = { GS: 'GK', GA: 'GD', WA: 'WD', C: 'C', WD: 'WA', GD: 'GA', GK: 'GS' };
export const ATTACK_BIBS = ['GS', 'GA', 'WA', 'C', 'WD', 'GD', 'GK'];

/* The ball may not cross a whole third without being touched. */
export const legalPass = (from, to) => Math.abs(THIRD_OF_BAND[from] - THIRD_OF_BAND[to]) <= 1;

/* Where each attacker stands, given where the ball is: the attack pushes
   forward, inside what the rules allow. Shape, not physics — the separation
   score carries the rest. */
const AHEAD = { GS: 2, GA: 1, WA: 1, C: 0, WD: -1, GD: -1, GK: -2 };
export function bandOf(bib, ball, ahead = AHEAD[bib]) {
  const want = clamp(ball + ahead, 0, 4);
  const legal = LEGAL[bib];
  let best = legal[0];
  for (const b of legal) if (Math.abs(b - want) < Math.abs(best - want)) best = b;
  return best;
}

/* Team intent (the sideline's priority) moves the WA and GA. Attacking, the
   GA hangs high, pinning their GD, and is in the circle as soon as the ball is
   out of defence, a second GS; the WA hovers at the top of the centre third
   and breaks into the pocket. Defending,
   the WA stays level with the ball and the GA, who has dropped into the
   centre third to screen, feeds from the edge: she gets into the circle only
   by working a double-lead (`S.gaIn`, rolled in resolveChain), which a long
   passing chain gives her time for and a counter-attack does not.
   Balanced, nothing moves. */
const INTENT_AHEAD = { defence: { WA: 0 } };

/* THE GA'S ROLE (a team tactic, on the court). How a side uses its GA, as
   three levers, each low, mid or high, and each a thing she physically
   does:
     scoring     who works the post in the circle: low, the GS always (the
                 GA at the top of the circle); mid, the pair rotate: each
                 time the ball comes into the attacking third the post goes
                 to whichever wins it against her marker; high, the GA (the
                 GS holds at the top, the rebound option).
     creative    where she waits once the ball is in the attacking third
                 (in the centre third she is on the edge, a pass ahead):
                 low, in the circle at once; mid, on the edge for the ball's
                 first pass in the third, then in; high, on the edge, a
                 feeder, cutting in only once a shooter has it in the
                 circle.
     transition  her part in the centre pass and the first two passes: low,
                 she does not break for the first pass (she goes to the
                 attacking third for the second); mid, one of the four who
                 break for it; high, she starts the centre pass on the
                 centre's stronger side (the WA takes the other) and stays
                 out of the circle, a link, for the first two passes.
   And the decoy: outside the circle she runs away from the ball and is no
   option, and her GD goes with her unless she reads the run (outfox).
   Her share of the shots, feeds and centre passes follows from the role;
   nothing is fitted to it. 'secondary' is the engine without a role. Their
   names on screen, and how a computer's coach picks one: content.js,
   GA_ROLE_CHOICES. */
export const GA_ROLES = {
  scorer: { scoring: 'high', creative: 'low', transition: 'mid' },
  dual: { scoring: 'mid', creative: 'low', transition: 'mid' },
  playmaker: { scoring: 'low', creative: 'high', transition: 'mid' },
  link: { scoring: 'low', creative: 'mid', transition: 'high' },
  secondary: { scoring: 'low', creative: 'low', transition: 'mid' },
  decoy: { scoring: 'low', creative: 'low', transition: 'low', decoy: true },
};
/* THE C'S ROLE (a team tactic, on the court). Where she supports the ball
   from when a team-mate has it:
     ahead   bands ahead of the ball, as far as the C may go;
     row     rows ahead of it, inside that band (court-grid.js
             attackTarget). Under 0, she is behind it.
   Attacking, she is a pass ahead all the way, to the circle edge. Holding,
   she comes up with the ball but stays behind it, the pass back. Nothing is
   added to anyone's odds: where she stands when the ball is lost is where
   the next possession starts from (handOver), and her marker went with her.
   Balanced is the engine without a role. Their names on screen, and how a
   computer's coach picks one: content.js, C_ROLE_CHOICES. */
export const C_ROLES = {
  attacking: { ahead: 1, row: 2 },
  balanced: { ahead: 0, row: 2 },
  holding: { ahead: 0, row: -2 },
};
/* The first and second phases of an attack: its first two passes. */
const LINK_PASSES = 2;
export function placeOf(S, bib) {
  const intent = S.atkEmphasis;
  /* Her brief without the ball: go, on the break. */
  const shift = !K.GEO && offA(S, bib, 'go_at_once') && onBreak(S) ? 1 : 0;
  let b = bandOf(bib, S.ball, (INTENT_AHEAD[intent]?.[bib] ?? AHEAD[bib]) + shift);
  /* The C's role (on the court): ahead of the ball, or behind it. */
  if (bib === 'C' && S.c) b = bandOf(bib, S.ball, S.c.ahead);
  /* The GA's role (on the court): where she waits. */
  if (bib === 'GA' && S.ga) {
    const early = (S.passes || 0) < LINK_PASSES;
    b = bandOf(bib, S.ball, 1);
    if (S.ga.transition === 'high' && early) b = Math.min(b, 3);
    if (S.ga.transition === 'low' && early && S.ball <= 2) b = 3;
    if (S.ball === 3 && (S.ga.creative === 'high' || (S.ga.creative === 'mid' && !(S.thirdPasses > 0)))) b = Math.min(b, 3);
  }
  /* Attacking first, the WD and GD step up level with the ball once it is
     out of the defensive third: two more options to keep it moving, and
     two fewer girls behind it when it is lost. */
  if (K.GEO && intent === 'attack' && (bib === 'WD' || bib === 'GD') && S.ball >= 2) return Math.max(b, bandOf(bib, S.ball, 0));
  /* On the court the GA reads whether she is needed near the ball
     (S.gaSpare: two team-mates are already options level with it or
     ahead). Defending first, she stays on the edge to recycle the ball only
     when she is needed; attacking first, she goes on ahead only when she is
     not. */
  if (K.GEO && intent && bib === 'GA') {
    if (intent === 'defence') return S.ball === 3 && !S.gaSpare && !S.gaIn ? 3 : b;
    if (intent === 'attack' && S.gaSpare && S.ball <= 2) return 3;
    return b;
  }
  if (intent === 'defence' && bib === 'GA' && !S.gaIn) return Math.min(b, 3);
  /* Attacking, the GA hangs high: across the attacking transverse line while
     the ball is in the defensive third, in the circle once it is out. The WA
     hovers at the top of the centre third, a pass away, and cuts on (her
     usual shape, plus HIGH_CUT on the break). */
  if (intent === 'attack' && bib === 'GA') return S.ball <= 1 || S.gaHold === false ? 3 : 4;
  /* Their attacking intent: their GA hangs high and pins this side's GD in
     her own defensive third, so she cannot step up to help clear. */
  if (!K.GEO && S.defEmphasis === 'attack' && bib === 'GD') return Math.min(b, 1);
  return b;
}

/* The GD is free to help in the circle when the GA she marks is no threat
   there: out of the circle and not on the ball. A GA feeding from the edge
   keeps her busy; a GA standing at the edge, or deep, does not. */
export function gdFree(S) {
  return !!S.defence.GD && !!S.bands && S.bands.GA !== 4 && S.carrier !== 'GA';
}

/* A defensive screen takes time to form: from nothing when the ball has just
   been lost, from half when the other side restarts with a centre pass
   (everyone starts at the lines), full after SCREEN_SET_SECS of their
   possession (the chain's seconds: CLOCK.LIVE, 2.5, of the match clock's
   each, so about 3 s). A quick break or a quick centre pass beats it before
   it sets. */
export function screenSet(S) {
  return clamp((S.counter ? 0 : K.SCREEN_CENTRE) + (S.clock || 0) / K.SCREEN_SET_SECS, 0, 1);
}

/* A side hanging high has its WA and GA up the court when it loses the ball.
   For the first UNSET_SECS of the other side's break, its defence is not set:
   beat the first press and the circle is short of numbers. */
export function caughtHigh(S) {
  return S.defEmphasis === 'attack' && S.counter ? clamp(1 - (S.clock || 0) / K.UNSET_SECS, 0, 1) : 0;
}

/* Protecting a lead, prioritising defence: how much she wants to run the
   clock, 0..1. Full once the lead is what the computer would protect
   (max(MANAGE_GAP, MANAGE_PER_MIN x minutes left), as aiIntent); a fraction
   of that for a smaller lead; nothing when level or behind. */
export function protecting(S) {
  const sit = S.situation;
  if (S.atkEmphasis !== 'defence' || !sit || sit.left == null || !(sit.margin > 0)) return 0;
  return clamp(sit.margin / Math.max(K.MANAGE_GAP, K.MANAGE_PER_MIN * sit.left / 60), 0, 1);
}

/* ATTENTION: how well she keeps watching. Her temperament in the match
   situation moves it further than it moves her skills (ATTN_MOOD: a nervy
   girl in a tight last quarter watches worse than she runs), and it fades
   with tiredness as her head does. `situation` is HER side's. */
export function attentionOf(a, situation) {
  if (!a) return 1;
  const fade = MENTAL_FADE[a.player.hidden?.temperament || 'steady'] ?? 0.05;
  return clamp(1 + K.ATTN_MOOD * (moodOf(a.player, situation) - 1) - fade * (a.fatigue || 0), 0.4, 1.2);
}

/* THE DUEL: where the marker stands, and where the receiver goes.

   Along the court, + is toward the goal the attack shoots at. A marker
   stands goal-side (her back to her own goal, the attacker in front) or
   fronts (ball-side, between the attacker and the passer; lateral when the
   ball is level). Her `denyFront` sets how often she fronts; a zone always
   plays goal-side; just after a turnover she has no stance yet.

   Neither stance gives anyone a step. Each blinds someone. Goal-side, the
   marker sees the lead and the attacker cannot see which shoulder she will
   come round, or when. Fronting, the marker cannot see the run behind her.
   So the stance decides which contest is played, and skill decides it:

   - sighted: a lead the marker can see. The receiver's leading, driving
     and speed, and her disguise (leadTiming, as well as her attention lets
     her), against the marker's speed and intercepting and her read
     (denyFront), which sight makes less dependent on attention.
   - blind: a run the marker cannot see. Her read is all attention.
   - body: a lead into her marker. Holding, driving and height against
     marking, intercepting and height.
   - speed: no stance yet. Legs against legs.

   A tired or rattled marker reads and reacts worse (attention, ATTN_W).

   Where the marker ends up decides the catch: between the ball and the
   receiver ('path') she contests it more easily; behind the receiver
   ('behind') she must come round her; level ('side'), neither.

   Ground: a lead back takes the catch a band nearer her own end, if her bib
   may go there. She chooses her lead from what she thinks of each contest
   (read through noise: leadTiming and attention), the ground, and what her
   side is taught: a patient side shows for the ball, a fast side runs. Returns null with no marker. In the circle the
   same contests are the keeper's against the shooter's (circleDuel). */
function duelParts(S, a, bib, d, dBib) {
  const aSit = S.situation, dSit = mirror(aSit);
  const attA = attentionOf(a, aSit), attD = attentionOf(d, dSit);
  const A = (keys) => avg(keys.map((k) => eff(a, k, bib, aSit)));
  const D = (keys) => avg(keys.map((k) => eff(d, k, dBib, dSit))) * (1 - K.ATTN_W * (1 - attD));
  /* `mod.commit`: a set move made early (INS_COMMIT), where she has her
     position before the marker has hers. */
  const gap = (contest, leadKeys, disguise, mod = {}) => (mod.commit || 0) + gap0(contest, leadKeys, disguise);
  const gap0 = (contest, leadKeys, disguise) => {
    const read = grasp(d, 'denyFront');
    if (contest === 'speed') return A(['speed']) - D(['speed']);
    if (contest === 'body') return avg([A(['holding', 'driving']), heightOf(a)]) - avg([D(['marking', 'intercepting']), heightOf(d)]);
    const w = K.TIMING_W;
    const mine = (1 - w) * A(leadKeys) + w * disguise * attA;
    const hers = contest === 'sighted'
      ? (1 - w) * D(['speed', 'intercepting']) + w * read * (0.5 + 0.5 * attD)
      : (1 - w) * D(['speed', 'marking']) + w * read * attD;
    return mine - hers;
  };
  return { attA, gap };
}

/* A brief that sets what she does in the duel (her stance, or her lead).
   It overrides the team's intent and plans. Within her understanding she
   carries it out; stretched, only some of the time (INS_STRETCH_DO), and
   otherwise she plays her own game; floundering, she tries it and mistimes
   it, paying its cost without its point. */
function duelBrief(rng, S, side, bib, keys) {
  const key = (side === 'atk' ? S.ins : S.defIns)?.[bib];
  if (!key || !keys.includes(key)) return null;
  const agent = (side === 'atk' ? S.attack : S.defence)[bib];
  const grade = instructionOutcome(agent.player, key);
  /* On the court (GEO) a brief is an action she has, to use when she
     judges it helps; how well she knows it is how cleanly she does it
     (RACE.MISTIME of hesitation floundering, half of it stretched). */
  if (geoOn(S)) return { key, grade, mistimed: grade === 'flounders', late: grade === 'flounders' ? RACE.MISTIME : grade === 'stretched' ? RACE.MISTIME / 2 : 0 };
  if (grade === 'stretched' && (rng ? rng() : 0) >= K.INS_STRETCH_DO) return null;
  return { key, grade, mistimed: grade === 'flounders' };
}

/* The marker's stance: her brief first, then the team's picture, then her
   own read. "Stay goal-side" plays goal-side,
   even on the other side's break, when nobody else has a stance yet.
   Mistimed, she is caught half in front: every lead is out of her sight.
   "Force her onto her weak side" leaves the stance to her and travels with
   it (`weak`). Outside the circle, with no brief or picture to follow, she
   reads the duel ('read': duelOf chooses). */
function stanceOf(rng, S, bib, d, inCircle) {
  const db = duelBrief(rng, S, 'def', OPPOSITE[bib], DENY_INS);
  const weak = db?.key === 'force_her_weak_side' ? db : null;
  const sets = db && !weak;
  /* On the court (GEO) her brief is one more place she can stand, weighed
     with the others (duelOf, circleDuel). */
  if (geoOn(S) && db) {
    if (!inCircle) return { stance: 'read', brief: db };
    const pF = sig(K.FRONT_BIAS + K.FRONT_SLOPE * (grasp(d, 'denyFront') - 0.5));
    return { stance: (rng ? rng() : 0.5) < pF ? 'front' : 'goal', brief: db };
  }
  if (sets && db.mistimed) return { stance: 'muddled', brief: db };
  if (sets && db.key === 'stay_goalside') return { stance: 'goal', brief: db };
  /* On the court (GEO) a marker caught out by the turnover is simply not there yet. */
  if (!geoOn(S) && S.counter && (S.clock || 0) < K.STANCE_SET) return { stance: 'none', brief: weak };
  /* Defending first, the keepers sit goal-side (the band engine). On the
     court they read the circle as ever: every marker already stands where
     her player's lead is worth least to the attack. */
  if (!geoOn(S) && inCircle && S.defEmphasis === 'defence') return { stance: 'goal', brief: weak };
  if (inCircle && S.moment === 'fronted' && bib === 'GS') return { stance: 'front', brief: weak };
  /* A zone guards space: on the band engine, goal-side of whoever comes
     into it. On the court she stands in her place in the shape
     (court-grid.js, zone.js) and reads whoever stands where she stands as
     any marker would (duelOf). */
  if (!geoOn(S) && !inCircle && S.defPlan?.defenceStyle === 'zone') return { stance: 'goal', brief: weak };
  if (!inCircle) return { stance: 'read', brief: weak };
  /* On the court (GEO) a keeper reads the circle as any marker reads her
     duel: where the ball is, where her shooter is (circleDuel). */
  if (geoOn(S)) return { stance: 'read', brief: weak };
  const pFront = sig(K.FRONT_BIAS + K.FRONT_SLOPE * (grasp(d, 'denyFront') - 0.5));
  return { stance: (rng ? rng() : 0.5) < pFront ? 'front' : 'goal', brief: weak };
}

/* The receiver's briefs, outside the circle:
   - "Show for the ball": the plain lead. She makes the lead that suits the
     contest she is in, every time, early (INS_COMMIT) and in the passer's
     eyeline, with none of the guesswork (LEAD_NOISE) of a girl who cannot
     time a lead or has lost her head. The price is her disguise: her marker
     knows where she is going. For a poor or nervy leader, not a clever one.
   Timing her lead is not a brief: she does it as well as she understands it
   (leadTiming), always. The double-lead is a team play (Overload / double
   drive), not a brief. */
export function duelOf(rng, S, bib, band) {
  const a = S.attack[bib];
  if (!a || !S.defence[OPPOSITE[bib]]) return null;
  if (band >= 4) return circleDuel(rng, S, bib, band, a, S.defence[OPPOSITE[bib]], OPPOSITE[bib]);
  /* Her marker: her opposite number. In a zone on the court (markerOf),
     whoever of the shape stands where she stands reads her as her marker
     would; with nobody on her (`loose`) there is no stance to read: the
     shape's defenders go for the ball from where they stand. */
  const zm = geoOn(S) && zoneOn(S) ? markerOf(S, S.grid, bib) : OPPOSITE[bib];
  const loose = zm == null;
  const dBib = zm || OPPOSITE[bib], d = S.defence[dBib];
  const st = loose ? { stance: 'goal', brief: null } : dBib === OPPOSITE[bib] ? stanceOf(rng, S, bib, d, false) : { stance: 'read', brief: null };
  const dBrief = st.brief;
  const { attA, gap } = duelParts(S, a, bib, d, dBib);
  const ab = duelBrief(rng, S, 'atk', bib, LEAD_INS);
  const sideP = Math.sign(S.ball - band);
  let stance = st.stance;
  /* Which side of the receiver the marker is on: +1 goal-side, sideP fronting. */
  let sideD = null;
  let denyDir = null;
  const setStance = (x) => { stance = x; sideD = goalish(x) ? 1 : x === 'front' ? sideP : null; };
  setStance(stance);
  const contestOf = (dir) => {
    if (stance === 'muddled') return 'blind';
    if (sideD == null) return 'speed';
    if (goalish(stance)) return dir === 1 ? 'body' : 'sighted';
    if (sideP === 0) return dir === 0 ? 'body' : 'blind';
    return dir === sideP ? 'body' : dir === -sideP ? 'blind' : 'sighted';
  };
  /* Where she ends up against the ball's line. On the ball's side she is in
     its path for any lead but the run away behind her, which leaves her
     behind the catch, blind. On the far side she sees it all and comes
     round when she chooses: level with the catch, whatever the lead. */
  const pathOf = (dir) => {
    if (sideD == null) return 'side';
    if (sideP === 0) return stance === 'front' ? (dir === 0 ? 'path' : 'behind') : 'side';
    if (sideD === sideP) return dir === -sideP ? 'behind' : 'path';
    return 'side';
  };
  const style = S.atkPlan?.attackStyle;
  const shows = ab?.key === 'show_for_it' && !ab.mistimed;
  const noise = shows ? 0 : K.LEAD_NOISE * (1 - grasp(a, 'leadTiming') * Math.min(1, attA));
  const disguise = ab?.mistimed || shows ? 0 : grasp(a, 'leadTiming');
  const mod = { commit: shows ? K.INS_COMMIT : 0 };
  /* On the court (GEO) showing for it is a lead she has, the plain one:
     towards the ball, no dummy. She makes it when she reads that it wins
     her more than her own lead. */
  const geoShow = geoOn(S) && ab?.key === 'show_for_it';
  const circleWorth = geoOn(S) ? (r, room) => leadWorth(S, bib, r, K.GEO_SCALE * room) : null;
  const pick = (m, free, noisy = true, only = null) => {
    let best = null;
    for (const [lead, dir, plain] of [['back', -1, false], ['across', 0, false], ['forward', 1, false], ...(geoShow ? [['back', -1, true], ['across', 0, true], ['forward', 1, true]] : [])]) {
      if (!free && sideP && dir === -sideP) continue;
      /* Showing for the ball, she comes towards it: no run away. */
      if ((geoOn(S) ? plain : shows) && sideP && dir === -sideP) continue;
      if ((only === 'own' && plain) || (only === 'brief' && !plain)) continue;
      let back = dir === -1 && LEGAL[bib].includes(band - 1) && legalPass(S.ball, band - 1) ? -1 : 0;
      const contest = contestOf(dir);
      const path = pathOf(dir);
      /* On the court (GEO) she runs the lead that wins her the race to the
         catch; where her marker stands is in the race. On the board a lead
         goes to a neighbouring cell, over a band's line if she may stand
         there: back a band, or forward one short of the circle (the circle
         is the circle duel's), never out of the centre third on a centre
         pass's first catch. */
      let geoRace = null;
      if (geoOn(S)) {
        const fwd = dir === 1 && !S.centreFirst && band + 1 <= 3 && LEGAL[bib].includes(band + 1) && legalPass(S.ball, band + 1);
        const bands = S.centreFirst ? [band] : [band + back, ...(fwd ? [band + 1] : []), ...(back ? [band] : [])];
        geoRace = raceFor(S.grid, S, bib, band + back, lead, { bands, markerAt: S.markAt, lob: stance === 'front' && path === 'behind', plain: plain || !!ab?.mistimed, late: plain ? ab.late : 0, worthAt: circleWorth });
        back = geoRace.band - band;
      }
      const z = geoOn(S)
        ? K.GEO_SCALE * geoRace.sep
        : K.DUEL_SLOPE * gap(contest, ['leading', 'driving', 'speed'], disguise, m);
      let score;
      if (geoOn(S)) {
        /* On the court she leads where she is worth most to the passer (leadWorth):
           the ball's odds of reaching her, as she reads the race, times what
           it is worth where she would catch it, less what losing it there
           would cost. Forward is worth more when she can get free there;
           coming short is worth more when the forward leads are contested. */
        let zs = z;
        if (style === 'patient' && dir === sideP) zs += K.PATIENT_LEAD * S.atkPull;
        if (style === 'fast' && dir === 1) zs += K.FAST_LEAD * S.atkPull;
        if (rng && noisy) zs += gauss(rng) * noise;
        score = leadWorth(S, bib, geoRace, zs);
      } else {
        score = z + K.GROUND_PULL * Math.min(0, back) + K.PATH_FEAR * (path === 'behind' ? 1 : path === 'path' ? -1 : 0);
        if (style === 'patient' && dir === sideP) score += K.PATIENT_LEAD * S.atkPull;
        if (style === 'fast' && dir === 1) score += K.FAST_LEAD * S.atkPull;
        if (rng && noisy) score += gauss(rng) * noise;
      }
      if (!best || score > best.score) best = { lead, contest, z, band: band + back, path, lob: stance === 'front' && path === 'behind', score, plain, race: geoRace };
    }
    return best;
  };
  /* Her own read: for each stance, the lead this girl would make against
     it and where that leaves the marker; she takes the stance that does
     her best, through a guess that shrinks as she understands denying the
     front (STANCE_NOISE). */
  if (stance === 'read') {
    /* On the court (GEO) she weighs each stance by the race from where it
       would put her. */
    /* Her player's best lead against stance x (and a deny direction): the
       same court and stance give the same lead, so it is read once. */
    const pickMemo = new Map();
    const pickAt = (x, dir = null) => {
      setStance(x);
      const key = dir ? `${x}${dir[0]},${dir[1]}` : x;
      if (pickMemo.has(key)) return pickMemo.get(key);
      if (geoOn(S)) S.markAt = markSpot(S.grid.atk[bib], x, S.grid.atk[S.carrier] || S.grid.ball, strongY(a), dir);
      const r = pick({}, true, false);
      S.markAt = null;
      pickMemo.set(key, r);
      return r;
    };
    const worth = (x) => {
      const r = pickAt(x);
      return -r.z + (geoOn(S) ? 0 : K.STANCE_PATH * (r.path === 'path' ? 1 : r.path === 'behind' ? -1 : 0));
    };
    if (geoOn(S)) {
      /* Every place she could stand, her brief's among them, each through
         her guess (STANCE_NOISE). Floundering, she means to take up her
         brief's place and ends half way. */
      const guess = K.STANCE_NOISE * (1 - clamp(grasp(d, 'denyFront'), 0, 1));
      const opts = ['front', 'goal', ...(BRIEF_STANCE[dBrief?.key] ? [BRIEF_STANCE[dBrief.key]] : [])];
      let top = null;
      const trueW = {};
      /* She denies what the lead is worth to the attack (leadWorth), reading
         its race through her guess. */
      const worthG = (x, e, dir = null) => {
        const r = pickAt(x, dir);
        return { w: -leadWorth(S, bib, r.race, r.z + e), r };
      };
      for (const x of opts) { trueW[x] = worth(x); const w = worthG(x, (rng ? gauss(rng) : 0) * guess).w; if (!top || w > top.w) top = { x, w }; }
      /* Denying the space: she reads the lead her player would make against
         where she stands, and sets her body toward that cell instead; she
         stands there if she reads that it leaves her player worth less. */
      {
        const want = worthG(top.x, 0).r.race?.target;
        const A0 = S.grid.atk[bib];
        if (want && A0 && (want[0] !== A0[0] || want[1] !== A0[1])) {
          const [ax, ay] = centre(A0), [bx, by] = centre(want);
          const dir = [bx - ax, by - ay];
          const w = worthG('deny', (rng ? gauss(rng) : 0) * guess, dir).w;
          if (w > top.w) {
            top = { x: 'deny', w }; denyDir = dir;
            trueW.deny = -pickAt('deny', dir).z;
          }
        }
      }
      if (BRIEF_STANCE[dBrief?.key]) {
        const bx = BRIEF_STANCE[dBrief.key];
        const ownBest = Math.max(...opts.filter((x) => x !== bx).map((x) => trueW[x]));
        logBrief({ key: dBrief.key, bib: dBib, vs: bib, band, used: top.x === bx, zOwn: ownBest / K.GEO_SCALE, zBrief: trueW[bx] / K.GEO_SCALE, zChosen: trueW[top.x] / K.GEO_SCALE, grade: dBrief.grade });
      }
      setStance(dBrief?.mistimed && top.x === BRIEF_STANCE[dBrief.key] ? 'muddled' : top.x);
    } else {
      const edge = worth('front') - worth('goal') + (rng ? gauss(rng) : 0) * K.STANCE_NOISE * (1 - clamp(grasp(d, 'denyFront'), 0, 1));
      setStance(edge > 0 ? 'front' : 'goal');
    }
  }
  const best = pick(mod, true);
  if (BRIEF_LOG.on && geoShow) {
    const own = pick(mod, true, false, 'own'), br = pick(mod, true, false, 'brief');
    const tz = (x) => (x ? x.z : -Infinity);
    logBrief({ key: 'show_for_it', bib, band, used: !!best.plain, zOwn: tz(own) / K.GEO_SCALE, zBrief: tz(br) / K.GEO_SCALE, zChosen: best.z / K.GEO_SCALE, grade: ab.grade });
  }
  /* Forcing wide, as a habit: a WD or GD skilled enough channels her WA or
     GA to the sideline. A quick, driving attacker sometimes splits inside
     her (SPLIT_*). Told to force her onto her weak side, she does not. */
  let channel = null;
  /* Shading her strong hand (on the court, GEO, only when she does it) is instead of channelling her. */
  if (!loose && (dBib === 'WD' || dBib === 'GD') && (geoOn(S) ? stance !== 'shade' : dBrief?.key !== 'force_her_weak_side') && stance !== 'none' && stance !== 'muddled') {
    const tight = channelOf(d);
    if (tight > 0) {
      const quick = avg([eff(a, 'speed', bib, S.situation), eff(a, 'driving', bib, S.situation)]) - eff(d, 'speed', dBib, mirror(S.situation));
      channel = { tight, split: (rng ? rng() : 1) < tight * sig(K.SPLIT_BIAS + K.SPLIT_SLOPE * quick) };
    }
  }
  const geoShade = geoOn(S) && stance === 'shade';
  return {
    channel, shadeY: geoShade ? strongY(a) : 0, denyDir: stance === 'deny' ? denyDir : null,
    weak: geoOn(S) ? (geoShade ? 'on' : null) : dBrief?.key === 'force_her_weak_side' ? (dBrief.mistimed ? 'mistimed' : 'on') : null,
    shows: geoOn(S) ? !!best.plain : shows, plain: geoOn(S) ? !!best.plain || !!ab?.mistimed : disguise === 0, late: geoOn(S) && best.plain ? ab?.late || 0 : 0,
    stance, lead: best.lead, contest: best.contest, path: best.path, z: best.z, band: best.band, range: 0, lob: best.lob,
    brief: ab ? `${ab.key} (${ab.grade})` : null, markerBrief: dBrief ? `${dBrief.key} (${dBrief.grade})` : null,
  };
}

/* The duel in the circle. The keeper stands behind the shooter (goal-side,
   between her and the post) or fronts her (between her and the feeder); a
   "fronted" moment puts the GS's keeper in front, and keepers dropped deep
   (intent "defence") always play behind, unless her own brief says otherwise.
   The shooter leads out toward the feeder, holds (seals her keeper where
   she is), or rolls toward the post, read through her `circleWork` and
   attention.

   Behind her: leading out is a lead the keeper sees (sighted), caught
   further from the post, the keeper coming round when she chooses; holding is the
   body battle, the keeper at her shoulder; rolling is into her (body), and
   the keeper is in the way to the post. In front: leading out is into her
   (body) and her path; sealing behind her, or rolling to the post behind
   her, she is out of the keeper's sight (blind), and only a lob gets
   there. She weighs the contest against where she will catch it, and
   whether her keeper will be in the ball's way (PATH_FEAR).

   The shooter's brief:
   - "Work the circle": she keeps moving (INS_COMMIT) and never takes on the
     body battle: behind her keeper she leads out, further from the post.
     For a shooter out-muscled by her keeper.
   Holding her keeper off and reading the feeder are not briefs: she does
   them when they suit her, as well as she understands the circle
   (circleWork). */
function circleDuel(rng, S, bib, band, a, d, dBib) {
  let { stance, brief: dBrief } = stanceOf(rng, S, bib, d, true);
  const { attA, gap } = duelParts(S, a, bib, d, dBib);
  const ab = duelBrief(rng, S, 'atk', bib, CIRCLE_INS);
  const MOVES = {
    out: { goal: 'sighted', front: 'body', path: { goal: 'side', front: 'path' }, range: -K.C_RANGE, keys: ['leading', 'driving', 'speed'] },
    hold: { goal: 'body', front: 'blind', path: { goal: 'side', front: 'side' }, range: 0, keys: ['holding', 'leading'] },
    roll: { goal: 'body', front: 'blind', path: { goal: 'path', front: 'side' }, range: K.C_RANGE, keys: ['speed', 'holding'] },
  };
  const allowed = (move) => geoOn(S) || !(ab?.key === 'work_the_circle' && stance !== 'none' && stance !== 'muddled' && MOVES[move][stance] === 'body');
  /* Her keeper's brief on the court (GEO): one more place to stand,
     against her usual one, by the race of the shooter's best move from
     each, through her guess. */
  const st = (x) => (goalish(x) ? 'goal' : x);
  /* Her own read (GEO): in front of her shooter or behind her, by the race
     of the shooter's best move from each, through a guess that shrinks as
     she understands denying the front (STANCE_NOISE). */
  if (stance === 'read') {
    const ball = S.grid.atk[S.carrier] || S.grid.ball;
    const guess = K.STANCE_NOISE * (1 - clamp(grasp(d, 'denyFront'), 0, 1)) / K.GEO_SCALE;
    let top = null;
    for (const x of ['front', 'goal']) {
      const at = markSpot(S.grid.atk[bib], x, ball, strongY(a));
      const w = -Math.max(...['out', 'hold', 'roll'].map((mv) => raceFor(S.grid, S, bib, band, mv, { markerAt: at, lob: x === 'front' && mv !== 'out' }).sep)) + (rng ? gauss(rng) : 0) * guess;
      if (!top || w > top.w) top = { x, w };
    }
    stance = top.x;
  }
  if (geoOn(S) && BRIEF_STANCE[dBrief?.key]) {
    const ball = S.grid.atk[S.carrier] || S.grid.ball;
    const worthOf = (x) => {
      const at = markSpot(S.grid.atk[bib], x, ball, strongY(a));
      return -Math.max(...['out', 'hold', 'roll'].map((mv) => raceFor(S.grid, S, bib, band, mv, { markerAt: at, lob: x === 'front' && mv !== 'out' }).sep));
    };
    const guess = K.STANCE_NOISE * (1 - clamp(grasp(d, 'denyFront'), 0, 1)) / K.GEO_SCALE;
    let top = null;
    const trueW = {};
    for (const x of [stance, BRIEF_STANCE[dBrief.key]]) { const w0 = worthOf(x); trueW[x] = w0; const w = w0 + (rng ? gauss(rng) : 0) * guess; if (!top || w > top.w) top = { x, w }; }
    logBrief({ key: dBrief.key, bib: dBib, vs: bib, band, used: top.x === BRIEF_STANCE[dBrief.key], zOwn: trueW[stance], zBrief: trueW[BRIEF_STANCE[dBrief.key]], zChosen: trueW[top.x], grade: dBrief.grade });
    stance = dBrief.mistimed && top.x === BRIEF_STANCE[dBrief.key] ? 'muddled' : top.x;
  }
  const noise = K.LEAD_NOISE * (1 - grasp(a, 'circleWork') * Math.min(1, attA));
  const disguise = ab?.mistimed ? 0 : grasp(a, 'circleWork');
  const mod = { commit: ab?.key === 'work_the_circle' && !ab.mistimed ? K.INS_COMMIT : 0 };
  const pathOf = (m) => (stance === 'none' || stance === 'muddled' ? 'side' : m.path[st(stance)]);
  /* Forcing wide, as a habit, on the GA: a lead out is caught further from
     the post (towards the baseline); sealed or rolled inside her, closer. */
  const tight = dBib === 'GD' && (geoOn(S) ? stance !== 'shade' : dBrief?.key !== 'force_her_weak_side') && stance !== 'none' && stance !== 'muddled' ? channelOf(d) : 0;
  const catchRange = (m) => m.range + (tight ? (m === MOVES.out ? -K.C_RANGE / 2 : K.C_RANGE / 2) * tight : 0);
  /* On the court (GEO) working the circle is a move she has: the double
     move, out or to the post. She makes it when she reads that it wins
     her more than her own move. */
  const geoDouble = geoOn(S) && ab?.key === 'work_the_circle';
  let best = null;
  const zs = [];
  for (const [move, m] of Object.entries(MOVES)) {
    if (!allowed(move)) continue;
    const contest = stance === 'none' ? 'speed' : stance === 'muddled' ? 'blind' : m[st(stance)];
    const path = pathOf(m);
    for (const dbl of geoDouble && move !== 'hold' ? [false, true] : [false]) {
      const cr = geoOn(S) ? raceFor(S.grid, S, bib, band, move, { lob: stance === 'front' && move !== 'out', double: dbl, late: dbl ? ab.late : 0 }) : null;
      const z = geoOn(S) ? K.GEO_SCALE * cr.sep : K.DUEL_SLOPE * gap(contest, m.keys, disguise, mod);
      let score = geoOn(S) ? 0 : z + K.C_RANGE_PULL * Math.sign(m.range) + K.PATH_FEAR * (path === 'behind' ? 1 : path === 'path' ? -1 : 0);
      zs.push({ z, dbl });
      /* On the court she makes the move worth most to her feeder: her odds
         of the ball, as she reads the race, times the shot from where the
         move takes her (leadWorth). */
      if (geoOn(S)) score = leadWorth(S, bib, cr, z + (rng ? gauss(rng) * noise : 0));
      else if (rng) score += gauss(rng) * noise;
      if (!best || score > best.score) best = { move, m, contest, z, score, dbl };
    }
  }
  const { move, m } = best;
  if (BRIEF_LOG.on && geoDouble) {
    const mx = (f) => Math.max(...zs.filter(f).map((x) => x.z));
    logBrief({ key: 'work_the_circle', bib, band, used: !!best.dbl, zOwn: mx((x) => !x.dbl) / K.GEO_SCALE, zBrief: mx((x) => x.dbl) / K.GEO_SCALE, zChosen: best.z / K.GEO_SCALE, grade: ab.grade });
  }
  return {
    weak: geoOn(S) ? (stance === 'shade' ? 'on' : null) : dBrief?.key === 'force_her_weak_side' ? (dBrief.mistimed ? 'mistimed' : 'on') : null,
    stance, lead: move, contest: best.contest, z: best.z, band, double: !!best.dbl, late: best.dbl ? ab?.late || 0 : 0,
    shadeY: geoOn(S) && stance === 'shade' ? strongY(a) : 0,
    path: pathOf(m), range: catchRange(m), lob: stance === 'front' && move !== 'out',
    brief: ab ? `${ab.key} (${ab.grade})` : null, markerBrief: dBrief ? `${dBrief.key} (${dBrief.grade})` : null,
  };
}

/* ---- TUNABLE CONSTANTS -------------------------------------------------- */

/* One object, so the visualiser can show and adjust them live. Every number
   is a first guess fitted against the emulation's targets
   (tools/chain-compare.mjs), not a claim about netball. `K_INFO` below says
   what each one does and which states read it. */
export const K = {
  /* Separation: how free a receiver is. */
  SEP_SLOPE: 2.6, SEP_BIAS: 0.47, SEP_NOISE: 0.55, SEP_DRIVE: 0.9, HOLD_CLOSE: 0.15, SEP_FORWARD: 0.32,
  GEO: 1, GEO_SCALE: 6, GEO_BIAS: 0.3, GEO_SIGMA: 0.066, CONTACT_WINDOW: 0.11, CONTEST_PROBIT: 0.6, GEO_PICK: 0.15, LANE_SPARE: 0.35, GO_JUDGE: 0.3,
  SEP_CIRCLE: 0.25, CIRCLE_HEIGHT: 0.6, MOMENT_TIGHT: 0.7, DEFENCE_FRONT: 0.9, LAPSE_SEP: 1.6,
  /* Tactics. */
  PLAY_SUITED: 2.0, PLAY_UNSUITED: 0.8, HABIT: 0.45, TEAM_TACTIC: 0.25, GIVE_GO: 0.6,
  PLAY_LANE: 0.4, PLAY_SHOT: 0.12, PLAY_FADE: 0.6,
  /* Drilling as cohesion: how well the side knows its plan and each other's
     runs (familiarity), on every pass, centred on an average side (0.55). */
  COH_SEP: 0.06, COH_ERR: 0.1, COH_READ: 0.4, DCOH_SEP: 0.05, DCOH_LANE: 0.06, DCOH_PLAY: 0.3,
  TRANSITION: 0.8,
  /* An ordinary pass. */
  RELEASE_BASE: 0.018, RELEASE_SLOPE: 2.8, WILD_BASE: 0.012,
  LANE_D0: 0.006, LANE_D1: 0.016, LANE_D2: 0.035,
  CONTEST_SLOPE: 2.2, CONTEST_BIAS: -1.0, DROP_BASE: 0.014,
  FOOTWORK_BASE: 0.008, OFFSIDE_BASE: 0.004, ATK_CONTACT: 0.008, DEF_CONTACT: 0.035,
  /* The bases above were fitted to under-13 netball. */
  MATURITY: 0.35,
  /* Defensive third: the clear. */
  CLEAR_PRESS: 0.022, CLEAR_LANE: 1.25,
  /* Attacking third and circle: the feed. */
  FEED_TIP: 0.025, FEED_INT: 0.05, LOB_WILD: 1.5, LOB_HEIGHT: 0.55, BOUNCE_LANE: 0.6,
  BOUNCE_WILD: 1.3, CIRCLE_CONTACT: 0.05,
  /* The choice. */
  V_D_CIRCLE: 0.24, V_D_THIRD: 0.32, V_CENTRE: 0.40, V_A_THIRD: 0.50, V_CIRCLE: 0.56,
  PERCEIVE_NOISE: 0.075, JUDGE_TOP: 1.0, JUDGE_POW: 2, DECIDE_W: 1.0, DECIDE_LOOK: 0.6, ACCEPT_START: -0.045, ACCEPT_DROP: 0.06, ARMS_VISION: 0, ARMS_THROW: 0,
  PATIENCE_T0: -0.08, PATIENCE_T1: 0.0, PATIENCE_T2: 0.03, PATIENCE_T3: 0.05,
  VALUE_REL: 1.0, V_REF: 0.63, STALE: 0.15, STALE_KEEP: 0.5, SETTLE: 2.0, URGE: 0.8, PLAY_PULL: 0.12, SHOOT_BIAS: 0.06, MAX_HELD: 3.0, HALF: 0.5, FLIGHT: 0.9, LAND: 0.4, SETTLE_DECEL: 6, SETTLE_LOOK: 0.4, SETTLE_LOOK_SPAN: 0.8, SHOT_SETUP: 2.3, AIM_TOL: 0.08, AIM_FIX: 0.02, AIM_ANG: 0.0147, AIM_SKILL: 0.06, AIM_AT: 15, AIM_PRESS: 0.5, AIM_TIRED: 0.3, SHOT_TURN: 0.8,
  LEAD_ERR_MIN: 0.1, LEAD_ERR_SPAN: 0.4, LEAD_FLIGHT: 0.55, LEAD_PAST: 0.5, RESET_MIN: 0.6, RESET_SPAN: 0.6, AFTER_PASS: 0.3,
  /* The shot. */
  SHOT_BASE: 0.675, SHOT_SLOPE: 0.045, SHOT_SEP: 0.12, SHOT_PRESSURE: 0.22, SHOT_TIRED: 0.20,
  SHOT_CLOSE: 0.05, SHOT_LONG: 0.08, CLOSE_BIAS: 0.0, VENUE_EDGE: 0.012,
  PUTBACK_BASE: 0.16, PUTBACK_BOX: 0.30, RUSH_RATE: 0.3, RUSH_HIT: 0.22,
  LAPSE_RATE: 0.022,
  /* Temperament: 1 = exactly the live engine's factors, 0 = off. */
  TEMPER: 1.0,
  MUDDLE_COH: 1.2,
  /* The team plan, scaled by how well drilled the side is in it. */
  PATIENT_WAIT: 0.03, PATIENT_SAFE: 0.25, PATIENT_LEAD: 0.4, FAST_LEAD: 0.3,
  FAST_FORWARD: 0.03, FAST_HURRY: 0.04, FAST_RUN: 0.15, FAST_TRANSITION: 1.2, FAST_WILD: 1.6,
  ONE_ON_ONE_DENY: 0.025, ZONE_DEEP: 0.3, ZONE_LANE: 1.3, ZONE_DECAY: 0.35,
  PRESS_FEED: 1.5, PRESS_SPACE: 0.1,
  /* Team intent: where the WA and GA stand, how far she throws it. */
  INTENT_SHORT: 0.03, INTENT_CARE: 0.4, INTENT_LONG: 0.015, INTENT_GA_RANGE: 0.75,
  /* Defensive intent: the GA's screen, the outlet, the double-lead back. */
  SCREEN_EDGE: 0.5, EDGE_LEGS: 2.5, DEEP_SEP: 0.3, DEEP_EDGE: 0.3, DEEP_FEEDER: 0.4,
  SCREEN_SEP: 0.25, SCREEN_LANE: 0.8, SCREEN_GD_FREE: 0.4, INTENT_OUTLET: 0.5, SCREEN_SET_SECS: 1.2, SCREEN_CENTRE: 0.5,
  /* Attacking intent: hanging high on their ball, the break on ours. */
  /* The free GD: drops off a GA who is no threat to double the GS. */
  LONG_FEED: 1.0, CLOSE_RATE: 0.5, CLOSE_SPEED: 1.0,
  /* The duel outside the circle. */
  DUEL_SLOPE: 2.0, ATTN_MOOD: 2.0, ATTN_W: 0.5, GROUND_PULL: 0.3, PATH_FEAR: 0.3, FRONT_BIAS: -1.2, FRONT_SLOPE: 3, STANCE_NOISE: 1.5, STANCE_PATH: 0.5,
  CHAN_MIN: 0.5, CHAN_PIN: 0.6, CHAN_ANGLE: 0.3, CHAN_GIVE: 0.8, CHAN_CONTACT: 0.5, SPLIT_BIAS: -3.5, SPLIT_SLOPE: 6, SPLIT_SEP: 1.0, POCKET: 0.5, WEAK_HAND: 1.2, WEAK_MIDDLE: 0.25, WEAK_THROW: 1.0, LEAD_NOISE: 0.8, STANCE_SET: 0.8, C_RANGE: 0.9, C_RANGE_PULL: 0.3,
  PATH_WIN: 0.5, BEHIND_WIN: 0.6,
  GD_SAG_SEP: 0.35, GD_SAG_LANE: 0.6, GD_SAG_PRESS: 0.35,
  HIGH_GAP: 0.2, HIGH_WD_FREE: 0.3, HIGH_PIN: 0.3, HIGH_PICK: 0.6, HIGH_CUT: 0.5, HIGH_LEAD: 0.5, UNSET_SEP: 0.6, UNSET_SECS: 1.6,
  MANAGE_GAP: 3, MANAGE_PER_MIN: 0.35, MANAGE_KEEP: 0.06, MANAGE_WAIT: 0.04,
  HOLD_BIAS: 1.0, HOLD_SLOPE: 4, HOLD_COUNTER: 0.5,
  DLEAD_BIAS: -2.2, DLEAD_SLOPE: 3, DLEAD_CHAIN: 0.35, DLEAD_COUNTER: 1.5,
  /* Player instructions (lineup screen), by rung and how she manages it. */
  INS_W1: 0.23, INS_W2: 0.33, INS_W3: 0.43, INS_STRETCHED: 0.5, INS_FLOUNDER: -0.6,
  TRANSITION_FADE: 0.6, INS_STRETCH_DO: 0.5, INS_COMMIT: 0.1, TIMING_W: 0.3,
  SWITCH_READ: 0.6,
  /* The briefs without the ball (stage 3 of the instructions review). */
  BREAK_SEP: 0.35, BREAK_LEGS: 2.0, BREAK_DRAW: 0.15, BREAK_PASSES: 2, 
  /* Handedness: each lever is its swing at full salience (an elite senior);
     a U13 side sees a few per cent of it. */
  HAND_FLOOR: 8, HAND_SPAN: 11, HAND_LEAD: 0.5, HAND_DENY: 0.6, HAND_ODD: 1.5, HAND_TIP: 0.35, HAND_REACH: 0.25, HAND_BLOCK: 0.25,
};

/* What each constant does, and the states that read it. The visualiser shows
   `tip` as the constant's tooltip and lights up the constants of a selected
   state. Kept beside K so a new constant without an entry fails the tests. */
const SCANS = ['D_SCAN', 'C_SCAN', 'A_SCAN', 'CIRCLE'];
const CHOOSES = ['D_CHOOSE', 'C_CHOOSE', 'A_CHOOSE', 'CIRCLE'];
const HOLDS = ['D_HOLD', 'C_HOLD', 'A_HOLD', 'CIRCLE_HOLD'];
const PASS_ODDS = [...CHOOSES, 'RELEASE', 'CLEAR', 'FLIGHT', 'ARRIVE'];
const FEED_ODDS = ['A_CHOOSE', 'FEED'];
const SHOT = ['CIRCLE', 'A_CHOOSE', 'SHOOT'];
const info = (tip, states) => ({ tip, states });
export const K_INFO = {
  SEP_SLOPE: info('How much the gap between her freeing skills and her marker\'s denial moves separation (logit per unit of 0..1 difference).', SCANS),
  SEP_BIAS: info('Separation of an average receiver against an average marker, as a logit. Higher: everyone is freer.', SCANS),
  SEP_NOISE: info('Randomness in each half-second\'s separation (logit sd): a lead that comes off, or does not.', SCANS),
  HOLD_CLOSE: info('What every half-second the ball is held costs every receiver (logit): the defence settles. Quick ball movement beats a defence; holding lets it set.', [...SCANS, ...HOLDS]),
  SEP_DRIVE: info('What every half-second of driving is worth while the ball is held, per unit of driving − marking.', [...SCANS, ...HOLDS]),
  SEP_FORWARD: info('Harder to get free the further up the court: more defenders goal-side. Logit per band beyond the centre.', SCANS),
  GEO: info('The court engine, the default since 22 Dec 2026 (0 runs the band engine it was built from): 1 puts the court grid in charge of space (court-grid.js raceFor). Her separation is her race to the catch, her lead and her marker\'s stance are chosen by it, the lanes are the help defenders\' races, and positions carry from one possession to the next. It replaces freeing − denial, the duel\'s z, up the court, in the circle, height v her keeper, the hold terms, the turnover moment, the marker closing in flight, her marker in the path and the band lanes. 0 records the race only.', ['A_SCAN', 'A_CHOOSE']),
  GEO_SCALE: info('With GEO: logit per second of margin in the race to the catch (how long after the ball the first defender would get there). A global scale: 6 treats a margin as good to about 0.3 s (the logistic\'s spread), the noise of real reactions and timing. Fitted with GEO_BIAS to pro passing: 98.5% of first centre passes kept (Pulling et al.), about 5.6% of passes lost (Super Netball).', ['A_SCAN']),
  GEO_SIGMA: info('With GEO: the spread (seconds, a normal) of a race margin: the scatter of real reactions and timing. A contest at the catch goes to the marker with the odds that she gets her hand there first; a help defender is in the lane with the odds that she gets there in time. A global scale, fitted to pro passing (98.5% of first centre passes kept, about 5.6% of passes lost): 0.066 since shots come from the distance on the court (docs/mechanistic-audit.md, refit after shot distance); 0.056 since the centre third looks ahead; 0.048 since markers deny the space (docs/mechanistic-audit.md, space denial).', [...PASS_ODDS, 'FEED']),
  CONTACT_WINDOW: info('With GEO: contact at the catch. A defender who gets there within this many seconds after the ball is too late for it but not for the girl: a penalty. A global constant, fitted to elite penalty counts (about 100-128 a game in Super Netball, both sides, docs/mechanistic-audit.md).', ['ARRIVE', 'FEED', 'PENALTY']),
  CONTEST_PROBIT: info('With GEO: the contest at the catch (CONTEST_SLOPE, a logit) in the normal\'s units (about 1/1.7).', [...PASS_ODDS, 'FEED']),
  GEO_PICK: info('With GEO: how often a help defender who gets to the ball\'s line in time takes it cleanly, times her intercepting. A global scale.', ['A_SCAN']),
  LANE_SPARE: info('With GEO, in a zone: how much of what GEO_PICK leaves over a spare defender takes (nobody to mark, watching the ball) when she gets to its line first, times her intercepting. Sized on the designer\'s judgement (24 Dec 2026) that she wins about one such ball in four. The plan to protect the circle edge does not use it.', ['A_SCAN']),
  GO_JUDGE: info('With GEO: how far off (seconds) a WA or GA told to go the moment they win it reads whether a team-mate gets to the ball before it arrives, at no transition understanding and full attention. She goes if she reads that one does.', [...PASS_ODDS, 'FEED']),
  GEO_BIAS: info('With GEO: added to the race term: a global base rate, fitted with GEO_SCALE on pro squads (strength 16-18) to the pass-level evidence: 98.5% of first centre passes kept and about 5.6% of passes lost (docs/mechanistic-audit.md, why passes were so risky). Turnovers per possession then follow from how many passes a possession takes.', ['A_SCAN']),
  SEP_CIRCLE: info('Extra difficulty of getting free inside the circle.', ['A_SCAN', 'CIRCLE']),
  CIRCLE_HEIGHT: info('In the circle, height against her keeper counts towards getting free (logit per unit of height difference).', ['A_SCAN', 'CIRCLE']),
  MOMENT_TIGHT: info('The defence\'s picture (fronted, held, one-on-one, packed) tightens the bibs it names by this much.', ['READ', ...SCANS]),
  DEFENCE_FRONT: info('A defence that understands fronting (denyFront above average) tightens fronted bibs further; the right play takes most of it away.', SCANS),
  LAPSE_SEP: info('A bad habit showing on separation: ball_lead, drifts lose it; loses_mark, ball_watch give it away.', ['READ', ...SCANS]),
  PLAY_SUITED: info('The called play frees its next receiver by this much × execution, if the play suits the picture. Off the court only: on the court (GEO) a play is what its players do (PLAY_ACTS).', ['READ', ...SCANS]),
  PLAY_UNSUITED: info('The wrong play, run faithfully: everyone except its receiver is in the wrong shape and loses this much. Off the court only: on the court (GEO) a play is what its players do (PLAY_ACTS).', ['READ', ...SCANS]),
  HABIT: info('A player habit (the_hold, front_cut, roll_off) in a picture it suits.', SCANS),
  TEAM_TACTIC: info('A team tactic (channelling outside the circle, circle rotation in it) in a picture it suits.', SCANS),
  GIVE_GO: info('Give and go: the passer is freer for her next lead.', SCANS),
  TRANSITION: info('After a turnover, the difference in the two sides\' understanding of the turnover moment, as separation for the first passes.', ['START_TURNOVER', 'READ', ...SCANS]),
  RELEASE_BASE: info('Chance an ordinary pass is tipped at release by the passer\'s own marker, when they are evenly matched.', ['RELEASE', ...CHOOSES]),
  RELEASE_SLOPE: info('How much the marker\'s reach (marking, intercepting, height) against the passer\'s release (accuracy, feed, vision) moves the tip.', ['RELEASE', 'CLEAR', 'FEED', ...CHOOSES]),
  WILD_BASE: info('Chance a pass is simply off target (scaled by accuracy and distance).', [...PASS_ODDS, 'FEED']),
  LANE_D0: info('Interception chance per help defender in the lane, for a pass within one band.', PASS_ODDS),
  LANE_D1: info('Interception chance per help defender, for a pass one band away.', PASS_ODDS),
  LANE_D2: info('Interception chance per help defender, for a pass two bands away.', PASS_ODDS),
  CONTEST_SLOPE: info('When the ball arrives at a marked receiver: how much marker (marking, intercepting, height) against receiver (holding, leading, height) matters.', [...PASS_ODDS, 'FEED']),
  CONTEST_BIAS: info('Logit of the marker winning an even contest. Applied to (1 − separation)².', [...PASS_ODDS, 'FEED']),
  DROP_BASE: info('Chance she fumbles a clean ball (scaled by holding).', [...PASS_ODDS, 'FEED']),
  FOOTWORK_BASE: info('Chance of stepping on the catch (more if she caught it under pressure).', ['CAUGHT', 'FEED']),
  OFFSIDE_BASE: info('Chance of an offside on the catch.', ['CAUGHT']),
  MATURITY: info('Adult players make this share of the unforced errors the bases above were fitted to (under-13 netball): a pass astray, a fumble, a step, an offside, the attacker\'s contact. Duels (the tip, the lanes, the contest) are skill against skill and are not scaled.', [...PASS_ODDS, 'FEED', 'CAUGHT']),
  ATK_CONTACT: info('Chance the attacker makes contact on the catch: free pass to the defence.', ['CAUGHT']),
  DEF_CONTACT: info('Chance the defender makes contact on a catch: a penalty pass, and the attack keeps it.', ['ARRIVE', 'PENALTY']),
  CLEAR_PRESS: info('Defensive third: chance the clear out of defence is picked off by the opposition\'s pressing shooters, before skills.', ['D_CHOOSE', 'CLEAR', 'PRESSED']),
  CLEAR_LANE: info('Defensive third: the lanes out of defence are busier; lane interceptions on the clear are multiplied by this.', ['D_CHOOSE', 'CLEAR']),
  FEED_TIP: info('Attacking third: chance the feed is tipped by the feeder\'s marker, before skills and the defence plan.', FEED_ODDS),
  FEED_INT: info('Attacking third: chance a circle defender (GK/GD) picks off the feed, before skills, separation and feed type.', FEED_ODDS),
  LOB_WILD: info('A lob over a fronting defender (a feed, or a ball to the run behind a fronting marker) is this much more likely to be off target.', [...FEED_ODDS, ...PASS_ODDS]),
  LOB_HEIGHT: info('Weight of height in the contest for a lob (0.30 for other balls).', FEED_ODDS),
  BOUNCE_LANE: info('A bounce pass is harder for the circle defenders to read: their interception × this.', FEED_ODDS),
  BOUNCE_WILD: info('...and a little more likely to go astray.', FEED_ODDS),
  CIRCLE_CONTACT: info('Chance of contact by a circle defender on the feed: a penalty pass or shot to the attack.', ['FEED', 'PENALTY']),
  V_D_CIRCLE: info('Value of having the ball in your own defending circle: the chance the possession becomes a goal from there.', [...CHOOSES]),
  V_D_THIRD: info('Value of the ball in your defensive third.', [...CHOOSES]),
  V_CENTRE: info('Value of the ball in the centre third.', [...CHOOSES]),
  V_A_THIRD: info('Value of the ball in your attacking third. Losing it at band b hands the other side the value of band 4 − b.', [...CHOOSES]),
  V_CIRCLE: info('Value of the ball in the circle, used when no shooter is named (feeds and circle passes are valued by the shot instead).', [...CHOOSES]),
  PERCEIVE_NOISE: info('How wrong an average passer (vision 0.5) is about a pass\'s value (sd). It scales with ((JUDGE_TOP − vision) / (JUDGE_TOP − 0.5))^JUDGE_POW, so good judges are much sharper and poor ones much worse; and with her decision speed (DECIDE_W).', CHOOSES),
  JUDGE_TOP: info('Vision at which a passer misjudges nothing.', CHOOSES),
  ARMS_VISION: info('With GEO: pressure on the passer. The share of her vision that arms over the ball take, per point of pressure beyond an even contest (court-grid.js pressureOf); with nobody on her she has more of it. 0 is off: no netball data yet says how much.', CHOOSES),
  ARMS_THROW: info('With GEO: pressure on the passer. How much larger her throw\'s error is, per point of pressure beyond an even contest; with nobody on her it is smaller. 0 is off: no netball data yet says how much.', [...PASS_ODDS, 'FEED']),
  JUDGE_POW: info('How steeply misjudgement grows as vision falls: 1 is a straight line, 2 makes a poor judge much worse and a good one much sharper. Chosen (19 Dec 2026) so the average side plays as before and a side\'s judgement counts for more.', CHOOSES),
  DECIDE_W: info('Decision speed: on her first look, a passer\'s misjudgement is this much larger (or smaller) for every step her decisions are below (or above) average: a quick decider has the picture at once, a slow one has not.', CHOOSES),
  DECIDE_LOOK: info('Each half-second she holds, what is left of her misjudgement is multiplied by this: the picture sharpens while she looks, and the defence closes while she does.', CHOOSES),
  ACCEPT_START: info('She lets go once the best option beats keeping the ball by this much.', CHOOSES),
  ACCEPT_DROP: info('...and asks for this much less with every half-second held: desperation.', [...CHOOSES, ...HOLDS]),
  PATIENCE_T0: info('ballChoice tier 0 ("throws the first thing she sees"): added to her threshold.', CHOOSES),
  PATIENCE_T1: info('ballChoice tier 1: added to her threshold.', CHOOSES),
  PATIENCE_T2: info('ballChoice tier 2 ("waits an extra second"): added to her threshold.', CHOOSES),
  PATIENCE_T3: info('ballChoice tier 3: added to her threshold.', CHOOSES),
  PLAY_LANE: info('A suited play\'s scripted pass is choreographed: the passer\'s marker and the help defenders read it this share less (× execution). Off the court only: on the court (GEO) a play is what its players do (PLAY_ACTS).', [...PASS_ODDS, 'FEED', 'TIPPED', 'LANE_INT']),
  PLAY_SHOT: info('A suited play run to its end gives the shooter the look it was built for: P(goal) up by this × execution (the live engine\'s 0.10 × tactic edge). Off the court only: on the court (GEO) a play is what its players do (PLAY_ACTS).', SHOT),
  PLAY_FADE: info('A play runs through the possession: each later step of its script frees its receiver this share of the step before (×execution each time).', [...SCANS, 'CIRCLE']),
  COH_SEP: info('Cohesion (attack): a side that knows its plan knows each other\'s runs. Every receiver\'s separation moves by this × cohesion (logit). Cohesion is plan familiarity centred on average: +0.78 at 90, 0 at 55, −1 at 10.', SCANS),
  COH_ERR: info('Cohesion (attack): wayward passes, drops, stepping, offside and contact are cut (or, below average, raised) by this share × cohesion: the ball goes where she is running.', [...PASS_ODDS, 'CAUGHT', 'FEED', 'WAYWARD', 'DROPPED', 'INFRINGE']),
  COH_READ: info('Cohesion (attack): her misjudgement of each option shrinks by this share × cohesion: she knows where everyone will be.', CHOOSES),
  DCOH_SEP: info('Cohesion (defence): a drilled defence switches and talks. Every marker\'s denial is worth this × its cohesion (logit) against her player.', SCANS),
  DCOH_LANE: info('Cohesion (defence): help defenders read the lanes this share better × cohesion: rotations they have drilled.', [...PASS_ODDS, 'FEED', 'LANE_INT']),
  DCOH_PLAY: info('Cohesion (defence): a drilled defence recognises a set play. A suited play frees its receiver this share less × cohesion.', SCANS),
  PLAY_PULL: info('A drilled side looks for the play\'s receiver: this × familiarity on her perceived value. Off the court only: on the court (GEO) a play is what its players do (PLAY_ACTS).', CHOOSES),
  SHOOT_BIAS: info('Shooters are told to shoot: a pass inside the circle must be clearly better.', ['CIRCLE']),
  MAX_HELD: info('The three-second rule.', [...HOLDS, 'HELD_BALL']),
  HALF: info('Seconds per scan: how long each hold lasts.', HOLDS),
  FLIGHT: info('Seconds a pass is in the air, for the clock only. On the court (GEO) the race\'s own flight time (distance over the pace of the pass) replaces it.', ['FLIGHT']),
  LEAD_ERR_MIN: info('With GEO, the lead cycle: how far off (seconds, the spread) a receiver with full lead timing and attention times her lead to the passer being ready.', SCANS),
  LEAD_ERR_SPAN: info('With GEO, the lead cycle: how much further off her lead timing is with none.', SCANS),
  LEAD_FLIGHT: info('With GEO, the lead cycle: the flight a receiver allows for when she times her lead to the passer (the median pass).', SCANS),
  LEAD_PAST: info('With GEO, the lead cycle: how long past its best a lead is still on (seconds); after that she is spent and resets.', SCANS),
  RESET_MIN: info('With GEO, the lead cycle: seconds from the end of a lead to the next for the quickest, fittest girl (pull up, turn, get back into space).', SCANS),
  RESET_SPAN: info('With GEO, the lead cycle: how much longer the reset takes with no speed or stamina.', SCANS),
  AFTER_PASS: info('With GEO, the lead cycle: how soon after she lets it go a passer can lead again (the give and go).', SCANS),
  LAND: info('Seconds from the catch to having her feet: landing and balance. On the court (GEO) the three-second count starts at the catch, so it counts against the rule.', [...HOLDS, 'HELD_BALL']),
  SETTLE_DECEL: info('m/s²: how hard she brakes from a lead to a stop at the catch (on the court). A ball taken on the run takes speed ÷ this to stop.', [...HOLDS, 'HELD_BALL']),
  SETTLE_LOOK: info('Seconds from the catch until a top decider has read the court (on the court). She reads while she stops.', [...HOLDS]),
  SETTLE_LOOK_SPAN: info('Seconds more to read the court for the slowest decider (decisions 0), on the court.', [...HOLDS]),
  AIM_TOL: info('Metres: how far from the ring\'s centre a shot may land and go in, across or along (on the court): half the ring (380 mm) less half the ball (about 220 mm).', SHOT),
  AIM_FIX: info('Metres: the part of a shot\'s error that does not grow with distance (on the court), for a shooter at AIM_AT.', SHOT),
  AIM_ANG: info('Radians: the part of a shot\'s error that grows with distance (on the court), for a shooter at AIM_AT.', SHOT),
  AIM_SKILL: info('Per point of the shooting/accuracy mix: how much smaller a better shooter\'s errors are (on the court): × e^(AIM_SKILL × (AIM_AT − mix)).', SHOT),
  AIM_PRESS: info('How much larger a shot\'s errors are against a keeper at full pressure (on the court): × (1 + AIM_PRESS × press / SHOT_PRESSURE). An estimate.', SHOT),
  AIM_TIRED: info('How much larger a spent shooter\'s errors are (on the court): × (1 + AIM_TIRED × fatigue). An estimate.', SHOT),
  AIM_AT: info('The shooting/accuracy mix the aim\'s errors are set for (on the court).', SHOT),
  SHOT_SETUP: info('Seconds a shooter takes, once settled, to balance, bring the ball up and aim (on the court); a rushed shot half of it. A global constant, fitted on pro squads to about 3.5 s from catch to release (Fox et al.).', ['SHOOT']),
  SHOT_TURN: info('Seconds for a shooter to pivot a half-turn from the way the ball came to face the post (on the court).', ['SHOOT']),
  VENUE_EDGE: info('Home advantage: the side at its own venue (cfg.venue) scores this much more often. Small on purpose: it matters little in club netball. The live engine\'s is worth about 1.5 goals; this about half a goal.', SHOT),
  SHOT_BASE: info('Chance an average shooter scores, all else even.', SHOT),
  SHOT_SLOPE: info('Per point of shooting/accuracy mix above 10.', SHOT),
  SHOT_SEP: info('A shooter who caught it free shoots better (per unit of separation above 0.5).', SHOT),
  SHOT_PRESSURE: info('The most the named circle defender\'s pressure can take off (marking, intercepting, height), less if the shooter is free.', SHOT),
  SHOT_TIRED: info('Off for fatigue.', SHOT),
  SHOT_CLOSE: info('Added for a close shot, under the post.', ['CIRCLE', 'SHOOT']),
  SHOT_LONG: info('Taken off for a long shot from the edge of the circle.', ['CIRCLE', 'SHOOT']),
  CLOSE_BIAS: info('Logit of a close shot rather than a mid-range one; holding, separation and the GS bib move it.', ['CIRCLE', 'FEED']),
  PUTBACK_BASE: info('Chance the attack wins its own missed shot back when its claims to the ball equal the defence\'s (reboundOdds: closeness to the post, rebounding, height).', ['MISS']),
  PUTBACK_BOX: info('Taken off it per unit of the defence\'s boxing-out above average.', ['MISS']),
  RUSH_RATE: info('A shooter with the rush_shot habit rushes this share of her shots...', ['SHOOT']),
  RUSH_HIT: info('...and loses this much off the chance of scoring.', ['SHOOT']),
  LAPSE_RATE: info('Chance per possession that one particular bad habit on one particular girl shows.', ['READ']),
  PATIENT_WAIT: info('Team plan "patient": she waits for a better ball (added to the threshold).', CHOOSES),
  PATIENT_SAFE: info('Team plan "patient": losing the ball weighs this much more in her choice.', CHOOSES),
  FAST_FORWARD: info('Team plan "fast": value added per band a pass gains.', CHOOSES),
  FAST_HURRY: info('Team plan "fast": taken off her threshold: release early.', CHOOSES),
  FAST_RUN: info('Team plan "fast": team-mates ahead of the ball are running (separation).', SCANS),
  FAST_TRANSITION: info('Team plan "fast": the turnover moment is worth this much more.', ['READ']),
  FAST_WILD: info('Team plan "fast": balls thrown on the run go astray this share more often: the price of speed.', PASS_ODDS),
  ONE_ON_ONE_DENY: info('Defence plan "one-on-one": every marker\'s denial up by this (0..1 units).', SCANS),
  ZONE_DEEP: info('Defence plan "zone" (band engine; on the court the zone is where its defenders stand: court-grid.js, zone.js): it sits deep, so receivers ahead of the ball are this much tighter (logit)...', SCANS),
  ZONE_LANE: info('...but the lanes are covered: help-defender reads up by this share (a third of it for a short ball within a band)...', PASS_ODDS),
  ZONE_DECAY: info('...the lanes and the deep line fading by this share with each pass the attack makes: a patient attack pulls a zone apart.', [...SCANS, ...PASS_ODDS]),
  PRESS_FEED: info('Off the court (no GEO), the defence plan "protect the circle edge": the feed tip goes up by this share per half-second the feeder holds it. A quick feeder is through it.', FEED_ODDS),
  PRESS_SPACE: info('Off the court (no GEO), the defence plan "protect the circle edge": the press leaves space behind; shooters freer by this (logit).', ['A_SCAN']),
  SCREEN_SEP: info('Intent "defence", their ball: the GA drops into the centre third with the C and WA, a midfield screen. Receivers in the centre third tighter by this (logit).', SCANS),
  SCREEN_LANE: info('...and she reads the lanes through the centre third as an extra help defender, at this share of a full one.', PASS_ODDS),
  SCREEN_GD_FREE: info('...the price: the GD she should be marking is free in her own defensive third by this (logit).', SCANS),
  INTENT_OUTLET: info('Intent "defence", ball just won: the GA, already deep, is the outlet for the clear: freer by this (logit) for the first two passes.', SCANS),
  LONG_FEED: info('A feed from the centre third is in the air longer: the circle defenders read it this share better (1 = twice as well) than one from the edge.', FEED_ODDS),
  DUEL_SLOPE: info('The duel: separation (logit) per unit of skill between the receiver and her marker in the contest the stance and lead set (sighted, blind, body, speed). Centred: an even contest adds nothing.', SCANS),
  ATTN_MOOD: info('Attention: how much further than her skills her temperament in the match situation moves how well she watches (1 + this × (mood − 1)); it fades with tiredness as her head does.', SCANS),
  ATTN_W: info('The duel: a marker\'s skills count this share less for each unit of attention lost; her read counts fully on attention when she cannot see the run.', SCANS),
  GROUND_PULL: info('The duel: what a receiver gives up (logit of separation) before she leads back, since a lead back takes the catch a band nearer her own end.', SCANS),
  PATH_FEAR: info('In the duel: what a receiver gives up (logit) to keep her keeper out of the ball\'s way, or takes to have her behind the catch, when she chooses her lead.', SCANS),
  FRONT_BIAS: info('In the circle, off the court (no GEO): logit of a keeper fronting rather than playing behind, at average denyFront understanding...', SCANS),
  FRONT_SLOPE: info('...plus this times her denyFront understanding less 0.5. (Outside the circle a marker reads the duel instead: STANCE_NOISE.)', SCANS),
  STANCE_NOISE: info('Outside the circle a marker chooses her stance: for each, the lead her attacker would make against it and where that leaves her (STANCE_PATH); she takes the better, through a guess of this many (duel logit) times (1 − her denyFront understanding). An experienced marker reads it right; an inexperienced one often guesses wrong. A zone is always goal-side.', SCANS),
  CHAN_MIN: info('Forcing wide is a habit, not a brief: a WD or GD channels her WA or GA to the sideline as tightly as her denyFront understanding exceeds this (0..1; tier 1 is 0.33, tier 2 0.67), and not at all below it. Told to force her onto her weak side, she does not.', [...SCANS, ...PASS_ODDS]),
  CHAN_PIN: info('...channelled, the attacker is this much less free (logit) times how tightly...', SCANS),
  CHAN_ANGLE: info('...and passing from the line, her angles halve: tips and lane interceptions on her passes up by this share times how tightly.', PASS_ODDS),
  SPLIT_BIAS: info('The inside roll: a channelled attacker splits inside her marker with chance tightness × σ(SPLIT_BIAS + SPLIT_SLOPE × (her speed and driving − the marker\'s speed))...', SCANS),
  SPLIT_SLOPE: info('...(see SPLIT_BIAS)...', SCANS),
  SPLIT_SEP: info('...and split inside, she is this much freer (logit): the middle is open.', SCANS),
  POCKET: info('The pocket feed: from a channelled passer, a GS who holds her keeper (holding against marking) is up to this much freer (logit) times how tightly, fed high or behind the keeper.', SCANS),
  CHAN_GIVE: info('The give-and-go: a channelled WA passing to the C, who runs through the middle her WD has left: the C is this much freer times how tightly, unless their C shifts across (her helpCover).', SCANS),
  CHAN_CONTACT: info('Penalties: channelling her to the line, her marker drifts into her path as she turns inside: the defender\'s contact rate on her catch up by this share times how tightly.', ['ARRIVE', 'PENALTY']),
  STANCE_PATH: info('In her read of the duel, being in the ball\'s path is worth this much (behind the catch, as much against).', SCANS),
  WEAK_HAND: info('"Force her onto her weak side": her strong-side lead (handLead) is gone and she is this much less free (logit) times her hand\'s salience (skill): it matters against a skilled, one-sided attacker, hardly against a raw one.', SCANS),
  WEAK_MIDDLE: info('...but she is shown the middle: this much freer (logit), whoever she is, and mistimed, that is all it does.', SCANS),
  WEAK_THROW: info('...and caught on her weak side she passes off her weaker hand: her chance of a pass going astray up by this times her salience.', PASS_ODDS),
  LEAD_NOISE: info('How badly a receiver misjudges the contests when choosing her lead, at no leadTiming (circleWork in the circle) understanding; none at full understanding and full attention, or under "Show for the ball".', SCANS),
  C_RANGE: info('In the circle: leading out toward the feeder she catches it this much further from the post (range, logit); rolling toward the post this much closer (circleDuel).', ['A_SCAN', 'CIRCLE', 'FEED']),
  C_RANGE_PULL: info('In the circle: what a shooter will give up in separation (logit) to catch it closer to the post when she chooses her move.', ['A_SCAN', 'CIRCLE']),
  STANCE_SET: info('Just after a turnover markers have no stance for this long (the chain\'s seconds, ×2.5 on the clock): the duel is legs against legs.', SCANS),
  PATH_WIN: info('A marker between the ball and the receiver wins a contest this share more often...', PASS_ODDS),
  BEHIND_WIN: info('...and one behind the receiver this share less often: she has to come round her.', PASS_ODDS),
  PATIENT_LEAD: info('Team plan "patient": a receiver is taught to show for the ball; her lead toward it is worth this much more to her.', SCANS),
  FAST_LEAD: info('Team plan "fast": her lead forward is worth this much more to her.', SCANS),
  CLOSE_RATE: info('In flight her marker closes the gap: this much (logit of separation) per band the pass is longer than one; a short ball arrives with her freer, a long one less free.', [...PASS_ODDS, 'FEED']),
  CLOSE_SPEED: info('...scaled by 1 + this times the marker\'s speed less the receiver\'s.', [...PASS_ODDS, 'FEED']),
  GD_SAG_SEP: info('The GA out of the circle and off the ball: her GD drops in to double the GS. The GS tighter by this (logit).', ['A_SCAN', 'CIRCLE']),
  GD_SAG_LANE: info('...the GD reads the feed lane this share better, sitting in it...', FEED_ODDS),
  GD_SAG_PRESS: info('...and adds this share of the keeper\'s pressure to the GS\'s shot, from the GD\'s marking, intercepting and height.', SHOT),
  SCREEN_EDGE: info('Intent "defence", their ball: the screen is a wall across the attacking transverse line. A receiver leading into the final third from behind it is tighter by up to this (logit), as the screen is set...', SCANS),
  EDGE_LEGS: info('...less as her legs (speed, stamina, driving) beat the wall\'s (the screening GA, C and WA): at level legs half of it, this much per unit of the gap. A quick, fit driver still gets free; the rest push the passer to the long ball.', SCANS),
  DEEP_SEP: info('Intent "defence", their ball: the GK and GD drop deep and tight. Their shooters in the circle tighter by this (logit)...', SCANS),
  DEEP_EDGE: info('...but the GD sits off their GA on the circle edge: she is freer there by this (logit)...', SCANS),
  DEEP_FEEDER: info('...their GA feeding from the edge, unpressed by the deep GD, is tipped this share less often; and the GK and GD no longer help in lanes outside the circle.', FEED_ODDS),
  SCREEN_SET_SECS: info('Intent "defence": the screen forms over this many seconds of their possession (the chain\'s seconds: ×2.5 on the match clock, so about 3 s): a quick break beats it...', [...SCANS, ...PASS_ODDS]),
  SCREEN_CENTRE: info('...from this share already formed at their centre pass (everyone starts at the lines), from nothing when the ball has just been lost.', [...SCANS, ...PASS_ODDS]),
  UNSET_SECS: info('Intent "attack", their ball just won: for this many seconds (the chain\'s: about 4 s on the match clock) the side hanging high is not set...', SCANS),
  UNSET_SEP: info('...and their receivers in the attacking third and circle are freer by up to this (logit), fading over those seconds: beat the first press and the circle is short of numbers.', SCANS),
  HIGH_GAP: info('Intent "attack", their ball: the WA and GA hang high, so there is no screen. Their receivers in the centre third freer by this (logit).', SCANS),
  HIGH_WD_FREE: info('...the WA leaves the first-phase pressure to the C: their WD freer by this (logit)...', SCANS),
  HIGH_PIN: info('...but the GA pins their GD deep (she may not step into the centre third) and marks her tight: by this (logit)...', SCANS),
  HIGH_PICK: info('...and the WA, hovering high, reads their clear out of defence as an extra help defender, at this share of a full one.', PASS_ODDS),
  HIGH_CUT: info('Intent "attack", ball just won: the WA\'s explosive diagonal cut to the pocket. In the attacking third, freer by this (logit) for the first three passes.', SCANS),
  HIGH_LEAD: info('...and the GA, already high, needs one sharp move: in the circle, freer by this (logit) for the first three passes.', SCANS),
  MANAGE_GAP: info('Intent "defence" with a lead: she runs the clock in full once the lead is this many goals...', CHOOSES),
  MANAGE_PER_MIN: info('...or this many per minute left, whichever is more (a smaller lead, in proportion)...', CHOOSES),
  MANAGE_KEEP: info('...then a pass that keeps the ball outside the circle is worth this much more to her: she recycles rather than force the feed...', CHOOSES),
  MANAGE_WAIT: info('...and she holds for a better ball (added to her threshold). Passes and holds are live time: the clock runs.', CHOOSES),
  HOLD_BIAS: info('Intent "attack": the GA holds her place in the circle at each phase with this logit (about 73% at level legs)...', SCANS),
  HOLD_SLOPE: info('...plus this times her speed, driving and holding less her GD\'s speed, marking and stamina (all fading with fatigue); beaten, she is on the edge...', SCANS),
  HOLD_COUNTER: info('...plus this in the first three passes of a break: one sharp move.', SCANS),
  DLEAD_BIAS: info('Intent "defence": the GA\'s double-lead into the circle, logit at each catch once the ball is in the centre third or beyond...', SCANS),
  DLEAD_SLOPE: info('...plus this times her speed, driving and leading (average, less 0.5)...', SCANS),
  DLEAD_CHAIN: info('...plus this for each pass the possession has made: a long chain gives her time to get there...', SCANS),
  DLEAD_COUNTER: info('...less this on a counter-attack (ball won in play), when she starts deep.', SCANS),
  INTENT_SHORT: info('Intent "defence": value taken off a pass for each band it gains beyond one: she plays the short, safe ball.', CHOOSES),
  INTENT_CARE: info('Intent "defence": a short pass (a band or less) goes astray this share less often: thrown with care.', PASS_ODDS),
  INTENT_LONG: info('Intent "attack": value added to a pass for each band it gains beyond one: the long ball up to a high WA and GA.', CHOOSES),
  INTENT_GA_RANGE: info('Intent "attack": the GA plays closer to the GS role; this much is added to her close-shot logit (the GS bib has 1.0 over her).', ['CIRCLE', 'FEED']),
  INS_W1: info('How hard a rung-1 instruction pulls on her play.', ['READ']),
  INS_W2: info('How hard a rung-2 instruction pulls.', ['READ']),
  INS_W3: info('How hard a rung-3 instruction pulls.', ['READ']),
  INS_STRETCHED: info('An instruction one tier beyond her: this share of the effect.', ['READ']),
  INS_FLOUNDER: info('An instruction two or more tiers beyond her: this share of the effect (negative: worse than no instruction).', ['READ']),
  TRANSITION_FADE: info('The turnover moment fades while the ball is held: the edge is multiplied by this for every half-second a carrier holds it on a counter-attack.', HOLDS),
  VALUE_REL: info('How far the value of having the ball (outside the circle) follows this side\'s own shooters: 0 = the fixed table V_*, 1 = scaled by the best shooter\'s shot value at average separation over V_CIRCLE. Stops a side with a poor GS valuing endless circulation above any feed.', CHOOSES),
  V_REF: info('The best shot value of an average pair of shooters at average separation. A side above it values the ball more, below it less (with VALUE_REL).', CHOOSES),
  STALE: info('Each pass sideways or back (round the attacking third instead of into the circle, too) takes this share off the value of keeping the ball where it is or passing it back: the defence settles, and sooner or later the ball has to go forward.', ['A_CHOOSE', 'A_SCAN', 'CAUGHT']),
  SETTLE: info('...and the pass that goes round is easier to pick off: tips and lane interceptions on a pass sideways or back are up by this times how stale the possession is (1 − its staleness).', PASS_ODDS),
  URGE: info('...and she risks more to get it forward: losing the ball weighs this much less in her choice, times how stale the possession is.', CHOOSES),
  STALE_KEEP: info('A side protecting a lead feels the ball going stale this much less, at its most protective: running the clock is a reason to keep it, but not for ever.', ['A_CHOOSE', 'A_SCAN', 'CAUGHT']),
  MUDDLE_COH: info('Muddle (a change of plan mid-match, or a plan the side does not know as well as its old one) takes this much off cohesion, a unit of muddle at a time, until the side settles. Only the live game has muddle; the visualiser never sets it.', ['READ']),
  TEMPER: info('How far temperament moves her from 1: 1 is exactly the live engine (battler, frontrunner, nervy, big-game, leader, by score, quarter and who is the underdog), 0 switches it off. Scales every skill she uses, attacking or defending, and the shooter\'s accuracy.', [...SCANS, ...CHOOSES, 'READ', 'CLEAR', 'RELEASE', 'FEED', 'FLIGHT', 'ARRIVE', 'CAUGHT', 'SHOOT', 'MISS']),
  INS_STRETCH_DO: info('A brief that sets her stance or her lead in the duel: stretched by it, she carries it out this share of the time and otherwise plays her own game. Floundering, she always tries it and mistimes it.', SCANS),
  INS_COMMIT: info('A set move ("Show for the ball", "Work the circle"), executed: made early, before her marker has her position, it is worth this much more in its contest (skill units). Only worth it where the move suits her.', SCANS),
  TIMING_W: info('The share of a lead\'s contest (sighted or blind) decided by timing: her disguise (leadTiming, circleWork) against her marker\'s read (denyFront). The rest is legs and hands.', SCANS),
  SWITCH_READ: info('Switching marks: players swap when their attackers cross as well as they understand it. A set play\'s bonus for its receiver changes by this × (her marker\'s switching − 0.5): a marker who switches well takes some of it off, one who chases through the crowd adds to it.', SCANS),
  BREAK_SEP: info('"Go the moment we win it": for the first BREAK_PASSES passes after her side wins it she breaks a band up the court and is this much freer (logit), a target while the defence is unset. Mistimed, she goes but gains nothing.', SCANS),
  BREAK_LEGS: info('...but a marker quicker than her goes with her and stays goal-side: this times how much quicker (speed, 0..1) comes off.', SCANS),
  BREAK_DRAW: info('...and her marker going back with her leaves their centre third a player short: team-mates there are this much freer.', SCANS),
  BREAK_PASSES: info('How many passes the break lasts: "Go the moment we win it" counts only this early in a possession won from the other side.', SCANS),
  HAND_FLOOR: info('Skill (0..20) below which a girl has no strong side yet: she catches with both hands and throws off whichever foot she lands on. Salience is ((skill − floor) / span)², about 0.03 at a U13 average, 0.13 at U17, near 1 for an elite senior.', [...SCANS, ...PASS_ODDS, 'FEED', 'SHOOT']),
  HAND_SPAN: info('Skill range over which a hand goes from no matter to all that it can (see HAND_FLOOR).', [...SCANS, ...PASS_ODDS, 'FEED', 'SHOOT']),
  HAND_LEAD: info('She leads to her strong side, and markers are used to right-handers: the rarer hand gains this much separation (logit, at full salience), centred so the league as a whole neither gains nor loses.', SCANS),
  HAND_DENY: info('How much of the lead edge a marker\'s own marking salience takes back: she has learned which way the girl in front of her goes.', SCANS),
  HAND_ODD: info('Unfamiliarity in a face-to-face duel (tip, lane, shot): everyone has practised against right-handers, so the rarer hand gains on either side of the ball. Weighted against the geometry (opposite hands favour the defender) in handDuel.', [...PASS_ODDS, 'FEED', 'TIPPED', 'PRESSED', 'LANE_INT', 'SHOOT']),
  HAND_TIP: info('The passer\'s marker, face to face (handDuel): an opposite-handed marker has her strong arm across the favourite throw, and the rarer hand is the unfamiliar one. Tip odds move this much (logit) per unit of duel.', [...CHOOSES, 'RELEASE', 'CLEAR', 'FEED', 'TIPPED', 'PRESSED']),
  HAND_REACH: info('A help defender against the passer (handDuel): lane interceptions × (1 + this × duel).', [...PASS_ODDS, 'FEED', 'LANE_INT']),
  HAND_BLOCK: info('The shooter\'s keeper (handDuel): shot pressure × (1 + this × duel).', SHOT),
};

/* ---- READING A PLAYER --------------------------------------------------- */

/* How much each skill tires. Legs go first, hands later, the head last; how
   fast the head goes depends on the girl. */
const PHYSICAL = new Set(['speed', 'driving', 'leading', 'stamina', 'rebounding']);
const MENTAL_FADE = { nervy: 0.25, frontrunner: 0.15, bigGame: 0.10, steady: 0.05, leader: 0.05, battler: 0 };

/* TEMPERAMENT ON COURT, as the live engine has it (emulate.js
   `temperamentOnCourt`): one factor per girl for the match situation, the
   score margin from HER side, her side's strength on paper against the
   other's (`gap`, negative for the underdog) and the quarter. The live engine
   scales each unit's strength and the shooter's accuracy by it; here it
   scales every skill she uses, for both sides (a defender reads the situation
   from her own side: margin and gap reversed). TEMPER scales how far it
   moves from 1, so the visualiser can switch it off to show what it did. */
export function moodOf(player, situation) {
  if (!situation || !player) return 1;
  return 1 + K.TEMPER * (temperamentOnCourt(player, situation.margin, situation.gap, situation.quarter) - 1);
}
export const mirror = (sit) => (sit ? { ...sit, margin: -sit.margin, gap: -sit.gap } : null);

/* The same factor, with the rule that set it, for the visualiser. The factor
   itself always comes from the live engine's function, so they cannot drift. */
export const TEMPERAMENTS = {
  steady: { label: 'Steady', rule: 'Never moved by the situation.', fade: 'Vision fades 5% of fatigue.' },
  battler: { label: 'Battler', rule: 'Behind by 3 or more: ×1.06, plus 0.012 a goal behind, up to ×1.18. Otherwise ×0.99.', fade: 'Vision never fades.' },
  frontrunner: { label: 'Frontrunner', rule: 'Ahead by 7 or more: ×1.10. Behind by 5 or more: ×0.86. Otherwise ×0.97.', fade: 'Vision fades 15% of fatigue.' },
  nervy: { label: 'Nervy', rule: 'Within 6 in the 3rd or 4th quarter: ×0.85. More than 12 either way: ×1.04. Otherwise ×0.96.', fade: 'Vision fades 25% of fatigue.' },
  bigGame: { label: 'Big-game', rule: 'Underdog: ×1 + 0.075 a point of paper strength, up to ×1.14. Favourite: ×1 − 0.03 a point, down to ×0.93.', fade: 'Vision fades 10% of fatigue.' },
  leader: { label: 'Leader', rule: 'Within 6 in the 3rd or 4th quarter: ×1.05. Otherwise ×1.', fade: 'Vision fades 5% of fatigue.' },
};
export function temperamentRule(player, sit) {
  const trait = player?.hidden?.temperament || 'steady';
  if (!sit) return { trait, raw: 1, f: 1, why: 'no match situation' };
  const { margin, gap, quarter } = sit;
  const late = quarter >= 3, tight = Math.abs(margin) <= 6;
  const sc = margin > 0 ? `ahead by ${margin}` : margin < 0 ? `behind by ${-margin}` : 'level';
  let why;
  switch (trait) {
    case 'battler': why = margin < -2 ? `${sc}: digs in` : `${sc}: a touch flat`; break;
    case 'frontrunner': why = margin > 6 ? `${sc}: flying` : margin < -4 ? `${sc}: head drops` : `${sc}: a touch below her best`; break;
    case 'nervy': why = tight && late ? `${sc} in Q${quarter}: tightens up` : Math.abs(margin) > 12 ? `${sc}: decided, so she relaxes` : `${sc}: on edge`; break;
    case 'bigGame': why = gap < 0 ? `underdog by ${(-gap).toFixed(1)}: rises to it` : gap > 0 ? `favourite by ${gap.toFixed(1)}: coasts` : 'evenly matched'; break;
    case 'leader': why = tight && late ? `${sc} in Q${quarter}: takes charge` : 'not tight and late'; break;
    default: why = 'steady';
  }
  const raw = temperamentOnCourt(player, margin, gap, quarter);
  return { trait, raw, f: moodOf(player, sit), why };
}

/* A side's strength on paper, as the first engine measured it for
   "who is the underdog": its attacking and defending units' key attributes,
   with fatigue, bib fit and trust, and no temperament. */
const ATK_UNIT = ['GS', 'GA', 'WA', 'C'], DEF_UNIT = ['GK', 'GD', 'WD', 'C'];
function unitPaper(on, positions) {
  let sum = 0, n = 0;
  for (const pos of positions) {
    const a = on[pos];
    if (!a) continue;
    const keys = POS_KEY_ATTRS[pos];
    let s = 0;
    for (const k of keys) s += a.player.attr[k] || 10;
    sum += (s / keys.length) * (1 - 0.35 * (a.fatigue || 0)) * fitOf(a, pos) * trustConfidence(a);
    n++;
  }
  return n ? sum / n : 11;
}
export const paperStrength = (on) => (unitPaper(on, ATK_UNIT) + unitPaper(on, DEF_UNIT)) / 2;

/* Skill k of agent a, 0..1, with fatigue, bib fit, temperament and trust.
   `situation` is HER side's (use `mirror` for a defender). */
/* Bib fit is asked for on every read of every skill and cannot change
   within a possession, so it is kept per agent (the agent objects are made
   afresh for each match roll). */
const FIT = new WeakMap();
function fitOf(a, pos) {
  let m = FIT.get(a);
  if (!m) { m = {}; FIT.set(a, m); }
  return m[pos] ?? (m[pos] = fitFactor(a.player, pos));
}
export function eff(a, k, pos, situation) {
  if (!a) return 0.5;
  const raw = (a.player.attr?.[k] ?? 10) / 20;
  const fade = PHYSICAL.has(k) ? 0.35 : k === 'vision' || k === 'decisions' ? MENTAL_FADE[a.player.hidden?.temperament || 'steady'] ?? 0.05 : 0.15;
  return clamp(raw * (1 - fade * (a.fatigue || 0)) * fitOf(a, pos) * moodOf(a.player, situation) * trustConfidence(a), 0, 1.2);
}

/* Understanding tier of agent a in concept k, 0..1, fading like the head. */
export function grasp(a, k) {
  if (!a) return 0.4;
  const t = (a.player.understanding?.[k] ?? 1) / 3;
  const fade = MENTAL_FADE[a.player.hidden?.temperament || 'steady'] ?? 0.05;
  return clamp(t * (1 - fade * (a.fatigue || 0)), 0, 1);
}

/* FORCING WIDE: the habit of a WD or GD who understands denying the front
   well enough (CHAN_MIN): below it she does not channel at all; above it,
   as tightly as she understands it. 0..1. */
export function channelOf(d) {
  return d && K.CHAN_MIN < 1 ? clamp((grasp(d, 'denyFront') - K.CHAN_MIN) / (1 - K.CHAN_MIN), 0, 1) : 0;
}

/* Mechanistic step 3 on trial: the court decides space (K.GEO). */
const geoOn = (S) => !!(K.GEO && S.grid);
/* A trace of the briefs on the court, for tools only (off: nothing is
   logged and nothing changes). Each row is one decision a girl with a brief
   made: whether she took its action, and what the race says it won or cost
   her against her best other choice, with no misjudgement. */
export const BRIEF_LOG = { on: false, rows: [] };
const logBrief = (row) => { if (BRIEF_LOG.on) BRIEF_LOG.rows.push(row); };
/* Goal-side, however far off or shaded. */
const goalish = (x) => x === 'goal' || x === 'deep' || x === 'shade';
/* A marker's brief as a place to stand: stay goal-side drops off deep,
   force her weak side shades across to her strong hand. */
const BRIEF_STANCE = { stay_goalside: 'deep', force_her_weak_side: 'shade' };
/* Which way across the court her strong hand is, in the attacking frame
   (y grows to her right as she faces the post). */
const strongY = (a) => (handOf(a?.player) === 'L' ? -1 : 1);
/* Height, 0..1 over the adult range: 160 cm to 195 cm. */
export const heightOf = (a) => (a ? clamp((a.player.heightCm - 160) / 35, 0, 1) : 0.5);

/* ---- HANDEDNESS --------------------------------------------------------

   Which hand she favours (content.js: about one girl in eight is left-
   handed). The bands have no left and right, so the hand works as a matchup
   between two girls, the way the old spatial simulation measured it:

     leading     she leads to her strong side, and markers have spent their
                 lives marking right-handers, so the rarer hand gets free a
                 little more; a marker who has learned her (marking salience)
                 takes some of it back;
     the tip,    face to face, two things: a defender of the opposite hand
     the lane,   has her strong arm on the side the passer prefers to throw
     the shot    (or the shooter to release), and whoever has the rarer hand
                 is the one the other has not practised against (HAND_ODD).

   Every term is centred on the population, so a league of random squads
   scores as it did: the common case gives up a little and the rare one gains
   more. It shifts advantage between matchups, and a left-hander is worth
   finding on either side of the ball, without anyone better on average.

   SALIENCE. Squared in skill, from the old simulation: below about 8 of 20
   she has no strong side worth the name. A U13 average girl is at about
   0.03, a good U17 about 0.13, an elite senior near 1. The squad screen
   already tells the manager it matters more every year they play. */
const HAND_SAME = HAND_LEFT_RATE ** 2 + (1 - HAND_LEFT_RATE) ** 2;
export function handSalience(a, k, pos, situation) {
  if (!a) return 0;
  const lv = clamp((eff(a, k, pos, situation) * 20 - K.HAND_FLOOR) / K.HAND_SPAN, 0, 1);
  return lv * lv;
}
/* +: the rare hand (left), −: the common one; mean zero. */
export const handRarity = (a) => (a ? (handOf(a.player) === 'L' ? 1 - HAND_LEFT_RATE : -HAND_LEFT_RATE) : 0);
/* Two girls facing: + if opposite hands (the rare pairing), − if the same;
   mean zero over random pairs. */
export const handFacing = (a, b) => (a && b ? (handOf(a.player) === handOf(b.player) ? -(1 - HAND_SAME) : HAND_SAME) : 0);

/* A face-to-face duel between defender `d` and attacker `a`, in [−1.3, 2.3]
   at full salience: + favours the defender. */
function handDuel(d, a, sal) {
  if (!sal) return 0;
  return sal * (handFacing(d, a) + K.HAND_ODD * (handRarity(d) - handRarity(a)));
}

/* The lead to her strong side, as a separation logit. */
export function handLead(S, bib) {
  const a = S.attack[bib], dBib = OPPOSITE[bib], d = S.defence[dBib];
  if (!a) return 0;
  const net = handSalience(a, 'leading', bib, S.situation) - K.HAND_DENY * handSalience(d, 'marking', dBib, mirror(S.situation));
  return K.HAND_LEAD * handRarity(a) * clamp(net, 0, 1);
}
const avg = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;
const sig = (x) => 1 / (1 + Math.exp(-x));
/* The standard normal's distribution function (Abramowitz and Stegun 7.1.26,
   good to 1e-7): the odds that a race margin with a normal spread falls
   below zero. */
const phi = (z) => {
  const t = 1 / (1 + 0.3275911 * Math.abs(z) / Math.SQRT2);
  const e = 1 - t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429)))) * Math.exp(-z * z / 2);
  return z >= 0 ? (1 + e) / 2 : (1 - e) / 2;
};
const logit = (p) => Math.log(p / (1 - p));
const value = (band) => [K.V_D_CIRCLE, K.V_D_THIRD, K.V_CENTRE, K.V_A_THIRD, K.V_CIRCLE][band];

function gauss(rng) {
  const u = Math.max(1e-9, rng());
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
}

/* ---- INSTRUCTIONS FROM THE LINEUP SCREEN -------------------------------- */

/* A brief belongs to a bib. Its pull is its rung's weight, times how she
   manages it: in full if it is within her understanding, half if it stretches
   her, and NEGATIVE if it is two tiers beyond her: she tries, gets it wrong,
   and is worse off than if she had been left alone (content.js: "flounders").

   NOTE: in the live engine (emulate-match.js) briefs change only what a girl
   learns, never the match. Here they change the match. See the spec. */
export function insPull(agent, key) {
  if (!agent || !key || !INSTRUCTIONS[key]) return { f: 0, grade: null };
  const grade = instructionOutcome(agent.player, key);
  const w = [0, K.INS_W1, K.INS_W2, K.INS_W3][INSTRUCTIONS[key].tier || 1];
  const g = grade === 'executes' ? 1 : grade === 'stretched' ? K.INS_STRETCHED : K.INS_FLOUNDER;
  return { f: w * g, grade };
}
/* The pull of `bib`'s brief if it is one of `keys`, else 0. */
function brief(S, side, bib, keys) {
  const key = (side === 'atk' ? S.ins : S.defIns)[bib];
  if (!key || !keys.includes(key)) return { f: 0, key: null };
  const agent = (side === 'atk' ? S.attack : S.defence)[bib];
  return { ...insPull(agent, key), key };
}
/* A brief without the ball, rolled once a possession (resolveChain): carried
   out, mistimed, or (stretched, some of the time) not at all. */
const offA = (S, bib, key) => (S.offA?.[bib]?.key === key ? S.offA[bib] : null);
const onBreak = (S) => !!S.counter && S.passes < K.BREAK_PASSES;
const OFF_ATK = ['go_at_once'];
const LEAD_INS = ['show_for_it'];
const CIRCLE_INS = ['work_the_circle'];
const DENY_INS = ['stay_goalside', 'force_her_weak_side'];
const CHOICE_INS = ['take_the_safe_ball'];

/* What each instruction does in the chain, for the visualiser. */
export const INS_EFFECT = {
  take_the_safe_ball: 'Choose: she never tries a pass longer than one band; she holds for a closer option instead. For a weak passer whose long ball goes astray; it costs a good one the long ball. Floundering, she takes any short pass, even a marked one.',
  show_for_it: 'The duel: she comes towards the ball, early (INS_COMMIT), into the passer\'s eyeline: the passer always sees her and sees her as she is, with no misjudgement, so a slow decider can let go at once. The costs: no run away from the ball, a lead towards it gives up ground, and her marker knows where she is going (no disguise). For the girl in front of a slow passer, or when everyone is tightly marked',
  work_the_circle: 'The circle duel: she keeps moving and never takes on the body battle; behind her keeper she leads out, further from the post. For a shooter out-muscled by her keeper.',
  stay_goalside: 'The duel: she plays goal-side, whatever the team does, and is already there on the other side\'s break, when nobody else has a stance yet: a run past her is a body contest, not a race. The ball in front of her is conceded. For a slow marker against a quick attacker; it costs a quick one who would win the race and could deny in front',
  force_her_weak_side: 'The duel: she shows the attacker her weaker hand. Her strong-side lead is gone, she is less free by her hand\'s salience (WEAK_HAND), and caught there she passes off her weaker hand (WEAK_THROW); but she is shown the middle (WEAK_MIDDLE). Against a skilled, one-sided attacker; wasted against a raw one, for whom the middle is all she gains',
  go_at_once: 'After winning it: a WA or GA breaks a band up the court for the first passes (BREAK_SEP), a target for the long ball, and her marker goes back with her, leaving their centre third short (BREAK_DRAW); a quicker marker stays with her (BREAK_LEGS). She is no short outlet, and the sprint tires her. She defends as usual.',
};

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
const TIGHT_MOMENTS = new Set(['fronted', 'held_shooter', 'one_on_one']);

/* What each set play is, as a short script of receptions: the bib meant to
   catch, and where. The step pointer lives in the state. */
export const PLAY_SCRIPTS = {
  split_line: [{ bib: 'WA', band: 2 }, { bib: 'GA', band: 3 }, { bib: 'GS', band: 4 }],
  overload_double_drive: [{ bib: 'GA', band: 3 }, { bib: 'WA', band: 3 }, { bib: 'GS', band: 4 }],
  clear_and_drive: [{ bib: 'WA', band: 3 }, { bib: 'GA', band: 4 }],
  screen_and_free: [{ bib: 'GA', band: 3 }, { bib: 'GS', band: 4 }],
  feed_the_pocket: [{ bib: 'WA', band: 3 }, { bib: 'GS', band: 4 }],
};
/* Drilling, made concrete: is this pass the suited play's next scripted
   pass, and has the suited play been run to its end? */
const onScript = (S, bib) => !S.noDrill && !!(S.sel?.suited && PLAY_SCRIPTS[S.sel.tactic]?.[S.playStep]?.bib === bib);
/* SET PLAYS ON THE COURT (GEO): each step of a play is what its players do
   (content.js describes each one). Every step: the receiver's lead is
   drilled to the passer's first look (her timing error × 1 − execution),
   the passer knows where she will be (no misjudging her), and her
   team-mates keep her space. And what each play has its other players do:
     stack   the split line: WA and GA stacked on the line, so their markers
             have to guess the way they will split (either is the receiver);
     decoy   she runs away from the ball and is no option, taking her marker
             (and, drag, the nearest helper, unless the defence switches);
     screen  she stands in the GK's path: the GK goes the long way round;
     pocket  the receiver runs to the corner by the goal line.
   A play run in the wrong picture does the same things, to less effect. */
const PLAY_ACTS = {
  split_line: [{ stack: true, alt: 'GA' }],
  overload_double_drive: [{ decoy: 'WA', drag: true }],
  clear_and_drive: [{ decoy: 'GA' }, { decoy: 'GS' }],
  screen_and_free: [{}, { decoy: 'GA', screen: true }],
  feed_the_pocket: [{ pocket: true }],
};
function playActOf(S) {
  if (!geoOn(S) || S.noDrill || !S.sel?.tactic) return null;
  const step = PLAY_SCRIPTS[S.sel.tactic]?.[S.playStep];
  if (!step) return null;
  const act = PLAY_ACTS[S.sel.tactic]?.[S.playStep] || {};
  const alt = act.alt && (!act.stack || S.centreFirst) ? [act.alt] : [];
  return { ...act, bibs: [step.bib, ...alt], exec: S.execution || 0, step: S.playStep, claim: null };
}
const playDone = (S) => !S.noDrill && !!(S.sel?.suited && PLAY_SCRIPTS[S.sel.tactic] && S.playStep >= PLAY_SCRIPTS[S.sel.tactic].length);

/* Cohesion: plan familiarity centred on an average side, so an average side
   plays exactly as before: +0.78 at 90, 0 at 55, −1 at 10. */
export const cohesionOf = (fam) => clamp(((fam ?? 0.55) - 0.55) / 0.45, -1.25, 1);
const coh = (S) => (S.noDrill ? 0 : S.coh || 0);
const dcoh = (S) => (S.noDrill ? 0 : S.dcoh || 0);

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
   the code does. `col` and `row` place it; `lane` is its zone. `reads` lists
   the inputs the state uses, by kind. The constants it uses are in K_INFO. */
const R = (skills = [], understanding = [], team = [], instructions = [], other = []) => ({ skills, understanding, team, instructions, other });
const SEP_READS = R(['speed', 'leading', 'driving', 'marker: marking, speed'], ['leadTiming', 'spacing', 'marker: denyFront, switching'],
  ['called play + execution', 'habits', 'team tactics', 'plan style', 'emphasis (both sides)', 'defence: denyFront, helpCover'],
  ['leading briefs', 'spacing briefs', 'marker\'s fronting briefs'], ['moment', 'lapse', 'fatigue', 'bib fit', 'temperament', 'trust', 'held time']);
const CHOOSE_READS = R(['vision', 'accuracy, feed (pass odds)', 'markers\' marking, intercepting, height'], ['ballChoice (patience)'],
  ['plan style (patient / fast)', 'emphasis', 'familiarity (pull to the play)'], ['take_the_safe_ball', 'go_at_once'],
  ['separation of each option', 'value of each band', 'lapse: flat_pass, panics', 'held time']);
const HOLD_READS = R(['driving', 'marker: marking'], [], [], [], ['held time']);
export const STATES = {
  START_REBOUND: { label: 'Defensive rebound', lane: 'D', col: 0, row: 0, kind: 'start', what: 'A missed shot taken by the defending circle pair. GK or GD has it in the circle; the chain starts in the defensive third.', reads: R(['rebounding'], ['reboundBox']) },
  START_TURNOVER: { label: 'Gained ball', lane: 'ANY', col: 0, row: 2, kind: 'start', what: 'Won it where it was lost: an interception, a loose ball, a free pass. The girl who won it carries it, in that band, and the chain starts in that zone.', reads: R([], ['transition (both sides)'], ['plan style: fast'], ['turnover briefs']) },
  START_CENTRE: { label: 'Centre pass', lane: 'ANY', col: 0, row: 3, kind: 'start', what: 'After a goal, and at each quarter. GA, WA, WD and GD break into the centre third; the first catch must be there.', reads: R() },
  READ: { label: 'Read the moment', lane: 'ANY', col: 1, row: 3.5, kind: 'step', what: 'The defence sets its picture (fronted, one-on-one, packed circle...). The attack calls a play, or does not. Drilling acts here first: familiarity decides WHICH play is called, sharpness how well it is run, and familiarity also sets each side\'s cohesion for the whole possession. A bad habit may be drawn, to show later. Instructions are graded against each girl\'s understanding (executes / stretched / flounders).', reads: R(['defence: marking, intercepting, speed'], ['ballChoice', 'transition', 'the play\'s concept'], ['repertoire', 'familiarity', 'sharpness', 'plan style', 'defence: denyFront'], ['every brief, graded'], ['lapses']) },

  D_SCAN: { label: 'Scan: clear out', lane: 'D', col: 2, row: 0, kind: 'step', what: 'Defensive third. The opposition\'s shooters mark our GK and GD, and their wings and centre mark the receivers of the clear. Separation for every legal receiver, as everywhere, but the receivers are WD, C and GD showing to get the ball out.', reads: SEP_READS },
  D_CHOOSE: { label: 'Choose: clear/reset', lane: 'D', col: 3, row: 0, kind: 'step', what: 'Defensive third. A ball into the centre third is a CLEAR (pressed, busier lanes); a ball across or back to the GK is a reset. Losing it here hands the other side the ball in their attacking third, so the value model makes her careful.', reads: CHOOSE_READS },
  D_HOLD: { label: 'Hold (defence)', lane: 'D', col: 2, row: 1, kind: 'step', what: 'Nothing good enough yet. Half a second passes; drivers keep working.', reads: HOLD_READS },
  CLEAR: { label: 'Clear', lane: 'D', col: 4, row: 0, kind: 'step', what: 'The first ball out of defence, into the centre third. Her marker (usually their GS or GA) and their press try to pick it off at release; the lanes out are busier.', reads: R(['passer: accuracy, feed, vision', 'marker: marking, intercepting, height'], [], ['defence emphasis "attack" (pushing up)'], [], ['penalty: marker out']) },
  PRESSED: { label: 'Clear picked off', lane: 'D', col: 5, row: 1, kind: 'turnover', what: 'The press won it. Turnover to the presser, deep in our half: their best place to have it.', reads: R() },

  C_SCAN: { label: 'Scan: transit', lane: 'C', col: 2, row: 2, kind: 'step', what: 'Centre third. Every legal receiver\'s separation. At a centre pass, only receivers in the centre third count.', reads: SEP_READS },
  C_CHOOSE: { label: 'Choose: transit', lane: 'C', col: 3, row: 2, kind: 'step', what: 'Centre third: value, not bib. Forward options seen first; a low-vision passer may not see the ball back to the WD.', reads: CHOOSE_READS },
  C_HOLD: { label: 'Hold (centre)', lane: 'C', col: 2, row: 3, kind: 'step', what: 'Half a second passes; drivers keep working.', reads: HOLD_READS },

  A_SCAN: { label: 'Scan: position', lane: 'A', col: 2, row: 4, kind: 'step', what: 'Attacking third. The feeder is on the circle edge. Shooters work for position against their keeper: holding, circle work and height count, as do the hold, roll-off and fronting. A defence protecting the circle edge has its WD and C on the edge, off their own players.', reads: R(['shooters: holding, leading, driving, height', 'keepers: marking, speed, height'], ['circleWork', 'leadTiming', 'keepers: denyFront'], ['plan style', 'emphasis', 'called play'], ['circle briefs', 'keepers\' fronting briefs'], ['moment', 'lapse']) },
  A_CHOOSE: { label: 'Choose: feed/keep', lane: 'A', col: 3, row: 4, kind: 'step', what: 'Attacking third. A ball into the circle is a FEED, valued by the shot it should lead to (the free shooter is worth more than the marked one). Otherwise a pass across the edge, or back out to reset.', reads: CHOOSE_READS },
  A_HOLD: { label: 'Hold (edge)', lane: 'A', col: 2, row: 5, kind: 'step', what: 'The feeder holds on the edge; shooters keep working.', reads: HOLD_READS },
  FEED: { label: 'Feed', lane: 'A', col: 4, row: 4, kind: 'step', what: 'The ball into the circle. Flat to a free shooter; a lob over a fronting keeper (height counts more, wilder); a bounce past tight marking (harder to read, wilder). Tipped by the feeder\'s marker, picked off by GK/GD (or a WD or C holding the edge), contested, dropped, or stepped with. Contact gives a penalty.', reads: R(['feeder: accuracy, feed, vision', 'shooter: holding, leading, height', 'keepers: marking, intercepting, height'], ['keepers: helpCover', 'read_the_feeder'], ['defence plan: circle edge, zone', 'emphasis'], ['cover briefs', 'circle briefs'], ['feed type', 'held time', 'moment: packed circle']) },
  FEED_LOST: { label: 'Feed lost', lane: 'A', col: 5, row: 5, kind: 'turnover', what: 'Tipped, intercepted, contested, astray or stepped. Turnover in the circle or on its edge.', reads: R() },

  CIRCLE: { label: 'Circle: shoot/pass', lane: 'CIRCLE', col: 3, row: 6, kind: 'step', what: 'The shooter has it. Where she caught it (close, mid, long) comes from her separation, her holding and her bib. Shoot, pass across to the other shooter for a closer shot, or recycle it to the edge. Shooters are told to shoot (SHOOT_BIAS).', reads: R(['shooting', 'accuracy', 'holding', 'keeper: marking, intercepting, height'], ['circleWork'], [], ['circle briefs'], ['separation at the catch', 'fatigue', 'temperament', 'trust', 'rush_shot']) },
  CIRCLE_HOLD: { label: 'Hold (circle)', lane: 'CIRCLE', col: 2, row: 7, kind: 'step', what: 'She looks for better; the other shooter works.', reads: HOLD_READS },
  SHOOT: { label: 'Shoot', lane: 'CIRCLE', col: 4, row: 6, kind: 'step', what: 'pGoal from her shooting and accuracy, the range, how free she caught it, the named keeper\'s pressure, fatigue, and rushing it.', reads: R(['shooting', 'accuracy', 'keeper: marking, intercepting, height'], [], [], [], ['range', 'rush_shot habit']) },
  MISS: { label: 'Missed', lane: 'CIRCLE', col: 5, row: 6, kind: 'step', what: 'Off the ring. The two shooters and the two circle defenders go up for it: how close each is to the post, her rebounding and her height. The defence is inside, more so if it boxes out.', reads: R(['GS, GA, GK, GD: rebounding, height'], ['defence: reboundBox']) },
  PUTBACK: { label: 'Offensive rebound', lane: 'CIRCLE', col: 4, row: 7, kind: 'step', what: 'The attack has it back, in the circle, under pressure.', reads: R() },
  GOAL: { label: 'GOAL', lane: 'CIRCLE', col: 5, row: 7, kind: 'goal', what: 'Centre pass to the other side.', reads: R() },
  DEF_REBOUND: { label: 'Defence rebounds', lane: 'CIRCLE', col: 6, row: 6, kind: 'turnover', what: 'Possession ends; the other side starts in its defensive third.', reads: R() },

  RELEASE: { label: 'Release', lane: 'PASS', col: 6, row: 2, kind: 'step', what: 'An ordinary pass (not a clear, not a feed). Her own marker, at three feet, tries to tip it.', reads: R(['passer: accuracy, feed, vision', 'marker: marking, intercepting, height'], [], [], [], ['penalty: marker out']) },
  TIPPED: { label: 'Tipped at release', lane: 'PASS', col: 7, row: 1, kind: 'turnover', what: 'Her marker got a hand to it.', reads: R() },
  FLIGHT: { label: 'In flight', lane: 'PASS', col: 7, row: 2, kind: 'step', what: 'Off target with nobody near it, or picked off by a help defender in the lane. Zone defences cover the lanes (until a patient attack wears them down); a defensive GA screening the centre third adds a help defender there.', reads: R(['passer: accuracy', 'help: intercepting'], ['help: helpCover'], ['defence plan: zone', 'emphasis'], ['cover briefs', 'hold_the_width'], ['distance', 'receiver\'s separation', 'passes so far']) },
  WAYWARD: { label: 'Wayward / out', lane: 'PASS', col: 8, row: 1, kind: 'turnover', what: 'Off target. Out of court or loose; the receiver\'s marker restarts it.', reads: R() },
  LANE_INT: { label: 'Lane interception', lane: 'PASS', col: 8, row: 0, kind: 'turnover', what: 'A help defender read it.', reads: R() },
  ARRIVE: { label: 'Arrives', lane: 'PASS', col: 8, row: 2, kind: 'step', what: 'If she is not free, her marker contests it. Then she must hold it; contact by the marker is a penalty.', reads: R(['receiver: holding, leading, height', 'marker: marking, intercepting, height'], [], [], [], ['separation']) },
  CONTESTED: { label: 'Won by marker', lane: 'PASS', col: 9, row: 1, kind: 'turnover', what: 'The marker took it off her.', reads: R() },
  DROPPED: { label: 'Dropped', lane: 'PASS', col: 9, row: 0, kind: 'turnover', what: 'Arrived clean, and she fumbled it.', reads: R() },
  PENALTY: { label: 'Penalty pass', lane: 'PASS', col: 8, row: 3, kind: 'step', what: 'Contact by the defender. The attack keeps it, and the offender stands out for the next pass.', reads: R() },
  CAUGHT: { label: 'Caught', lane: 'PASS', col: 9, row: 2, kind: 'step', what: 'She has it, with the separation she caught it with. Footwork, offside and her own contact lose it. The play moves on a step if she was its receiver. The chain carries on in the zone she caught it in.', reads: R(['holding'], [], [], [], ['separation']) },
  INFRINGE: { label: 'Footwork / offside', lane: 'PASS', col: 10, row: 2, kind: 'turnover', what: 'Free pass to the other side.', reads: R() },
  HELD_BALL: { label: 'Held ball (3s)', lane: 'ANY', col: 1, row: 6, kind: 'turnover', what: 'Three seconds gone with no legal option. Free pass to her marker. Rare by design: she is forced into a bad pass first.', reads: R() },
};

export const EDGES = [
  ['START_REBOUND', 'READ'], ['START_TURNOVER', 'READ'], ['START_CENTRE', 'READ'],
  ['READ', 'D_SCAN'], ['READ', 'C_SCAN'], ['READ', 'A_SCAN'], ['READ', 'CIRCLE'],
  ['D_SCAN', 'D_CHOOSE'], ['D_CHOOSE', 'D_HOLD'], ['D_HOLD', 'D_SCAN'], ['D_HOLD', 'HELD_BALL'],
  ['D_CHOOSE', 'CLEAR'], ['D_CHOOSE', 'RELEASE'], ['CLEAR', 'PRESSED'], ['CLEAR', 'FLIGHT'],
  ['C_SCAN', 'C_CHOOSE'], ['C_CHOOSE', 'C_HOLD'], ['C_HOLD', 'C_SCAN'], ['C_HOLD', 'HELD_BALL'],
  ['C_CHOOSE', 'RELEASE'],
  ['A_SCAN', 'A_CHOOSE'], ['A_CHOOSE', 'A_HOLD'], ['A_HOLD', 'A_SCAN'], ['A_HOLD', 'HELD_BALL'],
  ['A_CHOOSE', 'FEED'], ['A_CHOOSE', 'RELEASE'], ['C_CHOOSE', 'FEED'],
  ['FEED', 'FEED_LOST'], ['FEED', 'PENALTY'], ['FEED', 'CIRCLE'],
  ['CIRCLE', 'CIRCLE_HOLD'], ['CIRCLE_HOLD', 'CIRCLE'], ['CIRCLE_HOLD', 'HELD_BALL'],
  ['CIRCLE', 'SHOOT'], ['CIRCLE', 'RELEASE'],
  ['SHOOT', 'GOAL'], ['SHOOT', 'MISS'], ['MISS', 'PUTBACK'], ['MISS', 'DEF_REBOUND'], ['PUTBACK', 'CIRCLE'],
  ['RELEASE', 'TIPPED'], ['RELEASE', 'FLIGHT'],
  ['FLIGHT', 'WAYWARD'], ['FLIGHT', 'LANE_INT'], ['FLIGHT', 'ARRIVE'],
  ['ARRIVE', 'CONTESTED'], ['ARRIVE', 'DROPPED'], ['ARRIVE', 'PENALTY'], ['ARRIVE', 'CAUGHT'],
  ['PENALTY', 'CAUGHT'],
  ['CAUGHT', 'INFRINGE'], ['CAUGHT', 'D_SCAN'], ['CAUGHT', 'C_SCAN'], ['CAUGHT', 'A_SCAN'], ['CAUGHT', 'CIRCLE'],
];
const EDGE_SET = new Set(EDGES.map(([a, b]) => `${a}>${b}`));

/* The constants a state reads, from K_INFO. */
export function constantsOf(state) {
  return Object.keys(K).filter((k) => K_INFO[k]?.states.includes(state));
}

/* ---- THE TEAM PLAN AND EMPHASIS ----------------------------------------- */

/* How much of a plan a side can pull off: nothing below 30 familiarity, all
   of it from 90 (as in the first engine), on a floor of 0.3 so a plan always
   changes something about how a side plays, drilled or not. */
const pullOf = (fam) => 0.3 + 0.7 * clamp((fam - 0.3) / 0.6, 0, 1);

/* ---- THE PIECES --------------------------------------------------------- */

/* How free attacker `bib` is, in band `band`, this half-second. Returns the
   separation and every term that went into it, so the visualiser can show
   the sum. */
export function separation(rng, S, bib, band, opts = {}) {
  const { attack, defence, moment, sel, execution, situation, defU } = S;
  const a = attack[bib];
  const dBib = OPPOSITE[bib];
  const d = defence[dBib];
  const inCircle = band === 4;
  const dSit = mirror(situation);
  const free = inCircle
    ? 0.6 * avg([eff(a, 'holding', bib, situation), eff(a, 'leading', bib, situation), eff(a, 'driving', bib, situation)])
      + 0.4 * avg([grasp(a, 'circleWork'), grasp(a, 'leadTiming')])
    : 0.6 * avg([eff(a, 'speed', bib, situation), eff(a, 'leading', bib, situation), eff(a, 'driving', bib, situation)])
      + 0.4 * avg([grasp(a, 'leadTiming'), grasp(a, 'spacing')]);
  let deny = 0.6 * avg([eff(d, 'marking', dBib, dSit), eff(d, 'speed', dBib, dSit)]) + 0.4 * grasp(d, 'denyFront');
  const terms = [];
  /* The defending side's plan changes what a marker is asked to do. */
  const dStyle = S.defPlan?.defenceStyle;
  if (dStyle === 'oneOnOne') deny += K.ONE_ON_ONE_DENY * S.defPull;
  const geo = geoOn(S) && opts.race && isFinite(opts.race.sep);
  if (geo) terms.push([`the race to the catch (${opts.race.sep.toFixed(2)} s)`, K.GEO_SCALE * opts.race.sep + K.GEO_BIAS]);
  else terms.push(['freeing − denial', K.SEP_SLOPE * (free - deny)]);
  /* Drilling: the attack knows each other's runs, the defence its switches. */
  if (coh(S)) terms.push(['drill: knows the runs', K.COH_SEP * coh(S)]);
  if (dcoh(S)) terms.push(['drill: their defence talks', -K.DCOH_SEP * dcoh(S)]);
  terms.push(['base', K.SEP_BIAS]);
  if (band >= 3 && !geo) terms.push(['up the court', -K.SEP_FORWARD * (band - 2)]);
  if (inCircle) {
    if (!geo) terms.push(['in the circle', -K.SEP_CIRCLE]);
    if (!geo) terms.push(['height v her keeper', K.CIRCLE_HEIGHT * (heightOf(a) - heightOf(d))]);
    if (dStyle === 'pressureFeed' && !geoOn(S)) terms.push(['space behind the press', K.PRESS_SPACE * S.defPull]);
  }
  if (MOMENT_TIGHTENS[moment]?.includes(bib)) {
    terms.push([`moment: ${moment}`, -K.MOMENT_TIGHT]);
    if (TIGHT_MOMENTS.has(moment)) {
      const f = (defU.denyFront ?? 0.55) - 0.55;
      if (f) terms.push(['defence fronts', -K.DEFENCE_FRONT * f * (sel.suited && !geoOn(S) ? 0.35 : 1)]);
    }
  }
  /* The attacking plan: a fast side's runners ahead of the ball. (A patient
     side's players showing for it is in the duel: PATIENT_LEAD.) */
  const aStyle = S.atkPlan?.attackStyle;
  if (aStyle === 'fast' && band > S.ball) terms.push(['plan: fast, running', K.FAST_RUN * S.atkPull]);
  /* A zone guards space, not players: it sits deep, so runners ahead of the
     ball find no room. (Its markers all play goal-side: the duel.) */
  if (dStyle === 'zone' && !geo) {
    const holds = Math.max(0, 1 - K.ZONE_DECAY * S.passes);
    if (band > S.ball) terms.push(['their zone: sits deep', -K.ZONE_DEEP * S.defPull * holds]);
  }
  /* Defensive intent: the GA, deep already, is the outlet when the ball is won. */
  if (!geo && S.atkEmphasis === 'defence' && S.counter && bib === 'GA' && band === 2 && S.passes < 2) terms.push(['intent: defence, GA the outlet', K.INTENT_OUTLET]);
  /* The duel outside the circle: her marker's stance, her lead. */
  const du = S.duel?.[bib];
  /* The duel, centred: an even contest adds nothing. */
  if (du && !geo) terms.push([`${inCircle ? 'keeper' : 'marker'} ${du.stance === 'front' ? 'fronting' : du.stance === 'goal' ? 'goal-side' : du.stance === 'muddled' ? 'caught half in front' : 'no stance yet'}${du.markerBrief ? ` (brief: ${du.markerBrief})` : ''}, she ${du.lead === 'hold' ? 'holds' : du.lead === 'roll' ? 'rolls' : du.lead === 'out' ? 'leads out' : 'leads ' + du.lead}${du.brief ? ` (brief: ${du.brief})` : ''} (${du.contest})`, du.z]);
  /* A GA who is no threat lets her GD double the GS. */
  if (bib === 'GS' && inCircle && gdFree(S)) terms.push(['their GD doubling: GA no threat', -K.GD_SAG_SEP]);
  /* Attacking intent on the break: the WA cuts to the pocket, the GA is
     one move from the circle. The intent terms are the band engine's: on
     the court a priority is what the players do (placeOf), not a term. */
  if (!geo && S.atkEmphasis === 'attack' && S.counter && S.passes < 3) {
    if (bib === 'WA' && band === 3) terms.push(['intent: attack, WA cuts to the pocket', K.HIGH_CUT]);
    if (bib === 'GA' && band === 4) terms.push(['intent: attack, GA one move from goal', K.HIGH_LEAD]);
  }
  /* Their attacking intent: their WA and GA hang high. */
  if (!geo && S.defEmphasis === 'attack') {
    if (band === 2) terms.push(['their WA and GA hanging high: no screen', K.HIGH_GAP]);
    if (bib === 'WD') terms.push(['their WA not containing', K.HIGH_WD_FREE]);
    if (bib === 'GD') terms.push(['pinned by their high GA', -K.HIGH_PIN]);
    const caught = caughtHigh(S);
    if (band >= 3 && caught) terms.push(['their WA and GA caught high: defence not set', K.UNSET_SEP * caught]);
  }
  /* Their defensive intent: the GA screens the centre third, leaving the GD. */
  if (!geo && S.defEmphasis === 'defence' && S.defence.GA) {
    const set = screenSet(S);
    if (band === 2 && set) terms.push([`their midfield screen (${Math.round(100 * set)}% set)`, -K.SCREEN_SEP * set]);
    /* Leading across the wall into the final third: her legs against the
       wall's. */
    if (band === 3 && S.ball <= 2 && set) {
      const legsOf = (x, b) => avg(['speed', 'stamina', 'driving'].map((k) => eff(x, k, b, situation)));
      const wall = avg(['GA', 'C', 'WA'].filter((b) => S.defence[b]).map((b) => legsOf(S.defence[b], b)));
      const f = clamp(0.5 - K.EDGE_LEGS * (legsOf(a, bib) - wall), 0, 1);
      if (f) terms.push(['their screen: leading across the wall', -K.SCREEN_EDGE * set * f]);
    }
    /* Their keepers deep and tight: the circle closed, the edge given. */
    if ((bib === 'GS' || bib === 'GA') && inCircle) terms.push(['their GK and GD deep and tight', -K.DEEP_SEP]);
    if (bib === 'GA' && band === 3) terms.push(['their GD sitting off on the edge', K.DEEP_EDGE]);
    if (bib === 'GD' && band <= 1) terms.push(['their GA screening, not marking', K.SCREEN_GD_FREE]);
  }
  /* The play: its receiver is freed if it suits the picture; if it does not,
     four girls are in the wrong shape and everyone else pays. A defender
     told to switch takes some of it off. */
  /* On the court a play is what its players do (PLAY_ACTS), not a term. */
  if (sel.tactic && PLAY_SCRIPTS[sel.tactic] && !S.noDrill && !geoOn(S)) {
    const step = PLAY_SCRIPTS[sel.tactic][S.playStep];
    if (step && step.bib === bib) {
      /* Her marker swaps with a team-mate as the play crosses them, as well
         as she understands switching. */
      const swCut = clamp(1 - K.SWITCH_READ * (grasp(d, 'switching') - 0.5), 0, 1.5);
      if (sel.suited) {
        terms.push([`drill: play ${sel.tactic}, step ${S.playStep + 1}`, K.PLAY_SUITED * execution * K.PLAY_FADE ** S.playStep
          * (1 - 0.38 * ((defU.helpCover ?? 0.55) - 0.55)) * (1 - K.DCOH_PLAY * Math.max(0, dcoh(S))) * swCut]);
      }
      else terms.push([`drill: wrong play ${sel.tactic}`, K.PLAY_SUITED * 0.2 * execution]);
    } else if (!sel.suited && step) {
      terms.push(['drill: wrong play, wrong shape', -K.PLAY_UNSUITED * (0.4 + 0.6 * execution)]);
    }
  }
  /* A habit she carries, in a picture it suits. */
  const habit = S.noDrill ? null : S.habits?.[bib];
  if (habit && HABIT_SUITS[habit]?.includes(moment) && habit !== 'give_and_go') {
    const sharp = clamp((S.sharpness[habit] || 0) / 100, 0, 1);
    terms.push([`drill: habit ${habit}`, K.HABIT * (0.3 + 0.5 * sharp + 0.2 * grasp(a, TACTICS[habit]?.teaches || 'spacing'))]);
  }
  if (!S.noDrill && bib === S.lastPasser && S.habits?.[bib] === 'give_and_go') {
    terms.push(['drill: give and go', K.GIVE_GO * (0.3 + 0.7 * clamp((S.sharpness.give_and_go || 0) / 100, 0, 1))]);
  }
  for (const id of S.noDrill ? [] : S.team || []) {
    if (!TEAM_SUITS[id]?.includes(moment)) continue;
    if (id === 'circle_rotation' && band < 4) continue;
    if (id === 'channelling' && band === 4) continue;
    terms.push([`drill: team ${id}`, K.TEAM_TACTIC * (0.3 + 0.7 * clamp((S.sharpness[id] || 0) / 100, 0, 1))]);
  }
  /* Briefs: her leading, circle and her marker's fronting briefs act in the
     duel (duelOf); the team's spacing briefs here. */
  for (const mate of ATTACK_BIBS) {
    if (mate === bib) continue;
    const go = offA(S, mate, 'go_at_once');
    if (!geo && go && !go.mistimed && onBreak(S) && band === 2) terms.push([`${mate} gone (go the moment we win it): her marker back with her`, K.BREAK_DRAW]);
  }
  /* Her own brief on the break: gone up the court before they turn. */
  const go = offA(S, bib, 'go_at_once');
  if (!geo && go && onBreak(S)) {
    if (!go.mistimed) terms.push(['she went the moment they won it', K.BREAK_SEP]);
    const quicker = eff(d, 'speed', dBib, dSit) - eff(a, 'speed', bib, situation);
    if (quicker > 0) terms.push(['her marker quicker: went with her', -K.BREAK_LEGS * quicker]);
  }
  /* The defender who stood out of play for a penalty pass. */
  if (S.penaltyOff && S.penaltyOff === dBib) terms.push(['marker out of play', 2.0]);
  /* A girl who did not clear after passing clogs the space. */
  if (S.clogged && bib !== S.carrier) terms.push(['passer did not clear', -0.35]);
  /* A lapse, if it is this girl's and still to show. */
  const L = S.lapse;
  if (L && !L.shown && LAPSE_EVENT[L.key] === 'separation') {
    if (L.side === 'atk' && L.pos === bib) { terms.push([`lapse: ${L.key}`, -K.LAPSE_SEP]); if (!opts.dry) L.shown = true; }
    if (L.side === 'def' && L.pos === dBib) { terms.push([`lapse (marker): ${L.key}`, K.LAPSE_SEP]); if (!opts.dry) L.shown = true; }
  }
  /* Driving while the ball is held: the better driver gains with every
     half-second. And the defence settles: every half-second she holds it,
     the markers and the help have longer to close the space. */
  if (S.held > 0 && !geo) {
    const gap = eff(a, 'driving', bib, situation) - eff(d, 'marking', dBib, dSit);
    terms.push([`drives ${S.held.toFixed(1)}s`, K.SEP_DRIVE * gap * (S.held / K.HALF) * 0.5]);
    terms.push([`the defence settles (${S.held.toFixed(1)}s)`, -K.HOLD_CLOSE * (S.held / K.HALF)]);
  }
  if (S.transitionEdge && !geo) terms.push(['turnover moment', S.transitionEdge]);
  /* Forced wide: pinned to the sideline, unless she split inside. */
  if (du?.channel) {
    if (du.channel.split) terms.push(['split inside her marker: the middle open', K.SPLIT_SEP]);
    else terms.push([`channelled to the sideline (${Math.round(100 * du.channel.tight)}%)`, -K.CHAN_PIN * du.channel.tight]);
  }
  /* The counters to forcing wide, from a passer pinned on the line: the
     pocket feed to a holding GS, and the give-and-go through the middle her
     marker has left, if their C does not shift across. */
  const pin = S.catchDuel?.channel && !S.catchDuel.channel.split ? S.catchDuel.channel.tight : 0;
  if (pin && bib === 'GS' && inCircle) {
    const hold = eff(a, 'holding', bib, situation) - eff(d, 'marking', dBib, dSit);
    const f = clamp(0.5 + 2 * hold, 0, 1);
    if (f) terms.push(['the pocket feed: high or behind her keeper', K.POCKET * pin * f]);
  }
  if (pin && bib === 'C' && S.carrier === 'WA' && S.defence.C) terms.push(['give-and-go: their C slow to cover the middle', K.CHAN_GIVE * pin * (1 - grasp(S.defence.C, 'helpCover'))]);
  /* Forced onto her weak side: her strong-side lead is gone and she catches
     on her weaker hand; but she is shown the middle. */
  if (du?.weak) {
    if (!geo) terms.push(['shown the middle (forced onto her weak side)', K.WEAK_MIDDLE]);
    /* On the court (GEO) the weak hand is in the race: she reaches less far on it. */
    if (du.weak === 'on' && !geo) terms.push(['forced onto her weak hand', -K.WEAK_HAND * handSalience(a, 'leading', bib, situation)]);
  }
  const hand = du?.weak === 'on' ? 0 : handLead(S, bib);
  if (hand) terms.push([`hand: leads to her ${handOf(a.player) === 'L' ? 'left' : 'right'}`, hand]);
  const noise = opts.noNoise ? 0 : gauss(rng) * K.SEP_NOISE;
  terms.push(['this moment (noise)', noise]);
  const z = terms.reduce((s, t) => s + t[1], 0);
  return { s: sig(z), z, terms };
}

/* The help defenders standing between `from` and `to`: those whose band lies
   on the way, other than the two markers already counted. */
function laneDefenders(S, from, to, receiverBib) {
  const lo = Math.min(from, to), hi = Math.max(from, to);
  const out = [];
  for (const [atkBib, dBib] of Object.entries(OPPOSITE)) {
    if (atkBib === receiverBib || atkBib === S.carrier || !S.defence[dBib]) continue;
    const b = S.bands[atkBib];
    if (b >= lo && b <= hi) out.push(dBib);
  }
  /* A defensive GA screens the centre third, wherever the GD is. */
  if (S.defEmphasis === 'defence' && S.defence.GA && lo <= 2 && hi >= 2 && receiverBib !== 'GD' && !out.includes('GA')) out.push('GA');
  /* Deep keepers do not come out for the ball outside the circle. */
  if (S.defEmphasis === 'defence') { const kept = out.filter((h) => h !== 'GK' && h !== 'GD'); out.length = 0; out.push(...kept); }
  /* An attacking WA and GA hang high: no help in midfield, but the WA sits
     in the lane of the clear, waiting for it. */
  if (S.defEmphasis === 'attack') {
    if (passKind(from, to) === 'clear') {
      if (S.defence.WA && receiverBib !== 'WD' && !out.includes('WA')) out.push('WA');
    } else if (hi >= 2) return out.filter((h) => h !== 'WA' && h !== 'GA');
  }
  return out;
}

/* How well one help defender reads a lane, with the plan, emphasis and her
   brief. */
function laneRead(S, h, to) {
  const hd = S.defence[h];
  const dist = Math.abs(to - S.ball);
  let read = eff(hd, 'intercepting', h, mirror(S.situation)) * (0.6 + 0.8 * grasp(hd, 'helpCover'));
  if (S.moment === 'packed_circle' && to === 4) read *= 1.5;
  /* A zone sits in the lanes: it punishes the long ball most, and a patient
     side's short passes pull it apart. */
  if (!geoOn(S) && S.defPlan?.defenceStyle === 'zone') read *= 1 + K.ZONE_LANE * S.defPull * Math.max(0, 1 - K.ZONE_DECAY * S.passes) * (dist >= 1 ? 1 : 0.35);
  read *= 1 + K.DCOH_LANE * dcoh(S);
  return read;
}

/* The pass's kind: a CLEAR out of the defensive third, a FEED into the
   circle, or an ordinary pass. */
export function passKind(from, to) {
  if (from <= 1 && to >= 2) return 'clear';
  /* Any ball into the circle is a feed, from the edge or (longer, LONG_FEED)
     from the centre third. */
  if (to === 4 && from < 4) return 'feed';
  return 'pass';
}

/* Every way a pass from the carrier to `bib` can end, with its probability.
   Analytic, so CHOOSE can value it and the pass states can then draw it. */
/* ANTICIPATION (on the court). A defender reads the passer: when the pass
   is the obvious one (S.certainty, the share of the passes that are on that
   it is), she can go on the arm's swing (swingOf: quicker for a skilled passer) instead of the
   release, as far as she reads the game (her read in the race). A passer
   with one pass on is easy to read; one with several, or with none, is not.
   So a possession that goes round and round because the feed is shut gets
   read, and the ball round the edge gets riskier. How far she reads it is a
   contest of her read and the passer's fake (court-grid outfox), the same
   between equals at every level. Seconds off her margin. */
function anticipate(S, dBib, bib, role, round = false) {
  /* A pass that goes round (sideways or back) is the one the defence is
     waiting for, the more so the staler the possession: she reads it as if
     it were that much nearer the only pass on. */
  const c0 = S.certainty?.[bib] || 0;
  const c = round ? c0 + (1 - c0) * (1 - (S.stale ?? 1)) : c0;
  const d = S.defence[dBib];
  if (!c || !d) return 0;
  const dSit = mirror(S.situation);
  const read = role === 'mark'
    ? (clamp(eff(d, 'marking', dBib, dSit), 0, 1) + grasp(d, 'denyFront')) / 2
    : (clamp(eff(d, 'intercepting', dBib, dSit), 0, 1) + grasp(d, 'helpCover')) / 2;
  /* The passer's fake hides her swing, as it slows the tip (DISGUISE). */
  const p = S.attack[S.carrier];
  const fake = p ? ((clamp(eff(p, 'vision', S.carrier, S.situation), 0, 1) + clamp(eff(p, 'decisions', S.carrier, S.situation), 0, 1)) / 2) * attentionOf(p, S.situation) : 0;
  return c * swingOf(p, S.carrier, S.situation) * outfox(RACE.ANT_EVEN, read * attentionOf(d, dSit), fake);
}

/* THE GIRL ON THE BALL, in the passer's eyes and arms (on the court). How
   far the pressure on her (court-grid.js pressureOf) is from an even
   contest: above 0 for a better marker, below 0 for a more poised passer,
   and lowest with nobody on her. An even contest changes nothing, because
   the engine was fitted with a marker on nearly every passer (all but the
   passes after a penalty): her pressure is in the fitted figures already, and counting it again would be twice.
     It works in two places. ARMS_VISION: arms in her eyeline take some of
   her vision, so she sees fewer options and judges them worse; she then
   throws a poorer one, or finds nothing and holds. ARMS_THROW: hurried or
   crowded, she misses her target by more. Neither adds seconds to her
   release: how long she holds it comes from what she sees, look by look.
   Both are 0 (off) until there is match data to size them. */
const armsOver = (S) => (geoOn(S) && S.grid ? pressureOf(S, S.grid) - RACE.REACT_EVEN : 0);

export function passOdds(S, bib, sep, opts = {}) {
  const { attack, defence, situation } = S;
  const passer = attack[S.carrier];
  const recv = attack[bib];
  const from = S.ball, to = S.duel?.[bib]?.band ?? S.bands[bib];
  const dist = Math.abs(to - from);
  const kind = passKind(from, to);
  /* Her marker: in a zone on the court, whoever in the shape picked her up (raceFor). */
  const pMarkBib = onBall(S, S.grid), rMarkBib = opts.race?.markerBib || S.race?.[bib]?.markerBib || OPPOSITE[bib];
  const pMark = defence[pMarkBib];
  const rMark = defence[rMarkBib];
  /* While the ball is in the air her marker closes the gap: more for a long
     ball, less for a short one, against a pass across one band (where the
     separation was measured). Quicker than the receiver, the marker closes
     more. `sep` stays what the passer saw at release (lanes, the tip, the
     feed's type); `sepA` is what the receiver has when it arrives (the
     contest, the footwork, the shot after it). */
  const legs = (rMark ? eff(rMark, 'speed', rMarkBib, mirror(situation)) : 0.5) - eff(recv, 'speed', bib, situation);
  /* On the court (GEO) the race already ran to the ball's arrival (for the
     safe ball, its own race at its own pace). */
  const race = geoOn(S) ? opts.race || S.race?.[bib] : null;
  const sepA = race ? sep : sig(logit(clamp(sep, 1e-3, 1 - 1e-3)) - K.CLOSE_RATE * (dist - 1) * Math.max(0, 1 + K.CLOSE_SPEED * legs));
  /* The feed's type. */
  let feedType = null;
  if (kind === 'feed') {
    /* On the court the race says whether it is lobbed (a pass she chose). */
    if (race ? race.lob : S.duel?.[bib]?.lob || S.moment === 'held_shooter' || heightOf(recv) - heightOf(rMark) > 0.25) feedType = 'lob';
    else if (sep < 0.35) feedType = 'bounce';
    else feedType = 'flat';
  }
  /* A feed's lob, or a ball over a fronting marker to the run behind her. */
  const lob = feedType === 'lob' || (kind !== 'feed' && (race ? !!race.lob : !!S.duel?.[bib]?.lob));

  const throwQ = avg([eff(passer, 'accuracy', S.carrier, situation), eff(passer, 'feed', S.carrier, situation), eff(passer, 'vision', S.carrier, situation)]);
  const dSit = mirror(situation);
  const tipQ = 0.4 * eff(pMark, 'marking', pMarkBib, dSit) + 0.35 * eff(pMark, 'intercepting', pMarkBib, dSit) + 0.25 * heightOf(pMark);
  let base = K.RELEASE_BASE;
  if (kind === 'clear') base = K.CLEAR_PRESS;
  if (kind === 'feed') base = K.FEED_TIP * (S.defPlan?.defenceStyle === 'pressureFeed' ? 1 + K.PRESS_FEED * S.defPull * (1 + S.held / K.HALF) : 1);
  const choreo = onScript(S, bib) && !geoOn(S) ? 1 - K.PLAY_LANE * (S.execution || 0) : 1;
  const throwSal = handSalience(passer, 'accuracy', S.carrier, situation);
  const handTip = K.HAND_TIP * handDuel(pMark, passer, (throwSal + handSalience(pMark, 'marking', pMarkBib, dSit)) / 2);
  const deepOff = kind === 'feed' && pMarkBib === 'GD' && S.defEmphasis === 'defence' && !geoOn(S) ? 1 - K.DEEP_FEEDER : 1;
  /* Pinned on the sideline, her passing angles halve: easier to read. */
  const pinned = S.catchDuel?.channel && !S.catchDuel.channel.split ? 1 + K.CHAN_ANGLE * S.catchDuel.channel.tight : 1;
  /* A ball that goes round instead of forward: the defence has read the
     pattern by now, and the pass sideways or back is the one
     it is waiting for (SETTLE, by how stale the possession is). */
  const settled = to < 4 && to <= from ? 1 + K.SETTLE * (1 - (S.stale ?? 1)) : 1;
  /* On the court (GEO) the tip is a race of her marker's hands to the ball's
     line (court-grid tipRace), with the same normal spread as every race. */
  const tipM = race && S.penaltyOff !== pMarkBib ? tipRace(S.grid, S, race.target, { lob, pace: race.pace, receiver: recv }) : null;
  const pTip = S.penaltyOff === pMarkBib ? 0 : race ? (tipM == null ? 0 : phi(-tipM / K.GEO_SIGMA)) : pinned * settled * deepOff * choreo * sig(logit(clamp(base, 1e-4, 0.9)) + K.RELEASE_SLOPE * (tipQ - throwQ) + handTip);

  const acc = eff(passer, 'accuracy', S.carrier, situation);
  /* On the court (GEO) the throw's aim (court-grid.js RACE.AIM_*): its
     error at the catch against how far she can reach for it. The safe ball
     is placed better because it is slower; floundering, she slows it and
     places it no better. A lob is placed as a flat pass, however slowly it
     flies. */
  const aimWild = () => {
    const pace = race.lob || opts.flounder ? 1 : race.pace / (race.own || RACE.PASS_SPEED);
    const arms = K.ARMS_THROW ? Math.max(0, 1 + K.ARMS_THROW * armsOver(S)) : 1;
    const sigma = race.dist * (RACE.AIM_MIN + RACE.AIM_SPAN * (1 - clamp(acc, 0, 1))) * pace * arms;
    return Math.exp(-(race.reach ** 2) / (2 * sigma * sigma + 1e-9));
  };
  const pWild = race ? clamp(aimWild()
    * (feedType === 'bounce' ? K.BOUNCE_WILD : 1) * (1 - K.COH_ERR * coh(S))
    * (S.catchDuel?.weak === 'on' ? 1 + K.WEAK_THROW * handSalience(passer, 'accuracy', S.carrier, situation) : 1), 0, 0.5) : clamp(K.MATURITY * K.WILD_BASE * (1.6 - acc) * (1 + 0.5 * dist)
    * (lob ? K.LOB_WILD : 1) * (feedType === 'bounce' ? K.BOUNCE_WILD : 1)
    * (S.atkPlan?.attackStyle === 'fast' ? 1 + K.FAST_WILD * S.atkPull : 1) * (1 - K.COH_ERR * coh(S))
    /* Defensive intent: the short ball to close support, thrown with care. */
    * (S.atkEmphasis === 'defence' && dist <= 1 && !geoOn(S) ? 1 - K.INTENT_CARE : 1)
    /* Caught on her weak side, she passes off her weaker hand. */
    * (S.catchDuel?.weak === 'on' ? 1 + K.WEAK_THROW * handSalience(passer, 'accuracy', S.carrier, situation) : 1), 0, 0.4);

  /* The lanes: help defenders on the way. A feed's lane is the circle
     defenders other than her own keeper. */
  const lane = [];
  let pLaneClear = 1, pSpareClear = 1;
  const reach = (h) => Math.max(0, 1 + K.HAND_REACH * handDuel(defence[h], passer, (throwSal + handSalience(defence[h], 'intercepting', h, dSit)) / 2));
  if (race) {
    /* On the court (GEO): each help defender who gets to the ball's line in
       time, by her race, and takes it cleanly in her hands. */
    for (const [h, m] of Object.entries(race.lanes)) {
      if (opts.gone?.includes(h)) continue;
      const early = -(m - anticipate(S, h, bib, 'help', to < 4 && to <= from));
      /* Taking it: as any help defender does, one eye on her own player and
         arriving with the ball (GEO_PICK); more often if she is spare in a
         zone. (At the edge of the circle nobody has counted it, so a spare
         defender there takes it as often as any other.) */
      const spare = isSpare(S, S.grid, h);
      const pick = K.GEO_PICK + (spare && !edgeOn(S) ? K.LANE_SPARE * (1 - K.GEO_PICK) : 0);
      const p = clamp(phi(early / K.GEO_SIGMA) * pick * eff(defence[h], 'intercepting', h, dSit) * reach(h), 0, 0.9);
      if (p > 1e-4) { lane.push([h, p]); pLaneClear *= 1 - p; if (spare) pSpareClear *= 1 - p; }
    }
  } else if (kind === 'feed') {
    for (const h of ['GK', 'GD']) {
      if (h === rMarkBib || !defence[h]) continue;
      const read = laneRead(S, h, 4) * (h === 'GD' && gdFree(S) ? 1 + K.GD_SAG_LANE : 1);
      const p = clamp(K.FEED_INT * read * (1 + K.LONG_FEED * (3 - from)) * (1.5 - sep) * (lob ? 0.7 : 1) * (feedType === 'bounce' ? K.BOUNCE_LANE : 1) * choreo * reach(h), 0, 0.5);
      lane.push([h, p]); pLaneClear *= 1 - p;
    }
  } else {
    for (const h of laneDefenders(S, from, to, bib)) {
      const screen = h === 'GA' && S.defEmphasis === 'defence' && !(S.bands.GD >= Math.min(from, to) && S.bands.GD <= Math.max(from, to)) ? K.SCREEN_LANE * screenSet(S)
        : h === 'WA' && S.defEmphasis === 'attack' && kind === 'clear' && !(S.bands.WD >= Math.min(from, to) && S.bands.WD <= Math.max(from, to)) ? K.HIGH_PICK : 1;
      /* Her time to read it: how far the ball has flown when it passes her. */
      const hb = S.bands[OPPOSITE[h]] ?? 2;
      const reachD = Math.min(dist, Math.abs(clamp(hb, Math.min(from, to), Math.max(from, to)) - from));
      const p = clamp(screen * [K.LANE_D0, K.LANE_D1, K.LANE_D2][Math.min(2, reachD)] * laneRead(S, h, to) * 1.6 * (1.5 - sep)
        * (kind === 'clear' ? K.CLEAR_LANE : 1) * choreo * reach(h) * pinned * settled, 0, 0.5);
      lane.push([h, p]); pLaneClear *= 1 - p;
    }
  }
  const pLane = 1 - pLaneClear;

  const hRecv = lob ? K.LOB_HEIGHT : 0.30;
  const contestA = (1 - hRecv) * avg([eff(recv, 'holding', bib, situation), eff(recv, 'leading', bib, situation)]) + hRecv * heightOf(recv);
  const contestD = (1 - hRecv) * avg([eff(rMark, 'marking', rMarkBib, dSit), eff(rMark, 'intercepting', rMarkBib, dSit)]) + hRecv * heightOf(rMark);
  let pContestWin = sig(K.CONTEST_BIAS + K.CONTEST_SLOPE * (contestD - contestA));
  /* Where her marker is: in the ball's path, or behind her. */
  const path = race ? null : S.duel?.[bib]?.path;
  if (path === 'path') pContestWin = clamp(pContestWin * (1 + K.PATH_WIN), 0, 1);
  else if (path === 'behind') pContestWin *= 1 - K.BEHIND_WIN;
  /* Squared: a girl half free is contested a quarter of the time, one who
     is tightly marked nearly always. This is where separation earns its keep. */
  /* On the court (GEO) the race decides it: the marker takes the ball with
     the odds that she gets her hand there first, the margin having a normal
     spread (GEO_SIGMA, the scatter of real reactions and timing), shifted by
     the contest of bodies, hands and height when both get there. A dead
     heat between equals is an even contest. */
  const pContest = race ? phi(-(race.sep - anticipate(S, rMarkBib, bib, 'mark', to < 4 && to <= from)) / K.GEO_SIGMA + K.CONTEST_PROBIT * K.CONTEST_SLOPE * (contestD - contestA))
    : (1 - sepA) ** 2 * pContestWin;
  const errs = 1 - K.COH_ERR * coh(S);
  const pDrop = clamp(K.MATURITY * K.DROP_BASE * (1.6 - eff(recv, 'holding', bib, situation)) * errs, 0, 0.3);
  const pFootFeed = kind === 'feed' ? K.MATURITY * K.FOOTWORK_BASE * (1.6 - eff(recv, 'holding', bib, situation)) * (sepA < 0.4 ? 1.5 : 1) * errs : 0;

  const tipped = pTip;
  const wayward = (1 - pTip) * pWild;
  const laneInt = (1 - pTip) * (1 - pWild) * pLane;
  const arrive = (1 - pTip) * (1 - pWild) * (1 - pLane);
  const contested = arrive * pContest;
  const dropped = arrive * (1 - pContest) * pDrop;
  const stepped = arrive * (1 - pContest) * (1 - pDrop) * pFootFeed;
  const caught = arrive * (1 - pContest) * (1 - pDrop) * (1 - pFootFeed);
  const perceivedCaught = opts.blindLane ? caught / Math.max(1e-6, 1 - pLane) : caught;
  /* The same pass to a passer who has not noticed the spare defenders. */
  const pSpare = 1 - pSpareClear;
  const unseenCaught = pSpare ? caught / Math.max(1e-6, pSpareClear) : caught;
  return {
    kind, feedType, to, dist, lob, helpers: lane, handTip, sepArrive: sepA,
    pTip, pWild, pLane, pContest, pContestWin, pDrop, pFootFeed,
    tipped, wayward, laneInt, contested, dropped, stepped, caught, perceivedCaught, pSpare, unseenCaught,
    /* Who is on the passer, who marks the receiver, and (on the court) who
       is first to the catch. */
    tipBy: pMarkBib, markBy: rMarkBib, takeBy: race?.sepBib || null,
  };
}

/* Where in the circle she has it: close (under the post), mid, or long. */
/* On the court: how far from the post she would shoot, from her cell (the
   carrier's, or the cell her lead takes her to) and how far her keeper holds
   her out: all the way when the keeper is goal-side and she has no
   separation, not at all when she is fronted (the space behind is hers). */
function shotDistOf(S, bib, sep, cell = null) {
  const grid = S.grid;
  const du = bib === S.carrier ? S.catchDuel : S.duel?.[bib];
  const at = cell || (bib === S.carrier ? grid.atk[bib] : S.race?.[bib]?.target || grid.atk[bib]);
  const st = du?.stance;
  const side = st === 'goal' || st === 'deep' || st === 'deny' ? 1 : st === 'front' ? 0 : 0.5;
  return shotDistance(at, side * (1 - clamp(sep, 0, 1)));
}

/* THE REBOUND: the two shooters and the two circle defenders go up for a ball
   off the ring. Each one's claim to it is
     - how close she is: one share at the post, half as much a court row away,
       from where the court has her standing;
     - how well she goes up for it: her rebounding and her height, weighed as
       for any other high ball (LOB_HEIGHT), at the contest's usual slope.
   The defence is inside, between its players and the post, so between even
   claims the attack wins PUTBACK_BASE of them, less when the defence knows how
   to box out (PUTBACK_BOX). Whoever wins it is drawn from the same claims.
   Returns { pBack, atk: [[bib, claim]], def: [[bib, claim]] }. */
export function reboundOdds(S, box = 0.55) {
  const claims = (side, team, sit) => (side === 'atk' ? ['GS', 'GA'] : ['GK', 'GD']).filter((b) => team[b]).map((b) => {
    const up = (1 - K.LOB_HEIGHT) * eff(team[b], 'rebounding', b, sit) + K.LOB_HEIGHT * heightOf(team[b]);
    const near = geoOn(S) && S.grid[side][b] ? 1 / (1 + shotDistance(S.grid[side][b]) / GRID.ROW_L) : 1;
    return [b, near * Math.exp(K.CONTEST_SLOPE * up)];
  });
  const atk = claims('atk', S.attack, S.situation), def = claims('def', S.defence, mirror(S.situation));
  const sum = (list) => list.reduce((t, [, c]) => t + c, 0);
  const even = clamp(K.PUTBACK_BASE - K.PUTBACK_BOX * (box - 0.55), 0.03, 0.4);
  const a = even * sum(atk), d = (1 - even) * sum(def);
  return { pBack: a + d > 0 ? a / (a + d) : even, atk, def };
}
/* One of [[bib, claim]], by claim; `u` is a draw from 0 to 1. */
function byClaim(list, u) {
  let at = u * list.reduce((t, [, c]) => t + c, 0);
  for (const [b, c] of list) { at -= c; if (at < 0) return b; }
  return list[list.length - 1][0];
}

function rangeOf(S, bib, sep) {
  if (geoOn(S)) { const d = shotDistOf(S, bib, sep); return d < 2 ? 'close' : d < 3.5 ? 'mid' : 'long'; }
  const a = S.attack[bib];
  const du = bib === S.carrier ? S.catchDuel : S.duel?.[bib];
  const z = (du?.range || 0) + K.CLOSE_BIAS + 3 * (sep - 0.5) + 1.5 * (eff(a, 'holding', bib, S.situation) - 0.5) + (bib === 'GS' ? 0.5 : -0.5)
    + (bib === 'GA' && S.atkEmphasis === 'attack' && !geoOn(S) ? K.INTENT_GA_RANGE : 0);
  return z > 0.8 ? 'close' : z < -0.6 ? 'long' : 'mid';
}

/* The shot, from the emulation's formula, with the circle defender named
   instead of the whole defending unit, and the range. */
export function shotOdds(S, bib, sep, range = 'mid', cell = null) {
  const { attack, defence, situation } = S;
  const sh = attack[bib];
  const dBib = OPPOSITE[bib];
  const d = defence[dBib];
  const p = sh.player;
  const acc = (p.attr.shooting * 0.65 + p.attr.accuracy * 0.35) * fitFactor(p, bib)
    * moodOf(p, situation) * trustConfidence(sh);
  const dSit = mirror(situation);
  let press = K.SHOT_PRESSURE * clamp(0.5 * eff(d, 'marking', dBib, dSit) + 0.2 * eff(d, 'intercepting', dBib, dSit)
    + 0.3 * heightOf(d) - 0.25 * (heightOf(sh) - 0.5), 0, 1) * (1 - 0.6 * sep)
    * Math.max(0, 1 + K.HAND_BLOCK * handDuel(d, sh, (handSalience(d, 'marking', dBib, dSit) + handSalience(sh, 'shooting', bib, situation)) / 2));
  /* The GD, free of a GA who is no threat, doubles the GS. */
  if (bib === 'GS' && gdFree(S)) {
    const g = defence.GD;
    press += K.GD_SAG_PRESS * K.SHOT_PRESSURE * clamp(0.5 * eff(g, 'marking', 'GD', dSit) + 0.2 * eff(g, 'intercepting', 'GD', dSit)
      + 0.3 * heightOf(g), 0, 1) * (1 - 0.6 * sep);
  }
  const tired = K.SHOT_TIRED * (sh.fatigue || 0);
  const r = range === 'close' ? K.SHOT_CLOSE : range === 'long' ? -K.SHOT_LONG : 0;
  const play = (playDone(S) && !geoOn(S) ? K.PLAY_SHOT * (S.execution || 0) : 0) + (S.atVenue ? K.VENUE_EDGE : 0);
  if (geoOn(S)) {
    /* On the court: the aim. Her ball goes in if it lands within AIM_TOL of
       the ring's centre both across and along its line: each error a normal
       with a fixed part (AIM_FIX, metres) and a part growing with distance
       (AIM_ANG, radians), both smaller the better she shoots (AIM_SKILL per
       point of the shooting/accuracy mix from AIM_AT). Then the keeper's
       arms, her legs and the venue, as before. */
    const dist = shotDistOf(S, bib, sep, cell);
    const sk = Math.exp(K.AIM_SKILL * (K.AIM_AT - acc));
    /* The keeper's arms and her own legs make her errors larger: by up to
       AIM_PRESS against a keeper at full pressure (press / SHOT_PRESSURE),
       AIM_TIRED when she is spent. Under the post that costs little; from
       the edge, a lot. */
    const sd = sk * Math.hypot(K.AIM_FIX, K.AIM_ANG * dist) * (1 + K.AIM_PRESS * press / K.SHOT_PRESSURE + K.AIM_TIRED * (sh.fatigue || 0));
    const one = 2 * phi(K.AIM_TOL / sd) - 1;
    const aim = one * one;
    const pGoal = clamp(aim + play, 0.05, 0.99);
    return { pGoal, acc, press, tired, range, play, dist, aim };
  }
  const pGoal = clamp(K.SHOT_BASE + K.SHOT_SLOPE * (acc - 10) + K.SHOT_SEP * (sep - 0.5) - press - tired + r + play, 0.15, 0.95);
  return { pGoal, acc, press, tired, range, play };
}

/* What a shot is worth, counting the putback and what a miss hands over. */
function shotValue(S, bib, sep, range, cell = null) {
  const so = shotOdds(S, bib, sep, range, cell);
  const back = so.pGoal + (1 - so.pGoal) * 0.15 * so.pGoal;
  return { ev: back - (1 - back) * 0.85 * K.V_D_CIRCLE, so };
}

/* WHAT A LEAD IS WORTH (on the court, GEO): to the passer, a lead to the
   race's cell, read with separation `z` (logit): the odds the ball reaches
   her, times the ball's worth there (in the attacking third the best feed
   from that cell, feedFrom; otherwise the band's value, less once the ball
   is going round), less, if it is lost, what the other side gets there. */
function leadWorth(S, bib, race, z) {
  const p = sig(z + K.GEO_BIAS);
  const band = race.band;
  let worth = value(band) * (S.vScale ?? 1) * (band <= S.ball ? S.stale ?? 1 : 1);
  if (band === 3) { const f = feedFrom(S, bib, race.target); if (f != null && f > worth) worth = f; }
  if (band === 2) { const f = aheadFrom(S, bib, race.target); if (f != null && f > worth) worth = f; }
  /* In the circle (on the court): the shot from where her lead takes her. */
  if (band === 4 && geoOn(S)) worth = shotValue(S, bib, sig(z), null, race.target).ev;
  return p * worth - (1 - p) * value(4 - band);
}

/* EDGE PLAY (on the court, GEO). The ball in the attacking third is worth
   what can be done from where it is: the best feed from there. A pass along
   the edge moves the feeder, and with her the angle into the circle; a
   keeper set against the old ball has to get round her shooter to the new
   one (her stance's switch, court-grid.js). The passer reads it: for each
   shooter, her race from where she stands to a feed from the receiver's
   catch cell, whoever is marking her gone with her, every defender where she
   is now. Returns the best such feed's worth, or null. */
/* THE CATCH SETTLE: from the catch until she can pass. Her feet: LAND, or
   stopping from her speed at the catch at SETTLE_DECEL, whichever is
   longer. Her read: SETTLE_LOOK, and SETTLE_LOOK_SPAN more the slower she
   decides. She reads while she stops, so the settle is the longer of the
   two. */
function settleOf(a, bib, v, situation) {
  const feet = Math.max(K.LAND, v / K.SETTLE_DECEL);
  const look = K.SETTLE_LOOK + K.SETTLE_LOOK_SPAN * (1 - clamp(eff(a, 'decisions', bib, situation), 0, 1));
  return Math.max(feet, look);
}

/* THE CENTRE THIRD LOOKED AHEAD (on the court, GEO). A catch in the centre
   third is worth the best pass on from where she catches it: to a team-mate
   leading into the attacking third, from where that team-mate stands now,
   with whoever is marking her moved with her (as feedFrom). The ball there is worth its
   band; lost, what the other side gets. So a catch on the attacking line,
   one pass from the edge, is worth more than one by the defending line. */
function aheadFrom(S, bib, cell) {
  const grid = S.grid;
  if (!grid || !cell) return null;
  /* Once per look: the court does not change while she looks. */
  const key = `a${bib}${cell[0]},${cell[1]}`;
  if (S.lookMemo?.has(key)) return S.lookMemo.get(key);
  const v = aheadOf(S, bib, cell, grid);
  S.lookMemo?.set(key, v);
  return v;
}
/* Who would go with her to the catch, as the attack looks ahead: her
   opposite number, one on one. A defender holding a space stays where she is,
   so in a shape it is whoever is marking her, or nobody. */
export const goesWith = (S, bib) => (zoneOn(S) ? markerOf(S, S.grid, bib) : OPPOSITE[bib]);
function aheadOf(S, bib, cell, grid) {
  const dBib = goesWith(S, bib);
  const g2 = { ...grid, atk: { ...grid.atk, [bib]: [...cell] }, def: grid.def[dBib] ? { ...grid.def, [dBib]: [...cell] } : grid.def, ball: [...cell] };
  const S2 = { ...S, carrier: bib, ball: 2, grid: g2, race: {}, held: 0, centreFirst: false, playAct: null, leadClaims: [] };
  let best = null;
  for (const m of ATTACK_BIBS) {
    if (m === bib || !S.attack[m] || !grid.atk[m] || !LEGAL[m].includes(3)) continue;
    const race = raceFor(g2, S2, m, 3, 'forward', { bands: [3] });
    if (!race || !isFinite(race.sep) || race.band !== 3) continue;
    const sep = separation(null, S2, m, 3, { race, dry: true, noNoise: true }).s;
    const o = passOdds(S2, m, sep, { race });
    const ev = o.caught * value(3) * (S.vScale ?? 1) - (1 - o.caught) * value(1);
    if (best == null || ev > best) best = ev;
  }
  /* A ball going round (back or sideways to here) has let the defence
     settle: what it leads to is worth less too, as the band is (STALE). */
  if (best != null && best > 0 && S.ball >= 2) best *= S.stale ?? 1;
  return best;
}

function feedFrom(S, bib, cell) {
  const grid = S.grid;
  if (!grid || !cell) return null;
  const key = `f${bib}${cell[0]},${cell[1]}`;
  if (S.lookMemo?.has(key)) return S.lookMemo.get(key);
  const v = feedOf(S, bib, cell, grid);
  S.lookMemo?.set(key, v);
  return v;
}
function feedOf(S, bib, cell, grid) {
  const dBib = goesWith(S, bib);
  const g2 = { ...grid, atk: { ...grid.atk, [bib]: [...cell] }, def: grid.def[dBib] ? { ...grid.def, [dBib]: [...cell] } : grid.def, ball: [...cell] };
  const S2 = { ...S, carrier: bib, grid: g2, race: {}, held: 0 };
  let best = null;
  for (const s of ['GS', 'GA']) {
    if (s === bib || !S.attack[s] || S.bands[s] !== 4 || !grid.atk[s]) continue;
    const du = S.duel?.[s];
    const front = du?.stance === 'front';
    for (const lob of front ? [false, true] : [false]) {
      const race = raceFor(g2, S2, s, 4, du?.lead || 'hold', { lob });
      if (!race || !isFinite(race.sep)) continue;
      const sep = separation(null, S2, s, 4, { race, dry: true, noNoise: true }).s;
      const o = passOdds(S2, s, sep, { race });
      const ev = o.caught * shotValue(S2, s, o.sepArrive, null, race.target).ev - (1 - o.caught) * value(0);
      if (best == null || ev > best) best = ev;
    }
  }
  return best;
}

/* CONTACT (on the court, GEO). A defender who gets to the catch just after
   the ball, too late for it but in time for the girl catching it, makes
   contact: a penalty. Her arrival is the race's margin at the catch spread
   as the contest's is (GEO_SIGMA); contact is the chance it falls in the
   CONTACT_WINDOW seconds after the ball. Given that the ball was caught. */
function contactOdds(S, best) {
  const rc = best.oddsOpts?.race || S.race?.[best.bib];
  if (!rc || !isFinite(rc.sep)) return 0;
  const won = phi(-rc.sep / K.GEO_SIGMA);
  if (won >= 1 - 1e-9) return 0;
  return clamp((phi(-(rc.sep - K.CONTACT_WINDOW) / K.GEO_SIGMA) - won) / (1 - won), 0, 1);
}

/* ---- ONE POSSESSION ----------------------------------------------------- */

/* `ctx` is resolvePossession's context, plus `instructions` and
   `defInstructions` (bib -> instruction key). `start` says where this
   possession begins: { type: 'centre' | 'turnover' | 'rebound', band,
   carrier }, in the attacking side's frame. Returns the emulation's record,
   plus `chain` (the trace) and `end` (where the next possession starts, in
   the OTHER side's frame). */
/* THE LEAD CYCLE (on the court, K.GEO). A receiver is not always on a
   lead: she sets, leads for about a second (RACE.LEAD), and if the ball
   does not come she is spent: she pulls up, turns and gets back into space
   (RESET_*, quicker the faster and fitter she is) before she can lead
   again. A passer can lead again AFTER_PASS after she lets it go. She times her first lead to the passer being ready (her first
   look, S.anchor), allowing for a typical flight, and is off by a spread
   that her lead timing and attention narrow. A girl who comes back from a
   reset goes again at once. At a look at time t:
   - before her lead starts she is still setting: not an option;
   - on it, the passer's release is off the lead's best moment (release at
     LEAD less the flight after she goes) by |dev|, which costs her that much
     of her run (the race's `late`);
   - more than LEAD_PAST past its best, she is spent and resets.
   Returns the timing cost in seconds, or null if she is not on a lead. */
/* What a set play's other players do at this step, on the board: a decoy
   runs to the cell of her ground furthest from the ball and her marker goes
   with her (S.shadow); with drag, the defender nearest that cell follows
   too, unless she reads the switch (her switching against the play's
   execution). A screen holds the GK (court.wait) for as long as going round
   takes her, once per step. */
function playMoves(rng, S, grid) {
  const act = S.playAct, dec = act.decoy;
  if (dec && grid.atk[dec]) {
    const ball = grid.atk[S.carrier] || grid.ball;
    let far = null, fd = -1;
    for (let r = 0; r < 12; r++) for (let c = 0; c < 5; c++) {
      const q = [r, c];
      if (!groundOf('atk', dec).includes(bandOfCell(q))) continue;
      const d = cellDist(q, ball) - 0.5 * cellDist(q, grid.atk[dec]);
      if (d > fd) { fd = d; far = q; }
    }
    if (!act.screen && far) {
      grid.leadTo = { ...(grid.leadTo || {}), [dec]: far };
      const dm = OPPOSITE[dec];
      if (S.defence[dm]) S.shadow[dm] = far;
      if (act.drag && S.dragStep !== act.step) {
        S.dragStep = act.step;
        const skip = new Set([dm, onBall(S, grid), ...act.bibs.map((b) => OPPOSITE[b])]);
        let h = null, hd = Infinity;
        for (const db of ATTACK_BIBS) if (!skip.has(db) && grid.def[db] && S.defence[db]) { const d = cellDist(grid.def[db], far); if (d < hd) { hd = d; h = db; } }
        S.playDragged = h && rng() < clamp(0.5 + act.exec - grasp(S.defence[h], 'switching'), 0, 1) ? h : '';
      }
      if (S.playDragged) S.shadow[S.playDragged] = far;
    }
  }
  if (act.screen && S.screenStep !== act.step) {
    S.screenStep = act.step;
    const gk = 'GK', d = S.defence[gk];
    if (d) {
      const read = avg([clamp(eff(d, 'marking', gk, mirror(S.situation)), 0, 1), grasp(d, 'helpCover')]);
      (grid.wait.def ||= {})[gk] = Math.max(grid.wait.def[gk] || 0, RACE.SCREEN * outfox(0.5, act.exec, read));
    }
  }
}

/* The GA's decoy run (her role): to the cell furthest from the ball that
   she may stand in (as a set play's decoy). Her GD reads it once a pass:
   her marking and her help cover against the GA's leading and timing
   (outfox). Taken in, she goes with her and helps from there (S.shadow);
   reading it, she stays where she is, free to help. */
function gaDecoyRun(rng, S, grid) {
  const ball = grid.atk[S.carrier] || grid.ball, A = grid.atk.GA;
  if (!A || !ball) return;
  let far = null, fd = -1;
  for (let r = 0; r < 12; r++) for (let c = 0; c < 5; c++) {
    const q = [r, c];
    if (!groundOf('atk', 'GA').includes(bandOfCell(q))) continue;
    const d = cellDist(q, ball) - 0.5 * cellDist(q, A);
    if (d > fd) { fd = d; far = q; }
  }
  if (!far) return;
  grid.leadTo = { ...(grid.leadTo || {}), GA: far };
  const g = S.attack.GA, d = S.defence.GD;
  if (!d) return;
  if (S.gaDecoyAt !== S.passes) {
    S.gaDecoyAt = S.passes;
    const sit = S.situation, dSit = mirror(sit);
    const sell = avg([clamp(eff(g, 'leading', 'GA', sit), 0, 1), grasp(g, 'leadTiming')]) * attentionOf(g, sit);
    const read = avg([clamp(eff(d, 'marking', 'GD', dSit), 0, 1), grasp(d, 'helpCover')]) * attentionOf(d, dSit);
    S.gaDecoyTaken = rng() < outfox(0.5, sell, read);
  }
  if (S.gaDecoyTaken) S.shadow.GD = far;
}

function leadPhase(rng, S, grid, bib) {
  const cy = (grid.cycle ||= {});
  const c = (cy[bib] ||= { readyAt: -Infinity, leadAt: null });
  const a = S.attack[bib], t = S.clock;
  for (let i = 0; i < 3; i++) {
    if (c.leadAt == null) {
      let sd = K.LEAD_ERR_MIN + K.LEAD_ERR_SPAN * (1 - grasp(a, 'leadTiming') * Math.min(1, attentionOf(a, S.situation)));
      /* A set play's receiver: her lead drilled to the passer's look. */
      if (S.playAct?.bibs.includes(bib)) sd *= 1 - S.playAct.exec;
      c.leadAt = Math.max(c.readyAt, S.anchor - (RACE.LEAD - K.LEAD_FLIGHT) + gauss(rng) * sd);
    }
    if (t < c.leadAt) return null;
    const dev = (t - c.leadAt) - (RACE.LEAD - flightGuess(grid, S, bib));
    if (dev <= K.LEAD_PAST) return Math.abs(dev);
    const legs = clamp((eff(a, 'speed', bib, S.situation) + eff(a, 'stamina', bib, S.situation)) / 2, 0, 1);
    c.readyAt = c.leadAt + RACE.LEAD + K.RESET_MIN + K.RESET_SPAN * (1 - legs);
    c.leadAt = null;
    if (c.readyAt > t) return null;
  }
  return null;
}

/* The lead cycle read ahead, without changing it: the timing cost a
   receiver would have at time `t` (her usual timing, without the noise of
   a lead not yet started), or null if she would not be on a lead then. */
function peekLead(S, grid, bib, t) {
  const c = grid.cycle?.[bib] || { readyAt: -Infinity, leadAt: null };
  const a = S.attack[bib];
  let { readyAt, leadAt } = c;
  for (let i = 0; i < 3; i++) {
    if (leadAt == null) leadAt = Math.max(readyAt, S.anchor - (RACE.LEAD - K.LEAD_FLIGHT));
    if (t < leadAt) return null;
    const dev = (t - leadAt) - (RACE.LEAD - flightGuess(grid, S, bib));
    if (dev <= K.LEAD_PAST) return Math.abs(dev);
    const legs = clamp((eff(a, 'speed', bib, S.situation) + eff(a, 'stamina', bib, S.situation)) / 2, 0, 1);
    readyAt = leadAt + RACE.LEAD + K.RESET_MIN + K.RESET_SPAN * (1 - legs);
    leadAt = null;
    if (readyAt > t) return null;
  }
  return null;
}

/* THE RE-OFFER (on the court, GEO). Holding the ball is worth the best pass
   she can expect at her next look, half a second on: a team-mate whose lead
   failed clears and leads again, one still setting comes onto her lead, and
   one on her lead now is later on it. For each, the race from where she
   stands with her timing then, through the usual odds, at the ball's worth
   where she would catch it. Returns the best, or null. */
function reofferValue(S, grid) {
  const t2 = S.clock + K.HALF;
  let best = null;
  for (const bib of ATTACK_BIBS) {
    if (bib === S.carrier || !S.attack[bib]) continue;
    const du = S.duel?.[bib];
    const band = du?.band ?? S.bands[bib];
    if (!legalPass(S.ball, band) || (S.centreFirst && band !== 2)) continue;
    const late = peekLead(S, grid, bib, t2);
    if (late == null) continue;
    const race = raceFor(grid, S, bib, band, du?.lead, { lob: !!du?.lob, plain: !!du?.plain, late: late + (du?.late || 0) });
    if (!race || !isFinite(race.sep)) continue;
    const sep = separation(null, S, bib, race.band, { race, dry: true, noNoise: true }).s;
    const o = passOdds(S, bib, sep, { race });
    let worth;
    if (race.band === 4) worth = shotValue(S, bib, o.sepArrive, null, race.target).ev;
    else {
      worth = value(race.band) * (S.vScale ?? 1) * (race.band <= S.ball ? S.stale ?? 1 : 1);
      if (race.band === 3) { const f = feedFrom(S, bib, race.target); if (f != null && f > worth) worth = f; }
      if (race.band === 2) { const f = aheadFrom(S, bib, race.target); if (f != null && f > worth) worth = f; }
    }
    const ev = o.caught * worth - (1 - o.caught) * value(4 - race.band);
    if (best == null || ev > best) best = ev;
  }
  return best;
}

/* THE POST, FOR TWO SHOOTERS: the chance that the GA wins it from the GS. Each
   one's holding, speed and shooting against her keeper's marking (outfox):
   even shooters share it. Her shooting counts as much as the other two: the
   place is for the one who can get free there and score. */
export function postOdds(S) {
  const sit = S.situation, dSit = mirror(sit);
  const q = (b) => avg(['holding', 'speed', 'shooting'].map((k) => clamp(eff(S.attack[b], k, b, sit), 0, 1)))
    - (S.defence[OPPOSITE[b]] ? clamp(eff(S.defence[OPPOSITE[b]], 'marking', OPPOSITE[b], dSit), 0, 1) : 0.5);
  return outfox(0.5, q('GA'), q('GS'));
}

export function resolveChain(rng, ctx, start = { type: 'centre' }) {
  const {
    attack, defence, repertoire = [], familiarity = 0.5, understanding = {}, sharpness = {},
    habits = null, team = null, situation = null, defUnderstanding = null,
    atkPlan = null, defPlan = null, defFamiliarity = 0.5, atkEmphasis = null, defEmphasis = null,
    instructions = {}, defInstructions = {}, explain = false, atVenue = false,
    atkMuddle = 0, defMuddle = 0,
    /* The live game reads only what the sideline could see from the trace,
       so it skips the per-candidate breakdowns the visualiser draws. */
    lean = false,
    /* The court grid (court-grid.js), kept alongside and read by nothing
       yet: with `court`, every step of the trace carries where everyone is. */
    court: withCourt = false,
  } = ctx;
  const defU = defUnderstanding || {};
  const trace = [];
  let state = null;
  let grid = null;
  const go = (to, detail = {}) => {
    if (state && !EDGE_SET.has(`${state}>${to}`)) throw new Error(`chain: no edge ${state} -> ${to}`);
    if (grid) { advanceCourt(grid, S); detail = { ...detail, court: courtFrame(grid) }; }
    trace.push({ from: state, to, t: +S.clock.toFixed(2), ball: S.ball, carrier: S.carrier, ...detail });
    state = to;
  };

  const startType = start.type === 'centre' ? 'centre' : 'turnover';
  const S = {
    attack, defence, situation, defU, habits, team, sharpness,
    atkPlan, defPlan, atkEmphasis, defEmphasis,
    /* The GA's role (on the court only): its levers, or null. */
    ga: K.GEO ? GA_ROLES[atkPlan?.gaRole] || null : null,
    /* And the C's. */
    c: K.GEO ? C_ROLES[atkPlan?.cRole] || null : null,
    atkPull: pullOf(familiarity), defPull: pullOf(defFamiliarity),
    /* A side muddled by a change of plan (or playing away from the plan it
       knows best) plays as a less familiar one until it settles. */
    coh: clamp(cohesionOf(familiarity) - K.MUDDLE_COH * atkMuddle, -1.25, 1),
    dcoh: clamp(cohesionOf(defFamiliarity) - K.MUDDLE_COH * defMuddle, -1.25, 1),
    ins: instructions || {}, defIns: defInstructions || {},
    carrier: start.carrier || 'C', ball: start.band ?? 2,
    bands: {}, held: 0, clock: 0, passes: 0,
    lastPasser: null, penaltyOff: null, clogged: false, sepAtCatch: 0.5,
    atVenue, vScale: 1, stale: 1, moment: null, sel: null, execution: 0, playStep: 0, lapse: null, transitionEdge: 0,
  };
  const startState = start.type === 'centre' ? 'START_CENTRE' : start.type === 'rebound' ? 'START_REBOUND' : 'START_TURNOVER';
  go(startState, { note: start.why || '' });

  /* READ. */
  const defSharp = clamp((avg(['GK', 'GD', 'WD', 'C'].map((p) => avg(['marking', 'intercepting', 'speed'].map((k) => eff(defence[p], k, p, mirror(situation)))))) * 20 - 9) / 6, 0, 1);
  S.moment = readMoment(rng, startType, defSharp, defU.denyFront || 0);
  S.sel = selectTactic(rng, S.moment, repertoire, familiarity, understanding.ballChoice ?? 0.4);
  /* Broken play (on the court): a set play is run from set positions, and
     only a dead ball gives a side the time to take them: the centre pass,
     a throw-in, a free pass. Ball won live (an interception, a tip, a loose
     ball, a rebound) is played from wherever everyone is, with no play. */
  S.dead = start.type === 'centre' || !!start.dead;
  if (K.GEO && !S.dead) S.sel = { tactic: null, suited: false };
  if (S.sel.tactic) {
    const sharp = clamp((sharpness[S.sel.tactic] || 0) / 100, 0, 1);
    const g = clamp(understanding[TACTICS[S.sel.tactic]?.teaches] ?? understanding.spacing ?? 0.4, 0, 1);
    S.execution = clamp(0.35 + 0.45 * sharp + 0.20 * g, 0, 1);
  }
  S.lapse = drawLapse(rng, attack, defence, startType);
  /* The turnover moment: whoever reacts first has the better of it. A fast
     side makes more of it; briefs push it either way. */
  if (startType === 'turnover') {
    let e = K.TRANSITION * ((understanding.transition || 0) - (defU.transition || 0));
    if (atkPlan?.attackStyle === 'fast') e *= K.FAST_TRANSITION ** S.atkPull;
    S.transitionEdge = e;
  }
  /* What having the ball is worth to THIS side: the value table assumes an
     average pair of shooters. A side whose best shot is poor gains less from
     working it to the edge, so circulation never looks better than the feed
     it is meant to set up. */
  const bestShot = Math.max(...['GS', 'GA'].filter((b) => attack[b]).map((b) => shotValue(S, b, 0.5, 'mid').ev));
  S.vScale = clamp(1 + K.VALUE_REL * (bestShot / K.V_REF - 1), 0.3, 1.3);
  S.bestShot = bestShot;
  const graded = {};
  for (const [side, map, ag] of [['atk', S.ins, attack], ['def', S.defIns, defence]]) {
    for (const [bib, key] of Object.entries(map)) {
      if (key && ag[bib] && INSTRUCTIONS[key]) graded[`${side}:${bib}`] = { key, ...insPull(ag[bib], key) };
    }
  }
  go('READ', {
    moment: S.moment, tactic: S.sel.tactic, suited: S.sel.suited, execution: +S.execution.toFixed(2),
    bestShot: +S.bestShot.toFixed(3), vScale: +S.vScale.toFixed(3),
    lapse: S.lapse ? { ...S.lapse } : null, transitionEdge: +S.transitionEdge.toFixed(3),
    plans: { attack: atkPlan?.attackStyle || null, defence: defPlan?.defenceStyle || null, atkPull: +S.atkPull.toFixed(2), defPull: +S.defPull.toFixed(2) },
    emphasis: { attack: atkEmphasis, defence: defEmphasis },
    briefs: Object.fromEntries(Object.entries(graded).map(([k, v]) => [k, { key: v.key, grade: v.grade, f: +v.f.toFixed(3) }])),
    situation: situation ? { ...situation, gap: +(situation.gap || 0).toFixed(2) } : null,
    drill: {
      familiarity: +familiarity.toFixed(2), defFamiliarity: +defFamiliarity.toFixed(2),
      coh: +S.coh.toFixed(2), dcoh: +S.dcoh.toFixed(2),
      script: S.sel.tactic ? (PLAY_SCRIPTS[S.sel.tactic] || []).map((x) => x.bib) : [],
      sharp: S.sel.tactic ? +clamp((sharpness[S.sel.tactic] || 0) / 100, 0, 1).toFixed(2) : null,
      habits: S.habits || null, team: S.team || [],
    },
    /* Every girl's temperament in this situation: her trait, the factor, and
       the rule that set it. Defenders read it from their own side. */
    moods: Object.fromEntries([['atk', attack, situation], ['def', defence, mirror(situation)]].map(([side, ag, sit]) => [side,
      Object.fromEntries(ATTACK_BIBS.filter((b) => ag[b]).map((b) => {
        const r = temperamentRule(ag[b].player, sit);
        return [b, { trait: r.trait, f: +r.f.toFixed(3), why: r.why }];
      }))])),
  });

  /* Defensive intent: the GA, deep, works a double-lead to get into the circle. */
  S.counter = startType === 'turnover';
  /* The briefs without the ball, for this possession. */
  S.offA = {};
  for (const b of ATTACK_BIBS) {
    if (attack[b] && OFF_ATK.includes(S.ins[b])) { const x = duelBrief(rng, S, 'atk', b, OFF_ATK); if (x) S.offA[b] = x; }
  }
  const doubleLead = () => {
    if (atkEmphasis !== 'defence' || S.gaIn || !attack.GA || S.carrier === 'GA' || S.ball < 2) return;
    const g = attack.GA;
    const work = avg(['speed', 'driving', 'leading'].map((k) => eff(g, k, 'GA', situation)));
    const p = sig(K.DLEAD_BIAS + K.DLEAD_SLOPE * (work - 0.5) + K.DLEAD_CHAIN * S.passes - (S.counter ? K.DLEAD_COUNTER : 0));
    if (rng() < p) { S.gaIn = true; S.gaLeadAt = S.passes; }
  };
  /* Attacking intent: the GA holds her place in the circle only by beating
     her GD, at every phase: her speed, driving and holding against the GD's
     speed, marking and stamina. One sharp move on the break. */
  const holdPlace = () => {
    if (atkEmphasis !== 'attack' || !attack.GA || S.carrier === 'GA' || S.ball < 2) return;
    /* On the court she is in the circle with the ball in the third anyway:
       there is no place to hold. (K.GEO: she is placed before the court is
       laid out.) */
    if (K.GEO) return;
    const g = attack.GA, d = defence.GD;
    const mine = avg(['speed', 'driving', 'holding'].map((k) => eff(g, k, 'GA', situation)));
    const hers = d ? avg(['speed', 'marking', 'stamina'].map((k) => eff(d, k, 'GD', mirror(situation)))) : 0.3;
    S.gaHold = rng() < sig(K.HOLD_BIAS + K.HOLD_SLOPE * (mine - hers) + (S.counter && S.passes < 3 ? K.HOLD_COUNTER : 0));
  };
  /* Is the GA needed near the ball (the court)? Not when two of her
     team-mates are already options level with it or ahead, as they stood. */
  const gaSpare = () => {
    if (!K.GEO || !S.bands) return false;
    if (S.ball === 4) return true;
    return ['WA', 'C', 'WD', 'GD'].filter((b) => b !== S.carrier && attack[b] && S.bands[b] != null && S.bands[b] >= S.ball && legalPass(S.ball, S.bands[b])).length >= 2;
  };
  const placeAttack = () => { S.gaSpare = gaSpare(); doubleLead(); holdPlace(); for (const b of ATTACK_BIBS) S.bands[b] = placeOf(S, b); S.bands[S.carrier] = S.ball; };
  placeAttack();
  /* A centre pass must be caught in the centre third, so the four who may
     take it (GA, WA, WD, GD) break into it from the line. */
  let centreFirst = start.type === 'centre';
  S.centreFirst = centreFirst;
  if (centreFirst) for (const b of ['GA', 'WA', 'WD', 'GD']) if (!(b === 'GA' && S.ga?.transition === 'low')) S.bands[b] = 2;
  if (withCourt || K.GEO) { S.stack = !!(K.GEO && start.type === 'centre' && S.sel?.tactic === 'split_line' && !S.noDrill); grid = newCourt(S, start.type, start.court); S.grid = grid; }
  /* The split line: each stacked girl's marker guesses which way she will
     split, wrong as often as the drilled stack beats her read (outfox). */
  if (S.stack) {
    S.stackGuess = {};
    for (const b of ['WA', 'GA']) {
      const db = OPPOSITE[b], d = defence[db];
      if (!d) continue;
      const read = avg([clamp(eff(d, 'marking', db, mirror(situation)), 0, 1), grasp(d, 'denyFront')]) * attentionOf(d, mirror(situation));
      S.stackGuess[db] = rng() < outfox(0.5, S.execution || 0, read);
    }
  }
  /* On the court (GEO) the chain's clock is in real seconds. */
  S.realTime = !!K.GEO;
  let firstChoice = true;

  let result = null;
  let shooter = null, made = false, rushed = false, putback = false;
  const wonBack = [];
  let turnoverKind = null, endBand = null, endCarrier = null, breakAt = 1, endDead = false;

  const turnover = (kind, stateName, band, winnerBib, detail = {}) => {
    if (S.goRows) for (const r of S.goRows) r.lost = true;
    go(stateName, { ...detail, kind, winner: winnerBib });
    turnoverKind = kind; result = 'turnover'; endBand = band; endCarrier = winnerBib;
    /* Did the umpire stop play? A ball out of court (a throw-in), or an
       infringement (a free pass or a penalty): the ball is dead, and the
       side that gains it restarts from set positions. Anything else (an
       interception, a tip, a loose ball) is won live: broken play. */
    endDead = stateName === 'WAYWARD' || stateName === 'INFRINGE' || stateName === 'HELD_BALL'
      || (stateName === 'FEED_LOST' && (detail.how === 'astray' || kind === 'footwork'));
  };

  /* WHO CAME AWAY WITH IT, and in which band. A ball a defender won is hers
     (`who`: on the ball for a tip, first to the catch, in the lane), her
     own player's or not. She has it where it was, if the rules let her be
     there; if not, a ball in play she takes where she stands (the edge of
     the circle), and a dead one is another's to take.
       A ball the attack threw away (astray, dropped, a whistle) nobody won.
     One on one it goes to the opposite number of the girl who lost it
     (`opp`); in a zone nobody has one, and it goes to whoever was there
     (`shape`). */
  const shape = (who) => (grid && zoneOn(S) ? who : null);
  const cameAway = (who, opp, band, dead = false) => {
    if (!grid || !who || !defence[who]) return [band, opp];
    if (LEGAL[who].includes(4 - band)) return [band, who];
    return dead || !grid.def[who] ? [band, opp] : [bandOfCell(grid.def[who]), who];
  };

  for (let guard = 0; guard < 200 && !result; guard++) {
    const zone = ZONE_OF_BAND[S.ball];
    const inCircle = zone === 'CIRCLE';

    /* SCAN: every legal receiver. */
    const cands = [];
    S.duel = {};
    S.race = {};
    /* The cells team-mates are leading to, as each one sees them (GEO). */
    S.leadClaims = []; S.aware = {}; S.shadow = {}; S.lookMemo = new Map();
    S.goRows = null;
    /* The passer is ready at her first look: the receivers time their leads
       to it. */
    if (S.held === 0) S.anchor = S.clock;
    const cycleOn = geoOn(S) && grid;
    S.playAct = grid ? playActOf(S) : null;
    if (S.playAct) playMoves(rng, S, grid);
    /* The GA as a decoy (her role): outside the circle, unless a set play
       has its own part for her. */
    S.gaDecoy = !!(cycleOn && S.ga?.decoy && S.carrier !== 'GA' && S.ball <= 3 && attack.GA
      && !(S.playAct && (S.playAct.bibs.includes('GA') || S.playAct.decoy === 'GA')));
    if (S.gaDecoy) gaDecoyRun(rng, S, grid);
    /* Dual shooters (the GA's role, scoring mid): each time the ball comes
       into the attacking third they contest the post afresh (postOdds). */
    if (S.ga?.scoring === 'mid' && S.ball >= 3 && S.postGA === undefined && attack.GA && attack.GS) S.postGA = rng() < postOdds(S);
    /* The play's receivers lead first: their team-mates keep their space. */
    const scanOrder = S.playAct ? [...S.playAct.bibs, ...ATTACK_BIBS.filter((b) => !S.playAct.bibs.includes(b))] : ATTACK_BIBS;
    for (const bib of scanOrder) {
      if (bib === S.carrier || !attack[bib]) continue;
      /* A decoy is running away from the ball, or screening: no option. */
      if (S.playAct?.decoy === bib) continue;
      if (S.gaDecoy && bib === 'GA') continue;
      let band = S.bands[bib];
      if (!legalPass(S.ball, band)) continue;
      if (centreFirst && band !== 2) continue;
      /* The lead cycle (on the court): only a girl on a lead is an option,
         and how far her lead is off its best costs her run. In the circle a
         shooter's hold is a lead too: timed to the feeder, won for a moment,
         then lost and set up again. */
      let timing = 0;
      if (cycleOn) {
        timing = leadPhase(rng, S, grid, bib);
        if (timing == null) continue;
      }
      /* Does she see where her team-mates are leading? Her vision and her
         understanding of spacing, as much as she is paying attention. */
      if (geoOn(S)) S.aware[bib] = rng() < avg([clamp(eff(attack[bib], "vision", bib, situation), 0, 1), grasp(attack[bib], "spacing")]) * attentionOf(attack[bib], situation);
      S.duel[bib] = duelOf(rng, S, bib, band);
      /* Ground: a lead back is caught a band nearer her own end. A centre
         pass must still be caught in the centre third. */
      if (S.duel[bib]) { if (centreFirst) S.duel[bib].band = band; else band = S.duel[bib].band; }
      /* The race to the catch on the court (step 3). With K.GEO it is her
         separation's space; without, it is only recorded. */
      const du = S.duel[bib];
      const race = grid ? raceFor(grid, S, bib, band, du?.lead, { lob: !!du?.lob, plain: !!du?.plain, double: !!du?.double, late: (du?.late || 0) + timing, worthAt: geoOn(S) ? (r, room) => leadWorth(S, bib, r, K.GEO_SCALE * room) : null }) : null;
      /* Her marker goes with her lead: she is not in the lanes she has left (the stretch). */
      if (race && S.playAct?.bibs[0] === bib && !S.playAct.claim) S.playAct.claim = race.target;
      if (race) { (S.race ||= {})[bib] = race; S.leadClaims.push(race.target); const mk = race.goes; if (mk && defence[mk]) S.shadow[mk] = race.target; }
      const sp = separation(rng, S, bib, band, { race });
      const cand = { bib, band, duel: S.duel[bib], sep: sp.s, z: sp.z, terms: lean ? null : sp.terms.map(([k, v]) => [k, +v.toFixed(3)]) };
      if (race) cand.race = { sep: +race.sep.toFixed(3), marker: +race.marker.toFixed(3), first: +race.first.toFixed(3), flight: +race.flight.toFixed(3), lead: race.lead, at: [...race.target], why: raceWhy(race), mk: race.markerBib, lanes: Object.fromEntries(Object.entries(race.lanes).map(([k, v]) => [k, +v.toFixed(3)])),
        /* Against a zone: the pass's class (zone.js classify), from the same margins. */
        by: race.sepBib,
        ...(zoneOn(S) ? { cls: classify(Math.min(Infinity, ...Object.values(race.lanes)), race.sep, K.GEO_SIGMA),
          ...(lean ? {} : { spare: Object.keys(race.lanes).filter((k) => race.lanes[k] < 0 && isSpare(S, grid, k)) }) } : {}) };
      /* What drilling added to her separation: every term it owns. */
      cand.zDrill = lean ? 0 : sp.terms.filter(([k]) => k.startsWith('drill:')).reduce((t, [, v]) => t + v, 0);
      if (explain) {
        /* Her separation without temperament (hers and her marker's), on
           the same moment's noise. */
        const noise = sp.terms.find(([k]) => k === 'this moment (noise)')?.[1] || 0;
        cand.z0 = separation(null, { ...S, situation: null }, bib, band, { dry: true, noNoise: true }).z + noise;
      }
      cands.push(cand);
    }
    /* What the defence can read (on the court): the passes that are on, the
       ones whose first defender would get there after the ball. With one on,
       everyone knows where it is going; with several, less so. */
    if (cycleOn) {
      const on = cands.filter((c) => S.race[c.bib] && S.race[c.bib].first > 0).map((c) => c.bib);
      S.certainty = Object.fromEntries(on.map((b) => [b, 1 / on.length]));
    } else S.certainty = null;
    const scanView = lean ? { held: S.held } : {
      held: S.held, bands: { ...S.bands },
      candidates: cands.map((c) => ({
        bib: c.bib, band: c.band, sep: +c.sep.toFixed(3), terms: c.terms,
        ...(c.race ? { race: c.race } : {}),
        ...(explain ? { sepD0: +sig(c.z - c.zDrill).toFixed(3), onScript: onScript(S, c.bib), sep0: +sig(c.z0).toFixed(3), mood: +moodOf(attack[c.bib]?.player, situation).toFixed(3), markerMood: +moodOf(defence[OPPOSITE[c.bib]]?.player, mirror(situation)).toFixed(3) } : {}),
      })),
    };
    if (!inCircle) go(`${zone}_SCAN`, scanView);

    /* CHOOSE */
    const P = attack[S.carrier];
    const vision = eff(P, 'vision', S.carrier, situation);
    const tier = P.player.understanding?.ballChoice ?? 1;
    const L = S.lapse;
    const lapseNow = L && !L.shown && L.side === 'atk' && L.pos === S.carrier && LAPSE_EVENT[L.key] === 'choose' ? L.key : null;
    /* Her brief on the ball, decided once when she catches it: a stretched
       brief is carried out or not for the whole of her hold. */
    if (S.held === 0) S.cb = duelBrief(rng, S, 'atk', S.carrier, CHOICE_INS);
    const cb = S.cb;
    const safe = cb?.key === 'take_the_safe_ball';
    const aStyle = atkPlan?.attackStyle;
    /* How much losing it weighs in her choice. */
    let lossW = 1;
    if (aStyle === 'patient') lossW *= 1 + K.PATIENT_SAFE * S.atkPull;
    /* A possession going nowhere: the longer the ball goes round, the more
       she will risk to get it forward (URGE). */
    lossW *= 1 - K.URGE * (1 - (S.stale ?? 1));
    lossW = Math.max(0.3, lossW);
    let threshold = K.ACCEPT_START + [K.PATIENCE_T0, K.PATIENCE_T1, K.PATIENCE_T2, K.PATIENCE_T3][tier] - K.ACCEPT_DROP * (S.held / K.HALF);
    if (aStyle === 'patient') threshold += K.PATIENT_WAIT * S.atkPull;
    /* Protecting a lead: run the clock. */
    const protect = protecting(S);
    if (protect) threshold += K.MANAGE_WAIT * protect;
    if (aStyle === 'fast') threshold -= K.FAST_HURRY * S.atkPull;
    /* Mistimed: she takes any short pass. */
    if (safe && cb.mistimed && !geoOn(S)) threshold = -9;
    if (lapseNow === 'panics') threshold = -9;

    /* Decision speed: how much of her misjudgement is still there. A quick
       decider has the picture on her first look; a slow one needs more
       half-seconds, and the count and the defence do not wait. */
    const readOf = (Sx) => Math.max(0, 1 + K.DECIDE_W * (1 - 2 * eff(attack[Sx.carrier], 'decisions', Sx.carrier, Sx.situation))) * K.DECIDE_LOOK ** ((Sx.held || 0) / K.HALF);
    /* Her assessment, as a function of the state she reads (Sx), the
       receivers' separation (cs) and her vision, so that with `explain` the
       same choice can be re-run with temperament switched off, on the same
       misjudgements (`noises`), to show whether it changed what she did. */
    /* Her first impression of each option, drawn once per catch. A later look
       corrects it (readOf shrinks as she holds) rather than replacing it, so
       holding the ball is not another roll of the dice. */
    if (S.held === 0 || !S.looks) { S.looks = new Map(); S.notices = new Map(); }
    const firstLook = (bib) => { if (!S.looks.has(bib)) S.looks.set(bib, gauss(rng)); return S.looks.get(bib); };
    const assess = (Sx, cs, vis0, noises, frozen = false) => {
      /* What the arms over the ball leave her of it. */
      const vis = K.ARMS_VISION ? vis0 * Math.max(0, 1 - K.ARMS_VISION * armsOver(Sx)) : vis0;
      /* What she looks at first: forward. Told to take the safe ball, she
         does not look at a pass longer than one band at all. */
      const order = [...cs].filter((c) => geoOn(Sx) || !safe || Math.abs(c.band - Sx.ball) <= 1).sort((x, y) => y.band - x.band || y.sep - x.sep);
      const sees = Math.max(Math.min(1, order.length), Math.min(order.length, 1 + Math.round(1 + vis * 4.5)));
      /* A girl told to show for the ball is always in her eyeline. */
      const looked = order.slice(0, sees).concat(order.slice(sees).filter((c) => c.duel?.shows));
      const options = [];
      for (const c of looked) {
        const sepTrue = c.sep;
        const oTrue = passOdds(Sx, c.bib, sepTrue);
        const oSeen = lapseNow === 'flat_pass' ? passOdds(Sx, c.bib, sepTrue, { blindLane: true }) : oTrue;
        /* A feed is worth the shot it should lead to; a pass across the circle
           likewise; anything else the value of the band. */
        const still = value(c.band) * Sx.vScale * (c.band <= Sx.ball ? Sx.stale : 1);
        /* In the attacking third (GEO): the best feed from her catch cell, if that is worth more. */
        const edge = geoOn(Sx) && Sx.race?.[c.bib] ? (c.band === 3 ? feedFrom(Sx, c.bib, Sx.race[c.bib].target) : c.band === 2 ? aheadFrom(Sx, c.bib, Sx.race[c.bib].target) : null) : null;
        const worth = (sep) => (c.band === 4 ? shotValue(Sx, c.bib, sep, rangeOf(Sx, c.bib, sep), Sx.race?.[c.bib]?.target).ev : Math.max(still, edge ?? -Infinity));
        let fwd = aStyle === 'fast' ? K.FAST_FORWARD * Sx.atkPull * Math.max(0, c.band - Sx.ball) : 0;
        /* Intent: the long ball sought, or avoided. */
        const long = Math.max(0, c.band - Sx.ball - 1);
        if (atkEmphasis === 'attack') fwd += K.INTENT_LONG * long;
        if (atkEmphasis === 'defence') fwd -= K.INTENT_SHORT * long;
        const loss = lossW * value(4 - c.band);
        const ev = oTrue.caught * worth(oTrue.sepArrive) - (1 - oTrue.caught) * value(4 - c.band);
        /* A spare defender stands off, so the pass looks safe: the passer
           allows for her with the odds of her vision, settled once an option
           a catch. (With `explain`, an option only the re-run looks at draws
           nothing.) */
        let noticed = true;
        if (oTrue.pSpare) {
          if (!S.notices.has(c.bib) && !frozen) S.notices.set(c.bib, rng() < vis);
          noticed = S.notices.get(c.bib) ?? true;
        }
        const seenCaught = (o) => (noticed ? o.perceivedCaught : Math.max(o.perceivedCaught, o.unseenCaught));
        const pCaught = seenCaught(oSeen);
        const pev = pCaught * (worth(oSeen.sepArrive) + fwd) - (1 - pCaught) * loss;
        let pull = 0;
        if (!geoOn(Sx) && !Sx.noDrill && Sx.sel.tactic && PLAY_SCRIPTS[Sx.sel.tactic]?.[Sx.playStep]?.bib === c.bib) pull = K.PLAY_PULL * familiarity;
        const unsure = frozen ? 0 : K.PERCEIVE_NOISE * (Math.max(0, K.JUDGE_TOP - clamp(vis, 0, 1.2)) / (K.JUDGE_TOP - 0.5)) ** K.JUDGE_POW * (1 - K.COH_READ * coh(Sx)) * readOf(Sx);
        /* A girl showing for the ball is the obvious option: no misjudgement. */
        /* Nor the play's receiver: she knows where she will be (on the court). */
        if (!noises.has(c.bib)) noises.set(c.bib, frozen || c.duel?.shows || Sx.playAct?.bibs.includes(c.bib) ? 0 : firstLook(c.bib) * unsure);
        const keep = protect && c.band < 4 ? K.MANAGE_KEEP * protect : 0;
        options.push({ kind: oTrue.kind, bib: c.bib, band: c.band, sep: sepTrue, odds: oTrue, ev, seenEv: pev + pull + keep + noises.get(c.bib), unsure, ...(noticed ? {} : { missed: true }) });
        /* On the court (GEO) the safe ball is a pass she has: slower, to
           the hand her team-mate has free. She throws it when she reads
           that it is the better pass. Floundering, she slows it down and
           throws it no better. */
        const r0 = Sx.race?.[c.bib];
        if (safe && geoOn(Sx) && r0 && c.band < 4) {
          const du = c.duel;
          const rS = raceFor(Sx.grid, Sx, c.bib, c.band, du?.lead, { lob: !!du?.lob, plain: !!du?.plain, double: !!du?.double, late: du?.late || 0, speed: RACE.SAFE_SPEED });
          const sepS = sig(logit(clamp(sepTrue, 1e-3, 1 - 1e-3)) + K.GEO_SCALE * (rS.sep - r0.sep));
          const oS = passOdds(Sx, c.bib, sepS, { race: rS, flounder: !!cb.mistimed });
          const evS = oS.caught * worth(oS.sepArrive) - (1 - oS.caught) * value(4 - c.band);
          const pevS = seenCaught(oS) * (worth(oS.sepArrive) + fwd) - (1 - seenCaught(oS)) * loss;
          const kS = `${c.bib}:safe`;
          if (!noises.has(kS)) noises.set(kS, frozen ? 0 : gauss(rng) * unsure);
          options.push({ kind: oS.kind, bib: c.bib, band: c.band, sep: sepS, odds: oS, ev: evS, seenEv: pevS + pull + keep + noises.get(kS), unsure, safe: true, oddsOpts: { race: rS, flounder: !!cb.mistimed } });
        }
        /* On the court the feeder can also lob it: over the defenders' reach
           but for its two ends, and slower, to the space behind a marker who
           fronts the shooter. She throws it when she reads it as the better
           feed. */
        if (geoOn(Sx) && r0 && c.band === 4 && !r0.lob) {
          const du = c.duel;
          const rL = raceFor(Sx.grid, Sx, c.bib, c.band, du?.lead, { lob: true, plain: !!du?.plain, double: !!du?.double, late: du?.late || 0 });
          const sepL = sig(logit(clamp(sepTrue, 1e-3, 1 - 1e-3)) + K.GEO_SCALE * (rL.sep - r0.sep));
          const oL = passOdds(Sx, c.bib, sepL, { race: rL });
          const evL = oL.caught * worth(oL.sepArrive) - (1 - oL.caught) * value(4 - c.band);
          const pevL = seenCaught(oL) * (worth(oL.sepArrive) + fwd) - (1 - seenCaught(oL)) * loss;
          const kL = `${c.bib}:lob`;
          if (!noises.has(kL)) noises.set(kL, frozen ? 0 : gauss(rng) * unsure);
          options.push({ kind: oL.kind, bib: c.bib, band: c.band, sep: sepL, odds: oL, ev: evL, seenEv: pevL + pull + keep + noises.get(kL), unsure, lobbed: true, oddsOpts: { race: rL } });
        }
      }
      let rng0 = null;
      if (inCircle) {
        rng0 = rangeOf(Sx, Sx.carrier, Sx.sepAtCatch);
        const sv = shotValue(Sx, Sx.carrier, Sx.sepAtCatch, rng0);
        if (!noises.has('shoot')) noises.set('shoot', frozen ? 0 : gauss(rng) * 0.03);
        options.push({ kind: 'shoot', bib: Sx.carrier, band: 4, ev: sv.ev, seenEv: sv.ev + (geoOn(Sx) ? 0 : K.SHOOT_BIAS) + noises.get('shoot'), odds: sv.so });
      }
      options.sort((x, y) => y.seenEv - x.seenEv);
      const best = options[0];
      /* Keeping it: the ball where it is, or (GEO) the re-offer at her next look, if the count allows one. */
      const still = value(Sx.ball) * Sx.vScale * Sx.stale;
      const shootEv = options.find((o) => o.kind === 'shoot')?.ev;
      const holdValue = inCircle ? Math.max(shootEv ?? value(4), reoffer ?? -Infinity) : Math.max(still, reoffer ?? -Infinity);
      /* She lets go when the best option she sees beats keeping the ball by her
         threshold, or when the count is about to run out. A shooter whose best
         option is the shot takes it. */
      const lastCall = S.held + (S.landT || 0) + K.HALF >= K.MAX_HELD;
      /* A shooter takes the shot unless (on the court) holding for the
         pass in, to a team-mate leading nearer the post, is worth more. */
      const willGo = best && ((best.kind === 'shoot' && !(reoffer != null && reoffer > best.seenEv)) || lastCall || (best.kind !== 'shoot' && best.seenEv - holdValue >= threshold));
      const decision = !best || !willGo ? 'hold' : best.kind === 'shoot' ? 'shoot' : `${best.kind} to ${best.bib}`;
      return { sees, options, best, holdValue, willGo, range: rng0, decision };
    };
    const reoffer = geoOn(S) && grid && S.held + (S.landT || 0) + 2 * K.HALF < K.MAX_HELD ? reofferValue(S, grid) : null;
    const noises = new Map();
    const A = assess(S, cands, vision, noises);
    if (BRIEF_LOG.on && safe && geoOn(S) && A.best && A.best.kind !== 'shoot' && A.willGo) {
      const alt = A.options.find((x) => x.bib === A.best.bib && !!x.safe !== !!A.best.safe && x.kind !== 'shoot');
      if (alt) {
        const sO = A.best.safe ? A.best : alt, nO = A.best.safe ? alt : A.best;
        logBrief({ key: 'take_the_safe_ball', bib: S.carrier, band: S.ball, used: !!A.best.safe, zOwn: nO.ev, zBrief: sO.ev, zChosen: A.best.ev, caughtOwn: nO.odds.caught, caughtBrief: sO.odds.caught, grade: cb.grade });
      }
    }
    const decide = +readOf(S).toFixed(2);
    const { sees, options, best, holdValue, willGo } = A;
    const range = A.range;
    /* Without temperament: the same girl, the same moment, the same
       misjudgements. Only with `explain` (the visualiser), as it costs a
       second assessment and must not change the random sequence. */
    let noTemper = null;
    if (explain) {
      const S0 = { ...S, situation: null };
      const P0 = eff(P, 'vision', S.carrier, null);
      const c0 = cands.map((c) => ({ ...c, z: c.z0, sep: sig(c.z0) }));
      const B = assess(S0, c0, clamp(P0, 0, 1.2), new Map(noises), true);
      noTemper = {
        vision: +clamp(P0, 0, 1.2).toFixed(2), sees: B.sees, decision: B.decision, holdValue: +B.holdValue.toFixed(3),
        options: Object.fromEntries(B.options.map((o) => [o.kind === 'shoot' ? 'shoot' : o.bib, { ev: +o.ev.toFixed(3), seen: +o.seenEv.toFixed(3), pArrive: +(o.kind === 'shoot' ? o.odds.pGoal : o.odds.caught).toFixed(3) }])),
      };
    }
    /* Without drilling: no play, no habits or team tactics, no cohesion on
       either side; the same girls, moment and misjudgements. */
    let noDrill = null;
    if (explain) {
      const SD = { ...S, noDrill: true };
      const cD = cands.map((c) => ({ ...c, z: c.z - c.zDrill, sep: sig(c.z - c.zDrill) }));
      const B = assess(SD, cD, vision, new Map(noises), true);
      noDrill = {
        decision: B.decision, holdValue: +B.holdValue.toFixed(3),
        options: Object.fromEntries(B.options.map((o) => [o.kind === 'shoot' ? 'shoot' : o.bib, { ev: +o.ev.toFixed(3), pArrive: +(o.kind === 'shoot' ? o.odds.pGoal : o.odds.caught).toFixed(3) }])),
      };
    }
    const optView = options.map((o) => ({
      kind: o.kind, bib: o.bib, band: o.band, sep: o.sep != null && o.kind !== 'shoot' ? +o.sep.toFixed(3) : null,
      pArrive: o.kind === 'shoot' ? +o.odds.pGoal.toFixed(3) : +o.odds.caught.toFixed(3),
      ev: +o.ev.toFixed(3), seen: +o.seenEv.toFixed(3), feedType: o.odds.feedType || null, ...(o.missed ? { missed: true } : {}),
      /* Who is going with her: against a zone it is whoever has her. */
      ...(geoOn(S) && o.kind !== 'shoot' && S.race?.[o.bib] ? { mk: S.race[o.bib].goes || null } : {}),
      ...(o.kind === 'shoot' ? {} : { risk: { tip: +o.odds.pTip.toFixed(3), wild: +o.odds.pWild.toFixed(3), lane: +o.odds.pLane.toFixed(3), contest: +o.odds.pContest.toFixed(3) } }),
    }));
    if (lapseNow) L.shown = true;
    const chooseView = {
      vision: +vision.toFixed(2), ...(geoOn(S) && grid && !lean ? { press: +pressureOf(S, grid).toFixed(3) } : {}), decide, tier, sees, options: optView, threshold: +threshold.toFixed(3),
      holdValue: +holdValue.toFixed(3), vScale: +S.vScale.toFixed(2), stale: +S.stale.toFixed(2), lossWeight: +lossW.toFixed(2), brief: cb ? `${cb.key} (${cb.grade})` : null,
      lapse: lapseNow, mood: +moodOf(P.player, situation).toFixed(3), noTemper, noDrill,
      script: S.sel.suited && PLAY_SCRIPTS[S.sel.tactic] ? { tactic: S.sel.tactic, step: S.playStep, of: PLAY_SCRIPTS[S.sel.tactic].length, next: PLAY_SCRIPTS[S.sel.tactic][S.playStep]?.bib || null } : null,
      coh: +coh(S).toFixed(2),
    };
    firstChoice = false;
    const chooseState = inCircle ? 'CIRCLE' : `${zone}_CHOOSE`;
    const holdState = inCircle ? 'CIRCLE_HOLD' : `${zone}_HOLD`;

    if (!best || !willGo) {
      go(chooseState, inCircle ? { ...scanView, ...chooseView, range, decision: 'hold' } : { ...chooseView, decision: 'hold' });
      S.held += K.HALF; S.clock += K.HALF;
      /* While she holds it, the defence turns round. */
      if (S.counter) S.transitionEdge *= K.TRANSITION_FADE;
      go(holdState, { held: S.held });
      if (S.held + (S.landT || 0) >= K.MAX_HELD) { turnover('held_ball', 'HELD_BALL', ...cameAway(shape(grid && onBall(S, grid)), OPPOSITE[S.carrier], S.ball, true)); break; }
      continue;
    }

    if (best.kind === 'shoot') {
      go(chooseState, { ...scanView, ...chooseView, range, decision: 'shoot' });
      shooter = S.carrier;
      const so = shotOdds(S, shooter, S.sepAtCatch, range);
      let pGoal = so.pGoal;
      const rushDraw = rng();
      rushed = (attack[shooter].player.lapses || []).includes('rush_shot') && rushDraw < K.RUSH_RATE;
      if (rushed) pGoal = Math.max(0.1, pGoal - K.RUSH_HIT);
      /* The set-up (on the court): she turns from the way the ball came to
         face the post (SHOT_TURN for a half-turn), then balances, brings the
         ball up and aims (SHOT_SETUP); a rushed shot skips half of that.
         Once she has decided to shoot the count no longer matters: she is
         shooting. */
      const turn = geoOn(S) && grid ? turnToPost(grid.atk[shooter], S.catchFrom) : 0;
      const setup = geoOn(S) ? K.SHOT_SETUP * (rushed ? 0.5 : 1) + K.SHOT_TURN * turn : 0;
      S.clock += setup;
      const so0 = explain ? shotOdds({ ...S, situation: null }, shooter, S.sepAtCatch, range) : null;
      const soD = explain ? shotOdds({ ...S, noDrill: true }, shooter, S.sepAtCatch, range) : null;
      go('SHOOT', {
        shooter, pGoal: +pGoal.toFixed(3), rushed, press: +so.press.toFixed(3), range, ...(so.dist != null ? { dist: +so.dist.toFixed(2), aim: +so.aim.toFixed(3) } : {}),
        mood: +moodOf(attack[shooter].player, situation).toFixed(3), keeperMood: +moodOf(defence[OPPOSITE[shooter]]?.player, mirror(situation)).toFixed(3),
        ...(so0 ? { pGoal0: +Math.max(rushed ? 0.1 : 0, so0.pGoal - (rushed ? K.RUSH_HIT : 0)).toFixed(3) } : {}),
        ...(soD ? { pGoalD0: +Math.max(rushed ? 0.1 : 0, soD.pGoal - (rushed ? K.RUSH_HIT : 0)).toFixed(3) } : {}),
        playBonus: +(so.play || 0).toFixed(3), venue: !!S.atVenue, setup: +setup.toFixed(2), turn: +turn.toFixed(2),
      });
      if (rng() < pGoal) { go('GOAL', { shooter }); made = true; result = 'goal'; break; }
      const reb = reboundOdds(S, defU.reboundBox ?? 0.55);
      go('MISS', { pBack: +reb.pBack.toFixed(3) });
      if (rng() < reb.pBack) {
        putback = true;
        const by = byClaim(reb.atk, rng());
        wonBack.push({ by, from: shooter });
        go('PUTBACK', {});
        S.sepAtCatch = 0.3; S.held = 0; S.catchDuel = null;
        S.carrier = by;
        continue;   /* back to CIRCLE */
      }
      endCarrier = byClaim(reb.def, rng());
      go('DEF_REBOUND', { winner: endCarrier });
      result = 'miss'; endBand = 4;
      break;
    }

    go(chooseState, inCircle ? { ...scanView, ...chooseView, range, decision: `pass to ${best.bib}`, chosen: best.bib }
      : { ...chooseView, decision: `${best.kind === 'pass' ? 'pass' : best.kind} to ${best.bib}`, chosen: best.bib });

    /* The pass, drawn from the same odds that were valued. */
    let o = best.odds;
    /* On the court (GEO): their WA or GA told to go the moment they win it
       reads this pass. If she reads it as more likely lost than not, she
       goes: out of the lane now, up the court if it is won, out of position
       if it is not. Floundering, she goes too late to gain anything. */
    if (geoOn(S)) {
      const gone = [];
      for (const h of ['WA', 'GA']) {
        if (S.defIns?.[h] !== 'go_at_once' || !defence[h] || OPPOSITE[best.bib] === h) continue;
        const gb = duelBrief(rng, S, 'def', h, OFF_ATK);
        if (!gb) continue;
        const dh = defence[h];
        const guess = K.GO_JUDGE * (1 - grasp(dh, 'transition') * Math.min(1, attentionOf(dh, mirror(situation))));
        /* What she reads: whether a team-mate gets to this ball before it
           arrives (the race without her), through her guess, in seconds. */
        const rc = best.oddsOpts?.race || S.race?.[best.bib];
        const others = rc ? Math.min(rc.sep, ...Object.entries(rc.lanes).filter(([k]) => k !== h).map(([, v]) => v)) : Infinity;
        const went = others + gauss(rng) * guess < 0;
        if (went) { gone.push(h); breakEarly(grid, h, !gb.mistimed); }
        if (BRIEF_LOG.on) { const row = { key: 'go_at_once', bib: h, band: S.ball, used: went, pLost: 1 - o.caught, others, lost: false, grade: gb.grade }; logBrief(row); (S.goRows ||= []).push(row); }
      }
      if (gone.length) o = passOdds(S, best.bib, best.sep, { ...(best.oddsOpts || {}), gone });
      if (gone.length) S.gone = gone;
    }
    /* On the court the clock runs in real seconds: the ball is in the air for
       as long as the race says it takes to get there. */
    const flightT = geoOn(S) ? (best.oddsOpts?.race || S.race?.[best.bib])?.flight ?? K.FLIGHT : K.FLIGHT;
    /* She can lead again soon after she lets it go (the give and go); the
       receiver is the carrier now, out of the cycle. */
    if (grid?.cycle) { grid.cycle[S.carrier] = { readyAt: S.clock + K.AFTER_PASS, leadAt: null }; delete grid.cycle[best.bib]; }
    /* On the board she runs her lead to its cell while the ball flies. */
    if (grid) { const rc = best.oddsOpts?.race || S.race?.[best.bib]; grid.leadTo = rc?.target ? { [best.bib]: rc.target } : null; }
    /* A zone sees the ball thrown: forward or across the court, its shape
       starts to move for where the ball is going (court-grid.js zoneRelease). */
    if (grid && (zoneOn(S) || edgeOn(S))) zoneRelease(grid, S, (best.oddsOpts?.race || S.race?.[best.bib])?.target, best.bib);
    S.passes++; S.clock += flightT;
    const oddsView = {
      receiver: best.bib, band: best.band, lob: o.lob, kind: o.kind, feedType: o.feedType,
      pTip: +o.pTip.toFixed(3), pWild: +o.pWild.toFixed(3), pLane: +o.pLane.toFixed(3),
      helpers: o.helpers.map(([h, p]) => [h, +p.toFixed(3)]),
      pContest: +o.pContest.toFixed(3), pDrop: +o.pDrop.toFixed(3), pFoot: +o.pFootFeed.toFixed(3), caught: +o.caught.toFixed(3),
      moods: {
        passer: +moodOf(attack[S.carrier]?.player, situation).toFixed(3), receiver: +moodOf(attack[best.bib]?.player, situation).toFixed(3),
        passerMarker: +moodOf(defence[o.tipBy]?.player, mirror(situation)).toFixed(3),
        receiverMarker: +moodOf(defence[o.markBy]?.player, mirror(situation)).toFixed(3),
      },
    };
    if (explain) {
      /* The same pass with nobody's temperament: separation as it would
         have been, and every skill in the odds unscaled. */
      const c = cands.find((x) => x.bib === best.bib);
      const sep0 = c ? sig(c.z0 + (best.sep !== c.sep ? logit(best.sep) - c.z : 0)) : best.sep;
      oddsView.caught0 = +passOdds({ ...S, situation: null }, best.bib, sep0).caught.toFixed(3);
      const sepD = c ? sig(logit(best.sep) - c.zDrill) : best.sep;
      oddsView.caughtD0 = +passOdds({ ...S, noDrill: true }, best.bib, sepD).caught.toFixed(3);
    }
    oddsView.onScript = onScript(S, best.bib);
    oddsView.coh = +coh(S).toFixed(2); oddsView.dcoh = +dcoh(S).toFixed(2);
    breakAt = Math.min(1, 0.15 + 0.12 * S.passes);
    const passer = S.carrier;

    let defContact = false;
    if (o.kind === 'feed') {
      /* THE FEED: one state, every way it can end. */
      go('FEED', oddsView);
      const r = rng();
      let lost = null;
      if (r < o.tipped) lost = ['intercept', 'tipped by the feeder\'s marker', ...cameAway(o.tipBy, OPPOSITE[passer], S.ball)];
      else if (r < o.tipped + o.wayward) lost = ['bad_pass', 'astray', ...cameAway(shape(o.takeBy), OPPOSITE[best.bib], 4, true)];
      else if (r < o.tipped + o.wayward + o.laneInt) {
        let acc = o.tipped + o.wayward;
        let who = o.helpers[0]?.[0] || OPPOSITE[best.bib];
        for (const [h, p] of o.helpers) { acc += (o.laneInt) * (p / Math.max(1e-9, o.pLane)); if (r < acc) { who = h; break; } }
        /* Only the circle defenders take it in the circle; anyone else
           picks it off in the lane on its way in, from the feeder's band. */
        lost = who === 'GK' || who === 'GD' ? ['intercept', 'picked off in the circle', 4, who] : ['intercept', 'picked off on the way in', S.ball, who];
      } else if (r < o.tipped + o.wayward + o.laneInt + o.contested) lost = ['intercept', 'contested', ...cameAway(o.takeBy, OPPOSITE[best.bib], 4)];
      else if (r < o.tipped + o.wayward + o.laneInt + o.contested + o.dropped) lost = ['bad_pass', 'dropped', ...cameAway(shape(o.takeBy), OPPOSITE[best.bib], 4)];
      else if (r < o.tipped + o.wayward + o.laneInt + o.contested + o.dropped + o.stepped) lost = ['footwork', 'stepped', ...cameAway(shape(o.takeBy), OPPOSITE[best.bib], 4, true)];
      if (lost) { turnover(lost[0], 'FEED_LOST', lost[2], lost[3], { how: lost[1] }); break; }
      defContact = rng() < (geoOn(S) ? contactOdds(S, best) : K.CIRCLE_CONTACT * ((best.odds.sepArrive ?? best.sep) < 0.4 ? 1.6 : 0.6));
    } else {
      /* A CLEAR out of defence, or an ordinary pass. */
      const relState = o.kind === 'clear' ? 'CLEAR' : 'RELEASE';
      go(relState, oddsView);
      if (rng() < o.pTip) {
        turnover('intercept', o.kind === 'clear' ? 'PRESSED' : 'TIPPED', ...cameAway(o.tipBy, OPPOSITE[passer], S.ball));
        break;
      }
      if (rng() < o.pWild) { go('FLIGHT', {}); turnover('bad_pass', 'WAYWARD', ...cameAway(shape(o.takeBy), OPPOSITE[best.bib], best.band, true)); break; }
      let picked = null;
      for (const [h, p] of o.helpers) if (!picked && rng() < p) picked = h;
      if (picked) {
        go('FLIGHT', {});
        const atkOf = Object.keys(OPPOSITE).find((k) => OPPOSITE[k] === picked);
        /* Where she took it: in a zone, where she is. */
        turnover('intercept', 'LANE_INT', zoneOn(S) && grid?.def[picked] ? bandOfCell(grid.def[picked]) : S.bands[atkOf], picked);
        break;
      }
      go('FLIGHT', {});
      const hand = handLead(S, best.bib);
      /* In a zone: the marker she got free of, if she had one. */
      go('ARRIVE', { sep: +best.sep.toFixed(3), ...(hand ? { hand: +hand.toFixed(3) } : {}), ...(grid && zoneOn(S) ? { mk: (best.oddsOpts?.race || S.race?.[best.bib])?.goes || null } : {}) });
      if (rng() < o.pContest) { turnover('intercept', 'CONTESTED', ...cameAway(o.takeBy, OPPOSITE[best.bib], best.band)); break; }
      if (rng() < o.pDrop) { turnover('bad_pass', 'DROPPED', ...cameAway(shape(o.takeBy), OPPOSITE[best.bib], best.band)); break; }
      /* Channelling her to the line, the marker drifts into her path as she turns inside. */
      const chan = S.duel?.[best.bib]?.channel;
      defContact = rng() < (geoOn(S) ? contactOdds(S, best) : K.DEF_CONTACT * ((best.odds.sepArrive ?? best.sep) < 0.4 ? 1.6 : 0.6)) * (chan ? 1 + K.CHAN_CONTACT * chan.tight : 1);
    }

    /* CAUGHT (by way of a penalty, if the defender made contact). */
    S.clogged = !!(L && !L.shown && L.side === 'atk' && L.key === 'no_clear' && L.pos === passer);
    if (S.clogged) L.shown = true;
    S.lastPasser = passer;
    /* Where the ball came from: she catches facing it. */
    S.catchFrom = grid?.atk?.[passer] ? [...grid.atk[passer]] : null;
    /* Going round instead of forward: a pass sideways or back lets the
       defence settle, and keeping the ball where it is, or further back, is
       worth less. A side protecting a lead feels it less, never not at all. */
    if (best.band < 4 && best.band <= S.ball) S.stale *= 1 - K.STALE * (1 - K.STALE_KEEP * protecting(S));
    S.catchDuel = S.duel?.[best.bib] || null;
    /* Passes made within the attacking third since the ball came into it. */
    S.thirdPasses = best.band === 3 && S.ball === 3 ? (S.thirdPasses || 0) + 1 : 0;
    /* Into the attacking third: a rotating pair contest the post afresh. */
    if (best.band >= 3 && S.ball < 3) S.postGA = undefined;
    S.carrier = best.bib; S.ball = best.band; S.sepAtCatch = best.odds.sepArrive ?? best.sep;
    /* On the board she has it in the cell she led to. */
    if (grid) { const rc = best.oddsOpts?.race || S.race?.[best.bib]; if (rc?.target) { grid.atk[best.bib] = [...rc.target]; if (grid.prog?.atk) grid.prog.atk[best.bib] = 0; } grid.leadTo = null; }
    /* A zone sees it caught: its state moves on what the pass was, and its
       shape forms on the new carrier (court-grid.js zoneCatch). */
    if (grid && (zoneOn(S) || edgeOn(S))) zoneCatch(grid, S, S.catchFrom, grid.atk[best.bib]);
    /* The catch settle (on the court): she has to stop and get her feet, and
       look up and read the court, before she can pass. Taken on the run she
       stops from her lead's speed; she reads while she does, and a quick
       decider has read it by the time she lands. The count runs from the
       catch, and the defence keeps moving while she settles. */
    const caughtRace = best.oddsOpts?.race || S.race?.[best.bib];
    S.held = 0; S.landT = geoOn(S) ? settleOf(attack[best.bib], best.bib, caughtRace?.catchV || 0, situation) : 0; S.penaltyOff = null; centreFirst = false; S.centreFirst = false;
    S.transitionEdge *= 0.4;
    if (S.sel.tactic && (PLAY_SCRIPTS[S.sel.tactic]?.[S.playStep]?.bib === best.bib || S.playAct?.bibs.includes(best.bib))) S.playStep++;
    placeAttack();
    if (defContact) {
      /* The defender who made the contact: her marker; in a zone, whoever
         of the shape went for the catch. */
      S.penaltyOff = (grid && zoneOn(S) && caughtRace?.markerBib) || OPPOSITE[S.carrier];
      go('PENALTY', { offender: S.penaltyOff });
      if (o.kind === 'feed') go('CAUGHT', { by: best.bib, band: best.band, playStep: S.playStep });
    }
    /* A clean feed goes straight on to CIRCLE. */
    if (o.kind === 'feed') { S.clock += S.landT || K.LAND; continue; }
    go('CAUGHT', { by: best.bib, band: best.band, playStep: S.playStep });
    const holdQ = eff(attack[best.bib], 'holding', best.bib, situation);
    const errs = 1 - K.COH_ERR * coh(S);
    const pFoot = K.MATURITY * K.FOOTWORK_BASE * (1.6 - holdQ) * ((best.odds.sepArrive ?? best.sep) < 0.4 ? 1.5 : 1) * errs;
    const pOff = K.MATURITY * K.OFFSIDE_BASE * errs, pCon = K.MATURITY * K.ATK_CONTACT * errs;
    if (rng() < pFoot + pOff + pCon) {
      const r = rng() * (pFoot + pOff + pCon);
      const kind = r < pFoot ? 'footwork' : r < pFoot + pOff ? 'offside' : 'contact';
      turnover(kind, 'INFRINGE', ...cameAway(shape(caughtRace?.sepBib), OPPOSITE[S.carrier], S.ball, true));
      break;
    }
    S.clock += S.landT || K.LAND;
  }

  /* The emulation's record, so playMatch and the picture need not change. */
  const atkLapse = S.lapse && S.lapse.side === 'atk' && S.lapse.shown && result === 'turnover' ? S.lapse : null;
  const defLapse = S.lapse && S.lapse.side === 'def' && S.lapse.shown && made ? S.lapse : null;
  return {
    outcome: result === 'goal' ? 'goal' : result === 'miss' ? 'miss' : 'turnover',
    turnoverKind, moment: S.moment, lapse: atkLapse || defLapse,
    /* With `court`: how often, and how far (metres along the court), the
       chain caught the ball in a band the court did not have her in. */
    /* A zone's log: every time its shape was formed, when, on what, the
       events that moved its state, and who was given which job (not in a
       live match, `lean`, which keeps every possession). */
    ...(grid ? { court: { snaps: grid.snaps, snapDist: +grid.snapDist.toFixed(1), ...(grid.zone && !lean ? { zone: grid.zone.log } : {}) } } : {}),
    tactic: S.sel.tactic, suited: S.sel.suited, execution: S.execution,
    breakAt: result === 'turnover' ? breakAt : 1,
    shooter, made, rushed, putback,
    /* Rebounds: every one the attack won (who, off whose miss), and who took the last for the defence. */
    wonBack, reboundBy: result === 'miss' ? endCarrier : null,
    /* New. */
    passes: S.passes, seconds: +S.clock.toFixed(1), gaLeadAt: S.gaLeadAt ?? null, lostBy: result === 'turnover' ? S.carrier : null,
    chain: trace,
    /* Where the other side starts, in ITS frame: band b here is 4 - b there. */
    end: result === 'goal' ? { type: 'centre' }
      : { type: result === 'miss' ? 'rebound' : 'turnover', band: 4 - endBand, carrier: endCarrier, why: turnoverKind || 'rebound', dead: result !== 'miss' && endDead,
        /* On the court (GEO): where everyone is, for the other side. */
        ...(grid && K.GEO ? { court: handOver(grid) } : {}) },
  };
}

/* ---- A MATCH ------------------------------------------------------------ */

/* The same shape as chain-live.js's match, for the parts the prototype
   needs. Possessions alternate exactly as there (14 a quarter each), so the
   two are comparable possession for possession; the difference is that a
   turnover now starts the next possession where it happened, with the girl
   who won it. */
export const POSSESSIONS_PER_QUARTER = 14;

export function playChainMatch(cfg, rng) {
  const side = (s) => ({
    onCourt: cfg[s].onCourt, repertoire: cfg[`${s}Repertoire`] || [], sharpness: cfg[`${s}Sharpness`] || {},
    familiarity: cfg[`${s}Familiarity`] ?? 0.5, understanding: cfg[`${s}Understanding`] || {},
    habits: cfg[`${s}Habits`] || null, team: cfg[`${s}TeamTactics`] || null,
    plan: cfg[`${s}Plan`] || null, emphasis: cfg[`${s}Emphasis`] || null, instructions: cfg[`${s}Instructions`] || {},
  });
  const H = side('home'), A = side('away');
  /* Who is the underdog, on paper, as emulate.js measures it. */
  const homeGap = cfg.homeGap ?? (paperStrength(H.onCourt) - paperStrength(A.onCourt));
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
        atkPlan: me.plan, defPlan: them.plan, defFamiliarity: them.familiarity,
        atkEmphasis: me.emphasis, defEmphasis: them.emphasis,
        instructions: me.instructions, defInstructions: them.instructions,
        situation: { margin: score[att] - score[other], gap: att === 'home' ? homeGap : -homeGap, quarter: q },
        explain: cfg.explain, atVenue: !!cfg.venue && att === cfg.venue,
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
