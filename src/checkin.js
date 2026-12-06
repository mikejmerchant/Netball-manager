/* CHECKING IN — "How are you getting on?"

   The coach can ask any player how she is, once a week. She answers with
   something light: a joke, a worry about the universe, her little brother,
   her K-pop idol. Every answer is chosen from what is really going on with
   her, so it is also a clue:

     - her MOOD sets the tone of the everyday answers (happy, settled, a bit
       low, properly fed up);
     - a REASON she is unhappy may come out directly (stuck on the bench,
       played out of position, fed up of losing, not improving, stood down,
       waiting for a chance);
     - her SITUATION may come up: playing up, back in the first team, new to
       the club, from another club, a big festival, Player of the Match;
     - her DEVELOPMENT shows through: getting better, stuck, or simply
       growing (she is a teenager);
     - her hidden OUTLOOK leaks out sideways: the girl with three clubs and an
       exam, the girl who has watched the Super League final four times.

   Nothing here changes anything in the game. It only reads. The answer is
   chosen by a hash of her id and the week, so asking again the same week
   gets the same answer, and the game's random stream is never touched.

   Lines: {n} her full name, {first} her first name, {pos} the bib she last
   played, {pref} the bib she thinks of as hers.
   Keep them light, kind and suitable for a twelve-year-old's game.

   THE DATABASE. Every line now lives in checkin-lines.js, indexed by the
   state she is in (mood:happy, reason:benched, temperament:nervy and so on),
   with a note on what each state tells the manager. The lines described above
   are all there, under the same state names and in the same order, so the
   lines a save remembers she has said still match. Besides mood, reasons,
   situation, development and her attitude to bibs, she now also lets slip:

     - her TEMPERAMENT: how she talks about close games, being behind, being
       ahead and the big matches (battler, front-runner, leader, steady,
       nervy, big-game player);
     - her WORK ETHIC: the girl who is always first in, and the one who
       turned up on the wrong day;
     - whether she is there for her FRIENDS rather than to climb;
     - how COMPETITIVE she is, and how a run of results is landing with her;
     - whether she is BORED of the same squad session week after week, or
       likes knowing what is coming;
     - her BEST FRIEND at the club, and whether they are apart;
     - her POTENTIAL as she sees her own story (a late bloomer, an early
       starter, a girl who is good at everything she tries);
     - how readily she UNDERSTANDS the game, and whether it arrives in a rush;
     - a bib that secretly suits her better than her own.

   NOT REPEATING. A squad checked in with every week would hear the same line
   again and again if each girl only avoided her own. So the club keeps a
   season's ledger of every line said: a line anybody has said this season is
   the last choice, and a state whose lines are all used is rarely picked.

   AGE. Some lines are only said by a girl at school, some only by a grown-up
   (see checkin-lines.js). */

import {
  outlookOf, attitudeToBibs, preferredPos, competitivenessOf, varietyOf, sessionAppetite,
  hiddenGemOf, bibQuartersOf, mateStatus, insightOf, epiphanyOf,
} from './engine.js';
import { CHECKIN_DB, linesOf } from './checkin-lines.js';

/* ---- how often each kind of state comes up ---------------------------------
   Mood is always there. A reason she is unhappy, or what is going on with her
   now, outweighs her personality, which is always true and so can wait: it
   comes through steadily over a season, never all at once. */
const WEIGHT = {
  mood: 3.4,
  reason: 3,
  attitude: 3,
  situation: 2.5,
  situationRare: 1.5,
  development: 2.5,
  growing: 0.7,
  streak: 2.5,
  winning: 1.6,
  bored: 3,
  friendApart: 2.6,
  temperament: 1.5,
  ethic: 1.2,
  drive: 1.0,
  compete: 1.1,
  variety: 0.8,
  friendTogether: 0.9,
  potential: 0.6,
  insight: 0.55,
  epiphany: 0.45,
  gem: 0.9,
};

/* Quarters in a bib before she has found out for herself whether it suits. */
const GEM_FOUND = 8;

/* How many of her own recent lines she remembers not to repeat. */
const OWN_MEMORY = 40;

/* ---- choosing ------------------------------------------------------------- */

/* A small deterministic hash: the same player in the same week always gets
   the same draw, and the game's random numbers are left alone. */
function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0) / 4294967296;
}

function moodBand(v) {
  if (v >= 65) return 'happy';
  if (v >= 45) return 'settled';
  if (v >= 30) return 'low';
  return 'unhappy';
}

/* What is going on with her, from what the game already knows. */
function signals(league, club, p) {
  const mor = (club.morale && club.morale[p.id]) || { value: 60, reasons: [] };
  const dev = club.dev && club.dev[p.id];
  const o = outlookOf(p);
  const inDev = (club.development || []).some((x) => x.id === p.id);
  const reasons = (mor.reasons || []).filter((r) => CHECKIN_DB[`reason:${r}`]);
  const improvements = dev ? dev.improvements || 0 : 0;
  const since = mor.checkInGains === undefined ? null : improvements - mor.checkInGains;
  /* Never "getting better" while she is marked as not improving. */
  const improving = !reasons.includes('stalled') && (since !== null ? since > 0
    : inDev ? !!(dev && dev.seasonImprovements > 0) : (mor.flatWeeks || 0) <= 1 && improvements > 0);
  const rec = league.clubRecords && league.clubRecords.players && league.clubRecords.players[p.id];
  const fest = club.festivalStats && club.festivalStats[p.id];
  const h = p.hidden || {};
  const gem = hiddenGemOf(p);
  const mate = mateStatus(club, p);
  /* The squad's session run only counts for a girl who trains with it. */
  const run = !inDev && club.sessionRun ? club.sessionRun.n : 0;
  const insight = insightOf(p);
  return {
    mor, band: moodBand(mor.value), reasons, improving,
    stalled: reasons.includes('stalled'),
    playingUp: !!p.playingUp,
    comeback: !inDev && !p.playingUp && (mor.stoodDown || 0) > 0,
    newcomer: inDev && (mor.devWeeks || 0) <= 3 && !(mor.stoodDown > 0),
    fromAnotherClub: !!o.movedClubs,
    busy: o.busy >= 0.6,
    keen: o.drive === 'ambitious' && mor.value >= 50,
    playerOfMatch: !!(rec && rec.potm > 0),
    festivalStar: !!(fest && ((fest.goals || 0) >= 10 || (fest.intercepts || 0) >= 5)),
    growing: (p.age || 12) >= 13 && (p.age || 12) <= 15,
    attitude: attitudeToBibs(p),
    awayFromHome: !!(mor.lastPlayedPos && mor.lastPlayedPos !== preferredPos(p)),
    /* Personality, and how it meets this week. */
    temperament: h.temperament || null,
    ethic: h.application ? h.application.ethic : null,
    drive: o.drive,
    compete: competitivenessOf(p),
    variety: varietyOf(p),
    bored: run > 0 && sessionAppetite(p, run) < 1,
    losingRun: (mor.lossRun || 0) >= 3 && !reasons.includes('losing'),
    winningRun: (mor.winRun || 0) >= 3,
    mate,
    potential: h.potential ? h.potential.shape : null,
    insight: insight >= 1.25 ? 'quick' : insight <= 0.75 ? 'slow' : null,
    epiphany: epiphanyOf(p) >= 0.4,
    gem: gem && bibQuartersOf(p, gem) < GEM_FOUND ? gem : null,
  };
}

/* The states that apply to her this week, each with how likely it is. */
function statesFor(s) {
  const out = [];
  const add = (tag, weight) => { if (CHECKIN_DB[tag]) out.push({ tag, weight }); };
  add(`mood:${s.band}`, WEIGHT.mood);
  for (const r of s.reasons) add(`reason:${r}`, WEIGHT.reason);
  for (const k of ['playingUp', 'comeback', 'newcomer', 'fromAnotherClub', 'busy', 'keen', 'playerOfMatch', 'festivalStar']) {
    if (s[k]) add(`situation:${k}`, k === 'playerOfMatch' || k === 'festivalStar' ? WEIGHT.situationRare : WEIGHT.situation);
  }
  if (s.improving) {
    const fedUp = s.band === 'low' || s.band === 'unhappy';
    add(fedUp ? 'dev:improvingLow' : 'dev:improving', WEIGHT.development);
  }
  if (s.growing) add('dev:growing', WEIGHT.growing);
  /* She only says it while she is playing away from her own bib. */
  if (s.awayFromHome) add(`attitude:${s.attitude}`, WEIGHT.attitude);

  if (s.losingRun) add(`streak:losing:${s.compete}`, WEIGHT.streak);
  if (s.winningRun) add('streak:winning', WEIGHT.winning);
  if (s.bored) add('variety:bored', WEIGHT.bored);
  if (s.mate) add(s.mate.together ? 'friend:together' : 'friend:apart', s.mate.together ? WEIGHT.friendTogether : WEIGHT.friendApart);

  if (s.temperament) add(`temperament:${s.temperament}`, WEIGHT.temperament);
  if (s.ethic === 'dedicated' || s.ethic === 'distracted') add(`ethic:${s.ethic}`, WEIGHT.ethic);
  if (s.drive === 'social') add('drive:social', WEIGHT.drive);
  if (s.compete !== 'ordinary') add(`compete:${s.compete}`, WEIGHT.compete);
  if (s.variety !== 'flexible' && !s.bored) add(`variety:${s.variety}`, WEIGHT.variety);
  if (s.potential && s.potential !== 'normal') add(`potential:${s.potential}`, WEIGHT.potential);
  if (s.insight) add(`insight:${s.insight}`, WEIGHT.insight);
  if (s.epiphany) add('insight:epiphany', WEIGHT.epiphany);
  if (s.gem) add('gem', WEIGHT.gem);
  return out;
}

/* Lines she can say from one state, by her age. */
function sayable(tag, age) {
  return linesOf(CHECKIN_DB[tag])
    .map((l, i) => ({ ...l, i }))
    .filter((l) => !l.age || (l.age === 'kid' ? age < 18 : age >= 18));
}

/* The club's ledger of lines said this season. */
function clubLedger(league, club) {
  if (!club.checkInLog || club.checkInLog.season !== league.seasonNo) {
    club.checkInLog = { season: league.seasonNo, seen: [] };
  }
  return club.checkInLog;
}

/* Check in with a player. Returns { text, repeat }. Once a week: asking again
   gives the same answer. Records only what it needs to avoid repeating itself. */
export function checkIn(league, club, player) {
  const key = `${league.seasonNo}:${league.week}`;
  const mor = club.morale[player.id] || (club.morale[player.id] = { value: 60, reasons: [] });
  if (mor.checkIn && mor.checkIn.key === key) return { text: mor.checkIn.text, repeat: true };

  const s = signals(league, club, player);
  const age = player.age ?? 12;
  const ledger = clubLedger(league, club);
  const clubSeen = new Set(ledger.seen);
  const ownSeen = new Set(mor.checkInSeen || []);

  /* Each state, with the lines she could say and which of them are fresh to
     the whole club this season. A state with nothing fresh left is kept, but
     rarely chosen. */
  const pools = statesFor(s)
    .map((st) => {
      const lines = sayable(st.tag, age);
      const fresh = lines.filter((l) => !clubSeen.has(`${st.tag}:${l.i}`));
      return { ...st, lines, fresh, w: st.weight * (fresh.length ? 1 : 0.1) };
    })
    .filter((pl) => pl.lines.length);

  /* Pick a state by weight. */
  const r1 = hash(`${player.id}:${key}:pool`);
  const total = pools.reduce((a, b) => a + b.w, 0);
  let acc = 0;
  let pool = pools[0];
  for (const pl of pools) { acc += pl.w / total; if (r1 < acc) { pool = pl; break; } }

  /* Then a line: one nobody at the club has said this season and she has not
     said lately; failing that, one she has not said lately; failing that, any. */
  const notMine = (l) => !ownSeen.has(`${pool.tag}:${l.i}`);
  const best = pool.fresh.filter(notMine);
  const choices = best.length ? best : pool.lines.filter(notMine).length ? pool.lines.filter(notMine) : pool.lines;
  const line = choices[Math.floor(hash(`${player.id}:${key}:line`) * choices.length)];

  const first = player.name.split(' ')[0];
  const text = line.t
    .replace(/\{n\}/g, player.name)
    .replace(/\{first\}/g, first)
    .replace(/\{pos\}/g, (s.mor && s.mor.lastPlayedPos) || player.pos)
    .replace(/\{pref\}/g, preferredPos(player))
    .replace(/\{mate\}/g, s.mate ? s.mate.mate.name.split(' ')[0] : 'her friend')
    .replace(/\{gem\}/g, s.gem || preferredPos(player));
  const said = `${pool.tag}:${line.i}`;
  mor.checkIn = { key, text, tag: pool.tag };
  mor.checkInSeen = [...(mor.checkInSeen || []), said].slice(-OWN_MEMORY);
  ledger.seen.push(said);
  mor.checkInGains = club.dev && club.dev[player.id] ? (club.dev[player.id].improvements || 0) : 0;
  return { text, repeat: false };
}

/* For tests and tuning: every line, so they can be checked for placeholders. */
export const ALL_CHECKIN_LINES = Object.values(CHECKIN_DB).flatMap((e) => linesOf(e).map((l) => l.t));

/* For tests and tuning: which states apply to a player this week. */
export function checkInStates(league, club, player) {
  return statesFor(signals(league, club, player)).map((st) => st.tag);
}
