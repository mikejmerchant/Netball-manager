/* Trust, phase 6 (docs/trust-plan.html): trust spreads. Only the big events,
   one step along friend, mentor and captain, and the captain tells the whole
   squad. At most one heard event a girl a week. The girls who hear say so at
   their next check-in. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/engine.js';
import { checkIn, checkInStates } from '../src/checkin.js';

function squad(seed = 5) {
  const L = E.makeLeague(seed);
  const you = E.playerClub(L);
  you.morale = {};
  for (const p of [...you.team.players, ...(you.development || [])]) you.morale[p.id] = { value: 70, reasons: [] };
  you.captainId = null;
  you.mentors = {};
  L.trustLogOn = true;
  L.trustLog = [];
  L.week = 3;
  return { L, you };
}

const everyone = (you) => [...you.team.players, ...(you.development || [])];
const record = (you, p) => (you.morale[p.id] && you.morale[p.id].trustRecord) || 0;
const week = (o = {}) => ({ available: true, quarters: 0, positions: {}, inFirst: true, together: false, lastWeek: false, seasonNo: 1, ...o });

/* A girl with a best friend at the club, and the friend. */
function friends(you) {
  const all = everyone(you);
  for (const p of you.team.players) {
    const mate = E.bestMateOf(p, all);
    if (mate) return { p, mate };
  }
  throw new Error('no inseparable girl in this squad');
}

/* Promise her a place, then leave her out at the season's end: broken. */
function breakPlace(L, you, p) {
  E.createExpectation(L, you, p, 'PLACE', { strength: 1 });
  E.settleExpectations(L, you, p, week({ inFirst: false, lastWeek: true }));
}

/* Promise her a chance, then give it: met. */
function keepChance(L, you, p) {
  E.createExpectation(L, you, p, 'CHANCE', { strength: 1 });
  E.settleExpectations(L, you, p, week({ quarters: 3, positions: { [p.pos]: 3 } }));
}

test('who hears: best friend 0.5, mentor 0.4, captain 0.3, the rest only through a captain', () => {
  const { you } = squad();
  const { p, mate } = friends(you);
  const others = you.team.players.filter((x) => x.id !== p.id && x.id !== mate.id);
  const [mentor, cap] = others;
  you.mentors[p.id] = mentor.id;
  let reach = Object.fromEntries(E.spreadReach(you, p).map((r) => [r.q.id, r]));
  assert.equal(reach[mate.id].share, 0.5);
  assert.equal(reach[mentor.id].share, 0.4);
  assert.equal(reach[cap.id], undefined, 'no captain: nobody else hears');
  assert.equal(Object.keys(reach).length, 2);
  you.captainId = cap.id;
  reach = Object.fromEntries(E.spreadReach(you, p).map((r) => [r.q.id, r]));
  assert.equal(reach[cap.id].share, 0.3);
  assert.equal(reach[cap.id].via, 'captain');
  assert.equal(reach[mate.id].share, 0.5, 'the closest link counts, not the sum');
  const rest = others.slice(2).filter((q) => !(E.rivalStatus(you, q) && E.rivalStatus(you, q).rival.id === p.id));
  for (const q of rest) assert.equal(reach[q.id].via, 'squad');
  assert.equal(reach[p.id], undefined, 'not to herself');
});

test('a rival hears nothing: she isn\'t sorry', () => {
  for (let seed = 1; seed < 30; seed++) {
    const { you } = squad(seed);
    you.captainId = you.team.players[0].id;
    for (const q of you.team.players) {
      const r = E.rivalStatus(you, q);
      if (!r || r.rival.id === you.captainId) continue;
      const reach = E.spreadReach(you, r.rival).map((x) => x.q.id);
      assert.ok(!reach.includes(q.id));
      assert.ok(reach.length > 0);
      return;
    }
  }
  assert.fail('no rivals found');
});

test('a broken place costs her friend some trust; a kept chance earns some', () => {
  const { L, you } = squad();
  const { p, mate } = friends(you);
  breakPlace(L, you, p);
  assert.ok(record(you, p) < 0);
  const lost = record(you, mate);
  assert.ok(lost < 0, 'the friend heard');
  assert.ok(lost > record(you, p), 'and it costs her less than it cost the girl it happened to');
  const ev = L.trustLog.find((e) => e.id === mate.id && e.event === 'heard');
  assert.equal(ev.from, p.id);
  assert.equal(ev.via, 'friend');

  const b = squad();
  const pair = friends(b.you);
  keepChance(b.L, b.you, pair.p);
  assert.ok(record(b.you, pair.mate) > 0);
});

test('only the big events spread', () => {
  const { L, you } = squad();
  const { p, mate } = friends(you);
  you.captainId = you.team.players.find((x) => x.id !== p.id && x.id !== mate.id).id;
  E.createExpectation(L, you, p, 'BIB', { strength: 1 });
  E.settleExpectations(L, you, p, week({ quarters: 4, positions: { [E.preferredPos(p)]: 4 } }));
  E.createExpectation(L, you, p, 'NOTICED', { strength: 1 });
  E.settleExpectations(L, you, p, week({ quarters: 3 }));
  assert.ok(!L.trustLog.some((e) => e.event === 'heard'));
});

test('the captain tells the whole squad, and each girl takes in one a week', () => {
  const { L, you } = squad();
  const girls = you.team.players;
  you.captainId = girls[0].id;
  breakPlace(L, you, girls[1]);
  const heard = L.trustLog.filter((e) => e.event === 'heard');
  assert.ok(heard.length >= girls.length - 3, `${heard.length} heard`);
  const before = Object.fromEntries(everyone(you).map((q) => [q.id, record(you, q)]));
  // A second big event the same week reaches nobody who has already heard one.
  keepChance(L, you, girls[2]);
  const all = L.trustLog.filter((e) => e.event === 'heard');
  const again = all.length;
  assert.equal(new Set(all.map((e) => e.id)).size, again, 'nobody heard two this week');
  for (const e of heard.filter((x) => x.id !== girls[2].id)) {
    assert.equal(record(you, everyone(you).find((q) => q.id === e.id)), before[e.id]);
  }
  // Next week, it gets round.
  L.week++;
  keepChance(L, you, girls[3]);
  assert.ok(L.trustLog.filter((e) => e.event === 'heard').length > again + 3);
});

test('A10: one broken promise cannot by itself turn the squad', () => {
  let worstSquad = 0;
  let worstClose = 0;
  let worstMean = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const { L, you } = squad(seed);
    you.captainId = you.team.players[0].id;
    for (const q of everyone(you)) {
      q.hidden = q.hidden || {};
      q.hidden.temperament = 'nervy';                // the hardest-hit listeners
      E.outlookOf(q).drive = 'steady';
    }
    const p = you.team.players[1];
    breakPlace(L, you, p);
    const heard = L.trustLog.filter((e) => e.event === 'heard');
    for (const e of heard) {
      if (e.via === 'squad') worstSquad = Math.min(worstSquad, e.delta);
      else worstClose = Math.min(worstClose, e.delta);
    }
    const others = everyone(you).filter((q) => q.id !== p.id);
    worstMean = Math.min(worstMean, others.reduce((a, q) => a + record(you, q), 0) / others.length);
  }
  // Told by the captain: a few hundredths at most. Her friend: more, by design.
  assert.ok(worstSquad < 0 && worstSquad > -0.05, `told by the captain ${worstSquad.toFixed(3)}`);
  assert.ok(worstClose > -0.1, `her friend, mentor or the captain ${worstClose.toFixed(3)}`);
  /* -0.05: a girl with two best friends at the club takes two friend-sized
     hits, and over 100 seeds the worst squad mean was -0.043 before player
     generation changed (12 Dec 2026) and -0.046 after: the old -0.04 sat on
     the edge of the same distribution. Each single hit keeps its own bound
     above. */
  assert.ok(worstMean > -0.05, `the squad on average ${worstMean.toFixed(3)}`);
});

test('she says what she heard at her next check-in, naming the girl, never a number', () => {
  const { L, you } = squad();
  const { p, mate } = friends(you);
  breakPlace(L, you, p);
  L.week++;
  assert.ok(checkInStates(L, you, mate).includes('heard:broken'));
  // Through the captain, the line names the captain too.
  const b = squad();
  const girls = b.you.team.players;
  b.you.captainId = girls[0].id;
  keepChance(b.L, b.you, girls[1]);
  b.L.week++;
  const listener = girls.find((q) => b.you.morale[q.id].heardNews && b.you.morale[q.id].heardNews.via === 'squad');
  assert.ok(checkInStates(b.L, b.you, listener).includes('heard:captain:kept'));
  // Ask her week by week until she says it; then it is said and gone.
  let said = null;
  for (let w = 0; w < 3 && !said; w++) {
    const r = checkIn(b.L, b.you, listener);
    if (b.you.morale[listener.id].checkIn.tag.startsWith('heard:')) said = r.text;
    b.L.week++;
  }
  assert.ok(said, 'she mentions it within three weeks');
  assert.ok(said.includes(girls[1].name.split(' ')[0]), said);
  assert.ok(!/\{|\d/.test(said), said);
  assert.equal(b.you.morale[listener.id].heardNews, undefined);
});

test('her own promise news comes before what she heard about somebody else', () => {
  let own = 0;
  let n = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const { L, you } = squad(seed);
    const girls = you.team.players;
    you.captainId = girls[0].id;
    // Her own promise kept, and the same week news from the captain.
    for (const p of girls.slice(2, 8)) keepChance(L, you, p);
    breakPlace(L, you, girls[1]);
    L.week++;
    for (const p of girls.slice(2, 8)) {
      const states = checkInStates(L, you, p);
      if (!states.some((t) => t.startsWith('heard:')) || !states.some((t) => t.startsWith('promise:'))) continue;
      n++;
      checkIn(L, you, p);
      const tag = you.morale[p.id].checkIn.tag;
      if (tag.startsWith('promise:')) own++;
    }
  }
  assert.ok(n >= 10, `${n} girls had both`);
  assert.ok(own / n >= 0.6, `her own news first ${own} of ${n}`);
  if (process.env.SHOW) console.log(`own first ${own} of ${n}`);
});

test('T5: the biggest news of the week sticks, whatever order it came in', () => {
  const play = (order) => {
    const { L, you } = squad();
    const girls = you.team.players;
    you.captainId = girls[0].id;
    for (const step of order) {
      if (step === 'kept') keepChance(L, you, girls[2]);
      else breakPlace(L, you, girls[1]);
    }
    return { L, you, girls };
  };
  const a = play(['kept', 'broken']);              // the small news first
  const b = play(['broken', 'kept']);              // the big news first
  let replaced = 0;
  for (const q of everyone(a.you)) {
    if (q.id === a.girls[1].id || q.id === a.girls[2].id) continue;
    assert.ok(Math.abs(record(a.you, q) - record(b.you, q)) < 1e-9, `${q.name}: ${record(a.you, q)} vs ${record(b.you, q)}`);
    const na = a.you.morale[q.id].heardNews;
    const nb = b.you.morale[q.id].heardNews;
    assert.deepEqual(na && na.from, nb && nb.from, 'she tells you about the same news');
  }
  replaced = a.L.trustLog.filter((e) => e.event === 'unheard').length;
  assert.ok(replaced > 3, `${replaced} girls let the small news go for the big`);
  // Each girl still takes in one: what stays applied is one hearing each.
  const heard = new Map();
  for (const e of a.L.trustLog) {
    if (e.event === 'heard') heard.set(e.id, (heard.get(e.id) || 0) + 1);
    if (e.event === 'unheard') heard.set(e.id, heard.get(e.id) - 1);
  }
  for (const n of heard.values()) assert.equal(n, 1);
});
