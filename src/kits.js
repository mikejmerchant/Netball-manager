/* KITS — what each side wears, and what happens when two sides look alike.

   A kit is two colours: `primary`, the body of the dress, which fills a
   player's circle on the court; and `secondary`, the trim, which is the
   circle's outline. Trafford Juniors play in red with blue trim, so their
   girls are red circles ringed in blue.

   A club the manager has customised carries `club.kit`. Every other club gets
   a default here, keyed by its name with the age-band suffix removed, so saves
   from before kits existed are dressed properly too. Clubs not in the table
   (the wider pools used as a career goes on) are dressed from their single
   `colour` with a trim chosen to stand out against it.

   CLASHES. In netball, as in most sports, the home side keeps its colours and
   the away side changes when the two are too alike. `matchKits` does that: it
   measures the difference between the two kits and, if they are hard to tell
   apart, puts the away side in the first change kit that is not.

   Pure functions and data only: no React, no engine. */

/* Ready-made colours for the kit picker. Netball kits run bright. */
export const KIT_SWATCHES = [
  '#E2483D', '#B3202A', '#F07F2E', '#F5C518', '#F5D76E', '#4E9B6A', '#1F7A4A', '#2BB3A3',
  '#8FC7E8', '#3E8FC4', '#2F6FA8', '#1F3F7A', '#7B5EA7', '#C4566F', '#E879B0', '#6B3A2E',
  '#F2EEE6', '#A8A8A8', '#3A3A3A', '#141414',
];

const DEFAULT_KITS = {
  'Trafford': { primary: '#E2483D', secondary: '#2F6FA8' },
  'Marple Meadows': { primary: '#2F6FA8', secondary: '#F2EEE6' },
  'Hazelford Hawks': { primary: '#4E9B6A', secondary: '#F5D76E' },
  'Didsbury Darts': { primary: '#C08A3E', secondary: '#141414' },
  'Alderley Arrows': { primary: '#7B5EA7', secondary: '#F5D76E' },
  'Bramhall Blues': { primary: '#1F3F7A', secondary: '#8FC7E8' },
  'Cheadle Comets': { primary: '#3E8FC4', secondary: '#F2EEE6' },
  'Poynton Pumas': { primary: '#8A9B3E', secondary: '#141414' },
};

const BAND_SUFFIX = / (Juniors|U15s|U17s|Seniors)$/;

/* The club's name without its age band: "Trafford Juniors" -> "Trafford". */
export function baseClubName(name) {
  return String(name || '').replace(BAND_SUFFIX, '');
}

/* ---- colour arithmetic --------------------------------------------------- */

function rgb(hex) {
  const h = String(hex || '#888888').replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = parseInt(full.slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function hex([r, g, b]) {
  return `#${[r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`;
}

/* How different two colours look, roughly as the eye sees it ("redmean").
   0 is identical; about 765 is black against white. */
export function colourDistance(a, b) {
  const [r1, g1, b1] = rgb(a);
  const [r2, g2, b2] = rgb(b);
  const rm = (r1 + r2) / 2;
  const dr = r1 - r2, dg = g1 - g2, db = b1 - b2;
  return Math.sqrt((2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db);
}

export function luminance(c) {
  const [r, g, b] = rgb(c).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/* Black or white lettering, whichever reads on this colour. */
export function textOn(c) {
  return luminance(c) > 0.32 ? '#141414' : '#FFF8EE';
}

/* The same colour, lightened if needed so it reads as text or a mark on the
   game's dark panels. A navy kit stays navy on the court; its score does not
   vanish into the scoreboard. */
export function readable(c) {
  let col = rgb(c);
  for (let i = 0; i < 8 && luminance(hex(col)) < 0.12; i++) {
    col = col.map((v) => v + (255 - v) * 0.25);
  }
  return hex(col);
}

/* ---- kits ---------------------------------------------------------------- */

function trimFor(primary) {
  /* A trim that shows: white on dark colours, near-black on light ones. */
  return luminance(primary) > 0.45 ? '#141414' : '#F2EEE6';
}

export function defaultKit(club) {
  const base = baseClubName(club && club.name);
  if (DEFAULT_KITS[base]) return { ...DEFAULT_KITS[base] };
  const primary = (club && club.colour) || '#888888';
  return { primary, secondary: trimFor(primary) };
}

export function kitOf(club) {
  const k = club && club.kit;
  if (k && k.primary && k.secondary) return { primary: k.primary, secondary: k.secondary };
  return defaultKit(club);
}

/* Two kits are a clash if a spectator could not tell the bodies apart at a
   glance — or if each is the other's colours swapped, which looks the same in
   a moving crowd of fourteen. */
const CLASH = 150;
export function kitsClash(a, b) {
  if (colourDistance(a.primary, b.primary) < CLASH) return true;
  return colourDistance(a.primary, b.secondary) < CLASH && colourDistance(a.secondary, b.primary) < CLASH;
}

/* The away side's change kit: its own colours reversed if that is enough,
   otherwise white or dark with its main colour as trim, otherwise any swatch
   that is clear of the home side. */
export function changeKit(kit, avoid) {
  const candidates = [
    { primary: kit.secondary, secondary: kit.primary },
    { primary: '#F2EEE6', secondary: kit.primary },
    { primary: '#141414', secondary: kit.primary },
    ...KIT_SWATCHES.map((c) => ({ primary: c, secondary: trimFor(c) })),
  ];
  const ok = candidates.find((c) => !kitsClash(c, avoid)
    && colourDistance(c.primary, c.secondary) >= 90);
  return ok || candidates[1];
}

/* What each side wears for this fixture. `homeClub` is the side playing on
   its own court; it always keeps its kit. */
export function matchKits(homeClub, awayClub) {
  const home = kitOf(homeClub);
  const own = kitOf(awayClub);
  const clash = kitsClash(home, own);
  return { home, away: clash ? changeKit(own, home) : own, awayChanged: clash };
}
