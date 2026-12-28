/* WHAT A GIRL BRINGS TO THE COURT, and which possessions are worth watching.

   This file was the possession engine the game launched with. The pass chain
   (chain.js, through chain-live.js) replaced it as the default on 12 Dec 2026,
   and the old engine was taken out on 28 Dec 2026; git history has it. What is
   left is what the pass chain reads: how well a bib suits her, her temperament,
   her trust in the coach, the pictures a defence shows, the shock of a change
   of plan, and how notable a possession is. */
import { suitability, bibEnthusiasm } from './content.js';

export const QUARTERS = 4;
/* Possessions per quarter, per side, where a match is counted in possessions
   and not by the clock. */
export const POSSESSIONS_PER_QUARTER = 14;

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
   with a little more confidence (E3) and settles faster after a change of plan
   (E2). Every effect is written as 1 + k(τ − 0.5), so at the starting level, and for
   every AI girl (no trust given), it is exactly nothing. Together they stay
   inside 2% of what she brings (trust plan A3, A4), measured by
   tools/dev-harness/trust-on-court.mjs. */
const TRUST_CONFIDENCE = 0.02;   // E3: 0.99 to 1.01 (0.03 measured over budget)
const TRUST_SETTLES = 0.1;       // E2: a mid-match change's confusion, 1.05 to 0.95 (0.3 measured over budget)
export const trustConfidence = (a) => (a && a.trust != null ? 1 + TRUST_CONFIDENCE * (a.trust - 0.5) : 1);
export const trustSettles = (tau) => (tau != null ? 1 - TRUST_SETTLES * (tau - 0.5) : 1);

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

/* SHOCK. Changing plan during a match adds a spell of confusion that fades
   over the following possessions: worse, and longer, the less the side knows
   the new plan and the stronger its habit. Built by the adapter
   (`changeTactics`) and passed in as { from, amount, span } over the match's
   possession index. */
export function shockAt(shock, g) {
  if (!shock || !(shock.amount > 0) || g < shock.from || g >= shock.from + shock.span) return 0;
  return shock.amount * (1 - (g - shock.from) / shock.span);
}

/* ---- NOTABILITY: WHAT IS WORTH WATCHING --------------------------------- */

/* The court view shows everything that leads to a goal, and enough breakdowns
   to teach the manager why a tactic is failing. Uneventful middles are not
   worth anybody's time.

   Returns 0..1. The caller takes everything above its own threshold, so the
   rule about what is shown lives in one place and can be tuned without
   touching the model. */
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
