/* GAME OPTIONS: choices about how the game runs, kept in this browser like
   the reading settings (theme.js), not in the save. */

export const OPTIONS_KEY = 'netball-manager:options';

/* Which match engine plays the matches (emulate-match.js `setMatchEngine`).
   A match keeps the engine it started with, so a change applies from the
   next match, the other clubs' fixtures included. */
export const ENGINE_CHOICES = [
  {
    id: 'chain', label: 'State machine',
    note: 'Every pass, catch and decision is played out, one player at a time. Stats, commentary and the sideline notes come from what really happened.',
  },
  {
    id: 'emulate', label: 'Chain',
    note: 'The engine the game launched with: each attack is played as a whole, and the court shows a picture of it.',
  },
];

/* `nextButton`: the floating What next? button (NextBar.jsx). Off unless
   asked for: on a phone it covers part of the page. */
export const DEFAULT_OPTIONS = { engine: 'chain', nextButton: false };

export function loadOptions() {
  try {
    const raw = JSON.parse(localStorage.getItem(OPTIONS_KEY));
    if (!raw || typeof raw !== 'object') return { ...DEFAULT_OPTIONS };
    return {
      engine: ENGINE_CHOICES.some((e) => e.id === raw.engine) ? raw.engine : DEFAULT_OPTIONS.engine,
      nextButton: raw.nextButton === true,
    };
  } catch {
    return { ...DEFAULT_OPTIONS };
  }
}

export function storeOptions(o) {
  try { localStorage.setItem(OPTIONS_KEY, JSON.stringify(o)); } catch { /* storage unavailable: fine */ }
}
