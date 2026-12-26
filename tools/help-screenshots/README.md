# Help screenshots

The Help tab (`src/help.js`, drawn by `HelpTab` in `src/app.jsx`) shows real
screenshots of the game from `public/help/`. They do not update themselves.

**Whenever you change anything the player can see — a screen, a panel, a
button, a label, a colour — re-run the generator and check the words in
`src/help.js` still match.**

## Run it

One-off setup:

```bash
npm i -D playwright sharp
npx playwright install chromium
```

Each time:

```bash
npm run build
npx vite preview --port 4173 &                 # serve the built game
node tools/help-screenshots/make-saves.mjs     # two saved careers (about 100 s on four cores)
node tools/help-screenshots/capture.mjs        # 38 screenshots (about 4 min)
node tools/help-screenshots/check.mjs          # everything present and linked
kill %1                                        # stop the preview server
```

Or all in one, with the scripts below in `package.json`:
`npm run build && npm run help:shots`. The runner starts and stops the
preview server itself.

```json
"help:shots": "node tools/help-screenshots/run.mjs",
"help:check": "node tools/help-screenshots/check.mjs"
```

`help:check` is quick and needs no browser: worth adding to your test run.

Add `tools/help-screenshots/.saves/` to `.gitignore`: the saves are rebuilt
each time.

## Dyslexia-friendly mode, and proving classic is unchanged

The same steps can run in dyslexia-friendly mode, and check every screen
they capture against that mode's rules (no text under 15px, no italics or
capitals, 4.5:1 contrast, nothing wider than the window):

```bash
HELP_SEED=1 HELP_AUDIT=1 HELP_READING='{"on":true,"tint":"cream"}' \
  HELP_RAW_DIR=/tmp/dx node tools/help-screenshots/capture.mjs
```

`tint` is `cream`, `peach`, `blue` or `dark`. The run fails if the audit
finds a problem. `HELP_RAW_DIR` writes full-size PNGs there and leaves
`public/help/` alone; `HELP_SEED` fixes the game's random numbers so two runs
draw the same squads.

To prove a change leaves the classic look alone, capture before and after
with the same `HELP_SEED` into two folders, then
`node tools/help-screenshots/compare.mjs <before> <after>`.

## The files

| file | what it does |
|---|---|
| `shots.mjs` | the list of every screenshot by name |
| `make-saves.mjs` | plays careers headlessly to reach screens a new game cannot show (players arriving at a taster session; the season review and its awards) |
| `../match-pool.mjs`, `../play-match.mjs` | play several matches at once, for `make-saves.mjs` |
| `capture.mjs` | drives the built game in a browser and writes `public/help/<name>.webp` |
| `audit.mjs` | the dyslexia-friendly mode's rules, checked on a live screen (`HELP_AUDIT`) |
| `compare.mjs` | compares two folders of screenshots pixel by pixel |
| `check.mjs` | no browser, runs in a second: every entry's image exists, every link resolves, and warns if `src/app.jsx` is newer than the screenshots |

## When something fails

`capture.mjs` exits with an error naming any screenshot it could not take.
That almost always means a screen changed: a heading was renamed, a button's
text changed, a panel moved. Fix the step for that screenshot in
`capture.mjs` (each step finds its panel by the heading text on screen).

To add a screenshot: add its name to `shots.mjs`, add a step to
`capture.mjs`, and set `image: '<name>'` on the entry in `src/help.js`.

If `make-saves.mjs` says no career gave the screen it needs, widen the seeds
or clubs it tries.

A match takes two or three seconds, so what `make-saves.mjs` costs is how many
it plays on the game's own engine (`'chain'`). Use the quick one (`'emulate'`)
for a season only if nothing from it can be seen in a screenshot.

## What the help may say

The Help tab explains **how to play**: what each screen and control does, and
the rules of the competition (when squads can change, how many can play up).
It must **never** explain how the game works underneath (what makes a player
improve, what decides a match, what affects mood) and **never** advise what a
good manager would do. Keep new entries to that rule. See
`docs/HELP_MAINTENANCE.md`.
