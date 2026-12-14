/* ============================================================
   IN THE PAPERS
   Now and then a week makes the papers. The bigger the moment, the
   bigger the paper: the local Courier for a local-league side's big win, Centre
   Pass (the netball weekly) for the National Performance League and the
   regional leagues, the National Chronicle for the Premiership and
   national titles, and COURTSIDE, the world's netball magazine, on its
   cover, for Premiership champions. Small things only sometimes make
   the news; the big ones always do. At most one cutting a week.

   The week's facts are gathered by the app as the week closes (see
   finishWeek), and turned into a cutting here. Cuttings are kept in
   league.press, newest first, and saved with the game.

   Nothing here touches the game's random numbers: every draw is a hash of
   the season, the week and the story, so a saved game reloads to the same
   paper, and the match engine's results are never moved by the press.

   Every paper and magazine here is made up. Adapted from Gymnastics
   Academy Manager's press.js.
   ============================================================ */
import { baseClubName } from './kits.js';

export const PRESS_KEPT = 30;

/* tier: 1 local, 2 the sport's weekly, 3 national, 4 world */
export const OUTLETS = {
  1: { key: 'local', style: 'newspaper', tagline: 'Your local paper since 1891', price: '60p' },
  2: { key: 'weekly', name: 'Centre Pass', style: 'magazine', tagline: 'The netball weekly', price: '£3.99' },
  3: { key: 'national', name: 'The National Chronicle', style: 'newspaper', tagline: 'The nation’s news', price: '£1.80' },
  4: { key: 'world', name: 'COURTSIDE', style: 'cover', tagline: 'The world’s netball magazine', price: '£6.50' },
};

/** The club's name without its age band, for the headlines. */
export function townOf(club) {
  const name = (club && (club.baseName || club.name)) || '';
  const town = baseClubName(name)
    .replace(/\b(netball|club|nc|juniors?|seniors?|u1[357]s?|ladies|academy|the)\b/gi, '')
    .replace(/\s+/g, ' ').trim();
  return town || name || 'Local';
}

/* The place, for the local paper's masthead: "Didsbury Darts" is reported
   by the Didsbury Courier, not the Didsbury Darts Courier. */
export function placeOf(club) {
  return townOf(club).split(' ')[0];
}

export function outletName(club, tier) {
  return tier === 1 ? `The ${placeOf(club)} Courier` : OUTLETS[tier].name;
}

/* Which paper covers this league as a matter of course. The local and
   county leagues are local news; the regional and national leagues are the
   weekly's; the Premiership is national. Big moments go one paper up. */
export function pressLevel(tier, division) {
  if (tier >= 4 && division === 'NSL') return 3;
  if (tier >= 3) return 2;
  return 1;
}

/* ---------- Headline templates ----------
   {town} {opp} {us} {them} {margin} {name} (a player's first name) {full}
   (her full name) {goals} {n} (a run of wins) {coach} {division} {band} */
const T = {
  bigWin: {
    1: ['{town} run riot against {opp}', 'Goal rush! {town} {us}, {opp} {them}', '{town} hit {us} past {opp}', 'Unstoppable {town} sink {opp}', 'What a day for {town}!'],
    2: ['{town} put {opp} to the sword', 'Statement win for {town}', '{town} too hot for {opp}'],
    3: ['{town} demolish {opp}', 'Masterclass from {town}'],
  },
  upset: ['Giant-killers! {town} topple {opp}', 'Shock result: {town} beat {opp}', '{town} stun the leaders', 'Nobody saw that coming: {town} beat {opp}'],
  lastGasp: ['Heart-stopper! {town} edge {opp}', 'Nail-biter: {town} hold on', 'By a whisker! {town} beat {opp}', 'Phew! {town} win by {margin}'],
  draw: ['Honours even for {town} and {opp}', 'Nothing in it: {town} {us}, {opp} {them}', 'All square at {town}'],
  thrashed: {
    1: ['Tough day for {town} against {opp}', 'Chin up, {town}!', '{opp} too strong for {town}'],
    2: ['Back to the drawing board for {town}', 'What’s going wrong at {town}?', '{opp} run rings round {town}'],
    3: ['{town} out of their depth?', 'Hard lessons for {town}'],
  },
  leagueTop: ['{town} go top of the table!', 'Look who’s top! {town} lead the way', 'New leaders: {town}', 'Top of the pile: {town}'],
  haul: ['{full} scores {goals}!', 'Sharpshooter {full} nets {goals}', 'Hot shot! {name} hits {goals}', '{goals} goals for {full}', 'Nothing gets past {name}… except the ball, {goals} times'],
  record: ['One for the record books in {town}', 'Record breakers! {town} score {us}', '{town} beat their own best', 'Highest score ever for {town}'],
  winRun: ['{n} in a row for {town}!', 'Winning streak! {town} make it {n}', 'Can anyone stop {town}?', '{town} keep on winning'],
  coachMonth: ['Coach {coach} is Coach of the Month', 'Top coach! {coach} picks up the monthly award', 'Well done, Coach {coach}!'],
  title: {
    1: ['Champions! {town} win the {division}', 'Trophy time in {town}', '{town} lift the title', 'Winners! {town} netballers celebrate'],
    2: ['{town} crowned {division} champions', 'Who can stop {town}?', '{town} rule the {division}'],
    3: ['{town}: national champions!', 'From sports hall to champions: the {town} story', 'The best in the country: {town}'],
    4: ['{town}: the best in the land', 'PREMIERSHIP CHAMPIONS', 'The {town} dynasty'],
  },
  promoted: ['Up we go! {town} promoted', '{town} climb to the {division}', 'Promotion party in {town}', 'Going up! {town}'],
  relegated: ['Down but not out: {town} relegated', 'Relegation heartbreak for {town}', '{town} drop to the {division}'],
  graduated: ['{town} step up to the {band}', 'Big step up! {town} reach the {band}', 'A new chapter for {town}', 'Moving on up: {town} into the {band}'],
  county: ['{full} picked for the county!', 'County call-up for {town}’s {name}', 'From {town} to the county squad: {full}'],
};

const STAND = {
  bigWin: 'A goal feast, and the visitors never got going.',
  upset: 'Nobody gave them a chance. Nobody told the team.',
  lastGasp: 'It went right down to the final whistle. Nobody could sit down.',
  draw: 'Neither side could be split. Both will think they should have won it.',
  thrashed: 'A difficult afternoon. The coach says the squad will bounce back.',
  leagueTop: 'The club sits top of the table. Can they stay there?',
  haul: 'A shooting display the circle will not forget in a hurry.',
  record: 'The club’s record books have had to be rewritten.',
  winRun: 'Win after win. The rest of the league has noticed.',
  coachMonth: 'Better results than anyone expected, and an award to show for it.',
  title: 'Champions of the league, and the whole club is celebrating.',
  promoted: 'A season to remember ends with a step up a division.',
  relegated: 'A hard season ends with the drop. Next year, the fightback.',
  graduated: 'Up a level, into a new league, faster and tougher netball.',
  county: 'A call-up to the county squad for one of the club’s players.',
};

const BAD = new Set(['thrashed', 'relegated']);

/* What counts as big. A side scores about 16 to 20 a match, so a 10-goal
   margin is roughly one match in ten, and 13 goals is a shooter's day of
   days (the top scorer usually has 6 to 12). */
export const BIG_MARGIN = 10;
export const HAUL_GOALS = 13;

/* A small deterministic hash: the same week always gives the same paper,
   and the game's random numbers are left alone. */
function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0) / 4294967296;
}

/* ---------- From the week's facts to stories ----------
   facts: {
     seasonNo, week,                 the fixture just played
     tier, division,                 the league it was played in
     divisionLabel,                  e.g. 'Local League Division 2'
     us, them, opponent,             the score and the opposition's name
     posBefore, posAfter, oppPos,    league places (1 = top) before and after
     clubs,                          how many in the league
     haul: { name, goals } | null,   our top scorer, if she scored a lot
     record: bool,                   the club's highest score ever
     winRun,                         wins in a row, this one included
     coachMonth: bool,               Coach of the Month this week
     season: null | {                set on the season's last week
       position, action ('PROMOTE' | 'RELEGATE' | 'RETAIN'), levelChange,
       nextDivisionLabel, nextBand (the next level's name), county: name | null,
     },
   }
   A story: { key, tier, chance, rank, vars }. `rank` breaks ties between
   stories in the same paper: the bigger the moment, the higher. */
export function storiesFor(facts) {
  const out = [];
  const lvl = pressLevel(facts.tier, facts.division);
  const margin = (facts.us ?? 0) - (facts.them ?? 0);
  const base = { opp: facts.opponent, us: facts.us, them: facts.them, margin: Math.abs(margin), division: facts.divisionLabel };
  const add = (key, tier, chance, rank, more = {}) => out.push({ key, tier: Math.min(4, tier), chance, rank, vars: { ...base, ...more } });

  const s = facts.season;
  if (s) {
    const champTier = facts.tier >= 4 && facts.division === 'NSL' ? 4 : lvl + 1;
    if (s.position === 1) add('title', champTier, 1, 100);
    if (s.action === 'PROMOTE') add('promoted', lvl + (s.position === 1 ? 0 : 1), 1, 80, { division: s.nextDivisionLabel });
    if (s.action === 'PROMOTE' && s.levelChange) add('graduated', lvl, 0.9, 60, { band: s.nextBand });
    if (s.action === 'RELEGATE') add('relegated', lvl, 0.9, 70, { division: s.nextDivisionLabel });
    if (s.county) add('county', lvl, 0.8, 50, { full: s.county, name: s.county.split(' ')[0] });
  }

  if (facts.us == null) return out;
  const wasTop = facts.posBefore === 1;
  if (facts.posAfter === 1 && !wasTop && !s) add('leagueTop', lvl, 1, 45);
  const upset = margin > 0 && facts.oppPos && facts.posBefore
    && facts.oppPos <= 2 && facts.posBefore - facts.oppPos >= 3;
  if (upset) add('upset', lvl, 0.85, 40);
  if (facts.record && margin > 0) add('record', lvl, 0.5, 35);
  if (facts.winRun >= 5 && facts.winRun % 5 === 0) add('winRun', lvl, 0.8, 34, { n: facts.winRun });
  if (margin >= BIG_MARGIN) add('bigWin', lvl, 0.6, 30);
  if (facts.haul) add('haul', lvl, 0.5, 28, { full: facts.haul.name, name: facts.haul.name.split(' ')[0], goals: facts.haul.goals });
  if (margin === 1) add('lastGasp', lvl, 0.45, 25);
  if (facts.coachMonth) add('coachMonth', lvl, 0.6, 20);
  if (margin === 0) add('draw', lvl, 0.25, 10);
  if (margin <= -BIG_MARGIN) add('thrashed', lvl, 0.45, 15);
  return out;
}

const listFor = (key, tier) => {
  const t = T[key];
  if (Array.isArray(t)) return t;
  return t[tier] || t[Math.max(...Object.keys(t).map(Number).filter((k) => k <= tier))] || t[Object.keys(t)[0]];
};

function fillIn(text, club, vars, coach) {
  const all = { town: townOf(club), coach: coach || 'the coach', ...vars };
  return text.replace(/\{(\w+)\}/g, (_, k) => (all[k] ?? ''));
}

/* A headline not used before in this game (league.pressUsed). Once a story's
   headlines have all been used, they come round again. */
function pickHeadline(league, key, tier, start) {
  const list = listFor(key, tier);
  const used = league.pressUsed || (league.pressUsed = []);
  const id = (k) => `${key}:${tier}:${k}`;
  if (list.every((_, k) => used.includes(id(k)))) {
    league.pressUsed = used.filter((u) => !u.startsWith(`${key}:${tier}:`));
  }
  for (let i = 0; i < list.length; i++) {
    const k = (start + i) % list.length;
    if (!league.pressUsed.includes(id(k))) { league.pressUsed.push(id(k)); return list[k]; }
  }
  return list[start % list.length];
}

/**
 * The week is done: does any of it make the papers? At most one cutting:
 * the biggest story that passes its chance. Stores it at the front of
 * league.press and returns it, or returns null.
 */
export function weeklyPress(league, club, facts, coach) {
  const key = `${facts.seasonNo}:${facts.week}`;
  const passing = storiesFor(facts)
    .filter((st) => hash(`${key}:${st.key}:chance`) < st.chance)
    .sort((a, b) => b.tier - a.tier || b.rank - a.rank);
  const st = passing[0];
  if (!st) return null;
  const line = pickHeadline(league, st.key, st.tier, Math.floor(hash(`${key}:${st.key}:line`) * 100));
  const cutting = {
    id: (league.pressSeq = (league.pressSeq || 0) + 1),
    seasonNo: facts.seasonNo, week: facts.week,
    tier: st.tier,
    outlet: outletName(club, st.tier),
    headline: fillIn(line, club, st.vars, coach),
    standfirst: STAND[st.key],
    story: st.key,
    bad: BAD.has(st.key),
    seasonEnd: !!facts.season,
    // Who it was against, and where, so the photo shows both sides in the
    // kits they wore.
    opponentId: facts.opponentId ?? null,
    atHome: facts.atHome ?? null,
  };
  league.press = [cutting, ...(league.press || [])].slice(0, PRESS_KEPT);
  return cutting;
}

/* ---------- The photo ----------
   Each story is illustrated with a picture that suits it: a scene from
   public/scenes (painted in the club's kit, and the other side's where the
   scene has them; see KitScene.jsx), or an award picture from
   public/awards ('award:<name>'). Where a story has several, the cutting
   always gets the same one: the pick is a hash, like the headline. */
export const PHOTOS = {
  bigWin: ['press-shooting', 'press-passing', 'team-celebrates'],
  upset: ['press-rebound', 'press-interception', 'team-celebrates'],
  lastGasp: ['press-rebound', 'press-interception', 'team-exhausted'],
  draw: ['press-rebound', 'team-exhausted'],
  thrashed: ['team-defeated'],
  leagueTop: ['press-passing', 'press-shooting', 'team-celebrates'],
  haul: ['press-shooting', 'press-shot-defended'],
  record: ['press-shooting', 'press-passing'],
  winRun: ['team-celebrates', 'press-passing', 'press-interception'],
  coachMonth: ['award:coach-of-the-month'],
  title: ['league-title'],
  promoted: ['team-celebrates'],
  relegated: ['team-defeated'],
  graduated: ['team-celebrates', 'press-passing'],
  county: ['press-interception', 'press-passing', 'press-shooting'],
};
const ACTION = ['press-shooting', 'press-passing', 'press-rebound', 'press-interception', 'press-shot-defended'];

/** The photo for a cutting: { scene } or { award }. Cuttings from before
    photos (and any story without its own list) get an action shot. */
export function photoOf(cutting) {
  const list = PHOTOS[cutting.story] || ACTION;
  const pick = list[Math.floor(hash(`${cutting.seasonNo}:${cutting.week}:${cutting.story}:${cutting.id}:photo`) * list.length)];
  return pick.startsWith('award:') ? { award: pick.slice(6) } : { scene: pick };
}

/* For tests: every headline, so they can be checked for placeholders. */
export const ALL_HEADLINES = Object.values(T).flatMap((t) => (Array.isArray(t) ? t : Object.values(t).flat()));
export const STORY_KEYS = Object.keys(T);
export { STAND as STANDFIRSTS };
