/* WHO DID WHAT, a quarter at a time: the numbers behind the match bars and the
   match stars. Pure, so it is tested without a screen.

   The match keeps running totals. `markQuarter` notes them at each hooter
   (called by endQuarter in emulate-match.js), and `matchBars` takes the
   differences. The result is plain data, small enough to be kept with the
   week's recap. */

/* `few`: fewer is better. Every count is added up from the players, so a
   team's bar always equals its players' bars. `newer`: not counted in older
   matches, so left out when nobody has any. `partOf`: said inside another row. */
export const MEASURES = [
  { id: 'goals', label: 'Goals', star: 'Goals', best: ['goal', 'goals'], tip: 'Shots that went in.' },
  { id: 'shots', label: 'Shots', tip: 'Every shot taken, in or out.' },
  { id: 'assists', label: 'Goals set up', star: 'Set up', best: ['goal set up', 'goals set up'], tip: 'Passes that led straight to a goal.' },
  { id: 'feeds', label: 'Passes into the circle', star: 'Feeds', best: ['feed', 'feeds'], tip: 'Also called feeds. Passes to a shooter inside the shooting circle.' },
  { id: 'passes', label: 'Passes', star: 'Passes', best: ['pass', 'passes'], tip: 'Passes that a teammate caught.' },
  { id: 'intercepts', label: 'Interceptions', star: 'Intercepts', best: ['interception', 'interceptions'], tip: 'Passes from the other team that she caught or knocked away.' },
  { id: 'forced', label: 'Forced a mistake', star: 'Forced', best: ['mistake forced', 'mistakes forced'], tip: 'The player she was marking threw a bad pass, or held the ball too long.' },
  { id: 'denied', label: 'Denied a pass', star: 'Denied', best: ['pass denied', 'passes denied'], newer: true, tip: 'The passer looked for the player she was marking, saw that she was covered, and passed sideways or back.' },
  { id: 'deniedCircle', label: 'Denied a pass into the circle', partOf: 'denied', newer: true },
  { id: 'rebounds', label: 'Rebounds', star: 'Rebounds', best: ['rebound', 'rebounds'], tip: 'Missed shots that she caught.' },
  { id: 'turnovers', label: 'Lost the ball', few: true, tip: 'Times she lost the ball without a shot.' },
  { id: 'penalties', label: 'Penalties', few: true, tip: 'Penalties given against her: holding the ball too long, stepping, contact and offside.' },
];
export const STAR_MEASURES = MEASURES.filter((x) => x.star);
/* Was this counted in this match? */
export const counted = (bars, x) => !x.newer || SIDES.some((s) => bars.players[s].some((p) => sum(p.by[x.id]) > 0));
const SIDES = ['home', 'away'];

export const sum = (a) => (a || []).reduce((t, v) => t + v, 0);

/* The running totals at a hooter: only what is not nought. */
export function markQuarter(m) {
  const mark = {};
  for (const side of SIDES) {
    mark[side] = {};
    for (const e of Object.values((m.participation && m.participation[side]) || {})) {
      const st = {};
      for (const { id } of MEASURES) if (e.stats[id]) st[id] = e.stats[id];
      mark[side][e.playerId] = st;
    }
  }
  return mark;
}

export const mainPosition = (positions) => Object.keys(positions || {}).sort((a, b) => positions[b] - positions[a])[0] || null;

/* { quarters, players: { home: [{ id, name, pos, quarters, by: { goals: [3, 5] } }], away }, rates } */
export function matchBars(m) {
  const marks = m.quarterMarks || [];
  /* Between quarters the next one gets no shade of its own yet. */
  const now = m.finished || m.awaitingLineup ? marks : [...marks, markQuarter(m)];
  const players = {}, rates = {};
  for (const side of SIDES) {
    const names = new Map((side === 'home' ? m.homeTeam : m.awayTeam).players.map((p) => [p.id, p.name]));
    players[side] = Object.values((m.participation && m.participation[side]) || {}).map((e) => {
      const by = {};
      for (const { id } of MEASURES) {
        if (!e.stats[id]) continue;
        /* A match saved part-way through before quarters were noted has no
           marks: one plain bar. */
        const at = now.length ? now.map((q) => ((q[side] || {})[e.playerId] || {})[id] || 0) : [e.stats[id]];
        by[id] = at.map((v, i) => v - (i ? at[i - 1] : 0));
      }
      const pos = mainPosition(e.positions);
      const { GS = 0, GA = 0 } = e.positions;
      const shotAs = GS || GA ? (GA > GS ? 'GA' : 'GS') : pos;
      return { id: e.playerId, name: names.get(e.playerId) || '—', pos, ...(shotAs !== pos ? { shotAs } : {}), quarters: e.quarters, by };
    });
    const s = (m.stats && m.stats[side]) || {};
    rates[side] = { shots: s.shots || 0, goals: s.goals || 0, cp: s.cp || 0, cpGoals: s.cpGoals || 0 };
  }
  return { quarters: now.length, players, rates };
}

/* A week kept before the bars existed: her numbers and the teams' totals
   are known, but not the quarters, nor who did what for the other team. */
export function barsFromOldRecap(view) {
  if (!view.teams) return null;
  const by = (st) => Object.fromEntries(MEASURES.filter(({ id }) => st && st[id]).map(({ id }) => [id, [st[id]]]));
  const known = ['goals', 'shots', 'intercepts', 'rebounds', 'turnovers', 'penalties'];
  return {
    quarters: 1, old: true,
    players: { home: view.performances.map((c) => ({ id: c.player.id, name: c.player.name, pos: c.pos, quarters: c.quarters, by: by(c.stats) })), away: [] },
    totals: Object.fromEntries([['home', view.teams.us], ['away', view.teams.them]].map(([side, t]) => [side, Object.fromEntries(known.map((k) => [k, [t[k] || 0]]))])),
    rates: { home: view.teams.us, away: view.teams.them },
  };
}

/* One team's count of one thing, by quarter. Null if it was never kept. */
export function teamBy(bars, side, id) {
  if (bars.totals) return bars.totals[side][id] || null;
  const out = Array(Math.max(1, bars.quarters)).fill(0);
  for (const p of bars.players[side]) (p.by[id] || []).forEach((v, i) => { out[i] += v; });
  return out;
}

/* The most by any one player on either team: the end of the scale. */
export const topOf = (bars, id) => Math.max(1, ...SIDES.flatMap((side) => bars.players[side].map((p) => sum(p.by[id]))));

/* Who did it, most first. */
export const whoDid = (bars, side, id) => bars.players[side].filter((p) => sum(p.by[id]) > 0)
  .sort((a, b) => sum(b.by[id]) - sum(a.by[id]) || a.name.localeCompare(b.name));

/* The number she stood out for: the one nearest to the best in the match. */
export function bestNumber(bars, player) {
  let best = null;
  for (const x of STAR_MEASURES) {
    const v = sum(player.by[x.id]);
    const share = v / topOf(bars, x.id);
    if (v && (!best || share > best.share)) best = { share, text: `${v} ${x.best[v === 1 ? 0 : 1]}` };
  }
  return best ? best.text : null;
}
