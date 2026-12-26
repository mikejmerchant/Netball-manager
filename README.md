# Netball Manager — deployable build

The **emulation engine** ships here. The simulation is still in the tree and
still passes its own tests, but it no longer runs the matches you play.

Verified (in the original project): `npm run build` succeeds, every asset serves 200 from `dist/`, the
component renders 5/5 clean headlessly, and the full test suite passes.

## Versions

Everything is pinned in `package.json` and resolved exactly in
`package-lock.json`, so `npm install` gets the same versions here and on
Netlify. You do not pick a Vite version yourself.

| | version | why |
|---|---|---|
| Vite | 8.3.4 | verified building this project; `npm audit` clean |
| @vitejs/plugin-react | 6.1.2 | matches Vite 8 |
| React | 18.3.1 | what the app is written against |
| Node | 20 | set in `netlify.toml`; 18+ works locally |

Vite 5 also builds this fine, but carries four known dev-server advisories
(esbuild request forgery, a path traversal in optimized-deps `.map` handling,
and two Windows-only `server.fs.deny` issues). None of them affect the built
output that Netlify serves — they are all about the local `npm run dev`
server — but there is no reason to stay behind.

## Deploy

```bash
npm install
npm run build        # -> dist/
```

Push to a Git repo, then Netlify → **Add new site → Import an existing
project** → pick the repo → accept the settings. `netlify.toml` sets build
command `npm run build`, publish `dist`, Node 20. No env vars, no redirects,
no backend.

One-off without Git: `npm run build`, then drag `dist/` onto Netlify's Sites
page.

## What changed from the previous deploy

**It builds from source now.** The old folder carried a pre-concatenated
`netball-manager.jsx` plus loose engine files for the worker, which was fragile
and needed hand-assembly. Vite resolves the module graph itself, so `src/` is
just the project's `src/`. Copy the folder across after any engine change and
rebuild — nothing to stitch together.

That also removes the trap from last time: the worker needed its own copy of
the engine beside the artifact, and leaving it out failed the build with
*Could not resolve entry module "src/match-worker.js"*.

## The engines

| file | what |
|---|---|
| `src/emulate.js` | the possession model — management state in, outcomes out (the older engine, still selectable in Options) |
| `src/picture.js` | choreography — a possession in, a watchable picture out (the real passes, for the pass chain) |
| `src/emulate-match.js` | the adapter: runs either engine behind the interface the UI and worker drive |
| `src/chain.js`, `src/chain-live.js` | the pass-chain engine (the default): every pass of a possession, decided and explained |
| `src/set-plays.js` | the set-play interpreter the training-screen rehearsal runs |
| `src/court.js` | the court's measurements and position rules |
| `src/engine.js` | the façade. Re-exports the match functions from the adapter |

The swap happens in `engine.js` alone, so `app.jsx` and `match-worker.js` drive
the new engine unchanged.

## Two things worth knowing

**Saves live in the browser's localStorage**, keyed to origin. A save made on
`localhost` will not appear on the Netlify URL, and a deploy preview gets its
own URL and therefore its own saves.

**Save version is 21: the adult game.** Every player is 18 or over, and a
career climbs from the Local League to the Premiership; there are no junior
age groups. Careers saved by the junior game (version 20 and before) are not
read: they do not appear on the load screen, and a file of one is refused.
The junior game is kept on the `junior-league` branch.

## Tests and lint

```bash
npm test         # engine and Help tab tests (Node's built-in runner; needs Node 22+)
npm run lint     # ESLint; errors fail, warnings don't
npm run check    # lint, then tests, then build
```

`tests/engine.test.mjs` covers league generation, AI fixtures, a managed
match played to full time the way `match-worker.js` plays it, and saves. Its
**engine fingerprint** pins exact scores for a few seeded matches. Any change
to how matches play out fails it on purpose: if the change was intended,
update the numbers in the same commit.

`tests/help.test.mjs` runs the Help tab check.

The original project's tests, the regression and render suites, aren't in
this repo.


Changing anything the player sees? Update the Help tab too: see docs/HELP_MAINTENANCE.md

## Phones, tablets and desktops

`src/device.js` decides which kind of screen the game is on: under 600px
wide is **mobile**, under 1024px **tablet**, wider is **desktop**; a
touch-only screen is never a desktop (up to 1366px it is a tablet, and a
phone on its side is still mobile). It is worked out again when the window
changes, and written onto `<html data-device="…">` for `src/responsive.css`.

Screens pick their layout with `cols(desktopColumns, { tablet, mobile })` and
`pick({ desktop, tablet, mobile })`. Desktop always gets exactly what it is
given, so the desktop game is unchanged. On a phone the side-by-side panels
stack into one column, the tabs become one sticky row that scrolls sideways,
wide tables scroll inside their panel, and the match screen puts the score and
controls above a court sized to fit beside them.
