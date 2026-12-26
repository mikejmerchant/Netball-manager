/* The professional club: the board's offer, the budget, contracts, signings
   and the debt rule. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as K from '../src/engine.js';

const national = () => { const L = K.makeLeague(7, 0, 3); L.squads = true; return L; };

test('the board offers to go professional only in the National League, at the start of a season', () => {
  const local = K.makeLeague(7, 0, 0);
  assert.equal(K.proOffer(local).open, false);
  assert.equal(K.isPro(local), false);
  const L = national();
  assert.equal(K.proOffer(L).open, true);
  L.week = 3;
  assert.equal(K.proOffer(L).open, false);
});

test('going professional puts the first team on contracts and funds the club', () => {
  const L = national();
  const r = K.goPro(L);
  assert.ok(r.ok);
  assert.ok(K.isPro(L));
  const you = K.playerClub(L);
  for (const p of K.registeredOf(you)) assert.equal(K.contractOf(L, p.id).wage, K.askingWage(p));
  assert.equal(L.finance.balance, K.START_FUND + K.PRO_DIVISIONS.D2.sponsor);
  assert.equal(K.goPro(L).ok, false);
});

test('the asking wage rises with ability', () => {
  const L = national();
  const ps = K.signingTargets(L).map((t) => t.player);
  const best = ps[0], worst = ps[ps.length - 1];
  assert.ok(K.askingWage(best) > K.askingWage(worst));
  assert.ok(K.askingWage(worst) >= 2000);
});

test('a signing needs a professional club, a window and room; an answer is given once a window', () => {
  const L = national();
  const id = K.signingTargets(L)[0].player.id;
  assert.equal(K.offerContract(L, id).ok, false);           // not professional
  K.goPro(L);
  assert.match(K.offerContract(L, id).error, /full/);        // twelve in the first team
  const you = K.playerClub(L);
  K.standDown(L, K.registeredOf(you).at(-1).id);
  let signed = null;
  for (const t of K.signingTargets(L)) {
    const r = K.offerContract(L, t.player.id, 3);
    assert.ok(r.ok);
    assert.match(K.offerContract(L, t.player.id, 3).error || '', /answer|full/);
    if (r.signed) { signed = t; break; }
  }
  assert.ok(signed, 'someone signs');
  assert.ok(K.registeredOf(you).some((p) => p.id === signed.player.id));
  assert.ok(!signed.club.team.players.some((p) => p.id === signed.player.id));
  assert.ok(K.registeredOf(signed.club).length >= K.FIRST_TEAM_MIN);
  const k = K.contractOf(L, signed.player.id);
  assert.equal(k.wage, signed.asking);
  assert.equal(k.until, L.seasonNo + 2);
  assert.equal(k.signedFrom, signed.club.name);
});

test('a stood-down player stops being paid', () => {
  const L = national();
  K.goPro(L);
  const you = K.playerClub(L);
  const p = K.registeredOf(you).at(-1);
  const before = K.wageBill(L);
  K.standDown(L, p.id);
  assert.equal(K.contractOf(L, p.id), null);
  assert.equal(K.wageBill(L), before - K.askingWage(p));
});

test('two seasons in debt take the club back to semi-professional', () => {
  const L = national();
  K.goPro(L);
  L.finance.balance = -50000;
  let rep = K.advanceSeason(L);
  assert.equal(rep.finance.debtSeasons, 1);
  assert.ok(K.isPro(L));
  L.finance.balance = -50000;
  rep = K.advanceSeason(L);
  assert.ok(rep.finance.dropped);
  assert.equal(K.isPro(L), false);
  assert.ok(K.registeredOf(K.playerClub(L)).length >= K.FIRST_TEAM_MIN);
  assert.equal(K.proOffer(L).open, false);                   // not the season after
});

test('a semi-professional club has no money to move', () => {
  const L = national();
  const rep = K.advanceSeason(L);
  assert.equal(rep.finance, null);
  assert.equal(K.wageBill(L), 0);
});
