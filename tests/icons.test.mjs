/* A picture whose name is misspelt draws nothing, and no error says so. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { SKILL_GROUPS, TRAINING } from '../src/career.js';
import { INSTRUCTIONS } from '../src/content.js';

const read = (f) => fs.readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
const icons = read('icons.jsx');
const app = read('app.jsx');
const glyphs = new Set([...icons.slice(icons.indexOf('const GLYPHS'), icons.indexOf('\n};')).matchAll(/^ {2}([a-z0-9]+): </gm)].map((m) => m[1]));
const block = (from) => { const i = app.indexOf(from); return app.slice(i, app.indexOf('\n];', i)); };

test('every picture the game asks for by name is drawn', () => {
  const nav = block('const NAV = [');
  const asked = [
    ...[...nav.matchAll(/\{ id: '(\w+)'/g)].map((m) => m[1]),
    ...[...nav.matchAll(/icon: '(\w+)'/g)].map((m) => m[1]),
    ...[...block('const TRAINING_AREAS = [').matchAll(/icon: '(\w+)'/g)].map((m) => m[1]),
    ...[...app.matchAll(/<Icon name="(\w+)"/g)].map((m) => m[1]),
    // Chosen while the game runs.
    'pause', 'play', 'speed1', 'speed2', 'speed3', 'balanced', 'attack', 'defence', 'commentary', 'stats', 'notebook', 'help', 'review', 'speak', 'stop',
  ];
  assert.ok(asked.length > 30);
  assert.deepEqual(asked.filter((n) => !glyphs.has(n)), []);
});

test('every page is under one tab, and there are at most six tabs', () => {
  const nav = block('const NAV = [');
  assert.ok([...nav.matchAll(/\{ id: '/g)].length <= 6);
  const pages = [...nav.matchAll(/\{ tab: '(\w+)'(?:, view: '(\w+)')?/g)].map((m) => `${m[1]}:${m[2] || ''}`);
  assert.equal(new Set(pages).size, pages.length);
});

test('every match instruction has a picture, and every sign for how well she can do it is drawn', () => {
  const i = icons.indexOf('const INSTRUCTION_DRAWINGS = {');
  const drawn = [...icons.slice(i, icons.indexOf('\n};', i)).matchAll(/^ {2}(\w+): \(pos\)/gm)].map((m) => m[1]);
  assert.deepEqual(drawn.sort(), ['none', ...Object.keys(INSTRUCTIONS)].sort());
  assert.deepEqual(['can', 'half', 'cannot', 'up', 'down'].filter((n) => !glyphs.has(n)), []);
});

test('every squad session has a picture', () => {
  const i = icons.indexOf('const TRAINING_DRAWINGS = {');
  const drawn = [...icons.slice(i, icons.indexOf('\n};', i)).matchAll(/^ {2}(\w+): </gm)].map((m) => m[1]);
  assert.deepEqual(drawn.sort(), Object.keys(TRAINING).sort());
});

test('every skill has a picture and a short name, and every skill area a picture and a colour', () => {
  const keysOf = (name) => {
    const i = app.indexOf(`const ${name} = {`);
    return [...app.slice(i, app.indexOf('};', i)).matchAll(/(\w+): '/g)].map((m) => m[1]).sort();
  };
  const skills = SKILL_GROUPS.flatMap((g) => g.keys).sort();
  const areas = SKILL_GROUPS.map((g) => g.label).sort();
  assert.deepEqual(keysOf('SKILL_EMOJI'), skills);
  assert.deepEqual(keysOf('BOARD_ABBR'), skills);
  assert.deepEqual(keysOf('AREA_EMOJI'), areas);
  assert.deepEqual(keysOf('AREA_COLOUR'), areas);
});
