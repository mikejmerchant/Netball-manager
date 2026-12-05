/* The reading modes (src/theme.js).

   Classic mode must hand every value back unchanged: that is what keeps the
   classic game identical to the pixel. Dyslexia mode must give every text
   colour the screens use at least 4.5:1 contrast against the page, the
   panels and raised surfaces, in every background tint. The colours are read
   from src/app.jsx itself, so a new colour added to a screen is checked
   without anyone remembering to list it. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  setReading, fg, bg, bd, ac, fs as size, ft, ls, tt, fst, lh, up, prose, wd, contrast, palette, TINTS,
} from '../src/theme.js';

const src = fs.readFileSync(new URL('../src/app.jsx', import.meta.url), 'utf8');
const used = (fn) => [...new Set([...src.matchAll(new RegExp(`\\b${fn}\\('(#[0-9A-Fa-f]{6})'\\)`, 'g'))].map((m) => m[1]))];
const TEXT = [...new Set([...used('fg'), ...used('ac')])];
// Colours that reach the screen from the game's data rather than app.jsx.
const DATA = ['#E2483D', '#EE7A3A', '#E8B33C', '#F2E6C9', '#5FB39A', '#3E8FC4', '#6C63C4', // positions
  '#D08A7A', '#C9A34E', '#8FA8C4', '#9A8B6E', '#A89A7C',                                  // absence reasons
  '#7FD3A0', '#8FC7E8', '#E5A99B', '#D9C48A', '#E3C98A', '#A8977A', '#E8C87A', '#F0D78C', // commentary
  '#9FD8A8', '#C4B49A', '#A8C0D8'];                                                       // session report

test('classic mode changes nothing', () => {
  setReading({ on: false, tint: 'cream', font: 'verdana' });
  for (const c of [...TEXT, ...used('bg'), ...used('bd')]) {
    assert.equal(fg(c), c); assert.equal(bg(c), c); assert.equal(bd(c), c); assert.equal(ac(c), c);
  }
  assert.equal(size(11), 11);
  assert.equal(ft('700 12px ui-sans-serif'), '700 12px ui-sans-serif');
  assert.equal(ls('1.2px'), '1.2px');
  assert.equal(tt('uppercase'), 'uppercase');
  assert.equal(fst('italic'), 'italic');
  assert.equal(lh(1.4), 1.4);
  assert.equal(up('NEW GAME'), 'NEW GAME');
  assert.equal(prose('Then press RUN THIS WEEK’S TRAINING.'), 'Then press RUN THIS WEEK’S TRAINING.');
  assert.equal(wd(22), 22);
});

for (const { id } of TINTS) {
  test(`dyslexia mode, ${id}: every text colour reads at 4.5:1 or better`, () => {
    setReading({ on: true, tint: id, font: 'verdana' });
    const P = palette();
    const surfaces = [P.page, P.panel, P.raised];
    const failures = [];
    for (const c of [...TEXT, ...DATA]) {
      for (const role of [fg, ac]) {
        const out = role(c);
        // Dark text meant for bright buttons is checked on those buttons below.
        if (!P.light && out === P.onBright) continue;
        for (const s of surfaces) {
          const r = contrast(out, s);
          if (r < 4.5) failures.push(`${c} → ${out} on ${s}: ${r.toFixed(2)}`);
        }
      }
    }
    assert.deepEqual(failures, []);
  });

  test(`dyslexia mode, ${id}: button text reads on the button`, () => {
    setReading({ on: true, tint: id, font: 'verdana' });
    // The primary button: amber, with the darkest text on it.
    assert.ok(contrast(fg('#191510'), bg('#C08A3E')) >= 4.5);
    // An ordinary button.
    assert.ok(contrast(fg('#C4B49A'), bg('#2A2319')) >= 4.5);
  });
}

test('dyslexia mode: green and red never carry meaning', () => {
  setReading({ on: true, tint: 'cream', font: 'verdana' });
  const hue = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    if (d < 0.08) return null; // grey enough not to have a hue
    if (max === r) return (60 * ((g - b) / d) + 360) % 360;
    if (max === g) return 60 * ((b - r) / d) + 120;
    return 60 * ((r - g) / d) + 240;
  };
  // Good news, bad news and the top and bottom of the skill scale.
  for (const c of ['#9FD8A8', '#7FD3A0', '#4E9B6A', '#7FA98A']) {
    const h = hue(ac(c));
    assert.ok(h >= 190 && h <= 230, `${c} → ${ac(c)} should be blue, hue ${h}`);
  }
  for (const c of ['#E5A99B', '#B44A3E', '#D08A7A', '#E5645A']) {
    const h = hue(ac(c));
    assert.ok(h >= 10 && h <= 35, `${c} → ${ac(c)} should be orange, hue ${h}`);
  }
});

test('dyslexia mode: type', () => {
  setReading({ on: true, tint: 'cream', font: 'verdana' });
  for (const px of [8, 9, 10, 11, 12, 13]) assert.ok(size(px) >= 14, `${px}px → ${size(px)}`);
  assert.ok(size(9) >= 15);
  assert.ok(size(12) >= 17);
  assert.equal(tt('uppercase'), 'none');
  assert.equal(fst('italic'), 'normal');
  assert.ok(lh(1.3) >= 1.5);
  assert.match(ft('700 12px ui-sans-serif'), /^700 17px Verdana/);
  assert.equal(up('NEW GAME'), 'New game');
  assert.equal(up('PLAY UP'), 'Play up');
  assert.equal(up('GS'), 'GS');
  assert.equal(up('START QUARTER 2'), 'Start quarter 2');
  assert.equal(prose('Then press RUN THIS WEEK’S TRAINING.'), 'Then press Run this week’s training.');
  assert.equal(prose('The GS and GA may shoot.'), 'The GS and GA may shoot.');
  setReading({ on: true, tint: 'cream', font: 'opendyslexic' });
  assert.match(ft('700 12px ui-sans-serif'), /OpenDyslexic/);
  setReading({ on: false, tint: 'cream', font: 'verdana' });
});
