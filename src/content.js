/* ============================================================
   NETBALL MANAGER — CONTENT
   Tables, constants and the primitives both halves use.

   Split from a single engine.js at step 12. The three files concatenate back
   into one, in the order content, match, career, and tools/bundle.mjs does
   exactly that for the browser build. tests/concat.mjs proves the two forms
   agree. Nothing here was rewritten: units were moved whole, in their original
   relative order, and the pinned fingerprint is the acceptance test.
   ============================================================ */

const POS_ORDER = ['GS', 'GA', 'WA', 'C', 'WD', 'GD', 'GK'];

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));


/* ============================================================
   THREE-DIMENSIONAL PLAYER MODEL

   (a) SKILLS      — instinctive, on a 1-20 spectrum, trainable slowly.
                     What her body can do.
   (b) UNDERSTANDING — strategic reading of the game, held in TIERS.
                     What she knows to do. Tiers unlock through coaching.
   (c) LAPSES      — named failures of attention or discipline.
                     What she forgets to do under pressure.
   ============================================================ */

/* ---------- (b) Strategic understanding, in tiers ---------- */
const UNDERSTANDING = {
  spacing: {
    label: 'Court spacing',
    why: "Where she stands when she does not have the ball. Good spacing leaves team-mates room to run into, and pulls the defenders apart.",
    side: 'attack',
    tiers: [
      'Runs wherever the ball is.',
      'Keeps out of a team-mate\'s space.',
      'Stays wide to spread the defence out.',
      'Moves away early to make space for others.',
    ],
  },
  leadTiming: {
    label: 'Timing the lead',
    why: "When she starts her run to get free. A lead only helps if she arrives just as the passer is ready. Too early, and the space has gone. Too late, and the passer's three seconds have run out.",
    side: 'attack',
    tiers: [
      'Leads whenever she feels like it.',
      'Leads when the passer is looking at her.',
      'Starts her run as the passer catches the ball, not after.',
      'Fakes one way, then runs into the space the other way.',
    ],
  },
  circleWork: {
    label: 'Working the circle',
    why: "How she moves inside the circle. If she stands still, the defender's job is easy. If she keeps turning off the defender and getting free again, it is very hard.",
    side: 'attack',
    tiers: [
      'Stands still and hopes.',
      'Keeps a spot in front of her defender when she can.',
      'Turns off the defender and gets free at the far side of the post.',
      'Watches the passer and times her run to the ball.',
    ],
  },
  denyFront: {
    label: 'Fronting the attacker',
    why: "Whether she gets between her player and the ball, or follows behind hoping to catch the pass. Getting in front stops the pass being thrown at all.",
    side: 'defence',
    tiers: [
      'Follows her attacker around.',
      'Stays between her player and the goal.',
      'Gets in front so the ball cannot reach her player.',
      'Gets in front of the run and pushes her player out wide.',
    ],
  },
  helpCover: {
    label: 'Team defensive shape',
    why: "Noticing when a team-mate has been beaten, and moving across to cover the gap, instead of only watching her own player.",
    side: 'defence',
    tiers: [
      'Marks her own player only.',
      'Notices when a team-mate is beaten.',
      'Moves across to help a beaten team-mate.',
      'Tells the others where to cover, and calls the swap.',
    ],
  },
  ballChoice: {
    label: 'Choosing the pass',
    why: "What she does in the second or two she has the ball. Vision is seeing who is free. This is choosing between them, and waiting when nobody is.",
    side: 'attack',
    tiers: [
      'Throws the first thing she sees.',
      'Makes the safe pass, not the exciting one.',
      'Waits an extra second for a better pass.',
      'Passes into a space just before it opens, not after.',
    ],
  },
  transition: {
    label: 'The turnover moment',
    why: "The two seconds after the ball changes sides. At this age, most goals come from a player who moves before the other team has turned round.",
    side: 'both',
    tiers: [
      'Stops and watches when the ball is lost.',
      'Turns and runs back without being told.',
      'Looks up the court first, then decides.',
      'Goes at once, before their defence has turned round.',
    ],
  },
  reboundBox: {
    label: 'Boxing out',
    why: "Putting her body between the attacker and the post before a missed shot comes down, so she gets to the ball first.",
    side: 'defence',
    tiers: [
      'Watches the ball come off the ring.',
      'Turns to find the ball.',
      'Puts her body between attacker and post.',
      'Blocks her player, then catches the ball as high as she can.',
    ],
  },
  /* NINTH CONCEPT, added at step 12. Appended, because the keys are
     append-only and a saved career must keep meaning what it meant.

     `helpCover` was doing two coaching points at once: whether to leave your
     own player to cover a team-mate's, and how quickly a pair can trade marks
     when their players cross. Those are different lessons on a court and they
     were fighting each other in the model, because the same tier that made a
     girl willing to leave her player also set how fast the swap completed. The
     cover ceiling cancelled the handover it also controlled.

     Measured consequence, step 12: binding tactical familiarity to the switch
     decision inverted the drilling signal, from +10.3 goals of advantage to
     minus 1.6, because switching more readily is only worth doing if switching
     pays. It could not pay while one dial did both jobs.

     Help is about her own player. Switching is about her partner's. */
  switching: {
    label: 'Switching marks',
    why: "Swapping players with a team-mate when their two attackers cross, so neither defender has to chase through a crowd. It only works if both girls call it and both hear it.",
    side: 'defence',
    tiers: [
      'Chases her own player through the crowd.',
      'Takes the swap when a team-mate calls it.',
      'Calls the swap herself as the attackers cross.',
      'Swaps early and cleanly, so the crossing hurts the attack, not the defence.',
    ],
  },
};

const UNDERSTANDING_KEYS = Object.keys(UNDERSTANDING);


// A tier of 0-3. Returns 0..1 for use as a multiplier in the engine.
const tierFactor = (t) => t / 3;


/* ---------- Player generation ---------- */
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}


function isAvailable(av) {
  return av.status === 'fit';
}


/* How fast this player converts work into progress, right now.
   Combines her innate rate, the shape of her curve, and how close
   she already is to her ceiling in the attribute being trained.     */
/* Two traits about how she comes to understand the game, as distinct from how
   quickly she drills a skill. Derived from her id rather than rolled: they cost
   no draws from the seeded stream, so adding them did not shift every other
   random value in the game, and careers saved before they existed pick them up
   on load. Still hidden - nothing in the interface surfaces either one. */
function traitHash(id, salt) {
  let h = 2166136261;
  const s = `${id}:${salt}`;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 100000) / 100000;
}

/* AN AI COACH'S STANDARD (0.30 - 0.85). How carefully the volunteer running
   an AI side plans her week: whether the squad session happens, whether each
   girl gets looked at, whether her work is aimed at what she needs. (Which
   brief a girl needs on match day is her judgement, below.) Nobody manages it every time; the
   best are attentive most weeks, the worst often aren't. Hashed, like the
   traits above, so it costs no random draws: from the team's name and the
   girl first on its books when the coach is first needed (so each new
   career has its own coaches), then kept on the team. A club that moves up
   an age band has a new name, and a new coach for it. Hidden. */
function coachQuality(team) {
  if (!team) return 0.5;
  if (team.coach == null || team.coach.name !== team.name) {
    const first = team.players && team.players[0] ? team.players[0].id : '';
    team.coach = { name: team.name, quality: 0.30 + traitHash(`${team.name}:${first}`, 'coach') * 0.55 };
  }
  return team.coach.quality;
}

/* AN AI COACH'S EXPERIENCE AND JUDGEMENT. Experience is seasons coaching
   (0-20 when she is first needed, hashed like her standard; one more each
   season, career.js `aiCoachSeasonEnd`). Judgement is how often she sees
   which brief a girl needs: it grows with experience but nobody gets it
   right more than COACH_JUDGE_MAX of the time. A new coach finds it about
   three times in ten, a coach of ten seasons about two in three. */
const COACH_JUDGE_MIN = 0.3, COACH_JUDGE_MAX = 0.8, COACH_JUDGE_SEASONS = 8;
function coachExperience(team) {
  coachQuality(team);
  if (team && team.coach && team.coach.experience == null) {
    const first = team.players && team.players[0] ? team.players[0].id : '';
    team.coach.experience = Math.floor(traitHash(`${team.name}:${first}`, 'coachExp') * 21);
  }
  return team?.coach?.experience ?? 0;
}
function coachJudgement(team) {
  const e = coachExperience(team);
  return Math.min(COACH_JUDGE_MAX, COACH_JUDGE_MIN + (COACH_JUDGE_MAX - COACH_JUDGE_MIN) * (1 - Math.exp(-e / COACH_JUDGE_SEASONS)));
}


/* ============================================================
   HANDEDNESS

   Which hand a girl favours. Unlike potential or temperament this is not
   hidden: you can see it from the sideline in about a minute, so the squad
   screen shows it and the scouting report names an opposition left-hander.

   Derived from her id by the same hash as insight and epiphany, and for the
   same two reasons: it costs no draws from the seeded stream, so adding it
   did not shift every other random value in the game, and careers saved
   before it existed pick it up on load without a migration. An explicit
   `player.hand` overrides the derived value if one is ever set — tests use
   that to hold handedness constant while measuring something else.
   ============================================================ */

/* Roughly one girl in eight. Real left-handedness runs a little under this in
   women; elite interactive sport runs a little over, because the awkwardness
   is worth selecting for. Between the two, and scarce enough that finding one
   is a find. */
const HAND_LEFT_RATE = 0.12;


function handOf(player) {
  if (!player) return 'R';
  if (player.hand === 'L' || player.hand === 'R') return player.hand;
  if (!player.id) return 'R';
  return traitHash(player.id, 'hand') < HAND_LEFT_RATE ? 'L' : 'R';
}

/* ============================================================
   MATCH INSTRUCTIONS

   The manager tells a player to do something. Whether she can is
   decided by her understanding tier. Instructions one tier above
   her current level are where growth happens; two tiers above and
   she flounders and learns nothing.
   ============================================================ */

const INSTRUCTIONS = {
  /* Up to three rungs per understanding key (reviewed with the designer,
     December 2026: an instruction is kept only where a coach would really
     give it; see docs/instructions-review.md). The rung is the tier it asks for, so a
     player one tier below is stretched by it and learns fast, a player at or
     above it executes it and learns slowly, and a player two or more below
     flounders and is worse off than if you had left her alone. The wording of
     each rung is the matching line from UNDERSTANDING[key].tiers, put as
     something you would actually say to her. */

  // Fronting the attacker
  stay_goalside: {
    label: 'Stay goal-side',
    needs: 'denyFront', tier: 2,
    blurb: 'Start ready to defend: between her and the goal, even when we lose the ball. For a slow marker against a quick attacker; she gives up the ball in front.',
    forPos: ['GK', 'GD', 'WD', 'C'],
  },
  front_her: {
    label: 'Get in front of her',
    needs: 'denyFront', tier: 1,
    blurb: 'Get in front and block the pass. For a marker still learning when to front; an experienced one knows when not to.',
    forPos: ['GK', 'GD', 'WD', 'C'],
  },
  force_her_weak_side: {
    label: 'Force her onto her weak side',
    needs: 'denyFront', tier: 3,
    blurb: 'Show her the weaker hand, even if it shows her the middle. Against a skilled, one-sided attacker.',
    forPos: ['GK', 'GD', 'WD', 'C'],
  },

  // Choosing the pass
  take_the_safe_ball: {
    label: 'Take the safe ball',
    needs: 'ballChoice', tier: 1,
    blurb: 'The simple pass, every time. Leave the clever one alone.',
    forPos: ['GS', 'GA', 'WA', 'C', 'WD', 'GD', 'GK'],
  },
  wait_for_the_better_ball: {
    label: 'Wait for the better ball',
    needs: 'ballChoice', tier: 2,
    blurb: 'Don\'t throw the first pass you see: when two look alike, take a moment to pick the better one. For a girl who takes the first option; it costs time on a close call.',
    forPos: ['GS', 'GA', 'WA', 'C', 'WD', 'GD', 'GK'],
  },
  throw_it_early: {
    label: 'Throw it early',
    needs: 'ballChoice', tier: 3,
    blurb: 'Let it go sooner. For a girl who holds it too long: quicker, but wilder.',
    forPos: ['GS', 'GA', 'WA', 'C', 'WD', 'GD', 'GK'],
  },

  // The turnover moment
  look_up_first: {
    label: 'Look up first',
    needs: 'transition', tier: 2,
    blurb: 'When you win it, look up the court before you decide.',
    forPos: ['GS', 'GA', 'WA', 'C', 'WD', 'GD', 'GK'],
  },
  go_at_once: {
    label: 'Go the moment we win it',
    needs: 'transition', tier: 3,
    blurb: 'Do your share in defence, then break up the court the moment we win it: a target for the long ball, and her marker dragged back with you. For a quick WA or GA.',
    forPos: ['WA', 'GA'],
  },

  // Team defensive shape
  cover_across: {
    label: 'Cover across',
    needs: 'helpCover', tier: 2,
    blurb: 'Double up on the attacker who is beating your team-mate. It leaves your own opponent freer.',
    forPos: ['GK', 'GD', 'WD', 'C'],
  },

  // Court spacing
  give_her_room: {
    label: 'Give her room',
    needs: 'spacing', tier: 1,
    blurb: 'Trust the long pass: stay up the court, don\'t come short. Stretches the court for the others; good in front of a strong passer.',
    forPos: ['WA', 'C', 'GA'],
  },
  hold_width: {
    label: 'Hold the width',
    needs: 'spacing', tier: 2,
    blurb: 'Stay wide and spread their defence: longer passes to you, easier gaps for everyone else.',
    forPos: ['WA', 'C', 'GA'],
  },

  // Timing the lead
  show_for_it: {
    label: 'Show for the ball',
    needs: 'leadTiming', tier: 1,
    blurb: 'Come towards the ball, early, and be the obvious pass. For the girl in front of a slow passer; she gives up her run away and some ground.',
    forPos: ['GA', 'WA', 'C', 'GS'],
  },

  // Working the circle
  work_the_circle: {
    label: 'Work the circle',
    needs: 'circleWork', tier: 2,
    blurb: 'Turn off your defender and get to the post.',
    forPos: ['GS', 'GA'],
  },
};

/* ---------- Does a brief suit her? ----------
   How well an instruction answers this girl's weakness, or her opponent's
   strength, in the bib she is in: above 0 it suits her, at 0 or below it
   does not (and below 0 it costs her). Read from the skills a coach can see
   (attr, 1-20, 10 average). `opp` is the girl she is matched against, if
   known. No instruction suits everybody: each one answers a particular
   weakness, and wastes or costs a girl without it.

   The AI coach (aiBriefsFor) picks by this. `ctx` gives both line-ups
   ({ mates, opps }: bib to player) for the briefs that depend on the rest of
   the court (cover across, give her room, hold the width). */
const DEF_BIBS = ['GK', 'GD', 'WD', 'C'];
function briefSuits(key, player, pos, opp = null, ctx = null) {
  const a = (k) => player?.attr?.[k] ?? 10;
  const o = (k) => opp?.attr?.[k] ?? 10;
  const av = (p, ks) => ks.reduce((t, k) => t + (p?.attr?.[k] ?? 10), 0) / ks.length;
  const s = (x) => x / 5;                  // five skill points is a full answer
  switch (key) {
    /* A weak passer: no long ball. */
    case 'take_the_safe_ball': return s(10 - (a('accuracy') + a('feed')) / 2);
    /* Poor at seeing the better ball, but not so slow a decider that the
       wait costs her more than it gains. */
    case 'wait_for_the_better_ball': return s(10 - a('vision')) - Math.max(0, s(10 - a('decisions'))) / 2;
    /* Holds on too long, but accurate enough to throw it quicker. */
    case 'throw_it_early': return Math.min(s(10 - a('decisions')), s(a('accuracy') - 9));
    /* A defender who wins it and throws to the nearest girl. */
    case 'look_up_first': return DEF_BIBS.includes(pos) ? s(10 - a('vision')) : -1;
    /* A quick WA or GA, quicker than her marker, to break before they turn. */
    case 'go_at_once': return ['WA', 'GA'].includes(pos) ? s(a('speed') - o('speed')) + s(a('speed') - 11) / 2 : -1;
    /* In front of a slow passer (needs the line-up), or when her marker is
       a strong one and nobody is clearly free. */
    case 'show_for_it': {
      const behind = { WA: ['C', 'WD'], GA: ['C', 'WA'], C: ['WD', 'GD'], GS: ['WA', 'GA'] }[pos]?.map((b) => ctx?.mates?.[b]).filter(Boolean) || [];
      const slow = behind.length ? Math.min(...behind.map((p) => av(p, ['decisions', 'vision']))) : 10;
      return s(10.5 - slow) + Math.max(0, s(o('marking') - 12)) / 2;
    }
    /* A shooter out-muscled by her keeper. */
    case 'work_the_circle': return s(o('marking') - a('holding'));
    /* A slow marker against a quicker attacker. */
    case 'stay_goalside': return s(o('speed') - a('speed') - 1);
    /* A marker still learning her stance, who denies well. */
    case 'front_her': return ((player?.understanding?.denyFront ?? 0) <= 1 ? 0.1 : -0.4) + s(a('marking') - a('intercepting')) / 2;
    /* Against a skilled attacker, whose strong hand matters to her. */
    case 'force_her_weak_side': return opp ? s(Math.max(o('leading'), o('accuracy')) - 13) : 0;
    /* A team-mate badly beaten (needs the line-ups), when her own opponent is
       the lesser threat. */
    case 'cover_across': {
      if (!ctx?.mates || !ctx?.opps) return 0;
      const OPP = { GS: 'GK', GA: 'GD', WA: 'WD', C: 'C', WD: 'WA', GD: 'GA', GK: 'GS' };
      const ground = { GK: ['GD', 'WD'], GD: ['GK', 'WD', 'C'], WD: ['GD', 'C', 'GK'], C: ['WD', 'GD'] }[pos] || [];
      let worst = -9;
      for (const m of ground) {
        const mate = ctx.mates[m], att = ctx.opps[OPP[m]];
        if (mate && att) worst = Math.max(worst, av(att, ['speed', 'leading', 'driving']) - av(mate, ['marking', 'speed']));
      }
      return s(worst - 2) - Math.max(0, s(av(opp, ['speed', 'leading', 'driving']) - 10)) / 2;
    }
    /* In front of a strong long passer (needs the line-up). */
    case 'give_her_room': {
      if (!['WA', 'GA', 'C'].includes(pos)) return -1;
      const behind = { WA: ['C', 'WD'], GA: ['C', 'WA'], C: ['WD', 'GD'] }[pos].map((b) => ctx?.mates?.[b]).filter(Boolean);
      return behind.length ? s(Math.max(...behind.map((p) => av(p, ['accuracy', 'feed']))) - 11.5) : 0;
    }
    /* Against a defence that packs the middle with interceptors (needs the
       line-ups), with a passer who can get the longer ball out to her. */
    case 'hold_width': {
      if (!['WA', 'C', 'GA'].includes(pos) || !ctx?.opps) return pos && ['WA', 'C', 'GA'].includes(pos) ? 0 : -1;
      const mid = ['C', 'WD', 'GD'].map((b) => ctx.opps[b]).filter(Boolean);
      const pass = ['C', 'WD', 'WA'].filter((b) => b !== pos).map((b) => ctx?.mates?.[b]).filter(Boolean);
      const lanes = mid.length ? mid.reduce((t, p) => t + (p.attr?.intercepting ?? 10), 0) / mid.length : 10;
      const arm = pass.length ? Math.max(...pass.map((p) => av(p, ['accuracy', 'feed']))) : 10;
      return s(lanes - 11) - Math.max(0, s(10 - arm));
    }
    default: return 0;
  }
}


/* ---------- Positional fit ----------
   How much a player is hampered by being asked to play somewhere other
   than her usual position. Deliberately NOT surfaced as a verdict in the
   UI — the manager reads the underlying numbers and decides for herself. */
const POS_CLUSTER = { GS: 0, GA: 0, WA: 1, C: 1, WD: 1, GD: 2, GK: 2 };

const POS_INDEX = { GS: 0, GA: 1, WA: 2, C: 3, WD: 4, GD: 5, GK: 6 };

/* SISTER BIBS. Some pairs of bibs ask so much the same of a girl that one
   who plays either adapts quickly to the other: the two shooters, the two
   circle defenders, and the centre with each wing beside her. Swapped
   between sisters, a girl keeps most of her fit (her aptitude and experience
   in one partly carry to the other, in suitability()) and minds the move much
   less (bibEffort()), though she still minds it a little. WD and WA are not
   sisters: one defends, the other attacks. */
const SISTER_BIBS = { GS: ['GA'], GA: ['GS'], WA: ['C'], C: ['WA', 'WD'], WD: ['C'], GD: ['GK'], GK: ['GD'] };
function areSisterBibs(a, b) {
  return !!(a && b && SISTER_BIBS[a] && SISTER_BIBS[a].includes(b));
}
/* How close to her best she stays in a sister bib: her aptitude there is at
   least her aptitude in the sister less this. */
const SISTER_APTITUDE_GAP = 0.08;
/* How much of her experience in a sister bib counts in this one. */
const SISTER_EXPERIENCE = 0.6;
/* How much of the usual reluctance away from her own bib is left in a
   sister bib. */
const SISTER_RELUCTANCE = 0.35;


/* EXPERIENCE IN A BIB. Every quarter she plays is counted against the bib she
   wore (player.bibQuarters, kept on the player so the match engine and the
   save both have it). A girl arrives having worn her registered bib for years,
   worth BIB_SEED_QUARTERS. Familiarity grows with quarters and levels off:
   0.12 × (1 − e^(−q/40)), so the seed is worth about 0.09 and a season or two
   somewhere new makes her at home there too. */
const BIB_SEED_QUARTERS = 60;

function bibQuartersOf(player, pos) {
  if (player.bibQuarters) return player.bibQuarters[pos] || 0;
  return pos === player.pos ? BIB_SEED_QUARTERS : 0;
}

function addBibQuarters(player, pos, quarters) {
  if (!pos || !quarters) return;
  if (!player.bibQuarters) player.bibQuarters = { [player.pos]: BIB_SEED_QUARTERS };
  player.bibQuarters[pos] = (player.bibQuarters[pos] || 0) + quarters;
}

function bibFamiliarity(player, pos) {
  return 0.12 * (1 - Math.exp(-bibQuartersOf(player, pos) / 40));
}

/* The bib she thinks of as hers: where she has played most. Her registered
   bib wins ties, so it is the answer until she has played somewhere else for
   longer. This is what the squad screen shows as Prefers and what her mood
   reads. Her hidden best bib is a separate thing, for the manager to find. */
function preferredPos(player) {
  /* Unless she has been talked round: once a girl agrees with her coach that
     another bib is hers (positionTalk in career.js), that is what she thinks
     of as hers, whatever she has worn most. */
  if (player.prefPos && POS_INDEX[player.prefPos] !== undefined) return player.prefPos;
  let best = player.pos;
  let most = bibQuartersOf(player, best);
  for (const pos of POS_ORDER) {
    const q = bibQuartersOf(player, pos);
    if (q > most) { best = pos; most = q; }
  }
  return best;
}

/* HER ATTITUDE TO OTHER BIBS. Every girl is happiest in the bib she thinks of
   as hers, but not every girl minds being asked to play elsewhere. Some apply
   themselves fully to whatever the manager suggests (effort 1) and only light
   up a little more in their own bib. Some give it most of what they have
   (0.82). Some are specialists, who play and train with much less enthusiasm
   outside their own bib (0.62). Hidden: the manager reads it from how she
   talks (checkin.js), never from a number. Derived from her id, so it draws
   nothing from the game's random stream and old saves pick it up on load. */
const BIB_EFFORT_BANDS = { allrounder: 1, adaptable: 1, willing: 0.82, specialist: 0.62 };

/* THE ALL-ROUNDER. Now and then a girl turns up who is happy to play
   anywhere: a coach's dream. About one in forty. Unlike the attitudes above
   this one is no secret: she tells everybody, and the squad screens show
   her as an all-rounder rather than as any one bib.

   - She gives her all in every bib (bibEffort 1), and is as happy at GK as at
     GS. Mood, check-ins and position talks all know.
   - She is decent everywhere: no bib suits her much worse than her best one
     (ALL_ROUNDER_SPREAD, in suitability()).
   - Training aimed at any position is aimed at her.
   - preferredPos() still answers with a bib (the one she has played most), as
     the rest of the game needs one to read her key skills and colours from.
     Ask isAllRounder() wherever "her own bib" would otherwise matter.

   From her id, like the other traits, so it draws nothing from the random
   stream and old saves find their all-rounders on load. */
const ALL_ROUNDER_SHARE = 0.025;
const ALL_ROUNDER_SPREAD = 0.1;
function isAllRounder(player) {
  if (!player || !player.id) return false;
  if (player.hidden && typeof player.hidden.allRounder === 'boolean') return player.hidden.allRounder;
  return traitHash(player.id, 'allround') < ALL_ROUNDER_SHARE;
}

function attitudeToBibs(player) {
  if (isAllRounder(player)) return 'allrounder';
  /* It can loosen over a career (career.js, PERSONALITIES THAT CHANGE). */
  if (player.hidden && player.hidden.bibAttitude) return player.hidden.bibAttitude;
  const u = traitHash(player.id, 'bibs');
  return u < 0.40 ? 'adaptable' : u < 0.75 ? 'willing' : 'specialist';
}

/* How much of herself she brings to `pos`: 1 in her preferred bib, her
   attitude's effort anywhere else. */
function bibEffort(player, pos, pref = preferredPos(player)) {
  if (pos === pref) return 1;
  const band = BIB_EFFORT_BANDS[attitudeToBibs(player)];
  // A sister of her own bib hardly feels like a move: she minds, but less.
  return areSisterBibs(pos, pref) ? 1 - (1 - band) * SISTER_RELUCTANCE : band;
}

/* What that costs on court: up to about 5% off her work rate for a specialist
   playing away from her bib. Applied where the match reads fit; it is not part
   of suitability(), which the selection screens use to rate a bib. */
function bibEnthusiasm(player, pos) {
  return 1 - 0.12 * (1 - bibEffort(player, pos));
}

/* ============================================================
   MORE OF WHO SHE IS

   Three more hidden sides to her, made the same way as her attitude to bibs:
   from her id, so they draw nothing from the game's random stream and old
   saves pick them up on load. None of them touches a match. They work through
   her mood and her training, and the manager hears about them only when she
   is checked in with (checkin.js).

   COMPETITIVENESS. How much she minds winning and losing. A fierce competitor
   is lifted by a win and stung by a defeat far more than most, and a losing
   run gets to her sooner; an easygoing girl hardly notices the score.

   APPETITE FOR VARIETY. How she takes the same squad session week after
   week. A restless girl is bored by the third week running and takes less
   from it; a girl who likes routine takes a little more once she knows it.

   CLOSENESS. Some girls have a best friend at the club and hate being apart
   from her. Together, in the same group, they are happier; split between
   the first team and the development group, she misses her.
   ============================================================ */

function competitivenessOf(player) {
  const u = traitHash(player.id, 'compete');
  return u < 0.24 ? 'fierce' : u >= 0.80 ? 'easygoing' : 'ordinary';
}

/* How results move her: a multiplier on what a win and a defeat do to her
   mood, and how many defeats in a row before the losing gets to her. */
const RESULT_FEELING = {
  fierce:    { win: 1.5, loss: 1.7, losingRun: 5 },
  ordinary:  { win: 1,   loss: 1,   losingRun: 8 },
  easygoing: { win: 0.6, loss: 0.4, losingRun: 11 },
};

function varietyOf(player) {
  const u = traitHash(player.id, 'variety');
  return u < 0.25 ? 'restless' : u >= 0.78 ? 'routine' : 'flexible';
}

/* The same squad session this many weeks running is where variety starts to
   matter. */
const SAME_SESSION_WEEKS = 3;

/* What a session is worth to her given how many weeks running the squad has
   done it (`run`, this week included). */
function sessionAppetite(player, run) {
  if (!run || run < SAME_SESSION_WEEKS) return 1;
  const v = varietyOf(player);
  return v === 'restless' ? 0.85 : v === 'routine' ? 1.06 : 1;
}

function closenessOf(player) {
  return traitHash(player.id, 'bond') < 0.3 ? 'inseparable' : 'easy';
}

/* Her best friend among `players`: the girl she gets on with best, from the
   pair's ids, so it is the same answer every time and changes only when the
   squad does. Only an inseparable girl has one that matters. */
function bestMateOf(player, players) {
  if (closenessOf(player) !== 'inseparable') return null;
  let best = null;
  let top = -1;
  for (const q of players) {
    if (!q || q.id === player.id) continue;
    const key = player.id < q.id ? `${player.id}|${q.id}` : `${q.id}|${player.id}`;
    const v = traitHash(key, 'friend');
    if (v > top) { top = v; best = q; }
  }
  return best;
}

/* A bib that secretly suits her better than the one she thinks of as hers
   (a "hidden gem" in her aptitude), or null. */
function hiddenGemOf(player) {
  const apt = player.hidden && player.hidden.aptitude;
  if (!apt) return null;
  const pref = preferredPos(player);
  let best = null;
  for (const pos of POS_ORDER) {
    if (pos === pref) continue;
    if ((apt[pos] ?? 0) > (apt[pref] ?? 1) + 0.05 && (!best || apt[pos] > apt[best])) best = pos;
  }
  return best;
}

// 1.0 = natural, down to ~0.55 = badly out of position
function suitability(player, pos) {
  const h = player.hidden;
  // Hidden aptitude dominates when we have it: the bib she happens to have
  // worn since she was nine is not necessarily the one that suits her.
  if (h && h.aptitude) {
    let apt = h.aptitude[pos] ?? 0.8;
    // A sister bib asks much the same of her, so she is never far off it.
    for (const sis of SISTER_BIBS[pos] || []) {
      if (h.aptitude[sis] !== undefined) apt = Math.max(apt, h.aptitude[sis] - SISTER_APTITUDE_GAP);
    }
    // An all-rounder is never far off her best anywhere.
    if (isAllRounder(player)) apt = Math.max(apt, Math.max(...Object.values(h.aptitude)) - ALL_ROUNDER_SPREAD);
    // Experience in the bib counts on top of raw aptitude (it was a fixed
    // +0.10 for the registered bib only). Scaled so a well-suited player sits
    // near 1.0, not above it — the ceiling is competence, and being out of
    // position is the penalty.
    // Most of what she has learned in a sister bib carries across.
    let familiar = bibFamiliarity(player, pos);
    for (const sis of SISTER_BIBS[pos] || []) familiar = Math.max(familiar, SISTER_EXPERIENCE * bibFamiliarity(player, sis));
    return clamp(apt * 0.80 + familiar + 0.06, 0.45, 1.0);
  }
  if (player.pos === pos) return 1.0;
  const natural = POS_INDEX[player.pos];
  const asked = POS_INDEX[pos];
  const steps = Math.abs(natural - asked);
  const crossCluster = POS_CLUSTER[player.pos] !== POS_CLUSTER[pos];
  const vers = (player.attr.vision + player.attr.speed) / 40; // 0..1
  const penalty = areSisterBibs(player.pos, pos) ? 0.03 : steps * 0.055 + (crossCluster ? 0.10 : 0);
  const fit = clamp(1 - penalty * (1.35 - vers * 0.55), 0.5, 1.0);
  return isAllRounder(player) ? Math.max(fit, 1 - ALL_ROUNDER_SPREAD) : fit;
}


/* ============================================================
   THE PLAYBOOK

   Three scopes, one registry, one learning mechanic.

   - `team`   a standing arrangement the whole side keeps to all match.
   - `player` a habit one girl carries all match, like a skill she has.
   - `play`   a short rehearsed pattern, two to four players, a few seconds.
              These run on the SET PLAY RUNTIME above and are pure data.

   The three scopes exist because netball tactics genuinely divide that way,
   and because they cost different things. A standing arrangement is free to
   hold and costs you flexibility; a habit belongs to one girl and goes off
   the court when she does; a play has to be read, called and executed in
   about three seconds, and mostly will not come off.

   Only `play` scope is fully declarative. `team` and `player` tactics name a
   behaviour the engine implements in the TACTIC HOOKS block below — adding one
   of those means adding a hook, and there is no honest way round that. What
   they share is the registry, the learning curve, the animation and the
   replay capture, which is most of the work.

   Every entry carries a `demo`: a play-shaped script used ONLY by the training
   animation, never by the match. For `play` scope the demo is the play itself.
   ============================================================ */

const TACTICS = {

  /* ---------------- TEAM: standing arrangements ---------------- */

  channelling: {
    id: 'channelling',
    /* Level 3, tactical pattern: an organisation lasting several actions. */
    level: 3,
    needs: [],
    name: 'Channelling',
    scope: 'team',
    phase: 'attack',
    blurb: 'Crowd one side of the court on purpose, then switch the ball to the other side when their defence follows.',
    when: 'Their defence is strong in the middle, or one of their wing defenders is a bit slow.',
    involves: ['WA', 'GA', 'C', 'GS'],
    coordinator: 'C',
    teaches: 'spacing',
    payoff: 'separation',
    difficulty: 0.9,
    explain: [
      'Attack down one side of the court on purpose. With three attackers on the same side, their defenders follow, because a defender who can see the ball always drifts towards it.',
      'As soon as that side gets crowded, switch the ball across. The far side now has one defender and a great deal of grass.',
      'While you do this, you lose width. A team that cannot throw a long, flat pass will just get stuck in the corner. So only use it once your players can pass across the court.',
    ],
    demo: {
      id: 'demo:channelling',
      name: 'Channelling',
      phase: 'attack',
      orchestrator: 'C',
      roles: [
        { pos: 'WA', steps: [
          { action: 'drive', to: { ref: 'post', offset: [-5.2, -7.0], side: 'ball' }, urgency: 0.85, maxTicks: 22 },
          { action: 'hold', at: { ref: 'post', offset: [-5.2, -7.0], side: 'ball' }, maxTicks: 34 },
        ] },
        { pos: 'GA', steps: [
          { action: 'drive', to: { ref: 'post', offset: [-3.4, -4.2], side: 'ball' }, urgency: 0.8, maxTicks: 22 },
          { action: 'drive', to: { ref: 'post', offset: [3.6, -3.6], side: 'ball' }, urgency: 0.95, maxTicks: 20 },
          { action: 'receive', maxTicks: 16 },
        ] },
        { pos: 'C', steps: [
          { action: 'hold', at: { ref: 'post', offset: [-2.0, -9.0], side: 'ball' }, maxTicks: 44 },
          { action: 'feed', target: 'GA', maxTicks: 16 },
        ] },
      ],
      trigger: { all: [{ type: 'possession', who: 'us' }], confidence: 0.5 },
      abandon: { any: [{ type: 'possession_lost' }, { type: 'step_timeout' }], onAbandon: 'revert' },
      teaches: {
        attribute: 'spacing',
        keyMoment: { role: 'GA', step: 1 },
        annotations: [
          { atStep: 0, text: 'WA and GA both attack down the left. Their defenders have to move across, because the ball is over there, and so is everybody else.' },
          { atStep: 1, text: 'Now the right side is empty. GA runs across the top of the circle, and the ball follows her into the space the defence has just left.' },
        ],
      },
    },
  },

  circle_rotation: {
    id: 'circle_rotation',
    /* Level 3, tactical pattern: an organisation lasting several actions. */
    level: 3,
    needs: ['the_hold'],
    name: 'Circle rotation',
    scope: 'team',
    phase: 'attack',
    blurb: 'The two shooters keep crossing over, so their defenders keep having to swap players.',
    when: 'Their circle defenders stand still, or guard an area instead of marking one player each.',
    involves: ['GS', 'GA'],
    coordinator: 'GA',
    teaches: 'circleWork',
    payoff: 'separation',
    difficulty: 1.15,
    explain: [
      'The shooters never stand still. They cross behind and in front of each other in a slow figure of eight. Neither defender ever gets a clear look at the girl she is meant to be marking.',
      'Every crossing forces a choice. Follow her through the crowd, or swap and mark the other one? Most under-13 defenders do neither in time, and that half-second is when the pass goes in.',
      'It tires both shooters. It also makes passing in harder, because the target keeps moving. Against defenders who already swap well, it does very little.',
    ],
    demo: {
      id: 'demo:circle_rotation',
      name: 'Circle rotation',
      phase: 'attack',
      orchestrator: 'GA',
      roles: [
        { pos: 'GS', steps: [
          { action: 'drive', to: { ref: 'post', offset: [-2.6, -1.6] }, urgency: 0.7, maxTicks: 16 },
          { action: 'drive', to: { ref: 'post', offset: [2.6, -3.2] }, urgency: 0.75, maxTicks: 18 },
          { action: 'drive', to: { ref: 'post', offset: [-1.4, -1.2] }, urgency: 0.8, maxTicks: 16 },
          { action: 'receive', maxTicks: 14 },
        ] },
        { pos: 'GA', steps: [
          { action: 'drive', to: { ref: 'post', offset: [2.8, -3.4] }, urgency: 0.7, maxTicks: 16 },
          { action: 'drive', to: { ref: 'post', offset: [-2.8, -1.8] }, urgency: 0.75, maxTicks: 18 },
          { action: 'drive', to: { ref: 'post', offset: [1.8, -3.6] }, urgency: 0.8, maxTicks: 16 },
          { action: 'hold', at: { ref: 'post', offset: [1.8, -3.6] }, maxTicks: 14 },
        ] },
        { pos: 'C', steps: [
          { action: 'hold', at: { ref: 'post', offset: [0, -7.4] }, maxTicks: 50 },
          { action: 'feed', target: 'GS', maxTicks: 14 },
        ] },
      ],
      trigger: { all: [{ type: 'possession', who: 'us' }], confidence: 0.5 },
      abandon: { any: [{ type: 'possession_lost' }, { type: 'step_timeout' }], onAbandon: 'revert' },
      teaches: {
        attribute: 'circleWork',
        keyMoment: { role: 'GS', step: 2 },
        annotations: [
          { atStep: 0, text: 'They start on opposite sides of the post. Nothing unusual yet.' },
          { atStep: 1, text: 'They cross. Both defenders have to decide, in the same half-second, whether to follow or swap.' },
          { atStep: 2, text: 'On the second crossing, GS comes back to the front and neither defender is with her. That is when the pass goes in.' },
        ],
      },
    },
  },

  /* ---------------- PLAYER: habits one girl carries ---------------- */

  give_and_go: {
    id: 'give_and_go',
    /* Level 2, cooperative primitive: a short interaction between two or three. */
    level: 2,
    needs: [],
    name: 'Give and go',
    scope: 'player',
    phase: 'attack',
    blurb: 'Pass, then run straight past your defender and ask for the ball back.',
    when: 'Her defender turns her head to watch the ball, or jumps too early for the pass.',
    involves: ['GA', 'WA', 'C', 'WD'],
    forPos: ['GS', 'GA', 'WA', 'C', 'WD'],
    coordinator: 'WA',
    teaches: 'leadTiming',
    payoff: 'separation',
    difficulty: 0.8,
    explain: [
      'As soon as the ball leaves her hands, she is running. Most defenders watch the pass. And a defender watching the pass is a defender standing still.',
      'It only works if she goes straight away. If she stops for a moment to admire her pass, her defender catches up, and she has taken herself out of the game instead.',
      'This is the easiest tactic in the book. It suits a girl with more legs than court sense, because the decision is made for her: she has just passed, so she goes.',
    ],
    demo: {
      id: 'demo:give_and_go',
      name: 'Give and go',
      phase: 'attack',
      orchestrator: 'C',
      roles: [
        { pos: 'C', steps: [
          { action: 'feed', target: 'WA', maxTicks: 8 },
          { action: 'drive', to: { ref: 'post', offset: [-1.4, -6.4], side: 'ball' }, urgency: 1.0, maxTicks: 18 },
          { action: 'receive', maxTicks: 16 },
        ] },
        { pos: 'WA', steps: [
          { action: 'hold', at: { ref: 'post', offset: [-4.6, -8.6], side: 'ball' }, maxTicks: 20 },
          { action: 'feed', target: 'C', maxTicks: 16 },
        ] },
      ],
      trigger: { all: [{ type: 'possession', who: 'us' }], confidence: 0.5 },
      abandon: { any: [{ type: 'possession_lost' }, { type: 'step_timeout' }], onAbandon: 'revert' },
      teaches: {
        attribute: 'leadTiming',
        keyMoment: { role: 'C', step: 1 },
        annotations: [
          { atStep: 0, text: 'She passes, and her defender turns to watch the ball. That is the whole chance.' },
          { atStep: 1, text: 'She runs as she lets go of the ball, not after. She goes round the side her defender has just turned away from.' },
          { atStep: 2, text: 'The ball comes back to her as she runs, ten metres further up the court than where she started.' },
        ],
      },
    },
  },

  roll_off: {
    id: 'roll_off',
    /* Level 1, movement primitive: something one girl does. */
    level: 1,
    needs: [],
    name: 'Roll off',
    scope: 'player',
    phase: 'attack',
    blurb: 'Feel which way the defender is leaning, then spin round behind her.',
    when: 'Her defender marks very close and leans on her.',
    involves: ['GA', 'GS', 'WA'],
    forPos: ['GS', 'GA', 'WA'],
    coordinator: 'GA',
    teaches: 'circleWork',
    payoff: 'separation',
    difficulty: 1.1,
    explain: [
      'A defender leaning on her is telling her which way she cannot go. The lean tells her what she needs to know.',
      'She stays still long enough to feel the weight. Then she spins the other way, round behind the defender, where the defender cannot see her or reach her.',
      'Against a defender who stands back, it does nothing at all, because there is no weight to feel. This is a tactic for the girl who keeps getting bullied, and it turns that against the bully.',
    ],
    demo: {
      id: 'demo:roll_off',
      name: 'Roll off',
      phase: 'attack',
      orchestrator: 'GA',
      roles: [
        { pos: 'GA', steps: [
          { action: 'hold', at: { ref: 'post', offset: [-2.6, -4.0], side: 'ball' }, maxTicks: 20 },
          { action: 'drive', to: { ref: 'post', offset: [-3.4, -1.6], side: 'ball' }, urgency: 1.0, maxTicks: 14 },
          { action: 'receive', maxTicks: 14 },
        ] },
        { pos: 'C', steps: [
          { action: 'hold', at: { ref: 'post', offset: [0.8, -8.0], side: 'ball' }, maxTicks: 34 },
          { action: 'feed', target: 'GA', maxTicks: 14 },
        ] },
      ],
      trigger: { all: [{ type: 'possession', who: 'us' }], confidence: 0.5 },
      abandon: { any: [{ type: 'possession_lost' }, { type: 'step_timeout' }], onAbandon: 'revert' },
      teaches: {
        attribute: 'circleWork',
        keyMoment: { role: 'GA', step: 1 },
        annotations: [
          { atStep: 0, text: 'She stays still. Her defender leans across in front of her to block the ball, and puts her weight into it.' },
          { atStep: 1, text: 'She spins the other way, round behind her. The defender is now facing the wrong way and a step behind.' },
          { atStep: 2, text: 'She is free near the post, and the pass in is easy.' },
        ],
      },
    },
  },

  front_cut: {
    id: 'front_cut',
    /* Level 1, movement primitive: something one girl does. */
    level: 1,
    needs: [],
    name: 'The front cut',
    scope: 'player',
    phase: 'attack',
    blurb: 'Run across in front of the defender and take the space nearer the post.',
    when: 'Their circle defenders stand behind the shooters, or next to them.',
    involves: ['GS', 'GA'],
    forPos: ['GS', 'GA'],
    coordinator: 'GS',
    teaches: 'circleWork',
    payoff: 'inside',
    difficulty: 1.0,
    explain: [
      'If the defender is behind her, the ball has to go over the defender to reach her. That is the pass that gets knocked away.',
      'So she runs sharply across in front of the defender and takes the space nearer the post. Now the ball comes to her chest, not over her head, and there is nothing to intercept.',
      'The risk is a penalty for contact. Running across in front of a player is allowed. Bumping into her is not. A girl who does this clumsily gives away penalties in the circle, which is the worst place to give them away.',
    ],
    demo: {
      id: 'demo:front_cut',
      name: 'The front cut',
      phase: 'attack',
      orchestrator: 'GS',
      roles: [
        { pos: 'GS', steps: [
          { action: 'hold', at: { ref: 'post', offset: [2.4, -3.0] }, maxTicks: 18 },
          { action: 'drive', to: { ref: 'post', offset: [-1.6, -3.4] }, urgency: 1.0, maxTicks: 14 },
          { action: 'receive', maxTicks: 14 },
        ] },
        { pos: 'WA', steps: [
          { action: 'hold', at: { ref: 'post', offset: [-4.0, -6.4] }, maxTicks: 32 },
          { action: 'feed', target: 'GS', maxTicks: 14 },
        ] },
      ],
      trigger: { all: [{ type: 'possession', who: 'us' }], confidence: 0.5 },
      abandon: { any: [{ type: 'possession_lost' }, { type: 'step_timeout' }], onAbandon: 'revert' },
      teaches: {
        attribute: 'circleWork',
        keyMoment: { role: 'GS', step: 1 },
        annotations: [
          { atStep: 0, text: 'The Goal Keeper is behind her, waiting to reach over the top. From here every pass in is a high ball, and every high ball is a risk.' },
          { atStep: 1, text: 'She runs across in front instead of running away. The defender is now behind her, with nothing to reach for.' },
          { atStep: 2, text: 'Ball at chest height, close to the post, and nothing to intercept.' },
        ],
      },
    },
  },

  the_hold: {
    id: 'the_hold',
    /* Level 1, movement primitive: something one girl does. */
    level: 1,
    needs: [],
    name: 'The hold',
    scope: 'player',
    phase: 'attack',
    blurb: 'Keep the defender behind her, hold her space, and put an arm up for a high pass.',
    when: 'A tall or strong shooter is being marked very closely near the post.',
    involves: ['GS', 'GA'],
    forPos: ['GS', 'GA'],
    coordinator: 'GS',
    teaches: 'circleWork',
    payoff: 'seal',
    difficulty: 1.05,
    explain: [
      'Instead of running away from the post, she stays under it. She gets her body between the defender and the ball, and puts a hand up.',
      'The player passing in no longer has to look for a gap. She is looking for a target, and the target is not moving. A high ball into that hand cannot be stopped from behind.',
      'It needs a shooter who can stand her ground, and someone who can throw a good high pass. If nobody can throw the high ball, it is just a girl standing still.',
    ],
    demo: {
      id: 'demo:the_hold',
      name: 'The hold',
      phase: 'attack',
      orchestrator: 'GS',
      roles: [
        { pos: 'GS', steps: [
          { action: 'drive', to: { ref: 'post', offset: [0.4, -1.5] }, urgency: 0.8, maxTicks: 16 },
          { action: 'hold', at: { ref: 'post', offset: [0.4, -1.5] }, holdStrength: 0.95, maxTicks: 26 },
          { action: 'receive', maxTicks: 14 },
        ] },
        { pos: 'C', steps: [
          { action: 'hold', at: { ref: 'post', offset: [-1.6, -7.6] }, maxTicks: 42 },
          { action: 'feed', target: 'GS', maxTicks: 14 },
        ] },
      ],
      trigger: { all: [{ type: 'possession', who: 'us' }], confidence: 0.5 },
      abandon: { any: [{ type: 'possession_lost' }, { type: 'step_timeout' }], onAbandon: 'revert' },
      teaches: {
        attribute: 'circleWork',
        keyMoment: { role: 'GS', step: 1 },
        annotations: [
          { atStep: 0, text: 'She goes to the post, not away from it, and gets her body in front of the defender on the way.' },
          { atStep: 1, text: 'Now she just does not move. The defender is stuck behind her and can only watch the ball come in.' },
          { atStep: 2, text: 'The pass comes in high, to her raised hand. The defender has no way to reach it.' },
        ],
      },
    },
  },

  /* ---------------- PLAY: short rehearsed patterns ---------------- */

  split_line: {
    id: 'split_line',
    /* Level 3, tactical pattern: an organisation lasting several actions. */
    level: 3,
    needs: ['front_cut'],
    name: 'Split line',
    scope: 'play',
    phase: 'centre',
    blurb: 'WA and GA stand together on the line at the edge of the centre third, then run hard in opposite directions.',
    when: 'At a centre pass, when both of your attackers are being marked very closely.',
    involves: ['WA', 'GA', 'C'],
    coordinator: 'C',
    teaches: 'leadTiming',
    payoff: 'separation',
    difficulty: 0.95,
    explain: [
      'The two of them stand almost on top of each other on the line. A defender cannot mark a girl who is standing behind another girl, so both defenders have to guess.',
      'On the whistle they split, one each way. Whichever defender guessed wrong is a metre behind before anyone has really moved.',
      'It only wins the first pass. If the Centre cannot see which one is free in the time she has, it wins nothing.',
    ],
    play: {
      id: 'split_line',
      name: 'Split line',
      blurb: 'WA and GA stack on the line and cut opposite ways on the whistle.',
      phase: 'centre',
      orchestrator: 'C',
      roles: [
        { pos: 'WA', steps: [
          { action: 'hold', at: { ref: 'centre_circle', offset: [-0.9, 4.4] }, holdStrength: 0.9, maxTicks: 9 },
          { action: 'drive', to: { ref: 'post', offset: [-4.4, -7.6], side: 'ball' }, urgency: 0.95, maxTicks: 16 },
          { action: 'clear', direction: 'away_from_post', maxTicks: 12 },
        ] },
        { pos: 'GA', steps: [
          { action: 'hold', at: { ref: 'centre_circle', offset: [0.5, 4.7] }, holdStrength: 0.9, maxTicks: 9 },
          { action: 'drive', to: { ref: 'post', offset: [4.2, -6.8], side: 'ball' }, urgency: 0.95, maxTicks: 16 },
          { action: 'receive', maxTicks: 14 },
        ] },
        { pos: 'C', steps: [
          { action: 'wait', until: { type: 'teammate_step', pos: 'GA', step: 1 }, maxTicks: 14 },
          { action: 'feed', target: 'GA', maxTicks: 12 },
        ] },
        /* The GS, added at step 12. She was unnamed, and on a centre pass an
           unnamed shooter drifts up to the circle edge, which is the exact
           ground the split is opening. Both flanks are in use here so there is
           no far side to choose: she holds deep, away from the ball, occupies
           the keeper and leaves the edge clear. No decision to make, so no
           `vacate`. */
        { pos: 'GS', steps: [
          { action: 'hold', at: { ref: 'post', offset: [0.9, -1.4], side: 'far' }, holdStrength: 0.8, maxTicks: 34 },
        ] },
      ],
      trigger: {
        all: [
          { type: 'possession', who: 'us' },
          { type: 'phase', phase: 'centre' },
        ],
        cooldownTicks: 90,
        confidence: 0.6,
      },
      abandon: {
        any: [
          { type: 'possession_lost' },
          { type: 'step_timeout' },
          { type: 'receiver_covered', pos: 'GA', within: 0.7 },
          /* `held_too_long` removed at step 12. The engine already enforces
             the three-second rule at 3.0s, as a held-ball turnover and an
             infringement against the girl. A copy of that rule in a play's
             abandon list, set at 2.6s, is the umpire's job done early and
             worse: it threw the pattern away four tenths of a second before
             the whistle would have. A pattern does not stop because the
             feeder is slow. `possession_lost` already carries the turnover
             when the umpire does blow. */
        ],
        onAbandon: 'revert',
      },
      teaches: {
        attribute: 'leadTiming',
        keyMoment: { role: 'GA', step: 1 },
        annotations: [
          { atStep: 0, text: 'They stack on the line, one right behind the other. Neither marker can see her own player properly.' },
          { atStep: 1, text: 'They split on the whistle. One marker is going to be on the wrong side, and the centre throws to whichever that is.' },
        ],
      },
    },
  },

  overload_double_drive: {
    id: 'overload_double_drive',
    /* Level 3, tactical pattern: an organisation lasting several actions. */
    level: 3,
    needs: ['front_cut'],
    name: 'Overload / double drive',
    scope: 'play',
    phase: 'attack',
    blurb: 'WA runs hard to one side and takes the defenders with her. GA then runs back into the space.',
    when: 'They mark one player each, very closely, near your goal.',
    involves: ['WA', 'GA', 'C'],
    coordinator: 'C',
    teaches: 'leadTiming',
    payoff: 'separation',
    difficulty: 1.2,
    explain: [
      'Two attackers on the same side is a problem the defence has to solve. WA goes first and goes hard. That takes her own defender, and usually the nearest helper too.',
      'GA waits until that has happened, not before. Then she runs back the other way, into space where nobody is standing.',
      'Against a team that swaps players well, this is wasted effort. They just swap, and the space never opens. That is why it asks whether they are marking one player each.',
    ],
    play: {
      id: 'overload_double_drive',
      name: 'Overload / double drive',
      blurb: 'WA and GA both load the ball-side flank; WA dummies to pull her marker and the cover, and GA cuts back across to the vacated far side.',
      phase: 'attack',
      orchestrator: 'C',
      roles: [
        { pos: 'WA', steps: [
          { action: 'drive', to: { ref: 'post', offset: [-3.5, -4.2], side: 'ball' }, urgency: 0.9, maxTicks: 12 },
          { action: 'clear', direction: 'away_from_post', maxTicks: 10 },
        ] },
        { pos: 'GA', steps: [
          /* She goes when the decoy has COMMITTED the defence, not when the
             decoy has finished. In netball that is about eight ticks: WA has
             pushed off, her marker has turned and gone with her, and the
             counter-cut breaks while the first drive is still running. Waiting
             for WA to complete her drive put the whole first phase on the
             feeder's held-ball clock and the pattern could not fit inside three
             seconds. */
          { action: 'lead', to: { ref: 'post', offset: [-2.8, -4.5], side: 'ball' }, until: { type: 'teammate_step', pos: 'WA', step: 1 }, maxTicks: 8 },
          { action: 'drive', to: { ref: 'post', offset: [3.0, -3.4], side: 'ball' }, urgency: 0.95, maxTicks: 12 },
          { action: 'receive', maxTicks: 6 },
        ] },
        { pos: 'C', steps: [
          { action: 'wait', until: { type: 'teammate_step', pos: 'GA', step: 1 }, maxTicks: 8 },
          { action: 'feed', target: 'GA', maxTicks: 10 },
        ] },
        /* The GS, added at step 12. The GA counter-cuts to the circle edge, so
           the shooter's job is to be anywhere but there. `vacate` lets her
           decide between holding the post opposite the cut and pulling wide to
           offer a second angle. See resolvePoint. */
        { pos: 'GS', steps: [
          { action: 'hold', at: { ref: 'vacate', of: 'GA' }, holdStrength: 0.7, maxTicks: 30 },
        ] },
      ],
      trigger: {
        all: [
          { type: 'possession', who: 'us' },
          /* Not `ball_in_third`: the read is taken as the ball travels, so what
             matters is where the coordinator is standing to receive it, not
             where the ball happens to be at the moment of release. */
          { type: 'ball_incoming', to: 'C', third: 'attack', heldUnder: 0.6 },
          { type: 'defence_shape', shape: 'oneOnOne' },
          { type: 'defender_tight', on: 'GA', within: 1.6 },
        ],
        cooldownTicks: 60,
        confidence: 0.6,
      },
      abandon: {
        any: [
          { type: 'possession_lost' },
          { type: 'step_timeout' },
          /* `receiver_covered` on the GA used to be here. It restated the
             trigger — the play is called BECAUSE her marker is inside 1.6m —
             and it was judged during the phase when it cannot be false, while
             she stands in a holding lead waiting for the decoy. Measured, it
             killed a sixth of all attempts on the very first tick. The whole
             point of the pattern is that the WA drive drags that marker off,
             and separation does climb from 1.15m to 2.28m across the plays
             that were allowed to run. */
          /* `held_too_long` removed at step 12. The engine already enforces
             the three-second rule at 3.0s, as a held-ball turnover and an
             infringement against the girl. A copy of that rule in a play's
             abandon list, set at 2.6s, is the umpire's job done early and
             worse: it threw the pattern away four tenths of a second before
             the whistle would have. A pattern does not stop because the
             feeder is slow. `possession_lost` already carries the turnover
             when the umpire does blow. */
        ],
        onAbandon: 'revert',
      },
      teaches: {
        attribute: 'leadTiming',
        keyMoment: { role: 'GA', step: 1 },
        annotations: [
          { atStep: 0, text: 'Both attackers load the left. WA drives hard and takes her marker, and the cover, with her.' },
          { atStep: 1, text: 'That empties the right. GA cuts back across the vacated space to take the pass clean at the circle edge.' },
        ],
      },
    },
  },

  clear_and_drive: {
    id: 'clear_and_drive',
    /* Level 3, tactical pattern: an organisation lasting several actions. */
    level: 3,
    needs: ['give_and_go'],
    name: 'Clear and drive',
    scope: 'play',
    phase: 'attack',
    blurb: 'One attacker runs away from the ball to empty the middle. The next one runs through the gap.',
    when: 'The edge of the circle, or the middle of the court, is crowded with defenders.',
    involves: ['GA', 'WA', 'C'],
    coordinator: 'GA',
    teaches: 'spacing',
    payoff: 'separation',
    difficulty: 0.95,
    explain: [
      'A crowded circle edge is usually your own fault: three attackers in the same small space, each with a defender attached.',
      'So one of them leaves, and leaves properly. She runs a long way from the ball and takes her defender with her. That is two players gone from the middle.',
      'The next runner comes through the gap that has just opened. It all depends on the first girl running hard towards nothing, which is the hardest thing to teach an eleven-year-old.',
    ],
    play: {
      id: 'clear_and_drive',
      name: 'Clear and drive',
      blurb: 'GA clears deep and wide to empty the central lane; WA comes through it late.',
      phase: 'attack',
      orchestrator: 'GA',
      roles: [
        { pos: 'GA', steps: [
          { action: 'drive', to: { ref: 'post', offset: [-4.2, -0.9], side: 'far' }, urgency: 0.9, maxTicks: 10 },
          { action: 'hold', at: { ref: 'post', offset: [-4.2, -0.9], side: 'far' }, maxTicks: 20 },
        ] },
        { pos: 'WA', steps: [
          { action: 'wait', until: { type: 'teammate_step', pos: 'GA', step: 1 }, maxTicks: 8 },
          { action: 'drive', to: { ref: 'post', offset: [0.2, -5.4] }, urgency: 0.95, maxTicks: 16 },
          { action: 'receive', maxTicks: 14 },
        ] },
        { pos: 'C', steps: [
          { action: 'wait', until: { type: 'teammate_step', pos: 'WA', step: 1 }, maxTicks: 8 },
          { action: 'feed', target: 'WA', maxTicks: 10 },
        ] },
        /* The GS, added at step 12. The WA drives into the cleared space, so
           the shooter vacates relative to her rather than to the GA, whose
           whole job in this play is to leave. */
        { pos: 'GS', steps: [
          { action: 'hold', at: { ref: 'vacate', of: 'WA' }, holdStrength: 0.7, maxTicks: 30 },
        ] },
      ],
      trigger: {
        all: [
          { type: 'possession', who: 'us' },
          { type: 'ball_incoming', to: 'C', third: 'attack', heldUnder: 0.6 },
          { type: 'defender_tight', on: 'WA', within: 2.0 },
        ],
        cooldownTicks: 70,
        confidence: 0.55,
      },
      abandon: {
        any: [
          { type: 'possession_lost' },
          { type: 'step_timeout' },
          /* Gone, for the same reason as the double drive's: it triggers on
             the WA being marked inside 2.0m and quit on her being covered
             inside 0.8m. The same girl, the abandon band wholly inside the
             trigger's own. The static check in tools/play_check.mjs now
             refuses this shape outright. */
          /* `held_too_long` removed at step 12. The engine already enforces
             the three-second rule at 3.0s, as a held-ball turnover and an
             infringement against the girl. A copy of that rule in a play's
             abandon list, set at 2.6s, is the umpire's job done early and
             worse: it threw the pattern away four tenths of a second before
             the whistle would have. A pattern does not stop because the
             feeder is slow. `possession_lost` already carries the turnover
             when the umpire does blow. */
        ],
        onAbandon: 'revert',
      },
      teaches: {
        attribute: 'spacing',
        keyMoment: { role: 'WA', step: 1 },
        annotations: [
          { atStep: 0, text: 'GA runs away from the ball and keeps running. Her marker has to go with her, and that is two players out of the middle.' },
          { atStep: 1, text: 'WA arrives late into the lane they have both left. Late is the point: go early and the lane is still full.' },
        ],
      },
    },
  },

  screen_and_free: {
    id: 'screen_and_free',
    /* Level 2, cooperative primitive: a short interaction between two or three. */
    level: 2,
    needs: ['front_cut'],
    name: 'Screen and free',
    scope: 'play',
    phase: 'attack',
    blurb: 'GA stands still in the Goal Keeper’s path, so the shooter gets free.',
    when: 'At the top of the circle, when the shooter cannot get away from the Goal Keeper.',
    involves: ['GA', 'GS', 'WA'],
    coordinator: 'GA',
    teaches: 'circleWork',
    payoff: 'separation',
    difficulty: 1.25,
    explain: [
      'GA finds the spot the Goal Keeper will want to run through, and stands in it. Standing still is allowed. Moving into her is not, and the umpire will tell you which one you did.',
      'The Goal Keeper now has to go the long way round. GS goes the short way, and is free for as long as that takes, which is about a second.',
      'The hard part is that GA must be standing still before the shooter moves. So the two of them need to have practised it, not just talked about it.',
    ],
    play: {
      id: 'screen_and_free',
      name: 'Screen and free',
      blurb: 'GA screens the keeper; GS takes the short route to the post.',
      phase: 'attack',
      orchestrator: 'GA',
      roles: [
        { pos: 'GA', steps: [
          { action: 'screen', at: { ref: 'marker_of', pos: 'GS', offset: [0, -1.0] }, holdStrength: 0.95, until: { type: 'teammate_step', pos: 'GS', step: 1 }, maxTicks: 12 },
          { action: 'clear', direction: 'away_from_post', maxTicks: 8 },
        ] },
        { pos: 'GS', steps: [
          { action: 'lead', to: { ref: 'post', offset: [1.5, -2.0], side: 'ball' }, urgency: 0.9, maxTicks: 10 },
          { action: 'receive', maxTicks: 10 },
        ] },
        { pos: 'WA', steps: [
          { action: 'wait', until: { type: 'teammate_step', pos: 'GS', step: 1 }, maxTicks: 10 },
          { action: 'feed', target: 'GS', maxTicks: 12 },
        ] },
        /* The C, added at step 12: the last unnamed attacking bib in the
           repertoire. The WA has the ball here, and a feeder with a screened
           shooter as her only option is the same trap feed_the_pocket fell
           into. The C gives her an outlet. `support` lets the C read whether
           to sit at the top of the circle, which is the ordinary answer, or
           drop into the far pocket, which a good C does and a raw one does
           not. */
        { pos: 'C', steps: [
          { action: 'lead', to: { ref: 'support', of: 'GS' }, urgency: 0.7, maxTicks: 12 },
          { action: 'hold', at: { ref: 'support', of: 'GS' }, holdStrength: 0.5, until: { type: 'teammate_step', pos: 'GS', step: 1 }, maxTicks: 18 },
        ] },
      ],
      trigger: {
        all: [
          { type: 'possession', who: 'us' },
          { type: 'ball_in_third', third: 'attack' },
          { type: 'defender_tight', on: 'GS', within: 1.5 },
        ],
        cooldownTicks: 80,
        confidence: 0.5,
      },
      abandon: {
        any: [
          { type: 'possession_lost' },
          { type: 'step_timeout' },
          /* Gone. It triggers because her marker is inside 1.5m and quit
             because her marker was inside 0.7m: the same girl, a band nested
             inside the trigger's own. The screen exists to shift that marker,
             so judging the play on her still being there judges it before the
             mechanism has run. */
          /* `held_too_long` removed at step 12. The engine already enforces
             the three-second rule at 3.0s, as a held-ball turnover and an
             infringement against the girl. A copy of that rule in a play's
             abandon list, set at 2.6s, is the umpire's job done early and
             worse: it threw the pattern away four tenths of a second before
             the whistle would have. A pattern does not stop because the
             feeder is slow. `possession_lost` already carries the turnover
             when the umpire does blow. */
        ],
        onAbandon: 'revert',
      },
      teaches: {
        attribute: 'circleWork',
        keyMoment: { role: 'GS', step: 0 },
        annotations: [
          { atStep: 0, text: 'GA sets herself in the keeper\'s path and stops moving. From here she does nothing at all, which is the skill.' },
          { atStep: 1, text: 'GS goes to the post. The keeper has to run round GA to follow, and by then the ball has gone in.' },
        ],
      },
    },
  },

  feed_the_pocket: {
    id: 'feed_the_pocket',
    /* Level 3, tactical pattern: an organisation lasting several actions. */
    level: 3,
    needs: ['the_hold'],
    name: 'Feeding the pocket',
    scope: 'play',
    phase: 'attack',
    blurb: 'The player passing in goes to the corner near the goal line, so the ball goes in low and flat instead of over the top.',
    when: 'Passes in from the top of the circle keep getting knocked away or caught.',
    involves: ['WA', 'GS', 'C'],
    coordinator: 'WA',
    teaches: 'spacing',
    payoff: 'angle',
    difficulty: 1.05,
    explain: [
      'Every pass in from the top of the circle goes over a defender. That is why it keeps getting knocked away: the defence is standing in the only path there is.',
      'So the player passing in stops throwing from the top. She takes the ball down the side to the corner by the goal line. From there the pass into the circle is short and flat, and nobody is in front of it.',
      'It takes longer to set up. It also puts her in the corner, which is a bad place to be if she loses the ball. It is worth it against a defence that has worked out the obvious pass.',
    ],
    play: {
      id: 'feed_the_pocket',
      name: 'Feeding the pocket',
      blurb: 'WA takes it into the baseline pocket to change the angle of the feed.',
      phase: 'attack',
      orchestrator: 'WA',
      roles: [
        { pos: 'WA', steps: [
          { action: 'drive', to: { ref: 'post', offset: [-5.7, -1.5], side: 'mover' }, urgency: 0.9, maxTicks: 20 },
          { action: 'receive', maxTicks: 10 },
          { action: 'feed', target: 'GS', maxTicks: 14 },
        ] },
        { pos: 'GS', steps: [
          { action: 'hold', at: { ref: 'post', offset: [1.4, -1.5], side: 'mover' }, holdStrength: 0.85, until: { type: 'teammate_step', pos: 'WA', step: 2 }, maxTicks: 30 },
          { action: 'receive', maxTicks: 10 },
        ] },
        { pos: 'C', steps: [
          { action: 'hold', at: { ref: 'post', offset: [0.6, -6.4] }, maxTicks: 34 },
        ] },
        /* The GA, added at step 12. She was the one attacking bib this play did
           not name, and only four players may legally be in the attacking third,
           so leaving her out left the feeder with a fronted shooter as her only
           option. The spot is `support`, which she resolves herself: split the
           circle if she can read it, offer at the top of the circle if she
           cannot. See resolvePoint. */
        { pos: 'GA', steps: [
          { action: 'lead', to: { ref: 'support', of: 'GS' }, urgency: 0.8, maxTicks: 14 },
          { action: 'hold', at: { ref: 'support', of: 'GS' }, holdStrength: 0.6, until: { type: 'teammate_step', pos: 'WA', step: 2 }, maxTicks: 20 },
        ] },
      ],
      trigger: {
        all: [
          { type: 'possession', who: 'us' },
          { type: 'ball_in_third', third: 'attack' },
          /* A GS marked inside 1.9m is the ordinary state of a shooting
             circle, so this trigger fired on almost every attacking
             possession: 20.7 starts a quarter, the play active for 12% of all
             ticks. That is not a called play, it is the default behaviour of
             the attack, and while it ran it made the attack worse. Measured, 57
             of 61 turnovers ended with the ball in the opposing keeper's or
             goal defence's hands, and the biggest single loss was the C
             throwing into a GS pinned on the post while the WA spent two
             seconds travelling. The play's own feed out of the pocket
             accounted for four.

             The real read is narrower and it is the one netball uses. You feed
             the pocket when the shooter is being FRONTED: her keeper is
             ball-side of her, so nothing can be got in from the top of the
             circle, and the way in is wide and flat along the goal line.
             `space_behind` measures the clear metres goal-side of her, which is
             exactly that picture. Held tight as well, at a band that means
             genuinely tight rather than merely marked. */
          { type: 'defender_tight', on: 'GS', within: 1.2 },
          { type: 'space_behind', of: 'GS', atLeast: 3 },
        ],
        cooldownTicks: 200,
        confidence: 0.5,
      },
      abandon: {
        any: [
          { type: 'possession_lost' },
          { type: 'step_timeout' },
          { type: 'receiver_covered', pos: 'WA', within: 0.7 },
          /* `held_too_long` removed at step 12. The engine already enforces
             the three-second rule at 3.0s, as a held-ball turnover and an
             infringement against the girl. A copy of that rule in a play's
             abandon list, set at 2.6s, is the umpire's job done early and
             worse: it threw the pattern away four tenths of a second before
             the whistle would have. A pattern does not stop because the
             feeder is slow. `possession_lost` already carries the turnover
             when the umpire does blow. */
        ],
        onAbandon: 'revert',
      },
      teaches: {
        attribute: 'spacing',
        keyMoment: { role: 'WA', step: 2 },
        annotations: [
          { atStep: 0, text: 'WA takes it away from the top and goes down the side to the corner by the goal line.' },
          { atStep: 1, text: 'From the pocket the ball goes in flat and short. There is nobody standing in that lane because nobody expects it.' },
        ],
      },
    },
  },
};

const TACTIC_SHARP = 100;


const DEFAULT_TACTICS = {
  attackStyle: 'patient',   // 'fast' | 'patient'
  defenceStyle: 'oneOnOne', // 'oneOnOne' | 'zone' | 'pressureFeed'
};


/* A stable key for one plan, used to track how well drilled it is.

   A plan is an attacking style and a defensive style: six combinations. It
   was three dimensions, with an attacking channel as well, but the channel
   changed nothing on court and every change of it was a new, undrilled plan,
   so it was a trap. `attackSide` may still be present on saved plans; it is
   ignored here. */
function tacticsKey(t) {
  return `${t.attackStyle}|${t.defenceStyle}`;
}

/* Saved familiarity used three-part keys (attack|defence|channel). Read them
   as two-part, keeping the best of any that collapse together. */
function planFamiliarities(fam) {
  const out = {};
  for (const [k, v] of Object.entries(fam || {})) {
    const [a, d] = k.split('|');
    const key = `${a}|${d}`;
    out[key] = Math.max(out[key] ?? 0, v);
  }
  return out;
}

/* How familiar a side is with a plan, 0-100. A plan sharing one of its two
   styles with something they know is not wholly new. */
function familiarityOf(fam, t) {
  if (!fam) return 62;
  const map = planFamiliarities(fam);
  const exact = map[tacticsKey(t)];
  if (exact !== undefined) return exact;
  let best = 0;
  for (const [k, v] of Object.entries(map)) {
    const [a, d] = k.split('|');
    if (a === t.attackStyle || d === t.defenceStyle) best = Math.max(best, v * 0.45);
  }
  return best;
}

/* A side's habit: how well it knows the plan it knows best, 0-100. An
   experienced side has a strong one; an inexperienced side has none to speak
   of, which is why an unfamiliar plan muddles the first and barely touches
   the second. */
function planHabit(fam) {
  const vals = Object.values(planFamiliarities(fam));
  return vals.length ? Math.max(...vals) : 0;
}

/* HOW THE STYLES FIT. From the attacking side's point of view: +1 where the
   attack has the better of it, -1 where the defence does.

     patient build-up pulls a zone apart, but one-on-one marking gives it
       no time, and pressure on the feed strangles it;
     a fast break gets a little past one-on-one markers, runs into a zone
       that holds its shape, and is through pressure on the feed before it
       can set.

   So one-on-one is the reliable defence, a zone the specialist against
   speed, and pressure on the feed the gamble: best against a patient side,
   worst against a quick one. `PLAN_BASE` is each attacking style's own lean:
   patient build-up is the safer way to play, a fast break the riskier, so
   that neither attacking style is simply better across the three defences. */
const STYLE_FIT = {
  patient: { oneOnOne: -1, zone: 1, pressureFeed: -1.5 },
  fast: { oneOnOne: 0.5, zone: -1, pressureFeed: 1.5 },
};
const PLAN_BASE = { patient: 0.4, fast: -0.4 };

function planFit(attackPlan, defencePlan) {
  const a = attackPlan && attackPlan.attackStyle;
  const d = defencePlan && defencePlan.defenceStyle;
  return ((STYLE_FIT[a] && STYLE_FIT[a][d]) || 0) + (PLAN_BASE[a] || 0);
}


/* ---------- Lineups ----------
   A lineup maps each of the 7 court positions to a player id.
   It starts EMPTY: picking the team is the manager's job.            */

// Which attributes matter most in each position — used only by the AI
// opponent and by match-experience gains, never shown as advice.
const POS_KEY_ATTRS = {
  GS: ['shooting', 'holding', 'rebounding'],
  GA: ['shooting', 'leading', 'feed', 'driving'],
  WA: ['leading', 'feed', 'vision', 'driving'],
  C:  ['vision', 'stamina', 'accuracy'],
  WD: ['marking', 'intercepting', 'speed'],
  GD: ['marking', 'intercepting', 'rebounding'],
  GK: ['marking', 'rebounding', 'intercepting'],
};


/* HOW FAR EACH BIB RUNS. The C may go everywhere but the two circles, so she
   covers the most court; the wings cover a third and a half each; GA and GD
   go in and out of their circles; GS and GK each live in one third. A quarter
   in the bib costs this much of the usual fatigue, and stamina, which already
   scales every girl's cost, matters most where the cost is biggest: that is
   why stamina is one of the skills a C uses most (POS_KEY_ATTRS). Averaged
   over the seven bibs it is about 1, so a whole side tires as before. */
const POSITION_WORKLOAD = { GS: 0.82, GA: 0.97, WA: 1.12, C: 1.27, WD: 1.12, GD: 0.97, GK: 0.82 };
function workloadOf(pos) { return POSITION_WORKLOAD[pos] ?? 1; }
/* The same, averaged over the quarters she spent in each bib. `positions` is
   { pos: quarters }, as the match's participation ledger keeps it. */
function workloadAcross(positions) {
  let q = 0, w = 0;
  for (const [pos, n] of Object.entries(positions || {})) { q += n; w += n * workloadOf(pos); }
  return q ? w / q : 1;
}

/* PLAYERS' PLAYER OF THE MATCH: how she looked to the other team.

   It used to be what she did, raw: intercepts and rebounds counted most, and
   the GK and GD win nearly all of those just by where they stand, so the
   other team chose a GK almost half the time and a C about once a season.
   Now it is mostly how far she stood out against an ordinary match in her
   own bib (the BIB_DAY table: the mean and spread of ppomImpact for a girl
   who plays a whole match there, measured over 3,200 simulated matches,
   9 Dec 2026), plus a little of the raw impact (PPOM_RAW_SHARE), because the
   other team really does notice whoever took the ball off them. Every bib
   wins it now: the circle defenders and shooters a little more often.

   The impact itself counts what an opponent feels: the ball taken off her
   (intercepts, rebounds), being made to give it away (forced), feeds and
   goals set up, goals with diminishing returns (everyone sees those anyway),
   a little for keeping the ball moving, less for giving it away. */
function ppomImpact(st, quarters) {
  const perQ = (v) => (v || 0) / Math.max(1, quarters || 0);
  return perQ(st.intercepts) * 9 + perQ(st.rebounds) * 3
    + Math.sqrt(st.goals || 0) * 2.4 + perQ(st.assists) * 2.6 + perQ(st.feeds) * 1.0
    + perQ(st.forced) * 2.5 + perQ(st.passes) * 0.12 - perQ(st.turnovers) * 1.0;
}
const BIB_DAY = {
  GS: { mean: 14.18, sd: 4.56 }, GA: { mean: 5.95, sd: 3.47 }, WA: { mean: 12.75, sd: 5.69 },
  C: { mean: 3.65, sd: 1.91 }, WD: { mean: 2.98, sd: 3.93 }, GD: { mean: 10.47, sd: 5.60 },
  GK: { mean: 16.36, sd: 6.61 },
};
/* The same, for the pass-chain engine (chain-live.js), which credits every
   real pass, catch and steal: the C and WD are in it all match, and the GS
   shoots more and passes less. Measured over 1,440 matches, 12 Dec 2026;
   measured again 15 Dec 2026 (the duel, adult error rates), from girls who
   played three quarters or more in the one bib. */
const BIB_DAY_CHAIN = {
  GS: { mean: 11.44, sd: 3.00 }, GA: { mean: 16.05, sd: 6.38 }, WA: { mean: 10.04, sd: 4.63 },
  C: { mean: 6.32, sd: 4.32 }, WD: { mean: 7.09, sd: 4.92 }, GD: { mean: 12.06, sd: 5.80 },
  GK: { mean: 12.41, sd: 5.12 },
};
const BIB_DAY_ALL = Object.values(BIB_DAY).reduce((t, b) => t + b.mean, 0) / 7;
const PPOM_RAW_SHARE = 0.3;
/* `positions` is { bib: quarters }: a girl who moved is judged against the
   bibs she wore, in proportion. A girl who played a quarter or two counts
   for less, as she was seen for less. */
function playersPlayerScore(st, quarters, positions, engine) {
  const day = engine === 'chain' ? BIB_DAY_CHAIN : BIB_DAY;
  const bibs = Object.entries(positions || {}).filter(([p, q]) => day[p] && q > 0);
  const total = bibs.reduce((t, [, q]) => t + q, 0);
  const mean = total ? bibs.reduce((t, [p, q]) => t + q * day[p].mean, 0) / total : BIB_DAY_ALL;
  const sd = total ? bibs.reduce((t, [p, q]) => t + q * day[p].sd, 0) / total : 4.5;
  const impact = ppomImpact(st || {}, quarters);
  return ((impact - mean) / sd + PPOM_RAW_SHARE * impact / BIB_DAY_ALL) * Math.min(1, (quarters || 0) / 3);
}

function positionRating(player, pos) {
  const keys = POS_KEY_ATTRS[pos];
  const raw = keys.reduce((s, k) => s + player.attr[k], 0) / keys.length;
  return raw * suitability(player, pos);
}


function log(m, text, kind = 'play') {
  m.events.push({ q: m.quarter, t: m.clock, text, kind });
  if (m.events.length > 400) m.events.shift();
}

const REPLAY_POS_SCALE = 100; // centimetre precision is ample for a teaching replay


function snapshot(m) {
  const q = (n) => Math.round(n * REPLAY_POS_SCALE) / REPLAY_POS_SCALE;
  return {
    clock: Math.round(m.clock * 10) / 10,
    quarter: m.quarter,
    ball: { x: q(m.ball.x), y: q(m.ball.y) },
    carrier: m.ballCarrier ? m.ballCarrier.player.id : null,
    shot: m.shotFlight ? { scored: m.shotFlight.scored, shooter: m.shotFlight.shooter.player.id } : null,
    players: [...m.home, ...m.away].map((a) => ({
      id: a.player.id, pos: a.pos, isHome: a.isHome,
      x: q(a.x), y: q(a.y),
      // Live velocity, so the replay court can draw motion. Additive: the
      // snapshot shape is an interface and nothing is removed or renamed.
      vx: q(a.vx || 0), vy: q(a.vy || 0),
    })),
  };
}
/* Can she carry out this brief? The one grading rule, shared by the old
   simulation, the emulation and the career layer, which pays brief learning
   on these three names (applyInstructionLearning in career.js):
   at or above the brief's tier she executes it, one tier below she is
   stretched, further below she flounders. */
function instructionOutcome(player, key) {
  const ins = INSTRUCTIONS[key];
  const have = player.understanding?.[ins.needs] ?? 0;
  const want = ins.tier ?? 1;
  if (have >= want) return 'executes';
  if (have === want - 1) return 'stretched';
  return 'flounders';
}

/* --- Exports --- */
export {
  DEFAULT_TACTICS,
  HAND_LEFT_RATE,
  INSTRUCTIONS,
  briefSuits,
  coachExperience,
  coachJudgement,
  COACH_JUDGE_MAX,
  POS_CLUSTER,
  POS_INDEX,
  POS_KEY_ATTRS,
  POSITION_WORKLOAD, workloadOf, workloadAcross,
  POS_ORDER,
  TACTICS,
  TACTIC_SHARP,
  UNDERSTANDING,
  UNDERSTANDING_KEYS,
  clamp,
  familiarityOf,
  planFamiliarities,
  planHabit,
  planFit,
  STYLE_FIT,
  PLAN_BASE,
  handOf,
  instructionOutcome,
  BIB_SEED_QUARTERS,
  bibQuartersOf,
  addBibQuarters,
  bibFamiliarity,
  preferredPos,
  attitudeToBibs,
  isAllRounder,
  ALL_ROUNDER_SHARE,
  bibEffort,
  areSisterBibs,
  SISTER_BIBS,
  playersPlayerScore,
  bibEnthusiasm,
  BIB_EFFORT_BANDS,
  competitivenessOf, RESULT_FEELING, varietyOf, SAME_SESSION_WEEKS, sessionAppetite,
  closenessOf, bestMateOf, hiddenGemOf,
  isAvailable,
  log,
  mulberry32,
  positionRating,
  snapshot,
  suitability,
  tacticsKey,
  tierFactor,
  traitHash,
  coachQuality,
};
