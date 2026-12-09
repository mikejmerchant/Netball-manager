/* Every screenshot the Help tab uses, by file name (public/help/<name>.webp).

   capture.mjs takes all of these; check.mjs compares this list with the
   `image:` fields in src/help.js. If you add a screenshot to an entry, add
   its name here and a step for it in capture.mjs. */
export const SHOTS = [
  'tabs', 'new-game', 'reading-settings',
  'squads-preseason', 'squad-table', 'player-detail', 'check-in', 'club-roles', 'notebook', 'squads-after-moves', 'word-with-her', 'squad-layouts',
  'training-week', 'training-session', 'training-plan', 'individual-focus', 'playbook-training', 'news', 'session-report',
  'team-sheet-picker', 'lineup-layouts', 'team-plan', 'instructions', 'scouting',
  'match', 'match-stats', 'commentary', 'quarter-break', 'quarter-break-panel', 'sideline-notes', 'full-time',
  'replays', 'recap', 'league', 'season-review', 'record', 'club',
  'squads-festival', 'squads-arrivals',
];
