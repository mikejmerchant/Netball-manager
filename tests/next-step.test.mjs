import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { nextStep } from '../src/next-step.js';

const step = (s) => { const n = nextStep(s); return n && n.id; };
const match = (x) => ({ quarter: 2, finished: false, awaitingLineup: false, ...x });

test('a week runs in order: session, training, team, match, review, award, finish', () => {
  assert.equal(step({}), 'session');
  assert.equal(step({ session: 'passing_drill' }), 'train');
  assert.equal(step({ trainingDone: true }), 'team');
  assert.equal(step({ trainingDone: true, lineupReady: true }), 'play');
  assert.equal(step({ match: match() }), 'watch');
  assert.equal(step({ match: match({ awaitingLineup: true }) }), 'seven');
  assert.equal(step({ match: match({ awaitingLineup: true }), lineupReady: true }), 'quarter');
  assert.equal(step({ match: match({ finished: true }) }), 'review');
  assert.equal(step({ match: match({ finished: true }), recap: {} }), 'award');
  assert.equal(step({ match: match({ finished: true }), recap: {}, awarded: true }), 'finish');
});

test('what stops the week comes first', () => {
  assert.equal(step({ squadIssue: 'Too many players.', session: 'passing_drill' }), 'squads');
  assert.equal(step({ seasonReport: {}, seasonOver: true, trainingDone: true }), 'season');
  assert.equal(step({ seasonOver: true }), null);
});

test('everything it points at is on a screen, and every page it opens exists', () => {
  const app = fs.readFileSync(new URL('../src/app.jsx', import.meta.url), 'utf8') + fs.readFileSync(new URL('../src/MatchBars.jsx', import.meta.url), 'utf8');
  const all = [{}, { session: 'x' }, { squadIssue: 'x' }, { trainingDone: true }, { trainingDone: true, lineupReady: true }, { seasonReport: {} },
    { match: match({ finished: true }) }, { match: match({ finished: true }), recap: {} }, { match: match({ finished: true }), recap: {}, awarded: true },
    { match: match({ awaitingLineup: true }) }].map(nextStep);
  for (const n of all) {
    if (n.target) assert.ok(app.includes(`data-next-target="${n.target}"`), n.target);
    assert.ok(app.includes(`tab: '${n.tab}'${n.view ? `, view: '${n.view}'` : ''}`), n.tab);
  }
});
