/* The manager's notebook (trust plan, phase 4): what was said and when, the
   manager's own notes, pins. Nothing in it comes from hidden data. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/engine.js';
import { checkIn, replyToCheckIn, wordWithHer } from '../src/checkin.js';
import {
  pageEntries, allEntries, pinnedLine, addNote, togglePin, removeNote, setPageText, setClubText, logEntry, notebookOf,
  NOTEBOOK_TEXT_MAX, NOTE_LINE_MAX,
} from '../src/notebook.js';

function squad(seed = 5) {
  const L = E.makeLeague(seed);
  const you = E.playerClub(L);
  you.morale = {};
  for (const p of [...you.team.players, ...(you.development || [])]) you.morale[p.id] = { value: 70, reasons: [] };
  return { L, you };
}

/* A busy fortnight: check-ins and replies, a word with her, a stand-down, a
   talk, a promotion, a pinned note. */
function busy() {
  const { L, you } = squad();
  const [a, b, c] = you.team.players;
  L.week = 1;
  for (const p of [a, b, c]) { checkIn(L, you, p); replyToCheckIn(L, you, p, 'reassure'); }
  assert.ok(E.standDown(L, c.id).ok);
  wordWithHer(L, you, c, 'stoodDown', 'straight');
  const other = E.preferredPos(b) === 'GD' ? 'WD' : 'GD';
  E.positionTalk(L, b.id, other);
  assert.ok(E.promote(L, c.id).ok);
  addNote(L, you, a.id, "Told her she'd start against Rivington");
  setPageText(you, a.id, 'Wants to try C one day.');
  setClubText(you, 'Work on centre passes.');
  return { L, you, a, b, c };
}

test('a check-in is written down word for word, then your reply and her reaction', () => {
  const { L, you } = squad();
  const p = you.team.players[0];
  const said = checkIn(L, you, p);
  let page = pageEntries(you, p.id);
  assert.equal(page.log.length, 1);
  assert.equal(page.log[0].kind, 'checkin');
  assert.equal(page.log[0].her, said.text);
  assert.equal(page.log[0].you, undefined);
  const r = replyToCheckIn(L, you, p, 'joke');
  page = pageEntries(you, p.id);
  assert.equal(page.log[0].you, 'have a laugh');
  assert.equal(page.log[0].reaction, r.text);
  assert.equal(page.log[0].outcome, r.outcome);
  /* Asking again the same week adds nothing. */
  checkIn(L, you, p);
  assert.equal(pageEntries(you, p.id).log.length, 1);
});

test('words, squad moves, talks and notes all go on her page', () => {
  const { you, a, b, c } = busy();
  const kinds = (p) => pageEntries(you, p.id).log.map((e) => e.kind).sort();
  assert.deepEqual(kinds(c), ['checkin', 'squad', 'squad', 'word']);
  assert.ok(kinds(b).includes('talk'));
  assert.equal(pageEntries(you, a.id).pinned[0].text, "Told her she'd start against Rivington");
  assert.equal(pinnedLine(you, a.id), "Told her she'd start against Rivington");
  const word = pageEntries(you, c.id).log.find((e) => e.kind === 'word');
  assert.equal(word.you, 'be straight with her');
  assert.ok(word.reaction);
});

test('nothing in the notebook comes from a sealed key, so a save leaves it readable', () => {
  const { L, you } = busy();
  const nb = JSON.parse(JSON.stringify(notebookOf(you)));
  const sealed = E.sealSave({ league: L });
  const club = sealed.league.clubs.find((c) => c.id === you.id);
  assert.deepEqual(club.notebook, nb, 'sealing changes nothing in it');
  /* And it holds words, never the numbers or names of the hidden system. */
  const json = JSON.stringify(nb);
  for (const word of ['trust', 'expect', 'patience', 'strength', 'progress', 'promise', 'tau', 'hidden', 'temperament']) {
    assert.ok(!json.toLowerCase().includes(`"${word}`), word);
  }
  const allowed = new Set(['club', 'pages', 'next', 'text', 'log', 'n', 'seasonNo', 'week', 'kind', 'her', 'you', 'reaction', 'outcome', 'pinned']);
  const walk = (x) => {
    if (!x || typeof x !== 'object') return;
    for (const [k, v] of Object.entries(x)) {
      if (!/^p?\d+$|^[a-z]+\d+$/i.test(k) && !Array.isArray(x)) assert.ok(allowed.has(k) || k in nb.pages, `key ${k}`);
      walk(v);
    }
  };
  walk(nb);
});

test('the automatic log keeps three seasons; notes and pins are kept for good', () => {
  const { L, you } = squad();
  const p = you.team.players[0];
  logEntry(L, you, p.id, { kind: 'squad', text: 'old news' });
  const pinned = logEntry(L, you, p.id, { kind: 'squad', text: 'pinned news' });
  togglePin(you, p.id, pinned.n);
  addNote(L, you, p.id, 'a note', false);
  L.seasonNo += 3;
  logEntry(L, you, p.id, { kind: 'squad', text: 'new news' });
  const texts = [...pageEntries(you, p.id).pinned, ...pageEntries(you, p.id).log].map((e) => e.text).sort();
  assert.deepEqual(texts, ['a note', 'new news', 'pinned news']);
});

test('free text and notes have limits; only your own notes can be deleted', () => {
  const { L, you } = squad();
  const p = you.team.players[0];
  setPageText(you, p.id, 'x'.repeat(NOTEBOOK_TEXT_MAX + 50));
  assert.equal(pageEntries(you, p.id).text.length, NOTEBOOK_TEXT_MAX);
  const n = addNote(L, you, p.id, 'y'.repeat(NOTE_LINE_MAX + 10));
  assert.equal(n.text.length, NOTE_LINE_MAX);
  assert.equal(addNote(L, you, p.id, '   '), null);
  const auto = logEntry(L, you, p.id, { kind: 'checkin', her: 'hello' });
  removeNote(you, p.id, auto.n);
  removeNote(you, p.id, n.n);
  const left = [...pageEntries(you, p.id).pinned, ...pageEntries(you, p.id).log].map((e) => e.n);
  assert.deepEqual(left, [auto.n]);
  /* Unknown kinds and stray fields are not written. */
  assert.equal(logEntry(L, you, p.id, { kind: 'trust', text: 'no' }), null);
  const e = logEntry(L, you, p.id, { kind: 'squad', text: 'ok', trustRecord: 0.3 });
  assert.equal(e.trustRecord, undefined);
});

test('the notebook survives a save', () => {
  const { L, you, a } = busy();
  const back = E.unsealSave(E.sealSave({ league: L }));
  const club = back.league.clubs.find((c) => c.id === you.id);
  assert.equal(club.notebook.club.text, 'Work on centre passes.');
  assert.equal(club.notebook.pages[a.id].text, 'Wants to try C one day.');
});

test('the one notebook: every girl\'s entries and the club\'s own lines in one list, newest first', () => {
  const { L, you, a, b, c } = busy();
  const club = addNote(L, you, null, 'Book the sports hall for half term');
  assert.ok(club && club.pinned, 'a line about the club is pinned');
  const all = allEntries(you);
  const ids = new Set([...all.pinned, ...all.log].map((r) => r.playerId));
  for (const id of [a.id, b.id, c.id, null]) assert.ok(ids.has(id), `entries about ${id ?? 'the club'} are in it`);
  for (const list of [all.pinned, all.log]) {
    for (let i = 1; i < list.length; i++) assert.ok(list[i - 1].e.n > list[i].e.n, 'newest first');
  }
  assert.equal(all.pinned[0].playerId, null, 'the newest pin, the club line, comes first');
  assert.deepEqual(all.pageTexts, [{ playerId: a.id, text: 'Wants to try C one day.' }]);
  const onlyA = allEntries(you, a.id);
  assert.ok([...onlyA.pinned, ...onlyA.log].every((r) => r.playerId === a.id), 'Show can narrow it to one girl');
  const onlyClub = allEntries(you, 'club');
  assert.deepEqual([...onlyClub.pinned, ...onlyClub.log].map((r) => r.e.text), ['Book the sports hall for half term']);
  assert.equal(togglePin(you, null, club.n), false, 'a club line can be unpinned');
  removeNote(you, null, club.n);
  assert.equal(allEntries(you, 'club').log.length, 0, 'and deleted');
});
