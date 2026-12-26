/* The newspaper's photos (press.js photoOf): every story has one, every
   picture it can use is in the game, and a cutting always gets the same. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PHOTOS, STORY_KEYS, photoOf } from '../src/press.js';

const PUBLIC = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'public');

test('every story has a photo, and every photo is in the game', () => {
  for (const key of STORY_KEYS) assert.ok(PHOTOS[key] && PHOTOS[key].length, `no photo for ${key}`);
  for (const pick of new Set(Object.values(PHOTOS).flat())) {
    if (pick.startsWith('award:')) {
      assert.ok(fs.existsSync(path.join(PUBLIC, 'awards', `${pick.slice(6)}.jpg`)), pick);
    } else {
      const dir = path.join(PUBLIC, 'scenes', pick);
      assert.ok(['base.jpg', 'base.png', 'base.webp'].some((f) => fs.existsSync(path.join(dir, f))), `${pick}: no picture`);
      for (const f of ['uv.png', 'shade.png']) assert.ok(fs.existsSync(path.join(dir, f)), `${pick}: no ${f}`);
    }
  }
});

test('a cutting always gets the same photo, from its story’s list', () => {
  for (const story of STORY_KEYS) {
    for (let id = 1; id <= 20; id++) {
      const c = { id, story, seasonNo: 2, week: id };
      const a = photoOf(c), b = photoOf({ ...c });
      assert.deepEqual(a, b);
      const name = a.scene || `award:${a.award}`;
      assert.ok(PHOTOS[story].includes(name), `${story}: ${name}`);
    }
  }
  // A cutting from before stories had photos still gets one.
  assert.ok(photoOf({ id: 3, seasonNo: 1, week: 2 }).scene);
});
