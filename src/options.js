/* GAME OPTIONS: choices about how the game runs, kept in this browser like
   the reading settings (theme.js), not in the save. */

export const OPTIONS_KEY = 'netball-manager:options';

/* `nextButton`: the floating What next? button (NextBar.jsx). Off unless
   asked for: on a phone it covers part of the page. */
export const DEFAULT_OPTIONS = { nextButton: false };

export function loadOptions() {
  try {
    /* A match engine stored when there were two to choose from is ignored. */
    const raw = JSON.parse(localStorage.getItem(OPTIONS_KEY));
    return { nextButton: !!raw && raw.nextButton === true };
  } catch {
    return { ...DEFAULT_OPTIONS };
  }
}

export function storeOptions(o) {
  try { localStorage.setItem(OPTIONS_KEY, JSON.stringify(o)); } catch { /* storage unavailable: fine */ }
}
