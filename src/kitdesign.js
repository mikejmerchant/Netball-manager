/* ============================================================
   THE NETBALL DRESS, IN PIXELS
   The club kit as pixel art, laid flat as if on a hanger: a 32×27 grid of
   whole pixels. `dressPixels(design)` lists every pixel's colour, so it can
   be drawn at any size (the designer, pattern tiles, ready-made kits) and
   tested without a browser.

   design: { primary, accent, secondary, pattern, sleeves, style, sparkle, shine, name }
     primary   main colour (the same one that fills a player's circle on court)
     secondary trim (the circle's outline): neck, hem, waistband and cuffs
     accent    the pattern colour

   Pure functions and data only: no React, no engine.
   ============================================================ */

export const DRESS_W = 32;
export const DRESS_H = 27;

export const KIT_PATTERNS = [
  { id: 'plain', label: 'Plain' }, { id: 'stripes', label: 'Stripes' }, { id: 'diagonal', label: 'Diagonals' },
  { id: 'sash', label: 'Sash' }, { id: 'zigzag', label: 'Zigzag' }, { id: 'stars', label: 'Stars' },
  { id: 'split', label: 'Two-tone' }, { id: 'spots', label: 'Spots' }, { id: 'hearts', label: 'Hearts' },
  { id: 'lightning', label: 'Lightning' }, { id: 'bib', label: 'Bib' }, { id: 'skirt', label: 'Skirt' },
];

export const KIT_SLEEVES = [
  { id: 'sleeveless', label: 'None' }, { id: 'cap', label: 'Cap' }, { id: 'short', label: 'Short' },
];

export const KIT_STYLES = [
  { id: 'dress', label: 'Dress' }, { id: 'twopiece', label: 'Top & skirt' },
];

/** Ready-made kits to start from. `primary`/`secondary` are the on-court colours. */
export const KIT_PRESETS = [
  { name: 'Trafford Red', primary: '#E2483D', accent: '#F2EEE6', secondary: '#2F6FA8', pattern: 'stripes', sleeves: 'cap', style: 'dress', sparkle: false },
  { name: 'Sea Breeze', primary: '#2BB3A3', accent: '#F2EEE6', secondary: '#1F3F7A', pattern: 'sash', sleeves: 'sleeveless', style: 'dress', sparkle: false },
  { name: 'Midnight', primary: '#1F3F7A', accent: '#F5C518', secondary: '#8FC7E8', pattern: 'stars', sleeves: 'cap', style: 'twopiece', sparkle: true },
  { name: 'Candy Court', primary: '#E879B0', accent: '#F2EEE6', secondary: '#7B5EA7', pattern: 'hearts', sleeves: 'short', style: 'dress', sparkle: false },
  { name: 'Gold Rush', primary: '#F5C518', accent: '#141414', secondary: '#141414', pattern: 'lightning', sleeves: 'sleeveless', style: 'twopiece', sparkle: false },
  { name: 'Hawks', primary: '#4E9B6A', accent: '#F5D76E', secondary: '#F5D76E', pattern: 'skirt', sleeves: 'cap', style: 'twopiece', sparkle: false },
];

export const DEFAULT_DESIGN = {
  primary: '#E2483D', accent: '#F2EEE6', secondary: '#2F6FA8',
  pattern: 'plain', sleeves: 'cap', style: 'dress', sparkle: false, shine: true, name: '',
};

export const OUTLINE = '#120d08';
const SPARKLE = '#fff6d6';
const N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const key = (x, y) => `${x},${y}`;
const mirror = (x) => DRESS_W - 1 - x;

const rgb = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
/** Mix two #rrggbb colours: t = 0 is a, t = 1 is b. */
const mix = (a, b, t) => {
  const A = rgb(a), B = rgb(b);
  return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('');
};

const HEM_Y = 24;

/* Rows: 0-9 the bodice; 10 the waist (a dress) or a bare midriff (top & skirt);
   11-24 the skirt, flaring to the hem. A top & skirt has trim at the top's hem
   (row 9) and the skirt's waistband (row 11). */
const TOP_END = 9;
const SKIRT_START = 11;

/** The columns covered on row y, [left, right], or null where the kit has a gap. */
function span(y, style) {
  if (y <= TOP_END) return [11, 20];
  if (y < SKIRT_START) return style === 'twopiece' ? null : [12, 19];   // the waist
  const t = Math.round(((y - SKIRT_START) * 3) / (HEM_Y - SKIRT_START));
  const l = 12 - t;                                                    // the skirt flares
  return [l, mirror(l)];
}

/** Which cells the dress covers: key → part, plus the neck opening. */
function shape(sleeves, style) {
  const cells = new Map();
  const neck = new Set();
  const neckRows = { 0: [13, 18], 1: [14, 17], 2: [15, 16] };
  for (let y = 0; y <= HEM_Y; y++) {
    const range = span(y, style);
    if (!range) continue;
    const [l, r] = range;
    for (let x = l; x <= r; x++) {
      const n = neckRows[y];
      if (n && x >= n[0] && x <= n[1]) neck.add(key(x, y));
      else cells.set(key(x, y), y >= SKIRT_START ? 'skirt' : 'body');
    }
  }
  // Straps: the shoulder's outer corners are cut away when there are no sleeves
  if (sleeves === 'sleeveless') {
    for (const [x, y] of [[11, 0], [12, 0], [11, 1]]) { cells.delete(key(x, y)); cells.delete(key(mirror(x), y)); }
  }
  const length = sleeves === 'short' ? 5 : sleeves === 'cap' ? 2 : -1;
  for (let y = 0; y <= length; y++) {
    const out = 10 - Math.floor((y - 1) / 2.5);        // sleeves angle out and down
    const xs = y === 0 ? [9, 10] : [out - 2, out - 1, out];
    const part = y === length ? 'cuff' : 'sleeve';
    for (const x of xs) { cells.set(key(x, y), part); cells.set(key(mirror(x), y), part); }
  }
  return { cells, neck };
}

const STARS = new Set();
for (const [x, y] of [[13, 4], [18, 7], [13, 9], [15, 14], [10, 17], [21, 17], [15, 20], [12, 22], [19, 23]]) {
  for (const [dx, dy] of [[0, 0], ...N4]) STARS.add(key(x + dx, y + dy));
}

const HEARTS = new Set();
const HEART = [[1, 0], [3, 0], [0, 1], [1, 1], [2, 1], [3, 1], [4, 1], [1, 2], [2, 2], [3, 2], [2, 3]];
for (const [x, y] of [[12, 4], [16, 7], [10, 15], [17, 17], [13, 20], [8, 21], [20, 21]]) {
  for (const [dx, dy] of HEART) HEARTS.add(key(x + dx, y + dy));
}

/* One big lightning bolt down the front: wide at the top, a jog right, then down to a point. */
const BOLT = new Set();
for (let y = 2; y <= 8; y++) { const cx = 18 - Math.round(((y - 2) * 4) / 6); for (let d = 0; d < 3; d++) BOLT.add(key(cx + d, y)); }
for (let y = 9; y <= 10; y++) for (let x = 14; x <= 19; x++) BOLT.add(key(x, y));
for (let y = 11; y <= 23; y++) {
  const cx = 19 - Math.round(((y - 11) * 6) / 12);
  BOLT.add(key(cx, y));
  if (y <= 19) BOLT.add(key(cx - 1, y));
}

/** Is this cell in the pattern colour? */
function inPattern(pattern, x, y, part) {
  switch (pattern) {
    case 'stripes': return y % 4 >= 2;
    case 'diagonal': return (x + y) % 6 < 2;
    case 'sash': return (part === 'body' || part === 'skirt') && Math.abs(x - 9 - y * 0.55) < 1.6;
    case 'zigzag': return (y + Math.abs((x % 6) - 3)) % 6 < 2;
    case 'stars': return STARS.has(key(x, y));
    case 'split': return x >= DRESS_W / 2;
    case 'spots': return (x + 3 * (Math.floor(y / 4) % 2)) % 6 < 2 && y % 4 < 2;
    case 'hearts': return HEARTS.has(key(x, y));
    case 'lightning': return (part === 'body' || part === 'skirt') && BOLT.has(key(x, y));
    case 'bib': return part === 'body' && y >= 3 && y <= 8 && x >= 13 && x <= 18;   // a position bib on the chest
    case 'skirt': return part === 'skirt';
    default: return false;
  }
}

/** Every pixel of the dress: [{ x, y, colour }], x in 0..31, y in 0..26. */
export function dressPixels(design) {
  const {
    primary = DEFAULT_DESIGN.primary, accent = DEFAULT_DESIGN.accent, secondary = DEFAULT_DESIGN.secondary,
    pattern = 'plain', sleeves = 'cap', style = 'dress', sparkle = false, shine = true,
  } = design ?? {};
  const { cells, neck } = shape(sleeves, style);
  const has = (x, y) => cells.has(key(x, y));
  const out = [];
  for (const [k, part] of cells) {
    const [x, y] = k.split(',').map(Number);
    const byNeck = N4.some(([dx, dy]) => neck.has(key(x + dx, y + dy)));
    const hem = y === HEM_Y;
    const waistband = style === 'twopiece' && (y === TOP_END || y === SKIRT_START);
    const isTrim = part === 'cuff' || byNeck || hem || waistband;
    const base = isTrim ? secondary : inPattern(pattern, x, y, part) ? accent : primary;
    let colour = base;
    if (shine && !isTrim) {
      if (part === 'body') {
        const [l, r] = span(Math.min(y, TOP_END), style);
        if ((x === l + 1 && y >= 2 && y <= 8) || (x === l + 2 && y >= 3 && y <= 6)) colour = mix(base, '#ffffff', 0.38);
        else if (x === r) colour = mix(base, '#000000', 0.3);
      } else if (part === 'skirt') {
        // Pleat shading: soft folds down the skirt
        if ((x + 2) % 5 === 0) colour = mix(base, '#000000', 0.18);
        else if ((x + 2) % 5 === 1) colour = mix(base, '#ffffff', 0.18);
      } else if (x < DRESS_W / 2 ? !has(x - 1, y) : !has(x + 1, y)) {
        colour = mix(base, '#000000', 0.25);              // the sleeve's outer edge
      }
    }
    if (sparkle && !isTrim && (x * 7 + y * 11) % 17 === 0) colour = SPARKLE;
    out.push({ x, y: y + 1, colour });
  }
  // A dark outline all round (and the neck opening)
  const seen = new Set();
  for (const k of cells.keys()) {
    const [x, y] = k.split(',').map(Number);
    for (const [dx, dy] of N4) {
      const nk = key(x + dx, y + dy);
      if (!cells.has(nk) && !seen.has(nk)) { seen.add(nk); out.push({ x: x + dx, y: y + dy + 1, colour: OUTLINE }); }
    }
  }
  return out;
}

const HEX = /^#[0-9a-f]{6}$/i;

/** A kit design tidied up: unknown values replaced, colours lower-cased. Never throws. */
export function cleanDesign(d) {
  const x = { ...DEFAULT_DESIGN, ...(d ?? {}) };
  const colour = (c, fallback) => (HEX.test(c) ? c : fallback);
  return {
    primary: colour(x.primary, DEFAULT_DESIGN.primary),
    accent: colour(x.accent, DEFAULT_DESIGN.accent),
    secondary: colour(x.secondary, DEFAULT_DESIGN.secondary),
    pattern: KIT_PATTERNS.some((p) => p.id === x.pattern) ? x.pattern : 'plain',
    sleeves: KIT_SLEEVES.some((p) => p.id === x.sleeves) ? x.sleeves : 'cap',
    style: KIT_STYLES.some((p) => p.id === x.style) ? x.style : 'dress',
    sparkle: !!x.sparkle,
    shine: x.shine !== false,
    name: String(x.name ?? '').slice(0, 18),
  };
}

/* A random wearable kit: what Surprise me in the Kit Room picks. `swatches`
   are the colours to choose from, `wearable(primary, secondary)` says whether
   the trim shows against the main colour (the save's rule), and `rng` gives
   numbers in [0, 1). Pure, so a preview tool can draw the same kits. */
const SURPRISE_NAMES = ['Centre Pass', 'Goal Rush', 'Rebound', 'Court Jester', 'Full Stretch', 'Fast Break', 'Pivot Point', 'Top of the Circle', 'Interceptor', 'Final Whistle'];
export function surpriseDesign(swatches, wearable, rng = Math.random) {
  const pickOne = (list) => list[Math.floor(rng() * list.length)];
  const primary = pickOne(swatches);
  let accent = pickOne(swatches);
  while (accent === primary) accent = pickOne(swatches);
  let secondary = pickOne(swatches);
  while (!wearable(primary, secondary)) secondary = pickOne(swatches);
  return {
    primary, accent, secondary, pattern: pickOne(KIT_PATTERNS).id, sleeves: pickOne(KIT_SLEEVES).id,
    style: pickOne(KIT_STYLES).id, sparkle: rng() < 0.35, kitName: pickOne(SURPRISE_NAMES),
  };
}
