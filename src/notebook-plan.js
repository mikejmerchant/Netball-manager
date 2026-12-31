/* ============================================================
   THE NOTEBOOK'S PLANS (dyslexia log, V29). Pure, like notebook.js.

     notebook.ideas = { GS: [playerId, ...], ... }   who could play where,
                      first choice first. One list, read by all three pages.
     notebook.draft = { 1: { GS: playerId, ... }, ... 4 }   the next match,
                      in pencil. It is not the team sheet and not the match
                      plan: Match plan has a button that copies it in.
   ============================================================ */
import { POS_ORDER, emptyLineup, isAvailable } from './engine.js';
import { notebookOf } from './notebook.js';
import { placeInQuarter } from './matchplan.js';

export const QUARTERS = [1, 2, 3, 4];

/* Everyone pencilled in at each position, leaving out anyone who has left. */
export function ideasOf(club) {
  const here = new Set([...club.team.players, ...(club.development || [])].map((p) => p.id));
  const ideas = (club.notebook && club.notebook.ideas) || {};
  return Object.fromEntries(POS_ORDER.map((pos) => [pos, (ideas[pos] || []).filter((id) => here.has(id))]));
}
export const ideasFor = (ideas, id) => POS_ORDER.filter((pos) => ideas[pos].includes(id));
const keep = (club, ideas) => { notebookOf(club).ideas = ideas; };

/* On her card: pencil her in at a position (last in the queue), or rub it out. */
export function toggleIdea(club, pos, id) {
  const ideas = ideasOf(club);
  ideas[pos] = ideas[pos].includes(id) ? ideas[pos].filter((x) => x !== id) : [...ideas[pos], id];
  keep(club, ideas);
}

/* On the Team page: first or second choice (slot 0 or 1). Someone already in
   the other place swaps; an empty id rubs the place out. */
export function setChoice(club, pos, slot, id) {
  const ideas = ideasOf(club);
  const list = [...ideas[pos]];
  if (!id) list.splice(slot, 1);
  else {
    const was = list.indexOf(id);
    const at = Math.min(slot, list.length);
    if (was < 0) list[at] = id;
    else if (at < list.length) [list[was], list[at]] = [list[at], list[was]];
  }
  ideas[pos] = list;
  keep(club, ideas);
}

/* A start for a new team: everyone at the position she sees as her own. */
export function startIdeas(club, posOf, ratingAt) {
  const ideas = Object.fromEntries(POS_ORDER.map((pos) => [pos, club.team.players.filter((p) => posOf(p) === pos)
    .sort((a, b) => ratingAt(b, pos) - ratingAt(a, pos) || a.name.localeCompare(b.name)).map((p) => p.id)]));
  keep(club, ideas);
}

/* What is left to decide about the team. */
export function toDecide(club) {
  const ideas = ideasOf(club);
  return {
    empty: POS_ORDER.filter((pos) => !ideas[pos].length),
    noSecond: POS_ORDER.filter((pos) => ideas[pos].length === 1),
    twice: club.team.players.map((p) => ({ id: p.id, at: POS_ORDER.filter((pos) => ideas[pos][0] === p.id) })).filter((x) => x.at.length > 1),
    noIdea: club.team.players.filter((p) => !ideasFor(ideas, p.id).length).map((p) => p.id),
  };
}

export const draftOf = (club) => (club.notebook && club.notebook.draft) || {};
export const draftEmpty = (draft) => !QUARTERS.some((q) => draft[q] && POS_ORDER.some((pos) => draft[q][pos]));
export function setDraft(club, draft) { notebookOf(club).draft = draft; }
export function setDraftCell(club, q, pos, id) {
  setDraft(club, { ...draftOf(club), [q]: placeInQuarter(draftOf(club)[q], pos, id || null) });
}
export const quartersOf = (draft, id, at = null) => QUARTERS.filter((q) => POS_ORDER.some((pos) => (!at || pos === at) && draft[q] && draft[q][pos] === id)).length;

/* FILL FROM YOUR TEAM. Four quarters from the pencilled ideas, court time
   shared out: whoever has played least so far comes on next, wherever she is
   pencilled in. Between equals, the earlier choice plays, then whoever is on
   already stays. Nobody plays where she has not been pencilled in, so a
   position with nobody free is left empty for the manager to fill. */
const GAP = 1000, SHARE = 20, MOVE = 0.5;
export function fillFromIdeas(ideas, players, avail) {
  const ok = players.filter((p) => avail[p.id] && isAvailable(avail[p.id])).map((p) => p.id);
  const bit = new Map(ok.map((id, i) => [id, 1 << i]));
  const played = new Map(ok.map((id) => [id, 0]));
  const draft = {};
  let before = emptyLineup();
  for (const q of QUARTERS) {
    /* The cheapest seven, position by position, over the sets of players used. */
    let best = new Map([[0, { cost: 0, on: {} }]]);
    for (const pos of POS_ORDER) {
      const next = new Map();
      const offer = (used, cost, on) => { const b = next.get(used); if (!b || cost < b.cost) next.set(used, { cost, on }); };
      for (const [used, { cost, on }] of best) {
        offer(used, cost + GAP, on);
        ideas[pos].forEach((id, rank) => {
          const b = bit.get(id);
          if (!b || used & b) return;
          offer(used | b, cost + SHARE * played.get(id) + rank + (q > 1 && before[pos] !== id ? MOVE : 0), { ...on, [pos]: id });
        });
      }
      best = next;
    }
    const { on } = [...best.values()].reduce((a, b) => (b.cost < a.cost ? b : a));
    draft[q] = { ...emptyLineup(), ...on };
    for (const id of Object.values(on)) played.set(id, played.get(id) + 1);
    before = draft[q];
  }
  return draft;
}
