/* WHAT THE ASSISTANT SAW: a few lines at each quarter break about the
   match-ups on court, the kind of thing a coach hears from whoever stood on
   the sideline with the notebook. They are there to help the manager decide
   who needs a word, so each one is about a pair of players, or one girl, and
   names them.

   Only what a person watching could have seen: who was quicker, who scored,
   who kept losing the ball. No ratings and no numbers the game keeps hidden.
   Speed and height are visible from the side of the court; attributes like
   understanding are not, so they are never mentioned.

   Pure: reads the match object, changes nothing. */

const OPPOSITE = { GS: 'GK', GA: 'GD', WA: 'WD', C: 'C', WD: 'WA', GD: 'GA', GK: 'GS' };
const POS_ORDER = ['GS', 'GA', 'WA', 'C', 'WD', 'GD', 'GK'];
const POS_NAME = {
  GS: 'shooter', GA: 'goal attack', WA: 'wing attack', C: 'centre',
  WD: 'wing defence', GD: 'goal defence', GK: 'keeper',
};

const MAX_NOTES = 4;
/* A clear gap in pace, on the 1–20 scale. A point or two either way is
   nothing anyone on the sideline would remark on. */
const SPEED_GAP = 3;
const HEIGHT_GAP = 7;   // centimetres

const times = (n) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);

/* Who played each bib in the quarter just finished, both sides. */
function onCourt(m, side) {
  const team = side === 'home' ? m.homeTeam : m.awayTeam;
  const lineup = side === 'home' ? m.homeLineup : m.awayLineup;
  const byId = new Map(((team && team.players) || []).map((p) => [p.id, p]));
  const out = {};
  for (const pos of POS_ORDER) {
    const id = lineup && lineup[pos];
    if (id && byId.has(id)) out[pos] = byId.get(id);
  }
  return out;
}

function statsOf(m, side, p) {
  const e = p && m.participation && m.participation[side] && m.participation[side][p.id];
  return (e && e.stats) || {};
}

/* Every note has a weight (how much it matters) and a `tone`: 'warn' for
   something going wrong for us, 'good' for something going right, 'info'
   otherwise. The strongest few are kept, at most one per player of ours, so
   one girl's bad quarter does not fill the list. */
export function quarterObservations(m) {
  if (!m || !m.participation || !m.homeTeam || !m.awayTeam) return [];
  const ours = onCourt(m, 'home');
  const theirs = onCourt(m, 'away');
  const notes = [];
  /* `kind` keeps the list varied: one note of each kind at most. */
  let kind = '';
  const add = (who, weight, tone, text) => notes.push({ who, weight, tone, text, kind });

  for (const pos of POS_ORDER) {
    const me = ours[pos];
    const opp = theirs[OPPOSITE[pos]];
    if (!me || !opp) continue;
    const ms = statsOf(m, 'home', me);
    const os = statsOf(m, 'away', opp);
    const oppName = `their ${POS_NAME[OPPOSITE[pos]]}`;
    const speedGap = (opp.attr?.speed || 0) - (me.attr?.speed || 0);
    const heightGap = (opp.heightCm || 0) - (me.heightCm || 0);
    const defender = pos === 'GK' || pos === 'GD' || pos === 'WD' || pos === 'C';
    const wonBack = (ms.intercepts || 0) + (ms.forced || 0);

    /* Their shooters against our circle defence. */
    kind = 'their-shooter';
    if ((pos === 'GK' || pos === 'GD') && (os.shots || 0) >= 4) {
      const pc = os.goals / os.shots;
      if (pc >= 0.75) {
        const why = heightGap >= HEIGHT_GAP
          ? `She has a good few centimetres on ${me.name}, who can’t get a hand near the ball.`
          : speedGap >= SPEED_GAP
            ? `She is getting away from ${me.name} before the feed comes in.`
            : `${me.name} had her last quarter, and she is still getting clean looks at the post.`;
        add(me.id, 6 + os.goals / 2, 'warn', `${oppName[0].toUpperCase()}${oppName.slice(1)}, ${opp.name}, has ${os.goals} from ${os.shots}. ${why}`);
        continue;
      }
      if (pc <= 0.45 && (ms.rebounds || ms.intercepts)) {
        add(me.id, 3, 'good', `${me.name} is making ${oppName} work for every shot: ${os.goals} from ${os.shots} so far.`);
        continue;
      }
    }

    /* Pace in the mid-court: the example everybody gives. */
    kind = 'pace';
    if (defender && pos !== 'GK' && speedGap >= SPEED_GAP && wonBack <= 1) {
      add(me.id, 5.5 + speedGap / 2, 'warn',
        `${oppName[0].toUpperCase()}${oppName.slice(1)}, ${opp.name}, is ${speedGap >= SPEED_GAP + 2 ? 'super fast' : 'quick'}. She is always two steps ahead of ${me.name}, who ${wonBack ? 'has won the ball only once' : 'hasn’t won a ball'} this match.`);
      continue;
    }
    kind = 'our-pace';
    if (!defender && speedGap <= -SPEED_GAP && (ms.feeds || ms.goals || ms.passes >= 6)) {
      add(me.id, 2 + -speedGap / 3, 'good', `${me.name} has the legs on ${oppName}, and is finding space whenever she wants it.`);
      continue;
    }

    /* Being read: their defender keeps picking off our player's passes. */
    kind = 'read';
    if ((ms.turnovers || 0) >= 3 && ((os.intercepts || 0) + (os.forced || 0)) >= 2) {
      add(me.id, 5 + ms.turnovers / 2, 'warn',
        `${oppName[0].toUpperCase()}${oppName.slice(1)}, ${opp.name}, has won our ball ${times((os.intercepts || 0) + (os.forced || 0))} now, and ${me.name} has given it away ${times(ms.turnovers)} this match.`);
      continue;
    }

    /* Our shooters. */
    kind = 'our-shooter';
    if ((pos === 'GS' || pos === 'GA') && (ms.shots || 0) >= 4) {
      const pc = ms.goals / ms.shots;
      if (pc < 0.5) {
        const why = heightGap >= HEIGHT_GAP
          ? `${oppName[0].toUpperCase()}${oppName.slice(1)} is taller and is getting a hand up to everything.`
          : (os.rebounds || 0) >= 2
            ? `${opp.name} has taken ${os.rebounds} rebounds off the misses.`
            : 'The shots look rushed.';
        add(me.id, 4 + (ms.shots - ms.goals) / 2, 'warn', `${me.name} has ${ms.goals} from ${ms.shots}. ${why}`);
        continue;
      }
      if (pc >= 0.8 && ms.goals >= 4) {
        add(me.id, 2 + ms.goals / 4, 'good', `${me.name} is shooting well: ${ms.goals} from ${ms.shots}.`);
        continue;
      }
    }

    /* Our defender on top. */
    kind = 'winning-ball';
    if (defender && wonBack >= 3) {
      add(me.id, 2 + wonBack / 2, 'good', `${me.name} has won the ball ${times(wonBack)} and has ${oppName}, ${opp.name}, rattled.`);
      continue;
    }

    /* Their feeder getting the ball in against our wing defence. */
    kind = 'feeds';
    if (pos === 'WD' && (ms.feedsAgainst || 0) >= 5 && wonBack === 0) {
      add(me.id, 4, 'warn', `${opp.name} is getting the ball into the circle at will. ${me.name} hasn’t managed to stop a single feed.`);
      continue;
    }
  }

  /* One girl at a time: penalties and running on empty. */
  for (const pos of POS_ORDER) {
    const me = ours[pos];
    if (!me || notes.some((n) => n.who === me.id)) continue;
    const pens = (m.infringements && m.infringements.home && m.infringements.home[me.id]) || 0;
    kind = 'penalties';
    if (pens >= 3) {
      add(me.id, 3 + pens / 2, 'warn', `The umpire has pulled ${me.name} up ${times(pens)}. She is giving away cheap ball.`);
      continue;
    }
    const agent = (m.home || []).find((a) => a.player.id === me.id);
    kind = 'tired';
    if (agent && agent.fatigue >= 0.7) {
      add(me.id, 2.5 + agent.fatigue * 2, 'warn', `${me.name} is blowing hard. She has very little left.`);
    }
  }

  /* Repeats of a warning are fine (two quick opponents are two problems); a
     list of compliments in the same words is not, and nor is a list of tired
     girls. */
  const seen = new Set();
  return notes
    .sort((a, b) => b.weight - a.weight)
    .filter((n) => {
      const once = n.tone === 'good' || n.kind === 'tired' || n.kind === 'penalties';
      if (once && seen.has(n.kind)) return false;
      seen.add(n.kind);
      return true;
    })
    .slice(0, MAX_NOTES)
    .map(({ tone, text, who }) => ({ tone, text, who }));
}
