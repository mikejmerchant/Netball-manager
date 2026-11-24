/* Checks the Help tab is complete. Fast, no browser: safe to run with the
   tests on every change.

     - every entry's `image` exists in public/help/ and is in shots.mjs
     - every name in shots.mjs is used by an entry (no orphaned screenshots)
     - every "see also" link points at a real entry
     - screenshots are older than the screens they show: warns if any file in
       src/ that draws a screen has changed since the screenshots were taken

   Run:  node tools/help-screenshots/check.mjs
   Exits with an error if anything is broken. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SHOTS } from './shots.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const { HELP_ENTRIES } = await import(path.join(ROOT, 'src', 'help.js'));
const problems = [];

const ids = new Set(HELP_ENTRIES.map((e) => e.id));
const used = new Set();
for (const e of HELP_ENTRIES) {
  for (const s of e.see || []) if (!ids.has(s)) problems.push(`"${e.term}" links to unknown entry "${s}"`);
  if (!e.image) continue;
  used.add(e.image);
  if (!SHOTS.includes(e.image)) problems.push(`"${e.term}" uses image "${e.image}", which is not in shots.mjs`);
  if (!fs.existsSync(path.join(ROOT, 'public', 'help', `${e.image}.webp`))) {
    problems.push(`public/help/${e.image}.webp is missing (run npm run help:shots)`);
  }
}
for (const s of SHOTS) {
  if (!used.has(s)) problems.push(`shots.mjs lists "${s}" but no help entry uses it`);
}

/* Screens change; screenshots do not follow them on their own. */
const shotTimes = SHOTS
  .map((s) => path.join(ROOT, 'public', 'help', `${s}.webp`))
  .filter((f) => fs.existsSync(f))
  .map((f) => fs.statSync(f).mtimeMs);
const oldest = shotTimes.length ? Math.min(...shotTimes) : 0;
const screens = ['app.jsx', 'kits.js'].map((f) => path.join(ROOT, 'src', f)).filter((f) => fs.existsSync(f));
const newer = screens.filter((f) => fs.statSync(f).mtimeMs > oldest).map((f) => path.relative(ROOT, f));

if (problems.length) {
  console.error('Help tab problems:\n  - ' + problems.join('\n  - '));
  process.exit(1);
}
console.log(`Help: ${HELP_ENTRIES.length} entries, ${used.size} screenshots, all present and linked.`);
if (newer.length) {
  console.warn(`\nNOTE: ${newer.join(', ')} changed after the help screenshots were taken.`
    + '\nIf any screen looks different now, re-run: npm run help:shots'
    + '\nand update the words in src/help.js to match.');
}
