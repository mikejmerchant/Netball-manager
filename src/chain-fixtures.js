/* Squads for the pass-chain prototype's tools and visualiser: generated
   teams in the shape `resolveChain` and `playMatch` both take. */
import { makeTeam } from './career.js';
import { POS_ORDER, UNDERSTANDING_KEYS, tierFactor } from './content.js';

export const PLAYS = ['split_line', 'overload_double_drive', 'clear_and_drive', 'screen_and_free', 'feed_the_pocket'];

/* Each concept averaged over the bibs that use it, as emulate-match.js does. */
const CONCEPT_UNIT = {
  spacing: ['GS', 'GA', 'WA', 'C'], leadTiming: ['GA', 'WA', 'C'], circleWork: ['GS', 'GA'],
  ballChoice: ['GA', 'WA', 'C'], denyFront: ['GK', 'GD', 'WD'], helpCover: ['GK', 'GD', 'WD', 'C'],
  reboundBox: ['GK', 'GD'],
};

export function sideFrom(team, fatigue = 0.15) {
  const onCourt = {};
  for (const pos of POS_ORDER) onCourt[pos] = { player: team.players.find((p) => p.pos === pos), fatigue };
  const understanding = {};
  for (const k of UNDERSTANDING_KEYS) {
    const bibs = CONCEPT_UNIT[k] || POS_ORDER;
    understanding[k] = bibs.reduce((s, b) => s + tierFactor(onCourt[b].player.understanding[k] ?? 0), 0) / bibs.length;
  }
  return { name: team.name, onCourt, understanding };
}

export const squad = (seed, strength, name = 'Team', fatigue = 0.15) => sideFrom(makeTeam(seed, name, strength, '#000'), fatigue);

export function cfgFor(h, a, opts = {}) {
  const sharp = (v) => Object.fromEntries(PLAYS.map((k) => [k, v]));
  return {
    home: { onCourt: h.onCourt }, away: { onCourt: a.onCourt },
    homeUnderstanding: h.understanding, awayUnderstanding: a.understanding,
    homeRepertoire: opts.homeRep ?? PLAYS, awayRepertoire: opts.awayRep ?? PLAYS,
    homeSharpness: sharp(opts.homeSharp ?? 55), awaySharpness: sharp(opts.awaySharp ?? 55),
    homeFamiliarity: opts.homeFam ?? 0.55, awayFamiliarity: opts.awayFam ?? 0.55,
  };
}
