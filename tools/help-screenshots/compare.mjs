/* Compares two folders of PNG screenshots pixel by pixel.

     node tools/help-screenshots/compare.mjs <before-dir> <after-dir>

   Used to prove a change leaves the classic look untouched: capture with
   HELP_SEED and HELP_RAW_DIR before and after, then compare. Every screen
   should print "same" except the live match frame (match.png), which moves
   with the animation's timing from one run to the next. */
import fs from 'fs'; import path from 'path'; import sharp from 'sharp';
const [A, B] = process.argv.slice(2);
for (const f of fs.readdirSync(A).filter((x) => x.endsWith('.png')).sort()) {
  const pb = path.join(B, f);
  if (!fs.existsSync(pb)) { console.log('MISSING', f); continue; }
  const a = await sharp(path.join(A, f)).raw().ensureAlpha().toBuffer({ resolveWithObject: true });
  const b = await sharp(pb).raw().ensureAlpha().toBuffer({ resolveWithObject: true });
  if (a.info.width !== b.info.width || a.info.height !== b.info.height) { console.log('SIZE', f, a.info.width + 'x' + a.info.height, b.info.width + 'x' + b.info.height); continue; }
  let n = 0; for (let i = 0; i < a.data.length; i += 4) if (a.data[i] !== b.data[i] || a.data[i+1] !== b.data[i+1] || a.data[i+2] !== b.data[i+2]) n++;
  console.log(n ? 'DIFF ' : 'same ', f, n);
}
