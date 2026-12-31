/* ============================================================
   WHAT TO REMEMBER ABOUT HER, in a few words (dyslexia log, V29)

   The notebook keeps every line word for word. This turns those lines into
   short facts for her card: what she wants, how she has been lately, and
   what you said. Nothing is stored: each fact is read back from the line on
   the page, so older careers have them too.

   A fact says only what she said out loud. A line that hints at something
   the game keeps to itself (a position that would suit her better, a late
   bloomer) has no fact: her words are there to be read, and the working out
   is the manager's.
   ============================================================ */
import { CHECKIN_DB } from './checkin-lines.js';
import { POSITIONS } from './court.js';

const want = (id, text, re) => ({ want: id, text, re });
const now = (text, re, clears) => ({ text, re, clears });
const MINUTES = want('minutes', 'more time on court', 'her time on court');
const BIB = want('bib', '', 'her position');
const PLACE = want('place', 'a place in the first team', 'the first team');

/* Null: nothing to sum up. {mate} and the like are filled in from the line. */
export const FACTS = {
  'mood:happy': now('happy'), 'mood:settled': now('settled'), 'mood:low': now('feeling a bit low'), 'mood:unhappy': now('unhappy'),
  'reason:benched': MINUTES, 'reason:overlooked': MINUTES, 'reason:outOfPos': BIB,
  'reason:losing': now('upset about losing', 'the results'),
  'reason:stalled': want('better', 'help to get better', 'getting better'),
  'reason:stoodDown': PLACE, 'reason:waiting': PLACE,
  'attitude:adaptable': now('enjoying a change of position'), 'attitude:allrounder': now('happy to play anywhere', null, ['bib']),
  'attitude:willing': now('playing away from her own position', 'her position'), 'attitude:specialist': BIB,
  'situation:playingUp': now('excited to be called up'), 'situation:comeback': now('glad to be back in the first team', null, ['place']),
  'situation:newcomer': now('settling in'), 'situation:fromAnotherClub': now('settling in after her old club'),
  'situation:busy': now('busy away from netball'), 'situation:keen': want('extra', 'extra training', 'extra training'),
  'situation:playerOfMatch': now('proud of her award'), 'situation:festivalStar': now('still talking about the festival'),
  'dev:improving': now('pleased with how she is improving'), 'dev:improvingLow': now('improving, but not happy'), 'dev:growing': now('still growing'),
  'streak:losing:fierce': now('angry about losing', 'the results'), 'streak:losing:ordinary': now('sad about the results', 'the results'),
  'streak:losing:easygoing': now('not worried about losing', 'the results'), 'streak:winning': now('enjoying winning'),
  'temperament:battler': now('talking about coming from behind'), 'temperament:frontrunner': now('talking about getting ahead early'),
  'temperament:leader': now('organising the others'), 'temperament:steady': now('calm about matches'),
  'temperament:nervy': now('nervous about matches', 'her nerves'), 'temperament:bigGame': now('looking forward to the big matches'),
  'ethic:dedicated': now('training hard'), 'ethic:distracted': now('a bit distracted'),
  'drive:social': now('enjoying being with her friends'), 'compete:fierce': now('keen to win everything'), 'compete:easygoing': now('here for a good game'),
  'variety:restless': want('new', 'something new in training', 'training'), 'variety:bored': want('new', 'something new in training', 'training'),
  'variety:routine': now('happy with the same training'),
  'friend:together': now('having fun with {mate}'), 'friend:apart': want('mate', 'to be with {mate}', '{mate}'),
  'potential:late': null, 'potential:early': null, 'potential:steep': null,
  'insight:quick': null, 'insight:slow': null, 'insight:epiphany': null, gem: null,
  'event:potm': now('proud of her award'), 'event:shooting': now('proud of her goals'), 'event:defending': now('proud of her interceptions'),
  'event:bigWin': now('still enjoying the big win'), 'event:heavyLoss': now('hurt by the heavy defeat', 'the defeat'),
  'event:narrowLoss': now('thinking about the narrow defeat', 'the defeat'), 'event:narrowWin': now('still enjoying the narrow win'),
  'event:takenOff:minds': now('cross about being taken off', 'being taken off'), 'event:takenOff:fine': now('fine about being taken off'),
  'event:dropped': MINUTES, 'event:cameOn': now('happy to have come on'), 'event:movedBib': now('talking about changing position in the match'),
  'milestone:quarters': now('proud of how much she has played'), 'milestone:birthday': now('a year older'),
  'rival:neck': now('competing with {rival}'), 'rival:behind': now('worried that {rival} plays more', 'her time on court'),
  'rival:ahead': now('pleased to start ahead of {rival}'),
  'captain:thriving': now('enjoying being captain'), 'captain:burden': now('finding it hard being captain', 'being captain'),
  'captain:stripped': now('upset about losing the captaincy', 'the captaincy'), 'captain:relieved': now('relieved not to be captain'),
  'captaincy:good': now('happy with {captain} as captain'), 'captaincy:poor': now('unsure about {captain} as captain'),
  'mentee:good': now('learning from {mentor}'), 'mentee:poor': now('not getting much help from {mentor}'),
  'mentor:enjoys': now('enjoying looking after {mentee}'), 'mentor:minds': now('not keen on looking after {mentee}'),
  'squad:bickering': now('fed up with the squad arguing'), 'squad:lifted': now('cheered up by {joker}'),
  'arc:toward:calm': now('less nervous than she was'), 'arc:changed:calm': now('less nervous than she was'),
  'arc:toward:grit': now('better at coming from behind'), 'arc:changed:grit': now('better at coming from behind'),
  'arc:toward:scar': now('more nervous than she was', 'her nerves'), 'arc:changed:scar': now('more nervous than she was', 'her nerves'),
  'arc:toward:lead': now('starting to speak up'), 'arc:changed:lead': now('speaking up more'),
  'arc:toward:focus': now('getting more organised'), 'arc:changed:focusUp': now('getting more organised'),
  'arc:changed:dedicated': now('taking netball more seriously'),
  'arc:toward:neglect': now('doing less extra training'), 'arc:changed:neglect': now('doing less extra training'),
  'arc:toward:open': now('warming to other positions', null, ['bib']), 'arc:changed:open': now('happy to play other positions', null, ['bib']),
  'promise:kept:MINUTES': now('glad of the time on court', null, ['minutes']), 'promise:broken:MINUTES': now('let down about her time on court', 'her time on court'),
  'promise:kept:BIB': now('glad to be back in her position', null, ['bib']), 'promise:broken:BIB': now('let down about her position', 'her position'),
  'promise:kept:CHANCE': now('glad she got her chance', null, ['minutes', 'place']), 'promise:broken:CHANCE': now('let down about her chance', 'her chance'),
  'promise:kept:PLACE': now('glad to be in the team', null, ['place']), 'promise:broken:PLACE': now('let down about her place', 'her place in the team'),
  'promise:kept:NOTICED': now('glad you noticed her work'), 'promise:broken:NOTICED': now('let down that you did not notice her work', 'earning it'),
  'promise:kept:TOGETHER': now('happy to be with {mate}', null, ['mate']), 'promise:broken:TOGETHER': now('let down about being with {mate}', '{mate}'),
  'promise:kept:TRIAL': now('glad you tried her in a new position', null, ['bib']), 'promise:broken:TRIAL': now('let down about trying a new position', 'a new position'),
  'promise:waiting': now('waiting for something you talked about'), surprise: now('pleased with something you did'),
  'heard:kept': now('pleased you kept your word to someone'), 'heard:broken': now('unhappy about how someone was treated'),
  'heard:captain:kept': now('pleased you kept your word to someone'), 'heard:captain:broken': now('unhappy about how someone was treated'),
  joker: now('making everyone laugh'),
};

/* The lines as patterns, built the first time one is needed. */
const HOLE = /\\\{(\w+)\\\}/g;
let patterns = null;
const read = new Map();
const matcher = () => (patterns ||= Object.entries(CHECKIN_DB).flatMap(([tag, e]) => e.lines.map((l) => {
  const names = [];
  const src = (l.t || l).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(HOLE, (_, k) => { names.push(k); return '(.+?)'; });
  return { tag, names, re: new RegExp(`^${src}$`, 's') };
})));

/* What a check-in line was about: { tag, of: the names in it }, or null. */
export function lineTopic(text) {
  if (!text) return null;
  if (!read.has(text)) {
    let found = null;
    for (const p of matcher()) {
      const m = p.re.exec(text);
      if (m) { found = { tag: p.tag, of: Object.fromEntries(p.names.map((k, i) => [k, m[i + 1]])) }; break; }
    }
    read.set(text, found);
  }
  return read.get(text);
}

const SOMEONE = { mate: 'her friend', rival: 'a teammate', captain: 'the captain', mentor: 'her mentor', mentee: 'the new player', joker: 'a teammate' };
const fill = (t, of) => t.replace(/\{(\w+)\}/g, (_, k) => of[k] || SOMEONE[k]);

const SAID = {
  'reassure her': 'reassured her', 'challenge her': 'challenged her', 'have a laugh': 'had a laugh with her',
  'leave it there': 'left it there', 'be straight with her': 'were straight with her',
};
const WORDS = { 'A word after standing her down.': 'being stood down', 'A word about her court time.': 'her time on court', 'A word after taking the armband.': 'the captaincy' };
const posName = (pos) => (POSITIONS[pos] ? POSITIONS[pos].name : pos);

function talkFact(text = '') {
  let m = /^You suggested (\w+)\. /.exec(text);
  if (m) return `${posName(m[1])}. ${/not having it/.test(text) ? 'She said no' : /nodded|agreed/.test(text) ? 'She agreed' : 'She is not sure'}`;
  m = /at home at (\w+) now/.exec(text);
  if (m) return `${posName(m[1])}. She likes it`;
  m = /given (\w+) a fair go/.exec(text);
  return m ? `${posName(m[1])}. She tried it and it is not for her` : null;
}

/* Her card. `entries`: her page's log, any order. Only this season's: what
   she wanted a year ago is in the full list, not on the card.
     wants    what she has asked for and not said is settled, newest first
     lately   how she was the last time she did not ask for something
     said     what you last said to her
     talk     the last position you suggested, and her answer
   Each is { text, week }; a want also has its id. */
export function factsAbout(entries, { seasonNo, pref, inFirstTeam = true }) {
  const list = entries.filter((e) => e.seasonNo === seasonNo).sort((a, b) => b.n - a.n);
  const out = { wants: [], lately: null, said: null, talk: null, spoken: 0 };
  const settled = new Set(inFirstTeam ? ['place'] : []);
  for (const e of list) {
    if (e.kind === 'talk') { const text = talkFact(e.text); if (text && !out.talk) out.talk = { text, week: e.week }; continue; }
    if (e.kind !== 'checkin' && e.kind !== 'word') continue;
    out.spoken++;
    const topic = e.kind === 'checkin' ? lineTopic(e.her) : null;
    const f = topic && FACTS[topic.tag];
    const of = topic ? topic.of : {};
    if (!out.said && SAID[e.you]) {
      const re = e.kind === 'word' ? WORDS[e.text] : f && f.re && fill(f.re, of);
      out.said = { text: `${SAID[e.you]}${re && e.you !== 'leave it there' ? ` about ${re}` : ''}`, week: e.week };
    }
    if (!f) continue;
    if (f.want) {
      if (settled.has(f.want)) continue;
      settled.add(f.want);
      if (out.wants.length < 2) out.wants.push({ id: f.want, text: f.want === 'bib' ? `to play ${posName(pref)}` : fill(f.text, of), week: e.week });
    } else {
      if (!out.lately) out.lately = { text: fill(f.text, of), week: e.week };
      for (const c of f.clears || []) settled.add(c);
    }
  }
  return out;
}
