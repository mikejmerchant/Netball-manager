/* ============================================================
   NETBALL MANAGER — THE COURT
   Measurements and position rules, shared by the court view, the match
   worker and the training-screen rehearsal.

   The court is modelled in metres: 30.5 m long by 15.25 m wide. Origin
   (0, 0) is bottom-left, and the managed side attacks UPWARDS (+y).
   ============================================================ */

import { TACTICS } from './content.js';

const COURT_L = 30.5;   // length (goal to goal)
const COURT_W = 15.25;  // width
const THIRD = COURT_L / 3;
const CIRCLE_R = 4.9;   // shooting circle radius
const TICK = 0.1;       // seconds per tick of the court animation

// Goalposts sit on the goal line, centred
const HOME_POST = { x: COURT_W / 2, y: COURT_L };
const AWAY_POST = { x: COURT_W / 2, y: 0 };

/* ---------- Position rules ----------
   Each position has permitted thirds (for the side attacking +y) and
   whether she may enter each shooting circle.                         */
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

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// Legal y-range for a player. isHome flips the court.
function legalRange(pos, isHome) {
  const { minT, maxT } = POSITIONS[pos];
  if (isHome) return [minT * THIRD, (maxT + 1) * THIRD];
  return [COURT_L - (maxT + 1) * THIRD, COURT_L - minT * THIRD];
}

/* The fatigue above which the court view shows a player as tiring. */
const FATIGUE_CLIFF = 0.65;

const TACTIC_KEYS = Object.keys(TACTICS);

export {
  COURT_L, COURT_W, THIRD, CIRCLE_R, TICK, HOME_POST, AWAY_POST,
  POSITIONS, OPPOSITE, dist, legalRange, FATIGUE_CLIFF, TACTIC_KEYS,
};
