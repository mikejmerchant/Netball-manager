/* Takes every screenshot the Help tab uses from the real game, and writes
   them to public/help/<name>.webp.

   Needs: the game built and served, and the two saves from make-saves.mjs.
     npm run build
     npx vite preview --port 4173          (in another terminal)
     node tools/help-screenshots/make-saves.mjs
     node tools/help-screenshots/capture.mjs
   Or all in one: npm run help:shots (see README.md in this folder).

   Set HELP_URL to point somewhere else (default http://localhost:4173).
   Set HELP_RAW_DIR to write full-size PNGs there instead of public/help/
   (used to compare screens before and after a change), and HELP_SEED to fix
   the game's random numbers and clock so two runs draw the same squads.

   Set HELP_READING to a reading setting, e.g. '{"on":true,"tint":"cream"}',
   to take the screenshots in dyslexia-friendly mode. Add HELP_AUDIT=1 and
   every screen captured is also checked against the dyslexia-mode rules
   (see audit.mjs); the run fails if any screen breaks one.
   Exits with an error if any screenshot could not be taken, so a screen that
   has changed shape is noticed rather than silently left out of date. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { SHOTS } from './shots.mjs';
import { audit } from './audit.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const OUT = path.join(ROOT, 'public', 'help');
const SAVES = path.join(HERE, '.saves');
const URL = process.env.HELP_URL || 'http://localhost:4173';
const SAVE_KEY = 'netball-manager:save:help';
fs.mkdirSync(OUT, { recursive: true });

for (const f of ['week4.json', 'season4.json', 'seasonend.json']) {
  if (!fs.existsSync(path.join(SAVES, f))) {
    console.error(`Missing ${f}. Run: node tools/help-screenshots/make-saves.mjs`);
    process.exit(1);
  }
}

const done = new Set();
const failed = [];
const READING = process.env.HELP_READING || '';
const AUDIT = !!process.env.HELP_AUDIT;
const problems = [];

/* Resize for the help panel and keep very tall panels to their top part,
   which is where the controls being described are. Captures are taken at
   1.5x so text stays sharp after resizing. */
const RAW = process.env.HELP_RAW_DIR;
if (RAW) fs.mkdirSync(RAW, { recursive: true });

async function save(name, png) {
  if (RAW) {
    fs.writeFileSync(path.join(RAW, `${name}.png`), png);
    done.add(name);
    console.log('ok  ', name);
    return;
  }
  const img = sharp(png);
  const { width, height } = await img.metadata();
  const w = width > 1200 ? 960 : 640;
  const scale = Math.min(1, w / width);
  const rw = Math.round(width * scale);
  const rh = Math.round(height * scale);
  const maxH = rw <= 640 ? Math.round(rw * 1.25) : Math.round(rw * 0.75);
  let pipe = sharp(png).resize({ width: rw });
  if (rh > maxH) pipe = pipe.extract({ left: 0, top: 0, width: rw, height: maxH });
  await pipe.webp({ quality: 80 }).toFile(path.join(OUT, `${name}.webp`));
  done.add(name);
  console.log('ok  ', name);
}

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 }, deviceScaleFactor: 1.5 });
const pageErrors = [];

async function open(saveFile) {
  const p = await ctx.newPage();
  p.on('pageerror', (e) => pageErrors.push(e.message));
  const save = saveFile ? fs.readFileSync(path.join(SAVES, saveFile), 'utf8') : null;
  await p.addInitScript(([key, s, seed, reading]) => {
    localStorage.clear();
    if (s) localStorage.setItem(key, s);
    if (reading) localStorage.setItem('netball-manager:reading', reading);
    if (seed) {
      let a = Number(seed) >>> 0;
      Math.random = () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    }
  }, [SAVE_KEY, save, process.env.HELP_SEED || '', READING]);
  await p.goto(URL);
  await p.waitForTimeout(700);
  if (saveFile) {
    await p.click('text=LOAD');
    await p.waitForTimeout(400);
    // The save's own LOAD button, not DOWNLOAD or LOAD FROM A FILE.
    await p.getByRole('button', { name: /^load$/i }).last().click();
    await p.waitForTimeout(800);
  }
  return p;
}

/* Case-insensitive, so the same steps work in dyslexia-friendly mode, where
   the buttons are in sentence case. A tab that needs you ends in "•" (classic)
   or "· New" (dyslexia mode). */
const ALIAS = { LINEUP: 'line-?up' };
const button = (p, name) => p.getByRole('button', {
  name: new RegExp(`^${ALIAS[name] || name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\s*(·\\s*new|•))?$`, 'i'),
});
/* The panel a heading sits in, and the layout grid a whole screen sits in. */
const panelOf = (p, text) => p.locator('h2', { hasText: text }).first().locator('xpath=..');
const gridOf = (p, text) => p.locator('h2', { hasText: text }).first()
  .locator("xpath=ancestor::div[contains(@style,'grid-template-columns')][1]");

const DYSLEXIC = READING && JSON.parse(READING).on;

async function shot(loc, name) {
  try {
    await loc.scrollIntoViewIfNeeded({ timeout: DYSLEXIC ? 3000 : 30000 });
    if (AUDIT) for (const pr of await audit(loc.page(), loc)) problems.push(`${name}: ${pr}`);
    await save(name, await loc.screenshot());
  } catch (e) {
    /* Dyslexia mode lays some screens out differently (steps, column
       groups), so a panel a classic step looks for may not be there. Check
       and picture the whole page instead, so the screen is still covered. */
    if (DYSLEXIC) {
      const p = loc.page();
      if (AUDIT) for (const pr of await audit(p, p.locator('body'))) problems.push(`${name}: ${pr}`);
      await save(name, await p.screenshot({ fullPage: true }));
      return;
    }
    failed.push(name);
    console.log('FAIL', name, '-', e.message.split('\n')[0]);
  }
}

/* Audit only, no picture: screens Help does not show but the mode must
   still get right. */
async function check(loc, name) {
  if (!AUDIT) return;
  try {
    await loc.first().scrollIntoViewIfNeeded({ timeout: 3000 });
    for (const pr of await audit(loc.page(), loc.first())) problems.push(`${name}: ${pr}`);
  } catch (e) { problems.push(`${name}: not found (${e.message.split('\n')[0]})`); }
}

/* Dyslexia mode: walk every step of a Steps screen, checking and picturing
   each one (extra pictures only go to HELP_RAW_DIR, never public/help). */
async function walkSteps(p, name, endOnLast = false) {
  if (!DYSLEXIC) return;
  const nav = p.locator('nav[aria-label="Steps"]').first();
  if (!(await nav.count())) { problems.push(`${name}: no steps found`); return; }
  const n = (await nav.locator('button').count()) - 1;   // the last is "Show all"
  for (let k = 0; k < n; k++) {
    await nav.locator('button').nth(k).click();
    await p.waitForTimeout(200);
    if (AUDIT) for (const pr of await audit(p, p.locator('body'))) problems.push(`${name} step ${k + 1}: ${pr}`);
    if (RAW) fs.writeFileSync(path.join(RAW, `${name}-step${k + 1}.png`), await p.screenshot({ fullPage: true }));
  }
  await nav.locator('button').nth(endOnLast ? n - 1 : 0).click();
  await p.waitForTimeout(150);
}

async function fillTeamSheet(p) {
  for (let k = 0; k < 7; k++) {
    if (!(await p.$('text=Empty — tap to fill'))) break;
    await p.click('text=Empty — tap to fill');
    await p.waitForTimeout(100);
    const rows = p.locator('text=/· showing/i').first().locator('xpath=..').locator(':scope > div');
    const n = await rows.count();
    const before = await p.locator('text=Empty — tap to fill').count();
    for (let r = 1; r < n; r++) {
      await rows.nth(r).click({ timeout: 1000 }).catch(() => {});
      await p.waitForTimeout(80);
      if (await p.locator('text=Empty — tap to fill').count() < before) break;
      if (!(await p.$('text=/· showing/i'))) await p.click('text=Empty — tap to fill');
    }
  }
}

try {
  /* ---- A new career, through its first week ---------------------------- */
  let p = await open(null);
  // The reading settings on the title screen, pictured with the mode on.
  {
    const wasOn = READING && JSON.parse(READING).on;
    const panel = p.locator('text=Dyslexia-friendly mode').first().locator('xpath=../..');
    if (!wasOn) { await panel.locator('button', { hasText: /^on$/i }).click(); await p.waitForTimeout(300); }
    await shot(p.locator('text=Dyslexia-friendly mode').first().locator('xpath=../..'), 'reading-settings');
    if (!wasOn) { await p.locator('text=Dyslexia-friendly mode').first().locator('xpath=../..').locator('button', { hasText: /^off$/i }).click(); await p.waitForTimeout(300); }
  }
  await p.click('text=NEW GAME');
  await p.waitForTimeout(300);
  try { await save('new-game', await p.screenshot({ clip: { x: 0, y: 0, width: 1280, height: 760 } })); }
  catch (e) { failed.push('new-game'); }
  await p.fill('input', 'Coach');
  await p.click('text=Alderley Arrows');
  await p.click('button:has-text("START WITH")');
  await p.waitForTimeout(600);
  await shot(button(p, 'SQUAD').locator('xpath=..'), 'tabs');

  await button(p, 'SQUAD').click(); await p.waitForTimeout(300);
  // Dyslexia mode has no "everything at once" layout: pick each view in turn.
  const view = async (name) => { if (DYSLEXIC) { await button(p, name).click(); await p.waitForTimeout(250); } };
  await view('Squads');
  await shot(panelOf(p, 'Squads').locator('xpath=..'), 'squads-preseason');
  await view('Players');
  await shot(panelOf(p, 'Squad ·'), 'squad-table');
  if (DYSLEXIC) {
    // Every column group of the squad table.
    const groups = panelOf(p, 'Squad ·').locator('[role="group"][aria-label="Columns"] button');
    for (let k = 0; k < await groups.count(); k++) {
      await groups.nth(k).click(); await p.waitForTimeout(120);
      if (AUDIT) for (const pr of await audit(p, p.locator('body'))) problems.push(`squad-table group ${k + 1}: ${pr}`);
    }
  }
  await p.locator('table tbody tr').first().click(); await p.waitForTimeout(300);
  // A row opens her player page over the screen; close it to picture the
  // details panel she is now chosen in.
  if (await p.locator('[data-player-page]').count()) {
    await p.locator('[data-player-page] button', { hasText: /back/i }).first().click(); await p.waitForTimeout(250);
  }
  await shot(p.locator('table').first().locator('xpath=ancestor::div[3]').locator(':scope > div').nth(1), 'player-detail');
  await walkSteps(p, 'player-detail');
  // Checking in, and answering her; then the captain and looking-after controls.
  await p.getByRole('button', { name: /check in$/i }).first().click(); await p.waitForTimeout(300);
  await p.getByRole('button', { name: /^reassure her$/i }).first().click(); await p.waitForTimeout(300);
  await shot(p.locator('text=/^You: /').first().locator('xpath=ancestor::div[2]'), 'check-in');
  await p.getByRole('button', { name: /^make her captain$/i }).click(); await p.waitForTimeout(300);
  await p.getByRole('button', { name: /^ask somebody to look after her$/i }).click(); await p.waitForTimeout(200);
  {
    const sel = p.locator('select[aria-label="Who will look after her"]');
    await sel.selectOption(await sel.locator('option').nth(1).getAttribute('value'));
    await p.getByRole('button', { name: /^ask$/i }).click(); await p.waitForTimeout(300);
  }
  await shot(p.getByRole('button', { name: /^stop being captain$/i }).locator('xpath=../..'), 'club-roles');
  // Her notebook: what was said, the roles given, and a pinned line.
  await p.getByRole('button', { name: /^📓 notebook$/i }).first().click(); await p.waitForTimeout(250);
  await p.locator('input[aria-label="A line to pin"]').fill('Told her she will start at GS next week');
  await p.getByRole('button', { name: /^pin a note$/i }).click(); await p.waitForTimeout(250);
  await shot(p.locator('h3', { hasText: 'Notebook:' }).first().locator('xpath=..'), 'notebook');
  await p.getByRole('button', { name: /^📓 notebook$/i }).first().click(); await p.waitForTimeout(200);
  // The club notebook: checked in the dyslexia-friendly mode, not pictured.
  await p.getByRole('button', { name: /^📓 club notebook$/i }).first().click(); await p.waitForTimeout(250);
  await check(p.locator('h2', { hasText: 'Club notebook' }).locator('xpath=..'), 'club-notebook');
  await p.getByRole('button', { name: /^📓 club notebook$/i }).first().click(); await p.waitForTimeout(200);
  await view('Squads');
  await p.locator('button:has-text("INVITE")').nth(0).click(); await p.waitForTimeout(150);
  await p.locator('button:has-text("INVITE")').nth(0).click(); await p.waitForTimeout(150);
  await p.locator('button:has-text("STAND DOWN")').last().click(); await p.waitForTimeout(250);
  await shot(panelOf(p, 'Squads').locator('xpath=..'), 'squads-after-moves');
  // A word with her, straight after standing her down, answered.
  {
    const straight = { name: /^be straight with her$/i };
    await p.locator('div', { hasText: 'A word with her?' }).filter({ has: p.getByRole('button', straight) }).last()
      .getByRole('button', straight).click();
    await p.waitForTimeout(300);
    await shot(p.locator('div', { hasText: 'A word with her?' }).filter({ hasText: 'You: be straight with her.' }).last(), 'word-with-her');
  }
  // The layout button: switch to the Player layout, picture the bar and the
  // picker beside a player's details, then go back to the default Overview.
  if (DYSLEXIC) { await view('Player'); }
  else for (let i = 0; i < 3; i++) { await p.getByRole('button', { name: 'Change layout' }).click(); await p.waitForTimeout(200); }
  if (DYSLEXIC) await shot(p.locator('[role="group"][aria-label="View"]').locator('xpath=..'), 'squad-layouts');
  else try {
    const bar = await p.getByRole('button', { name: 'Change layout' }).locator('xpath=..').boundingBox();
    await p.evaluate(() => window.scrollTo(0, 0));
    const box = await p.getByRole('button', { name: 'Change layout' }).locator('xpath=..').boundingBox();
    await save('squad-layouts', await p.screenshot({ clip: { x: box.x, y: box.y, width: Math.max(bar.width, 900), height: 520 } }));
  } catch (e) { failed.push('squad-layouts'); console.log('FAIL squad-layouts -', e.message.split('\n')[0]); }
  if (!DYSLEXIC) { await button(p, 'Overview').click(); await p.waitForTimeout(200); }
  // The whole-club table.
  if (AUDIT && DYSLEXIC) {
    await view('Whole club'); await check(p.locator('body'), 'whole club');
    // Her own page, opened from a row of the whole-club table.
    await p.locator('table tbody tr[style*="cursor: pointer"]').first().click(); await p.waitForTimeout(300);
    await check(p.locator('[data-player-page]'), 'player page');
    // Each of its steps, if it is laid out in steps.
    const nav = p.locator('[data-player-page] nav[aria-label="Steps"]').first();
    if (await nav.count()) {
      const n = (await nav.locator('button').count()) - 1;
      for (let k = 0; k < n; k++) {
        await nav.locator('button').nth(k).click(); await p.waitForTimeout(150);
        await check(p.locator('[data-player-page]'), `player page step ${k + 1}`);
        if (RAW) fs.writeFileSync(path.join(RAW, `player-page-step${k + 1}.png`), await p.screenshot());
      }
    }
    await p.keyboard.press('Escape'); await p.waitForTimeout(250);
    if (await p.locator('[data-player-page]').count()) problems.push('player page: Escape did not close it');
  }

  // TRAINING: the week bar and the four area pages.
  await button(p, 'TRAINING').click(); await p.waitForTimeout(300);
  const clipBetween = async (topLoc, bottomLoc, name, maxH = 640) => {
    try {
      await topLoc.scrollIntoViewIfNeeded();
      const a = await topLoc.boundingBox(), b = await bottomLoc.boundingBox();
      const x = Math.min(a.x, b.x), y = a.y, w = Math.max(a.x + a.width, b.x + b.width) - x;
      await save(name, await p.screenshot({ clip: { x, y, width: w, height: Math.min(b.y + b.height - y, maxH) } }));
    } catch (e) { failed.push(name); console.log('FAIL', name, '-', e.message.split('\n')[0]); }
  };
  const weekBar = p.locator('text=Squad session:').first().locator('xpath=../../..');
  await clipBetween(weekBar, panelOf(p, 'Instead of training'), 'training-week', 560);
  await button(p, 'PLAYERS').click(); await p.waitForTimeout(250);
  await p.click('button:has-text("Shooting practice")'); await p.waitForTimeout(150);
  await shot(p.locator('text=Squad sessions').first().locator('xpath=..'), 'training-session');
  await button(p, 'THE TEAM').click(); await p.waitForTimeout(250);
  await shot(panelOf(p, 'The playbook'), 'playbook-training');
  await button(p, 'THE PLAN').click(); await p.waitForTimeout(250);
  await clipBetween(panelOf(p, 'How well the team knows'), panelOf(p, 'Which plan to practise'), 'training-plan', 700);
  await button(p, 'PLAYERS').click(); await p.waitForTimeout(250);
  await p.click("button:has-text(\"RUN THIS WEEK'S TRAINING\")"); await p.waitForTimeout(400);
  await button(p, 'THIS WEEK').click(); await p.waitForTimeout(250);
  await shot(panelOf(p, 'Session report'), 'session-report');
  // The week's news has its own tab, where every new week starts.
  await button(p, 'NEWS').click(); await p.waitForTimeout(250);
  await shot(panelOf(p, 'News'), 'news');

  await button(p, 'LINEUP').click(); await p.waitForTimeout(300);
  await p.click('text=Empty — tap to fill'); await p.waitForTimeout(250);
  await shot(panelOf(p, 'Team sheet'), 'team-sheet-picker');
  await p.click('text=Empty — tap to fill').catch(() => {});
  await fillTeamSheet(p);
  await walkSteps(p, 'lineup');
  await shot(panelOf(p, 'Team plan').locator('xpath=..'), 'team-plan');
  await shot(panelOf(p, 'Match instructions'), 'instructions');
  await shot(panelOf(p, 'Scouting'), 'scouting');

  // The Team sheet layout with GS being chosen, then back to Overview.
  // Dyslexia mode has no Team sheet layout: picture its View buttons, and
  // lay the steps out on one page so PLAY MATCH can be reached.
  if (DYSLEXIC) {
    await shot(p.locator('[role="group"][aria-label="View"]').locator('xpath=..'), 'lineup-layouts');
    await p.getByRole('button', { name: 'Show all on one page' }).first().click(); await p.waitForTimeout(250);
  } else {
    await button(p, 'Team sheet').click(); await p.waitForTimeout(250);
    await panelOf(p, 'Team sheet').locator('div[style*="cursor: pointer"]').first().click(); await p.waitForTimeout(200);
    await shot(gridOf(p, 'Player statistics'), 'lineup-layouts');
    await panelOf(p, 'Team sheet').locator('div[style*="cursor: pointer"]').first().click(); await p.waitForTimeout(150);
    await button(p, 'Overview').click(); await p.waitForTimeout(250);
  }

  await p.click('button:has-text("PLAY MATCH")'); await p.waitForTimeout(300);
  await button(p, '4×').click(); await p.waitForTimeout(9000);
  await button(p, 'PAUSE').click(); await p.waitForTimeout(300);
  await shot(gridOf(p, 'Commentary'), 'match');
  // Dyslexia mode shows the commentary or the stats, one at a time.
  if (DYSLEXIC) { await button(p, 'Match stats').click(); await p.waitForTimeout(200); }
  await shot(panelOf(p, 'Match stats'), 'match-stats');
  if (DYSLEXIC) { await button(p, 'Commentary').click(); await p.waitForTimeout(200); }
  await shot(panelOf(p, 'Commentary'), 'commentary');
  await button(p, 'PLAY').click();
  await button(p, '20×').click();
  await p.waitForSelector('button:has-text("START QUARTER 2")', { timeout: 120000 });
  await shot(panelOf(p, 'Pick your seven'), 'quarter-break');
  // Not every break has notes from the sideline: take the first that does.
  let sideline = false;
  const sidelineShot = async () => {
    if (sideline || !(await p.locator('[data-sideline-notes]').count())) return;
    await shot(p.locator('[data-sideline-notes]').first(), 'sideline-notes');
    sideline = true;
  };
  await sidelineShot();
  await shot(p.locator('h2', { hasText: 'End of Q' }).first().locator('xpath=../..'), 'quarter-break-panel');
  await walkSteps(p, 'quarter-break');
  for (let q = 2; q <= 4; q++) {
    await p.waitForSelector(`button:has-text("START QUARTER ${q}")`, { timeout: 120000 });
    await sidelineShot();
    // The Priority row: choosing one should reach the match (it runs in a
    // worker) and come back in the line under the score.
    if (q === 3 && await p.locator('[data-emphasis]').count()) {
      await p.locator('[data-emphasis] button', { hasText: 'Prioritise attack' }).first().click();
      // The rest of the match is played again first, which takes a second or two.
      await p.locator('text=/prioritising attack/').first().waitFor({ timeout: 30000 }).catch(() => {});
      const said = await p.locator('h2', { hasText: /End of Q|Half time/ }).first().locator('xpath=../..').innerText();
      if (!/prioritising attack/.test(said)) throw new Error('Choosing Prioritise attack did not reach the match.');
      console.log('priority: reached the match');
      await check(panelOf(p, 'Team plan'), 'team plan in a match');
    }
    await fillTeamSheet(p);
    await p.click(`button:has-text("START QUARTER ${q}")`); await p.waitForTimeout(250);
    await button(p, '20×').click();
  }
  await p.waitForSelector('text=THE WEEK IN REVIEW', { timeout: 180000 });
  await shot(p.locator('text=Full time.').locator('xpath=ancestor::div[2]'), 'full-time');
  await button(p, 'REPLAYS').click(); await p.waitForTimeout(400);
  await shot(gridOf(p, 'Key moments'), 'replays');
  await button(p, 'MATCH').click(); await p.waitForTimeout(300);
  await p.click('text=THE WEEK IN REVIEW'); await p.waitForTimeout(400);
  await shot(gridOf(p, 'From the changing room'), 'recap');
  await walkSteps(p, 'recap', true);
  await p.click("button:has-text('FINISH WEEK')"); await p.waitForTimeout(600);
  // If the week made the papers, the paper spins in over the screen. Put it
  // down so the steps below can be clicked. (Whether a week makes the papers
  // depends on the match, so it is not one of the Help pictures.)
  if (await p.locator('.paper-overlay').count()) {
    console.log('This week made the papers:', await p.locator('.paper-overlay .paper').getAttribute('aria-label'));
    await p.locator('.paper-overlay button').click(); await p.waitForTimeout(300);
  }
  // Individual focus is its own sub-tab. Pictured after the first match, so
  // the rows have a match of form to show; then back to the week's page.
  await button(p, 'TRAINING').click(); await p.waitForTimeout(300);
  await button(p, 'PLAYERS').click(); await p.waitForTimeout(250);
  try {
    await panelOf(p, 'Individual focus ·').scrollIntoViewIfNeeded();
    const box = await panelOf(p, 'Individual focus ·').locator('xpath=..').boundingBox();
    await save('individual-focus', await p.screenshot({ clip: { x: box.x, y: box.y, width: box.width, height: Math.min(box.height, 470) } }));
  } catch (e) { failed.push('individual-focus'); console.log('FAIL individual-focus -', e.message.split('\n')[0]); }
  await button(p, 'THIS WEEK').click(); await p.waitForTimeout(250);
  await button(p, 'LEAGUE').click(); await p.waitForTimeout(300);
  await shot(gridOf(p, 'Recent results'), 'league');
  await button(p, 'RECORD').click(); await p.waitForTimeout(300);
  await shot(gridOf(p, 'Manager record'), 'record');
  await button(p, 'CLUB').click(); await p.waitForTimeout(300);
  await shot(gridOf(p, 'Club name'), 'club');
  await p.close();

  /* ---- Week 4: a festival has been played ------------------------------ */
  p = await open('week4.json');
  await button(p, 'SQUAD').click(); await p.waitForTimeout(400);
  await shot(panelOf(p, 'Squads').locator('xpath=..'), 'squads-festival');
  await p.close();

  /* ---- Season 4 pre-season: arrivals, girls coming up, helpers -------- */
  p = await open('season4.json');
  await button(p, 'SQUAD').click(); await p.waitForTimeout(400);
  await shot(panelOf(p, 'Squads').locator('xpath=..'), 'squads-arrivals');
  await p.close();

  /* ---- The end of season 1: the season review ------------------------- */
  p = await open('seasonend.json');
  await button(p, 'SEASON').click(); await p.waitForTimeout(400);
  if (DYSLEXIC) {
    await walkSteps(p, 'season-review', true);
    await shot(p.locator('nav[aria-label="Steps"]').first().locator('xpath=..'), 'season-review');
  } else {
    await shot(gridOf(p, 'Awards'), 'season-review');
  }
  // Help entries added lately, checked as they read.
  if (AUDIT) {
    await button(p, 'Help').click(); await p.waitForTimeout(300);
    for (const term of ['Coaching a zone', 'From the sideline', 'Priority', 'Coaching shooting']) {
      await p.fill('input[placeholder="Search…"]', term); await p.waitForTimeout(200);
      await p.getByRole('button', { name: term, exact: true }).first().click(); await p.waitForTimeout(250);
      await check(p.locator('body'), `help: ${term}`);
    }
  }
  await p.close();
} catch (e) {
  console.log('STOPPED:', e.message.split('\n')[0]);
  if (process.env.HELP_DEBUG) for (const pg of ctx.pages()) await pg.screenshot({ path: process.env.HELP_DEBUG, fullPage: true }).catch(() => {});
} finally {
  await browser.close();
}

if (AUDIT) {
  const uniq = [...new Set(problems)];
  console.log(uniq.length ? `\nDyslexia-mode audit: ${uniq.length} problem(s)` : '\nDyslexia-mode audit: clean');
  for (const pr of uniq) console.log('  ' + pr);
  if (uniq.length) process.exitCode = 1;
}
const missing = SHOTS.filter((n) => !done.has(n));
if (pageErrors.length) console.log('Errors in the game while capturing:', pageErrors);
if (missing.length || pageErrors.length) {
  console.error(`\n${missing.length} screenshot(s) not taken: ${missing.join(', ') || '-'}`);
  console.error('A screen has probably changed. Update the step for it in capture.mjs, then run again.');
  process.exit(1);
}
console.log(`\nAll ${SHOTS.length} screenshots written to public/help/.`);
