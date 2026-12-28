/* WHAT EACH PLAYER LOOKS LIKE: the choices behind her drawn portrait
   (NetballAvatar.jsx). Data and pure functions only, no React.

   Each player at the club is given a look the first time she is seen, and it
   is stored on the club (`club.looks`, by player id), so it stays with her
   through promotions, position changes and saves, like her animal face
   (faces.js).

   Portraits are small in lists (24px), and human faces are easy to mix up at
   that size (docs/dyslexia-log.md, V3). So a newcomer's look is not left to
   chance: of many tries, she gets the one least like her club-mates', and
   what shows from a distance (the shape of her hair) counts for most.

   Looks are drawn from her id alone. They never read anything into a name. */

export const SKIN_PALETTES = {
  fair:   { hi: '#FFE8D2', base: '#F5C9A3', mid: '#D9A077', shade: '#B57B52' },
  light:  { hi: '#F8D9AE', base: '#E8B67D', mid: '#C88D52', shade: '#9E6833' },
  olive:  { hi: '#E0B584', base: '#C69158', mid: '#A06D38', shade: '#7A4E22' },
  tan:    { hi: '#CE9263', base: '#AD7042', mid: '#86522B', shade: '#61381B' },
  brown:  { hi: '#9C6440', base: '#7B4829', mid: '#5B321A', shade: '#3E200F' },
  dark:   { hi: '#6E4630', base: '#502F1E', mid: '#381F12', shade: '#241209' },
};

export const HAIR_PALETTES = {
  black:     { hi: '#3C3E4A', base: '#1E1F26', shade: '#0E0F14' },
  darkBrown: { hi: '#6B4730', base: '#452A1B', shade: '#29170D' },
  chestnut:  { hi: '#965A38', base: '#6E3B20', shade: '#452110' },
  auburn:    { hi: '#C25E34', base: '#913D1C', shade: '#5E230D' },
  blonde:    { hi: '#FBE18D', base: '#DFB64E', shade: '#AB8328' },
  platinum:  { hi: '#FFFFFF', base: '#E5E2D5', shade: '#B8B2A1' },
  grey:      { hi: '#D1D5DB', base: '#9CA3AF', shade: '#6B7280' },
};

export const EYE_COLORS = {
  darkBrown: '#2B1810',
  brown:     '#5C3317',
  hazel:     '#8F6B24',
  amber:     '#B87D1E',
  green:     '#2E7D47',
  blue:      '#2563EB',
  grey:      '#64748B',
};

export const HAIR_STYLES = ['ponytail', 'braids', 'bun', 'puffs', 'plaits', 'crop'];

/* A headband is part of the team strip: the kit's main colour or its trim. */
export const BANDS = ['main', 'trim'];
/* Looks saved by the first version of the portraits name a colour instead. */
const OLD_BANDS = { red: 'main', green: 'main', pink: 'main', blue: 'trim', white: 'trim' };
const bandOf = (look) => OLD_BANDS[look.band] || look.band || null;
/** The colour of her headband in this kit, or null if she wears none. */
export const bandColour = (look, kit) => ({ main: kit.primary, trim: kit.secondary })[bandOf(look)] || null;

const SKINS = Object.keys(SKIN_PALETTES);
/* Every pairing of hair and skin can come up; the usual ones come up more. */
const HAIR_ODDS = {
  fair:  { black: 1, darkBrown: 3, chestnut: 3, auburn: 3, blonde: 4, platinum: 1 },
  light: { black: 2, darkBrown: 4, chestnut: 3, auburn: 2, blonde: 3, platinum: 1 },
  olive: { black: 4, darkBrown: 4, chestnut: 3, auburn: 1, blonde: 1, platinum: 1 },
  tan:   { black: 5, darkBrown: 4, chestnut: 2, auburn: 1, blonde: 1, platinum: 1 },
  brown: { black: 6, darkBrown: 4, chestnut: 1, auburn: 1, blonde: 1, platinum: 1 },
  dark:  { black: 6, darkBrown: 3, chestnut: 1, auburn: 1, blonde: 1, platinum: 1 },
};
const EYE_ODDS = {
  fair:  { brown: 2, hazel: 2, green: 2, blue: 4, grey: 2 },
  light: { darkBrown: 2, brown: 3, hazel: 2, green: 2, blue: 2, grey: 1 },
  olive: { darkBrown: 4, brown: 4, hazel: 2, green: 1 },
  tan:   { darkBrown: 5, brown: 4, hazel: 1, amber: 1 },
  brown: { darkBrown: 6, brown: 3, amber: 1 },
  dark:  { darkBrown: 6, brown: 3 },
};

/* A small seeded generator of its own: drawing a face must never use up the
   game's random numbers, or matches would play out differently. */
function rngFrom(id) {
  let a = 2166136261;
  for (const ch of String(id)) a = Math.imul(a ^ ch.charCodeAt(0), 16777619) >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const oneOf = (list, r) => list[Math.floor(r() * list.length)];
function byOdds(odds, r) {
  const all = Object.entries(odds);
  let at = r() * all.reduce((t, [, w]) => t + w, 0);
  for (const [k, w] of all) { at -= w; if (at < 0) return k; }
  return all[0][0];
}

function tryLook(r) {
  const skin = oneOf(SKINS, r);
  return {
    skin,
    style: oneOf(HAIR_STYLES, r),
    hair: byOdds(HAIR_ODDS[skin], r),
    eyes: byOdds(EYE_ODDS[skin], r),
    band: r() < 0.6 ? oneOf(BANDS, r) : null,
  };
}

/* How different two looks are at list size, 0 upwards. Eyes cannot be seen
   there, so they do not count. Neighbouring colours count for less. */
const DARKNESS = { black: 0, darkBrown: 0.7, chestnut: 1.5, auburn: 2.3, blonde: 4, platinum: 5, grey: 4.5 };
export function lookDistance(a, b) {
  const style = a.style === b.style ? 0 : 3;
  const hair = Math.min(2, Math.abs(DARKNESS[a.hair] - DARKNESS[b.hair]));
  const skin = Math.min(2, Math.abs(SKINS.indexOf(a.skin) - SKINS.indexOf(b.skin)) * 0.7);
  const band = bandOf(a) === bandOf(b) ? 0 : 1.5;
  return style + hair + skin + band;
}

const TRIES = 40;
/** A look for this id, as unlike the ones in `taken` as the tries allow. */
export function makeLook(id, taken = []) {
  const r = rngFrom(id);
  let best = null, bestScore = -1;
  for (let i = 0; i < TRIES; i++) {
    const look = tryLook(r);
    if (!taken.length) return look;
    const score = Math.min(...taken.map((t) => lookDistance(look, t)));
    if (score > bestScore) { best = look; bestScore = score; }
  }
  return best;
}

/** Give everyone at the club a look, keeping those already given and dropping
    those of players who have left. Changes `club`; true if anything changed. */
export function assignLooks(club) {
  const members = [...(club.team?.players || []), ...(club.development || [])];
  const old = club.looks || {};
  const looks = {};
  for (const p of members) if (old[p.id]) looks[p.id] = old[p.id];
  let changed = !club.looks || Object.keys(old).length !== Object.keys(looks).length;
  for (const p of members) {
    if (looks[p.id]) continue;
    looks[p.id] = makeLook(p.id, Object.values(looks));
    changed = true;
  }
  club.looks = looks;
  return changed;
}

export const lookOf = (club, p) => (club && club.looks && p && club.looks[p.id]) || null;
