/* The notebook's short facts, and its plans (dyslexia log, V29). */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/engine.js';
import { CHECKIN_DB } from '../src/checkin-lines.js';
import { checkIn, replyToCheckIn, wordWithHer } from '../src/checkin.js';
import { addNote, logEntry, pageEntries } from '../src/notebook.js';
import { FACTS, factsAbout, lineTopic } from '../src/note-facts.js';
import { draftOf, fillFromIdeas, ideasOf, quartersOf, setChoice, setDraftCell, startIdeas, toDecide, toggleIdea } from '../src/notebook-plan.js';

const NAMES = { n: 'Mia Okafor', first: 'Mia', pos: 'WD', pref: 'C', gem: 'GD', mate: 'Ruth Penn', rival: 'Jo Bell', captain: 'Amy Lee', mentor: 'Tess Hay',
  mentee: 'Zara Moon', joker: 'Holly Pratt', source: 'Ruth Penn', opp: 'Rivington', us: '40', them: '38', goals: '20', intercepts: '4', q: 'third', from: 'C', to: 'WD', count: '50', age: '24' };
const say = (l) => (l.t || l).replace(/\{(\w+)\}/g, (_, k) => NAMES[k]);
const squad = (seed = 5) => { const L = E.makeLeague(seed); const you = E.playerClub(L); you.morale = {}; for (const p of [...you.team.players, ...you.development || []]) you.morale[p.id] = { value: 70, reasons: [] }; return { L, you }; };
const line = (tag, i = 0) => say(CHECKIN_DB[tag].lines[i]);

test('every check-in line is known, and every state says what to remember, or that there is nothing', () => {
  assert.deepEqual(Object.keys(FACTS).sort(), Object.keys(CHECKIN_DB).sort());
  for (const [tag, e] of Object.entries(CHECKIN_DB)) for (const l of e.lines) assert.equal(lineTopic(say(l))?.tag, tag, say(l));
  assert.equal(lineTopic('something else'), null);
});

test('a hint at something hidden is not explained', () => {
  for (const tag of ['gem', 'potential:late', 'potential:early', 'potential:steep']) assert.equal(FACTS[tag], null);
});

test('a card says what she wants, how she is, and what you said', () => {
  let n = 0;
  const e = (tag, week, you) => ({ n: ++n, seasonNo: 1, week, kind: 'checkin', her: line(tag), you });
  const ctx = { seasonNo: 1, pref: 'C' };
  let f = factsAbout([e('reason:losing', 1), e('reason:outOfPos', 2, 'reassure her')], ctx);
  assert.deepEqual(f.wants, [{ id: 'bib', text: 'to play Centre', week: 2 }]);
  assert.equal(f.lately.text, 'upset about losing');
  assert.equal(f.said.text, 'reassured her about her position');
  /* Asked twice, once on the card; settled, it goes. */
  const two = [e('reason:benched', 3), e('reason:overlooked', 4)];
  assert.equal(factsAbout(two, ctx).wants.length, 1);
  assert.equal(factsAbout([...two, e('promise:kept:MINUTES', 5)], ctx).wants.length, 0);
  /* A place in the team is no longer wanted once she has one. */
  assert.equal(factsAbout([e('reason:waiting', 5)], { ...ctx, inFirstTeam: false }).wants.length, 1);
  assert.equal(factsAbout([e('reason:waiting', 5)], ctx).wants.length, 0);
  /* Last season is not on the card. */
  assert.equal(factsAbout(two, { ...ctx, seasonNo: 2 }).spoken, 0);
});

test('real conversations are summed up without repeating them', () => {
  const { L, you } = squad();
  for (const p of you.team.players) { checkIn(L, you, p); replyToCheckIn(L, you, p, 'straight'); }
  const a = you.team.players[0];
  wordWithHer(L, you, a, 'dropped', 'reassure');
  const pos = E.preferredPos(a) === 'GD' ? 'WD' : 'GD';
  E.positionTalk(L, a.id, pos);
  for (const p of you.team.players) {
    const { pinned, log } = pageEntries(you, p.id);
    const f = factsAbout([...pinned, ...log], { seasonNo: L.seasonNo, pref: E.preferredPos(p) });
    assert.ok(f.spoken);
    for (const x of [...f.wants, f.lately, f.said, f.talk].filter(Boolean)) assert.ok(x.text && x.text.length < 70 && !/[{}]|undefined/.test(x.text), x.text);
    if (p === a) { assert.equal(f.said.text, 'reassured her about her time on court'); assert.match(f.talk.text, /^(Goal|Wing) Defence\. She (agreed|said no|is not sure)$/); }
  }
});

test('one set of ideas: pencilled on a card, ordered on the Team page', () => {
  const { you } = squad();
  const [a, b, c] = you.team.players.map((p) => p.id);
  toggleIdea(you, 'C', a); toggleIdea(you, 'C', b); toggleIdea(you, 'WD', a);
  assert.deepEqual(ideasOf(you).C, [a, b]);
  setChoice(you, 'C', 0, b);
  assert.deepEqual(ideasOf(you).C, [b, a], 'they swap');
  setChoice(you, 'C', 1, c);
  assert.deepEqual(ideasOf(you).C, [b, c], 'she replaces the second choice');
  setChoice(you, 'GK', 1, c);
  assert.deepEqual(ideasOf(you).GK, [c], 'a second choice with no first is the first');
  setChoice(you, 'C', 0, '');
  assert.deepEqual(ideasOf(you).C, [c]);
  const d = toDecide(you);
  assert.deepEqual(d.twice, [{ id: c, at: ['C', 'GK'] }]);
  assert.ok(d.empty.includes('GS') && !d.empty.includes('C') && d.noIdea.includes(b));
  /* Someone who leaves goes from the ideas. */
  you.team.players = you.team.players.filter((p) => p.id !== c);
  assert.deepEqual(ideasOf(you).C, []);
});

test('fill from your team shares out court time, only where she is pencilled in', () => {
  const { you } = squad();
  const ps = you.team.players;
  const avail = Object.fromEntries(ps.map((p) => [p.id, { status: 'fit', condition: 100 }]));
  assert.ok(ps.every((p) => E.isAvailable(avail[p.id])));
  const POS = E.POS_ORDER;
  const ideas = Object.fromEntries(POS.map((pos) => [pos, []]));
  ps.forEach((p, i) => { ideas[POS[i % 7]].push(p.id); ideas[POS[(i + 1) % 7]].push(p.id); });
  const t = Date.now();
  const d = fillFromIdeas(ideas, ps, avail);
  assert.ok(Date.now() - t < 1500);
  const counts = ps.map((p) => quartersOf(d, p.id));
  assert.equal(counts.reduce((x, y) => x + y, 0), 28);
  assert.ok(Math.max(...counts) - Math.min(...counts) <= 1, counts.join(' '));
  for (const q of [1, 2, 3, 4]) {
    assert.equal(new Set(Object.values(d[q])).size, 7);
    for (const pos of POS) assert.ok(ideas[pos].includes(d[q][pos]));
  }
  /* Nobody who is out, and a gap stays a gap. */
  const gk = ideas.GK[0];
  const few = fillFromIdeas({ ...ideas, GK: [gk] }, ps, { ...avail, [gk]: { status: 'out', reason: 'knock' } });
  assert.ok([1, 2, 3, 4].every((q) => !few[q].GK));
});

test('a new team can start from where they see themselves; plans survive a save', () => {
  const { L, you } = squad();
  startIdeas(you, E.preferredPos, () => 0);
  assert.equal(toDecide(you).noIdea.length, 0);
  const [a, b] = you.team.players;
  setDraftCell(you, 1, 'GS', a.id); setDraftCell(you, 1, 'GA', b.id); setDraftCell(you, 1, 'GA', a.id);
  assert.equal(draftOf(you)[1].GS, b.id, 'two in one quarter swap');
  addNote(L, you, a.id, 'x'); logEntry(L, you, a.id, { kind: 'squad', text: 'y' });
  const club = E.unsealSave(E.sealSave({ league: L })).league.clubs.find((c) => c.id === you.id);
  assert.deepEqual(club.notebook.ideas, you.notebook.ideas);
  assert.deepEqual(club.notebook.draft, you.notebook.draft);
});
