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
   Keep them light, kind and suitable for a twelve-year-old's game. */
import { outlookOf, attitudeToBibs, preferredPos } from './engine.js';

/* ---- the everyday answers, by mood ---------------------------------------- */
const MOOD_LINES = {
  happy: [
    '{n} is super excited because her K-pop idol liked her comment. She has screenshotted it eleven times.',
    '{n} is buzzing because the school canteen has brought the cookies back.',
    '{n} has named her new trainers. They are called Gerald, and they are fast.',
    '{n} is delighted. Her nan has learned to send voice notes, and they are all forty seconds of wind.',
    '{n} says this is the best week of her life, and it is only Tuesday.',
    '{n} beat her dad at Mario Kart. He says he let her win. He did not let her win.',
    '{n} is in a great mood. Her science teacher called her experiment "ambitious", which she has decided is a compliment.',
    '{n} has been practising a goal celebration. It involves a cartwheel. She would like to know if that is allowed.',
    '{n} is thrilled because her dog has learned to high-five. Mostly it just slaps people.',
    '{n} reports that her hair did exactly what she wanted today, which has never happened before.',
    '{n} is grinning and will not say why. It is probably a boy band.',
    '{n} says the vibes are immaculate.',
    '{n} has been asked to be a bridesmaid and has already chosen the dance for the reception.',
    '{n} got a merit for her poem about a sock. She will read it to you if you like. You have been warned.',
  ],
  settled: [
    '{n} is worried about where gravitons come from and what holds the universe together.',
    '{n} thinks her younger brother is really annoying, but she supposes she would miss him. Probably.',
    '{n} has strong opinions about which biscuit is best and would like to share all of them.',
    '{n} is fine. She says "fine" like someone who has been asked a lot today.',
    '{n} is mostly thinking about whether a hot dog is a sandwich.',
    '{n} is quietly confident about her French test, and not at all confident about her French.',
    '{n} is worried that Pogi’s dominance will make the Tour de France boring.',
    '{n} wonders whether netball bibs come in a less itchy fabric.',
    '{n} says she’s alright, ta, and asks if there’s any orange squash.',
    '{n} is deciding whether to get a fringe. The squad is split down the middle.',
    '{n} has been watching videos of people tidying their rooms instead of tidying her room.',
    '{n} is fine, although her phone is on 3% and that is a lot to deal with.',
    '{n} wants to know who decided a netball court should be this exact size, and whether they are still available for questions.',
    '{n} is thinking about getting a hamster. Or a lizard. Or a hamster that looks like a lizard.',
  ],
  low: [
    '{n} is sad because her hamster died. His name was Captain Nibbles and he was a good boy.',
    '{n} is a bit flat. She says everyone else seems to know what they’re doing except her.',
    '{n} shrugs and says netball is "fine". The shrug did most of the talking.',
    '{n} is grumpy because it rained on the way here and her shoes are still squelching.',
    '{n} says she’s tired. Of what, she would not say.',
    '{n} has been listening to the same sad song on repeat. Her mum has asked her to stop.',
    '{n} asks, not quite as a joke, whether badminton is any good.',
    '{n} says it’s been "a week". Just "a week".',
    '{n} is staring at the ball like it owes her money.',
    '{n} has decided that Mondays are a personal attack.',
    '{n} says nobody understands her, including, to be fair, herself.',
  ],
  unhappy: [
    '{n} gives you a look that could curdle milk.',
    '{n} answers in one word. The word is "whatever".',
    '{n} mentions that her mum says she could do drama on Saturdays instead. Just so you know.',
    '{n} is thinking about taking up the oboe. Nobody takes up the oboe on a good day.',
    '{n} has put her earphones in. There is nothing playing.',
    '{n} says she’s "not being funny, but", and then is not funny.',
    '{n} has written "why" on her water bottle in marker pen.',
    '{n} says she has been looking at the swimming club’s website. For no reason.',
  ],
};

/* ---- reasons she might give directly -------------------------------------- */
const REASON_LINES = {
  benched: [
    '{n} has counted the ceiling tiles from the bench. There are 412. She would like to count something else.',
    '{n} wonders whether she is in the team or just its biggest fan.',
    '{n} asks if the bench is part of a long-term plan. It is a nice bench, she admits.',
    '{n} would like to know what she has to do to get on court. She is prepared to bake.',
  ],
  overlooked: [
    '{n} would like it noted that she is warmed up. She has been warmed up since September.',
    '{n} has made a highlights video of herself. It is mostly her waving from the bench.',
  ],
  outOfPos: [
    '{n} says playing {pos} feels like wearing someone else’s shoes. On the wrong feet.',
    '{n} has looked up what a {pos} is supposed to do. She is not convinced it is her.',
    '{n} misses her old bib. They had a connection.',
  ],
  losing: [
    '{n} is furious because she hates losing.',
    '{n} has worked out how many points they need to stay up. She would rather not say the number out loud.',
    '{n} says if they lose again she is moving to the moon. Nobody plays netball on the moon.',
  ],
  stalled: [
    '{n} feels like she’s been doing the same drill since Year 7.',
    '{n} says she’s stuck, like a phone update at 99%.',
    '{n} asks if there is a cheat code. There is not.',
  ],
  stoodDown: [
    '{n} is still cross about being stood down, but she has been practising her footwork in the kitchen. The kitchen has suffered.',
    '{n} says the development group is fine. She said "fine" through her teeth.',
    '{n} has a point to prove, and has written it on a Post-it on her mirror.',
  ],
  waiting: [
    '{n} wonders if anyone has looked at the development group lately. She has been there ages. She has grown a centimetre.',
    '{n} asks, politely, whether she is being saved for something.',
    '{n} has started a countdown to the next registration window. It is on her phone. It has an alarm.',
  ],
};

/* ---- her attitude to other bibs -------------------------------------------
   A hint, never a statement. Said only while she is playing a bib that is not
   the one she prefers, and only about that bib: said when she is in her own
   bib, these read as if the coach were about to move her, which the coach
   has not said. {pos} here is the bib she last played. Never names the
   trait. */
const ATTITUDE_LINES = {
  adaptable: [
    '{n} says she is enjoying having a go at {pos}. She would still pick {pref}, if anybody asked her.',
    '{n} has been practising the {pos} footwork at home. Her sister has been a very patient GK.',
    '{n} says she does not mind playing {pos}. She says it cheerfully, and then adds that {pref} is, obviously, the best one.',
    '{n} says {pos} is a good puzzle and she has very nearly worked it out.',
  ],
  willing: [
    '{n} says {pos} is fine, but she hopes you will not mind if she is a little quiet about it.',
    '{n} says the {pos} bib is fine. She said "fine" and then looked at the {pref} bib for a bit.',
    '{n} asks how long the {pos} bib usually takes to feel normal.',
  ],
  specialist: [
    '{n} is a {pref}. She mentions it often. She mentions it in case it had slipped your mind.',
    '{n} has asked, hopefully, whether it would be possible to have the {pref} bib back "just for the warm-up".',
    '{n} says she is not saying a bib is the wrong shape, only that it is not hers.',
    '{n} says she can play {pos}, and then spends a while explaining why she should not have to.',
    '{n} has drawn the {pref} bib on her pencil case. She has not drawn any other.',
  ],
};

/* ---- her situation ---------------------------------------------------------- */
const SITUATION_LINES = {
  playingUp: [
    '{n} can’t believe she is playing up for the first team. She has told everyone, including the bus driver.',
    '{n} is terrified and thrilled about playing up. Mostly terrified. Thrilled is catching up.',
  ],
  comeback: [
    '{n} is back in the first team and says she never doubted it. Her mum says she doubted it every day.',
    '{n} is thrilled by the trust you placed in her, and is going to repay it, starting with remembering her kit.',
  ],
  newcomer: [
    '{n} is still learning everyone’s names. She has privately nicknamed the whole squad. They will never know.',
    '{n} has been to three sessions and already has a favourite cone.',
    '{n} asks if there is a club hoodie, and whether it comes in glitter.',
  ],
  fromAnotherClub: [
    '{n} says the orange squash here is much better than at her old club. She means it as a compliment.',
    '{n} keeps calling you by her old coach’s name, which is awkward for everyone.',
  ],
  busy: [
    '{n} has a maths test, a trumpet recital and a sleepover, all on Thursday. She would like Thursday cancelled.',
    '{n} is juggling Guides, swimming, homework and netball, and is currently losing to the homework.',
    '{n} has colour-coded her week. Netball is purple. There is a lot of purple fighting for space.',
  ],
  keen: [
    '{n} asks if she can do extra sessions. And extra extra sessions.',
    '{n} has watched last year’s Super League final four times and taken notes. In a notebook. With tabs.',
    '{n} has drawn the court on her bedroom wall. Her dad has not found it yet.',
  ],
  playerOfMatch: [
    '{n} still has her Player of the Match certificate on her bedroom wall, next to a poster of herself, which she made.',
  ],
  festivalStar: [
    '{n} is still buzzing about the festival, and has described every goal to the family dog, who was very supportive.',
  ],
};

/* ---- her development ------------------------------------------------------- */
const DEVELOPMENT_LINES = {
  improving: [
    '{n} is thrilled. She did the thing in training she couldn’t do last month, then did a little dance about it.',
    '{n} says it’s starting to click. She clicked her fingers to show you. It didn’t click.',
    '{n} has noticed she’s getting better and is being very modest about it. Loudly.',
    '{n} says her passes are going where she means them to now, which makes a nice change.',
    '{n} is quietly pleased with herself. Not that quietly.',
  ],
  /* Getting better, but fed up: both come through. */
  improvingLow: [
    '{n} knows she is getting better, which she says only makes it more annoying.',
    '{n} has got her passing sorted and would now like something to pass to.',
    '{n} admits training is going well. She admits it the way people admit to eating the last biscuit.',
  ],
  growing: [
    '{n} has grown again. None of her trousers fit and she keeps hitting her head on the top bunk.',
    '{n} says her arms seem to have got longer overnight and she is still getting used to where her hands are.',
    '{n} has gone up a shoe size for the third time this year. Her mum has opinions.',
  ],
};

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
  const reasons = (mor.reasons || []).filter((r) => REASON_LINES[r]);
  const improvements = dev ? dev.improvements || 0 : 0;
  const since = mor.checkInGains === undefined ? null : improvements - mor.checkInGains;
  /* Never "getting better" while she is marked as not improving. */
  const improving = !reasons.includes('stalled') && (since !== null ? since > 0
    : inDev ? !!(dev && dev.seasonImprovements > 0) : (mor.flatWeeks || 0) <= 1 && improvements > 0);
  const rec = league.clubRecords && league.clubRecords.players && league.clubRecords.players[p.id];
  const fest = club.festivalStats && club.festivalStats[p.id];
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
  };
}

/* Check in with a player. Returns { text, repeat }. Once a week: asking again
   gives the same answer. Records only what it needs to avoid repeating itself. */
export function checkIn(league, club, player) {
  const key = `${league.seasonNo}:${league.week}`;
  const mor = club.morale[player.id] || (club.morale[player.id] = { value: 60, reasons: [] });
  if (mor.checkIn && mor.checkIn.key === key) return { text: mor.checkIn.text, repeat: true };

  const s = signals(league, club, player);
  const pools = [];
  const add = (lines, weight, tag) => { if (lines && lines.length) pools.push({ lines, weight, tag }); };
  add(MOOD_LINES[s.band], 4, `mood:${s.band}`);
  for (const r of s.reasons) add(REASON_LINES[r], 3, `reason:${r}`);
  for (const k of ['playingUp', 'comeback', 'newcomer', 'fromAnotherClub', 'busy', 'keen', 'playerOfMatch', 'festivalStar']) {
    if (s[k]) add(SITUATION_LINES[k], k === 'playerOfMatch' || k === 'festivalStar' ? 1.5 : 2.5, `situation:${k}`);
  }
  if (s.improving) {
    const fedUp = s.band === 'low' || s.band === 'unhappy';
    add(fedUp ? DEVELOPMENT_LINES.improvingLow : DEVELOPMENT_LINES.improving, 2.5, fedUp ? 'dev:improvingLow' : 'dev:improving');
  }
  if (s.growing) add(DEVELOPMENT_LINES.growing, 0.7, 'dev:growing');
  /* She only says it while she is playing away from her own bib. */
  if (s.awayFromHome) add(ATTITUDE_LINES[s.attitude], 3, `attitude:${s.attitude}`);

  /* Pick a pool by weight, then a line she has not said recently. */
  const seen = new Set(mor.checkInSeen || []);
  const r1 = hash(`${player.id}:${key}:pool`);
  const total = pools.reduce((a, b) => a + b.weight, 0);
  let acc = 0;
  let pool = pools[0];
  for (const pl of pools) { acc += pl.weight / total; if (r1 < acc) { pool = pl; break; } }
  const fresh = pool.lines.map((_, i) => i).filter((i) => !seen.has(`${pool.tag}:${i}`));
  const choices = fresh.length ? fresh : pool.lines.map((_, i) => i);
  const idx = choices[Math.floor(hash(`${player.id}:${key}:line`) * choices.length)];

  const text = pool.lines[idx]
    .replace(/\{n\}/g, player.name)
    .replace(/\{first\}/g, player.name.split(' ')[0])
    .replace(/\{pos\}/g, (s.mor && s.mor.lastPlayedPos) || player.pos)
    .replace(/\{pref\}/g, preferredPos(player));
  mor.checkIn = { key, text };
  mor.checkInSeen = [...(mor.checkInSeen || []), `${pool.tag}:${idx}`].slice(-12);
  mor.checkInGains = club.dev && club.dev[player.id] ? (club.dev[player.id].improvements || 0) : 0;
  return { text, repeat: false };
}

/* For tests and tuning: every line, so they can be checked for placeholders. */
export const ALL_CHECKIN_LINES = [
  ...Object.values(MOOD_LINES), ...Object.values(REASON_LINES),
  ...Object.values(SITUATION_LINES), ...Object.values(DEVELOPMENT_LINES), ...Object.values(ATTITUDE_LINES),
].flat();
