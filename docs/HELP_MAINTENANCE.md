# Keeping the Help tab right

**For anyone changing this game — a person or an AI model: if your change
alters anything the player sees, the Help tab is part of your change.**

## The checklist

When you change a screen, panel, button, label, rule or feature:

1. **Words.** Find the entries in `src/help.js` that describe it (search for
   the screen or button name) and update them. Add an entry for anything new
   the player can do. Every entry needs `id`, `term`, `section`, `text`, and
   usually `see` links to related entries.
2. **Screenshots.** Re-run the generator:
   `npm run build && npm run help:shots`
   (or the step-by-step commands in `tools/help-screenshots/README.md`).
3. **Check.** `node tools/help-screenshots/check.mjs` must pass. It also
   warns if `src/app.jsx` has changed since the screenshots were taken.
4. **Look.** Open the Help tab and read the entries you touched next to
   their screenshots.

A change is not finished while the Help tab describes the old game.

## What the help may and may not say

The Help tab is a dictionary of **how to play**.

It may say:
- what each screen, panel, button and number is, and how to use it;
- the rules of the competition, because players need them to play — e.g.
  "Squads can change in the first week and the week halfway through",
  "Up to two players can play up in a match".

It must never say:
- how the game works underneath — what makes a player improve, what decides
  a result, what changes a player's mood, how anything is calculated;
- what a good manager would do — no tips, no "try rotating", no "this is
  where real progress comes from".

The one exception is the Coach's handbook, written as a coaching manual: which
session works on each skill, and the coaching principles of each way of
defending. It never says which plan beats which.

One entry, "The game and real netball", compares the game's match numbers with
published ones (the designer asked for it). It draws `src/evidence-data.js`.
**After a change to the match engine, run `node tools/evidence-report.mjs`
(about 2 minutes) to measure them again;** `tests/evidence.test.mjs` fails until
you do. Read its notes against the new numbers too.

Discovering those things is the game. If in doubt, describe the control and
leave the consequences out.

## Where things are

- `src/help.js` — every entry, in nine sections, plus the rules above in
  its header.
- `HelpTab` in `src/app.jsx` — the screen itself (search, by-topic and A–Z
  views, entry with screenshot and "see also" links).
- `public/help/*.webp` — the screenshots, generated; do not edit by hand.
- `tools/help-screenshots/` — the generator and the check.
