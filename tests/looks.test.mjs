/* Every player at the club has her own look, and keeps it. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/engine.js';
import { assignLooks, lookDistance, makeLook, HAIR_STYLES, HAIR_PALETTES, SKIN_PALETTES, EYE_COLORS, BANDS, bandColour } from '../src/looks.js';
import { loadReading, DEFAULT_READING } from '../src/theme.js';

const members = (you) => [...you.team.players, ...(you.development || [])];

test('looks are complete, and no two at a club can be mistaken for each other', () => {
  for (let seed = 1; seed <= 25; seed++) {
    const you = E.playerClub(E.makeLeague(seed));
    assert.equal(assignLooks(you), true);
    const looks = members(you).map((p) => you.looks[p.id]);
    for (const l of looks) {
      assert.ok(HAIR_STYLES.includes(l.style) && HAIR_PALETTES[l.hair] && SKIN_PALETTES[l.skin] && EYE_COLORS[l.eyes]);
      assert.ok(l.band === null || BANDS.includes(l.band));
    }
    looks.forEach((a, i) => looks.slice(i + 1).forEach((b) => {
      assert.ok(lookDistance(a, b) >= 3, `seed ${seed}: ${JSON.stringify(a)} and ${JSON.stringify(b)}`);
    }));
  }
});

test('a look stays put, and a leaver’s goes', () => {
  const you = E.playerClub(E.makeLeague(9));
  assignLooks(you);
  const before = structuredClone(you.looks);
  assert.equal(assignLooks(you), false, 'nothing to do the second time');
  const gone = you.team.players.pop();
  you.team.players.push({ ...you.team.players[0], id: 'newcomer' });
  assert.equal(assignLooks(you), true);
  assert.equal(you.looks[gone.id], undefined);
  assert.ok(you.looks.newcomer);
  for (const p of members(you).filter((q) => q.id !== 'newcomer')) assert.deepEqual(you.looks[p.id], before[p.id]);
});

test('a headband is always a colour of the kit, in looks saved before too', () => {
  const kit = { primary: '#112233', secondary: '#DDEEFF' };
  for (const band of [...BANDS, 'red', 'green', 'pink', 'blue', 'white']) {
    assert.ok([kit.primary, kit.secondary].includes(bandColour({ band }, kit)), band);
  }
  assert.equal(bandColour({ band: null }, kit), null);
});

test('the same player gets the same look', () => {
  assert.deepEqual(makeLook('p1'), makeLook('p1'));
});

test('the old faces switch carries over: off stays off', () => {
  const had = globalThis.localStorage;
  const withStored = (v) => { globalThis.localStorage = { getItem: () => JSON.stringify(v) }; return loadReading().pictures; };
  try {
    assert.equal(withStored({ on: true, faces: false }), 'none');
    assert.equal(withStored({ on: true, faces: true }), DEFAULT_READING.pictures);
    assert.equal(withStored({ on: false, pictures: 'animals' }), 'animals');
  } finally { globalThis.localStorage = had; }
});
