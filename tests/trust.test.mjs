/* Trust, phase 1 (docs/trust-plan.html): the trust level, its slow fade,
   check-in pacing, the armband, newcomers, the position talk reading trust,
   and the developer's view. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/engine.js';
import { checkIn, replyToCheckIn, replyFit, REPLIES } from '../src/checkin.js';

function squad(seed = 5) {
  const L = E.makeLeague(seed);
  const you = E.playerClub(L);
  you.morale = {};
  for (const p of you.team.players) you.morale[p.id] = { value: 70, reasons: [] };
  return { L, you };
}

/* Give her a temperament and drive, so captaincy and baselines are known. */
function shape(p, temperament, drive = 'steady') {
  p.hidden = p.hidden || {};
  p.hidden.temperament = temperament;
  E.outlookOf(p).drive = drive;
}

test('her trust level reads her record and personality, never her mood', () => {
  const { you } = squad();
  const p = you.team.players[0];
  shape(p, 'steady');
  you.morale[p.id] = { value: 30, reasons: [], trustRecord: 0.1 };
  const low = E.trustLevel(you, p);
  you.morale[p.id].value = 95;
  assert.equal(E.trustLevel(you, p), low);
  assert.ok(Math.abs(low - 0.6) < 1e-9);
  shape(p, 'nervy');
  assert.ok(E.trustLevel(you, p) > low, 'a nervy girl looks to the coach');
  shape(p, 'leader', 'ambitious');
  assert.ok(Math.abs(E.trustBaseline(p) - 0.49) < 1e-9);
});

test('trust fades 2% a week, about half in two and a half seasons', () => {
  const { L, you } = squad();
  const [a, b] = you.team.players;
  you.morale[a.id].trustRecord = 0.2;
  you.morale[b.id].trustRecord = -0.3;
  E.trustWeek(L, you);
  assert.ok(Math.abs(you.morale[a.id].trustRecord - 0.196) < 1e-9);
  for (let i = 1; i < 34; i++) E.trustWeek(L, you);
  assert.ok(Math.abs(you.morale[a.id].trustRecord - 0.1) < 0.005, String(you.morale[a.id].trustRecord));
  assert.ok(you.morale[b.id].trustRecord > -0.16 && you.morale[b.id].trustRecord < -0.14);
});

test('a good reply earns a share if you talked with her in the last four weeks', () => {
  const { L, you } = squad();
  const p = you.team.players[0];
  const mor = you.morale[p.id];
  L.week = 6;
  mor.checkInPrev = null;
  const near = (a, b) => Math.abs(a - b) < 1e-9;
  assert.ok(near(E.replyTrust(L, you, p, 0.03, 'reassure'), 0.03));
  mor.checkInPrev = `${L.seasonNo}:5`;
  assert.ok(near(E.replyTrust(L, you, p, 0.03, 'reassure'), 0.0075));
  mor.checkInPrev = `${L.seasonNo}:4`;
  assert.ok(near(E.replyTrust(L, you, p, 0.03, 'reassure'), 0.015));
  mor.checkInPrev = `${L.seasonNo}:3`;
  assert.ok(near(E.replyTrust(L, you, p, 0.03, 'reassure'), 0.0225));
  mor.checkInPrev = `${L.seasonNo}:2`;
  assert.ok(near(E.replyTrust(L, you, p, 0.03, 'reassure'), 0.03));
  /* A word with her at a hard moment counts as a talk too. */
  mor.lastWord = `${L.seasonNo}:6`;
  assert.ok(near(E.replyTrust(L, you, p, 0.03, 'reassure'), 0.0075));
  delete mor.lastWord;
  /* A bad answer always costs in full. */
  mor.checkInPrev = `${L.seasonNo}:5`;
  assert.ok(Math.abs(E.replyTrust(L, you, p, -0.05, 'joke') + 0.05) < 1e-9);
});

test('checking in remembers the week before, so a weekly reply is paced', () => {
  const { L, you } = squad();
  const p = you.team.players[2];
  L.trustLogOn = true;
  L.week = 3;
  checkIn(L, you, p);
  replyToCheckIn(L, you, p, REPLIES[0].id);
  L.week = 4;
  checkIn(L, you, p);
  assert.equal(you.morale[p.id].checkInPrev, `${L.seasonNo}:3`);
  replyToCheckIn(L, you, p, REPLIES[0].id);
  const replies = L.trustLog.filter((e) => e.event === 'reply' && e.id === p.id);
  if (replies.length === 2 && replies[1].delta > 0) assert.equal(replies[1].paced, true);
});

test('the armband: a big boost, less if daunted, half if given back, a drop if taken', () => {
  const { L, you } = squad();
  const [a, b, c] = you.team.players;
  shape(a, 'leader', 'ambitious');       // proud
  shape(b, 'nervy', 'steady');           // daunted
  shape(c, 'steady', 'steady');          // pleased
  assert.equal(E.setCaptain(L, a.id).mood, 'proud');
  assert.ok(Math.abs(you.morale[a.id].trustRecord - 0.15) < 1e-9);
  const tauA = E.trustLevel(you, a);
  assert.equal(E.setCaptain(L, b.id).mood, 'daunted');
  /* A wanted it: taken away is a broken promise, worse the more she trusted. */
  assert.ok(Math.abs(you.morale[a.id].trustRecord - (0.15 - 0.10 * (0.75 + 0.5 * tauA))) < 1e-9);
  assert.ok(Math.abs(you.morale[b.id].trustRecord - 0.08) < 1e-9);
  /* B was daunted: relieved to give it up, no trust lost. */
  E.setCaptain(L, c.id);
  assert.ok(Math.abs(you.morale[b.id].trustRecord - 0.08) < 1e-9);
  assert.ok(Math.abs(you.morale[c.id].trustRecord - 0.15) < 1e-9);
  /* A gets it back in the same season: half. */
  const before = you.morale[a.id].trustRecord;
  E.setCaptain(L, a.id);
  assert.ok(Math.abs(you.morale[a.id].trustRecord - (before + 0.075)) < 1e-9);
});

test('newcomers start at half the squad average; warier if she left a club over selection', () => {
  const { L, you } = squad();
  for (const p of you.team.players) you.morale[p.id].trustRecord = 0.2;
  const [n1, n2] = E.makeLeague(99).clubs[3].team.players;
  you.development = [n1, n2];
  E.outlookOf(n1).movedClubs = false;
  E.outlookOf(n2).movedClubs = true;
  E.seedNewcomerTrust(L, you, n1);
  const avg1 = (12 * 0.2) / 13;            // the squad, and n2 with no record
  assert.ok(Math.abs(you.morale[n1.id].trustRecord - 0.5 * avg1) < 1e-9);
  E.seedNewcomerTrust(L, you, n2);
  assert.ok(you.morale[n2.id].trustRecord < you.morale[n1.id].trustRecord);
  /* Seeding twice does nothing; and other clubs are left alone. */
  const kept = you.morale[n1.id].trustRecord;
  E.seedNewcomerTrust(L, you, n1);
  assert.equal(you.morale[n1.id].trustRecord, kept);
  const other = L.clubs.find((c) => !c.isPlayer);
  other.morale = {};
  E.seedNewcomerTrust(L, other, other.team.players[0]);
  assert.equal(other.morale[other.team.players[0].id], undefined);
});

test('the position talk listens mostly to trust; mood only tilts it', () => {
  const { you } = squad();
  const p = you.team.players[0];
  you.morale[p.id] = { value: 35, reasons: [], trustRecord: 0 };
  const sad = E.managerTrust(you, p);
  you.morale[p.id].value = 90;
  const happy = E.managerTrust(you, p);
  assert.ok(Math.abs((happy - sad) - 0.3 * 0.55) < 1e-9, 'mood tilts by 0.3 of its range');
  you.morale[p.id].trustRecord = 0.2;
  assert.ok(Math.abs(E.managerTrust(you, p) - happy - 0.2) < 1e-9);
});

test('the position talk agrees about as often as before (within 5 points)', () => {
  /* A lighter version of tools/dev-harness/position-talk-rate.mjs: one week,
     no trust records. The harness's own figures before phase 1 were 6.3% of
     all talks and 27.0% of talks about a bib that suits her; it still gives
     about 6.6% and 28.6%. This simpler measurement, on these 40 leagues and
     the code before 12 Dec 2026 (new player generation), gave 5.7% and
     21.1%: those are the baselines here. With only 12 leagues it used to
     pass by under a point, which is less than its own sampling noise. */
  const MOODS = [[35, 1], [50, 2], [60, 3], [70, 4], [80, 3], [90, 1]];
  let agreed = 0, n = 0, cAgreed = 0, cn = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const L = E.makeLeague(seed * 7919);
    const you = E.playerClub(L);
    you.morale = {};
    L.week = 6;
    for (const p of you.team.players) {
      if (E.isAllRounder(p)) continue;
      const from = E.preferredPos(p);
      const apt = (p.hidden && p.hidden.aptitude) || {};
      for (const pos of E.POS_ORDER) {
        if (pos === from) continue;
        const near = (apt[pos] ?? 0.8) >= (apt[from] ?? 1) - 0.15;
        for (const [mood, w] of MOODS) {
          you.morale[p.id] = { value: mood, reasons: [] };
          const ok = E.positionTalk(L, p.id, pos).outcome === 'agreed';
          delete p.prefPos;
          agreed += ok ? w : 0; n += w;
          if (near) { cAgreed += ok ? w : 0; cn += w; }
        }
      }
    }
  }
  assert.ok(Math.abs(100 * agreed / n - 5.7) <= 5, `all: ${(100 * agreed / n).toFixed(1)}%`);
  assert.ok(Math.abs(100 * cAgreed / cn - 21.1) <= 5, `suits: ${(100 * cAgreed / cn).toFixed(1)}%`);
});

test('the developer view is plain JSON, and the story log is off unless asked for', () => {
  const { L, you } = squad();
  const p = you.team.players[0];
  E.shiftTrust(L, you, p, 0.05, 'test');
  assert.equal(L.trustLog, undefined, 'no log unless turned on');
  L.trustLogOn = true;
  E.shiftTrust(L, you, p, 0.05, 'test');
  assert.equal(L.trustLog.length, 1);
  const e = L.trustLog[0];
  for (const k of ['season', 'week', 'id', 'name', 'event', 'delta', 'record', 'trustBefore', 'trustAfter']) assert.ok(k in e, k);
  const snap = E.trustSnapshot(L);
  assert.equal(snap.length, you.team.players.length + (you.development || []).length);
  assert.deepEqual(JSON.parse(JSON.stringify(snap)), snap);
  const row = snap.find((r) => r.id === p.id);
  assert.ok(Math.abs(row.trustRecord - 0.1) < 1e-9);
  assert.deepEqual(row.expectations, []);
});

test('the story log is sealed in a save, like the trust record', () => {
  const { L, you } = squad();
  L.trustLogOn = true;
  E.shiftTrust(L, you, you.team.players[0], 0.05, 'test');
  const sealed = E.sealSave({ league: L });
  assert.equal(typeof sealed.league.trustLog, 'string');
  assert.ok(!JSON.stringify(sealed).includes('"trustAfter"'));
  assert.deepEqual(E.unsealSave(sealed).league.trustLog, L.trustLog);
});


/* ---- phase 2: "Be straight with her" ------------------------------------ */

test('being straight: respected, accepted or stung by who she is; unrated the third time running', () => {
  const plain = { band: 'settled', temperament: 'steady', drive: 'steady', compete: 'ordinary', ethic: 'ordinary', age: 13 };
  assert.ok(REPLIES.some((r) => r.id === 'straight' && r.label === 'Be straight with her'));
  assert.equal(replyFit(plain, 'mood:settled', 'straight').flavour, 'accepted');
  assert.equal(replyFit({ ...plain, temperament: 'battler' }, 'mood:settled', 'straight').flavour, 'respected');
  assert.equal(replyFit({ ...plain, age: 24 }, 'reason:benched', 'straight').flavour, 'respected');
  assert.equal(replyFit({ ...plain, temperament: 'nervy' }, 'mood:happy', 'straight').flavour, 'stung');
  assert.equal(replyFit(plain, 'reason:benched', 'straight').flavour, 'stung');
  assert.equal(replyFit({ ...plain, straightRun: 1 }, 'mood:settled', 'straight').flavour, 'accepted');
  assert.equal(replyFit({ ...plain, temperament: 'leader', straightRun: 2 }, 'mood:settled', 'straight').flavour, 'unrated');
});

test('the first two straight answers in a row never lower trust, for any girl; the third does', () => {
  let girls = 0;
  for (const seed of [3, 11, 29, 47]) {
    const { L, you } = squad(seed);
    for (const p of [...you.team.players]) {
      you.morale[p.id] = { value: 25 + (girls * 13) % 70, reasons: girls % 3 ? [] : ['benched'] };
      const recs = [];
      for (let w = 1; w <= 3; w++) {
        L.week = w;
        checkIn(L, you, p);
        const before = you.morale[p.id].trustRecord || 0;
        const r = replyToCheckIn(L, you, p, 'straight');
        assert.ok(r.ok, r.error);
        recs.push((you.morale[p.id].trustRecord || 0) - before);
      }
      assert.ok(recs[0] >= 0 && recs[1] >= 0, `${p.name}: ${recs}`);
      assert.ok(recs[2] < 0, `${p.name}: third ${recs[2]}`);
      assert.equal(you.morale[p.id].straightRun, 3);
      girls++;
    }
  }
  assert.ok(girls >= 40);
});

test('any other answer starts the run again', () => {
  const { L, you } = squad();
  const p = you.team.players[4];
  for (const [w, reply] of [[1, 'straight'], [2, 'straight'], [3, 'joke'], [4, 'straight']]) {
    L.week = w;
    checkIn(L, you, p);
    replyToCheckIn(L, you, p, reply);
  }
  assert.equal(you.morale[p.id].straightRun, 1);
});

test('told straight this season, being stood down stings her trust half as much', () => {
  const make = (told) => {
    const { L, you } = squad();
    const p = you.team.players[0];
    L.week = 1;                               // a registration window
    if (told) { checkIn(L, you, p); replyToCheckIn(L, you, p, 'straight'); }
    const r = E.standDown(L, p.id);
    assert.ok(r.ok, r.error);
    return { you, p };
  };
  const plain = make(false);
  const told = make(true);
  assert.equal(told.you.morale[told.p.id].stoodDownSoft, 1);
  assert.equal(plain.you.morale[plain.p.id].stoodDownSoft, undefined);
  /* The sting itself, with mood and record held equal. */
  for (const c of [plain, told]) Object.assign(c.you.morale[c.p.id], { value: 60, trustRecord: 0 });
  const gap = E.managerTrust(told.you, told.p) - E.managerTrust(plain.you, plain.p);
  assert.ok(Math.abs(gap - 0.06) < 1e-9, String(gap));
});
