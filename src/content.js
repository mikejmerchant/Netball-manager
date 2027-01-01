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
    why: "The two seconds after the ball changes sides. Most goals come from a player who moves before the other team has turned round.",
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
    why: "Swapping players with a team-mate when their two attackers cross, so neither defender has to chase through a crowd. It only works if both players call it and both hear it.",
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


/* Derived from her id, so the same every time it is asked: kept by id (the
   match engine asks on every race). */
const HAND_BY_ID = new Map();
function handOf(player) {
  if (!player) return 'R';
  if (player.hand === 'L' || player.hand === 'R') return player.hand;
  if (!player.id) return 'R';
  let h = HAND_BY_ID.get(player.id);
  if (!h) { h = traitHash(player.id, 'hand') < HAND_LEFT_RATE ? 'L' : 'R'; if (HAND_BY_ID.size > 20000) HAND_BY_ID.clear(); HAND_BY_ID.set(player.id, h); }
  return h;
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
     player at or above it executes it, a player one tier below is stretched
     by it and manages it some of the time, and a player two or more below
     flounders and is worse off than if you had left her alone. Instructions
     teach nothing (December 2026): understanding comes from training and
     match experience. The wording of
     each rung is the matching line from UNDERSTANDING[key].tiers, put as
     something you would actually say to her. */

  // Fronting the attacker
  stay_goalside: {
    label: 'Stay goal-side',
    needs: 'denyFront', tier: 2,
    blurb: 'Start ready to defend: between her and the goal, even when we lose the ball. For a slow marker against a quick attacker; she gives up the ball in front.',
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

  // The turnover moment
  go_at_once: {
    label: 'Go the moment we win it',
    needs: 'transition', tier: 3,
    blurb: 'Do your share in defence, then break up the court the moment we win it: a target for the long ball, and her marker dragged back with you. For a quick WA or GA.',
    forPos: ['WA', 'GA'],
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
   the court (show for the ball). */
function briefSuits(key, player, pos, opp = null, ctx = null) {
  const a = (k) => player?.attr?.[k] ?? 10;
  const o = (k) => opp?.attr?.[k] ?? 10;
  const av = (p, ks) => ks.reduce((t, k) => t + (p?.attr?.[k] ?? 10), 0) / ks.length;
  const s = (x) => x / 5;                  // five skill points is a full answer
  switch (key) {
    /* A weak passer: no long ball. */
    case 'take_the_safe_ball': return s(10 - (a('accuracy') + a('feed')) / 2);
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
    /* Against a skilled attacker, whose strong hand matters to her. */
    case 'force_her_weak_side': return opp ? s(Math.max(o('leading'), o('accuracy')) - 13) : 0;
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
   THE MOVES

   What a team can do together beyond its plan. Nobody manages them: the
   squad sessions teach them (career.js, MOVES FROM TRAINING) and the team
   uses the ones it knows in matches by itself (dyslexia log, V21).

   - scope `play`   a short pattern, two to four players, a few seconds.
   - scope `team`   an arrangement the whole side keeps to all match.
   - scope `player` a habit that goes with a bib.

   `teaches` is the understanding a move rests on, and so says which session
   teaches it. `level` puts single movements before patterns made of them.
   What each move does in a match is in chain.js and emulate.js.
   ============================================================ */

const TACTICS = {
  channelling: { id: 'channelling', name: "Channelling", scope: 'team', level: 3, difficulty: 0.9, teaches: 'spacing',
    involves: ['WA', 'GA', 'C', 'GS'] },
  circle_rotation: { id: 'circle_rotation', name: "Circle rotation", scope: 'team', level: 3, difficulty: 1.15, teaches: 'circleWork',
    involves: ['GS', 'GA'] },
  give_and_go: { id: 'give_and_go', name: "Give and go", scope: 'player', level: 2, difficulty: 0.8, teaches: 'leadTiming',
    involves: ['GA', 'WA', 'C', 'WD'], forPos: ['GS', 'GA', 'WA', 'C', 'WD'] },
  roll_off: { id: 'roll_off', name: "Roll off", scope: 'player', level: 1, difficulty: 1.1, teaches: 'circleWork',
    involves: ['GA', 'GS', 'WA'], forPos: ['GS', 'GA', 'WA'] },
  front_cut: { id: 'front_cut', name: "The front cut", scope: 'player', level: 1, difficulty: 1, teaches: 'circleWork',
    involves: ['GS', 'GA'], forPos: ['GS', 'GA'] },
  the_hold: { id: 'the_hold', name: "The hold", scope: 'player', level: 1, difficulty: 1.05, teaches: 'circleWork',
    involves: ['GS', 'GA'], forPos: ['GS', 'GA'] },
  split_line: { id: 'split_line', name: "Split line", scope: 'play', level: 3, difficulty: 0.95, teaches: 'leadTiming',
    involves: ['WA', 'GA', 'C'] },
  overload_double_drive: { id: 'overload_double_drive', name: "Overload / double drive", scope: 'play', level: 3, difficulty: 1.2, teaches: 'leadTiming',
    involves: ['WA', 'GA', 'C'] },
  clear_and_drive: { id: 'clear_and_drive', name: "Clear and drive", scope: 'play', level: 3, difficulty: 0.95, teaches: 'spacing',
    involves: ['GA', 'WA', 'C'] },
  screen_and_free: { id: 'screen_and_free', name: "Screen and free", scope: 'play', level: 2, difficulty: 1.25, teaches: 'circleWork',
    involves: ['GA', 'GS', 'WA'] },
  feed_the_pocket: { id: 'feed_the_pocket', name: "Feeding the pocket", scope: 'play', level: 3, difficulty: 1.05, teaches: 'spacing',
    involves: ['WA', 'GS', 'C'] },
};

const TACTIC_SHARP = 100;


const DEFAULT_TACTICS = {
  attackStyle: 'patient',   // 'fast' | 'patient'
  defenceStyle: 'oneOnOne', // 'oneOnOne' | 'zone' | 'pressureFeed'
};


/* THE GA'S ROLE, on screen "Your shooters": the third part of a team plan,
   how the team uses its GA, and so what is left for its GS
   (the designer's six ways; what each does on court is GA_ROLES in chain.js,
   by the same names). `as` finishes "with their GA as ...".

   It is not drilled. tacticsKey leaves it out on purpose, so changing it is
   no change of plan: it costs no familiarity and no confusion. A plan without
   one plays her as the second shooter. */
const GA_ROLE_CHOICES = {
  secondary: {
    label: 'GS first, GA second', as: 'the second shooter',
    text: 'Your GS has the place under the post and is the main shooter. Your GA goes into the circle early and shoots when the chance is hers.',
    suits: 'Suits a team whose GS is the better shooter and holds better.',
  },
  dual: {
    label: 'Two shooters', as: 'one of two main shooters',
    text: 'Your GS and GA share the place under the post. Each time, it goes to whichever of them can win it: shooting, holding and speed all count.',
    suits: 'Suits two shooters who are each better at something: one shoots better, the other holds better.',
  },
  scorer: {
    label: 'GA first, GS second', as: 'the main shooter',
    text: 'Your GA takes the place under the post. Your GS holds at the top of the circle, ready for the rebound.',
    suits: 'Suits a GA who shoots and holds better than your GS.',
  },
  playmaker: {
    label: 'GA as playmaker', as: 'a playmaker',
    text: 'Your GS has the place under the post. Your GA stays on the circle edge and feeds. She goes in only when your GS already has the ball there.',
    suits: 'Suits a GA who feeds better than your WA.',
  },
  link: {
    label: 'GA as link', as: 'an attacking link',
    text: 'Your GS has the place under the post. Your GA starts close to the centre pass and helps bring the ball up the court. She goes into the circle later.',
    suits: 'Suits a GA who gets free better than your WA.',
  },
  decoy: {
    label: 'GA as decoy', as: 'a decoy',
    text: 'Your GS has the place under the post. Away from the circle, your GA runs away from the ball to take her GD with her. Do not expect to pass to her there.',
    suits: 'Suits a GA who is better at leading than at shooting. A GD who reads the run will not follow.',
  },
};
const gaRoleOf = (t) => (t && GA_ROLE_CHOICES[t.gaRole] ? t.gaRole : 'secondary');

/* WHICH ROLE A COMPUTER'S COACH PICKS, from the seven she is starting with
   ({ GS, GA, WA } as players). Only "is she better than": who shoots, who
   holds the post, who feeds, who gets free. There are no weights or odds in
   it, and none may be fitted: how often each role is used, and the GA's share
   of the shots, follow from the players (the designer, December 2026). */
function coachGaRole({ GS, GA, WA }) {
  if (!GS || !GA || !WA) return 'secondary';
  const by = (a, b, ...skills) => skills.reduce((t, k) => t + a.attr[k] - b.attr[k], 0);
  const shoots = by(GA, GS, 'shooting') > 0, holds = by(GA, GS, 'holding') > 0;
  if (shoots && holds) return 'scorer';
  if (shoots || holds) return 'dual';
  // The GS is the shooter. Does the GA do one of the WA's jobs better than her?
  const feeds = by(GA, WA, 'feed', 'vision'), getsFree = by(GA, WA, 'leading', 'driving');
  if (feeds > 0 && feeds >= getsFree) return 'playmaker';
  if (getsFree > 0) return 'link';
  return GA.attr.leading > GA.attr.shooting ? 'decoy' : 'secondary';
}

/* THE C'S ROLE: where she supports the ball from (what each does on court is
   C_ROLES in chain.js, by the same names). Like the GA's role it is not
   drilled, and a plan without one plays her balanced. `as` finishes "with ...";
   balanced has none, as there is nothing to tell. */
const C_ROLE_CHOICES = {
  attacking: {
    label: 'Attacking', as: 'their C going forward',
    text: 'Your C goes ahead of the ball, up to the circle edge, to feed the shooters.',
    suits: 'Suits a C who feeds better than your WA. She is further up the court when you lose the ball.',
  },
  balanced: {
    label: 'Balanced', as: null,
    text: 'Your C moves up the court with the ball.',
    suits: 'Suits a C who does a bit of everything.',
  },
  holding: {
    label: 'Holding', as: 'their C holding back',
    text: 'Your C stays just behind the ball, ready for a pass back.',
    suits: 'Suits a C who defends better than your WD. She is further back when you lose the ball, but you have one fewer player ahead of it.',
  },
};
const cRoleOf = (t) => (t && C_ROLE_CHOICES[t.cRole] ? t.cRole : 'balanced');

/* Which one a computer's coach picks, from the C, WA and WD she is starting
   with. As with the GA: only "is she better than", and if she is better than
   both, the bigger difference. No weights, and none may be fitted. */
function coachCRole({ C, WA, WD }) {
  if (!C || !WA || !WD) return 'balanced';
  const by = (b, ...skills) => skills.reduce((t, k) => t + C.attr[k] - b.attr[k], 0);
  const feeds = by(WA, 'feed', 'vision'), defends = by(WD, 'marking', 'intercepting');
  if (feeds > 0 && feeds >= defends) return 'attacking';
  return defends > 0 ? 'holding' : 'balanced';
}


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
       no time, and a defence protecting the circle edge strangles it;
     a fast break gets a little past one-on-one markers, runs into a zone
       that holds its shape, and is into the circle before a defence can
       set on its edge.

   So one-on-one is the reliable defence, a zone the specialist against
   speed, and protecting the circle edge the gamble: best against a patient
   side, worst against a quick one. `PLAN_BASE` is each attacking style's own lean:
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
/* The same, for the court (K.GEO, the default since 22 Dec 2026): an adult
   match of about 180 possessions, in which the C is in every move. Measured
   over 240 AI matches, 22 Dec 2026, the same way; again 23 Dec 2026 after
   the zone was rebuilt (a zone concedes the ball round the side, and the C
   takes it: her mean day rose from 35.0). */
const BIB_DAY_COURT = {
  GS: { mean: 18.83, sd: 5.71 }, GA: { mean: 27.02, sd: 13.3 }, WA: { mean: 18.68, sd: 10.91 },
  C: { mean: 39.57, sd: 17.66 }, WD: { mean: 12.58, sd: 8.08 }, GD: { mean: 11.9, sd: 7.07 },
  GK: { mean: 14.44, sd: 7.03 },
};
const BIB_DAY_ALL = Object.values(BIB_DAY).reduce((t, b) => t + b.mean, 0) / 7;
const PPOM_RAW_SHARE = 0.3;
/* `positions` is { bib: quarters }: a girl who moved is judged against the
   bibs she wore, in proportion. A girl who played a quarter or two counts
   for less, as she was seen for less. `court` is a match played on the
   court engine. */
function playersPlayerScore(st, quarters, positions, engine, court = false) {
  const day = engine === 'chain' ? (court ? BIB_DAY_COURT : BIB_DAY_CHAIN) : BIB_DAY;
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
   simulation, the emulation and the career layer, which reports a brief
   beyond her on these three names (instructionNews in career.js):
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
  GA_ROLE_CHOICES,
  coachGaRole,
  gaRoleOf,
  C_ROLE_CHOICES,
  coachCRole,
  cRoleOf,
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
