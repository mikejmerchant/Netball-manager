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
import { K } from './chain.js';

/* What a watcher notices depends on the level being watched. The adult game
   on the court (K.GEO) has shooters scoring nearly nine in ten and about
   twice the turnovers a quarter of the junior game, so a shooter "on fire"
   or a girl "being read" takes more there: the same remark at the same
   rarity. Presentation only: nothing here changes a match. */
const SIDELINE = {
  junior: { hot: 0.75, cold: 0.45, oursCold: 0.5, oursHot: 0.8, oursHotGoals: 4, read: [3, 2], wonBack: 3, quietBack: 1, count: 1 },
  adult: { hot: 0.95, cold: 0.75, oursCold: 0.75, oursHot: 0.95, oursHotGoals: 8, read: [6, 4], wonBack: 5, quietBack: 2, count: 0.5 },
};
const sideline = () => (K.GEO ? SIDELINE.adult : SIDELINE.junior);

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

export const TRUST_YES = [
  '{n} is doing exactly what you asked of her.',
  '{n} has stuck to your brief all quarter.',
  '{n} keeps looking over for the next thing you want.',
];
export const TRUST_NO = [
  '{n} seems to be doing her own thing out there.',
  '{n} has drifted away from what you asked of her.',
  '{n} has not looked over at the bench all quarter.',
];
/* THE TELLS: what the pass-chain engine noticed about how a girl is playing
   (chain-live.js `digest`), as the person with the notebook would put it.
   A hint, never the mechanism: no traits, no numbers, nothing the game keeps
   hidden. Each rule needs `min` sightings in the quarter just played. */
export const OUR_TELLS = [
  { tag: 'dawdle', min: 2, tone: 'warn', w: 4.2, lines: [
    '{n} is holding the ball like it owes her money.',
    '{n} keeps looking at the ball as if it might pass itself.',
    '{n} is taking the full three seconds every time, and looking for a fourth.',
  ] },
  { tag: 'misread', min: 2, tone: 'warn', w: 3.8, lines: [
    '{n} keeps throwing the hard pass when there is an easy one on. Somebody over the other side is waving both arms.',
    '{n} has her eyes on one girl only. The rest of the team has stopped waving.',
  ] },
  { tag: 'left_behind', min: 3, tone: 'warn', w: 4.4, lines: [
    '{n} keeps arriving just after the ball has gone. She is marking where her girl used to be.',
    '{n}’s girl is getting free a lot. {n} looks like she is chasing a bus.',
  ] },
  { tag: 'fumble', min: 1, tone: 'warn', w: 3.4, lines: [
    '{n} spilled a clean one. Her hands seem to have gone to the canteen.',
    '{n} dropped a ball nobody was near. She is shaking her fingers out.',
  ] },
  { tag: 'rushed', min: 2, tone: 'warn', w: 3.6, lines: [
    '{n} is snatching at her shots, as if the post might move.',
    '{n} is shooting before she has landed. Somebody tell her the post is not going anywhere.',
  ] },
  { tag: 'down:nervy', min: 2, tone: 'warn', w: 4.0, lines: [
    '{n} has gone very quiet since it got close. Short, careful passes, and a lot of looking at the scoreboard.',
    '{n} is chewing her bib between centre passes.',
  ] },
  { tag: 'down:frontrunner', min: 2, tone: 'warn', w: 4.0, lines: [
    '{n}’s head has dropped since we fell behind. She needs a lift.',
    '{n} is trudging back to her spot after every goal against.',
  ] },
  { tag: 'down:bigGame', min: 2, tone: 'warn', w: 3.2, lines: [
    '{n} is playing like this one is already won. It isn’t.',
    '{n} has the look of someone thinking about what is for tea.',
  ] },
  { tag: 'wrong_play', min: 3, tone: 'warn', w: 3.5, lines: [
    'We keep running the move from training whether it is on or not, and they are waiting for it. {n} looked over at the bench after the last one.',
    'The set move keeps going in where they are ready for it. {n} shrugged at the last one.',
  ] },
  { tag: 'free', min: 3, tone: 'good', w: 3.4, lines: [
    '{n} keeps popping up free. Her marker is seeing a lot of the back of her bib.',
    '{n} is getting loose so often their bench has started pointing at her.',
  ] },
  { tag: 'lefty', min: 2, tone: 'good', w: 3.2, lines: [
    '{n} keeps leading off to her left, and her marker keeps reaching the wrong way. They are not used to a left-hander.',
    '{n} is going left every time, and they still have not worked it out.',
  ] },
  { tag: 'crowd_catch', min: 2, tone: 'good', w: 3.0, lines: [
    '{n} is pulling the ball out of crowds like it is the last biscuit in the tin.',
    '{n} has caught a couple she had no business catching.',
  ] },
  { tag: 'play_ran', min: 2, tone: 'good', w: 3.3, lines: [
    'The move you have been drilling came off again, {n} right in the middle of it. It looked like training, in the good way.',
    '{n} and the others ran the set piece like they had done it a hundred times. They have.',
  ] },
  { tag: 'long_shot', min: 2, tone: 'info', w: 2.6, lines: [
    '{n} is shooting from so far out she should be paying rent there.',
    '{n} has a go from anywhere. Brave, at least.',
  ] },
  { tag: 'up:battler', min: 2, tone: 'good', w: 3.6, lines: [
    'We are behind and {n} has decided this is personal.',
    '{n} has her sleeves rolled up. She is not having this scoreline.',
  ] },
  { tag: 'up:leader', min: 2, tone: 'good', w: 3.5, lines: [
    '{n} has not stopped talking since it got tight, and the others are listening.',
    '{n} is pointing everybody into place. She has the whistle in her voice.',
  ] },
  { tag: 'up:frontrunner', min: 2, tone: 'good', w: 2.8, lines: [
    '{n} is loving it now we are in front. Maybe a little too much.',
    '{n} is playing with a grin on her face.',
  ] },
  { tag: 'up:bigGame', min: 2, tone: 'good', w: 3.4, lines: [
    '{n} looks made for this sort of match. Nobody told her they are supposed to be better than us.',
    '{n} is playing like the scouts are in.',
  ] },
];
/* The other side's: chances for us, said as such. */
export const THEIR_TELLS = [
  { tag: 'dawdle', min: 2, tone: 'info', w: 3.3, lines: [
    '{n} holds onto it forever. {m} could get a hand up and see if she panics.',
    '{n} likes a long look before she lets it go. A bit more pressure from {m} might pay.',
  ] },
  { tag: 'down:nervy', min: 2, tone: 'info', w: 3.2, lines: [
    '{n} looks rattled now it is tight. {m} should make her play the next one.',
  ] },
  { tag: 'down:frontrunner', min: 2, tone: 'info', w: 3.0, lines: [
    '{n}’s head has gone down. {m} can keep the pressure on her.',
  ] },
  { tag: 'lefty', min: 2, tone: 'info', w: 3.1, lines: [
    '{n} is left-handed and keeps leading to her left. {m} should start on that side of her.',
    '{n} goes left nearly every time. {m} could sit on that shoulder and make her go the other way.',
  ] },
  { tag: 'fumble', min: 2, tone: 'info', w: 2.8, lines: [
    '{n} is dropping things. {m} should make her catch the hard ones.',
  ] },
];

/* The tells of the quarter just played, if the engine left any. */
function latestTells(m) {
  const qs = Object.keys(m.tells || {}).map(Number).filter((q) => q <= (m.quarter || 4));
  return qs.length ? m.tells[Math.max(...qs)] : null;
}

/* Deterministic: the same girl in the same break gets the same line. */
function pickLine(list, p, m) {
  let h = 0;
  for (const ch of `${p.id}:${m.quarter || 0}`) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return list[h % list.length];
}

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
  const lv = sideline();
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
      if (pc >= lv.hot) {
        const why = heightGap >= HEIGHT_GAP
          ? `She has a good few centimetres on ${me.name}, who can’t get a hand near the ball.`
          : speedGap >= SPEED_GAP
            ? `She is getting away from ${me.name} before the feed comes in.`
            : `${me.name} had her last quarter, and she is still getting clean looks at the post.`;
        add(me.id, 6 + lv.count * os.goals / 2, 'warn', `${oppName[0].toUpperCase()}${oppName.slice(1)}, ${opp.name}, has ${os.goals} from ${os.shots}. ${why}`);
        continue;
      }
      if (pc <= lv.cold && (ms.rebounds || ms.intercepts)) {
        add(me.id, 3, 'good', `${me.name} is making ${oppName} work for every shot: ${os.goals} from ${os.shots} so far.`);
        continue;
      }
    }

    /* Pace in the mid-court: the example everybody gives. */
    kind = 'pace';
    if (defender && pos !== 'GK' && speedGap >= SPEED_GAP && wonBack <= lv.quietBack) {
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
    if ((ms.turnovers || 0) >= lv.read[0] && ((os.intercepts || 0) + (os.forced || 0)) >= lv.read[1]) {
      add(me.id, 5 + lv.count * ms.turnovers / 2, 'warn',
        `${oppName[0].toUpperCase()}${oppName.slice(1)}, ${opp.name}, has won our ball ${times((os.intercepts || 0) + (os.forced || 0))} now, and ${me.name} has given it away ${times(ms.turnovers)} this match.`);
      continue;
    }

    /* Our shooters. */
    kind = 'our-shooter';
    if ((pos === 'GS' || pos === 'GA') && (ms.shots || 0) >= 4) {
      const pc = ms.goals / ms.shots;
      if (pc < lv.oursCold) {
        const why = heightGap >= HEIGHT_GAP
          ? `${oppName[0].toUpperCase()}${oppName.slice(1)} is taller and is getting a hand up to everything.`
          : (os.rebounds || 0) >= 2
            ? `${opp.name} has taken ${os.rebounds} rebounds off the misses.`
            : 'The shots look rushed.';
        add(me.id, 4 + lv.count * (ms.shots - ms.goals) / 2, 'warn', `${me.name} has ${ms.goals} from ${ms.shots}. ${why}`);
        continue;
      }
      if (pc >= lv.oursHot && ms.goals >= lv.oursHotGoals) {
        add(me.id, 2 + lv.count * ms.goals / 4, 'good', `${me.name} is shooting well: ${ms.goals} from ${ms.shots}.`);
        continue;
      }
    }

    /* Our defender on top. */
    kind = 'winning-ball';
    if (defender && wonBack >= lv.wonBack) {
      add(me.id, 2 + lv.count * wonBack / 2, 'good', `${me.name} has won the ball ${times(wonBack)} and has ${oppName}, ${opp.name}, rattled.`);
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

  /* The tells: at most two, one per girl and one per kind, for girls nobody
     has said anything about yet. One always makes the final list if there
     is one, so the sideline notices how they are playing, not only the
     scoresheet. */
  const told = tellNotes(m, ours, theirs, notes);
  for (const t of told) notes.push(t);

  /* Trust (trust plan, phase 5): a girl with a brief who trusts the coach
     does what she was asked; one who does not, when it is beyond her, does
     her own thing. What a watcher sees, never the word. At most one. */
  kind = 'trust';
  const briefs = m.instructions || {};
  for (const a of m.home || []) {
    if (a.trust == null || !briefs[a.pos] || notes.some((n) => n.kind === 'trust')) continue;
    const e = m.participation.home && m.participation.home[a.player.id];
    const use = e && e.instructions && e.instructions[briefs[a.pos]];
    const outcome = use && use.outcome;
    if (a.trust >= 0.65 && outcome === 'executes') {
      add(a.player.id, 3.2, 'good', pickLine(TRUST_YES, a.player, m).replace('{n}', a.player.name));
    } else if (a.trust < 0.3 && (outcome === 'stretched' || outcome === 'flounders')) {
      add(a.player.id, 3.6, 'warn', pickLine(TRUST_NO, a.player, m).replace('{n}', a.player.name));
    }
  }

  /* Repeats of a warning are fine (two quick opponents are two problems); a
     list of compliments in the same words is not, and nor is a list of tired
     girls. */
  const seen = new Set();
  const kept = notes
    .sort((a, b) => b.weight - a.weight)
    .filter((n) => {
      const once = n.tone === 'good' || n.kind === 'tired' || n.kind === 'penalties';
      if (once && seen.has(n.kind)) return false;
      seen.add(n.kind);
      return true;
    });
  const out = kept.slice(0, MAX_NOTES);
  const tell = kept.find((n) => n.tell);
  if (tell && !out.includes(tell)) out[out.length - 1] = tell;
  return out.map(({ tone, text, who }) => ({ tone, text, who }));
}

function tellNotes(m, ours, theirs, notes) {
  const tq = latestTells(m);
  if (!tq) return [];
  const cands = [];
  /* `us` is the girl of ours the note is for: herself, or for one of
     theirs, the girl marking her. */
  const look = (squad, book, rules, label, usOf) => {
    for (const pos of POS_ORDER) {
      const p = squad[pos];
      const us = p && usOf(pos, p);
      const t = p && book && book[p.id];
      if (!t || !us || notes.some((n) => n.who === us.id)) continue;
      for (const r of rules) {
        const n = t[r.tag] || 0;
        if (n >= r.min) cands.push({ p, us, r, n, name: label(pos, p) });
      }
    }
  };
  look(ours, tq.home, OUR_TELLS, (pos, p) => p.name, (pos, p) => p);
  look(theirs, tq.away, THEIR_TELLS, (pos, p) => `Their ${POS_NAME[pos]} ${p.name}`, (pos) => ours[OPPOSITE[pos]]);
  cands.sort((a, b) => (b.r.w + 0.15 * b.n) - (a.r.w + 0.15 * a.n));
  const out = [];
  const who = new Set(), tags = new Set();
  for (const c of cands) {
    if (out.length >= 2 || who.has(c.us.id) || tags.has(c.r.tag)) continue;
    who.add(c.us.id); tags.add(c.r.tag);
    const line = pickLine(c.r.lines, c.p, m);
    /* The first mention is the label ("Their keeper Jo"), any later one just
       her name. */
    const text = line.replace('{n}', c.name).replace(/\{n\}/g, c.p.name).replace(/\{m\}/g, c.us.name);
    out.push({ who: c.us.id, weight: c.r.w + 0.15 * c.n, tone: c.r.tone, text, kind: `tell:${c.r.tag}`, tell: true });
  }
  return out;
}

