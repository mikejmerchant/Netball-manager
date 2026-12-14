/* The season review's numbers, and saves as files.

   1. The season review keeps your squad's season numbers. advanceSeason()
      clears them for the new season, so the review carries its own copy, and
      that copy survives a save and a load.
   2. A save can be downloaded as a file (exportSave) and loaded back from one
      (importSave), into a new slot, never over an existing save. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/engine.js';

/* A stand-in for the browser's localStorage. */
function fakeStorage() {
  const m = new Map();
  return {
    get length() { return m.size; },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
  };
}
globalThis.window = { localStorage: fakeStorage() };

function seasonWithNumbers() {
  const league = E.makeLeague(31, 7);
  const you = E.playerClub(league);
  const [a, b] = you.team.players;
  you.seasonStats = {
    [a.id]: { goals: 120, shots: 160, assists: 14, intercepts: 2, rebounds: 9, passes: 300, matches: 14 },
    [b.id]: { goals: 0, shots: 0, assists: 40, intercepts: 31, rebounds: 4, passes: 410, matches: 13 },
  };
  return { league, you, a, b };
}

test('the season review keeps the squad’s season numbers after they are cleared', () => {
  const { league, you, a, b } = seasonWithNumbers();
  const awards = E.seasonAwards(league);
  E.advanceSeason(league);
  assert.deepEqual(you.seasonStats, {}, 'the live numbers are cleared for the new season');

  const rows = awards.squadStats;
  assert.equal(rows.length, 2, 'only girls who played are listed');
  const ra = rows.find((r) => r.id === a.id);
  const rb = rows.find((r) => r.id === b.id);
  assert.equal(ra.name, a.name);
  assert.equal(ra.goals, 120);
  assert.equal(ra.matches, 14);
  assert.equal(rb.assists, 40);
  assert.equal(rb.intercepts, 31);
  assert.ok(ra.pos, 'each row has a position');
});

test('the season review’s numbers survive a save and a load', () => {
  const { league, a } = seasonWithNumbers();
  // In the order the game does it: awards first, then the new season, then
  // the review attached to it.
  const awards = E.seasonAwards(league);
  league.lastReport = E.advanceSeason(league);
  league.awards = awards;
  const save = JSON.parse(JSON.stringify(E.makeSave('test', league, { name: 'Coach' }, {})));
  const revived = E.reviveLeague(save.league);
  const ra = revived.awards.squadStats.find((r) => r.id === a.id);
  assert.equal(ra.goals, 120);
});

test('a review saved before the numbers were kept still loads', () => {
  const { league } = seasonWithNumbers();
  const awards = { ...E.seasonAwards(league) };
  delete awards.squadStats;
  league.awards = awards;
  const revived = E.reviveLeague(JSON.parse(JSON.stringify(E.serialiseLeague(league))));
  assert.equal(revived.awards.squadStats, null);
});

test('a save downloads as a file and loads back into a new slot', () => {
  const league = E.makeLeague(31, 7);
  const save = E.makeSave('Coach · Club', league, { name: 'Coach' }, { week: { trainingDone: false } });
  assert.ok(E.writeSave('slot-1', save).ok);
  const key = E.SAVE_PREFIX + 'slot-1';

  const ex = E.exportSave(key);
  assert.equal(ex.text, window.localStorage.getItem(key), 'the file is the save exactly as stored');
  assert.match(ex.filename, /^netball-manager-[a-z0-9-]+-season1-week1\.json$/);

  const res = E.importSave(ex.text);
  assert.ok(res.ok, res.error);
  assert.notEqual(res.key, key, 'never over an existing save');
  assert.equal(window.localStorage.getItem(key), ex.text, 'the original is untouched');
  const back = E.readSave(res.key);
  assert.equal(back.name, 'Coach · Club');
  assert.equal(back.league.clubs.length, league.clubs.length);
  assert.equal(E.listSaves().length, 2);
});

test('a file that is not a save is refused, and nothing is stored', () => {
  const before = window.localStorage.length;
  for (const text of ['not json', '{}', '{"league":{"clubs":[]}}', '[1,2,3]', 'null']) {
    const res = E.importSave(text);
    assert.equal(res.ok, false, text);
    assert.match(res.error, /not a Netball Manager save/);
  }
  const league = E.makeLeague(31, 7);
  const newer = { ...E.makeSave('x', league, {}, {}), version: E.SAVE_VERSION + 1 };
  const res = E.importSave(JSON.stringify(newer));
  assert.equal(res.ok, false);
  assert.match(res.error, /newer version/);
  const junior = { ...E.makeSave('x', league, {}, {}), version: 13 };
  const res2 = E.importSave(JSON.stringify(junior));
  assert.equal(res2.ok, false);
  assert.match(res2.error, /junior version/);
  assert.equal(window.localStorage.length, before);
});

test('a save made on the season review is named for the season just ended', () => {
  const league = E.makeLeague(31, 7);
  const awards = E.seasonAwards(league);
  league.lastReport = E.advanceSeason(league);
  league.awards = awards;
  E.writeSave('slot-end', E.makeSave('x', league, {}, {}));
  assert.match(E.exportSave(E.SAVE_PREFIX + 'slot-end').filename, /-season1-end\.json$/);
});

test('a save keeps hidden traits out of sight, in the browser and in the file', () => {
  const league = E.makeLeague(41, 3);
  const you = league.clubs.find((c) => c.isPlayer);
  const p = you.team.players[0];
  p.hidden.temperament = 'frontrunner';
  p.hidden.arc = { scar: 2.5 };
  you.morale = you.morale || {};
  you.morale[p.id] = { ...(you.morale[p.id] || { value: 60 }), trustRecord: 0.2,
    checkIn: { key: 'k', text: 'Zoë says hi’', tag: 'temperament:frontrunner' },
    checkInSeen: ['temperament:frontrunner:3'] };
  you.checkInLog = { season: 1, seen: ['arc:toward:scar:1'] };
  const save = E.makeSave('Coach · Club', league, { name: 'Coach' }, {});
  assert.ok(E.writeSave('slot-sealed', save).ok);
  const key = E.SAVE_PREFIX + 'slot-sealed';
  const ex = E.exportSave(key);
  for (const word of ['frontrunner', 'temperament', 'potential', 'aptitude', 'scar', 'tierCap', 'checkInSeen":[']) {
    assert.ok(!ex.text.includes(word), `the file shows "${word}"`);
  }
  // Read back exactly as it was.
  const back = E.readSave(key);
  assert.deepEqual(JSON.parse(JSON.stringify(back.league)), JSON.parse(JSON.stringify(E.migrateSave(JSON.parse(JSON.stringify(save))).league)));
  const bp = back.league.clubs.find((c) => c.isPlayer).team.players[0];
  assert.equal(bp.hidden.temperament, 'frontrunner');
  assert.equal(back.league.clubs.find((c) => c.isPlayer).morale[p.id].checkIn.text, 'Zoë says hi’');
  // The file loads back, and a save from before sealing still loads.
  const imp = E.importSave(ex.text);
  assert.ok(imp.ok);
  assert.equal(E.readSave(imp.key).league.clubs.find((c) => c.isPlayer).team.players[0].hidden.temperament, 'frontrunner');
  const plain = E.importSave(JSON.stringify(save));
  assert.ok(plain.ok);
  assert.ok(!window.localStorage.getItem(plain.key).includes('frontrunner'));
  assert.equal(E.readSave(plain.key).league.clubs.find((c) => c.isPlayer).team.players[0].hidden.temperament, 'frontrunner');
  assert.ok(E.listSaves().some((s) => s.key === key));
});
