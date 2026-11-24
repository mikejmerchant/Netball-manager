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
node tools/help-screenshots/make-saves.mjs     # two saved careers (about 30 s)
node tools/help-screenshots/capture.mjs        # 26 screenshots (about 2 min)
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

## The files

| file | what it does |
|---|---|
| `shots.mjs` | the list of every screenshot by name |
| `make-saves.mjs` | plays two careers headlessly to reach screens a new game cannot show (a festival result; players arriving at a taster session) |
| `capture.mjs` | drives the built game in a browser and writes `public/help/<name>.webp` |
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

## What the help may say

The Help tab explains **how to play**: what each screen and control does, and
the rules of the competition (when squads can change, how many can play up).
It must **never** explain how the game works underneath (what makes a player
improve, what decides a match, what affects mood) and **never** advise what a
good manager would do. Keep new entries to that rule. See
`docs/HELP_MAINTENANCE.md`.
