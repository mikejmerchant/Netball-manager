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

for (const f of ['season4.json', 'seasonend.json']) {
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
  /* The What next button floats over the foot of the page, so it is left out of
     the pictures. It has its own. */
  await p.addStyleTag({ content: '[data-next-bar] { visibility: hidden }' });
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
/* Go to a page of the game: its place in the main row, then the page in the
   row under it. NAV in src/app.jsx is the map this follows. */
const PLACE = {
  news: 'news', squad: 'squad', training: 'training', lineup: 'match', match: 'match', recap: 'match', replays: 'match',
  league: 'league', cup: 'league', season: 'league', record: 'league', club: 'club', finances: 'club',
};
const go = async (p, tab, view) => {
  if (PLACE[tab]) { await p.locator(`[data-nav="${PLACE[tab]}"]`).click(); await p.waitForTimeout(200); }
  const page = p.locator(`[data-tab="${tab}"]${view ? `[data-view="${view}"]` : ''}`).first();
  if (await page.count()) await page.click();
  await p.waitForTimeout(300);
};
const training = async (p, id) => { await p.locator(`[data-training="${id}"]`).click(); await p.waitForTimeout(250); };
/* Speeds: Watch, Fast or Fastest. */
const speed = (p, name) => p.getByRole('button', { name: `${name} speed` }).click();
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
  // "Show all on one page" joins the row once every step has been read.
  const stepButtons = nav.locator('button').filter({ hasNotText: /^(Show all on one page|One step at a time)$/ });
  const n = await stepButtons.count();
  for (let k = 0; k < n; k++) {
    // A later step opens only from the one before it, with Next.
    if (k > 0) await p.getByRole('button', { name: /^Next: / }).first().click();
    else await stepButtons.first().click();
    await p.waitForTimeout(200);
    if (AUDIT) for (const pr of await audit(p, p.locator('body'))) problems.push(`${name} step ${k + 1}: ${pr}`);
    if (RAW) fs.writeFileSync(path.join(RAW, `${name}-step${k + 1}.png`), await p.screenshot({ fullPage: true }));
  }
  await stepButtons.nth(endOnLast ? n - 1 : 0).click();
  await p.waitForTimeout(150);
}

/* Dyslexia mode: a page whose detail is folded. Every fold is opened, checked
   and closed again, or left open. */
async function walkFolds(p, name, leaveOpen = false) {
  if (!DYSLEXIC) return;
  const heads = p.locator('[data-fold] > button');
  const n = await heads.count();
  if (!n) { problems.push(`${name}: no folds found`); return; }
  if (await p.locator('nav[aria-label="Steps"]').count()) problems.push(`${name}: still has steps`);
  if (RAW) fs.writeFileSync(path.join(RAW, `${name}-page.png`), await p.screenshot({ fullPage: true }));
  for (let k = 0; k < n; k++) await heads.nth(k).click();
  for (const b of await p.locator('[data-every-number][aria-expanded="false"]').all()) await b.click();
  await p.waitForTimeout(200);
  if (AUDIT) for (const pr of await audit(p, p.locator('body'))) problems.push(`${name}, all open: ${pr}`);
  if (RAW) fs.writeFileSync(path.join(RAW, `${name}-open.png`), await p.screenshot({ fullPage: true }));
  if (!leaveOpen) for (let k = 0; k < n; k++) await heads.nth(k).click();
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
    // Its own pair of buttons: other settings in the panel have an Off too.
    const mode = p.getByRole('group', { name: 'Dyslexia-friendly mode' });
    if (!wasOn) { await mode.getByRole('button', { name: /^on$/i }).click(); await p.waitForTimeout(300); }
    await shot(p.locator('text=Dyslexia-friendly mode').first().locator('xpath=../..'), 'reading-settings');
    if (!wasOn) { await mode.getByRole('button', { name: /^off$/i }).click(); await p.waitForTimeout(300); }
  }
  await p.click('text=NEW GAME');
  await p.waitForTimeout(300);
  try { await save('new-game', await p.screenshot({ clip: { x: 0, y: 0, width: 1280, height: 760 } })); }
  catch (e) { failed.push('new-game'); }
  await p.fill('input', 'Coach');
  await p.click('text=Alderley Arrows');
  await p.click('button:has-text("START WITH")');
  await p.waitForTimeout(600);
  await p.locator('[data-nav="squad"]').click(); await p.waitForTimeout(200);
  try {
    const a = await p.locator('nav[aria-label="Main"]').boundingBox(), b = await p.locator('nav[aria-label="Squad pages"]').boundingBox();
    await save('tabs', await p.screenshot({ clip: { x: a.x, y: 0, width: a.width, height: b.y + b.height + 6 } }));
  } catch (e) { failed.push('tabs'); console.log('FAIL tabs -', e.message.split('\n')[0]); }

  await go(p, 'squad', 'squads');
  await shot(panelOf(p, 'Squads').locator('xpath=..'), 'squads-preseason');
  await go(p, 'squad', 'players');
  await shot(panelOf(p, 'Players ·'), 'squad-table');
  if (DYSLEXIC) {
    // Every column group of the squad table.
    const groups = panelOf(p, 'Players ·').locator('[role="group"][aria-label="Columns"] button');
    for (let k = 0; k < await groups.count(); k++) {
      await groups.nth(k).click(); await p.waitForTimeout(120);
      if (AUDIT) for (const pr of await audit(p, p.locator('body'))) problems.push(`squad-table group ${k + 1}: ${pr}`);
    }
  }
  // A row opens her player page over the screen.
  await p.locator('table tbody tr[style*="cursor: pointer"]').first().click(); await p.waitForTimeout(300);
  // The page scrolls inside its own window, so picture what is on screen.
  if (DYSLEXIC) await shot(p.locator('[data-player-page]'), 'player-detail');
  else {
    const box = await p.locator('[data-player-page] > div').boundingBox();
    await save('player-detail', await p.screenshot({ clip: { x: box.x, y: 0, width: box.width, height: 1000 } }));
  }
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
  // The notebook, opened from her page: her card comes first, open. Then its
  // other pages, checked: Team from where they see themselves, Match filled.
  await p.getByRole('button', { name: /^📓 notebook$/i }).first().click(); await p.waitForTimeout(250);
  {
    const card = p.locator('[data-note-card]').first();
    await card.locator('input').fill('Told her she will start at GS next week');
    await card.getByRole('button', { name: /^add$/i }).click(); await p.waitForTimeout(250);
    await shot(card, 'notebook');
    await check(p.locator('[data-notebook]'), 'notebook players');
    await p.click('[data-note-page="team"]'); await p.waitForTimeout(150);
    await p.click('[data-start-team]'); await p.waitForTimeout(150);
    await check(p.locator('[data-notebook]'), 'notebook team');
    await p.click('[data-note-page="match"]'); await p.waitForTimeout(150);
    await p.click('[data-fill-team]'); await p.waitForTimeout(250);
    await shot(p.locator('[data-notebook]'), 'notebook-match');
  }
  await go(p, 'squad', 'squads');
  await p.locator('button:has-text("INVITE")').nth(0).click(); await p.waitForTimeout(150);
  await p.locator('button:has-text("INVITE")').nth(0).click(); await p.waitForTimeout(150);
  // The last of the first team: the row before the reserves begin.
  {
    const panel = panelOf(p, 'Squads').locator('xpath=..');
    const first = Number((await panel.innerText()).match(/First team · (\d+)/i)[1]);
    await panel.locator('[data-player-row] > button').nth(first - 1).click(); await p.waitForTimeout(150);
    await check(panel, 'squads, one player open');
  }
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
  // The other pages of the Squad tab.
  await go(p, 'squad', 'stars');
  await check(panelOf(p, 'Squad stars'), 'stars, five areas');
  await p.getByRole('button', { name: /^All \d+ skills$/ }).click(); await p.waitForTimeout(200);
  await shot(panelOf(p, 'Squad stars'), 'squad-layouts');
  if (DYSLEXIC) {
    await go(p, 'squad', 'players');
    await p.locator('table tbody tr[style*="cursor: pointer"]').first().click(); await p.waitForTimeout(300);
    await check(p.locator('[data-player-page]'), 'player page');
    await p.keyboard.press('Escape'); await p.waitForTimeout(250);
    if (await p.locator('[data-player-page]').count()) problems.push('player page: Escape did not close it');
  }

  // TRAINING: the week bar and the four area pages.
  await go(p, 'training');
  const clipBetween = async (topLoc, bottomLoc, name, maxH = 640) => {
    try {
      await topLoc.scrollIntoViewIfNeeded();
      const a = await topLoc.boundingBox(), b = await bottomLoc.boundingBox();
      const x = Math.min(a.x, b.x), y = a.y, w = Math.max(a.x + a.width, b.x + b.width) - x;
      await save(name, await p.screenshot({ clip: { x, y, width: w, height: Math.min(b.y + b.height - y, maxH) } }));
    } catch (e) { failed.push(name); console.log('FAIL', name, '-', e.message.split('\n')[0]); }
  };
  const weekBar = p.locator('text=Squad session:').first().locator('xpath=../../..');
  await clipBetween(weekBar, p.locator('text=Squad sessions').first().locator('xpath=..'), 'training-week', 560);
  await p.click('button:has-text("Shooting practice")'); await p.waitForTimeout(150);
  await shot(p.locator('text=Squad sessions').first().locator('xpath=..'), 'training-session');
  await training(p, 'team');
  await check(p.locator('body'), 'training team');
  await training(p, 'plan');
  await shot(panelOf(p, 'Which plan to practise'), 'training-plan');
  await training(p, 'fitness'); await check(p.locator('body'), 'training fitness');
  await training(p, 'players');
  await p.click("button:has-text(\"RUN THIS WEEK'S TRAINING\")"); await p.waitForTimeout(400);
  // It opens the report by itself.
  await shot(panelOf(p, 'Session report'), 'session-report');
  // The week's news has its own tab, where every new week starts.
  /* The What next? button says the right thing at each point in the week. */
  const nextIs = async (want) => {
    const got = await p.locator('[data-next-step]').getAttribute('data-next-step', { timeout: 5000 }).catch(() => null);
    if (got !== want) problems.push(`What next? said ${got}, not ${want}`);
  };
  await go(p, 'news');
  await shot(panelOf(p, 'News'), 'news');
  // What next? is an option, off to begin with. On, it takes you to the page,
  // then shows what to press. It is left on for the rest of the week.
  if (await p.locator('[data-next-step]').count()) problems.push('What next? is on by default');
  if (!(await button(p, 'ON TO THE LINE-UP ▸').count())) problems.push('news: no button to the Line-up');
  await p.locator('[data-menu]').click(); await p.locator('[data-next-option="on"]').click();
  await p.locator('[data-menu-panel]').getByRole('button', { name: 'Close' }).click(); await p.waitForTimeout(200);
  const seen = await p.addStyleTag({ content: '[data-next-bar] { visibility: visible !important }' });
  await shot(p.locator('[data-next-step]'), 'what-next');
  await p.locator('[data-next-step="team"]').click(); await p.waitForTimeout(250);
  if (!(await p.locator('text=Empty — tap to fill').count())) problems.push('What next? did not open the team sheet');
  await seen.evaluate((e) => e.remove());

  await go(p, 'lineup', 'overview');
  await p.click('text=Empty — tap to fill'); await p.waitForTimeout(250);
  await shot(panelOf(p, 'Team sheet'), 'team-sheet-picker');
  await p.click('text=Empty — tap to fill').catch(() => {});
  await fillTeamSheet(p);
  await walkSteps(p, 'lineup');
  await shot(panelOf(p, 'Team plan').locator('xpath=..'), 'team-plan');
  const lineupStep = async (name) => { if (DYSLEXIC) { await p.locator('nav[aria-label="Steps"] button', { hasText: name }).first().click(); await p.waitForTimeout(200); } };
  await lineupStep('Instructions');
  // The GA has the most to choose from. Give her one, show it, and take it back.
  await p.click('[data-instruct="GA"] > button');
  await p.click('[data-instruct="GA"] [data-instruction="show_for_it"]');
  await shot(panelOf(p, 'Match instructions'), 'instructions');
  await p.click('[data-instruct="GA"] > button');
  await check(panelOf(p, 'Match instructions'), 'instructions closed');
  await p.click('[data-instruct="GA"] > button');
  await p.click('[data-instruct="GA"] [data-instruction="none"]');
  await p.click('[data-instruct="GA"] > button');
  await lineupStep('Pick the team');
  await shot(panelOf(p, 'Scouting'), 'scouting');

  // The match plan, then back. In dyslexia mode, lay the steps out on one
  // page so PLAY MATCH can be reached.
  await go(p, 'lineup', 'match');
  await shot(panelOf(p, 'Match plan'), 'lineup-layouts');
  await go(p, 'lineup', 'overview');
  if (DYSLEXIC) await walkSteps(p, 'lineup again', true);

  await nextIs('play');
  await p.click('button:has-text("PLAY MATCH")'); await p.waitForTimeout(300);
  if (await p.locator('[data-next-step]').count()) problems.push('What next? is over the match');
  await speed(p, 'Fast'); await p.waitForTimeout(9000);
  await button(p, 'PAUSE').click(); await p.waitForTimeout(300);
  await shot(gridOf(p, 'Commentary'), 'match');
  await shot(panelOf(p, 'Commentary'), 'commentary');
  await button(p, 'PLAY').click();
  await speed(p, 'Fastest');
  await p.waitForSelector('button:has-text("START QUARTER 2")', { timeout: 120000 });
  await shot(panelOf(p, 'Pick your seven'), 'quarter-break');
  if (!['seven', 'quarter'].includes(await p.locator('[data-next-step]').getAttribute('data-next-step'))) problems.push('What next? is wrong at the quarter break');
  // Not every break has notes from the sideline: take the first that does.
  let sideline = false;
  const sidelineShot = async () => {
    if (sideline || !(await p.locator('[data-sideline-notes]').count())) return;
    await shot(p.locator('[data-sideline-notes]').first(), 'sideline-notes');
    sideline = true;
  };
  await sidelineShot();
  // Off the table, or the picture has a pop-up over it.
  await p.mouse.move(2, 2); await p.waitForTimeout(250);
  await shot(p.locator('h2', { hasText: 'End of Q' }).first().locator('xpath=../..'), 'quarter-break-panel');
  await walkFolds(p, 'quarter-break');
  // The list of players not selected shows the energy they have left, the
  // same as the quarter-break table, and not the week's condition.
  const benched = await p.locator('[data-bench-energy]').allInnerTexts();
  if (!benched.length || benched.some((t) => !/^\d+%$/.test(t.trim()))) problems.push(`quarter break: energy of players not selected reads ${benched.join(', ') || 'nothing'}`);
  for (let q = 2; q <= 4; q++) {
    await p.waitForSelector(`button:has-text("START QUARTER ${q}")`, { timeout: 120000 });
    await sidelineShot();
    // The Priority row: choosing one should reach the match (it runs in a
    // worker) and come back in the line under the score.
    if (q === 3 && DYSLEXIC) await p.locator('[data-fold="plan"] > button').click();
    if (q === 3 && await p.locator('[data-emphasis]').count()) {
      await p.locator('[data-emphasis]').getByRole('button', { name: 'Prioritise attack' }).click();
      // The rest of the match is played again first, which takes a second or two.
      const breakPanel = p.locator('h2', { hasText: /End of Q|Half time/ }).first().locator('xpath=../..');
      await breakPanel.locator('text=/prioritising attack/').first().waitFor({ timeout: 30000 }).catch(() => {});
      const said = await breakPanel.innerText();
      if (!/prioritising attack/.test(said)) throw new Error('Choosing Prioritise attack did not reach the match.');
      console.log('priority: reached the match');
      await check(panelOf(p, 'Team plan'), 'team plan in a match');
    }
    await fillTeamSheet(p);
    await p.click(`button:has-text("START QUARTER ${q}")`); await p.waitForTimeout(250);
    await speed(p, 'Fastest');
  }
  await p.waitForSelector('text=THE WEEK IN REVIEW', { timeout: 180000 });
  await shot(p.locator('text=Full time.').locator('xpath=ancestor::div[2]'), 'full-time');
  // The stats at the end, when the bars have all four quarters in them.
  // Dyslexia mode shows the commentary or the stats, one at a time.
  if (DYSLEXIC) { await button(p, 'Match stats').click(); await p.waitForTimeout(200); }
  await shot(panelOf(p, 'Match stats'), 'match-stats');
  await go(p, 'replays');
  await shot(gridOf(p, 'Key moments'), 'replays');
  await go(p, 'match');
  await nextIs('review');
  await p.click('text=THE WEEK IN REVIEW'); await p.waitForTimeout(400);
  await nextIs('award');
  await shot(gridOf(p, 'From the changing room'), 'recap');
  await walkFolds(p, 'recap');
  // Tapping a star gives her the award.
  await p.locator('[data-star-card]').nth(2).click(); await p.waitForTimeout(150);
  if (await p.locator('[data-star-card][aria-pressed="true"]').count() !== 1) problems.push('recap: tapping a star did not choose her');
  await check(p.locator('[data-match-stars]'), 'stars, one chosen');
  await nextIs('finish');
  await p.click("button:has-text('FINISH WEEK')"); await p.waitForTimeout(600);
  await nextIs('session');
  // If the week made the papers, the paper spins in over the screen. Put it
  // down so the steps below can be clicked. (Whether a week makes the papers
  // depends on the match, so it is not one of the Help pictures.)
  if (await p.locator('.paper-overlay').count()) {
    await check(p.locator('.paper-overlay'), 'newspaper');
    console.log('This week made the papers:', await p.locator('.paper-overlay .paper').getAttribute('aria-label'));
    await p.locator('.paper-overlay button:not([data-read-aloud])').click(); await p.waitForTimeout(300);
  }
  // Individual focus is its own sub-tab. Pictured after the first match, so
  // the rows have a match of form to show; then back to the week's page.
  await go(p, 'training');
  try {
    const focus = panelOf(p, 'Individual focus');
    await p.getByRole('button', { name: /^choose for a player$/i }).click();
    await focus.locator('[data-player-row] > button').first().click(); await p.waitForTimeout(200);
    await check(focus, 'individual focus, one player open');
    const sel = focus.locator('[data-player-row] select');
    await sel.selectOption(await sel.locator('option').nth(2).getAttribute('value'));
    await p.getByRole('button', { name: /^done$/i }).click();
    await focus.locator('[data-player-row] > button').first().click(); await p.waitForTimeout(200);
    await shot(focus, 'individual-focus');
  } catch (e) { failed.push('individual-focus'); console.log('FAIL individual-focus -', e.message.split('\n')[0]); }
  await go(p, 'league');
  await shot(gridOf(p, 'Recent results'), 'league');
  await go(p, 'record');
  await shot(gridOf(p, 'Manager record'), 'record');
  await go(p, 'club');
  await shot(gridOf(p, 'Club name'), 'club');
  // Checked, not pictured: the finances, the cup, and the settings menu.
  await go(p, 'finances'); await check(p.locator('body'), 'finances');
  await go(p, 'cup'); await check(p.locator('body'), 'cup');
  await p.locator('[data-menu]').click(); await p.waitForTimeout(200); await check(p.locator('[data-menu-panel]'), 'settings menu');
  await p.close();

  /* ---- Season 4 pre-season: open trials, a player from another club, volunteers -------- */
  p = await open('season4.json');
  await go(p, 'squad', 'squads');
  await shot(panelOf(p, 'Squads').locator('xpath=..'), 'squads-arrivals');
  await p.close();

  /* ---- The end of season 1: the season review ------------------------- */
  p = await open('seasonend.json');
  await go(p, 'season');
  if (DYSLEXIC) {
    await walkSteps(p, 'season-review', true);
    await shot(p.locator('nav[aria-label="Steps"]').first().locator('xpath=..'), 'season-review');
  } else {
    await shot(gridOf(p, 'Awards'), 'season-review');
  }
  // Help entries added lately, checked as they read.
  if (AUDIT) {
    await go(p, 'help');
    for (const term of ['Coaching a zone', 'From the sideline', 'Priority', 'Coaching shooting', 'The game and real netball']) {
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

{
  const uniq = [...new Set(problems)];
  const what = AUDIT ? 'Dyslexia-mode audit' : 'Checks along the way';
  console.log(uniq.length ? `\n${what}: ${uniq.length} problem(s)` : `\n${what}: clean`);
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
