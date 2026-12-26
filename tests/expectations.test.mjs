/* Trust, phase 3 (docs/trust-plan.html): expectations. What a reply leaves
   her expecting, how it is settled, what it does to trust, a word with her
   at the hard moments, and how she lets the manager know. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/engine.js';
import { checkIn, checkInStates, replyToCheckIn, wordWithHer } from '../src/checkin.js';

function squad(seed = 5) {
  const L = E.makeLeague(seed);
  const you = E.playerClub(L);
  you.morale = {};
  for (const p of [...you.team.players, ...(you.development || [])]) you.morale[p.id] = { value: 70, reasons: [] };
  L.trustLogOn = true;
  L.trustLog = [];
  return { L, you };
}

/* A plain girl: no personality that scales results, a child, slow to see
   things for herself (so poor form does not excuse a drop outright). */
function plain(you, i = 0) {
  const kids = you.team.players.filter((p) => (p.age ?? 12) < 18 && E.insightOf(p) < 1.25);
  const p = kids[i];
  p.hidden = p.hidden || {};
  p.hidden.temperament = 'battler';
  E.outlookOf(p).drive = 'steady';
  return p;
}

/* Say she raised `tag` at this week's check-in, then answer it. */
function answer(L, you, p, tag, replyId) {
  checkIn(L, you, p);
  you.morale[p.id].checkIn.tag = tag;
  return replyToCheckIn(L, you, p, replyId);
}

const kinds = (you, p) => E.expectationsOf(you, p).map((e) => e.kind).sort();
const record = (you, p) => you.morale[p.id].trustRecord || 0;
const week = (o = {}) => ({ available: true, quarters: 0, positions: {}, inFirst: true, together: false, lastWeek: false, seasonNo: 1, ...o });
const events = (L, id) => L.trustLog.filter((e) => e.id === id).map((e) => e.event);

test('reassured about her place, then stood down: the promise is broken at once', () => {
  const { L, you } = squad();
  const p = plain(you);
  L.week = 1;                                     // a registration window
  const r = answer(L, you, p, 'reason:benched', 'reassure');
  assert.equal(r.outcome, 'good');
  assert.deepEqual(kinds(you, p), ['MINUTES', 'PLACE']);
  const before = record(you, p);
  assert.ok(E.standDown(L, p.id).ok);
  assert.ok(record(you, p) < before, 'trust falls');
  assert.ok(events(L, p.id).includes('broken'));
  assert.deepEqual(kinds(you, p), ['MINUTES'], 'the place is settled; minutes stay open');
  /* She tells you about it at the next check-in. */
  L.week = 2;
  assert.ok(checkInStates(L, you, p).includes('promise:broken:PLACE'));
});

test('agreed to try GD and never played there: back to her old bib, and less trust', () => {
  const { L, you } = squad();
  const p = plain(you);
  const old = E.preferredPos(p);
  const pos = old === 'GD' ? 'WD' : 'GD';
  p.prefPos = pos;
  E.createExpectation(L, you, p, 'TRIAL', { pos, from: old, prevPref: null, source: 'talk' });
  const mood = you.morale[p.id].value;
  for (let w = 0; w < 10 && E.expectationsOf(you, p).length; w++) {
    E.settleExpectations(L, you, p, week({ quarters: 4, positions: { [old]: 4 } }));
  }
  assert.equal(E.expectationsOf(you, p).length, 0);
  assert.equal(E.preferredPos(p), old, 'she thinks of herself as her old bib again');
  assert.ok(record(you, p) < 0);
  assert.equal(you.morale[p.id].value, mood - 4);
  assert.ok(events(L, p.id).includes('missed'));
});

test('challenged, then picked for two quarters: noticed, and trust rises', () => {
  const { L, you } = squad();
  const p = plain(you);
  p.hidden.temperament = 'battler';
  E.outlookOf(p).drive = 'ambitious';
  const r = answer(L, you, p, 'reason:stalled', 'challenge');
  assert.equal(r.outcome, 'good');
  assert.deepEqual(kinds(you, p), ['NOTICED']);
  const before = record(you, p);
  E.settleExpectations(L, you, p, week({ quarters: 2, positions: { [p.pos]: 2 } }));
  assert.deepEqual(kinds(you, p), []);
  assert.ok(record(you, p) > before);
  assert.deepEqual(you.morale[p.id].promiseNews.map((n) => `${n.result}:${n.kind}`), ['kept:NOTICED']);
});

test('reassuring a girl who misses her best friend: both girls expect it, at half strength', () => {
  const { L, you } = squad();
  const all = [...you.team.players, ...(you.development || [])];
  let p = null;
  for (const x of you.team.players) { const ms = E.mateStatus(you, x); if (ms) { p = x; break; } }
  assert.ok(p, 'someone has a best friend');
  L.week = 1;
  const mate = E.mateStatus(you, p).mate;
  if (E.mateStatus(you, p).together) {
    const first = you.team.players.some((x) => x.id === mate.id);
    if (first) assert.ok(E.standDown(L, mate.id).ok); else assert.ok(E.promote(L, mate.id).ok);
  }
  assert.equal(E.mateStatus(you, p).together, false);
  you.morale[p.id].value = 40;
  const r = answer(L, you, p, 'friend:apart', 'reassure');
  assert.equal(r.outcome, 'good');
  const mine = E.expectationsOf(you, p).find((e) => e.kind === 'TOGETHER');
  const hers = E.expectationsOf(you, mate).find((e) => e.kind === 'TOGETHER');
  assert.ok(mine && hers, 'both expect it');
  assert.equal(mine.strength, 0.5);
  assert.equal(hers.strength, 0.5);
  assert.equal(mine.friendId, mate.id);
  assert.equal(hers.friendId, p.id);
  assert.ok(all.length);
});

test('weeks she is injured or away add to the window', () => {
  const { L, you } = squad();
  const p = plain(you);
  const e = E.createExpectation(L, you, p, 'CHANCE');
  const w = e.weeksLeft;
  E.settleExpectations(L, you, p, week({ available: false }));
  E.settleExpectations(L, you, p, week({ available: false }));
  assert.equal(e.weeksLeft, w);
  E.settleExpectations(L, you, p, week({ quarters: 1 }));
  assert.equal(e.weeksLeft, w - 1);
});

test('three at most: a fourth replaces the oldest; the same kind again renews it', () => {
  const { L, you } = squad();
  const p = plain(you);
  E.createExpectation(L, you, p, 'MINUTES');
  E.createExpectation(L, you, p, 'NOTICED');
  E.createExpectation(L, you, p, 'CHANCE');
  E.createExpectation(L, you, p, 'NOTICED');
  assert.equal(E.expectationsOf(you, p).length, 3, 'renewed, not stacked');
  E.createExpectation(L, you, p, 'BIB');
  assert.deepEqual(kinds(you, p), ['BIB', 'CHANCE', 'NOTICED']);
  assert.ok(events(L, p.id).includes('replaced'));
});

test('dropping a girl in poor form costs a miss, not a break', () => {
  const run = (form) => {
    const { L, you } = squad();
    const p = plain(you);
    L.week = 1;
    E.createExpectation(L, you, p, 'PLACE');
    you.morale[p.id].form = form;
    assert.ok(E.standDown(L, p.id).ok);
    return { L, p, rec: record(you, p) };
  };
  const poor = run(0.2);
  const fine = run(0.8);
  assert.ok(events(poor.L, poor.p.id).includes('missed'));
  assert.ok(events(fine.L, fine.p.id).includes('broken'));
  assert.ok(poor.rec > fine.rec, 'a miss costs less');
});

test('a promise made in the last week of a season survives the break', () => {
  const { L, you } = squad();
  const p = plain(you);
  L.week = L.fixtures.length;
  const e = E.createExpectation(L, you, p, 'MINUTES');
  const w = e.weeksLeft;
  L.seasonNo += 1;
  L.week = 1;
  assert.equal(E.expectationsOf(you, p).length, 1, 'nothing settles at the break');
  E.settleExpectations(L, you, p, week({ seasonNo: L.seasonNo, quarters: 1 }));
  assert.equal(e.weeksLeft, w - 1);
});

test('a crowded bench weakens a promise of minutes; a new bib cancels the old one', () => {
  const { L, you } = squad();
  const [a, b, c] = you.team.players;
  assert.equal(E.createExpectation(L, you, a, 'MINUTES').strength, 1);
  assert.equal(E.createExpectation(L, you, b, 'MINUTES').strength, 0.667);
  assert.equal(E.createExpectation(L, you, c, 'MINUTES').strength, 0.5);
  E.createExpectation(L, you, a, 'BIB');
  E.createExpectation(L, you, a, 'TRIAL', { pos: 'GD', prevPref: null });
  assert.deepEqual(kinds(you, a), ['MINUTES', 'TRIAL']);
  assert.ok(events(L, a.id).includes('cancelled'));
});

test('being straight about the same thing takes the promise back, for a quarter of the cost', () => {
  const { L, you } = squad();
  const p = plain(you);
  answer(L, you, p, 'reason:benched', 'reassure');
  assert.deepEqual(kinds(you, p), ['MINUTES', 'PLACE']);
  L.week += 1;
  const before = record(you, p);
  answer(L, you, p, 'reason:benched', 'straight');
  assert.deepEqual(kinds(you, p), []);
  assert.equal(events(L, p.id).filter((e) => e === 'withdrawn').length, 2);
  /* Withdrawing costs a little; being straight with a battler earns a little. */
  assert.ok(Math.abs(record(you, p) - before) < 0.05);
});

test('a kindness she did not expect earns a little, at most once in four weeks', () => {
  const { L, you } = squad();
  const p = plain(you);
  assert.ok(E.surprise(L, you, p, 0.03, 'picked') > 0);
  L.week += 2;
  assert.equal(E.surprise(L, you, p, 0.03, 'picked'), 0);
  L.week += 2;
  assert.ok(E.surprise(L, you, p, 0.03, 'picked') > 0);
  assert.ok(checkInStates(L, you, p).includes('surprise'));
});

test('what she says about it is said once, then cleared', () => {
  const { L, you } = squad();
  const p = plain(you);
  you.morale[p.id].promiseNews = [{ kind: 'CHANCE', result: 'kept', seasonNo: L.seasonNo, week: L.week }];
  let said = false;
  /* Each week she may raise something else; once she raises it, it is gone. */
  for (let w = 0; w < 3 && !said; w++) {
    const r = checkIn(L, you, p);
    said = you.morale[p.id].checkIn.tag === 'promise:kept:CHANCE';
    if (said) assert.match(r.text, new RegExp(p.name));
    else L.week += 1;
  }
  assert.ok(said, 'she raises it within a few weeks');
  assert.equal(you.morale[p.id].promiseNews.length, 0);
  /* Older than three weeks, she has let it go. */
  you.morale[p.id].promiseNews = [{ kind: 'CHANCE', result: 'kept', seasonNo: L.seasonNo, week: L.week - 4 }];
  assert.ok(!checkInStates(L, you, p).includes('promise:kept:CHANCE'));
});

test('a word with her when standing her down: straight cushions it; reassure promises a way back', () => {
  const make = (reply) => {
    const { L, you } = squad();
    const p = plain(you);
    L.week = 1;
    E.createExpectation(L, you, p, 'PLACE');
    const before = record(you, p);
    assert.ok(E.standDown(L, p.id).ok);
    const cost = record(you, p) - before;
    const r = wordWithHer(L, you, p, 'stoodDown', reply);
    assert.ok(r.ok);
    return { L, you, p, cost, before, r };
  };
  const straight = make('straight');
  const m = straight.you.morale[straight.p.id];
  assert.equal(m.stoodDownSoft, 1);
  assert.ok(straight.L.trustLog.some((e) => e.event === 'cushion'));
  assert.ok(record(straight.you, straight.p) - straight.before > straight.cost, 'half the cost back');
  const kind = make('reassure');
  assert.notEqual(kind.r.outcome, 'bad');
  const e = E.expectationsOf(kind.you, kind.p).find((x) => x.kind === 'CHANCE');
  assert.ok(e, 'a way back');
  assert.equal(e.window, null, 'until the season ends');
  /* One word per moment: asking again gives the same answer. */
  assert.equal(wordWithHer(straight.L, straight.you, straight.p, 'stoodDown', 'joke').repeat, true);
});

test('a word with her counts for pacing, but does not use up her check-in', () => {
  const { L, you } = squad();
  const p = plain(you);
  wordWithHer(L, you, p, 'dropped', 'challenge');
  assert.equal(you.morale[p.id].checkIn, undefined);
  answer(L, you, p, 'mood:happy', 'joke');
  const reply = L.trustLog.filter((e) => e.id === p.id && e.event === 'reply').at(-1);
  assert.ok(reply && reply.delta > 0, 'the joke landed');
  assert.equal(reply.paced, true);
});

test('short of court time: under two quarters a match over three, or no start in four', () => {
  const { L, you } = squad();
  const p = you.team.players[0];
  const play = (quarters, started) => E.noteCourtTime(L, you, p, L.seasonNo, { quarters, started });
  assert.equal(play(4, true), null);
  assert.equal(play(1, false), null);
  assert.equal(play(1, false), null, 'two light matches are not yet three');
  assert.equal(play(0, false), 'fewQuarters');
  E.flagShort(L, you, p, 'fewQuarters');
  assert.equal(you.morale[p.id].hardMoment.moment, 'dropped');
  assert.equal(play(0, false), null, 'not said again straight away');
  const q = you.team.players[1];
  const sub = (quarters, started) => E.noteCourtTime(L, you, q, L.seasonNo, { quarters, started });
  sub(3, false); sub(3, false);
  assert.equal(sub(2, false), null, 'three without a start is not yet four');
  assert.equal(sub(2, false), 'notStarting', 'on every week, but never from the first centre pass');
  const r = you.team.players[2];
  for (let i = 0; i < 4; i++) assert.equal(E.noteCourtTime(L, you, r, L.seasonNo, { quarters: 2, started: i === 1 }), null);
});

test('expectations and what she has to say about them are sealed in a save', () => {
  const { L, you } = squad();
  const p = plain(you);
  E.createExpectation(L, you, p, 'MINUTES');
  you.morale[p.id].promiseNews = [{ kind: 'MINUTES', result: 'waiting', seasonNo: 1, week: 1 }];
  const sealed = E.sealSave({ league: L });
  assert.ok(!JSON.stringify(sealed).includes('"MINUTES"'));
  const back = E.unsealSave(sealed);
  const club = back.league.clubs.find((c) => c.id === you.id);
  assert.equal(club.morale[p.id].expectations[0].kind, 'MINUTES');
});
