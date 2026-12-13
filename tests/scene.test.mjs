/* Scenes that wear the club's kit (src/scene.js). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { kitGrid, compositeKit, kindOf, hasAwayKit, UV_SCALE, KIND_FABRIC, KIND_TRIM, KIND_AWAY_FABRIC, KIND_AWAY_TRIM, SHADE_ONE } from '../src/scene.js';
import { DRESS_W, DRESS_H, KIT_PRESETS, KIT_PATTERNS, surpriseDesign } from '../src/kitdesign.js';
import { KIT_SWATCHES, kitsClash } from '../src/kits.js';

const hex = (c) => '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();
const px = (list) => new Uint8ClampedArray(list.flat());

test('the kit grid has no holes, for every pattern and cut', () => {
  for (const pattern of KIT_PATTERNS.map((p) => p.id)) for (const style of ['dress', 'twopiece']) {
    const { grid } = kitGrid({ ...KIT_PRESETS[0], pattern, style });
    assert.equal(grid.length, DRESS_W * DRESS_H);
    assert.ok(grid.every(Boolean), `${pattern} ${style}`);
  }
});

test('fabric takes the dress at its point, trim the trim colour, the rest is left alone', () => {
  const kit = { ...KIT_PRESETS[0], pattern: 'split' };      // left half main, right half pattern
  const base = px([[1, 2, 3, 255], [4, 5, 6, 255], [7, 8, 9, 255], [10, 11, 12, 255]]);
  const uv = px([
    [5 * UV_SCALE, 12 * UV_SCALE, KIND_FABRIC, 255],     // the left of the skirt
    [26 * UV_SCALE, 12 * UV_SCALE, KIND_FABRIC, 255],    // the right of the skirt
    [0, 0, KIND_TRIM, 255],
    [0, 0, 0, 255],                                      // not kit
  ]);
  const one = [SHADE_ONE, SHADE_ONE, SHADE_ONE, 255];
  const out = compositeKit(base, uv, px([one, one, one, one]), kit);
  assert.equal(hex([...out.slice(0, 3)]), kit.primary);
  assert.equal(hex([...out.slice(4, 7)]), kit.accent);
  assert.equal(hex([...out.slice(8, 11)]), kit.secondary);
  assert.deepEqual([...out.slice(12, 16)], [10, 11, 12, 255]);
  assert.deepEqual([...base.slice(0, 3)], [1, 2, 3], 'the picture itself is not changed');
});

test('the picture keeps its light and shade', () => {
  const kit = { ...KIT_PRESETS[0], pattern: 'plain' };
  const uv = px([[15 * UV_SCALE, 15 * UV_SCALE, KIND_FABRIC, 255]]);
  const at = (s) => [...compositeKit(px([[0, 0, 0, 255]]), uv, px([[s, s, s, 255]]), kit).slice(0, 3)];
  const plain = at(SHADE_ONE), dark = at(SHADE_ONE / 2);
  for (let i = 0; i < 3; i++) assert.ok(Math.abs(dark[i] - plain[i] / 2) <= 1);
});

test('the other team wears their own kit, or stays as painted without one', () => {
  const home = { ...KIT_PRESETS[0], pattern: 'plain' };
  const away = { ...KIT_PRESETS[1], pattern: 'plain' };
  assert.notEqual(home.primary, away.primary);
  const base = px([[1, 2, 3, 255], [4, 5, 6, 255], [7, 8, 9, 255], [10, 11, 12, 255]]);
  const uv = px([
    [15 * UV_SCALE, 15 * UV_SCALE, KIND_FABRIC, 255],
    [15 * UV_SCALE, 15 * UV_SCALE, KIND_AWAY_FABRIC, 255],
    [0, 0, KIND_TRIM, 255],
    [0, 0, KIND_AWAY_TRIM, 255],
  ]);
  const one = [SHADE_ONE, SHADE_ONE, SHADE_ONE, 255];
  const shade = px([one, one, one, one]);
  const both = compositeKit(base, uv, shade, home, away);
  assert.equal(hex([...both.slice(0, 3)]), home.primary);
  assert.equal(hex([...both.slice(4, 7)]), away.primary);
  assert.equal(hex([...both.slice(8, 11)]), home.secondary);
  assert.equal(hex([...both.slice(12, 15)]), away.secondary);
  const homeOnly = compositeKit(base, uv, shade, home);
  assert.equal(hex([...homeOnly.slice(0, 3)]), home.primary);
  assert.deepEqual([...homeOnly.slice(4, 7)], [4, 5, 6], 'no away kit: their fabric as painted');
  assert.deepEqual([...homeOnly.slice(12, 15)], [10, 11, 12], 'no away kit: their trim as painted');
  assert.ok(hasAwayKit(uv));
  assert.ok(!hasAwayKit(px([[0, 0, KIND_FABRIC, 255], [0, 0, KIND_TRIM, 255]])));
});

test('each B value is read as the code nearest to it', () => {
  const k = (b) => kindOf(b) && `${kindOf(b).away ? 'away' : 'home'} ${kindOf(b).trim ? 'trim' : 'fabric'}`;
  assert.equal(kindOf(0), null);
  assert.equal(kindOf(40), null);
  for (const [b, want] of [[KIND_FABRIC, 'home fabric'], [KIND_AWAY_FABRIC, 'away fabric'],
    [KIND_TRIM, 'home trim'], [KIND_AWAY_TRIM, 'away trim'], [110, 'home fabric'], [140, 'away fabric'], [255, 'away trim']]) {
    assert.equal(k(b), want, `B = ${b}`);
  }
});

test('maps of the wrong size are refused', () => {
  assert.throws(() => compositeKit(px([[0, 0, 0, 255]]), px([]), px([]), KIT_PRESETS[0]));
});

test('Surprise me always picks a kit that can be worn', () => {
  let a = 7;
  const rng = () => { a = (a * 16807) % 2147483647; return a / 2147483647; };
  const wearable = (p, s) => !kitsClash({ primary: p, secondary: p }, { primary: s, secondary: s });
  for (let k = 0; k < 200; k++) {
    const d = surpriseDesign(KIT_SWATCHES, wearable, rng);
    assert.ok(wearable(d.primary, d.secondary));
    assert.notEqual(d.primary, d.accent);
  }
});
