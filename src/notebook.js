/* ============================================================
   THE MANAGER'S NOTEBOOK (trust plan, phase 4)

   A memory aid. It records what a real coach would remember: what was said,
   by whom, and when. It never records what she made of it beyond her own
   words, and never anything the manager has not already seen on screen: no
   trust, no expectations, no numbers from the trust plan.

     club.notebook = {
       club: { text, log: [entry] },           general notes: free text, and
                                               lines about no one player
       pages: { [playerId]: { text, log: [entry] } },

   The manager sees one notebook (the Notebook tab): every page's entries in
   one list, newest first, each marked with the girl it is about. Pages are
   only how the entries are filed, so a girl's own lines can still be found
   (the check-in shows her latest pinned line).
       next,                                   the next entry id
     }
     entry = { n, seasonNo, week, kind, her?, you?, reaction?, outcome?,
               text?, pinned? }

   kind: 'checkin' (her line, then your reply and her reaction), 'word' (a
   word with her at a hard moment), 'talk' (a position talk and its answer),
   'role' (captain, mentor), 'squad' (stood down, brought up), 'note' (a line
   the manager wrote and can pin).

   The automatic log keeps the last three seasons; free text, notes the
   manager wrote and anything pinned are kept for good. Not sealed in saves:
   it only holds what the manager can see. None of its keys may be a sealed
   key name (career.js, SEALED_KEYS), or a save would scramble it; the tests
   check.

   Pure functions on the club object. No imports, so career.js and
   checkin.js can both write to it.
   ============================================================ */

export const NOTEBOOK_TEXT_MAX = 2000;
export const NOTE_LINE_MAX = 140;
const LOG_SEASONS = 3;

export function notebookOf(club) {
  if (!club.notebook) club.notebook = { club: { text: '' }, pages: {}, next: 1 };
  const nb = club.notebook;
  if (!nb.club) nb.club = { text: '' };
  if (!nb.club.log) nb.club.log = [];
  if (!nb.pages) nb.pages = {};
  if (!nb.next) nb.next = 1;
  return nb;
}

export function pageOf(club, playerId) {
  const nb = notebookOf(club);
  return nb.pages[playerId] || (nb.pages[playerId] = { text: '', log: [] });
}

/* Only plain words go in: anything else is dropped. */
const clip = (s, max) => (typeof s === 'string' ? s.slice(0, max) : undefined);
const ENTRY_KEYS = ['kind', 'her', 'you', 'reaction', 'outcome', 'text'];
const KINDS = new Set(['checkin', 'word', 'talk', 'role', 'squad', 'note']);
const OUTCOMES = new Set(['good', 'ok', 'bad']);

/* Add an entry to her page. Returns it. */
export function logEntry(league, club, playerId, fields) {
  if (!club || !playerId || !fields || !KINDS.has(fields.kind)) return null;
  const nb = notebookOf(club);
  const page = pageOf(club, playerId);
  const e = { n: nb.next++, seasonNo: league.seasonNo, week: league.week };
  for (const k of ENTRY_KEYS) {
    const v = k === 'kind' ? fields.kind : k === 'outcome' ? (OUTCOMES.has(fields.outcome) ? fields.outcome : undefined) : clip(fields[k], 600);
    if (v !== undefined && v !== '') e[k] = v;
  }
  page.log.push(e);
  prunePage(league, page);
  return e;
}

/* The latest automatic entry of a kind this week, to add your reply to it. */
export function latestEntry(league, club, playerId, kind) {
  const page = club.notebook && club.notebook.pages[playerId];
  if (!page) return null;
  for (let i = page.log.length - 1; i >= 0; i--) {
    const e = page.log[i];
    if (e.kind === kind && e.seasonNo === league.seasonNo && e.week === league.week) return e;
  }
  return null;
}

/* Fill in what you said and how she took it, as the screen showed it. */
export function addReply(entry, you, reaction, outcome) {
  if (!entry) return;
  entry.you = clip(you, 200);
  entry.reaction = clip(reaction, 600);
  if (OUTCOMES.has(outcome)) entry.outcome = outcome;
}

function prunePage(league, page) {
  page.log = page.log.filter((e) => e.pinned || e.kind === 'note' || league.seasonNo - e.seasonNo < LOG_SEASONS);
}

export function setPageText(club, playerId, text) {
  pageOf(club, playerId).text = clip(String(text ?? ''), NOTEBOOK_TEXT_MAX);
}

export function setClubText(club, text) {
  notebookOf(club).club.text = clip(String(text ?? ''), NOTEBOOK_TEXT_MAX);
}

/* A line of your own on her page ("told her she'd start against
   Rivington"), pinned straight away unless you say not to. */
export function addNote(league, club, playerId, text, pinned = true) {
  const t = clip(String(text ?? '').trim(), NOTE_LINE_MAX);
  if (!t) return null;
  const e = playerId ? logEntry(league, club, playerId, { kind: 'note', text: t }) : clubNote(league, club, t);
  if (e && pinned) e.pinned = true;
  return e;
}

/* A line about the club as a whole (no player). Kept for good, like any
   note the manager wrote. */
function clubNote(league, club, text) {
  const nb = notebookOf(club);
  const e = { n: nb.next++, seasonNo: league.seasonNo, week: league.week, kind: 'note', text };
  nb.club.log.push(e);
  return e;
}

/* The page an entry is filed on: a girl's, or the club's when playerId is
   empty. */
function logOf(club, playerId) {
  if (!club.notebook) return null;
  return playerId ? club.notebook.pages[playerId] : notebookOf(club).club;
}

export function togglePin(club, playerId, n) {
  const page = logOf(club, playerId);
  const e = page && page.log.find((x) => x.n === n);
  if (!e) return false;
  if (e.pinned) delete e.pinned; else e.pinned = true;
  return !!e.pinned;
}

export function removeNote(club, playerId, n) {
  const page = logOf(club, playerId);
  if (!page) return;
  page.log = page.log.filter((e) => !(e.n === n && e.kind === 'note'));
}

/* Her page for showing: pinned first (newest first), then the rest, newest
   first. */
export function pageEntries(club, playerId) {
  const page = club.notebook && club.notebook.pages[playerId];
  if (!page) return { text: '', pinned: [], log: [] };
  const newest = [...page.log].sort((a, b) => b.n - a.n);
  return { text: page.text || '', pinned: newest.filter((e) => e.pinned), log: newest.filter((e) => !e.pinned) };
}

/* One line for the check-in panel: her latest pinned entry, in words. */
export function pinnedLine(club, playerId) {
  const { pinned } = pageEntries(club, playerId);
  return pinned.length ? entrySummary(pinned[0]) : null;
}

/* An entry in one line of plain words: what was said or done. */
export function entrySummary(e) {
  if (e.kind === 'note' || e.kind === 'talk' || e.kind === 'role' || e.kind === 'squad') return e.text || '';
  if (e.kind === 'word') return [e.text, e.you ? `You: ${e.you}.` : ''].filter(Boolean).join(' ');
  return [e.her, e.you ? `You: ${e.you}.` : ''].filter(Boolean).join(' ');
}

/* The whole notebook in one list: every girl's entries and the club's own
   lines, each with the id of the girl it is about (null for the club).
   Pinned first, then the rest, newest first. `only` keeps one girl's (or,
   with 'club', the club's own lines). Also the longer notes written on
   girls' pages, for the notebook to show beside the club's. */
export function allEntries(club, only = null) {
  const nb = club.notebook;
  if (!nb) return { pinned: [], log: [], pageTexts: [] };
  const rows = [];
  const pageTexts = [];
  if (!only || only === 'club') for (const e of (nb.club && nb.club.log) || []) rows.push({ e, playerId: null });
  for (const [id, page] of Object.entries(nb.pages || {})) {
    if (only && only !== id) continue;
    for (const e of page.log || []) rows.push({ e, playerId: id });
    if (page.text) pageTexts.push({ playerId: id, text: page.text });
  }
  rows.sort((a, b) => b.e.n - a.e.n);
  return { pinned: rows.filter((r) => r.e.pinned), log: rows.filter((r) => !r.e.pinned), pageTexts };
}
