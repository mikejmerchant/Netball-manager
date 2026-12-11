/* Draw a scene in a kit, to see it without the game.

     node tools/scenes/render.mjs [scene] [count] [seed] [out.png]

   scene  a folder in public/scenes (default league-title), or the path of any
          folder holding base.jpg (or .png, .webp), uv.png and shade.png
   count  how many random kits, side by side (default 4)
   seed   for the random kits, so a set can be drawn again (default: random)

   Each kit is what Surprise me in the Kit Room would pick. The picture is
   made by compositeKit (src/scene.js), the same code the game will use. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { compositeKit } from '../../src/scene.js';
import { surpriseDesign } from '../../src/kitdesign.js';
import { KIT_SWATCHES, kitsClash } from '../../src/kits.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const [scene = 'league-title', countArg = '4', seedArg, outArg] = process.argv.slice(2);
const dir = fs.existsSync(scene) && fs.statSync(scene).isDirectory() ? path.resolve(scene) : path.join(ROOT, 'public', 'scenes', scene);
const baseFile = ['base.jpg', 'base.png', 'base.webp'].find((f) => fs.existsSync(path.join(dir, f)));
if (!baseFile) { console.error(`No base.jpg, base.png or base.webp in ${dir}`); process.exit(1); }
const raw = async (file) => {
  const { data, info } = await sharp(path.join(dir, file)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, info };
};
const [base, uv, shade] = await Promise.all([raw(baseFile), raw('uv.png'), raw('shade.png')]);
const { width, height } = base.info;

let a = (Number(seedArg ?? Math.floor(Math.random() * 1e9)) >>> 0) || 1;
const rng = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const wearable = (p, s) => !kitsClash({ primary: p, secondary: p }, { primary: s, secondary: s });

const count = Math.max(1, Number(countArg) || 4);
const scale = count > 1 ? 0.5 : 1;
const w = Math.round(width * scale), h = Math.round(height * scale);
const tiles = [];
for (let k = 0; k < count; k++) {
  const design = surpriseDesign(KIT_SWATCHES, wearable, rng);
  const px = compositeKit(base.data, uv.data, shade.data, design);
  const img = await sharp(Buffer.from(px.buffer), { raw: { width, height, channels: 4 } }).resize(w, h, { kernel: 'nearest' }).png().toBuffer();
  tiles.push({ input: img, left: k * w, top: 0 });
  console.log(`${k + 1}. ${design.kitName}: ${design.pattern}, main ${design.primary}, pattern ${design.accent}, trim ${design.secondary}, ${design.style}${design.sparkle ? ', sparkles' : ''}`);
}
const out = outArg || path.join(ROOT, `${path.basename(dir)}-preview.png`);
await sharp({ create: { width: w * count, height: h, channels: 4, background: '#000' } }).composite(tiles).png().toFile(out);
console.log('Wrote', out);
