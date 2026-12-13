/* ============================================================
   SCENES: PICTURES THAT WEAR THE CLUB'S KIT
   A scene is a painted picture (the league title, a newspaper photo, Coach
   of the Month) with two maps the same size as the picture:

   uv.png     For every pixel of a dress in the picture, which pixel of the
              flat dress (dressPixels, kitdesign.js) belongs there.
                R = dress x × 8, G = dress y × 8 (dress pixels, 0..31 and
                0..26, to an eighth of a pixel)
                B = what it is: 0 not kit, 100 fabric, 200 trim; and in a
                picture with the other team in it, 150 their fabric, 250
                their trim
   shade.png  How light or dark the picture is there, against the plain
              colour it was painted in: grey × 128, so 128 is as painted,
              darker is a fold or a shadow, lighter a highlight.

   compositeKit paints the club's dress into the picture through the two
   maps: fabric takes the dress's own colour at that point (so stripes,
   stars, the sash and sparkle land where they belong on any pose), trim
   takes the trim colour, and both are shaded as the picture was. Anything
   that is not kit (faces, bibs, the ball, the crowd) is left alone. In a
   picture with both teams, the opposition's dresses take the opposition's
   kit the same way, or stay as painted when no kit is given for them.

   Pure: arrays in, array out, no canvas and no React, so it runs the same in
   the browser (from getImageData) and in Node, and can be tested without a
   browser. A scene's maps are made with the scene tools in the separate
   netball-dev-tools repo (scenes/README.md there), which also preview a
   scene in random kits through this same function.
   ============================================================ */
import { DRESS_W, DRESS_H, OUTLINE, cleanDesign, dressPixels } from './kitdesign.js';

export const UV_SCALE = 8;
export const KIND_FABRIC = 100;
export const KIND_TRIM = 200;
export const KIND_AWAY_FABRIC = 150;
export const KIND_AWAY_TRIM = 250;
export const SHADE_ONE = 128;

const rgbOf = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/* The flat dress as a DRESS_W × DRESS_H grid of [r, g, b], with every cell the
   dress does not cover (round the edge, the neck, the gap of a top & skirt)
   filled from the nearest cell it does. A picture's dress is not cut exactly
   like the flat one, and must never show a hole.

   The picture brings its own light and shade, so the dress's painted shine
   is left off; and its own trim lines (neck, armholes, waistband), which
   take the trim colour, so the flat dress's trim is drawn as fabric here:
   squeezed onto a posed body it was only blocks. Sleeves show only where
   the picture has sleeves. */
export function kitGrid(design) {
  const full = cleanDesign({ ...design, shine: false });
  const d = { ...full, secondary: full.primary };
  const grid = new Array(DRESS_W * DRESS_H).fill(null);
  for (const p of dressPixels(d)) {
    if (p.colour === OUTLINE) continue;
    if (p.x >= 0 && p.x < DRESS_W && p.y >= 0 && p.y < DRESS_H) grid[p.y * DRESS_W + p.x] = rgbOf(p.colour);
  }
  // Fill the gaps outward from the dress, one ring at a time.
  let frontier = [];
  grid.forEach((c, i) => { if (c) frontier.push(i); });
  while (frontier.length) {
    const next = [];
    for (const i of frontier) {
      const x = i % DRESS_W, y = (i / DRESS_W) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const a = x + dx, b = y + dy;
        if (a < 0 || b < 0 || a >= DRESS_W || b >= DRESS_H) continue;
        const j = b * DRESS_W + a;
        if (!grid[j]) { grid[j] = grid[i]; next.push(j); }
      }
    }
    frontier = next;
  }
  return { grid, trim: rgbOf(full.secondary) };
}

/* What a uv.png B value says a pixel is: null (not kit), or which team's
   kit, and whether fabric or trim. Each value stands for the code it is
   nearest to. */
export function kindOf(b) {
  if (b < KIND_FABRIC / 2) return null;
  if (b < (KIND_FABRIC + KIND_AWAY_FABRIC) / 2) return { away: false, trim: false };
  if (b < (KIND_AWAY_FABRIC + KIND_TRIM) / 2) return { away: true, trim: false };
  if (b < (KIND_TRIM + KIND_AWAY_TRIM) / 2) return { away: false, trim: true };
  return { away: true, trim: true };
}

/* Does this scene have the other team in it? (Its uv.png RGBA bytes.) */
export function hasAwayKit(uv) {
  for (let i = 2; i < uv.length; i += 4) {
    const k = kindOf(uv[i]);
    if (k && k.away) return true;
  }
  return false;
}

/* Paint `design` into a picture, and `away` (the other team's kit) onto
   their dresses if the scene has any; without `away` they stay as painted.
   `base`, `uv` and `shade` are RGBA byte arrays of the same width × height
   (ImageData.data, or sharp's raw output with an alpha channel). Returns a
   new RGBA array; `base` is not changed. */
export function compositeKit(base, uv, shade, design, away = null) {
  if (base.length !== uv.length || base.length !== shade.length) throw new Error('A scene and its maps must be the same size.');
  const kits = [kitGrid(design), away ? kitGrid(away) : null];
  // One lookup per B value, rather than per pixel.
  const kinds = Array.from({ length: 256 }, (_, b) => kindOf(b));
  const out = new Uint8ClampedArray(base);
  for (let i = 0; i < out.length; i += 4) {
    const k = kinds[uv[i + 2]];
    if (!k) continue;
    const kit = kits[k.away ? 1 : 0];
    if (!kit) continue;
    let c;
    if (k.trim) c = kit.trim;
    else {
      const x = Math.min(DRESS_W - 1, (uv[i] / UV_SCALE) | 0);
      const y = Math.min(DRESS_H - 1, (uv[i + 1] / UV_SCALE) | 0);
      c = kit.grid[y * DRESS_W + x];
    }
    const s = shade[i] / SHADE_ONE;
    out[i] = c[0] * s;
    out[i + 1] = c[1] * s;
    out[i + 2] = c[2] * s;
  }
  return out;
}
