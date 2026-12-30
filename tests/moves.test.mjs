/* Moves are learned from the squad sessions and used by themselves: there is
   no playbook to run (dyslexia log, V22). */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/engine.js';
import { UNDERSTANDING_KEYS } from '../src/content.js';
import { movesTaughtBy, practiseMoves, matchMoves, movesSeasonEnd, TRAINING } from '../src/career.js';

const club = () => ({ team: E.makeTeam(7, 'Us', 11, '#E2483D'), playbook: {} });

test('every move is taught by exactly one squad session', () => {
  for (const id of Object.keys(E.TACTICS)) {
    assert.ok(UNDERSTANDING_KEYS.includes(E.TACTICS[id].teaches));
    assert.equal(Object.keys(TRAINING).filter((k) => movesTaughtBy(k).includes(id)).length, 1, id);
  }
});

test('a session brings on one move at a time, says so once, and the match then has it', () => {
  const c = club();
  assert.deepEqual(matchMoves(c), { team: [], plays: [], player: {}, sharpness: {} });
  let weeks = 0, news = [];
  while (!news.length && weeks < 40) { news = practiseMoves(c, 'circle_work', null); weeks += 1; }
  assert.equal(news.length, 1);
  assert.ok(weeks >= 2 && weeks <= 8, `${weeks} weeks`);
  assert.equal(Object.keys(c.playbook).length, 1, 'only one move worked on');
  const [id] = Object.keys(c.playbook);
  const mm = matchMoves(c);
  assert.ok([...mm.team, ...mm.plays, ...Object.values(mm.player)].includes(id));
  const sharp = c.playbook[id].sharpness;
  practiseMoves(c, 'circle_work', null);
  assert.ok(c.playbook[id].sharpness > sharp, 'the same session keeps it sharp');
  movesSeasonEnd(c);
  assert.ok(c.playbook[id].sharpness >= 30);
});

test('other weeks teach no moves, and one begun in an older career is finished first', () => {
  const c = club();
  for (const k of ['shooting_drill', null, undefined, 'school_visit', 'plan_drill']) assert.deepEqual(practiseMoves(c, k, null), []);
  assert.deepEqual(c.playbook, {});
  c.playbook.screen_and_free = { progress: 90, learned: false, sharpness: 0, weeks: 5 };
  for (let k = 0; k < 4; k++) practiseMoves(c, 'circle_work', null);
  assert.ok(c.playbook.screen_and_free.learned);
});

test('with every move known, each bib carries only a habit it can use', () => {
  const c = club();
  for (const id of Object.keys(E.TACTICS)) c.playbook[id] = { progress: 100, learned: true, sharpness: 60, weeks: 9 };
  const mm = matchMoves(c);
  assert.equal(mm.plays.length, 5);
  assert.equal(mm.team.length, 2);
  for (const [pos, id] of Object.entries(mm.player)) assert.ok(E.TACTICS[id].forPos.includes(pos));
});
