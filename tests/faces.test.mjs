/* Every girl at the club has her own face, and keeps it. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/engine.js';
import { assignFaces, faceOf, FACES } from '../src/faces.js';

test('every girl at the club gets a different face', () => {
  const you = E.playerClub(E.makeLeague(7));
  assert.equal(assignFaces(you), true);
  const members = [...you.team.players, ...(you.development || [])];
  const faces = members.map((p) => faceOf(you, p));
  assert.ok(faces.every((f) => FACES.includes(f)));
  assert.equal(new Set(faces).size, members.length);
});

test('faces stay put, and a leaver gives hers back', () => {
  const you = E.playerClub(E.makeLeague(9));
  assignFaces(you);
  const before = { ...you.faces };
  assert.equal(assignFaces(you), false, 'nothing to do the second time');
  const gone = you.team.players.pop();
  const newcomer = { ...you.team.players[0], id: 'new-girl' };
  you.team.players.push(newcomer);
  assert.equal(assignFaces(you), true);
  assert.equal(you.faces[gone.id], undefined);
  for (const p of you.team.players.filter((q) => q.id !== 'new-girl')) assert.equal(you.faces[p.id], before[p.id]);
  const all = Object.values(you.faces);
  assert.equal(new Set(all).size, all.length);
});
