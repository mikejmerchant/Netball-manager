import test from 'node:test';
import assert from 'node:assert/strict';
import { briefSuits, INSTRUCTIONS, coachJudgement, COACH_JUDGE_MAX } from '../src/content.js';
import { aiBriefsFor } from '../src/emulate-match.js';

const girl = (id, attr, understanding = {}) => ({ id, attr: { accuracy: 10, feed: 10, vision: 10, decisions: 10, leading: 10, holding: 10, marking: 10, intercepting: 10, speed: 10, stamina: 10, ...attr }, understanding });
const coached = (players, experience) => ({ name: 'T', coach: { name: 'T', quality: 0.6, experience }, players });

test('no brief suits an all-round average girl', () => {
  const g = girl('a', {});
  for (const k of Object.keys(INSTRUCTIONS)) for (const pos of INSTRUCTIONS[k].forPos) assert.ok(briefSuits(k, g, pos) < 0.2, `${k} at ${pos}`);
});

test('each brief answers its own weakness, and costs or wastes a girl without it', () => {
  assert.ok(briefSuits('take_the_safe_ball', girl('a', { accuracy: 5, feed: 5 }), 'C') > 0.5);
  assert.ok(briefSuits('take_the_safe_ball', girl('a', { accuracy: 16, feed: 16 }), 'C') < 0);
  assert.ok(briefSuits('wait_for_the_better_ball', girl('a', { vision: 5 }), 'C') > 0.5);
  assert.ok(briefSuits('wait_for_the_better_ball', girl('a', { vision: 5, decisions: 3 }), 'C') < briefSuits('wait_for_the_better_ball', girl('a', { vision: 5 }), 'C'));
  assert.ok(briefSuits('throw_it_early', girl('a', { decisions: 5, accuracy: 15 }), 'C') > 0.5);
  assert.ok(briefSuits('throw_it_early', girl('a', { decisions: 5, accuracy: 6 }), 'C') < 0);
  assert.ok(briefSuits('stay_goalside', girl('a', { speed: 7 }), 'GD', girl('k', { speed: 15 })) > 0.5);
  assert.ok(briefSuits('stay_goalside', girl('a', { speed: 15 }), 'GD', girl('k', { speed: 9 })) < 0);
  assert.ok(briefSuits('front_her', girl('a', { marking: 15, intercepting: 9 }, { denyFront: 0 }), 'GD') > 0.5);
  assert.ok(briefSuits('front_her', girl('a', { marking: 15, intercepting: 9 }, { denyFront: 3 }), 'GD') < briefSuits('front_her', girl('a', { marking: 15, intercepting: 9 }, { denyFront: 0 }), 'GD'));
  assert.ok(briefSuits('force_her_weak_side', girl('a', {}), 'GD', girl('k', { leading: 17 })) > 0.5);
  assert.ok(briefSuits('force_her_weak_side', girl('a', {}), 'GD', girl('k', { leading: 9, accuracy: 9 })) < 0);
  const slowC = { mates: { C: girl('c', { decisions: 5, vision: 6 }), WD: girl('wd', { decisions: 6, vision: 7 }) } };
  const sharpC = { mates: { C: girl('c', { decisions: 16, vision: 15 }), WD: girl('wd', { decisions: 15, vision: 15 }) } };
  assert.ok(briefSuits('show_for_it', girl('a', {}), 'WA', null, slowC) > 0.5);
  assert.ok(briefSuits('show_for_it', girl('a', {}), 'WA', null, sharpC) < 0);
  assert.ok(briefSuits('work_the_circle', girl('a', { holding: 8 }), 'GS', girl('k', { marking: 15 })) > 0.5);
});

test('a coach\'s judgement grows with experience and never passes 80%', () => {
  const j = (e) => coachJudgement(coached([girl('a', {})], e));
  assert.ok(j(0) < j(5) && j(5) < j(10) && j(10) < j(20));
  assert.ok(j(0) >= 0.25 && j(0) <= 0.35, `new coach ${j(0)}`);
  assert.ok(j(1000) <= COACH_JUDGE_MAX && COACH_JUDGE_MAX <= 0.8);
});

test('seeing it, an AI coach briefs by suitability, within reach, and leaves a bib without one if nothing suits', () => {
  const weak = girl('c', { accuracy: 5, feed: 5 }, { ballChoice: 0 });
  const average = girl('wa', {}, { ballChoice: 3, leadTiming: 3, transition: 3, spacing: 3 });
  const beyond = girl('wd', { vision: 4 }, { transition: 0 });   // look up first is tier 2: beyond her
  const team = coached([weak, average, beyond], 1000);
  let safe = 0, waBrief = 0;
  for (let seed = 0; seed < 200; seed++) {
    const out = aiBriefsFor(team, { C: 'c', WA: 'wa', GD: 'wd' }, seed);
    if (out.C === 'take_the_safe_ball') safe++;
    if (out.WA) waBrief++;
    assert.notEqual(out.GD, 'look_up_first');
  }
  /* Right at most four times in five, plus the odd lucky guess. */
  assert.ok(safe / 200 > 0.7 && safe / 200 < 0.9, `safe ball ${safe / 200}`);
  assert.ok(waBrief / 200 < 0.25, `the average WA briefed ${waBrief / 200}`);
});
