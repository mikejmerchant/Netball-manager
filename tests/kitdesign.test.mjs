/* The netball dress designer's pixel art, tested without a browser. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DRESS_H, DRESS_W, KIT_PATTERNS, KIT_PRESETS, KIT_SLEEVES, KIT_STYLES, cleanDesign, dressPixels,
} from '../src/kitdesign.js';

test('the dress draws inside its grid, in real colours, symmetrical, for every design', () => {
  for (const { id: pattern } of KIT_PATTERNS) {
    for (const { id: sleeves } of KIT_SLEEVES) {
      for (const { id: style } of KIT_STYLES) {
        for (const sparkle of [false, true]) {
          const px = dressPixels({ primary: '#e2483d', accent: '#f2eee6', secondary: '#2f6fa8', pattern, sleeves, style, sparkle, shine: true });
          const seen = new Set();
          const tag = `${pattern}/${sleeves}/${style}`;
          for (const p of px) {
            assert.ok(p.x >= 0 && p.x < DRESS_W && p.y >= 0 && p.y < DRESS_H, `${tag}: ${p.x},${p.y}`);
            assert.match(p.colour, /^#[0-9a-f]{6}$/);
            assert.ok(!seen.has(`${p.x},${p.y}`), `${tag}: ${p.x},${p.y} drawn twice`);
            seen.add(`${p.x},${p.y}`);
          }
          for (const p of px) assert.ok(seen.has(`${DRESS_W - 1 - p.x},${p.y}`), `${tag}: no mirror for ${p.x},${p.y}`);
        }
      }
    }
  }
});

test('longer sleeves mean more dress; a pattern shows its colour and plain does not', () => {
  const n = (sleeves) => dressPixels({ sleeves }).length;
  assert.ok(n('sleeveless') < n('cap') && n('cap') < n('short'));
  const has = (pattern, style) => dressPixels({ pattern, style, accent: '#123456', shine: false }).some((p) => p.colour === '#123456');
  assert.equal(has('plain', 'dress'), false);
  for (const { id } of KIT_PATTERNS.filter((p) => p.id !== 'plain')) {
    for (const { id: style } of KIT_STYLES) assert.ok(has(id, style), `${id}/${style}`);
  }
  for (const p of KIT_PRESETS) assert.ok(dressPixels(p).length > 250, p.name);
});

test('the trim and main colours both appear, and a top & skirt has a bare midriff', () => {
  const colours = (design) => new Set(dressPixels({ ...design, shine: false, pattern: 'plain' }).map((p) => p.colour));
  const c = colours({ primary: '#111111', secondary: '#222222' });
  assert.ok(c.has('#111111') && c.has('#222222'));
  const fabric = (style) => dressPixels({ style }).filter((p) => p.colour !== '#120d08').length;
  assert.ok(fabric('twopiece') < fabric('dress'));
});

test('cleanDesign repairs anything odd and keeps good designs', () => {
  const good = cleanDesign({ primary: '#abcdef', pattern: 'hearts', sleeves: 'short', style: 'twopiece', sparkle: true, shine: false, name: 'x' });
  assert.deepEqual([good.primary, good.pattern, good.sleeves, good.style, good.sparkle, good.shine, good.name], ['#abcdef', 'hearts', 'short', 'twopiece', true, false, 'x']);
  const bad = cleanDesign({ primary: 'red', pattern: 'nope', sleeves: 9, style: null, name: 'z'.repeat(40) });
  assert.match(bad.primary, /^#[0-9a-f]{6}$/i);
  assert.equal(bad.pattern, 'plain');
  assert.equal(bad.name.length, 18);
  assert.doesNotThrow(() => cleanDesign(null));
});
