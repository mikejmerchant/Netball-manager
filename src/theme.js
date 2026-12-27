/* ============================================================
   READING MODE — the classic look, and the dyslexia-friendly mode.

   Every colour, size and type setting the screens use passes through one of
   the helpers below. In classic mode each helper hands back exactly what it
   was given, so the classic game looks the same to the pixel. In
   dyslexia-friendly mode the helpers translate:

     colour   → the chosen background tint (cream, peach, pale blue or soft
                dark), with every text colour at 4.5:1 or better against the
                page and the panels, and green and red swapped for blue and
                orange so meaning never rests on red against green;
     size     → a larger size (body text about 18px, nothing under 15px);
     type     → Verdana (or OpenDyslexic, if chosen), sentence case, no
                italics, even letter spacing, a minimum line height.

   The helpers read a module-level setting rather than React context so that
   they can be called anywhere, including from plain functions like
   attrColour. NetballManager calls setReading() at the top of every render,
   before any child renders, so the setting is always current.

   The research behind the choices: docs/dyslexia-mode-plan.md.
   ============================================================ */

export const READING_KEY = 'netball-manager:reading';

export const TINTS = [
  { id: 'cream', label: 'Cream' },
  { id: 'peach', label: 'Peach' },
  { id: 'blue', label: 'Pale blue' },
  { id: 'dark', label: 'Soft dark' },
];

export const FONTS = [
  { id: 'verdana', label: 'Verdana', note: 'Clear and familiar' },
  { id: 'opendyslexic', label: 'OpenDyslexic', note: 'Heavier letter bottoms' },
];

/* pictures: what goes beside each player's name, in both modes: her drawn
   portrait (NetballAvatar.jsx), an animal face (faces.js) or nothing.
   skillIcons: a picture beside each skill, in dyslexia mode only. */
export const PICTURES = [
  { id: 'portraits', label: 'Portraits', note: 'A drawing of each player, in your kit.' },
  { id: 'animals', label: 'Animals', note: 'A different animal for each player.' },
  { id: 'none', label: 'None', note: 'Names only.' },
];
export const DEFAULT_READING = { on: false, tint: 'cream', font: 'verdana', pictures: 'portraits', skillIcons: true };

export function loadReading() {
  try {
    const raw = JSON.parse(localStorage.getItem(READING_KEY));
    if (!raw || typeof raw !== 'object') return { ...DEFAULT_READING };
    return {
      on: !!raw.on,
      tint: TINTS.some((t) => t.id === raw.tint) ? raw.tint : DEFAULT_READING.tint,
      font: FONTS.some((f) => f.id === raw.font) ? raw.font : DEFAULT_READING.font,
      // `faces` is the on/off switch from before portraits: off stays off.
      pictures: PICTURES.some((x) => x.id === raw.pictures) ? raw.pictures
        : raw.faces === false ? 'none' : DEFAULT_READING.pictures,
      skillIcons: raw.skillIcons !== false,
    };
  } catch {
    return { ...DEFAULT_READING };
  }
}

export function storeReading(r) {
  try { localStorage.setItem(READING_KEY, JSON.stringify(r)); } catch { /* storage unavailable: fine */ }
}

/* ---------- The palettes ---------- */
const PALETTES = {
  cream: {
    light: true,
    page: '#F6EFDF', panel: '#FCF7EC', raised: '#FFFDF7',
    text: '#2E2A24', muted: '#5C5245', dim: '#6E6252',
    borderSoft: '#E2D5BC', borderStrong: '#B9A47F',
  },
  peach: {
    light: true,
    page: '#F8E6D8', panel: '#FDF2EA', raised: '#FFFAF6',
    text: '#2F2824', muted: '#5E4F45', dim: '#6F5E53',
    borderSoft: '#E8D0BE', borderStrong: '#BF9E86',
  },
  blue: {
    light: true,
    page: '#E4ECF3', panel: '#F2F6FA', raised: '#FBFDFF',
    text: '#252A31', muted: '#4D5663', dim: '#5D6774',
    borderSoft: '#C9D6E3', borderStrong: '#8EA2B8',
  },
  dark: {
    light: false,
    page: '#26231F', panel: '#2F2B26', raised: '#3A352F',
    text: '#E6DFD2', muted: '#BDB2A0', dim: '#A99E8C',
    borderSoft: '#463F36', borderStrong: '#6E6455',
    onBright: '#201D19',
  },
};

/* ---------- The current setting ---------- */
let reading = { ...DEFAULT_READING };
let cache = new Map();
let outputs = new Set();   // colours already translated: passing one in again changes nothing

export function setReading(r) {
  if (r.on === reading.on && r.tint === reading.tint && r.font === reading.font
      && r.pictures === reading.pictures && r.skillIcons === reading.skillIcons) return;
  reading = { ...r };
  cache = new Map();
  outputs = new Set();
}

export const dyslexic = () => reading.on;
export const showAnimals = () => reading.pictures === 'animals';
export const showPortraits = () => reading.pictures === 'portraits';
export const showSkillIcons = () => reading.on && reading.skillIcons !== false;
export const palette = () => PALETTES[reading.tint] || PALETTES.cream;

/* ---------- Colour arithmetic ---------- */
function hexToRgb(hex) {
  const h = hex.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}
function rgbToHex([r, g, b]) {
  return '#' + [r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('').toUpperCase();
}
function rgbToHsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h * 60, s, l];
}
function hslToRgb([h, s, l]) {
  h = ((h % 360) + 360) % 360 / 360;
  if (s === 0) return [l * 255, l * 255, l * 255];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const f = (t) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255];
}
function mix(a, b, t) {
  const A = hexToRgb(a), B = hexToRgb(b);
  return rgbToHex(A.map((v, i) => v + (B[i] - v) * t));
}
export function luminance(hex) {
  const c = hexToRgb(hex).map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
export function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
const clamp01 = (v) => Math.max(0, Math.min(1, v));

/* Green reads as "good" and red as "bad" all over the game. That pair is the
   one colour-blind players struggle with most, so in dyslexia mode green
   becomes blue and red or pink becomes burnt orange. Blue against orange is
   the safest pair there is. */
function swapHue(h) {
  if (h >= 75 && h <= 170) return 210;      // greens → blue
  if (h >= 325 || h <= 14) return 20;        // reds and pinks → burnt orange
  return h;
}

/* The lightness that gives at least `target` contrast against every
   background in `against`, as close as possible to `start`. */
function fitLightness(h, s, start, against, target, darker) {
  let l = start;
  for (let i = 0; i < 100; i++) {
    const hex = rgbToHex(hslToRgb([h, s, l]));
    if (against.every((b) => contrast(hex, b) >= target)) return hex;
    l += darker ? -0.01 : 0.01;
    if (l <= 0 || l >= 1) break;
  }
  return darker ? '#000000' : '#FFFFFF';
}

/* The game's quality scales (skills, energy, morale) run red → orange → gold
   → green. Swapping hues one by one would make the bottom two both orange,
   so the scale steps are set by hand: burnt orange → amber → teal → blue,
   which stay apart for colour-blind readers and keep their order in
   lightness too. The number is always shown beside the colour. */
const SCALE = {
  //            light tints   soft dark
  '#B44A3E': ['#A33A12', '#F0946A'],   // skills 1-6, energy spent
  '#E5645A': ['#A33A12', '#F0946A'],   // morale low
  '#C67C3E': ['#8A5200', '#E2AE5A'],   // skills 7-10
  '#E09A5A': ['#8A5200', '#E2AE5A'],   // morale poor
  '#B99A3E': ['#17736A', '#62C4B6'],   // skills 11-14
  '#C9A34E': ['#6F5E00', '#D9C46A'],   // middling, on three-step scales
  '#4E9B6A': ['#1D5F9E', '#86B9EC'],   // skills 15+, fresh
  '#7FA98A': ['#1D5F9E', '#86B9EC'],   // "good" on three-step scales (a muted green the
                                       // hue rules would otherwise read as plain text)
};

/* Position colours stay their own hues: the letters (GS, GA…) beside them
   carry the meaning, and seven positions need seven colours. */
const NO_SWAP = new Set(['#E2483D', '#EE7A3A', '#E8B33C', '#F2E6C9', '#5FB39A', '#3E8FC4', '#6C63C4']);

/* A colour counts as an accent if it carries real colour: judged by chroma
   (the spread between its strongest and weakest channel), because HSL
   saturation reads very light creams as strongly coloured. */
const chroma = (hex) => { const c = hexToRgb(hex); return (Math.max(...c) - Math.min(...c)) / 255; };
const isAccent = (hex, l) => chroma(hex) >= 0.18 && l >= 0.28 && l <= 0.9;

function translate(role, hex) {
  const P = palette();
  if (SCALE[hex] && role !== 'bg') return SCALE[hex][P.light ? 0 : 1];
  const [h0, s0, l0] = rgbToHsl(hexToRgb(hex));
  const surfaces = [P.page, P.panel];

  if (!isAccent(hex, l0)) {
    /* ---- Neutrals: the browns, creams and near-blacks ---- */
    if (role === 'bg') {
      if (l0 < 0.3) {
        const t = clamp01((l0 - 0.07) / 0.16);
        return t < 0.25 ? mix(P.page, P.panel, t / 0.25) : mix(P.panel, P.raised, (t - 0.25) / 0.75);
      }
      // A light chip in the classic look (dark text sits on it)
      return P.light ? mix(P.borderSoft, P.borderStrong, clamp01((l0 - 0.3) / 0.5))
                     : mix(P.dim, P.muted, clamp01((l0 - 0.3) / 0.5));
    }
    if (role === 'bd') {
      if (l0 < 0.32) return mix(P.borderSoft, P.borderStrong, clamp01((l0 - 0.1) / 0.22));
      return P.borderStrong;
    }
    // fg and ac: text
    if (l0 < 0.15) return P.light ? P.text : P.onBright;   // dark text on a bright button
    if (l0 < 0.32) return P.dim;                            // the faintest marks: dashes, disabled
    if (l0 < 0.58) return P.muted;
    if (l0 < 0.76) return mix(P.muted, P.text, (l0 - 0.58) / 0.18);
    return P.text;
  }

  /* ---- Accents: amber, gold, the good and bad colours, the positions ---- */
  const h = NO_SWAP.has(hex) ? h0 : swapHue(h0);
  if (role === 'bg') {
    if (l0 < 0.3) {
      // A dark tinted surface (a green "good" box, an amber "selected" row)
      return P.light ? rgbToHex(hslToRgb([h, 0.5, 0.91])) : rgbToHex(hslToRgb([h, 0.22, 0.22]));
    }
    // A bright fill: a button, a bar. Text on it is dark in every tint.
    return P.light ? fitLightness(h, Math.min(0.75, Math.max(0.5, s0)), Math.max(0.62, l0), [P.text], 5, false)
                   : fitLightness(h, 0.5, Math.max(0.56, l0), [P.onBright], 5, false);
  }
  const s = Math.min(s0, P.light ? 0.8 : 0.55);
  if (role === 'bd') {
    // Borders frame things rather than carry words: a softer target.
    const sb = Math.min(s, 0.55);
    return P.light ? fitLightness(h, sb, Math.min(l0, 0.7), surfaces, 2, true)
                   : fitLightness(h, sb, Math.max(l0, 0.35), surfaces, 2, false);
  }
  return P.light ? fitLightness(h, s, Math.min(l0, 0.45), [...surfaces, P.raised], 4.6, true)
                 : fitLightness(h, s, Math.max(l0, 0.55), [...surfaces, P.raised], 4.6, false);
}

function themed(role, hex) {
  if (!reading.on || typeof hex !== 'string' || !/^#[0-9A-Fa-f]{6}$/.test(hex)) return hex;
  if (outputs.has(role + hex)) return hex;
  const key = role + hex;
  let v = cache.get(key);
  if (!v) { v = translate(role, hex.toUpperCase()); cache.set(key, v); outputs.add(role + v); }
  return v;
}

/* Text colour. */
export const fg = (hex) => themed('fg', hex);
/* Background colour. */
export const bg = (hex) => themed('bg', hex);
/* Border colour. */
export const bd = (hex) => themed('bd', hex);
/* An accent used as text or as a thin fill (a bar, a dot): treated as text,
   so it always clears 4.5:1. */
export const ac = (hex) => themed('ac', hex);

/* ---------- Type ---------- */
/* Each classic size, and what it becomes. Body text in the game is 11–12px,
   which becomes 17–18px. The smallest labels become 15px. */
const SIZE_MAP = [
  [8, 14], [8.5, 14], [9, 15], [9.5, 15], [10, 15], [10.5, 16], [11, 16], [11.5, 17],
  [12, 17], [12.5, 18], [13, 18], [14, 19], [15, 20], [16, 21], [18, 23], [20, 25],
  [21, 26], [22, 26], [24, 28], [26, 30], [28, 32], [30, 34], [36, 40],
];
export function fs(px) {
  if (!reading.on || typeof px !== 'number') return px;
  for (const [a, b] of SIZE_MAP) if (px <= a) return b;
  return px + 4;
}

/* A small fixed width that holds text (a position label, a number column)
   grows with the text. */
export const wd = (px) => (reading.on && typeof px === 'number' ? Math.round(px * 1.5) : px);

const FONT_STACKS = {
  verdana: 'Verdana, Tahoma, "DejaVu Sans", "Segoe UI", sans-serif',
  opendyslexic: 'OpenDyslexic, Verdana, Tahoma, sans-serif',
};
export const fontStack = () => FONT_STACKS[reading.font] || FONT_STACKS.verdana;

/* A font-family. */
export function ff(classic) {
  return reading.on ? fontStack() : classic;
}

/* A `font` shorthand such as '700 12px ui-sans-serif'. */
export function ft(classic) {
  if (!reading.on) return classic;
  const m = /^(\d+)\s+([\d.]+)px\s+(.*)$/.exec(classic);
  if (!m) return classic;
  return `${m[1]} ${fs(Number(m[2]))}px ${fontStack()}`;
}

/* Letter spacing: wide tracking was there for small capitals. Dyslexia mode
   uses one even, slightly open spacing everywhere. */
export const ls = (classic) => (reading.on ? '0.04em' : classic);

/* Capitals: dyslexia mode uses sentence case throughout. */
export const tt = (classic) => (reading.on && classic === 'uppercase' ? 'none' : classic);

/* Italics: dyslexia mode never slants text. */
export const fst = (classic) => (reading.on && classic === 'italic' ? 'normal' : classic);

/* Line height: never tighter than 1.55 in dyslexia mode. */
export const lh = (classic) => (reading.on && typeof classic === 'number' ? Math.max(classic, 1.55) : classic);

/* Words written in capitals in the source ('NEW GAME', a tab name) become
   sentence case. Short all-capital tokens (GS, GA, AI, Q1) and anything with
   a digit stay as they are. */
const KEEP_UPPER = new Set(['GS', 'GA', 'WA', 'C', 'WD', 'GD', 'GK', 'AI', 'OK', 'POTM', 'PB', 'TV']);
export function up(text) {
  if (!reading.on || typeof text !== 'string') return text;
  let first = true;
  return text.replace(/[A-Za-z][A-Za-z']*/g, (w) => {
    let out;
    if (KEEP_UPPER.has(w) || /\d/.test(w)) out = w;
    else if (first) out = w[0].toUpperCase() + w.slice(1).toLowerCase();
    else out = w.toLowerCase();
    first = false;
    return out;
  });
}

/* Running text that names a button in capitals ("then press RUN THIS
   WEEK'S TRAINING") gets the button's sentence-case name instead, in bold
   quotation marks' place: the words stay, the shouting goes. */
export function prose(text) {
  if (!reading.on || typeof text !== 'string') return text;
  return text.replace(/\b[A-Z][A-Z'’×]*[A-Z](?:\s+[A-Z0-9][A-Z0-9'’×]*)*\b/g, (run) => {
    const words = run.split(/\s+/);
    if (words.length === 1 && (KEEP_UPPER.has(run) || run.length < 4)) return run;
    if (words.every((w) => KEEP_UPPER.has(w))) return run;
    return up(run);
  });
}

/* Whole-page settings for the root element. */
export function pageType() {
  if (!reading.on) return {};
  return {
    fontFamily: fontStack(),
    fontSize: 17,
    lineHeight: 1.55,
    letterSpacing: '0.04em',
    wordSpacing: '0.16em',
  };
}

/* The few rules inline styles cannot express, all scoped to dyslexia mode
   (the .dx-root and .dx-info classes only exist there):
   - the dotted underline that marks a word you can tap for an explanation is
     replaced by an ⓘ after the word (drawn by Info), because underlines make
     letters crowd; where the word already has a (?) chip, no ⓘ is added;
   - buttons and fields take the page's font and spacing, which browsers do
     not pass down to them by default. */
let globalStyles = false;
export function ensureGlobalStyles() {
  if (globalStyles || typeof document === 'undefined') return;
  globalStyles = true;
  const style = document.createElement('style');
  style.textContent = `
    .dx-info span[style*="dotted"] { border-bottom: none !important; }
    .dx-info:has(span[style*="border-radius: 50%"]) > .dx-mark { display: none; }
    .dx-root button, .dx-root input, .dx-root select, .dx-root textarea {
      font-family: inherit; letter-spacing: inherit; word-spacing: inherit; line-height: 1.3;
    }`;
  document.head.appendChild(style);
}

/* OpenDyslexic is loaded only when someone picks it. */
let fontLoaded = false;
export function ensureFont() {
  if (!reading.on || reading.font !== 'opendyslexic' || fontLoaded || typeof document === 'undefined') return;
  fontLoaded = true;
  const style = document.createElement('style');
  style.textContent = `
    @font-face { font-family: OpenDyslexic; font-weight: 400; font-display: swap;
      src: url('/fonts/OpenDyslexic-Regular.woff2') format('woff2'); }
    @font-face { font-family: OpenDyslexic; font-weight: 700; font-display: swap;
      src: url('/fonts/OpenDyslexic-Bold.woff2') format('woff2'); }`;
  document.head.appendChild(style);
}
