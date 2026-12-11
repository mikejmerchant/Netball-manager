/* ============================================================
   SCENES: PICTURES THAT WEAR THE CLUB'S KIT
   A scene is a painted picture (the league title, a newspaper photo, Coach
   of the Month) with two maps the same size as the picture:

   uv.png     For every pixel of a dress in the picture, which pixel of the
              flat dress (dressPixels, kitdesign.js) belongs there.
                R = dress x × 8, G = dress y × 8 (dress pixels, 0..31 and
                0..26, to an eighth of a pixel)
                B = what it is: 0 not kit, 100 fabric, 200 trim
   shade.png  How light or dark the picture is there, against the plain
              colour it was painted in: grey × 128, so 128 is as painted,
              darker is a fold or a shadow, lighter a highlight.

   compositeKit paints the club's dress into the picture through the two
   maps: fabric takes the dress's own colour at that point (so stripes,
   stars, the sash and sparkle land where they belong on any pose), trim
   takes the trim colour, and both are shaded as the picture was. Anything
   that is not kit (faces, bibs, the ball, the crowd) is left alone.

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

/* Paint `design` into a picture. `base`, `uv` and `shade` are RGBA byte
   arrays of the same width × height (ImageData.data, or sharp's raw output
   with an alpha channel). Returns a new RGBA array; `base` is not changed. */
export function compositeKit(base, uv, shade, design) {
  if (base.length !== uv.length || base.length !== shade.length) throw new Error('A scene and its maps must be the same size.');
  const { grid, trim } = kitGrid(design);
  const out = new Uint8ClampedArray(base);
  for (let i = 0; i < out.length; i += 4) {
    const kind = uv[i + 2];
    if (kind < KIND_FABRIC / 2) continue;
    let c;
    if (kind >= (KIND_FABRIC + KIND_TRIM) / 2) c = trim;
    else {
      const x = Math.min(DRESS_W - 1, (uv[i] / UV_SCALE) | 0);
      const y = Math.min(DRESS_H - 1, (uv[i + 1] / UV_SCALE) | 0);
      c = grid[y * DRESS_W + x];
    }
    const s = shade[i] / SHADE_ONE;
    out[i] = c[0] * s;
    out[i + 1] = c[1] * s;
    out[i + 2] = c[2] * s;
  }
  return out;
}
