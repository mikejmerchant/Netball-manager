/* Expected weekly progress each squad session gives each starter, by currency.
   rng = 0.5 is the expectation of every roll in trainPlayer (all are linear in it). */
import fs from 'fs';
import * as E from '../../../src/engine.js';
const COND = 75;
function stream(n){const o=new Uint8Array(n);let a=0x5EA1ED;for(let i=0;i<n;i++){a=(a+0x6D2B79F5)>>>0;let t=Math.imul(a^(a>>>15),a|1);t^=t+Math.imul(t^(t>>>7),t|61);o[i]=((t^(t>>>14))>>>0)&0xFF;}return o;}
const un=(x)=>{ if (Array.isArray(x)) return x.map(un); if(!x||typeof x!=='object') return x; const o={}; for(const [k,v] of Object.entries(x)) o[k]= (typeof v==='string'&&v.startsWith('nm1:'))? un((()=>{const b=Buffer.from(v.slice(4),'base64');const kk=stream(b.length);for(let i=0;i<b.length;i++)b[i]^=kk[i];return JSON.parse(b.toString('utf8'));})()) : un(v); return o; };

const clubs = [];
for (const s of [101, 202, 303]) for (const c of E.makeLeague(s).clubs) clubs.push({ src: 'gen', c });
if (process.argv[2]) {
  const save = un(JSON.parse(fs.readFileSync(process.argv[2])));
  clubs.push({ src: 'save', c: save.league.clubs.find((c) => c.isPlayer) });
}

/* Mirrors CONCEPT_UNIT in emulate-match.js. */
const UNIT = { denyFront: ['GK', 'GD', 'WD'], helpCover: ['GK', 'GD', 'WD', 'C'], reboundBox: ['GK', 'GD'],
  switching: ['GK', 'GD', 'WD', 'C'], circleWork: ['GS', 'GA'], leadTiming: ['GS', 'GA', 'WA', 'C'] };
function weekGains(club, session, slot = 'team') {
  const lineup = E.aiLineup(club.team, Object.fromEntries(club.team.players.map((p) => [p.id, { status: 'fit', condition: COND }])), null);
  const out = { attr: {}, und: {}, undPos: {}, lapse: {} };  // undPos[pos][k]: her share of und[k]  // attr[pos][a] points; und[k] = gain in unit-mean tierFactor; lapse[pos][l] fraction
  for (const pos of E.POS_ORDER) {
    const p0 = club.team.players.find((x) => x.id === lineup[pos]); if (!p0) continue;
    const p = structuredClone(p0), dev = structuredClone(club.dev[p0.id] || E.newDevelopment(p0));
    const before = { attr: { ...p.attr }, sp: { ...dev.skillProg }, u: { ...p.understanding }, tp: { ...dev.tierProg }, lp: { ...dev.lapseProg }, lapses: [...p.lapses] };
    E.trainPlayer(() => 0.5, p, dev, { status: 'fit', condition: COND }, slot === 'team' ? session : null, slot === 'team' ? null : session);
    out.attr[pos] = {};
    for (const a of Object.keys(p.attr)) {
      const d = (p.attr[a] - before.attr[a]) + ((dev.skillProg[a] || 0) - (before.sp[a] || 0)) / 100;
      if (Math.abs(d) > 1e-9) out.attr[pos][a] = d;
    }
    for (const k of E.UNDERSTANDING_KEYS) {
      const t0 = before.u[k] ?? 0, t1 = p.understanding[k] ?? 0;
      const prog = (t1 - t0) * 100 + ((dev.tierProg[k] || 0) - (before.tp[k] || 0));
      if (prog <= 0) continue;
      const tf = (E.tierFactor(Math.min(3, t0 + 1)) - E.tierFactor(t0)) * prog / 100;
      const unit = UNIT[k] || E.POS_ORDER;
      if (!unit.includes(pos)) continue;
      out.und[k] = (out.und[k] || 0) + tf / unit.length;
      (out.undPos[pos] ||= {})[k] = tf / unit.length;
    }
    out.lapse[pos] = {};
    for (const l of before.lapses) {
      const prog = p.lapses.includes(l) ? ((dev.lapseProg[l] || 0) - (before.lp[l] || 0)) / 100 : 1 - (before.lp[l] || 0) / 100;
      if (prog > 0) out.lapse[pos][l] = prog;
    }
  }
  return out;
}
const sessions = E.TRAINING_KEYS;
const res = {};
for (const slot of ['team', 'indiv']) for (const s of sessions) {
  for (const { src, c } of clubs) {
    const g = weekGains(c, s, slot);
    (res[`${slot}|${s}|${src}`] ||= []).push(g);
  }
}
fs.writeFileSync(new URL('./gains.json', import.meta.url), JSON.stringify(res));
console.log('ok', Object.keys(res).length);
