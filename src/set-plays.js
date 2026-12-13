/* ============================================================
   NETBALL MANAGER — THE SET-PLAY INTERPRETER
   What the training-screen rehearsal runs to animate a tactic.

   Moved whole from the old spatial simulation (match.js) when that engine
   was retired: these are the pieces the rehearsal used, unchanged, so a
   tactic animates exactly as it did. A play is a list of roles, each a
   list of steps (`drive`, `lead`, `hold`, `screen`, `feed`, `receive`…);
   `setPlayTarget` advances each girl through her steps and says where she
   is going, and `setPlayReceiver` says who the ball should go to. Named
   references (`post`, `ball`, `support`…) keep a play end- and
   side-neutral; see `resolvePoint`.

   The match itself no longer uses any of this: the live engine decides
   possessions with the pass chain and draws them in picture.js.
   ============================================================ */

import { INSTRUCTIONS, clamp, tierFactor } from './content.js';
import {
  AWAY_POST, CIRCLE_R, COURT_L, COURT_W, HOME_POST, OPPOSITE, THIRD, dist, legalRange,
} from './court.js';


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


function baseTarget(pos, phase, isHome) {
  const t = homeBase(pos, phase);
  return isHome ? { ...t } : mirror(t);
}


// Strategic understanding tier (0-3) for this agent
const tierOf = (a, k) => (a.player.understanding ? a.player.understanding[k] ?? 0 : 0);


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


function oppOf(m, isHome) { return isHome ? m.away : m.home; }


function markerFor(m, agent) {
  const opp = oppOf(m, agent.isHome);
  const target = OPPOSITE[agent.pos];
  return opp.find((o) => o.pos === target);
}


/* Resolve a set-play target spec to a concrete point for this agent, on this
   rehearsal state. Named references keep a play end-neutral and side-neutral. */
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


/* The play being rehearsed. The rehearsal puts its illustrative script in
   `m.demoPlays`, and this is the only place the interpreter looks it up. */
function playById(m, id) {
  return m && m.demoPlays ? m.demoPlays[id] : undefined;
}


/* The agent playing a given bib on the home side, or null. */
function homeAgentAt(m, pos) {
  return m.home.find((a) => a.pos === pos) || null;
}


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


/* TIMING. Eight ticks is 0.8s, which is most of a lead: a drilled cutter goes
   when the decoy has committed, a raw one goes when she has seen it happen and
   arrives after the ball. */
const TIMING_CUE_LAG = 8;


/* PLACEMENT. How far a raw girl's aim falls short of the spot at the bottom of
   the range, in metres. */
const PLACEMENT_SLACK = 1.8;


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



export {
  baseTarget, resolvePoint, setPlayReceiver, setPlayTarget, markerFor,
};
