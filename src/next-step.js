/* WHAT NEXT? The one thing the week is waiting for. Pure, so the order of a
   week is written down, and tested, in one place.

   Each step says where it is done (`tab`, `view`) and what to press there
   (`target`, a data-next-target on the screen). The button only ever takes the
   coach there and points: it never trains, plays or finishes for her. */
const at = (id, label, icon, tab, target, view) => ({ id, label, icon, tab, target, ...(view ? { view } : {}) });

export function nextStep({ seasonReport, seasonOver, match, recap, awarded, squadIssue, session, trainingDone, lineupReady }) {
  if (seasonReport) return at('season', 'Read the season review', 'season', 'season', 'season');
  if (match) {
    if (match.finished) {
      if (!recap) return { ...at('review', 'Read the week review', 'review', 'match', 'review'), open: 'recap' };
      return awarded ? at('finish', 'Finish the week', 'review', 'recap', 'finish')
        : at('award', 'Choose your Player of the Match', 'review', 'recap', 'award');
    }
    if (match.awaitingLineup) {
      return lineupReady ? at('quarter', `Get ready for quarter ${match.quarter}`, 'lineup', 'lineup', 'play', 'overview')
        : at('seven', `Pick your seven for quarter ${match.quarter}`, 'lineup', 'lineup', 'sheet', 'overview');
    }
    return at('watch', 'Watch the match', 'court', 'match', null);
  }
  if (seasonOver) return null;
  if (!trainingDone) {
    if (squadIssue) return at('squads', 'Sort out your squads', 'squads', 'squad', null, 'squads');
    return session ? at('train', 'Run this week’s training', 'training', 'training', 'run')
      : at('session', 'Choose a training session', 'training', 'training', 'session');
  }
  return lineupReady ? at('play', 'Play the match', 'match', 'lineup', 'play', 'overview')
    : at('team', 'Pick your team', 'lineup', 'lineup', 'sheet', 'overview');
}
