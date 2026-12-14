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
       the club, from another club, a big festival, Players' Player of the Match;
     - her DEVELOPMENT shows through: getting better, stuck, or simply
       growing (she is a teenager);
     - her hidden OUTLOOK leaks out sideways: the girl with three clubs and an
       exam, the girl who has watched the Super League final four times.

   Nothing here changes anything in the game. It only reads. The answer is
   chosen by a hash of her id and the week, so asking again the same week
   gets the same answer, and the game's random stream is never touched.

   Lines: {n} her full name, {first} her first name, {pos} the bib she last
   played, {pref} the bib she thinks of as hers.
   Keep them light and kind.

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

   AGE. Some lines are only said by a younger player, some only by an older one
   (see checkin-lines.js). */

import {
  outlookOf, attitudeToBibs, isAllRounder, preferredPos, competitivenessOf, varietyOf, sessionAppetite,
  hiddenGemOf, bibQuartersOf, mateStatus, insightOf, epiphanyOf,
  birthTermOf, seasonOfYear, clamp, VETERAN_AGE,
  rivalStatus, captainOf, captainFit, mentorOf, menteeOf, mentoringFeel, isJoker, squadMix,
  arcProgress, recentArcChange, nudgeArc, replyTrust,
  createExpectation, withdrawExpectations, noticeFromReply, cushionHardMoment,
} from './engine.js';
import { CHECKIN_DB, REPLY_DB, ROLE_DB, linesOf } from './checkin-lines.js';
import { logEntry, latestEntry, addReply } from './notebook.js';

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
  event: 3,
  eventResult: 2,
  promise: 3.5,
  promiseWaiting: 2.5,
  milestone: 3,
  rival: 1.6,
  rivalSettled: 2.4,
  captain: 2,
  captaincy: 0.8,
  mentoring: 1.8,
  joker: 1.2,
  squad: 2.6,
  arcChanged: 3,
  arcToward: 1.3,
};

/* A change, by what caused it, to the state she talks about it from. */
const ARC_CHANGED = { calm: 'calm', grit: 'grit', scar: 'scar', lead: 'lead', focus: 'focusUp', dedicated: 'dedicated', neglect: 'neglect', open: 'open' };

/* Weeks after losing the armband that she still talks about it. */
const FORMER_CAPTAIN_WEEKS = 4;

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
    // She has been Players' Player of the Match (chosen by the other team).
    playerOfMatch: !!(rec && rec.ppom > 0),
    festivalStar: !!(fest && ((fest.goals || 0) >= 10 || (fest.intercepts || 0) >= 5)),
    growing: false,   // adults have stopped growing; the state is kept for old line keys
    attitude: attitudeToBibs(p),
    awayFromHome: !isAllRounder(p) && !!(mor.lastPlayedPos && mor.lastPlayedPos !== preferredPos(p)),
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
    lastMatch: lastWeeksMatch(league, mor),
    birthday: league.seasonNo > 1 && league.week <= 3 && birthTermOf(p) === seasonOfYear(league.seasonNo - 1),
    age: p.age ?? 12,
    ...relationSignals(league, club, p, mor),
    arcToward: Object.entries(arcProgress(p)).filter(([, v]) => v >= 0.5 && v < 1).map(([k]) => k),
    arcChanged: recentArcChange(p, league),
    promises: promisesOnHerMind(league, mor),
    heard: heardOnHerMind(league, club, mor),
  };
}

/* How something you told her turned out, while it is still on her mind
   (career.js, promiseNews). Saying it clears it. */
const PROMISE_NEWS_WEEKS = 3;
const PROMISE_FIRST = 0.75;
function promiseTag(n) {
  if (n.result === 'surprise') return 'surprise';
  if (n.result === 'waiting') return 'promise:waiting';
  return `promise:${n.result}:${n.kind}`;
}
function promisesOnHerMind(league, mor) {
  const per = (league.fixtures && league.fixtures.length) || 14;
  return (mor.promiseNews || [])
    .filter((n) => (league.seasonNo - n.seasonNo) * per + (league.week - n.week) <= PROMISE_NEWS_WEEKS)
    .map(promiseTag);
}

/* What she heard happened to another girl (career.js, spreadEvent), while it
   is still on her mind: the girl it happened to, and whether the captain
   told everyone. Saying it clears it. */
function heardOnHerMind(league, club, mor) {
  const n = mor.heardNews;
  if (!n) return null;
  const per = (league.fixtures && league.fixtures.length) || 14;
  if ((league.seasonNo - n.seasonNo) * per + (league.week - n.week) > PROMISE_NEWS_WEEKS) return null;
  const source = [...club.team.players, ...(club.development || [])].find((x) => x.id === n.from);
  if (!source) return null;
  return { tag: n.via === 'squad' ? `heard:captain:${n.said}` : `heard:${n.said}`, source };
}

/* Her rival, the captain, who looks after her and whom she looks after, and
   what the squad's mix did after a defeat. */
function relationSignals(league, club, p, mor) {
  const rival = rivalStatus(club, p);
  const cap = captainOf(club);
  const fc = mor.formerCaptain;
  const formerWeeks = fc ? (league.seasonNo - fc.seasonNo) * 14 + (league.week - fc.week) : Infinity;
  const lm = lastWeeksMatch(league, mor);
  const inFirst = club.team.players.some((x) => x.id === p.id);
  const mix = lm && lm.us < lm.them && inFirst ? squadMix(club, 'loss') : null;
  return {
    rival,
    captain: cap,
    isCaptain: !!(cap && cap.id === p.id),
    captainSuits: cap ? captainFit(cap) >= 0 : null,
    formerCaptain: fc && formerWeeks <= FORMER_CAPTAIN_WEEKS && !(cap && cap.id === p.id) ? (fc.relieved ? 'relieved' : 'stripped') : null,
    mentor: mentorOf(club, p),
    mentee: menteeOf(club, p),
    mentoringFeel: menteeOf(club, p) ? mentoringFeel(p) : null,
    joker: isJoker(p),
    bickering: !!(mix && mix.bickering),
    jokerLift: mix && mix.joker && mix.joker.id !== p.id ? mix.joker : null,
    inFirst,
  };
}

/* Last Saturday, if it was last week's match: what happened to her in it
   (career.js, noteMatchForCheckIn). Older news is not news. */
function lastWeeksMatch(league, mor) {
  const m = mor.lastMatch;
  if (!m || m.seasonNo !== league.seasonNo || league.week - m.week !== 1) return null;
  return m;
}

const ORDINAL = ['', 'first', 'second', 'third', 'fourth'];
const firstName = (p) => p.name.split(' ')[0];
/* Another girl as she would name her: by first name, unless they share one. */
const nameBeside = (other, self) => (firstName(other) === firstName(self) ? other.name : firstName(other));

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
  /* An all-rounder says so whenever she likes: it is no secret. */
  if (s.attitude === 'allrounder') add('attitude:allrounder', WEIGHT.attitude);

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

  /* Last Saturday, and what the manager did with her. */
  const m = s.lastMatch;
  if (m) {
    if (m.potm) add('event:potm', WEIGHT.event);
    if (m.goals >= 10) add('event:shooting', WEIGHT.event);
    if (m.intercepts >= 4) add('event:defending', WEIGHT.event);
    if (m.dropped) add('event:dropped', WEIGHT.event);
    if (m.takenOffAfter) {
      const relaxed = s.compete === 'easygoing' || s.drive === 'social';
      add(relaxed ? 'event:takenOff:fine' : 'event:takenOff:minds', WEIGHT.event);
    }
    if (m.cameOnAt) add('event:cameOn', WEIGHT.event);
    if (m.bibs.length >= 2) add('event:movedBib', WEIGHT.event);
    if (m.milestone) add('milestone:quarters', WEIGHT.milestone);
    if (m.quarters > 0 || m.dropped) {
      const margin = m.us - m.them;
      if (margin >= 10) add('event:bigWin', WEIGHT.eventResult);
      else if (margin <= -10) add('event:heavyLoss', WEIGHT.eventResult);
      else if (margin < 0 && margin >= -3) add('event:narrowLoss', WEIGHT.eventResult);
      else if (margin > 0 && margin <= 3) add('event:narrowWin', WEIGHT.eventResult);
    }
  }
  if (s.birthday) add('milestone:birthday', WEIGHT.milestone);

  /* The people around her. */
  if (s.rival) add(`rival:${s.rival.state}`, s.rival.state === 'neck' ? WEIGHT.rival : WEIGHT.rivalSettled);
  if (s.isCaptain) add(s.captainSuits ? 'captain:thriving' : 'captain:burden', WEIGHT.captain);
  else if (s.captain && s.inFirst) add(s.captainSuits ? 'captaincy:good' : 'captaincy:poor', WEIGHT.captaincy);
  if (s.formerCaptain) add(`captain:${s.formerCaptain}`, WEIGHT.captain);
  if (s.mentor) add(s.mentor.quality >= 0.6 ? 'mentee:good' : 'mentee:poor', WEIGHT.mentoring);
  if (s.mentee) add(`mentor:${s.mentoringFeel}`, WEIGHT.mentoring);
  if (s.joker) add('joker', WEIGHT.joker);
  if (s.bickering) add('squad:bickering', WEIGHT.squad);
  if (s.jokerLift) add('squad:lifted', WEIGHT.squad);

  /* Who she is becoming. */
  if (s.arcChanged) add(`arc:changed:${ARC_CHANGED[s.arcChanged.kind]}`, WEIGHT.arcChanged);
  for (const k of s.arcToward) add(`arc:toward:${k}`, WEIGHT.arcToward);

  /* Something you told her, and how it turned out. */
  for (const tag of s.promises || []) add(tag, tag === 'promise:waiting' ? WEIGHT.promiseWaiting : WEIGHT.promise);
  /* Something she heard you did for, or to, another girl. */
  if (s.heard) add(s.heard.tag, WEIGHT.promise);
  return out;
}

/* Lines she can say from one state, by her age. */
function sayable(tag, age) {
  return linesOf(CHECKIN_DB[tag])
    .map((l, i) => ({ ...l, i }))
    .filter((l) => !l.age || (l.age === 'kid' ? age < VETERAN_AGE : age >= VETERAN_AGE));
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
  if (mor.checkIn && mor.checkIn.key === key) return { text: mor.checkIn.text, repeat: true, reply: mor.checkIn.reply || null };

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

  /* Something you told her, and how it turned out, comes first three times
     in four: it is the only way the manager hears of it. Failing that, what
     she heard happened to another girl. Otherwise pick a state by weight. */
  /* Her own news comes before what she heard about somebody else: only she
     can tell you how a promise to her turned out. */
  const own = pools.filter((pl) => /^(promise:|surprise$)/.test(pl.tag));
  const onMind = own.length ? own : pools.filter((pl) => /^heard:/.test(pl.tag));
  const among = onMind.length && hash(`${player.id}:${key}:promise`) < PROMISE_FIRST ? onMind : pools;
  const r1 = hash(`${player.id}:${key}:pool`);
  const total = among.reduce((a, b) => a + b.w, 0);
  let acc = 0;
  let pool = among[0];
  for (const pl of among) { acc += pl.w / total; if (r1 < acc) { pool = pl; break; } }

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
    .replace(/\{mate\}/g, s.mate ? nameBeside(s.mate.mate, player) : 'her friend')
    .replace(/\{gem\}/g, s.gem || preferredPos(player))
    .replace(/\{age\}/g, String(s.age))
    .replace(/\{rival\}/g, s.rival ? nameBeside(s.rival.rival, player) : 'her rival')
    .replace(/\{captain\}/g, s.captain ? nameBeside(s.captain, player) : 'the captain')
    .replace(/\{mentor\}/g, s.mentor ? nameBeside(s.mentor.mentor, player) : 'her mentor')
    .replace(/\{mentee\}/g, s.mentee ? nameBeside(s.mentee, player) : 'the new player')
    .replace(/\{joker\}/g, s.jokerLift ? nameBeside(s.jokerLift, player) : 'somebody')
    .replace(/\{source\}/g, s.heard ? nameBeside(s.heard.source, player) : 'one of the players');
  const m = s.lastMatch;
  const filled = !m ? text : text
    .replace(/\{opp\}/g, m.opp)
    .replace(/\{us\}/g, String(m.us))
    .replace(/\{them\}/g, String(m.them))
    .replace(/\{goals\}/g, String(m.goals))
    .replace(/\{intercepts\}/g, String(m.intercepts))
    .replace(/\{q\}/g, ORDINAL[pool.tag === 'event:cameOn' ? m.cameOnAt : m.takenOffAfter] || 'last')
    .replace(/\{from\}/g, m.bibs[0] || player.pos)
    .replace(/\{to\}/g, m.bibs[m.bibs.length - 1] || player.pos)
    .replace(/\{count\}/g, String(m.milestone || 0));
  const said = `${pool.tag}:${line.i}`;
  /* The week she was last checked in with, before this one: a reply this
     soon after earns less trust (career.js, replyTrust). */
  if (mor.checkIn && mor.checkIn.key !== key) mor.checkInPrev = mor.checkIn.key;
  mor.checkIn = { key, text: filled, tag: pool.tag };
  /* She has said it now. */
  if (/^(promise:|surprise$)/.test(pool.tag)) mor.promiseNews = (mor.promiseNews || []).filter((n) => promiseTag(n) !== pool.tag);
  if (/^heard:/.test(pool.tag)) delete mor.heardNews;
  mor.checkInSeen = [...(mor.checkInSeen || []), said].slice(-OWN_MEMORY);
  ledger.seen.push(said);
  mor.checkInGains = club.dev && club.dev[player.id] ? (club.dev[player.id].improvements || 0) : 0;
  /* The notebook keeps what she said, word for word (notebook.js). */
  logEntry(league, club, player.id, { kind: 'checkin', her: filled });
  return { text: filled, repeat: false, reply: null };
}

/* For tests and tuning: every line, so they can be checked for placeholders. */
export const ALL_CHECKIN_LINES = Object.values(CHECKIN_DB).flatMap((e) => linesOf(e).map((l) => l.t));

/* For tests and tuning: which states apply to a player this week. */
export function checkInStates(league, club, player) {
  return statesFor(signals(league, club, player)).map((st) => st.tag);
}


/* ============================================================
   ANSWERING HER

   Once she has said her piece, the coach can answer: reassure her, challenge
   her, have a laugh, or leave it there. One answer per check-in. Whether it
   lands depends on what she just said and on who she is:

     - reassurance helps a girl who is hurting, and a nervy one; a battler or
       a leader who is fine hears it as being handled with kid gloves;
     - a challenge fires up an ambitious, fierce, battling or big-game girl,
       and a bored one, and crushes a girl who is low or nervy; a girl who is
       here for her friends, or does not mind the score, shrugs it off;
     - a joke suits a girl who is happy or relaxed, and falls flat with one
       who is hurting;
     - leaving it suits a steady girl who wants no fuss, and lets down a girl
       who came with something to say;
     - being straight with her (trust plan, phase 2) tells her where she
       stands. It promises nothing, so it can never be broken, and it does not
       cost trust: a battler, a leader, a fierce, ambitious or dedicated girl
       and a grown-up respect it; most others accept it; a nervy girl, or one
       who is hurting, is stung (it costs mood, which feeds training). Heard
       at three check-ins in a row it reads as "you don't rate me", and from
       then on it does cost trust. For the rest of the season it also halves
       the sting of being stood down: she was told.

   Her reaction says how it landed (REPLY_DB in checkin-lines.js). A good
   answer lifts her mood a little and her trust in the coach (a share of it
   if you talked with her in the four weeks before); a bad one costs both,
   a little more. An answer that lands can also leave her expecting
   something (PROMISES below), which she never says. Deterministic, like the
   check-in: no random numbers drawn.
   ============================================================ */

export const REPLIES = [
  { id: 'reassure', label: 'Reassure her' },
  { id: 'challenge', label: 'Challenge her' },
  { id: 'joke', label: 'Have a laugh' },
  { id: 'leave', label: 'Leave it there' },
  { id: 'straight', label: 'Be straight with her' },
];

/* What a reply does: mood, and trust (the same record the position talk
   builds, so a coach who reads her well is listened to there too). */
const REPLY_EFFECT = {
  good: { mood: 2, trust: 0.015 },
  ok: { mood: 0.5, trust: 0 },
  bad: { mood: -3, trust: -0.05 },
};

/* Being straight has its own effects: it never lowers trust, until she
   has heard it at three check-ins in a row. */
const STRAIGHT_EFFECT = {
  respected: { mood: 0, trust: 0.015 },
  accepted: { mood: -1, trust: 0.005 },
  stung: { mood: -4, trust: 0 },
  unrated: { mood: -2, trust: -0.02 },
};
/* The check-in in a row, answered straight, from which she hears "you don't
   rate me". */
const STRAIGHT_UNRATED_FROM = 3;

/* What a reply that lands leaves her expecting (trust plan, "What creates
   which kind"). She never says it, and the manager is never shown it.
   R: reassure; C: challenge. Any state not here creates nothing; nor do a
   joke, leaving it, or being straight. */
const PROMISES = {
  'reason:benched': { R: ['MINUTES', 'PLACE'], C: ['NOTICED'] },
  'event:takenOff:minds': { R: ['MINUTES', 'PLACE'], C: ['NOTICED'] },
  'reason:overlooked': { R: ['CHANCE', 'PLACE'], C: ['NOTICED'] },
  'reason:waiting': { R: ['CHANCE', 'PLACE'], C: ['NOTICED'] },
  'rival:behind': { R: ['CHANCE'], C: ['NOTICED'] },
  'event:dropped': { R: ['CHANCE'], C: ['NOTICED'] },
  'reason:stoodDown': { R: ['CHANCE'], C: ['NOTICED'] },
  'situation:newcomer': { R: ['CHANCE'] },
  'situation:fromAnotherClub': { R: ['CHANCE'] },
  'situation:comeback': { R: ['PLACE'] },
  'situation:playingUp': { R: ['PLACE'] },
  'reason:outOfPos': { R: ['BIB'] },
  'event:movedBib': { R: ['BIB'] },
  'friend:apart': { R: ['TOGETHER'] },
  'reason:stalled': { C: ['NOTICED'] },
  'variety:bored': { C: ['NOTICED'] },
  'situation:keen': { C: ['NOTICED'] },
  'dev:improving': { C: ['NOTICED'] },
};
/* A reply that lands well makes a full promise; one she only half takes in
   makes a smaller one. */
const PROMISE_STRENGTH = { good: 1, ok: 0.6 };

/* Leave her expecting what the reply promised. Returns the kinds made. */
function makePromises(league, club, player, tag, replyId, outcome, source = 'checkin') {
  const row = PROMISES[tag];
  const kinds = row && (replyId === 'reassure' ? row.R : replyId === 'challenge' ? row.C : null);
  const strength = PROMISE_STRENGTH[outcome];
  if (!kinds || !strength) return [];
  const inFirst = club.team.players.some((x) => x.id === player.id);
  const made = [];
  for (const kind of kinds) {
    if (kind === 'TOGETHER') {
      /* Half strength, and the girls talk: her friend expects it too. */
      const ms = mateStatus(club, player);
      if (!ms || ms.together) continue;
      createExpectation(league, club, player, kind, { strength: strength / 2, source, topic: tag, friendId: ms.mate.id });
      createExpectation(league, club, ms.mate, kind, { strength: strength / 2, source: 'friend', topic: tag, friendId: player.id });
      made.push(kind);
      continue;
    }
    /* A way back from the development group can take all season. */
    const seasonLong = kind === 'CHANCE' && !inFirst;
    if (createExpectation(league, club, player, kind, { strength, source, topic: tag, seasonLong })) made.push(kind);
  }
  return made;
}

/* Being straight about the same thing takes back what she was expecting,
   honestly: a quarter of the cost of letting it lapse. */
function withdrawPromises(league, club, player, tag) {
  const row = PROMISES[tag];
  if (!row || !row.R) return 0;
  return withdrawExpectations(league, club, player, row.R.filter((k) => k !== 'TOGETHER'));
}

/* States in which she is hurting, and states in which she is flying. */
const HURTING = /^(promise:broken|promise:waiting|mood:low|mood:unhappy|reason:|streak:losing|friend:apart|dev:improvingLow|event:dropped|event:takenOff:minds|event:heavyLoss|event:narrowLoss|rival:behind|captain:burden|captain:stripped|mentee:poor|mentor:minds|squad:bickering|arc:toward:(scar|neglect)|arc:changed:(scar|neglect))/;
const FLYING = /^(promise:kept|surprise$|mood:happy|streak:winning|event:potm|event:bigWin|event:shooting|event:defending|event:narrowWin|milestone:|dev:improving$|situation:(playerOfMatch|festivalStar|playingUp|comeback)|rival:ahead|captain:thriving|mentee:good|arc:changed:(calm|grit|lead|focusUp|dedicated|open)|arc:toward:(calm|grit|lead|focus|open))/;
const LOSING = /^(streak:losing|reason:losing|event:heavyLoss|event:narrowLoss)/;

/* How well `reply` suits her now: positive suits, negative does not. Also
   which way it went wrong, for the reaction. Exported for tests. */
export function replyFit(s, tag, reply) {
  const hurting = HURTING.test(tag) || s.band === 'unhappy';
  const flying = !hurting && FLYING.test(tag);
  const t = s.temperament;
  let score = 0;
  let flavour = null;
  if (reply === 'reassure') {
    score = hurting ? 2 : 0;
    if (t === 'nervy') score += 1;
    if (tag === 'situation:newcomer' || tag === 'situation:playingUp') score += 1;
    if ((t === 'battler' || t === 'leader' || s.compete === 'fierce') && !hurting) score -= 2;
    if (s.compete === 'fierce' && LOSING.test(tag)) score -= 1;   // she wants a target, not a hug
    flavour = score >= 1 ? 'comforted' : score <= -1 ? 'patronised' : 'polite';
  } else if (reply === 'challenge') {
    score = flying ? 1 : hurting ? -2 : 0;
    let lift = 0;
    if (s.drive === 'ambitious') lift++;
    if (s.compete === 'fierce') lift += LOSING.test(tag) ? 3 : 1;
    if (t === 'battler' || t === 'bigGame') lift++;
    if (s.ethic === 'dedicated') lift++;
    if (tag === 'variety:bored' || tag === 'reason:stalled' || tag === 'rival:neck' || tag === 'rival:behind') lift += 2;
    score += Math.min(lift, 3);
    let drag = 0;
    if (t === 'nervy') drag += 2;
    if (s.band === 'unhappy' || s.band === 'low') drag += 1;
    const relaxed = s.drive === 'social' || s.compete === 'easygoing';
    if (relaxed) drag += 1;
    score -= drag;
    if (score >= 1) flavour = 'fired';
    else if (score <= -1) flavour = relaxed && !hurting && t !== 'nervy' ? 'unbothered' : 'crushed';
    else flavour = 'thinks';
  } else if (reply === 'joke') {
    score = hurting ? -2 : 1;
    if (s.drive === 'social' || s.compete === 'easygoing') score += 1;
    if (s.compete === 'fierce' && LOSING.test(tag)) score -= 1;
    if (s.band === 'unhappy') score -= 1;
    if (t === 'nervy' && /^event:(narrow|heavy)/.test(tag)) score -= 1;
    flavour = score >= 1 ? 'laughs' : score <= -1 ? 'notNow' : 'politeLaugh';
  } else if (reply === 'straight') {
    /* Who wants it straight, and who wanted comfort. */
    const wantsIt = t === 'battler' || t === 'leader' || s.compete === 'fierce'
      || s.drive === 'ambitious' || s.ethic === 'dedicated' || (s.age ?? 18) >= VETERAN_AGE;
    if (t === 'nervy' || (hurting && !wantsIt)) { score = -1; flavour = 'stung'; }
    else if (wantsIt) { score = 1; flavour = 'respected'; }
    else { score = 0; flavour = 'accepted'; }
    /* Again and again, it stops sounding honest and starts sounding like
       she is not rated. `s.straightRun` is how many check-ins in a row
       before this one were answered straight. */
    if ((s.straightRun || 0) + 1 >= STRAIGHT_UNRATED_FROM) { score = -1; flavour = 'unrated'; }
  } else {
    score = 0;
    if (hurting && /^(reason:|event:dropped|event:takenOff:minds|friend:apart|variety:bored|rival:behind|captain:burden|captain:stripped)/.test(tag)) score -= 2;
    else if (hurting) score -= 1;
    if (t === 'steady' && !hurting) score += 1;
    if (t === 'leader' && !hurting) score += 1;
    flavour = score >= 1 ? 'relieved' : score <= -1 ? 'unheard' : 'shrug';
  }
  const outcome = score >= 1 ? 'good' : score <= -1 ? 'bad' : 'ok';
  return { outcome, flavour, score };
}

/* For harnesses and tests: how a reply would land with her right now, on
   this week's check-in, read from everything the game knows. Changes
   nothing. */
export function fitNow(league, club, player, replyId) {
  const mor = club.morale && club.morale[player.id];
  const s = { ...signals(league, club, player), straightRun: (mor && mor.straightRun) || 0 };
  return replyFit(s, (mor && mor.checkIn && mor.checkIn.tag) || `mood:${s.band}`, replyId);
}

/* Answer this week's check-in. Returns { ok, text, outcome } or
   { ok: false, error }. Asking again returns the answer already given. */
export function replyToCheckIn(league, club, player, replyId) {
  const key = `${league.seasonNo}:${league.week}`;
  const mor = club.morale && club.morale[player.id];
  if (!mor || !mor.checkIn || mor.checkIn.key !== key) return { ok: false, error: 'Check in with her first.' };
  if (mor.checkIn.reply) return { ok: true, ...mor.checkIn.reply, repeat: true };
  if (!REPLIES.some((r) => r.id === replyId)) return { ok: false, error: 'Unknown reply.' };

  const s = { ...signals(league, club, player), straightRun: mor.straightRun || 0 };
  const fit = replyFit(s, mor.checkIn.tag || `mood:${s.band}`, replyId);
  const tag = `reply:${replyId}:${fit.flavour}`;
  const lines = linesOf(REPLY_DB[tag]).map((l, i) => ({ ...l, i }));
  const ledger = clubLedger(league, club);
  const seen = new Set(ledger.seen);
  const fresh = lines.filter((l) => !seen.has(`${tag}:${l.i}`));
  const pool = fresh.length ? fresh : lines;
  const line = pool[Math.floor(hash(`${player.id}:${key}:reply:${replyId}`) * pool.length)];
  ledger.seen.push(`${tag}:${line.i}`);
  const text = line.t.replace(/\{first\}/g, player.name.split(' ')[0]);

  const eff = replyId === 'straight' ? STRAIGHT_EFFECT[fit.flavour] : REPLY_EFFECT[fit.outcome];
  mor.value = clamp(mor.value + eff.mood, 0, 100);
  if (eff.trust) replyTrust(league, club, player, eff.trust, replyId);
  /* Check-ins in a row answered straight; any other answer starts again. And
     for the rest of the season, being stood down stings her trust half as
     much (career.js, standDown): she was told where she stood. */
  if (replyId === 'straight') {
    mor.straightRun = (mor.straightRun || 0) + 1;
    mor.toldStraight = { seasonNo: league.seasonNo, week: league.week };
  } else {
    mor.straightRun = 0;
  }
  mor.checkIn.reply = { id: replyId, text, outcome: fit.outcome };
  addReply(latestEntry(league, club, player.id, 'checkin'), REPLIES.find((r) => r.id === replyId).label.toLowerCase(), text, fit.outcome);
  /* What she now expects of you, or what you have honestly taken back. A
     reply that lands well also counts towards her feeling noticed. */
  const topic = mor.checkIn.tag || `mood:${s.band}`;
  if (fit.outcome === 'good') noticeFromReply(league, club, player);
  if (fit.outcome !== 'bad') makePromises(league, club, player, topic, replyId, fit.outcome);
  if (replyId === 'straight') withdrawPromises(league, club, player, topic);
  /* Answers that suit her, over time, shape who she becomes; ones that do
     not can too (career.js, PERSONALITIES THAT CHANGE). */
  const t = s.temperament;
  const nudge = (k, v) => nudgeArc(league, player, k, v);
  if (fit.outcome === 'good') {
    if (replyId === 'reassure' && t === 'nervy') nudge('calm', 0.5);
    if (replyId === 'reassure' && t === 'frontrunner') nudge('scar', -0.5);
    if (replyId === 'challenge' && t === 'frontrunner') nudge('grit', 0.5);
    if (replyId === 'challenge' && (s.ethic === 'distracted' || s.ethic === 'ordinary')) nudge('focus', 0.5);
  } else if (fit.outcome === 'bad') {
    if (replyId === 'challenge' && t === 'frontrunner') nudge('scar', 0.5);
    if (replyId === 'leave' && s.ethic === 'dedicated') nudge('neglect', 0.5);
  }
  return { ok: true, id: replyId, text, outcome: fit.outcome, repeat: false };
}


/* ============================================================
   A WORD WITH HER (trust plan, phase 3)

   The hardest news is not given at the weekly check-in. When the manager
   stands a girl down, leaves a regular starter out of the matchday squad, or
   takes the armband from her, the game offers a word with her: the same five
   replies, judged by how she is at that moment.

     - reassure (landed): CHANCE. Left out: her patience window. Stood down:
       until the season's end. Taking the armband: nothing to promise.
     - challenge (landed): NOTICED.
     - be straight: half the moment's trust cost back, the stood-down
       cushion, and any promised place (and, left out, more minutes) taken
       back honestly (career.js, cushionHardMoment).
     - a joke, or leaving it: no promise; she is hurting, so they usually
       land badly.

   It does not use up the week's check-in, but it counts for the pacing
   rule: talks close together earn less trust. One word per moment.
   ============================================================ */

/* The moment, as the notebook puts it. */
const WORD_MOMENT = {
  stoodDown: 'A word after standing her down.',
  dropped: 'A word about her court time.',
  stripped: 'A word after taking the armband.',
};

export const HARD_MOMENTS = {
  stoodDown: 'reason:stoodDown',
  dropped: 'event:dropped',
  stripped: 'captain:stripped',
};

export function wordWithHer(league, club, player, moment, replyId) {
  const tag = HARD_MOMENTS[moment];
  if (!tag) return { ok: false, error: 'Unknown moment.' };
  if (!REPLIES.some((r) => r.id === replyId)) return { ok: false, error: 'Unknown reply.' };
  if (!club.morale) club.morale = {};
  const mor = club.morale[player.id] || (club.morale[player.id] = { value: 60, reasons: [] });
  const key = `${league.seasonNo}:${league.week}`;
  const h = mor.hardMoment;
  if (h && h.word && h.moment === moment && h.seasonNo === league.seasonNo && h.week === league.week) {
    return { ok: true, ...h.word, repeat: true };
  }

  /* Being straight once at a hard moment never sounds like "you don't rate
     me": that needs check-in after check-in. */
  const s = { ...signals(league, club, player), straightRun: 0 };
  const fit = replyFit(s, tag, replyId);
  const rtag = `reply:${replyId}:${fit.flavour}`;
  const lines = linesOf(REPLY_DB[rtag]).map((l, i) => ({ ...l, i }));
  const line = lines[Math.floor(hash(`${player.id}:${key}:word:${moment}:${replyId}`) * lines.length)];
  const text = line.t.replace(/\{first\}/g, firstName(player));

  const eff = replyId === 'straight' ? STRAIGHT_EFFECT[fit.flavour] : REPLY_EFFECT[fit.outcome];
  mor.value = clamp(mor.value + eff.mood, 0, 100);
  /* Pacing: her check-in this week or before, and her last word. */
  const earlier = [mor.checkIn && mor.checkIn.key, mor.checkInPrev, mor.lastWord];
  if (eff.trust) replyTrust(league, club, player, eff.trust, `word:${replyId}`, earlier);
  mor.lastWord = key;

  if (fit.outcome === 'good') noticeFromReply(league, club, player);
  const strength = PROMISE_STRENGTH[fit.outcome];
  if (strength && replyId === 'reassure' && moment !== 'stripped') {
    createExpectation(league, club, player, 'CHANCE', { strength, source: 'word', topic: tag, seasonLong: moment === 'stoodDown' });
  }
  if (strength && replyId === 'challenge') {
    createExpectation(league, club, player, 'NOTICED', { strength, source: 'word', topic: tag });
  }
  if (replyId === 'straight') cushionHardMoment(league, club, player, moment);

  const word = { id: replyId, text, outcome: fit.outcome };
  logEntry(league, club, player.id, {
    kind: 'word', text: WORD_MOMENT[moment], you: REPLIES.find((r) => r.id === replyId).label.toLowerCase(), reaction: text, outcome: fit.outcome,
  });
  if (h && h.moment === moment && h.seasonNo === league.seasonNo && h.week === league.week) h.word = word;
  else mor.hardMoment = { moment, seasonNo: league.seasonNo, week: league.week, cost: 0, cushioned: replyId === 'straight', word };
  return { ok: true, ...word, repeat: false };
}

/* How she takes a role the manager gives her (career.js, setCaptain and
   setMentor say which way it went: proud, pleased or daunted; keen, willing or
   reluctant). Her answer is the clue to how it will suit her. */
export function roleReaction(league, club, player, kind, mood, mentee = null) {
  const tag = `role:${kind}:${mood}`;
  const e = ROLE_DB[tag];
  if (!e) return '';
  const lines = linesOf(e);
  const line = lines[Math.floor(hash(`${player.id}:${league.seasonNo}:${league.week}:${tag}`) * lines.length)];
  return line.t.replace(/\{first\}/g, firstName(player)).replace(/\{mentee\}/g, mentee ? nameBeside(mentee, player) : 'her');
}
