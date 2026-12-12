/* The check-in database and the personality it reveals. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/engine.js';
import { checkIn, checkInStates, ALL_CHECKIN_LINES, replyToCheckIn, replyFit, REPLIES, roleReaction } from '../src/checkin.js';
import { CHECKIN_DB, REPLY_DB, linesOf } from '../src/checkin-lines.js';

function squad(seed = 5) {
  const L = E.makeLeague(seed);
  const you = E.playerClub(L);
  you.morale = {};
  for (const p of you.team.players) you.morale[p.id] = { value: 60, reasons: [] };
  return { L, you };
}

test('every check-in line names her and uses only placeholders its state can fill', () => {
  assert.ok(ALL_CHECKIN_LINES.length >= 600);
  for (const [tag, e] of Object.entries(CHECKIN_DB)) {
    assert.ok(e.group && e.when && e.reveals && e.manage, `${tag} is described`);
    for (const { t, age } of linesOf(e)) {
      assert.ok(t.includes('{n}'), `${tag}: ${t}`);
      for (const ph of t.match(/\{[^}]*\}/g) || []) {
        assert.match(ph, /^\{(n|first|pos|pref|mate|gem|age|opp|us|them|goals|intercepts|q|from|to|count|rival|captain|mentor|mentee|joker|source)\}$/, `${tag}: ${ph}`);
        if (/^\{(rival|captain|mentor|mentee|joker)\}$/.test(ph)) assert.match(tag, /^(rival|captain|captaincy|mentee|mentor|squad|heard:captain):/, `${tag}: ${ph}`);
        if (/^\{(opp|us|them|goals|intercepts|q|from|to|count)\}$/.test(ph)) assert.match(tag, /^(event:|milestone:quarters|squad:)/, `${tag}: ${ph}`);
        if (ph === '{source}') assert.match(tag, /^heard:/, `${tag}: ${ph}`);
        if (ph === '{age}') assert.equal(tag, 'milestone:birthday');
        if (ph === '{q}') assert.match(tag, /^event:(takenOff|cameOn)/);
        if (/^\{(from|to)\}$/.test(ph)) assert.equal(tag, 'event:movedBib');
      }
      if (t.includes('{mate}')) assert.ok(tag.startsWith('friend:') || /^promise:(kept|broken):TOGETHER$/.test(tag), tag);
      if (t.includes('{gem}')) assert.equal(tag, 'gem');
      if (/\{(pos|pref)\}/.test(t)) assert.match(tag, /^(attitude:|reason:outOfPos|arc:(toward|changed):open|promise:(kept|broken):(BIB|TRIAL)$)/);
      if (t.includes('{pos}')) assert.doesNotMatch(tag, /^promise:/);
      assert.ok(age === null || age === 'kid' || age === 'adult');
    }
  }
});

test('asking twice in a week gets the same answer, with no placeholder left in it', () => {
  const { L, you } = squad();
  const p = you.team.players[0];
  const a = checkIn(L, you, p);
  const b = checkIn(L, you, p);
  assert.equal(a.repeat, false);
  assert.equal(b.repeat, true);
  assert.equal(a.text, b.text);
  assert.doesNotMatch(a.text, /\{|\}/);
});

test('a squad checked in with every week rarely hears the same line twice in a season', () => {
  const { L, you } = squad(9);
  let said = 0;
  const heard = new Set();
  let repeats = 0;
  for (let week = 1; week <= 14; week++) {
    L.week = week;
    for (const p of you.team.players) {
      you.morale[p.id].value = 30 + ((week * 7 + said) % 60);
      checkIn(L, you, p);
      const t = you.morale[p.id].checkInSeen.at(-1);
      if (heard.has(t)) repeats++;
      heard.add(t);
      said++;
    }
  }
  assert.ok(repeats / said < 0.08, `${repeats} repeats in ${said}`);
});

test('her personality is among what she might talk about', () => {
  const { L, you } = squad();
  for (const p of you.team.players) {
    const states = checkInStates(L, you, p);
    assert.ok(states.includes(`temperament:${p.hidden.temperament}`), p.name);
  }
});

test('a fierce competitor feels a defeat more than an easygoing girl', () => {
  const { you } = squad();
  const find = (kind) => {
    for (let i = 0; i < 400; i++) {
      const p = { ...you.team.players[0], id: `probe-${kind}-${i}`, hidden: { ...you.team.players[0].hidden, temperament: 'steady' } };
      if (E.competitivenessOf(p) === kind) return p;
    }
    return null;
  };
  const fierce = find('fierce');
  const easy = find('easygoing');
  const after = (p) => E.updateMorale(p, { value: 60, reasons: [] }, { improvements: 1 },
    { quartersPlayed: 4, quartersAvailable: 4, playedPos: null, result: 'loss', rank: 8 }).value;
  assert.ok(after(fierce) < after(easy));
});

test('the same squad session counts up week by week, once per week', () => {
  const L = { seasonNo: 1, week: 1 };
  const club = {};
  assert.equal(E.noteSessionRun(club, L, 'shooting'), 1);
  assert.equal(E.noteSessionRun(club, L, 'shooting'), 1);
  L.week = 2;
  assert.equal(E.noteSessionRun(club, L, 'shooting'), 2);
  L.week = 3;
  assert.equal(E.noteSessionRun(club, L, 'shooting'), 3);
  L.week = 4;
  assert.equal(E.noteSessionRun(club, L, 'passing'), 1);
});

test('an inseparable girl has a best friend, and knows when they are split up', () => {
  const { you } = squad();
  const p = you.team.players.find((x) => E.closenessOf(x) === 'inseparable');
  if (!p) return;
  const ms = E.mateStatus(you, p);
  assert.ok(ms && ms.mate.id !== p.id);
  assert.equal(ms.together, true);
  you.development = [ms.mate];
  you.team.players = you.team.players.filter((x) => x.id !== ms.mate.id);
  const apart = E.mateStatus(you, p);
  assert.equal(apart.together, false);
});


/* ---- answering a check-in ------------------------------------------------ */

test('every reply reaction uses her first name and nothing else', () => {
  for (const r of REPLIES) {
    for (const f of ['comforted', 'patronised', 'polite', 'fired', 'crushed', 'unbothered', 'thinks', 'laughs', 'notNow', 'politeLaugh', 'relieved', 'unheard', 'shrug', 'respected', 'accepted', 'stung', 'unrated']) {
      const e = REPLY_DB[`reply:${r.id}:${f}`];
      if (!e) continue;
      for (const { t } of linesOf(e)) {
        assert.ok(t.includes('{first}'), t);
        assert.deepEqual((t.match(/\{[^}]*\}/g) || []).filter((x) => x !== '{first}'), [], t);
      }
    }
  }
  for (const k of Object.keys(REPLY_DB)) assert.ok(REPLIES.some((r) => k.startsWith(`reply:${r.id}:`)), k);
});

test('each reply suits some girls and not others', () => {
  const base = { band: 'settled', temperament: 'steady', drive: 'steady', compete: 'ordinary', ethic: 'ordinary' };
  const nervyLow = { ...base, band: 'low', temperament: 'nervy' };
  const fierceAmbitious = { ...base, drive: 'ambitious', compete: 'fierce', temperament: 'battler' };
  const social = { ...base, drive: 'social', compete: 'easygoing' };
  assert.equal(replyFit(nervyLow, 'mood:low', 'reassure').outcome, 'good');
  assert.equal(replyFit(nervyLow, 'mood:low', 'challenge').flavour, 'crushed');
  assert.equal(replyFit(fierceAmbitious, 'streak:losing:fierce', 'challenge').flavour, 'fired');
  assert.equal(replyFit(fierceAmbitious, 'mood:happy', 'reassure').flavour, 'patronised');
  assert.equal(replyFit(social, 'mood:settled', 'challenge').flavour, 'unbothered');
  assert.equal(replyFit(social, 'drive:social', 'joke').outcome, 'good');
  assert.equal(replyFit(base, 'reason:benched', 'joke').outcome, 'bad');
  assert.equal(replyFit(base, 'reason:benched', 'leave').flavour, 'unheard');
  assert.equal(replyFit(base, 'temperament:steady', 'leave').flavour, 'relieved');
  assert.equal(replyFit({ ...base, temperament: 'nervy' }, 'variety:restless', 'challenge').outcome, 'bad');
  assert.equal(replyFit(base, 'variety:bored', 'challenge').outcome, 'good');
});

test('one answer per check-in: it moves her mood, and asking again gives the same reaction', () => {
  const { L, you } = squad();
  const p = you.team.players[1];
  assert.equal(replyToCheckIn(L, you, p, 'joke').ok, false);
  checkIn(L, you, p);
  const before = you.morale[p.id].value;
  const a = replyToCheckIn(L, you, p, 'joke');
  assert.equal(a.ok, true);
  assert.doesNotMatch(a.text, /\{|\}/);
  assert.notEqual(you.morale[p.id].value, before);
  const after = you.morale[p.id].value;
  const b = replyToCheckIn(L, you, p, 'challenge');
  assert.equal(b.text, a.text);
  assert.equal(b.repeat, true);
  assert.equal(you.morale[p.id].value, after);
  assert.equal(checkIn(L, you, p).reply.text, a.text);
});

/* ---- what happened on Saturday ------------------------------------------- */

test('the match is remembered: taken off, moved bibs, dropped, milestones', () => {
  const p = { id: 'x1' };
  const lineup = (pos) => ({ [pos]: 'x1' });
  const mor = { prevQuarters: 4 };
  const m = E.noteMatchForCheckIn(mor, p, {
    seasonNo: 1, week: 3, opp: 'Trafford', us: 30, them: 28,
    part: { quarters: 2, stats: { goals: 12, intercepts: 0 } },
    history: [{ q: 1, lineup: lineup('GA') }, { q: 2, lineup: lineup('GS') }, { q: 3, lineup: {} }, { q: 4, lineup: {} }],
    available: true, potm: false, clubQuarters: 51,
  });
  assert.equal(m.takenOffAfter, 2);
  assert.deepEqual(m.bibs, ['GA', 'GS']);
  assert.equal(m.milestone, 50);
  assert.equal(m.dropped, false);
  assert.equal(m.cameOnAt, null);
  const next = E.noteMatchForCheckIn(mor, p, {
    seasonNo: 1, week: 4, opp: 'Sale', us: 10, them: 25, part: null,
    history: [{ q: 1, lineup: {} }, { q: 2, lineup: {} }, { q: 3, lineup: {} }, { q: 4, lineup: {} }],
    available: true, potm: false, clubQuarters: 51,
  });
  assert.equal(next.dropped, true);
  assert.equal(next.milestone, null);
});

test('the week after, she can talk about it, with the real opponent and numbers', () => {
  const { L, you } = squad(3);
  L.week = 4;
  const match = (p) => ({
    seasonNo: L.seasonNo, week: 3, opp: 'Trafford Comets', us: 30, them: 31, quarters: 2,
    goals: 12, intercepts: 0, takenOffAfter: 2, cameOnAt: null, dropped: false, bibs: ['GA', 'GS'],
    potm: false, milestone: null, id: p.id,
  });
  const p = you.team.players.find((x) => E.competitivenessOf(x) !== 'easygoing' && E.outlookOf(x).drive !== 'social');
  you.morale[p.id].lastMatch = match(p);
  const states = checkInStates(L, you, p);
  for (const t of ['event:shooting', 'event:takenOff:minds', 'event:movedBib', 'event:narrowLoss']) assert.ok(states.includes(t), t);

  /* The whole squad had that Saturday: most of what they say is about it,
     with the real opponent, and every placeholder filled. */
  let named = 0;
  for (const q of you.team.players) {
    you.morale[q.id].lastMatch = match(q);
    const res = checkIn(L, you, q);
    assert.doesNotMatch(res.text, /\{|\}/, res.text);
    if (/Trafford Comets/.test(res.text)) named++;
  }
  assert.ok(named >= 4, `${named} of ${you.team.players.length} talked about the match`);

  /* A week later it is old news. */
  L.week = 6;
  assert.ok(!checkInStates(L, you, p).some((t) => t.startsWith('event:')));
});


/* ---- relationships ---------------------------------------------------------- */

/* Two girls of the same bib and level, in an otherwise ordinary squad. */
function rivals() {
  const { L, you } = squad(12);
  const [a, b] = you.team.players.filter((x) => E.competitivenessOf(x) !== 'easygoing');
  const pos = E.preferredPos(a);
  b.prefPos = pos;
  b.attr = { ...a.attr };
  b.hidden = { ...b.hidden, aptitude: { ...a.hidden.aptitude } };
  b.bibQuarters = { ...a.bibQuarters };
  return { L, you, a, b };
}

test('rivals: level ones push each other; the one left out minds', () => {
  const { you, a, b } = rivals();
  assert.equal(E.rivalStatus(you, a).rival.id, b.id);
  assert.equal(E.rivalStatus(you, a).state, 'neck');
  assert.ok(E.relationsTraining(you, a) > 1);
  you.morale[a.id].lastMatch = { quarters: 1 };
  you.morale[b.id].lastMatch = { quarters: 4 };
  assert.equal(E.rivalStatus(you, a).state, 'behind');
  assert.equal(E.rivalStatus(you, b).state, 'ahead');
  const mood = (p) => E.updateMorale(p, { value: 60, reasons: [] }, { improvements: 1 },
    { quartersPlayed: 4, quartersAvailable: 4, playedPos: null, result: 'draw', rank: 8,
      relations: E.relationsFor(you, p, 'draw') }).value;
  assert.ok(mood(a) < mood(b));
});

test('a captain who suits it is happier than one who does not, and the squad feels it', () => {
  const { L, you } = squad(4);
  const [p, q] = you.team.players;
  p.hidden = { ...p.hidden, temperament: 'leader' };
  q.hidden = { ...q.hidden, temperament: 'nervy' };
  const week = (who) => E.updateMorale(who, { value: 60, reasons: [] }, { improvements: 1 },
    { quartersPlayed: 4, quartersAvailable: 4, playedPos: null, result: 'draw', rank: 8,
      relations: E.relationsFor(you, who, 'draw') }).value;
  const other = you.team.players[2];
  assert.equal(E.setCaptain(L, p.id).mood, 'proud');
  const leaderSelf = week(p);
  const underLeader = week(other);
  const r = E.setCaptain(L, q.id);
  assert.equal(r.mood, 'daunted');
  assert.ok(you.morale[p.id].formerCaptain);
  assert.ok(week(q) < leaderSelf);
  assert.ok(week(other) < underLeader);
  assert.ok(checkInStates(L, you, q).includes('captain:burden'));
  assert.ok(checkInStates(L, you, other).includes('captaincy:poor'));
  assert.ok(checkInStates(L, you, p).includes('captain:stripped'));
  assert.equal(E.setCaptain(L, 'nobody').ok, false);
  assert.match(roleReaction(L, you, q, 'captain', 'daunted'), new RegExp(q.name.split(' ')[0]));
});

test('a good mentor helps her learn; one mentee each; they cannot mentor each other', () => {
  const { L, you } = squad(6);
  const [m, n, o] = you.team.players;
  m.hidden = { ...m.hidden, temperament: 'leader' };
  assert.equal(E.setMentor(L, n.id, m.id).ok, true);
  assert.equal(E.mentorOf(you, n).mentor.id, m.id);
  assert.equal(E.menteeOf(you, m).id, n.id);
  assert.ok(E.relationsTraining(you, n) > 1.1);
  assert.equal(E.setMentor(L, o.id, m.id).ok, false);
  assert.equal(E.setMentor(L, m.id, n.id).ok, false);
  assert.ok(checkInStates(L, you, n).includes('mentee:good'));
  assert.ok(checkInStates(L, you, m).some((t) => t.startsWith('mentor:')));
  E.setMentor(L, n.id, null);
  assert.equal(E.mentorOf(you, n), null);
});

test('jokers soften a defeat; too many fierce girls bicker unless a leader is in the team', () => {
  const { you } = squad(8);
  for (const p of you.team.players) p.hidden = { ...p.hidden, temperament: 'steady' };
  /* Set the make-up by giving four girls ids the hash makes fierce. */
  let k = 0;
  for (const p of you.team.players.slice(0, 4)) {
    while (E.competitivenessOf({ id: `f${k}` }) !== 'fierce') k++;
    p.id = `f${k++}`;
  }
  const mix = E.squadMix(you, 'loss');
  assert.equal(mix.bickering, true);
  assert.equal(E.squadMix(you, 'win').bickering, false);
  /* A leader calms them whether or not she wears the armband. */
  you.team.players[5].hidden = { ...you.team.players[5].hidden, temperament: 'leader' };
  assert.equal(you.captainId || null, null);
  assert.equal(E.squadMix(you, 'loss').bickering, false);
  you.captainId = you.team.players[5].id;
  assert.equal(E.squadMix(you, 'loss').bickering, false);
  let j = 0;
  while (!E.isJoker({ id: `j${j}` })) j++;
  you.team.players[6].id = `j${j}`;
  assert.ok(E.squadMix(you, 'loss').lossCushion < 1);
});


/* ---- personalities that change -------------------------------------------- */

const close = (week, us, them, quarters = 4, extra = {}) => ({
  seasonNo: 1, week, opp: 'Sale', us, them, quarters, goals: 0, intercepts: 0,
  takenOffAfter: null, cameOnAt: null, dropped: false, bibs: [], potm: false, milestone: null,
  behindQuarters: 0, cameBack: false, offBib: 0, ...extra,
});

test('a nervy girl who keeps coming through close games becomes steady, and says so', () => {
  const { L, you } = squad(2);
  const p = you.team.players[0];
  p.hidden.temperament = 'nervy';
  p.hidden.arc = null;
  let change = null;
  for (let w = 1; w <= 8 && !change; w++) { L.week = w; change = E.personalityWeek(L, you, p, close(w, 30, 29)); }
  assert.ok(change, 'she changed');
  assert.equal(change.from, 'nervy');
  assert.equal(p.hidden.temperament, 'steady');
  assert.ok(checkInStates(L, you, p).includes('arc:changed:calm'));
  L.week += 7;
  assert.ok(!checkInStates(L, you, p).includes('arc:changed:calm'));
});

test('a front-runner: comebacks make her a battler, defeats from behind make her nervy', () => {
  const { L, you } = squad(2);
  const [a, b] = you.team.players;
  a.hidden.temperament = 'frontrunner'; a.hidden.arc = null;
  b.hidden.temperament = 'frontrunner'; b.hidden.arc = null;
  for (let w = 1; w <= 3; w++) { L.week = w; E.personalityWeek(L, you, a, close(w, 30, 28, 4, { behindQuarters: 2, cameBack: true })); }
  assert.equal(a.hidden.temperament, 'battler');
  let w = 1;
  L.week = 1;
  E.personalityWeek(L, you, b, close(w, 20, 30, 4, { behindQuarters: 2 }));
  E.personalityWeek(L, you, b, close(++w, 20, 30, 4, { behindQuarters: 2 }));
  assert.ok(checkInStates(L, you, b).includes('arc:toward:scar'));
  for (; w <= 6; w++) E.personalityWeek(L, you, b, close(w, 20, 30, 4, { behindQuarters: 2 }));
  assert.equal(b.hidden.temperament, 'nervy');
});

test('a distracted girl given responsibility knuckles down, and trains harder for it', () => {
  const { L, you } = squad(2);
  const p = you.team.players[0];
  p.hidden.application = { ethic: 'distracted', training: 0.55, reliability: 0.6 };
  p.hidden.arc = null;
  E.setCaptain(L, p.id);
  for (let w = 1; w <= 10; w++) { L.week = w; E.personalityWeek(L, you, p, null); }
  assert.equal(p.hidden.application.ethic, 'ordinary');
  assert.ok(p.hidden.application.training >= 0.85);
  assert.ok(p.hidden.application.reliability >= 0.85);
});

test('a dedicated girl left out for weeks slips a step', () => {
  const { L, you } = squad(2);
  const p = you.team.players[0];
  p.hidden.application = { ethic: 'dedicated', training: 1.4, reliability: 0.97 };
  p.hidden.arc = null;
  you.morale[p.id] = { value: 30, reasons: [], unusedWeeks: 5 };
  for (let w = 1; w <= 5; w++) { L.week = w; E.personalityWeek(L, you, p, null); }
  assert.equal(p.hidden.application.ethic, 'ordinary');
  assert.ok(p.hidden.application.training <= 1.1);
});

test('a specialist who plays other bibs while happy loosens up', () => {
  const { L, you } = squad(2);
  const p = you.team.players.find((x) => E.attitudeToBibs(x) !== 'adaptable');
  p.hidden.arc = null;
  const from = E.attitudeToBibs(p);
  you.morale[p.id] = { value: 70, reasons: [] };
  for (let w = 1; w <= 12; w++) { L.week = w; E.personalityWeek(L, you, p, close(w, 30, 20, 4, { offBib: 4 })); }
  assert.notEqual(E.attitudeToBibs(p), from);
});


test('a friend with the same first name is called by her full name', () => {
  const { L, you } = squad(2);
  const p = you.team.players.find((x) => E.closenessOf(x) === 'inseparable');
  if (!p) return;
  const mate = E.mateStatus(you, p).mate;
  mate.name = `${p.name.split(' ')[0]} Twin`;
  for (let w = 1; w <= 14; w++) {
    L.week = w;
    you.morale[p.id].checkIn = null;
    const t = checkIn(L, you, p).text;
    if (you.morale[p.id].checkIn.tag.startsWith('friend:')) assert.match(t, new RegExp(mate.name));
  }
});

test('a team with no captain is never worse off for it', () => {
  const { you } = squad(8);
  you.captainId = null;
  for (const p of you.team.players) {
    for (const res of ['win', 'loss', 'draw', null]) {
      assert.equal(E.relationsFor(you, p, res).captain, 0);
    }
  }
  /* Bickering does not depend on whether there is a captain. */
  const before = E.squadMix(you, 'loss').bickering;
  you.captainId = you.team.players.find((p) => p.hidden.temperament !== 'leader').id;
  assert.equal(E.squadMix(you, 'loss').bickering, before);
});

/* ---- pressure moments -------------------------------------------------- */

test('pressure verdict: she is judged against the rest of her own match', () => {
  const part = (clutch, stats) => ({ clutch: { all: 60, moments: 20, shots: 0, goals: 0, won: 0, errors: 0, ...clutch }, stats });
  // 40 passes in 40 other possessions: 20 in the 20 close-and-late ones is her normal.
  const kept = E.pressureVerdict(part({ passes: 20 }, { passes: 60, turnovers: 2 }));
  assert.ok(kept.stood && !kept.wilted);
  const hid = E.pressureVerdict(part({ passes: 6 }, { passes: 46, turnovers: 2 }));
  assert.ok(hid.wilted && !hid.stood);
  const coughed = E.pressureVerdict(part({ passes: 20, errors: 4 }, { passes: 60, turnovers: 4 }));
  assert.ok(coughed.wilted && !coughed.stood);
  // A quiet GD is not called missing for doing as little as usual.
  const gd = E.pressureVerdict(part({ passes: 2, won: 1 }, { passes: 6, intercepts: 2 }));
  assert.ok(gd.stood);
  assert.equal(E.pressureVerdict(part({ moments: 3, passes: 3 }, { passes: 60 })), null, 'too few moments');
});

test('a nervy girl gets calmer by standing up in close finishes, not by wilting in them', () => {
  const { L, you } = squad(2);
  const [a, b] = you.team.players;
  for (const p of [a, b]) { p.hidden.temperament = 'nervy'; p.hidden.arc = null; }
  const stood = { moments: 20, goals: 0, won: 1, stood: true, wilted: false };
  const wilted = { moments: 20, goals: 0, won: 0, stood: false, wilted: true };
  let change = null;
  for (let w = 1; w <= 6 && !change; w++) { L.week = w; change = E.personalityWeek(L, you, a, close(w, 30, 29, 4, { pressure: stood })); }
  assert.ok(change && change.from === 'nervy', 'standing up settled her');
  for (let w = 1; w <= 10; w++) { L.week = w; E.personalityWeek(L, you, b, close(w, 30, 29, 4, { pressure: wilted })); }
  assert.equal(b.hidden.temperament, 'nervy', 'wilting, even in wins, did not');
});
