/* ============================================================
   NETBALL MANAGER — CAREER
   Training, selection, the week, the season, the manager's game.

   Split from a single engine.js at step 12. The three files concatenate back
   into one, in the order content, match, career, and tools/bundle.mjs does
   exactly that for the browser build. tests/concat.mjs proves the two forms
   agree. Nothing here was rewritten: units were moved whole, in their original
   relative order, and the pinned fingerprint is the acceptance test.
   ============================================================ */

import { logEntry } from './notebook.js';
import {
  DEFAULT_TACTICS, INSTRUCTIONS, POS_KEY_ATTRS, POS_ORDER, TACTICS,
  TACTIC_SHARP, UNDERSTANDING, UNDERSTANDING_KEYS, clamp, familiarityOf,
  handOf, isAvailable, log, mulberry32, positionRating, snapshot, tacticsKey,
  tierFactor, traitHash, coachQuality, planFamiliarities, planHabit, planFit,
  suitability, BIB_SEED_QUARTERS, addBibQuarters, preferredPos, bibQuartersOf, bibEffort,
  workloadAcross, staminaDrain, RESULT_FEELING, competitivenessOf, sessionAppetite, bestMateOf, attitudeToBibs, isAllRounder,
  playersPlayerScore,
} from './content.js';

import {
  AWAY_POST, CIRCLE_R, COURT_W, HOME_POST, OPPOSITE, POSITIONS, TACTIC_KEYS,
  TICK, baseTarget, createMatch, dist, inOwnAttackCircle, legalRange,
  setPlayReceiver, setPlayTarget
} from './match.js';


/* ---------- (c) Lapses: failures of attention and discipline ---------- */
const LAPSES = {
  loses_mark:   { label: 'Loses her mark', cat: 'attention',  hint: 'Lets the attacker she is marking slide away from her.' },
  slow_recover: { label: 'Slow to recover', cat: 'discipline', hint: 'Does not hurry back to a useful position after losing the ball.' },
  ball_watch:   { label: 'Ball-watches', cat: 'attention',  hint: 'Tracks the ball and forgets her player.' },
  no_clear:     { label: "Doesn't clear", cat: 'discipline', hint: 'Stands still after passing, clogging the space.' },
  ball_lead:    { label: 'Leads to the ball', cat: 'decision',  hint: 'Runs at the passer instead of into open court.' },
  rush_shot:    { label: 'Rushes the shot', cat: 'composure', hint: 'Releases before setting her feet.' },
  drifts:       { label: 'Drifts out of position', cat: 'discipline', hint: 'Wanders out of her area and loses shape.' },
  panics:       { label: 'Panics on the count', cat: 'composure', hint: 'Throws the first available pass under pressure.' },
  flat_pass:    { label: 'Throws into traffic', cat: 'decision',  hint: 'Picks the risky lane instead of the safe reset.' },
  fades_late:   { label: 'Fades in the last quarter', cat: 'discipline', hint: 'Stamina goes and the marking loosens.' },
  stops_watching: { label: 'Stops on the whistle', cat: 'attention', hint: 'Switches off at the edges of play and reacts late.' },
};

const LAPSE_KEYS = Object.keys(LAPSES);


// Kept so older code paths still read correctly
const WEAKNESSES = LAPSES;

const WEAKNESS_KEYS = LAPSE_KEYS;


/* ---------- (a) Skills ---------- */
/* ---------- What each attribute actually means ----------
   Written to teach the game, not just define a number. Each says what
   the skill is, why it matters, and which positions lean on it.      */
const SKILL_INFO = {
  leading: {
    label: 'Leading',
    short: 'Getting free for a pass',
    text: 'Running away from her defender so a team-mate can pass to her. A good lead is quick and straight. It goes into empty space, not towards the ball.',
    matters: 'Without leads there is nobody to pass to. The player with the ball has only three seconds to pass it.',
    key: ['GA', 'WA', 'C'],
  },
  holding: {
    label: 'Holding',
    short: 'Keeping her spot when pushed',
    text: 'Staying where she is when a defender leans on her, mostly in the circle. It takes strength and balance, not speed.',
    matters: 'A shooter who can keep her spot near the post gets much easier shots.',
    key: ['GS', 'GA'],
  },
  driving: {
    label: 'Driving',
    short: 'A fast start',
    text: 'How fast she gets going. A drive is a hard, fast run to meet a pass, often with a defender close by.',
    matters: 'It beats a defender who is a little slow to react. It also makes a risky pass safe.',
    key: ['WA', 'C', 'WD'],
  },
  accuracy: {
    label: 'Accuracy',
    short: 'Passing to the right spot',
    text: 'Putting the ball where a team-mate can catch it easily: in front of her, away from the defender, at a good height.',
    matters: 'At this age, most lost balls come from bad passes, not clever interceptions.',
    key: ['C', 'WA', 'WD'],
  },
  vision: {
    label: 'Vision',
    short: 'Seeing the best pass',
    text: 'Noticing who is free, and how much space they have, before she passes. It also means passing ahead of a team-mate who is running.',
    matters: 'A player with vision passes to where a team-mate is going, not where she was.',
    key: ['C', 'WA'],
  },
  feed: {
    label: 'Feeding',
    short: 'Passing into the circle',
    text: 'Getting the ball to a shooter in the circle when defenders are all around her. Timing and angle matter more than power.',
    matters: 'The feed is the hardest pass in netball. It is also the pass that makes goals.',
    key: ['WA', 'GA', 'C'],
  },
  marking: {
    label: 'Marking',
    short: 'Staying with her player',
    text: 'Staying close to one opponent without breaking the rules. She keeps about a metre away, between her player and the goal, and stays balanced.',
    matters: 'If her player is well marked, nobody can pass to her, so the ball has to go somewhere else.',
    key: ['GK', 'GD', 'WD'],
  },
  intercepting: {
    label: 'Intercepting',
    short: 'Reading the pass and taking it',
    text: 'Knowing when to leave her player and go for the ball. Timing is everything. Too early and she is beaten. Too late and she gives away a penalty.',
    matters: 'An interception is the quickest way to turn defence into attack.',
    key: ['GD', 'WD', 'GK'],
  },
  rebounding: {
    label: 'Rebounding',
    short: 'Catching a missed shot',
    text: 'Getting to the ball when a shot bounces off the ring. Being in the right place at the right time often beats being tall.',
    matters: 'Young players miss a lot of shots, so rebounds decide who gets the ball next.',
    key: ['GK', 'GD', 'GS'],
  },
  speed: {
    label: 'Speed',
    short: 'How fast she runs',
    text: 'How fast she runs across the court, and how quickly she gets back after she has been beaten.',
    matters: 'Useful everywhere, but most of all in the middle of the court, where the runs are longest.',
    key: ['C', 'WA', 'WD'],
  },
  stamina: {
    label: 'Stamina',
    short: 'Lasting four quarters',
    text: 'How well she keeps going as the match goes on. Tired players mark loosely and pass badly.',
    matters: 'Many matches are won in the last quarter by the side that can still run.',
    key: ['C', 'WA', 'WD'],
  },
  shooting: {
    label: 'Shooting',
    short: 'Scoring goals',
    text: 'Her technique and nerve when she shoots. Distance matters a lot: a shot from under the post is much easier than one from the edge of the circle.',
    matters: 'Only the GS and GA may shoot, so the whole team works to get the ball to one of them.',
    key: ['GS', 'GA'],
  },
};


/* Position descriptions: where she may go and what she is for. */
const POSITION_INFO = {
  GS: { text: 'Goal Shooter. Stays near the goal she attacks. Her job is to get free near the post and score.',
        area: 'The attacking third and its circle only. She may shoot.' },
  GA: { text: 'Goal Attack. The other shooter. She also passes into the circle, and works between the circle and the centre third.',
        area: 'The attacking and centre thirds, including the circle. She may shoot.' },
  WA: { text: 'Wing Attack. Gets the ball in the centre third and passes it to the shooters in the circle.',
        area: 'The attacking and centre thirds, but not the circle.' },
  C:  { text: 'Centre. Links the defence to the attack and takes the centre pass. She has more to do than anyone.',
        area: 'Everywhere except the two circles.' },
  WD: { text: 'Wing Defence. Marks the other side\'s Wing Attack and tries to stop her passing into the circle.',
        area: 'The defending and centre thirds, but not the circle.' },
  GD: { text: 'Goal Defence. Marks the other side\'s Goal Attack. She defends the circle and starts attacks by intercepting.',
        area: 'The defending and centre thirds, including the circle.' },
  GK: { text: 'Goal Keeper. The last defender. She marks the Goal Shooter, defends shots and catches rebounds.',
        area: 'The defending third and its circle only.' },
};


/* Shooting is the skill that wins matches, so it has a group of its own,
   shown first, instead of sitting at the end of Physical. Rebounding stays in
   Defending: it matters at both ends, but most to the defenders. */
const SKILL_GROUPS = [
  { label: 'Scoring', keys: ['shooting'] },
  { label: 'Attacking', keys: ['leading', 'holding', 'driving'] },
  { label: 'Passing', keys: ['accuracy', 'vision', 'feed'] },
  { label: 'Defending', keys: ['marking', 'intercepting', 'rebounding'] },
  { label: 'Physical', keys: ['speed', 'stamina'] },
];


/* The career RNG has to survive a save. mulberry32 hides its seed in a
   closure, so this variant keeps it readable: without it, reloading would
   rewind the random stream and replay exactly the same injuries. */
function makeSeededRng(seed) {
  let a = seed | 0;
  const fn = function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  fn.state = () => a;
  return fn;
}

const FIRST_NAMES = [
  'Aaliyah', 'Aanya', 'Aaradhya', 'Aarni', 'Abigail', 'Ada', 'Aimee', 'Aisha', 'Aisling', 'Alex',
  'Alice', 'Alyssa', 'Amara', 'Amaya', 'Amber', 'Amelia', 'Amelie', 'Amina', 'Amira', 'Amy',
  'Ananya', 'Anaya', 'Anaya-Rose', 'Anika', 'Anna', 'Annabell', 'Annabelle', 'Aoife', 'Aria', 'Arianwen',
  'Ava', 'Ayda', 'Ayla', 'Beatrix', 'Bella', 'Beth', 'Bethan', 'Bhavna', 'Bonnie', 'Bria',
  'Brooke', 'Carys', 'Catherine', 'Cerys', 'Charley', 'Charlotte', 'Chloe', 'Ciara', 'Clara', 'Cleo',
  'Daisy', 'Darcie', 'Darcey', 'Darcy', 'Deepika', 'Delilah', 'Devi', 'Diya', 'Eleanor', 'Elena',
  'Eliana', 'Eliza', 'Elizabeth', 'Ella', 'Ellie', 'Elodie', 'Eloise', 'Elsie', 'Eman', 'Emelia',
  'Emilia', 'Emily', 'Emma', 'Erin', 'Esme', 'Evelyn', 'Evie', 'Faith', 'Farah', 'Fatima',
  'Felicity', 'Fern', 'Finley', 'Fionnuala', 'Florence', 'Francesca', 'Freya', 'Georgia', 'Gia', 'Grace',
  'Gracie', 'Halima', 'Hallie', 'Hana', 'Hannah', 'Harley', 'Harper', 'Harriet', 'Hazel', 'Heidi',
  'Hiba', 'Hollie', 'Holly', 'Hope', 'Ishani', 'Iman', 'Imogen', 'Inaya', 'Indie', 'Ira',
  'Iris', 'Isha', 'Isabella', 'Isabelle', 'Isla', 'Ivy', 'Jasmine', 'Jaya', 'Jessica', 'Jodie',
  'Julia', 'Kate', 'Katie', 'Kavya', 'Khadija', 'Kira', 'Kiran', 'Laoise', 'Lara', 'Laura',
  'Lauren', 'Layla', 'Leah', 'Lena', 'Leona', 'Lexi', 'Lilah', 'Lilly', 'Lily', 'Lina',
  'Lois', 'Lola', 'Lottie', 'Lucia', 'Lucy', 'Lydia', 'Mabella', 'Maddi', 'Maddie', 'Madeline',
  'Madison', 'Mahnoor', 'Maisie', 'Malia', 'Manha', 'Margot', 'Mariam', 'Martha', 'Maryam', 'Matilda',
  'Maya', 'Meera', 'Megan', 'Mei', 'Mia', 'Mila', 'Mina', 'Molly', 'Morgan', 'Mya',
  'Myra', 'Nadia', 'Nia', 'Niamh', 'Nicole', 'Noa', 'Noor', 'Nora', 'Olive', 'Olivia',
  'Orla', 'Paige', 'Pari', 'Penelope', 'Phoebe', 'Piper', 'Pippa', 'Pooja', 'Poppy', 'Priya',
  'Rachel', 'Rhea', 'Riya', 'Rosa', 'Rosalie', 'Rose', 'Rosie', 'Ruby', 'Rukhsar', 'Sadie',
  'Saanvi', 'Safiyyah', 'Salma', 'Samantha', 'Sana', 'Sara', 'Sarah', 'Scarlett', 'Sienna', 'Skye',
  'Sofia', 'Sophia', 'Sophie', 'Summer', 'Sura', 'Tess', 'Tia', 'Tilly', 'Uma', 'Vicky',
  'Violet', 'Willow', 'Yasmin', 'Yusra', 'Zahra', 'Zainab', 'Zara', 'Zoe', 'Zoya'
];

const LAST_NAMES = [
  'Adams', 'Ainsworth', 'Alldridge', 'Allen', 'Allport', 'Anderson', 'Appleton', 'Ashcroft', 'Ashton', 'Atkinson',
  'Bailey', 'Baker', 'Ball', 'Barker', 'Barlow', 'Barnes', 'Barrett', 'Barton', 'Batty', 'Baxter',
  'Beckett', 'Bell', 'Bennett', 'Blease', 'Bolton', 'Booth', 'Bowen', 'Bradshaw', 'Bramley', 'Bridge',
  'Broadbent', 'Brooks', 'Brown', 'Buckley', 'Bullock', 'Burgess', 'Burnley', 'Burrows', 'Butler', 'Calder',
  'Callaghan', 'Campbell', 'Carter', 'Chadwick', 'Chambers', 'Chapman', 'Charnock', 'Clare', 'Clark', 'Clarke',
  'Clegg', 'Coates', 'Cole', 'Coleman', 'Collins', 'Cook', 'Cooper', 'Corbett', 'Cousins', 'Cox',
  'Crabtree', 'Cross', 'Cunliffe', 'Dale', 'Davenport', 'Davidson', 'Davies', 'Dawson', 'Dean', 'Denton',
  'Dixon', 'Dodson', 'Doyle', 'Drake', 'Dugdale', 'Dutton', 'Dyson', 'Eaton', 'Eccles', 'Edwards',
  'Elliott', 'Ellis', 'Ellery', 'Entwistle', 'Evans', 'Fairclough', 'Farnworth', 'Faulkner', 'Fenwick', 'Fielding',
  'Finch', 'Fletcher', 'Ford', 'Foster', 'Fowler', 'Fox', 'Gale', 'Gardner', 'Garner', 'Garside',
  'Gibson', 'Glover', 'Goddard', 'Goodwin', 'Gould', 'Graham', 'Grant', 'Graves', 'Gray', 'Green',
  'Greenwood', 'Gregory', 'Griffin', 'Griffiths', 'Grimshaw', 'Halliwell', 'Hall', 'Hamer', 'Hammond', 'Hancock',
  'Hardman', 'Hardy', 'Hargreaves', 'Harrington', 'Harris', 'Harrison', 'Hart', 'Hartley', 'Harvey', 'Haslam',
  'Hatton', 'Haworth', 'Hayes', 'Hayward', 'Heap', 'Heath', 'Henshaw', 'Hepworth', 'Hewitt', 'Heywood',
  'Hicks', 'Higginbottom', 'Higson', 'Hill', 'Hilton', 'Hobson', 'Hodgson', 'Holden', 'Holgate', 'Holland',
  'Hollingworth', 'Hollis', 'Holmes', 'Holt', 'Hooper', 'Hopkins', 'Horrocks', 'Houghton', 'Howard', 'Howarth',
  'Howe', 'Howell', 'Hudson', 'Hughes', 'Humphreys', 'Hunt', 'Hunter', 'Hurst', 'Hutchinson', 'Hyde',
  'Ince', 'Ingham', 'Ivory', 'Jackson', 'Jacques', 'James', 'Jarrow', 'Jarvis', 'Jenkinson', 'Jennings',
  'Johnson', 'Jones', 'Jowett', 'Kaye', 'Keeley', 'Kelly', 'Kemp', 'Kendall', 'Kennedy', 'Kenyon',
  'Kershaw', 'King', 'Kirk', 'Knight', 'Knowles', 'Lancaster', 'Lane', 'Larkin', 'Latham', 'Law',
  'Lawrence', 'Lawton', 'Leach', 'Lee', 'Leech', 'Lees', 'Leigh', 'Lewis', 'Lightfoot', 'Lister',
  'Little', 'Lloyd', 'Lockwood', 'Lomax', 'Long', 'Longbottom', 'Lowe', 'Loynd', 'Lucas', 'Lund',
  'Lycett', 'Lynch', 'Lyons', 'Macdonald', 'Mackenzie', 'Makin', 'Mallen', 'Mallinson', 'Mann', 'Manning',
  'Marsden', 'Marsh', 'Marshall', 'Martin', 'Mason', 'Mather', 'Matthews', 'Mawdsley', 'May', 'Mccarthy',
  'Mccole', 'Mcdonald', 'Mcfarlane', 'Mcgrath', 'Mckenzie', 'Mclean', 'Mcmillan', 'Meadowcroft', 'Mellor', 'Mercer',
  'Merrow', 'Metcalfe', 'Middleton', 'Miles', 'Miller', 'Mills', 'Milne', 'Mitchell', 'Molyneux', 'Moore',
  'Morgan', 'Morley', 'Morris', 'Morton', 'Moseley', 'Moss', 'Mottram', 'Mullen', 'Mullins', 'Murphy',
  'Murray', 'Myers', 'Nadin', 'Naylor', 'Needham', 'Nelson', 'Nesbit', 'Neville', 'Newby', 'Newman',
  'Newton', 'Nicholls', 'Nicholson', 'Noble', 'Nolan', 'Norman', 'Norris', 'Nuttall', 'Ockley',
  'Ogden', 'Oldham', 'Oliver', 'Ormerod', 'Owen', 'Page', 'Palmer', 'Park', 'Parker',
  'Parkinson', 'Parry', 'Parsons', 'Partington', 'Patel', 'Paterson', 'Patterson', 'Payne', 'Peacock', 'Pearce',
  'Pearson', 'Pendlebury', 'Pennington', 'Perkins', 'Perry', 'Peters', 'Phillips', 'Pickering', 'Pickles', 'Pilkington',
  'Pinder', 'Platt', 'Pollard', 'Poole', 'Porter', 'Potter', 'Potts', 'Powell', 'Prescott', 'Preston',
  'Price', 'Priestley', 'Prince', 'Pryor', 'Quayle', 'Radcliffe', 'Ramsden', 'Rathbone', 'Ratcliffe', 'Rawlinson',
  'Rayner', 'Read', 'Redfern', 'Redford', 'Reed', 'Reid', 'Rhodes', 'Richards', 'Richardson', 'Richmond',
  'Rider', 'Ridgway', 'Rigby', 'Riley', 'Rimmer', 'Ritchie', 'Roberts', 'Robertson', 'Robinson', 'Robson',
  'Rogers', 'Roebuck', 'Rostron', 'Rothwell', 'Rowbottom', 'Rowe', 'Rowland', 'Royle', 'Rudge', 'Russell',
  'Rutter', 'Ryan', 'Ryder', 'Salter', 'Sanders', 'Sanderson', 'Savage', 'Schofield', 'Scott', 'Seddon',
  'Senior', 'Sewell', 'Sharples', 'Sharpe', 'Shaw', 'Shepherd', 'Sheppard', 'Sherratt', 'Shorrock', 'Simm',
  'Simmons', 'Simpson', 'Sinclair', 'Skinner', 'Slater', 'Smalley', 'Smart', 'Smith', 'Southworth', 'Speakman',
  'Spencer', 'Stanmore', 'Stead', 'Steel', 'Steele', 'Stephens', 'Stephenson', 'Stevens', 'Stevenson', 'Stewart',
  'Stock', 'Stone', 'Stott', 'Stringer', 'Stubbs', 'Summers', 'Sutcliffe', 'Sutton', 'Swain', 'Swarbrick',
  'Sykes', 'Talbot', 'Tate', 'Taylor', 'Thomas', 'Thompson', 'Thornley', 'Thorne', 'Thornton', 'Thorp',
  'Thorpe', 'Tidswell', 'Tinker', 'Todd', 'Tomlinson', 'Towers', 'Townsend', 'Tunstall', 'Turner', 'Twigg',
  'Tyson', 'Unsworth', 'Varley', 'Vickers', 'Waddell', 'Wade', 'Wainwright', 'Walker', 'Wall', 'Wallace',
  'Walmsley', 'Walsh', 'Walters', 'Walton', 'Warburton', 'Ward', 'Wardle', 'Wareing', 'Warhurst', 'Warne',
  'Warner', 'Warren', 'Waterhouse', 'Watkins', 'Watson', 'Watts', 'Webb', 'Webster', 'Welch', 'Wells',
  'West', 'Westwood', 'Whalley', 'Wharton', 'Wheatley', 'Wheeler', 'Whittaker', 'Whittingham', 'Whittle', 'Wilcock',
  'Wilkins', 'Wilkinson', 'Willett', 'Williams', 'Williamson', 'Willis', 'Wilmott', 'Wilson', 'Winstanley', 'Winter',
  'Wise', 'Withers', 'Wolfenden', 'Wood', 'Woodcock', 'Woodhead', 'Woodward', 'Woolley', 'Worsley', 'Worthington',
  'Wray', 'Wright', 'Wrigley', 'Wyatt', 'Yates', 'Young'
];

/* ============================================================
   HIDDEN ATTRIBUTES

   None of this is shown in the interface. A coach infers it by
   watching: who kicks on, who stalls, who turns up, who shrinks.
   ============================================================ */

/* --- (1) Potential: the ceiling she could reach ---
   Held per-attribute so a player can have a world-class shooting
   ceiling and an ordinary defensive one. Current ability tells you
   almost nothing about this.                                        */
function rollPotential(rng, attr, strength) {
  const pot = {};
  // One archetype per player, decided once
  const roll = rng();
  let shape;
  if (roll < 0.10) shape = 'late';        // low base, very high ceiling
  else if (roll < 0.22) shape = 'early';  // good now, low ceiling
  else if (roll < 0.32) shape = 'steep';  // high ceiling across the board
  else shape = 'normal';

  for (const [k, v] of Object.entries(attr)) {
    let headroom;
    if (shape === 'late')       headroom = 6 + rng() * 9;
    else if (shape === 'early') headroom = 0.5 + rng() * 2.5;
    else if (shape === 'steep') headroom = 4 + rng() * 7;
    else                        headroom = 2 + rng() * 5;
    // A little per-attribute variation on top of the archetype
    headroom += (rng() - 0.5) * 2.5;
    pot[k] = clamp(Math.round(v + headroom), v, 20);
  }
  return { shape, byAttr: pot };
}


/* --- (2) Learning curve: how fast she converts work into progress ---
   `rate` is a flat multiplier. `curve` changes its shape: some
   players learn quickest early and taper, others are slow to start
   and accelerate once things click.                                 */
function rollLearning(rng, shape) {
  const curveRoll = rng();
  let curve;
  if (shape === 'late' || curveRoll < 0.25) curve = 'accelerating';
  else if (shape === 'early' || curveRoll < 0.5) curve = 'front-loaded';
  else curve = 'steady';
  return {
    curve,
    rate: 0.55 + rng() * 0.95,        // 0.55 – 1.50
    // Some girls take to a new position readily; others are wedded to one bib
    versatility: 0.25 + rng() * 0.75, // 0.25 – 1.00
  };
}


/* --- (3) Application: attitude to training and reliability ---
   `training` scales what she gets from a session. `reliability`
   drives whether she turns up on match day at all.                  */
function rollApplication(rng) {
  const t = rng();
  let ethic;
  if (t < 0.15) ethic = 'dedicated';
  else if (t < 0.30) ethic = 'distracted';
  else ethic = 'ordinary';

  return {
    ethic,
    training: ethic === 'dedicated' ? 1.25 + rng() * 0.35
            : ethic === 'distracted' ? 0.45 + rng() * 0.3
            : 0.8 + rng() * 0.4,
    // Lower means more likely to be unavailable for non-injury reasons
    reliability: ethic === 'distracted' ? 0.55 + rng() * 0.2
               : ethic === 'dedicated' ? 0.93 + rng() * 0.07
               : 0.82 + rng() * 0.13,
  };
}


/* --- (4) Temperament: how she plays when the match turns ---
   These fire during matches and change her effective ability.       */
const TEMPERAMENTS = {
  battler: {
    label: 'Battler',
    note: 'Plays above herself when the team is behind.',
  },
  frontrunner: {
    label: 'Front-runner',
    note: 'Excellent when on top, fades when the game gets hard.',
  },
  leader: {
    label: 'Leader',
    note: 'Lifts the players around her, particularly when it is tight.',
  },
  steady: {
    label: 'Steady',
    note: 'Much the same whatever the score.',
  },
  nervy: {
    label: 'Nervy',
    note: 'Struggles in close games, fine in a comfortable one.',
  },
  bigGame: {
    label: 'Big-game player',
    note: 'Raises her level against the better sides.',
  },
};

const TEMPERAMENT_KEYS = Object.keys(TEMPERAMENTS);


function rollTemperament(rng) {
  const r = rng();
  if (r < 0.14) return 'battler';
  if (r < 0.26) return 'frontrunner';
  if (r < 0.36) return 'leader';
  if (r < 0.48) return 'nervy';
  if (r < 0.58) return 'bigGame';
  return 'steady';
}


/* A deterministic 0..1 for one named key off one seed value.

   The point is independence: keyRoll(s, 'spacing') must not change when
   'transition' is added to the table, and neither may the position of the main
   rng stream. Cheap string hash, then a single mulberry32 step. */
function keyRoll(seed, key) {
  let h = Math.imul(Math.floor(seed * 0xffffffff) >>> 0, 0x9e3779b1) >>> 0;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 0x01000193) >>> 0;
  return mulberry32(h)();
}


/* Chance, per off-position bib, that it is a hidden gem. Tuned so about one
   girl in ten has a bib that suits her better than her own. */
const APTITUDE_GEM_RATE = 0.024;

function makePlayer(rng, pos, strength, idx) {
  const base = strength; // 0-20 centre of gravity
  // Spread of 3 (not 4) keeps individual rolls closer to team strength, so a
  // "weak" team does not accidentally field a shooting-16 star or a shooting-5 GS.
  const r = (spread = 3) => Math.max(1, Math.min(20, Math.round(base + (rng() - 0.5) * spread * 2)));

  // Height: U13 girls, roughly 145-172cm, shooters/keepers taller
  const tallPos = ['GS', 'GK', 'GD', 'GA'].includes(pos);
  const heightCm = Math.round(150 + rng() * 16 + (tallPos ? 6 : 0));

  // (c) Lapses — weaker players carry more of them
  const nLapse = strength < 10 ? 2 + Math.floor(rng() * 2) : 1 + Math.floor(rng() * 2);
  const pool = [...LAPSE_KEYS].sort(() => rng() - 0.5);
  const lapses = pool.slice(0, nLapse);

  /* (b) Understanding — tiers 0-3, weighted by team strength and relevance.

     Each key draws from its OWN stream, derived from one shared draw and the
     key's name, rather than taking a value off the main sequence. That is what
     stops adding a concept from regenerating the league: a loop that consumes
     one rng() per key means a seventh key shifts every number after it, so
     every girl in every saved career gets a different name, height and set of
     traits. Adding ballChoice and transition did exactly that and cost a
     season. Hashing per key means a ninth, tenth or twentieth concept changes
     nothing about any existing player except that she now has a tier in the
     new thing too. */
  const uSeed = rng();
  const understanding = {};
  for (const key of UNDERSTANDING_KEYS) {
    const spec = UNDERSTANDING[key];
    const relevant =
      (spec.side === 'attack' && ['GS', 'GA', 'WA', 'C'].includes(pos)) ||
      (spec.side === 'defence' && ['GK', 'GD', 'WD', 'C'].includes(pos));
    // Base expectation rises with team strength; relevant areas are better known.
    // Deliberately compressed: understanding should tilt matches, not decide them.
    const expect = 0.9 + (strength / 20) * 1.5 + (relevant ? 0.4 : -0.15);
    const roll = expect + (keyRoll(uSeed, key) - 0.5) * 1.4;
    understanding[key] = clamp(Math.round(roll), 0, 3);
  }

  const attr = {
    leading: r(), holding: r(), driving: r(),
    accuracy: r(), vision: r(), feed: r(),
    marking: r(), intercepting: r(), rebounding: r(),
    speed: r(), stamina: r(), shooting: r(),
  };

  // A "late developer" should look ordinary now, or the ceiling gives her away
  const potential = rollPotential(rng, attr, strength);
  if (potential.shape === 'late') {
    for (const k of Object.keys(attr)) {
      attr[k] = Math.max(1, attr[k] - Math.round(1 + rng() * 3));
    }
  }

  const learning = rollLearning(rng, potential.shape);
  const application = rollApplication(rng);

  /* Aptitude for each position, independent of current ability. The bib she
     has always worn is usually the one that suits her (1.05–1.15). Elsewhere
     she sits at 0.50–1.00, higher the more versatile she is. About one girl in
     ten has a hidden gem: another bib that suits her better, for a manager to
     discover. (It used to be more than half the squad, so the screen's Prefers
     and her real best bib disagreed for most girls.) The draws per bib are
     unchanged, so everything rolled after this comes out the same. */
  const aptitude = {};
  for (const p of POS_ORDER) {
    if (p === pos) {
      aptitude[p] = 1.05 + rng() * 0.10;
    } else {
      const floor = 0.50 + learning.versatility * 0.30;   // 0.575 – 0.80
      const base = floor + rng() * 0.20;
      const gem = rng() < APTITUDE_GEM_RATE ? 0.40 : 0;
      aptitude[p] = clamp(base + gem, 0.4, 1.25);
    }
  }

  return {
    id: `${pos}-${idx}-${Math.floor(rng() * 1e6)}`,
    name: `${FIRST_NAMES[Math.floor(rng() * FIRST_NAMES.length)]} ${LAST_NAMES[Math.floor(rng() * LAST_NAMES.length)]}`,
    pos,
    // Quarters played in each bib; she arrives with years in her own.
    bibQuarters: { [pos]: BIB_SEED_QUARTERS },
    heightCm,
    age: 12,
    lapses,
    weaknesses: lapses,   // alias used by the engine
    understanding,
    attr,
    // Everything below is hidden from the manager
    hidden: {
      potential,
      learning,
      application,
      aptitude,
      growth: rollGrowth(rng),
      temperament: rollTemperament(rng),
      // Understanding ceilings: not everyone can reach tier 3 in everything
      tierCap: (() => {
        // Same rule as above: one draw, then a stream per key.
        const capSeed = rng();
        const caps = {};
        for (const k of UNDERSTANDING_KEYS) {
          const h = keyRoll(capSeed, k);
          const head = potential.shape === 'early' ? h * 1.2
                     : potential.shape === 'late' ? 1.5 + h * 1.5
                     : 0.8 + h * 1.6;
          caps[k] = clamp(Math.round((understanding[k] ?? 0) + head), understanding[k] ?? 0, 3);
        }
        return caps;
      })(),
    },
  };
}



function makeTeam(seed, name, strength, colour) {
  const rng = mulberry32(seed);
  // U13 squads are twelve: seven on court, five off. Enough for rotation,
  // knocks, holidays and suspensions without leaving you short.
  const roster = [...POS_ORDER, 'GA', 'WD', 'GD', 'C', 'WA'];
  const taken = new Set();
  const players = roster.map((p, i) => {
    let pl = makePlayer(rng, p, strength, i);
    let guard = 0;
    while (taken.has(pl.name) && guard < 40) { pl = makePlayer(rng, p, strength, i); guard++; }
    if (taken.has(pl.name)) pl.name = `${pl.name} ${String.fromCharCode(65 + i)}`;
    taken.add(pl.name);
    return pl;
  });
  return { name, colour, players };
}


/* ============================================================
   AVAILABILITY

   Nothing serious: knocks that cost a match or two, a suspension
   for repeated infringing, holidays, and accumulated fatigue.
   ============================================================ */

const KNOCKS = [
  'bruised big toe', 'rolled ankle', 'jarred wrist', 'sore knee',
  'stubbed finger', 'tight hamstring', 'bumped elbow', 'stiff neck',
  'grazed shin', 'sore heel',
];


const ABSENCE_REASONS = {
  knock:      { label: 'Knock', colour: '#D08A7A' },
  suspended:  { label: 'Suspended', colour: '#C9A34E' },
  holiday:    { label: 'Away', colour: '#8FA8C4' },
  rested:     { label: 'Needs a rest', colour: '#9A8B6E' },
  // Missing this week for one of life's reasons (av.excuse says which). It had
  // no entry, so an absent girl showed no label and simply could not be picked.
  absent:     { label: 'Absent', colour: '#A89A7C' },
};


// Fresh availability record for a player
function newAvailability() {
  return { status: 'fit', reason: null, matchesOut: 0, condition: 100 };
}


// Roll for absences between matches
/* ---------- Match-day absences ----------
   Three flavours of excuse. Which one a player is likely to produce
   depends on her hidden work ethic: anyone can get an arm stuck in a
   Pringles tube, but only a certain sort of player holds a funeral for a
   bumblebee on a Saturday morning. Over a season the pattern becomes
   readable, which is how a manager works out who she can count on.     */
const ABSENCE_EXCUSES = {
  genuine: [
    'got her arm stuck inside a Pringles tube and the fire brigade had to be called',
    'accidentally locked herself in the garden shed while looking for a spare netball',
    'swallowed a whistle during training and is whistling every time she breathes in',
    'fell asleep on her arm and has made it completely numb for 24 hours',
    'accidentally glued her own fingers together while making a poster for the team',
  ],
  drama: [
    'has declared a national emergency because her favourite hair scrunchie went through the wash',
    'is mourning the tragic loss of her 400-day Snapchat streak',
    'cracked her phone screen and is too emotionally compromised to travel to the court',
    'is on strike after her mum brought the wrong brand of fruit juice to the match',
    'tried an experimental home hair dye that has turned her fringe highlighter green',
  ],
  absurd: [
    'claims she is currently trapped under an overly heavy duvet',
    'is holding a formal funeral service in her garden for a bumblebee',
    'has got her head stuck between the bars of her staircase banister',
    'lost her left shoe on Wednesday and refuses to play with asymmetrical footwear',
    'is on a mission to find a lost salt shaker she dropped in 2022',
  ],
  /* Life getting in the way. Anybody, however keen, misses the odd match for
     these, and they say nothing about how much she wants to play: they are
     rolled for every girl alike (LIFE_ABSENCE_CHANCE), not from her
     reliability, and the scouting notes do not hold them against her. */
  life: [
    'has a stomach bug and has been told in no uncertain terms to stay at home',
    'has tonsillitis and a doctor\u2019s note to prove it',
    'has caught the bug that is going round school and is tucked up on the sofa',
    'is running a temperature and her mum has said no, and meant it',
    'is at her cousin\u2019s wedding, in a dress she describes as "a lot of tulle"',
    'is at her grandma\u2019s eightieth birthday, which has been in the diary since March',
    'has a family christening and has been told netball can wait one week',
    'is at a family funeral. The team have sent a card',
    'is away at her sister\u2019s gymnastics competition, holding the banner',
    'is at a family reunion two hundred miles away and sends her love',
    'is helping the family move house and is somewhere under a pile of boxes',
    'has a music exam that was booked months ago and cannot be moved',
    'is on a school trip her mum paid for back in September',
    'is visiting her grandad, who is on the mend and asked after the team',
  ],
};


const ABSENCE_CATEGORY_LABEL = {
  genuine: 'These things happen',
  drama:   'A crisis, apparently',
  absurd:  'Make of it what you will',
  life:    'Can\u2019t be helped',
};


/* MATCH-DAY ABSENCES: HOW OFTEN.
   Two separate rolls each week for every fit girl:
   - LIFE_ABSENCE_CHANCE: family and illness. The same for everybody, so even
     the keenest girl misses about one match in thirty.
   - (1 - reliability) * INTEREST_ABSENCE_RATE: she would rather be elsewhere.
     About 1-4% a week for an ordinary girl, 10-13% for a distracted one.
   For a typical squad of twelve that is somewhere near one absence a week. */
const LIFE_ABSENCE_CHANCE = 0.03;
const INTEREST_ABSENCE_RATE = 0.30;

/* A reason that has nothing to do with how keen she is. */
function lifeExcuse(rng) {
  const list = ABSENCE_EXCUSES.life;
  return { cat: 'life', text: list[Math.floor(rng() * list.length)] };
}

/* Pick a category, weighted by how dedicated she is. */
function absenceExcuse(rng, player) {
  const ethic = player.hidden ? player.hidden.application.ethic : 'ordinary';
  const r = rng();
  let cat;
  if (ethic === 'dedicated') {
    // If she misses at all it is almost always something that really happened
    cat = r < 0.78 ? 'genuine' : r < 0.94 ? 'drama' : 'absurd';
  } else if (ethic === 'distracted') {
    cat = r < 0.20 ? 'genuine' : r < 0.52 ? 'drama' : 'absurd';
  } else {
    cat = r < 0.50 ? 'genuine' : r < 0.80 ? 'drama' : 'absurd';
  }
  const list = ABSENCE_EXCUSES[cat];
  return { cat, text: list[Math.floor(rng() * list.length)] };
}


/* ---------- Arriving less recovered than expected ----------
   Condition already carries from one match to the next (a girl who plays every
   quarter arrives a little tired; see CONDITION_RECOVERY and `startFatigue`).
   Now and then somebody turns up worse than that, and it is announced on match
   day. The reasons depend on who she is: anybody can be ill and play on
   regardless; the young ones go to sleepovers, the teenagers revise and
   binge, and the grown-ups work late and go dancing. Every one costs her some
   condition on top of what the week already took, so she kicks off with more
   fatigue in her legs. A dedicated girl does this rarely, a distracted one
   rather more. */
const ARRIVAL_REASONS = {
  ill: [
    'has a streaming cold and a great many tissues, but says she is "absolutely fine" and sneezes the word',
    'is running a temperature of "only a bit" and has slipped out past her mum with a flask of lemon and honey',
    'has lost her voice entirely and is communicating exclusively by pointing',
    'has a tickly cough that sounds like a seal, and refuses point-blank to be left out',
    'woke up with a sore throat, a blocked nose and a fierce determination to play anyway',
    'is a little green around the edges and insists it is "just the bus"',
    'has been told by her mum to stay in bed, and has been told by her heart to play netball',
  ],
  general: [
    'was woken at 3 a.m. by a neighbour\u2019s car alarm and spent four hours composing a strongly worded note',
    'finished a really good book at dawn and is still processing the ending',
    'got up at 5 a.m. to watch a meteor shower and saw, she reports, "one cloud"',
    'was practising her shooting in the garden by torchlight until somebody called her in',
    'was kept awake by a hedgehog. She does not wish to talk about the hedgehog',
    'has been up since 4 a.m. for no reason she can name and is now extremely cheerful about it',
  ],
  young: [
    'went to a sleepover and has had, by her own estimate, forty minutes of sleep and a great deal of marshmallow',
    'stayed up until 4 a.m. at a sleepover filming a dance that, she reports, "slaps"',
    'was at a sleepover where nobody was allowed to be the first to fall asleep. Everybody lost',
    'watched three scary films at a sleepover and has been sleeping with one eye open since',
    'had her sleepover interrupted by a pizza delivery at midnight, and again at two',
    'spent the night in a blanket fort that collapsed twice and then became her bed',
    'is on her third bag of sleepover sweets and has not blinked since Friday',
  ],
  teen: [
    'stayed up all night revising and has retained, mostly, the colour of her highlighters',
    'watched an entire series in one night "for research"',
    'was up until dawn finishing a coursework essay she describes as "mostly adjectives"',
    'spent the night on a group video call that turned out to be everybody yawning at each other',
    'went to a gig last night and her ears are still ringing in four-four time',
    'stayed up to see whether her crush would reply. He replied at 6 a.m. with a thumbs-up',
  ],
  adult: [
    'was at the office until 2 a.m. finishing a report called "Q3 Synergies (Final) (Final 2)"',
    'danced the night away and is wearing sunglasses indoors on principle',
    'was up all night with a spreadsheet that would not balance, and is refusing to discuss it',
    'got home from a night shift at 6 a.m., slept in the car park and has had a flask of coffee for breakfast',
    'went to a hen night and is still wearing a sash she cannot find the end of',
    'was at a salsa club until the lights came on and her hips are not yet speaking to her',
    'has a new puppy who was up all night and who is, she says, "the boss now"',
  ],
};

const ARRIVAL_LABEL = {
  ill: 'Playing on regardless',
  general: 'A bad night',
  young: 'Sleepover',
  teen: 'Late night',
  adult: 'Grown-up problems',
};

/* Who she is picks the pool; most of the time it is the one for her age. */
function tiredArrival(rng, player) {
  const age = player.age ?? 12;
  const own = age <= 14 ? 'young' : age <= 17 ? 'teen' : 'adult';
  const r = rng();
  const cat = r < 0.28 ? 'ill' : r < 0.44 ? 'general' : own;
  const list = ARRIVAL_REASONS[cat];
  const text = list[Math.floor(rng() * list.length)];
  /* Ill and playing on anyway costs the most. Condition points off. */
  const drop = cat === 'ill' ? 18 + rng() * 14 : 10 + rng() * 16;
  return { cat, text, drop: Math.round(drop) };
}

function rollAvailability(rng, squad, avail, weekNo, devs) {
  // Compatibility wrapper for tests and tools that still treat one call as a
  // complete between-fixtures transition. The application itself uses the two
  // explicit lifecycle phases below.
  const returns = settleClubAvailability(squad, avail);
  const returnedIds = new Set(returns.map((event) => event.player.id));
  const fresh = prepareClubAvailability(rng, squad, avail, weekNo, devs, returnedIds);
  return [...returns, ...fresh];
}



/* The application uses a two-phase weekly lifecycle. Match-day absences are
   decided once before training, remain in force for that fixture, and are
   served once after every fixture has been recorded. `rollAvailability()` is
   retained for older tests/tools that model a whole week in one call. */
function canTrain(av) {
  return !!av && (av.status === 'fit' || av.reason === 'suspended');
}


/* CONDITION. What a quarter on court costs a girl, by her stamina (about 11
   for an average one, 8 for a very fit one, 14 for an unfit one), and how
   much of the gap to fresh a week's rest restores. Condition now matters in
   the match itself: a girl starts it as tired as she arrives (see
   `startFatigue` in emulate-match.js). */
const CONDITION_RECOVERY = 0.6;
/* `positions` ({ pos: quarters }) weights it by the bibs she played: a match
   at C takes more out of her week than one at GK (workloadAcross). */
function conditionCost(p, positions) {
  return 11 * workloadAcross(positions) * staminaDrain(p.attr && p.attr.stamina);
}

/* Roll only NEW availability events for the coming fixture. Existing absences
   and suspensions stay in force until settleClubAvailability() runs after the
   fixture. This is the preparation-phase counterpart to rollAvailability(). */
function prepareClubAvailability(rng, squad, avail, weekNo, devs, skipPlayerIds = null) {
  const events = [];
  for (const p of squad) {
    const av = avail[p.id];
    const dev = devs ? devs[p.id] : null;
    /* Last week's tired arrival is over; this week decides afresh. */
    if (av && av.arrival) av.arrival = null;
    if (skipPlayerIds && skipPlayerIds.has(p.id)) continue;
    if (!av || av.status !== 'fit') continue;

    /* A week's rest restores most of what she has lost (CONDITION_RECOVERY of
       the gap to fresh), so a girl who plays every quarter every week settles
       around 70 rather than wearing down to nothing, and one who sits out a
       quarter or two stays near fresh. */
    av.condition = Math.min(100, av.condition + CONDITION_RECOVERY * (100 - av.condition));

    const reliability = p.hidden ? p.hidden.application.reliability : 0.88;
    const lifeRoll = rng() < LIFE_ABSENCE_CHANCE;
    if (lifeRoll || rng() < (1 - reliability) * INTEREST_ABSENCE_RATE) {
      const ex = lifeRoll ? lifeExcuse(rng) : absenceExcuse(rng, p);
      av.status = 'out'; av.reason = 'absent';
      av.matchesOut = 1;
      av.excuse = ex.text;
      av.excuseCat = ex.cat;
      if (dev) {
        dev.missedMatches = (dev.missedMatches || 0) + 1;
        dev.absenceCats = dev.absenceCats || { genuine: 0, drama: 0, absurd: 0, life: 0 };
        dev.absenceCats[ex.cat] = (dev.absenceCats[ex.cat] || 0) + 1;
      }
      events.push({ player: p, kind: 'out', cat: ex.cat, text: `${p.name} ${ex.text}.` });
      continue;
    }

    if (rng() < 0.020 && weekNo < 11) {
      av.status = 'out'; av.reason = 'holiday'; av.matchesOut = 1 + Math.floor(rng() * 2);
      av.excuse = 'is away with family';
      events.push({ player: p, kind: 'out', text: `${p.name} is away with family for ${av.matchesOut} match${av.matchesOut > 1 ? 'es' : ''}.` });
      continue;
    }

    const knockChance = 0.035 + (100 - av.condition) / 100 * 0.09;
    if (rng() < knockChance) {
      const knock = KNOCKS[Math.floor(rng() * KNOCKS.length)];
      av.status = 'out'; av.reason = 'knock'; av.knock = knock;
      av.matchesOut = 1 + (rng() < 0.25 ? 1 : 0);
      events.push({ player: p, kind: 'out', text: `${p.name} has a ${knock} — out for ${av.matchesOut} match${av.matchesOut > 1 ? 'es' : ''}.` });
      continue;
    }

    /* Turning up worse than the week explains. Rare, and rarer for the dedicated. */
    const ethic = p.hidden ? p.hidden.application.ethic : 'ordinary';
    const arriveTired = 0.045 * (ethic === 'dedicated' ? 0.6 : ethic === 'distracted' ? 1.5 : 1);
    if (rng() < arriveTired) {
      const t = tiredArrival(rng, p);
      av.condition = Math.max(20, av.condition - t.drop);
      av.arrival = { cat: t.cat, text: t.text, drop: t.drop, week: weekNo };
      events.push({ player: p, kind: 'arrival', cat: t.cat, text: `${p.name} ${t.text}.` });
      continue;
    }

    if (av.condition < 45) {
      events.push({ player: p, kind: 'tired', text: `${p.name} is looking jaded.` });
    }
  }

  const fitCount = () => squad.filter((p) => isAvailable(avail[p.id])).length;
  if (fitCount() < POS_ORDER.length) {
    const recoverable = squad
      .filter((p) => !isAvailable(avail[p.id]))
      .sort((a, b) => {
        /* Family and illness last: those are the hardest to talk round. */
        const rank = (x) => {
          const av = avail[x.id];
          if (av.reason === 'absent' && av.excuseCat === 'life') return 2;
          return av.reason === 'knock' ? 0 : (av.reason === 'absent' || av.reason === 'holiday') ? 1 : 3;
        };
        return rank(a) - rank(b);
      });
    for (const p of recoverable) {
      if (fitCount() >= POS_ORDER.length) break;
      const av = avail[p.id];
      if (av.reason === 'suspended') continue;
      const was = av.reason === 'knock' ? av.knock : null;
      const life = av.reason === 'absent' && av.excuseCat === 'life';
      av.status = 'fit'; av.reason = null; av.matchesOut = 0;
      av.excuse = null; av.excuseCat = null;
      events.push({
        player: p, kind: 'return',
        text: life
          ? `${p.name} has moved heaven and earth to be there — the side was short.`
          : `${p.name} has been talked round — the side was short${was ? ` (${was})` : ''}.`,
      });
    }
  }

  return events;
}


/* Serve one fixture of every current absence. This runs after fixtures, before
   processMatchEnd() can impose a new suspension, so a one-match suspension
   really does remove the player from the next match rather than disappearing
   at the next training session. */
function settleClubAvailability(squad, avail) {
  const events = [];
  for (const p of squad) {
    const av = avail[p.id];
    if (!av || av.status === 'fit') continue;
    av.matchesOut = Math.max(0, (av.matchesOut || 0) - 1);
    if (av.matchesOut > 0) continue;
    av.status = 'fit'; av.reason = null; av.matchesOut = 0;
    av.excuse = null; av.excuseCat = null; av.knock = null;
    events.push({ player: p, kind: 'return', text: `${p.name} is available again.` });
  }
  return events;
}


/* ============================================================
   TRAINING

   One team session per week plus individual assignments (a girl with none
   set chooses her own: ownFocusFor). Sessions
   move skills slowly; understanding moves in tiers and needs
   repeated work; lapses can be coached out.

   Calibration: by match value, not by tiers. Every squad session is worth
   about the same week on the live engine (`squadScale`, below), and so is
   every focus a girl's bib can use (`focusScale`). Conditioning is the one
   deliberate exception: it costs that week's match and is worth about twice
   an ordinary week for good. A focused week on a concept now moves a tier-1
   girl about 44 points of the 100 to the next tier, and a full match on a
   stretching brief about 0.7 of that (BRIEF_LEARNING).
   ============================================================ */

/* THE SESSIONS, by the area of the squad each one builds:
     area 'player'  — what each girl can do (skills and bad habits)
     area 'team'    — what the team can run (understanding; the playbook is
                      rehearsed through its own list)
     area 'fitness' — fitness
   `blurb` says what the girls do in the session; `about` explains the part
   of netball it is for, in plain words, for a coach still learning the game.
   Neither says how the game computes anything.
   `squadScale` evens out what a week of each is worth as the squad session
   (docs/training-audit.md). What the engine rewards differs a great deal: a
   point of shooting for a shooter is worth five to ten points of anything
   else, and a tier of understanding takes many weeks. Without it the best
   week was worth about thirteen times the worst. Each scale is the mean
   week's value over the session's own value, measured on the live engine
   with tools/dev-harness/training-value (refitted on the pass-chain engine,
   12 Dec 2026), so every session is now worth about the same week
   (Composure depends on the squad's habits and is left at 1; Conditioning
   is fitted to twice the mean, see its own note; Court spacing is capped
   at 4, about 57% of a week, because a tier of spacing is worth little on
   the chain). It applies to the squad slot.
   `focusScale` does the same for a girl's own focus, judged on the girls each
   session is meant for (the bibs where it is worth at least half what it is
   worth to the bib it suits best): shooting practice for a shooter, marking
   for a defender. Shooting was worth six times the next choice to a GS.
   Raised by at most three times: spacing and cover reach the side only
   through the average of the seven, and one girl's ceiling stops her long
   before her own focus could match the rest. */
const TRAINING = {
  /* ---- What each girl can do ---- */
  shooting_drill: {
    label: 'Shooting practice', group: 'Players', area: 'player',
    blurb: 'Lots of shots close to the post, then from further out.',
    skills: { shooting: 1.0, holding: 0.3 },
    appliesTo: ['GS', 'GA'],
    squadScale: 1.6,
    focusScale: 1.05,
    about: 'Only the Goal Shooter and Goal Attack may shoot, and only from inside the circle. Most junior goals come from close to the post. So what matters is a calm, balanced shot, done the same way every time. She also needs the strength to keep her space under the post while the ball comes in.',
  },
  passing_drill: {
    label: 'Passing and decisions', group: 'Players', area: 'player',
    blurb: 'Small games against the three-second count: which pass to make, and when to wait.',
    skills: { accuracy: 0.8, vision: 0.6, feed: 0.4 },
    understanding: 'ballChoice', understandingWeight: 0.6,
    fixes: ['ball_lead', 'flat_pass'], fixWeight: 0.6,
    squadScale: 0.77,
    focusScale: 1.5,
    about: 'In netball nobody may run with the ball or hold it for more than three seconds. So every attack is a chain of passes. This session works on the pass itself: putting the ball where a team-mate can reach it, and passing into the circle. It also works on the choice. Who is really free? When should she wait? When should she pass back and start again, instead of throwing to the first player she sees?',
  },
  footwork_drill: {
    label: 'Footwork and leading', group: 'Players', area: 'player',
    blurb: 'Landing, turning on one foot, getting away fast, and timing the run.',
    skills: { speed: 0.7, driving: 0.7, leading: 0.4 },
    understanding: 'leadTiming', understandingWeight: 0.6,
    squadScale: 1.58,
    focusScale: 1.26,
    about: 'Once a player catches the ball, the foot she lands on must stay still until she passes. Moving it is called stepping, and it gives the ball away. Good landings, quick turns and a fast first step help her get free and keep the ball moving. The lead is the run to get free. Too early, and the defender catches up. Too late, and the passer has run out of time.',
  },
  defensive_drill: {
    label: 'Marking and fronting', group: 'Players', area: 'player',
    blurb: 'Staying close, getting in front, arms up, and timing the interception.',
    skills: { marking: 0.8, intercepting: 0.8 },
    understanding: 'denyFront', understandingWeight: 0.6,
    fixes: ['loses_mark', 'ball_watch', 'stops_watching'], fixWeight: 0.6,
    squadScale: 1.73,
    focusScale: 0.97,
    about: 'In netball, defenders may not touch the attacker. Once the attacker has the ball, the defender must stand about a metre away. So good defenders win the ball before it arrives. This session works on three things. Staying with her player instead of watching the ball. Getting in front of an attacker to block the pass. And timing the jump to catch the pass.',
  },
  rebound_drill: {
    label: 'Rebounding and boxing out', group: 'Players', area: 'player',
    blurb: 'Get between the attacker and the post, then jump for the ball as high as she can.',
    skills: { rebounding: 1.0, holding: 0.3 },
    understanding: 'reboundBox', understandingWeight: 0.6,
    squadScale: 1.93,
    focusScale: 2.52,
    about: 'When a shot misses, whoever catches the ball off the ring gets the next attack. Boxing out means getting your body between your player and the post as the shot goes up. Rebounding means timing the jump and holding on to the ball with players all around. It matters most for the Goal Keeper and Goal Defence at one end, and the Goal Shooter at the other.',
  },
  composure_work: {
    label: 'Composure', group: 'Players', area: 'player',
    blurb: 'Staying calm with the ball and before a shot.',
    fixes: ['rush_shot', 'panics'],
    focusScale: 1.24,
    about: 'Pressure makes young players hurry. They throw a pass too soon because of the three-second count, or rush a shot with a hand in their face. Composure means using the time the rules allow, getting her feet set, and making the simple choice.',
  },

  /* ---- What the team can run ---- */
  spacing_work: {
    label: 'Court spacing', group: 'Team', area: 'team',
    blurb: 'Where to stand so the team stays spread out.',
    understanding: 'spacing',
    squadScale: 4,
    focusScale: 3,
    about: 'Each position may only go in some parts of the court, so space is precious. Good spacing means players spread out, so there is always someone free to pass to. Nobody crowds round the ball. Most set plays start from good spacing.',
  },
  circle_work: {
    label: 'Circle craft', group: 'Team', area: 'team',
    blurb: 'Keeping space, turning off a defender, and getting free near the post.',
    understanding: 'circleWork',
    squadScale: 1.49,
    focusScale: 0.98,
    about: 'The circle is where matches are won. The two shooters move around each other and their defenders. They keep a space, turn off a defender, and get free close to the post. That way, the player passing in always has a safe pass.',
  },
  cover_work: {
    label: 'Defensive cover', group: 'Team', area: 'team',
    blurb: 'Seeing when a team-mate is beaten, and moving across to help.',
    understanding: 'helpCover',
    squadScale: 1.99,
    focusScale: 2.62,
    about: 'No defender wins every time. Cover means seeing when a team-mate has been beaten, and moving across to close the gap. Everyone else then moves to fill the space she left. Good defending teams move together.',
  },
  transition_work: {
    label: 'Work rate and the turnover moment', group: 'Team', area: 'team',
    blurb: 'Whistle games: react as soon as the other side gets the ball, then get back and make space.',
    understanding: 'transition', understandingWeight: 0.8,
    fixes: ['slow_recover', 'no_clear', 'drifts', 'fades_late'], fixWeight: 0.7,
    squadScale: 1.03,
    focusScale: 2.39,
    about: 'When the ball changes sides, every player has to switch from attack to defence, or back again, and get into place. Teams that react first score easy goals when they win the ball. Work rate is everything she does without the ball. She gets back, stays in her area, and moves away after passing to make space. And she still does it in the last quarter.',
  },

  /* ---- Fitness ---- */
  conditioning: {
    label: 'Conditioning', group: 'Fitness', area: 'fitness',
    blurb: 'Short sprints and running drills. Tiring this week, but it pays off over a season.',
    skills: { stamina: 1.0, speed: 0.3 },
    /* The trade-off (development notes R3). The session takes 6 condition
       off her before Saturday: about a goal in that week's match for the
       whole squad on the chain, a little more as it wears off. In return its
       stamina is worth about twice an ordinary week's training for good, now
       that stamina sets how fast she tires (`staminaDrain` in content.js),
       so it pays back its own tiredness in about twelve matches and passes
       an ordinary session after about a season. A week before a big match, it is the wrong choice; at
       the start of a season, the right one.

       It cost 14 at first, which lost about 2.3 goals for a few hundredths
       of a goal a match from the stamina, and then 1, which made it free
       (docs/training-audit.md). Both scales are fitted to twice the mean
       session. */
    condCost: 6,
    squadScale: 1.9,
    focusScale: 1.96,
    about: 'A match is four quarters of short sprints, jumps and turns. Stamina lets a player do in the last quarter what she did in the first. Fitness work is hard: players feel it on match day that week, and the stamina lasts all season.',
  },
};

/* Sessions that were merged into others when the list was cut from eighteen
   to eleven. A save that names one is read as the session it joined. */
const MERGED_SESSIONS = {
  lead_work: 'footwork_drill',
  front_work: 'defensive_drill',
  concentration: 'defensive_drill',
  ball_choice_work: 'passing_drill',
  decision_work: 'passing_drill',
  boxout_work: 'rebound_drill',
  discipline_work: 'transition_work',
};
function currentSession(key) {
  if (!key) return key;
  return TRAINING[key] || key === 'school_visit' || key === 'plan_drill' ? key : (MERGED_SESSIONS[key] || null);
}

/* What a session builds, for the tags on its card: skills, understanding,
   bad habits. */
function sessionBuilds(key) {
  const t = TRAINING[key];
  if (!t) return [];
  return [t.skills ? 'skills' : null, t.understanding ? 'understanding' : null, t.fixes ? 'bad habits' : null].filter(Boolean);
}

const TRAINING_KEYS = Object.keys(TRAINING);


// Progress needed to move a tier, or to gain a skill point
const TIER_PROGRESS = 100;

const QUARTERS_PER_MATCH = 4;   // instruction learning is paid in court time

const SKILL_PROGRESS = 100;


function newDevelopment(player) {
  // Nobody starts a career sitting exactly on a rung boundary. A small amount
  // of banked progress per key, derived from her id so the same player always
  // starts in the same place.
  const tierProg = {};
  if (player && player.id) {
    for (const k of UNDERSTANDING_KEYS) {
      tierProg[k] = Math.round(traitHash(player.id, `start:${k}`) * 22);
    }
  }
  return {
    skillProg: {},          // attribute -> 0..100 toward next point
    tierProg,               // understanding key -> 0..100 toward next tier
    lapseProg: {},          // lapse key -> 0..100 toward removing it
    matchMinutes: 0,
    seasonsTrained: 0,      // drives the shape of her learning curve
    missedMatches: 0,       // for the manager to notice unreliability
    improvements: 0,        // career running total, unaffected by the log cap
    // Most Improved is a season award, so it needs its own counter. The career
    // total above must stay monotonic: updateMorale() detects "did she improve
    // since last week" by comparing it against mor.lastGains.
    seasonImprovements: 0,  // cleared by advanceSeason()
    log: [],
  };
}


/* How readily the ideas land. A girl can be quick to drill and slow to read a
   game, or the other way about, so this is separate from learning.rate. */
function insightOf(player) {
  if (!player || !player.id) return 1;
  return 0.62 + traitHash(player.id, 'insight') * 0.83;      // 0.62 - 1.45
}


/* How prone she is to it arriving all at once. Cubed, so most girls sit near
   zero and a few are genuinely prone to it. Deliberately uncorrelated with
   insight: the plodder who suddenly sees it is the best version of this. */
function epiphanyOf(player) {
  if (!player || !player.id) return 0;
  const r = traitHash(player.id, 'epiphany');
  return r * r * r;
}


const HAND_LABEL = { L: 'Left', R: 'Right' };


/* Understanding advances more slowly or quickly than skill for the same girl. */
function understandingRate(player, dev) {
  return learningRate(player, null, dev) * insightOf(player);
}


/* The one place understanding progress is banked. Respects her hidden ceiling,
   carries the remainder past a rung, and reports what happened so the caller
   can word the news itself. Three code paths used to do this by hand. */
function addUnderstandingProgress(player, dev, key, amount) {
  const cur = player.understanding[key] ?? 0;
  const cap = player.hidden ? player.hidden.tierCap[key] : 3;
  if (!dev || !(amount > 0) || cur >= cap) return { tiered: false, from: cur, to: cur };
  dev.tierProg[key] = (dev.tierProg[key] || 0) + amount;
  if (dev.tierProg[key] < TIER_PROGRESS) return { tiered: false, from: cur, to: cur };
  dev.tierProg[key] -= TIER_PROGRESS;
  player.understanding[key] = cur + 1;
  return { tiered: true, from: cur, to: cur + 1 };
}


function learningRate(player, attrKey, dev) {
  const h = player.hidden;
  if (!h) {
    const avg = Object.values(player.attr).reduce((a, b) => a + b, 0) / 12;
    return clamp(1.5 - avg / 22, 0.55, 1.35);
  }

  let rate = h.learning.rate;

  // Curve shape: how far through her development is she? Counted in years
  // (three seasons each); it used to count seasons, so the curve ran three
  // times faster than intended and a front-loaded girl hit her floor in U15.
  const years = ((dev && dev.seasonsTrained) || 0) / SEASONS_PER_YEAR;
  if (h.learning.curve === 'front-loaded') {
    rate *= clamp(1.25 - years * 0.22, 0.35, 1.25);
  } else if (h.learning.curve === 'accelerating') {
    rate *= clamp(0.6 + years * 0.28, 0.6, 1.6);
  }

  // Diminishing returns as she approaches her ceiling in this attribute
  if (attrKey && h.potential.byAttr[attrKey] !== undefined) {
    const cur = player.attr[attrKey];
    const cap = h.potential.byAttr[attrKey];
    const room = cap - cur;
    // At or past her ceiling, work still pays a little (development plan
    // P4.3): about 15% of the rate, and a point won there lifts the ceiling
    // (earnAttributePoint). It used to stop dead until the next graduation.
    if (room <= 0) return clamp(rate * PAST_CEILING_RATE, 0, 2.0);
    if (room <= 2) rate *= 0.35 + room * 0.2;
  }

  return clamp(rate, 0, 2.0);
}


const PAST_CEILING_RATE = 0.15;

/* A point earned by work. Past her ceiling, the point lifts the ceiling with
   it, so a ceiling is soft: slow to push through, never a wall. 20 is the
   game's top. */
function earnAttributePoint(player, attr) {
  const h = player.hidden;
  if (player.attr[attr] >= 20) return;
  if (h && h.potential.byAttr[attr] !== undefined && player.attr[attr] >= h.potential.byAttr[attr]) {
    h.potential.byAttr[attr] = player.attr[attr] + 1;
  }
  player.attr[attr] += 1;
}


/* Has she hit her ceiling in this attribute? */
function atCeiling(player, attrKey) {
  const h = player.hidden;
  if (!h) return player.attr[attrKey] >= 20;
  return player.attr[attrKey] >= h.potential.byAttr[attrKey];
}


/* THE SESSION REPORT.

   A few lines from the assistant coach after the week's training: how the
   squad took to the session, who moved on, who stood out and who looked flat,
   whether the squad still has much to learn from this kind of session, and
   where it stands against the rest of the division. Serious in tone.

   Every line comes from what trainPlayer actually recorded. The reasons a girl
   got little from the hour (tired, near the limit of what she will reach,
   her mind elsewhere, slow to pick things up) are hinted in words, never
   given as numbers: the manager can learn her players from it over weeks, the
   same way a real coach does. */
const REPORT_SKILL_WORD = {
  leading: 'leading', holding: 'holding her space', driving: 'driving onto the ball',
  accuracy: 'passing accuracy', vision: 'vision', feed: 'feeding the circle',
  marking: 'marking', intercepting: 'intercepting', rebounding: 'rebounding',
  speed: 'speed', stamina: 'stamina', shooting: 'shooting',
};

/* What an ordinary squad takes from an ordinary session, as a share of the
   nominal figure trainPlayer records. Measured across every club in two
   generated leagues and all eighteen sessions (median 0.68; a quarter of
   sessions come out above 0.85, a fifth below 0.52). Ratios are read against
   it, so "a solid session" means what a typical week looks like. */
const TYPICAL_SESSION = 0.68;

function reportPick(seed, tag, list) {
  return list[Math.floor(traitHash(seed, tag) * list.length) % list.length];
}

function listNames(names) {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/* Squad against division, attribute by attribute: first teams only, the
   squad's average minus everyone else's. */
function divisionComparison(league, club) {
  const avg = (players, key) => (players.length
    ? players.reduce((a, p) => a + (p.attr[key] || 0), 0) / players.length : 0);
  const others = league.clubs.filter((c) => c.id !== club.id).flatMap((c) => c.team.players);
  const skills = Object.keys(REPORT_SKILL_WORD)
    .map((k) => ({ k, d: avg(club.team.players, k) - avg(others, k) }))
    .sort((a, b) => b.d - a.d);
  const uavg = (players, k) => (players.length
    ? players.reduce((a, p) => a + (p.understanding[k] ?? 0), 0) / players.length : 0);
  const reads = UNDERSTANDING_KEYS
    .map((k) => ({ k, d: uavg(club.team.players, k) - uavg(others, k) }))
    .sort((a, b) => b.d - a.d);
  return { skills, reads };
}

function sessionReport(league, club, o) {
  const seed = `${club.id}:${league.seasonNo}:${league.week}`;
  const lines = [];
  const key = o.teamSession;
  const t = key ? TRAINING[key] : null;
  const name = (p) => p.name.split(' ')[0];

  /* Only the girls the session was aimed at are judged on it: a goalkeeper
     at shooting practice tells us nothing. */
  const judged = o.entries
    .filter((e) => e.track.team && e.track.team.relevant && e.track.team.nominal > 0)
    .map((e) => ({ ...e, tr: e.track.team, ratio: e.track.team.gain / e.track.team.nominal / TYPICAL_SESSION }));
  const tot = judged.reduce((a, e) => ({ g: a.g + e.tr.gain, n: a.n + e.tr.nominal }), { g: 0, n: 0 });
  const r = tot.n > 0 ? tot.g / tot.n / TYPICAL_SESSION : null;

  /* 1. The headline. */
  let headline;
  if (o.planWeek) {
    const pd = o.planDrill;
    headline = pd
      ? `The week went on the team plan: ${tacticsLabel(pd.plan).toLowerCase()}. ${
        pd.after >= 85 ? 'It is close to second nature now.'
          : pd.after < 40 ? 'It is still new to them, but they are starting to get the idea.'
            : pd.after - pd.before >= 12 ? 'They look a good deal more settled in it.'
              : 'They look a little more settled in it.'}`
      : 'The week went on the team plan.';
  } else if (o.schoolWeek) {
    headline = 'No squad session this week: the coaches were at the school visit.';
  } else if (!t && o.tacticDrill) {
    headline = 'The week went on the playbook rather than on individual skills.';
  } else if (!t) {
    headline = 'No team session this week.';
  } else if (t.fixes && !t.skills && !t.understanding && !judged.length) {
    headline = `${t.label}: none of the squad has the habits this session works on, so there was little for anyone to fix.`;
  } else if (r === null) {
    headline = `${t.label}.`;
  } else if (r >= 1.25) {
    headline = `${t.label}. ${reportPick(seed, 'hi', [
      'A sharp session. Most of them took a lot from it.',
      'A good session. They were switched on and it showed.',
      'One of the better sessions. Plenty went in.',
    ])}`;
  } else if (r >= 0.77) {
    headline = `${t.label}. ${reportPick(seed, 'mid', [
      'A solid session without being special.',
      'A steady session. They did the work.',
      'An ordinary session. Some got more from it than others.',
    ])}`;
  } else {
    headline = `${t.label}. ${reportPick(seed, 'lo', [
      'Hard going. Not much went in.',
      'A flat session. It never really got going.',
      'Heavy going. They struggled to take much from it.',
    ])}`;
  }

  /* 2. Who moved on this week, and in what. */
  const moved = o.entries.map((e) => {
    const what = e.results.map((x) => (x.kind === 'skill' ? REPORT_SKILL_WORD[x.attr] || x.attr
      : x.kind === 'tier' ? (UNDERSTANDING[x.uk] ? UNDERSTANDING[x.uk].label.toLowerCase() : null)
        : x.kind === 'lapse' ? 'shaking a bad habit' : null)).filter(Boolean);
    return what.length ? `${name(e.player)} (${[...new Set(what)].join(', ')})` : null;
  }).filter(Boolean);
  if (moved.length) {
    lines.push({ tone: 'good', text: `Moved on this week: ${listNames(moved)}.` });
  }

  /* 3. Who stood out, and who looked flat, with a hint at why. */
  let namedLow = null, namedTop = null;
  if (judged.length >= 3) {
    const sorted = [...judged].sort((a, b) => b.ratio - a.ratio);
    const top = sorted[0];
    if (top.ratio >= 1.4) {
      const why = top.tr.ethic >= 1.2
        ? reportPick(seed, 'topE', ['worked harder than anyone', 'gave it everything, as she tends to', 'never let up'])
        : top.tr.rate >= 1.15
          ? reportPick(seed, 'topR', ['picked it up quicker than anyone', 'took it in almost straight away', 'made it look easy to learn'])
          : reportPick(seed, 'topX', ['had a very good session', 'was the pick of the group']);
      lines.push({ tone: 'good', text: `${name(top.player)} ${why}.` });
      namedTop = top.player.id;
    }
    const low = sorted[sorted.length - 1];
    if (low.ratio < 0.55 && low !== top) {
      const tr = low.tr;
      const why = tr.capped
        ? `seems to have gone about as far with ${UNDERSTANDING[t.understanding].label.toLowerCase()} as she is going to for now`
        : tr.attrs && tr.near >= Math.ceil(tr.attrs / 2)
          ? 'did not find much new in it. This kind of work is no longer stretching her'
          : tr.fresh < 0.7
            ? 'was running on empty. Tired legs, and it showed'
            : tr.ethic < 0.8
              ? reportPick(seed, 'lowE', ['seemed to have her mind elsewhere', 'went through the motions', 'was there in body more than in spirit'])
              : reportPick(seed, 'lowR', ['worked at it, but it is not going in yet', 'tried hard without much of it sticking', 'is finding this one slow to pick up']);
      lines.push({ tone: 'bad', text: `${name(low.player)} ${why}.` });
      namedLow = low.player.id;
    }
  }

  /* 4. How much this kind of session still has to give the squad. */
  if (t && judged.length) {
    const spent = judged.filter((e) => e.tr.capped || (e.tr.attrs && e.tr.near >= Math.ceil(e.tr.attrs / 2)));
    const hist = (club.sessionHistory && club.sessionHistory[key]) || [];
    const earlier = hist.slice(-3);
    const fading = earlier.length >= 3 && r !== null
      && (earlier.reduce((a, b) => a + b, 0) / earlier.length) > r * 1.3 && r < 0.9;
    /* `fading` compares this week with the last three times they did it. */
    if (spent.length >= Math.ceil(judged.length / 2)) {
      const still = judged.filter((e) => !spent.includes(e)).map((e) => name(e.player));
      lines.push({ tone: 'flat', text: `Most of the squad have taken this about as far as it goes.${still.length ? ` Still learning from it: ${listNames(still)}.` : ''}` });
    } else if (fading) {
      lines.push({ tone: 'flat', text: 'Less is going in each time they do this one.' });
    } else if (!spent.length && r !== null && r >= 0.9) {
      lines.push({ tone: 'good', text: 'Nobody is near the end of what this session can give them.' });
    } else {
      // Anyone already named as the flattest is not named twice.
      const others = spent.filter((e) => e.player.id !== namedLow && e.player.id !== namedTop);
      if (others.length) {
        lines.push({ tone: 'flat', text: `This is no longer doing much for ${listNames(others.map((e) => name(e.player)))}.` });
      }
    }
    if (t.fixes) {
      const working = judged.filter((e) => e.tr.habits > 0).length;
      lines.push({ tone: 'flat', text: working
        ? `${working} of them ${working === 1 ? 'has' : 'have'} the bad habits this session works on.`
        : 'None of them has the bad habits this session works on.' });
    }
    if (r !== null) {
      club.sessionHistory = club.sessionHistory || {};
      club.sessionHistory[key] = [...hist, Math.round(r * 100) / 100].slice(-8);
    }
  }

  /* 5. Missed it. */
  if (o.missed.length) {
    lines.push({ tone: 'flat', text: `Missed the session: ${listNames(o.missed.map(name))}.` });
  }

  /* 6. Against the rest of the division. */
  const cmp = divisionComparison(league, club);
  const strong = cmp.skills.filter((x) => x.d >= 0.6).slice(0, 2);
  const weak = cmp.skills.filter((x) => x.d <= -0.6).slice(-2).reverse();
  if (strong.length || weak.length) {
    const parts = [];
    if (strong.length) parts.push(`stronger than most sides in ${listNames(strong.map((x) => REPORT_SKILL_WORD[x.k]))}`);
    if (weak.length) parts.push(`behind most in ${listNames(weak.map((x) => REPORT_SKILL_WORD[x.k]))}`);
    lines.push({ tone: 'note', text: `Against the rest of the division, the squad is ${parts.join(', and ')}.` });
  } else {
    lines.push({ tone: 'note', text: 'Skill for skill, the squad is much like the rest of the division.' });
  }
  const rb = cmp.reads[0], rw = cmp.reads[cmp.reads.length - 1];
  if (rb && rb.d >= 0.25 && rw && rw.d <= -0.25) {
    lines.push({ tone: 'note', text: `They read ${UNDERSTANDING[rb.k].label.toLowerCase()} better than most, and ${UNDERSTANDING[rw.k].label.toLowerCase()} less well.` });
  } else if (rb && rb.d >= 0.25) {
    lines.push({ tone: 'note', text: `They read ${UNDERSTANDING[rb.k].label.toLowerCase()} better than most.` });
  } else if (rw && rw.d <= -0.25) {
    lines.push({ tone: 'note', text: `${UNDERSTANDING[rw.k].label} is where they read the game least well.` });
  }

  return { kind: 'report', text: headline, report: { headline, lines } };
}


/* Apply one week of training to one player.
   teamSession: training key applied to the whole squad
   individual: training key for this player only (may be null)      */
/* How her mood changes what she takes from a session (development plan
   P5.2): a happy girl works harder, a fed-up one goes through the motions.
   1 at the mood a girl arrives with (MORALE_START, 70), about 1.12 at 100 and
   0.84 at 30. Null (no mood kept) counts as 1. */
function moodUptake(mood) {
  if (typeof mood !== 'number') return 1;
  return clamp(1 + 0.4 * (mood - MORALE_START) / 100, 0.75, 1.15);
}

/* How much a drill is aimed at her. */
const DRILL_OFF_BIB = 0.35;
const DRILL_PLAYED_QUARTERS = 12;     // quarters in a bib before drills for it count
function drillAim(player, t) {
  if (!t.appliesTo) return 1;
  if (isAllRounder(player)) return 1;    // every position's drill is hers
  const pref = preferredPos(player);
  if (t.appliesTo.includes(pref)) return 1;
  const plays = t.appliesTo.some((pos) => bibQuartersOf(player, pos) >= DRILL_PLAYED_QUARTERS);
  return plays ? Math.max(DRILL_OFF_BIB, bibEffort(player, t.appliesTo[0], pref)) : DRILL_OFF_BIB;
}

function trainPlayer(rng, player, dev, avail, teamSession, individual, track = null, mood = null, appetite = 1, bond = 1) {
  const results = [];
  const h = player.hidden;
  // Attitude to training: the dedicated ones get far more from the same hour,
  // and how she feels this week counts too. `bond`: a rival pushing her, or a
  // mentor helping her (relationsTraining).
  const ethicBase = (h ? h.application.training : 1.0) * moodUptake(mood) * bond;

  [teamSession, individual].forEach((key, slot) => {
    if (!key) return;
    /* `appetite`: how she takes the squad session being the same one again
       (sessionAppetite). Only the squad's session; her own focus is hers. */
    const ethic = slot === 0 ? ethicBase * appetite : ethicBase;
    const t = TRAINING[key];
    if (!t) return;
    /* A drill aimed at shooters does little for a goalkeeper. "Her position"
       is the bib she thinks of as hers; a drill for another bib she has been
       playing is worth her attitude's share (a girl who commits to wherever
       she is put, all of it; a specialist, little more than for a bib she
       never plays). */
    const aim = drillAim(player, t);
    const relevant = aim > DRILL_OFF_BIB;
    /* Her own focus counts for more, and doubling up gets the bonus in both
       slots (decided 3 Dec 2026, plan item G3). Each slot is evened out by its
       own scale (`squadScale`, `focusScale`), so doubling up cannot get round
       either. */
    const base = aim * (key === individual ? 1.35 : 1.0) * (slot === 0 ? (t.squadScale ?? 1) : (t.focusScale ?? 1));
    const weight = base * ethic;
    // Tired players get less from a session
    const fresh = clamp(avail.condition / 100, 0.5, 1);
    /* THE SESSION REPORT'S EVIDENCE. What went in, against what an ordinary
       girl in ordinary shape would have taken from the same hour (`nominal`),
       and the reasons it might have been less. Recorded only; it draws no
       random numbers, so training runs exactly as it did without it. */
    const tr = track ? (track[slot === 0 ? 'team' : 'indiv'] = {
      key, relevant, fresh, ethic, rate: h ? h.learning.rate : 1,
      nominal: 0, gain: 0, attrs: 0, near: 0, capped: false, habits: 0,
    }) : null;

    if (t.skills) {
      for (const [attr, amount] of Object.entries(t.skills)) {
        if (tr) {
          tr.attrs++;
          tr.nominal += amount * base * 10;
          const cap = h ? h.potential.byAttr[attr] : 20;
          if (cap !== undefined && cap - player.attr[attr] <= 2) tr.near++;
        }
        const rate = learningRate(player, attr, dev);
        if (rate <= 0) continue;
        const gain = amount * weight * rate * fresh * (7.5 + rng() * 5);
        if (tr) tr.gain += gain;
        dev.skillProg[attr] = (dev.skillProg[attr] || 0) + gain;
        if (dev.skillProg[attr] >= SKILL_PROGRESS) {
          dev.skillProg[attr] -= SKILL_PROGRESS;
          earnAttributePoint(player, attr);
          results.push({ kind: 'skill', attr, text: `${player.name}: ${attr} up to ${player.attr[attr]}.` });
        }
      }
    }

    if (t.understanding) {
      const uk = t.understanding;
      const cur = player.understanding[uk] ?? 0;
      const tierCap = h ? h.tierCap[uk] : 3;
      /* A session that also does skills work spends less of its time here. */
      const uw = t.understandingWeight ?? 1;
      if (tr) {
        tr.nominal += (base * uw * 12) / (1 + cur * 0.55);
        if (cur >= tierCap) tr.capped = true;
      }
      if (cur < tierCap) {
        const rate = understandingRate(player, dev);
        // Each tier is harder than the last
        const resist = 1 + cur * 0.55;
        const gain = (weight * uw * rate * fresh * (9 + rng() * 6)) / resist;
        if (tr) tr.gain += gain;
        const step = addUnderstandingProgress(player, dev, uk, gain);
        if (step.tiered) {
          results.push({
            kind: 'tier', uk,
            text: `${player.name} now understands ${UNDERSTANDING[uk].label.toLowerCase()}: "${UNDERSTANDING[uk].tiers[step.to]}"`,
          });
        }
      }
    }

    if (t.fixes) {
      const targets = player.lapses.filter((l) => t.fixes.includes(l));
      const fw = t.fixWeight ?? 1;
      if (tr) tr.habits = targets.length;
      for (const l of targets) {
        const rate = learningRate(player, null, dev);
        const gain = weight * fw * rate * fresh * (8 + rng() * 6);
        if (tr) { tr.nominal += base * fw * 11; tr.gain += gain; }
        dev.lapseProg[l] = (dev.lapseProg[l] || 0) + gain;
        if (dev.lapseProg[l] >= TIER_PROGRESS) {
          player.lapses = player.lapses.filter((x) => x !== l);
          player.weaknesses = player.lapses;
          delete dev.lapseProg[l];
          results.push({ kind: 'lapse', lapse: l, text: `${player.name} has stopped ${LAPSES[l].label.toLowerCase()}.` });
        }
      }
    }

    if (t.condCost) avail.condition = Math.max(20, avail.condition - t.condCost);
  });
  return results;
}


/* Match experience: minutes on court give slow, broad improvement,
   concentrated in whatever the player actually did.

   Most of it lands on her bib's key attributes; MATCH_SECONDARY_SHARE of it is
   spread thinly over everything else she did on court, so it is broad as
   well as concentrated. Work ethic counts at half weight (a dedicated girl
   gets more out of a match too, but less than out of a session). `mult` is
   what the match itself was worth: how many of her quarters counted, how
   involved she was and how hard the opposition (applyMatchExperienceByBib). */
const MATCH_SECONDARY_SHARE = 0.15;
const ATTR_KEYS = ['shooting', 'leading', 'holding', 'driving', 'accuracy', 'vision', 'feed',
  'marking', 'intercepting', 'rebounding', 'speed', 'stamina'];

function applyMatchExperience(rng, player, dev, quartersPlayed, pos, mult = 1, pref = preferredPos(player)) {
  const results = [];
  if (!quartersPlayed) return results;
  const h = player.hidden;
  const keys = POS_KEY_ATTRS[pos] || [];
  const others = ATTR_KEYS.filter((k) => !keys.includes(k) && player.attr[k] !== undefined);
  // Playing out of her best position teaches her less
  const apt = h ? h.aptitude[pos] ?? 1 : 1;
  /* How much of herself she puts into this bib: all of it in the one she
     thinks of as hers, and her attitude's share anywhere else. */
  const ethic = (h ? (1 + h.application.training) / 2 : 1) * bibEffort(player, pos, pref);
  const keyWeight = 1 - MATCH_SECONDARY_SHARE;
  const otherWeight = others.length ? MATCH_SECONDARY_SHARE * keys.length / others.length : 0;
  for (const attr of [...keys, ...others]) {
    const rate = learningRate(player, attr, dev);
    if (rate <= 0) continue;
    const share = keys.includes(attr) ? keyWeight : otherWeight;
    const gain = quartersPlayed * mult * share * ethic * rate * apt * (2.2 + rng() * 2.2);
    dev.skillProg[attr] = (dev.skillProg[attr] || 0) + gain;
    if (dev.skillProg[attr] >= SKILL_PROGRESS) {
      dev.skillProg[attr] -= SKILL_PROGRESS;
      earnAttributePoint(player, attr);
      // The news says she improved, not where: finding that out is the manager's job.
      results.push({ kind: 'skill', from: 'match', text: `${player.name}: ${attr} up to ${player.attr[attr]}.` });
    }
  }
  dev.matchMinutes += quartersPlayed * 12;
  addBibQuarters(player, pos, quartersPlayed);
  return results;
}

/* Match experience for every bib she wore, each with its own quarters. Two
   quarters at WA and two at C teach WA's attributes for two quarters and C's
   for two. It used to credit all four to one bib: the most-worn in matches,
   the first recorded at festivals. `spread` is the participation ledger's
   { pos: quarters }; any quarters it does not account for go to the most-worn
   bib, or to `fallbackPos` when there is no ledger. */
function applyMatchExperienceByBib(rng, player, dev, quartersPlayed, spread, fallbackPos, lesson = null) {
  const mult = matchLessonValue(quartersPlayed, lesson);
  /* Her bib as it stands before this match is counted into it, so the first
     bib in the loop cannot change what the next one is judged against. */
  const pref = preferredPos(player);
  const bibs = Object.entries(spread || {}).filter(([, q]) => q > 0).sort((a, b) => b[1] - a[1]);
  if (!bibs.length) return applyMatchExperience(rng, player, dev, quartersPlayed, fallbackPos, mult, pref);
  const counted = bibs.reduce((n, [, q]) => n + q, 0);
  if (quartersPlayed > counted) bibs[0][1] += quartersPlayed - counted;
  const results = [];
  for (const [pos, q] of bibs) results.push(...applyMatchExperience(rng, player, dev, q, pos, mult, pref));
  return results;
}

/* WHAT A MATCH WAS WORTH TO HER (development plan P3.1). Three things, each
   averaging about 1 so a season's match growth stays where it was:
   - Diminishing returns: her first quarter of a match teaches most and her
     fourth least (QUARTER_LESSON), so four quarters are worth exactly four,
     and a girl who comes on for one gets a little more from it.
   - Involvement: how much she did, judged for her bib against every other
     match in that bib (performanceScore, the recap's measure), 0.85–1.15.
   - Challenge: stronger opposition teaches more, weaker less, 0.9–1.2. */
const QUARTER_LESSON = [1.15, 1.05, 0.95, 0.85];

function matchLessonValue(quarters, lesson) {
  if (!quarters) return 0;
  let eff = 0;
  for (let i = 0; i < quarters; i++) eff += QUARTER_LESSON[Math.min(i, QUARTER_LESSON.length - 1)];
  let mult = eff / quarters;
  if (lesson) mult *= (lesson.involvement ?? 1) * (lesson.challenge ?? 1);
  return mult;
}

/* Involvement and challenge for one girl in one match, from the match's own
   ledger. `isHome` is the side she played for. */
function matchLesson(match, player, part, isHome) {
  const spread = part.positions || {};
  const main = Object.keys(spread).sort((a, b) => spread[b] - spread[a])[0] || player.pos;
  const score = performanceScore(player, part.stats, part.quarters, main);
  const involvement = 0.85 + 0.30 * clamp(score, 0, 1);
  const strength = (team, lineup) => {
    if (!team || !lineup) return 0;
    let sum = 0, n = 0;
    for (const pos of POS_ORDER) {
      const pl = team.players.find((x) => x.id === lineup[pos]);
      if (pl) { sum += positionRating(pl, pos); n++; }
    }
    return n ? sum / n : 0;
  };
  const ours = isHome ? strength(match.homeTeam, match.homeLineup) : strength(match.awayTeam, match.awayLineup);
  const theirs = isHome ? strength(match.awayTeam, match.awayLineup) : strength(match.homeTeam, match.homeLineup);
  const challenge = ours && theirs ? clamp(1 + 0.8 * (theirs / ours - 1), 0.9, 1.2) : 1;
  return { involvement, challenge };
}

const INSTRUCTION_KEYS = Object.keys(INSTRUCTIONS);


// Can she carry out this instruction? Returns 'executes' | 'stretched' | 'flounders'
/* What the lineup screen needs to draw one rung-ladder: where she is on an
   understanding key, what the next rung asks, and how close she is to it.
   Her hidden tierCap is deliberately not returned. A player who has reached
   her ceiling shows a bar that simply stops moving, and the coach notes are
   where that gets hinted at, same as every other hidden trait. */
function instructionLadder(player, dev, need) {
  const tiers = UNDERSTANDING[need].tiers;
  const tier = clamp(player.understanding[need] ?? 0, 0, 3);
  const raw = dev && dev.tierProg ? (dev.tierProg[need] || 0) : 0;
  const topped = tier >= 3;
  return {
    need,
    label: UNDERSTANDING[need].label,
    side: UNDERSTANDING[need].side,
    tier,
    now: tiers[tier],
    next: topped ? null : tiers[tier + 1],
    // Never reads 100 while there is still a rung above her: the bar filling
    // and the tier arriving are the same moment.
    percent: topped ? 100 : Math.min(99, Math.round((raw / TIER_PROGRESS) * 100)),
  };
}


/* Every brief a position may be given, grouped by the thing it teaches and
   ordered easiest rung first. */
function briefsForPosition(pos) {
  const groups = [];
  for (const need of UNDERSTANDING_KEYS) {
    const keys = INSTRUCTION_KEYS
      .filter((k) => INSTRUCTIONS[k].needs === need && INSTRUCTIONS[k].forPos.includes(pos))
      .sort((a, b) => INSTRUCTIONS[a].tier - INSTRUCTIONS[b].tier);
    if (keys.length) groups.push({ need, keys });
  }
  return groups;
}


/* ============================================================
   LEARNING THE PLAYBOOK

   A tactic is not selected, it is learned. Weeks of the squad's one session
   go into it, the rate depends on hidden aptitude, and until it lands it does
   nothing at all. That is the point: the manager sees a bar moving at a speed
   she did not choose and cannot read off any screen, and has to decide whether
   this is the girls' tactic or not.

   Two bars, in sequence. `progress` fills to TACTIC_LEARN and the tactic
   unlocks. After that the same session fills `sharpness`, which is how well
   they run it — the equivalent of tactical familiarity, keyed by tactic id.
   Sharpness fades slowly on anything not being drilled, floored so a learned
   tactic never becomes useless. You cannot keep everything sharp.
   ============================================================ */

const TACTIC_LEARN = 100;

const TACTIC_LEARN_RATE = 15;    // points a week at aptitude 1.0, difficulty 1.0

const TACTIC_SHARP_RATE = 13;

const TACTIC_FADE = 1.6;         // weekly decay on a learned tactic left alone

const TACTIC_FADE_FLOOR = 30;

const TACTIC_UNDERSTANDING = 8;  // understanding points a session gives the girls involved


function newPlaybook() {
  return {};
}


function playbookEntry(club, id) {
  if (!club.playbook) club.playbook = newPlaybook();
  let e = club.playbook[id];
  if (!e) {
    e = { progress: 0, learned: false, sharpness: 0, weeks: 0 };
    club.playbook[id] = e;
  }
  return e;
}


/* Whoever would actually be running this. The named seven where the manager
   has picked one, otherwise the girl who rates highest for the bib — which is
   the same guess the manager would make looking at the squad list. */
function tacticBibHolder(club, pos, lineup) {
  const named = lineup && lineup[pos];
  if (named) {
    const p = club.team.players.find((x) => x.id === named);
    if (p) return p;
  }
  let best = null, bestScore = -1;
  for (const p of club.team.players) {
    const s = positionRating(p, pos);
    if (s > bestScore) { bestScore = s; best = p; }
  }
  return best;
}


/* How quickly this group picks this up, 0..~1.25. Three hidden or
   semi-hidden things: positional aptitude, how fast she reads a game, and how
   much of the underlying idea she already has. None of the three is shown. */
function tacticAptitude(club, tactic, lineup) {
  let total = 0, n = 0;
  for (const pos of tactic.involves) {
    const p = tacticBibHolder(club, pos, lineup);
    if (!p) continue;
    const apt = (p.hidden && p.hidden.aptitude) ? (p.hidden.aptitude[pos] ?? 0.8) : 0.8;
    const grasp = tierFactor(p.understanding ? (p.understanding[tactic.teaches] ?? 0) : 0);
    total += apt * 0.50 + insightOf(p) * 0.28 + grasp * 0.32;
    n += 1;
  }
  return n ? total / n : 0.5;
}


/* One week of the squad session spent on one tactic. Returns news events in
   the same shape as trainPlayer's, so the training screen shows them alongside
   everything else. */
/* THE LEARNING ORDER.

   Netball is taught in layers and the tactics divide the same way. Level 1 is a
   movement primitive, something one girl does: a roll off, a front cut, a hold.
   Level 2 is a cooperative primitive, a short interaction between two or three
   of them: a give and go, a screen and free. Level 3 is a tactical pattern, an
   organisation lasting several actions: a centre pass setup, a circle rotation.

   You do not drill the pattern before the parts. A side that cannot change
   direction cannot run a split line, because the split IS a change of
   direction done by two girls at once. So a tactic names what it needs and the
   training screen will not offer it until those are learned.

   Returns the unmet prerequisites, in learning order, or an empty list. */
function tacticBlockedBy(club, tacticId) {
  const t = TACTICS[tacticId];
  if (!t || !t.needs || !t.needs.length) return [];
  return t.needs
    .filter((id) => !(club.playbook && club.playbook[id] && club.playbook[id].learned))
    .sort((a, b) => (TACTICS[a].level || 0) - (TACTICS[b].level || 0));
}

/* Everything she could put in front of the girls this week, easiest first.
   Within a level, by difficulty, so the ladder inside a level is honest too. */
function drillableTactics(club) {
  return Object.values(TACTICS)
    .filter((t) => !tacticBlockedBy(club, t.id).length)
    .sort((a, b) => (a.level || 0) - (b.level || 0) || (a.difficulty || 0) - (b.difficulty || 0))
    .map((t) => t.id);
}

function drillTacticSession(rng, club, tacticId, lineup) {
  const tactic = TACTICS[tacticId];
  if (!tactic) return [];

  /* A locked tactic is not a slow tactic, it is a wasted week. Say so rather
     than quietly making no progress, which is the failure a manager cannot
     see. */
  const blocked = tacticBlockedBy(club, tacticId);
  if (blocked.length) {
    return [{ kind: 'playbook',
      text: `${tactic.name} went nowhere. They need ${blocked.map((id) => TACTICS[id].name).join(' and ')} first.` }];
  }
  const e = playbookEntry(club, tacticId);
  const apt = tacticAptitude(club, tactic, lineup);
  const jitter = 0.85 + rng() * 0.3;
  const news = [];
  e.weeks += 1;

  if (!e.learned) {
    const before = Math.round(e.progress);
    e.progress = clamp(e.progress + (TACTIC_LEARN_RATE * apt / tactic.difficulty) * jitter, 0, TACTIC_LEARN);
    if (e.progress >= TACTIC_LEARN) {
      e.learned = true;
      e.sharpness = 35;
      news.push({ kind: 'playbook', text: `They have got it. ${tactic.name} is worth putting on the team sheet.` });
    } else {
      const after = Math.round(e.progress);
      news.push({
        kind: 'tactics',
        text: after > before
          ? `Worked on ${tactic.name.toLowerCase()} (${before}% → ${after}%).`
          : `Worked on ${tactic.name.toLowerCase()}. Nothing much stuck this week.`,
      });
    }
  } else {
    const before = Math.round(e.sharpness);
    e.sharpness = clamp(e.sharpness + (TACTIC_SHARP_RATE * apt) * jitter, 0, TACTIC_SHARP);
    const after = Math.round(e.sharpness);
    if (after > before) {
      news.push({ kind: 'tactics', text: `Sharpened up ${tactic.name.toLowerCase()} (${before} → ${after}).` });
    }
  }

  /* The fourth path into understanding progress, and like the other three it
     goes through addUnderstandingProgress rather than doing its own tier-up.
     Drilling a pattern teaches the idea underneath it, which is the honest
     result and stops the playbook being a separate game. */
  for (const pos of tactic.involves) {
    const p = tacticBibHolder(club, pos, lineup);
    if (!p) continue;
    const dev = club.dev[p.id];
    if (!dev) continue;
    const res = addUnderstandingProgress(p, dev, tactic.teaches, TACTIC_UNDERSTANDING * apt);
    if (res && res.tiered) {
      news.push({
        kind: 'tier',
        text: `${p.name}: ${UNDERSTANDING[tactic.teaches].label} — ${UNDERSTANDING[tactic.teaches].tiers[p.understanding[tactic.teaches]]}`,
      });
    }
  }

  // Everything else they know slips a little. You cannot drill it all.
  for (const [id, other] of Object.entries(club.playbook)) {
    if (id === tacticId || !other.learned) continue;
    other.sharpness = Math.max(TACTIC_FADE_FLOOR, other.sharpness - TACTIC_FADE);
  }

  return news;
}


/* Every learned tactic, optionally of one scope. */
function learnedTactics(club, scope) {
  if (!club || !club.playbook) return [];
  return TACTIC_KEYS.filter((id) => {
    const e = club.playbook[id];
    if (!e || !e.learned) return false;
    return !scope || TACTICS[id].scope === scope;
  });
}


/* What the training screen draws for one tactic. Deliberately returns no
   aptitude figure: the bar moves at the rate it moves at, and working out
   which girls make it move is the game. */
function tacticProgress(club, id) {
  const t = TACTICS[id];
  const e = (club.playbook && club.playbook[id]) || { progress: 0, learned: false, sharpness: 0, weeks: 0 };
  return {
    id,
    name: t.name,
    scope: t.scope,
    learned: !!e.learned,
    weeks: e.weeks || 0,
    percent: e.learned
      ? Math.round(e.sharpness)
      : Math.min(99, Math.round((e.progress / TACTIC_LEARN) * 100)),
  };
}


/* The manager's selections, cleaned against what she has actually learned.
   Called on the way into a match so a stale save or a tampered selection
   cannot field a tactic the squad has never practised. */
const MAX_SET_PLAYS = 3;


function validatePlaybookSelection(club, sel) {
  const s = sel || {};
  const has = (id, scope) => {
    const e = club.playbook && club.playbook[id];
    return !!(e && e.learned && TACTICS[id] && TACTICS[id].scope === scope);
  };
  const team = (s.team || []).filter((id) => has(id, 'team'));
  const plays = (s.plays || []).filter((id) => has(id, 'play')).slice(0, MAX_SET_PLAYS);
  const player = {};
  for (const pos of POS_ORDER) {
    const id = s.player ? s.player[pos] : null;
    if (!id || !has(id, 'player')) continue;
    if (!TACTICS[id].forPos.includes(pos)) continue;
    player[pos] = id;
  }
  const sharpness = {};
  for (const id of [...team, ...plays, ...Object.values(player)]) {
    sharpness[id] = (club.playbook[id] && club.playbook[id].sharpness) || 0;
  }
  return { team, plays, player, sharpness };
}

const ROT_CROSS_NEAR = 2.6;      // how close the two shooters count as crossing

const ROT_HEDGE = 1.00;


/* ============================================================
   THE REHEARSAL

   The idealised version, for the training screen. It runs the same step
   interpreter the match runs, at quality 1.0, against a defence that marks
   honestly but does not cheat. The design note said the data and the resolver
   were ready and only the rendering was missing; this is the missing piece,
   and it deliberately reuses `snapshot()` so the training animation and the
   match replays are the same frames drawn by the same component.

   It is a throwaway match object. Nothing here touches a career.
   ============================================================ */

const REHEARSAL_SEED = 20260726;

const REHEARSAL_MAX_FRAMES = 150;

const REHEARSAL_SPEED = 5.4;        // m/s, idealised

const REHEARSAL_CHASE = 0.88;       // honest pace, not a sprint

const REHEARSAL_LAG = 5;            // frames of reaction delay (0.5s)

const REHEARSAL_MARK_GAP = 1.05;


function rehearsalLineup(team) {
  const lu = emptyLineup();
  const used = new Set();
  for (const pos of POS_ORDER) {
    const best = team.players
      .filter((p) => !used.has(p.id))
      .sort((a, b) => positionRating(b, pos) - positionRating(a, pos))[0];
    lu[pos] = best.id;
    used.add(best.id);
  }
  return lu;
}


/* Move one cooperative defender.

   She marks honestly — goal-side of her attacker at a fixed gap — but she
   reacts to where the attacker WAS, not where she is. That reaction delay is
   the whole reason the animation teaches anything. Chasing the live position
   at 80% speed keeps a defender glued to within a metre no matter how sharp
   the cut, so the first version of this showed eleven tactics all producing
   the same 1.05m of nothing. Lagged, a straight run buys the attacker almost
   nothing and a hard change of direction buys her three or four metres, which
   is exactly the distinction every one of these tactics turns on.

   It is not a contest and it is not the match model. It is an honest defender
   who is half a second behind, which is what a good tactic makes of her. */
function rehearsalDefend(m, d, history) {
  const opp = m.home.find((a) => a.pos === OPPOSITE[d.pos]);
  if (!opp) return;
  const seen = history.get(opp.pos) || opp;
  const gx = HOME_POST.x - seen.x, gy = HOME_POST.y - seen.y;
  const gm = Math.hypot(gx, gy) || 1;
  const tgt = { x: seen.x + (gx / gm) * REHEARSAL_MARK_GAP, y: seen.y + (gy / gm) * REHEARSAL_MARK_GAP };
  rehearsalMove(d, tgt, REHEARSAL_SPEED * REHEARSAL_CHASE);
}


/* Mirrors the hard safety clamps at the bottom of stepMovement: a bib may not
   finish a step in a third or a circle it is barred from. Without the circle
   half of this the rehearsal put wing defence inside the shooting circle while
   following her attacker to the edge of it. */
function rehearsalMove(a, tgt, speed) {
  const [lo, hi] = legalRange(a.pos, a.isHome);
  const tx = clamp(tgt.x, 0.5, COURT_W - 0.5);
  const ty = clamp(tgt.y, lo + 0.4, hi - 0.4);
  const dx = tx - a.x, dy = ty - a.y;
  const d = Math.hypot(dx, dy);
  if (d > 0.02) {
    const step = Math.min(d, speed * TICK);
    a.x += (dx / d) * step;
    a.y += (dy / d) * step;
  }
  a.y = clamp(a.y, lo + 0.35, hi - 0.35);
  a.x = clamp(a.x, 0.45, COURT_W - 0.45);
  const atkPost = a.isHome ? HOME_POST : AWAY_POST;
  const defPost = a.isHome ? AWAY_POST : HOME_POST;
  for (const [post, allowed] of [[atkPost, POSITIONS[a.pos].attackCircle], [defPost, POSITIONS[a.pos].defCircle]]) {
    if (allowed || dist(a, post) >= CIRCLE_R + 0.15) continue;
    const ox = a.x - post.x, oy = a.y - post.y;
    const om = Math.hypot(ox, oy) || 1;
    a.x = clamp(post.x + (ox / om) * (CIRCLE_R + 0.2), 0.45, COURT_W - 0.45);
    a.y = clamp(post.y + (oy / om) * (CIRCLE_R + 0.2), lo + 0.35, hi - 0.35);
  }
}


/* Which annotation belongs to this frame: the one attached to the highest step
   the key role has reached. */
function rehearsalAnnotation(script, stepOfKeyRole) {
  const notes = (script.teaches && script.teaches.annotations) || [];
  let best = null;
  for (const n of notes) if (n.atStep <= stepOfKeyRole) best = n;
  return best ? best.text : (notes[0] ? notes[0].text : null);
}


function rehearseTactic(id) {
  const t = TACTICS[id];
  if (!t) return null;
  const script = t.scope === 'play' ? t.play : t.demo;
  if (!script) return null;

  const home = makeTeam(REHEARSAL_SEED, 'Us', 11.2, '#E2483D');
  const away = makeTeam(REHEARSAL_SEED + 7, 'Them', 11.2, '#2F6FA8');
  const lu = rehearsalLineup(home);
  const m = createMatch(home, away, DEFAULT_TACTICS, REHEARSAL_SEED, lu, {}, null, {});

  // Start everyone in attacking shape rather than at a centre pass, so the
  // picture the manager sees is the one the tactic is actually about.
  const opening = script.phase === 'centre' ? 'centre' : 'attack';
  m.phase = opening === 'centre' ? 'centre' : 'open';
  for (const a of m.home) {
    const b = baseTarget(a.pos, opening, true);
    a.x = b.x; a.y = b.y; a.fatigue = 0;
  }
  for (const d of m.away) {
    const opp = m.home.find((a) => a.pos === OPPOSITE[d.pos]);
    if (!opp) { const b = baseTarget(d.pos, opening === 'centre' ? 'centre' : 'defend', false); d.x = b.x; d.y = b.y; continue; }
    const gx = HOME_POST.x - opp.x, gy = HOME_POST.y - opp.y;
    const gm = Math.hypot(gx, gy) || 1;
    d.x = clamp(opp.x + (gx / gm) * REHEARSAL_MARK_GAP, 0.5, COURT_W - 0.5);
    const [lo, hi] = legalRange(d.pos, false);
    d.y = clamp(opp.y + (gy / gm) * REHEARSAL_MARK_GAP, lo + 0.4, hi - 0.4);
    d.fatigue = 0;
  }

  // Whoever starts with the ball: the first role with a feed step, else C.
  const feeder = script.roles.find((r) => r.steps.some((s) => s.action === 'feed'));
  let holder = m.home.find((a) => a.pos === (feeder ? feeder.pos : 'C')) || m.home[0];
  m.ballCarrier = holder;
  m.ball = { x: holder.x, y: holder.y };
  m.possession = 'home';

  m.demoPlays = { [script.id]: script };
  const roleStates = {};
  for (const role of script.roles) roleStates[role.pos] = { step: 0, stepTick: 0, quality: 1 };
  m.activePlay = { playId: script.id, startedTick: 0, roleStates };

  const keyRole = (script.teaches && script.teaches.keyMoment && script.teaches.keyMoment.role)
    || script.orchestrator;
  const frames = [];
  const captions = [];
  let flight = null;
  let keyFrame = 0;
  let bestGap = 0;

  const trail = [];   // ring of past attacker positions, for the defence's lag

  for (let i = 0; i < REHEARSAL_MAX_FRAMES; i++) {
    trail.push(new Map(m.home.map((a) => [a.pos, { x: a.x, y: a.y }])));
    if (trail.length > REHEARSAL_LAG + 1) trail.shift();
    const seen = trail[0];

    // 1. The interpreter, exactly as the match runs it.
    for (const a of m.home) {
      const tgt = setPlayTarget(m, a);
      if (a === holder && !flight) continue;             // footwork: she may pivot only
      if (tgt) rehearsalMove(a, tgt, REHEARSAL_SPEED);
    }
    for (const d of m.away) rehearsalDefend(m, d, seen);
    m.clock += TICK;

    // 2. The ball. A role entering a `feed` step throws to its target.
    if (!flight) {
      const wanted = setPlayReceiver(m, holder);
      if (wanted && wanted !== holder) {
        flight = { from: { x: holder.x, y: holder.y }, to: wanted, t: 0, dur: 0.45 };
      } else {
        m.ball = { x: holder.x, y: holder.y };
      }
    }
    if (flight) {
      flight.t += TICK;
      const p = clamp(flight.t / flight.dur, 0, 1);
      m.ball = {
        x: flight.from.x + (flight.to.x - flight.from.x) * p,
        y: flight.from.y + (flight.to.y - flight.from.y) * p,
      };
      m.ballCarrier = null;
      if (p >= 1) { holder = flight.to; m.ballCarrier = holder; flight = null; }
    }

    // 3. Record.
    const ks = m.activePlay.roleStates[keyRole];
    const step = ks ? ks.step : 0;
    if (script.teaches && script.teaches.keyMoment && step === script.teaches.keyMoment.step && !keyFrame) {
      keyFrame = frames.length;
    }
    const target = m.home.find((a) => a.pos === (script.teaches && script.teaches.keyMoment ? script.teaches.keyMoment.role : keyRole));
    if (target) {
      const mk = m.away.find((d) => d.pos === OPPOSITE[target.pos]);
      if (mk) bestGap = Math.max(bestGap, dist(target, mk));
    }
    frames.push(snapshot(m));
    captions.push(rehearsalAnnotation(script, step));

    const done = script.roles.every((role) => {
      const rs = m.activePlay.roleStates[role.pos];
      return !rs || rs.step >= role.steps.length;
    });
    if (done) break;
  }

  return {
    id,
    name: t.name,
    scope: t.scope,
    frames,
    captions,
    keyFrame,
    bestGap,
    explain: t.explain,
    when: t.when,
    involves: t.involves,
    coordinator: t.coordinator,
    teaches: t.teaches,
  };
}


/* ---------- Tactics ---------- */
/* ============================================================
   TACTICS

   Three dimensions, and a team learns each combination separately.
   A plan you have drilled all season is executed sharply; one you
   have never practised leaves players hesitating and out of shape.
   ============================================================ */

const ATTACK_STYLES = {
  patient: {
    label: 'Patient build-up',
    text: 'Work the ball up the court, wait for a clean option into the circle.',
    good: 'The safer way to play, and it pulls a zone apart.',
    bad: 'Close marking, and pressure on the feed most of all, give it no time.',
  },
  fast: {
    label: 'Fast break',
    text: 'Move it forward at every opportunity, take the early feed.',
    good: 'Gets the ball in before pressure on the feed can set, and a step ahead of close markers.',
    bad: 'Riskier passes, and a zone that holds its shape will pick them off.',
  },
};


const DEFENCE_STYLES = {
  oneOnOne: {
    label: 'One on one',
    text: 'Every player marks her opposite number and stays with her.',
    good: 'Reliable, and it gives patient build-up no time.',
    bad: 'A quick side can get a step on her, and one player beaten leaves a hole.',
    beats: 'patient',
  },
  zone: {
    label: 'Zone defence',
    text: 'Hold shape and defend space rather than a person.',
    good: 'Holds its shape against a fast break, and covers weak markers.',
    bad: 'A patient side can pull it apart and find the gap.',
    beats: 'fast',
  },
  pressureFeed: {
    label: 'Pressure the feed',
    text: 'Crowd the circle edge and attack the pass in.',
    good: 'Strangles a patient side that has to feed the circle.',
    bad: 'A quick side gets the ball in before the pressure can set.',
    beats: 'patient',
  },
};




function tacticsLabel(t) {
  return `${ATTACK_STYLES[t.attackStyle].label} · ${DEFENCE_STYLES[t.defenceStyle].label}`;
}


/* Familiarity runs 0-100 per combination. Drilling in training raises the
   one you practise and very slowly erodes the others.                    */
function newFamiliarity() {
  // A side starts knowing its default shape reasonably well and nothing else
  return { [tacticsKey(DEFAULT_TACTICS)]: 62 };
}


/* What a week's drilling of the plan adds (plus up to 4), and what playing
   it adds after the match. Playing a plan is how a side really learns it:
   each quarter in it adds PLAN_MATCH_PER_QUARTER, and every girl on court
   carrying an instruction from the sideline adds PLAN_MATCH_PER_BRIEF for the
   quarter, because each one is the coach working the plan through her. A
   whole match with no instructions is worth about two-thirds of a week's
   drilling; with all seven girls instructed, more than a week's drilling.
   The gain tapers as the plan gets close to PLAN_MATCH_CAP, and only training
   takes it past that to second nature. (It was 1.25 a quarter, capped at 80,
   so a side playing one plan every week stopped improving at it after a
   few matches.) */
const PLAN_DRILL_AMOUNT = 14;
const PLAN_MATCH_PER_QUARTER = 2.5;
const PLAN_MATCH_PER_BRIEF = 0.35;
const PLAN_MATCH_CAP = 92;

/* What one match adds to a plan the side played, before the cap. */
function planMatchGain(now, quarters, briefs = 0) {
  const raw = PLAN_MATCH_PER_QUARTER * quarters + PLAN_MATCH_PER_BRIEF * briefs;
  const room = Math.max(0, PLAN_MATCH_CAP - now);
  // Full value well short of the cap, tapering over the last 25 points.
  return Math.min(room, raw * Math.min(1, Math.max(0.25, room / 25)));
}

function drillTactic(fam, t, amount) {
  /* Fold any saved three-part keys (with the retired attacking channel) into
     the two-part ones first, keeping the best of each. */
  const merged = planFamiliarities(fam);
  for (const key of Object.keys(fam)) delete fam[key];
  Object.assign(fam, merged);
  const k = tacticsKey(t);
  fam[k] = clamp((fam[k] || 0) + amount, 0, 100);
  // The others fade a little: you cannot drill everything
  for (const other of Object.keys(fam)) {
    if (other === k) continue;
    fam[other] = clamp(fam[other] - amount * 0.14, 0, 100);
  }
  return fam;
}




/* ---------- Scouting the opposition ----------
   What a manager could reasonably know before a match: the shape they
   usually play, and which of their players has been hurting people. Drawn
   from the season's record, so early in a season it is thin.           */
function scoutReport(club, league) {
  /* Their plan is what the manager remembers from the last time she played
     them, if she has. It may have changed since. */
  const mem = rememberedPlan(league, club);
  const t = mem ? mem.plan : null;
  const played = club.record ? club.record.p : 0;

  // Dangerous players: best in the squad on the numbers that matter,
  // weighted by what they have actually done this season.
  const stats = club.seasonStats || {};
  const rate = (p, keys) => {
    const s = stats[p.id];
    const form = s ? (s.goals * 1.1 + s.intercepts * 2.4 + s.assists * 1.5) / Math.max(1, s.matches) : 0;
    const ability = keys.reduce((a, k) => a + p.attr[k], 0) / keys.length;
    return ability + form * 0.9;
  };
  const shooters = club.team.players
    .filter((p) => p.pos === 'GS' || p.pos === 'GA')
    .map((p) => ({ p, score: rate(p, ['shooting', 'holding', 'accuracy']) }))
    .sort((a, b) => b.score - a.score);
  const defenders = club.team.players
    .filter((p) => ['GK', 'GD', 'WD'].includes(p.pos))
    .map((p) => ({ p, score: rate(p, ['intercepting', 'marking', 'rebounding']) }))
    .sort((a, b) => b.score - a.score);
  const feeders = club.team.players
    .filter((p) => p.pos === 'WA' || p.pos === 'C')
    .map((p) => ({ p, score: rate(p, ['feed', 'vision', 'accuracy']) }))
    .sort((a, b) => b.score - a.score);

  const threats = [];
  const describe = (entry, role) => {
    if (!entry) return;
    const s = stats[entry.p.id];
    let line;
    if (role === 'shooter') {
      line = s && s.goals > 0
        ? `${s.goals} goals in ${s.matches} match${s.matches === 1 ? '' : 'es'}`
        : 'their main scoring threat';
    } else if (role === 'defender') {
      line = s && s.intercepts > 0
        ? `${s.intercepts} interceptions so far`
        : 'reads the game well';
    } else {
      line = s && s.assists > 0
        ? `${s.assists} assists so far`
        : 'supplies the circle';
    }
    threats.push({
      player: entry.p, role, line,
      tall: heightBand(entry.p).z >= 1.4,
      // Only worth flagging when it is the unusual one. A scout who wrote
      // "right-handed" next to every name would be telling you nothing.
      hand: handOf(entry.p),
      leftHanded: handOf(entry.p) === 'L',
    });
  };
  describe(shooters[0], 'shooter');
  describe(defenders[0], 'defender');
  describe(feeders[0], 'feeder');

  // How to think about their shape, if it is known
  const counters = [];
  if (!t) {
    // Nothing to say about a plan the manager has never seen.
  } else if (t.attackStyle === 'fast') {
    counters.push('They move it forward quickly. A zone holds its shape against that; pressure on the feed is what they would like you to try.');
  } else {
    counters.push('They build patiently. Pressure on the feed, or close one-on-one marking, gives them no time; a zone gives them the gaps they are looking for.');
  }
  if (!t) {
    // As above.
  } else if (t.defenceStyle === 'zone') {
    counters.push('They defend space rather than players, so patient build-up will find the gap sooner than forcing it.');
  } else if (t.defenceStyle === 'pressureFeed') {
    counters.push('They crowd the circle edge. Moving the ball quickly gets it in before that pressure can set.');
  } else {
    counters.push('They mark one-on-one, so a fast break can beat a defender before her cover arrives.');
  }

  return {
    club, tactics: t, played,
    seen: mem ? whenRemembered(league, mem) : null,
    confidence: played === 0 ? 'none' : played < 4 ? 'thin' : played < 8 ? 'fair' : 'good',
    threats, counters,
    form: club.record ? `${club.record.w}W ${club.record.d}D ${club.record.l}L` : null,
  };
}


/* ============================================================
   WHO YOU PLAY AGAINST

   At U13 the league is other south Manchester clubs — the sides you
   would actually meet on a Saturday. As the team climbs, the pool
   widens: Greater Manchester, then the north west, then nationally.
   Your own club travels with you; the opposition does not.
   ============================================================ */

const CLUB_POOLS = {
  // Tier 1: U13. South Manchester and north Cheshire.
  local: {
    label: 'South Manchester',
    clubs: [
      'Marple Meadows', 'Hazelford Hawks', 'Didsbury Darts', 'Alderley Arrows',
      'Bramhall Blues', 'Cheadle Comets', 'Poynton Pumas', 'Withington Wasps',
      'Sale Sparks', 'Heaton Harriers', 'Gatley Green', 'Romiley Rockets',
    ],
  },
  // Tier 2: U15. The rest of Greater Manchester comes into range.
  county: {
    label: 'Greater Manchester',
    clubs: [
      'Oldham Owls', 'Bolton Blaze', 'Salford Storm', 'Bury Bullets',
      'Rochdale Raptors', 'Wigan Wildcats', 'Stockport Saints', 'Trafford Titans',
      'Tameside Thistles', 'Middleton Meteors', 'Radcliffe Rangers', 'Eccles Eagles',
    ],
  },
  // Tier 3: U17. National Performance League — the north west.
  regional: {
    label: 'North West',
    clubs: [
      'Liverpool Lightning', 'Preston Phoenix', 'Chester Chargers', 'Lancaster Lions',
      'Blackburn Bears', 'Warrington Waves', 'Crewe Crusaders', 'Carlisle Comets',
      'Burnley Bolts', 'Southport Sabres', 'Macclesfield Falcons', 'Kendal Kestrels',
    ],
  },
  // Tier 4: Seniors. The whole country.
  national: {
    label: 'National',
    clubs: [
      'Loughborough Lightning', 'Surrey Storm', 'Bath Pulse', 'Leeds Rhinos Netball',
      'Cardiff Dragons', 'Glasgow Sirens', 'Birmingham Bees', 'Nottingham Forest Netball',
      'Newcastle Nova', 'Bristol Belles', 'Sheffield Steelers', 'Norwich Nightjars',
    ],
  },
};


function poolForTier(tier) {
  return tier <= 1 ? 'local' : tier === 2 ? 'county' : tier === 3 ? 'regional' : 'national';
}


/* Opposition strength climbs with the tier: a good U13 side would be
   well out of its depth against Super League opposition.              */
function tierStrengthBand(tier, division) {
  // Tier 1 D2 sits deliberately low: it is where a struggling U13 side starts,
  // and she should be able to compete in it from week one.
  const base = tier === 1 ? 9.4 : tier === 2 ? 10.8 : tier === 3 ? 12.2 : 13.6;
  // The upper division of any tier is harder than the lower
  const divBump = division === 'NSL' ? 1.8 : division === 'D1' ? 0.8 : 0;
  return base + divBump;
}


/* Build a fresh set of opponents for a new competition, keeping the
   managed club and replacing everyone else.                          */
function rebuildOpposition(rng, league, tier, division, bandSuffix) {
  const you = playerClub(league);
  const poolKey = poolForTier(tier);
  const pool = CLUB_POOLS[poolKey];

  // Clubs already used, so a side does not appear twice in a career
  league.seenClubs = league.seenClubs || [];
  // A name the manager chose herself is kept as she typed it (see renameClub).
  const yourBase = you.baseName || you.name.replace(/ (Juniors|U15s|U17s|Seniors)$/, '');

  const available = pool.clubs.filter((n) => n !== yourBase);
  // Prefer ones she has not met, but fall back rather than run dry
  const unseen = available.filter((n) => !league.seenClubs.includes(n));
  const source = unseen.length >= league.clubs.length - 1 ? unseen : available;

  const picked = [];
  const taken = new Set();
  while (picked.length < league.clubs.length - 1 && picked.length < source.length) {
    const n = source[Math.floor(rng() * source.length)];
    if (taken.has(n)) continue;
    taken.add(n);
    picked.push(n);
  }
  for (const n of picked) if (!league.seenClubs.includes(n)) league.seenClubs.push(n);

  const centre = tierStrengthBand(tier, division);
  const spread = tier === 1 ? 2.3 : tier === 2 ? 2.0 : 1.8;

  // Ids must not collide with the managed club, whose id depends on which
  // club she chose at the start. Number them from a counter that only ever
  // goes up across a career.
  league.clubSeq = league.clubSeq || league.clubs.length;
  const fresh = [you];
  picked.forEach((name, i) => {
    // Spread strengths around the band so there is a real table
    const t = picked.length > 1 ? i / (picked.length - 1) : 0.5;
    const strength = clamp(centre - spread + t * spread * 2 + (rng() - 0.5) * 0.7, 4, 19);
    const club = {
      id: `club-${league.clubSeq++}`,
      name: bandSuffix ? `${name} ${bandSuffix}` : name,
      colour: CLUB_COLOURS.filter((c) => c !== you.colour)[i % (CLUB_COLOURS.length - 1)],
      isPlayer: false,
      strength,
      team: null,
      avail: {},
      dev: {},
      morale: {},
      record: { p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 },
      seasonStats: {},
    };
    club.team = makeTeam(Math.floor(rng() * 1e9), club.name, strength, club.colour);
    for (const p of club.team.players) {
      club.avail[p.id] = newAvailability();
      club.dev[p.id] = newDevelopment(p);
      club.morale[p.id] = newMorale();
      // Ages across the band the competition is played at
      setAge(rng, p, bandAgeFor(p, tier));
    }
    fresh.push(club);
  });

  // Give the new sides tactical identities
  assignClubTactics(rng, fresh, league.seasonNo || 1);
  // The managed club keeps its own familiarity and plan
  fresh[0].isPlayer = true;
  league.clubs = fresh;
  league.poolKey = poolKey;
  return { poolLabel: pool.label, newClubs: picked };
}


/* ============================================================
   MATCH ENGINE
   ============================================================ */

/* AI COACHES AND THEIR PLANS.

   An AI side has a usual plan, drilled to its coach's standard (`planCap`,
   70-92). Now and then a coach changes it: over the summer, about one in
   three, having worked on the new one in pre-season; and during a season, a
   side that has lost three in a row may try something else, though not twice
   within five weeks. A new plan starts underdrilled and comes on by
   AI_PLAN_GROWTH a week, and the old habit fades as it does, so a side that
   has just changed is muddled for a while, the same as the manager's would
   be. This is also what makes the manager's memory of an opponent worth
   having and not the same as knowing. */
const AI_PLAN_GROWTH = 4;
const AI_PLAN_COOLDOWN = 5;
const AI_STYLES = { attack: ['patient', 'fast'], defence: ['oneOnOne', 'zone', 'pressureFeed'] };

function aiPlanCap(club) {
  if (club.planCap == null) club.planCap = Math.max(70, Math.round(planHabit(club.familiarity || {})));
  return club.planCap;
}

function aiChangePlan(rng, league, club, both, start) {
  const t = club.tactics || DEFAULT_TACTICS;
  const next = { ...t };
  const changeAttack = both || rng() < 0.4;
  const changeDefence = both || !changeAttack;
  if (changeAttack) next.attackStyle = AI_STYLES.attack.find((a) => a !== t.attackStyle);
  if (changeDefence) {
    const others = AI_STYLES.defence.filter((d) => d !== t.defenceStyle);
    next.defenceStyle = others[Math.floor(rng() * others.length)];
  }
  club.tactics = next;
  const fam = planFamiliarities(club.familiarity || {});
  const k = tacticsKey(next);
  fam[k] = Math.max(fam[k] || 0, start + rng() * 14);
  club.familiarity = fam;
  club.planChanged = { seasonNo: league.seasonNo, week: league.week };
}

/* Each week: the side settles into its plan by playing it, the coach drills
   it if she gave the week to it, and a side on a bad run may change it.
   AI_PLAN_GROWTH is what playing the plan teaches, every week, as
   `planMatchGain` gives the manager's side after each match; it is not a
   week's training. Drilling it is (`aiWeekSlot`), at the manager's rate. */
function aiPlanWeek(rng, league, club, slot = null) {
  const cap = aiPlanCap(club);
  const plan = club.tactics || DEFAULT_TACTICS;
  club.familiarity = planFamiliarities(club.familiarity || {});
  const now = familiarityOf(club.familiarity, plan);
  const grow = AI_PLAN_GROWTH + (slot === 'plan' ? PLAN_DRILL_AMOUNT + rng() * 4 : 0);
  if (now < cap) drillTactic(club.familiarity, plan, Math.min(grow, cap - now));
  if (league.week < 5) return;
  const last = club.planChanged;
  if (last && last.seasonNo === league.seasonNo && league.week - last.week < AI_PLAN_COOLDOWN) return;
  const mine = (league.results || []).filter((r) => r.homeId === club.id || r.awayId === club.id).slice(-3);
  const lostThree = mine.length === 3 && mine.every((r) => (r.homeId === club.id
    ? r.score.home < r.score.away : r.score.away < r.score.home));
  if (lostThree && rng() < 0.2) aiChangePlan(rng, league, club, false, 52);
}

/* AI COACHES AND THEIR PLAYBOOKS.

   Every AI side used to know all five set plays from its first match, at a
   sharpness equal to its plan familiarity, while the manager started with
   none: about four goals a match she could do nothing about. Now each AI club
   has its own playbook (`club.aiPlaybook`: the set plays it knows and how
   sharp each is, and the one it is learning) and builds it the way the
   manager does, in the weeks it gives to the playbook (`aiWeekSlot`, about a
   third of them): about one new play every two or three seasons, a little
   faster for a better coach. A play gets sharper in the weeks it is drilled,
   the others slip, and everything fades a little over the summer. A club met
   partway through a career gets a playbook to suit how far into it it is. */
const AI_SET_PLAYS = ['split_line', 'clear_and_drive', 'feed_the_pocket', 'overload_double_drive', 'screen_and_free'];
const AI_PLAY_START = 40;         // sharpness when first learned

function aiPlaybookOf(rng, league, club) {
  if (club.aiPlaybook) return club.aiPlaybook;
  const cap = aiPlanCap(club);
  const order = [...AI_SET_PLAYS].sort(() => rng() - 0.5);
  const n = clamp(Math.round(1 + (cap >= 82 ? 1 : 0) + ((league.seasonNo || 1) - 1) * 0.4), 1, AI_SET_PLAYS.length);
  const plays = {};
  for (const id of order.slice(0, n)) plays[id] = Math.round(45 + rng() * Math.max(0, cap - 45) * 0.7);
  club.aiPlaybook = { plays, learning: order[n] ? { id: order[n], progress: Math.round(rng() * 40) } : null };
  return club.aiPlaybook;
}

/* A week the coach gave to the playbook (`aiWeekSlot`), on the manager's
   rules: one play a week, learned at TACTIC_LEARN_RATE or sharpened at
   TACTIC_SHARP_RATE by the aptitude of the girls who run it, the rest slipping
   by TACTIC_FADE, and the girls involved learning the idea underneath it. It
   used to learn one play and sharpen every play it knew every week, alongside
   a squad session and plan drilling: three weeks' work in one, which no
   manager could match (development notes R4). Sharpness still stops at the
   coach's standard. */
function aiPlaybookWeek(rng, league, club, slot = 'playbook') {
  const pb = aiPlaybookOf(rng, league, club);
  if (slot !== 'playbook') return;
  const cap = aiPlanCap(club);
  const known = Object.keys(pb.plays);
  const dullest = known.reduce((a, b) => (a == null || pb.plays[b] < pb.plays[a] ? b : a), null);
  /* Learn the next play unless one it knows has gone dull. */
  const learn = pb.learning && (dullest == null || pb.plays[dullest] >= cap * 0.75 || rng() < 0.4);
  const id = learn ? pb.learning.id : dullest;
  const t = id && TACTICS[id];
  if (!t) return;
  const apt = tacticAptitude(club, t, null);
  const jitter = 0.85 + rng() * 0.3;
  if (learn) {
    pb.learning.progress += (TACTIC_LEARN_RATE * apt / (t.difficulty || 1)) * jitter;
    if (pb.learning.progress >= 100) {
      pb.plays[id] = AI_PLAY_START;
      const next = AI_SET_PLAYS.find((k) => !(k in pb.plays));
      pb.learning = next ? { id: next, progress: 0 } : null;
    }
  } else {
    pb.plays[id] = Math.min(cap, pb.plays[id] + TACTIC_SHARP_RATE * apt * jitter);
  }
  for (const other of known) if (other !== id) pb.plays[other] = Math.max(TACTIC_FADE_FLOOR, pb.plays[other] - TACTIC_FADE);
  for (const pos of t.involves || []) {
    const p = tacticBibHolder(club, pos, null);
    if (p && club.dev[p.id] && t.teaches) addUnderstandingProgress(p, club.dev[p.id], t.teaches, TACTIC_UNDERSTANDING * apt);
  }
}

/* WHAT AN AI COACH DOES WITH HER WEEK. The manager has one slot: a squad
   session, a week on the team plan, or a week on the playbook. An AI coach
   now has the same one (development notes R4: her side must make the same
   choices and compromises). A side that has just changed plan drills it, a
   careful coach sooner; otherwise she gives about a third of her weeks to the
   playbook, a careful coach a little more, and the rest to squad sessions.
   Every girl still gets her own focus every week, as the manager's do. */
const AI_PLAYBOOK_SHARE = 0.25;
function aiWeekSlot(rng, league, club) {
  const q = coachQuality(club.team);
  const cap = aiPlanCap(club);
  const now = familiarityOf(planFamiliarities(club.familiarity || {}), club.tactics || DEFAULT_TACTICS);
  let slot = 'session';
  if (now < cap - 12 && rng() < 0.4 + 0.5 * q) slot = 'plan';
  else if (rng() < AI_PLAYBOOK_SHARE + 0.2 * q) slot = 'playbook';
  club.aiWeek = { seasonNo: league.seasonNo, week: league.week, slot };
  return slot;
}

function aiPlaybookSeasonEnd(rng, league, club) {
  const pb = aiPlaybookOf(rng, league, club);
  for (const id of Object.keys(pb.plays)) pb.plays[id] = Math.max(30, pb.plays[id] * 0.85);
}

/* Over the summer: some coaches change shape, and work on it in pre-season.
   Every side's other plans fade over the break. */
function aiPlanSeasonEnd(rng, league, club) {
  aiPlanCap(club);
  const fam = planFamiliarities(club.familiarity || {});
  const k = tacticsKey(club.tactics || DEFAULT_TACTICS);
  for (const key of Object.keys(fam)) if (key !== k) fam[key] *= 0.75;
  club.familiarity = fam;
  if (rng() < 0.35) aiChangePlan(rng, league, club, rng() < 0.3, 64);
}

/* WHAT THE MANAGER REMEMBERS about other sides' plans: how each opponent set
   up the last time she played them, and when. She cannot know a side's plan
   before she has met it, and what she remembers may be out of date. */
function rememberPlan(league, club, plan, seasonNo, week) {
  if (!club || !plan) return;
  league.planMemory = league.planMemory || {};
  league.planMemory[club.id] = {
    plan: { attackStyle: plan.attackStyle, defenceStyle: plan.defenceStyle }, seasonNo, week,
  };
}

function rememberedPlan(league, club) {
  return (league && league.planMemory && club && league.planMemory[club.id]) || null;
}

/* "week 4", "last season", "season 2". */
function whenRemembered(league, mem) {
  if (!mem) return '';
  if (mem.seasonNo === league.seasonNo) return `week ${mem.week} this season`;
  if (mem.seasonNo === league.seasonNo - 1) return `week ${mem.week} last season`;
  return `season ${mem.seasonNo}`;
}

/* Give every AI club a tactical identity, so scouting means something. */
function assignClubTactics(rng, clubs, seasonNo = 1) {
  for (const c of clubs) {
    if (c.isPlayer) { c.tactics = { ...DEFAULT_TACTICS }; c.familiarity = newFamiliarity(); continue; }
    const atk = rng() < 0.45 ? 'fast' : 'patient';
    const def = rng() < 0.42 ? 'oneOnOne' : rng() < 0.7 ? 'zone' : 'pressureFeed';
    c.tactics = { attackStyle: atk, defenceStyle: def };
    // AI sides know their own plan well; it is their identity
    c.familiarity = { [tacticsKey(c.tactics)]: 70 + rng() * 22 };
    c.planCap = Math.round(c.familiarity[tacticsKey(c.tactics)]);
    /* A club met for the first time later in a career (a new age group, say)
       has a coach with seasons behind her too. */
    c.aiPlaybook = null;
    aiPlaybookOf(rng, { seasonNo }, c);
  }
}


/* Progress earned by carrying out an instruction during a match.
   Being stretched — asked for something just beyond her — teaches most.
   Floundering teaches nothing.                                        */
/* How much a match brief teaches, against a week of training. The session
   rescale of Dec 2026 multiplied what a concept week teaches (about 2.6 times
   on average across the concept sessions), which left a full match carrying a
   stretching brief worth a quarter of a focused week instead of the 0.8 it
   had been. This puts it back: a brief carried all match, while stretched,
   teaches about 0.8 of a week with squad session and focus on that concept. */
const BRIEF_LEARNING = 2.6;

function applyInstructionLearning(rng, match, club, conditionBefore = null, side = 'home') {
  const results = [];
  const durable = match.participation && match.participation[side];

  // New matches write every consultation straight into the participation
  // ledger. The fallback keeps old in-memory matches and test fixtures usable.
  if (!durable && side !== 'home') return results;
  const records = durable
    ? Object.values(durable).map((entry) => ({
        playerId: entry.playerId,
        quarters: entry.quarters,
        uses: Object.values(entry.instructions || {}),
      }))
    : match.home.map((a) => ({
        playerId: a.player.id,
        quarters: (match.quartersPlayed && match.quartersPlayed[a.player.id]) || 1,
        uses: a.instruction && a.insTicks
          ? [{ key: a.instruction, outcome: a.insOutcome, ticks: a.insTicks, positions: { [a.pos]: a.insTicks } }]
          : [],
      }));

  for (const record of records) {
    const p = club.team.players.find((x) => x.id === record.playerId);
    if (!p) continue;
    const dev = club.dev[p.id];
    if (!dev) continue;

    for (const use of record.uses) {
      if (!use.key || !use.ticks) continue;
      const ins = INSTRUCTIONS[use.key];
      if (!ins) continue;
      const uk = ins.needs;
      const cur = p.understanding[uk] ?? 0;
      const tierCap = p.hidden ? p.hidden.tierCap[uk] : 3;
      if (cur >= tierCap) continue;

      // Court time, not tick counts. Ticks were read at a different number of
      // call sites per brief and varied about twofold between two players with
      // the same court time, so `typical` was calibrating against noise. A
      // quarter carrying the brief is the honest unit: it is the thing the
      // manager actually decides. Floor of 0.25 so a single quarter still pays.
      const quarters = use.quarters ?? record.quarters ?? 1;
      const involvement = clamp(quarters / QUARTERS_PER_MATCH, 0.25, 1);
      let gain = 0;
      const rate = understandingRate(p, dev);
      /* The same rules as a training session (development plan P3.2): each
         tier is harder than the last, and a tired girl takes in less. Fresh
         is her condition going into the match, as a session reads it going
         into the session. */
      const resist = 1 + cur * 0.55;
      const cond = conditionBefore && conditionBefore[p.id] !== undefined
        ? conditionBefore[p.id] : (club.avail && club.avail[p.id] ? club.avail[p.id].condition : 100);
      const fresh = clamp(cond / 100, 0.5, 1);
      if (use.outcome === 'stretched') gain = 26 * BRIEF_LEARNING * involvement * rate * fresh / resist;
      else if (use.outcome === 'executes') gain = 11 * BRIEF_LEARNING * involvement * rate * fresh / resist;
      else gain = 0;
      if (!gain) {
        results.push({
          kind: 'flounder',
          text: `${p.name} could not carry out "${ins.label}" — it is well beyond her at the moment.`,
        });
        continue;
      }
      const step = addUnderstandingProgress(p, dev, uk, gain);
      if (step.tiered) {
        results.push({
          kind: 'tier', from: 'match',
          text: `${p.name} now understands ${UNDERSTANDING[uk].label.toLowerCase()}: "${UNDERSTANDING[uk].tiers[step.to]}"`,
        });
      } else {
        results.push({
          kind: 'progress',
          text: `${p.name} worked on "${ins.label}" (${use.outcome === 'stretched' ? 'stretched, learning fast' : 'comfortable'}).`,
        });
      }
    }
  }
  return results;
}


/* Everything that happens to your squad after the final whistle. */
function processMatchEnd(rng, match, club) {
  const news = [];

  // Condition going into the match, for brief learning below.
  const conditionBefore = Object.fromEntries(club.team.players
    .map((p) => [p.id, club.avail[p.id] ? club.avail[p.id].condition : 100]));

  // Match experience for everyone who played. Agents may have been replaced
  // several times, so use the durable participation ledger rather than the
  // final seven on court.
  for (const p of club.team.players) {
    const part = participantFor(match, p.id, true);
    const q = part ? part.quarters : (match.quartersPlayed[p.id] || 0);
    if (!q) continue;
    const spread = part ? part.positions : null;
    // Without a ledger (old in-memory matches), fall back to where she was seen.
    // Live matches have no lineupHistory, so it must be optional here.
    const history = match.lineupHistory || [];
    const fallback = POS_ORDER.find((po) => match.homeLineup[po] === p.id)
      || (history.find((h) => Object.values(h.lineup).includes(p.id))
        && POS_ORDER.find((po) => history.find((h) => h.lineup[po] === p.id)))
      || p.pos;
    const lesson = part ? matchLesson(match, p, part, true) : null;
    news.push(...applyMatchExperienceByBib(rng, p, club.dev[p.id], q, spread, fallback, lesson));
    // Playing takes it out of them, less if they are fit
    club.avail[p.id].condition = Math.max(15, club.avail[p.id].condition - q * conditionCost(p, spread));
  }

  // Learning from instructions
  news.push(...applyInstructionLearning(rng, match, club, conditionBefore));

  /* Rare: it arrives all at once. She plays a match and at some point during it
     or on the way home the thing lands, and she is suddenly a long way further
     on than a match's work would explain. Worth well under a full rung, so it
     is a jump forward and never a free tier. Likelihood is her hidden epiphany
     trait, which is cubed at source: most girls will go a whole career without
     one, and the few who are prone to it get perhaps one a season. */
  for (const p of club.team.players) {
    const part = participantFor(match, p.id, true);
    if (!part || !part.quarters) continue;
    const dev = club.dev[p.id];
    if (!dev) continue;
    if (rng() > 0.030 * epiphanyOf(p)) continue;

    // Prefer whatever she was actually asked to work on. It is a better story
    // and it rewards the manager who was coaching her at the time.
    const worked = Object.values(part.instructions || {})
      .filter((u) => u.ticks && INSTRUCTIONS[u.key])
      .map((u) => INSTRUCTIONS[u.key].needs);
    const room = (k) => (p.understanding[k] ?? 0) < (p.hidden ? p.hidden.tierCap[k] : 3);
    const open = (worked.filter(room).length ? worked : UNDERSTANDING_KEYS).filter(room);
    if (!open.length) continue;

    const uk = open[Math.floor(rng() * open.length)];
    const step = addUnderstandingProgress(p, dev, uk, 28 + rng() * 34);
    const thing = UNDERSTANDING[uk].label.toLowerCase();
    if (step.tiered) {
      news.push({
        kind: 'tier', from: 'match',
        text: `${p.name} now understands ${UNDERSTANDING[uk].label.toLowerCase()}: "${UNDERSTANDING[uk].tiers[step.to]}"`,
      });
    } else {
      const lines = [
        `${p.name} came off at the end of the third saying almost nothing, then spent the last quarter looking like a different player. Something about ${thing} has clicked.`,
        `Whatever ${p.name} was turning over on the way home, she has come a long way on ${thing} in one afternoon.`,
        `${p.name} asked one question at the break about ${thing} and appears to have answered it herself.`,
      ];
      news.push({ kind: 'revelation', text: lines[Math.floor(rng() * lines.length)] });
    }
  }

  /* "6 penalties (4 held ball, 2 contact)". It used to call every one of
     them a held-ball call, whatever the umpire had actually blown for. */
  const CALL_NAME = { held_ball: 'held ball', contact: 'contact', footwork: 'stepping', offside: 'offside' };
  const infringementSummary = (count, kinds) => {
    const parts = Object.entries(kinds || {})
      .filter(([, n]) => n > 0)
      .sort((a, b) => b[1] - a[1])
      .map(([k, n]) => `${n} ${CALL_NAME[k] || k.replace(/_/g, ' ')}`);
    return `${count} penalties${parts.length ? ` (${parts.join(', ')})` : ''}`;
  };

  // Suspensions for persistent infringing
  for (const [pid, count] of Object.entries(match.infringements.home)) {
    if (count < 6) continue;
    const p = club.team.players.find((x) => x.id === pid);
    if (!p) continue;
    const av = club.avail[pid];
    if (av.status !== 'fit') continue;
    if (rng() < 0.45) {
      av.status = 'out'; av.reason = 'suspended'; av.matchesOut = 1;
      news.push({ kind: 'suspension', text: `${p.name} gave away ${infringementSummary(count, match.infringementKinds?.home?.[pid])} and misses the next match.` });
    }
  }

  // Record the log against each player. Capped: the squad screen only shows
  // the most recent entries, and an uncapped log would grow the save file
  // for the whole of a long career.
  for (const p of club.team.players) {
    const dev = club.dev[p.id];
    if (!dev) continue;
    for (const n of news) {
      if (!n.text.startsWith(p.name)) continue;
      dev.log.push(n);
      if (n.kind === 'skill' || n.kind === 'tier') {
        dev.improvements = (dev.improvements || 0) + 1;
        dev.seasonImprovements = (dev.seasonImprovements || 0) + 1;
      }
    }
    if (dev.log.length > 40) dev.log = dev.log.slice(-40);
  }
  return news;
}


/* ============================================================
   SAVING AND LOADING

   The league is plain data, including end-of-season awards. Awards
   are immutable snapshots: they contain only copied ids, names,
   positions and values, never live club or player objects. That
   keeps the review historically accurate after advanceSeason()
   renames clubs, replaces opposition and resets season statistics.
   ============================================================ */

/* v8 adds the ballChoice and transition understanding keys. Two extra keys per
   player means two extra rng draws during generation, so every squad in every
   existing career regenerates. There is no migration that avoids this: the
   alternative is players who can never learn either concept. */
const SAVE_VERSION = 13;  // v13: expectations (trust plan, phase 3). v12: real-time ages (birthdays, league.bandSeason). v11: quarters in each bib. v10: 'switching'

const SAVE_PREFIX = 'netball-manager:save:';

const AWARDS_SNAPSHOT_VERSION = 1;


function deepFreeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  for (const child of Object.values(value)) deepFreeze(child);
  return Object.freeze(value);
}


function awardClubSnapshot(club) {
  if (!club) return null;
  return {
    id: club.id ?? null,
    name: club.name ?? '—',
    isPlayer: !!club.isPlayer,
  };
}


function awardPlayerSnapshot(player) {
  if (!player) return null;
  return {
    id: player.id ?? null,
    name: player.name ?? '—',
    pos: player.pos ?? null,
  };
}


function awardLeaderSnapshot(leader) {
  if (!leader) return null;
  return {
    player: awardPlayerSnapshot(leader.player),
    club: awardClubSnapshot(leader.club),
    value: Number.isFinite(leader.value) ? leader.value : 0,
  };
}


/* Your squad's season numbers, for the season review. advanceSeason() clears
   seasonStats, so the review keeps its own copy; it includes girls who are
   leaving, because they played this season too. Older snapshots have none. */
function awardSquadStatsSnapshot(rows) {
  if (!Array.isArray(rows)) return null;
  const n = (v) => (Number.isFinite(v) ? v : 0);
  return rows.map((r) => ({
    id: r.id ?? null,
    name: r.name ?? '—',
    pos: r.pos ?? null,
    age: Number.isFinite(r.age) ? r.age : null,
    goals: n(r.goals), assists: n(r.assists), intercepts: n(r.intercepts),
    rebounds: n(r.rebounds), matches: n(r.matches),
  }));
}


/* The development group's season, copied plain. Older snapshots have none. */
function awardDevelopmentSnapshot(dev) {
  if (!dev || typeof dev !== 'object') return null;
  const n = (v) => (Number.isFinite(v) ? v : 0);
  return {
    festivals: (Array.isArray(dev.festivals) ? dev.festivals : []).map((f) => ({
      week: n(f.week), opponent: f.opponent ?? '—', us: n(f.us), them: n(f.them),
    })),
    players: (Array.isArray(dev.players) ? dev.players : []).map((r) => ({
      id: r.id ?? null, name: r.name ?? '—', pos: r.pos ?? null, age: Number.isFinite(r.age) ? r.age : null,
      matches: n(r.matches), goals: n(r.goals), shots: n(r.shots), intercepts: n(r.intercepts), rebounds: n(r.rebounds),
      picks: n(r.picks), potf: n(r.potf), improvements: n(r.improvements),
    })),
  };
}

function awardTableSnapshot(table) {
  if (!Array.isArray(table)) return [];
  return table.map((club, index) => ({
    id: club.id ?? (club.club ? club.club.id : null) ?? null,
    name: club.name ?? (club.club ? club.club.name : null) ?? '—',
    isPlayer: club.isPlayer ?? (club.club ? !!club.club.isPlayer : false),
    position: Number.isFinite(club.position) ? club.position : index + 1,
    record: {
      p: club.record ? club.record.p : 0,
      w: club.record ? club.record.w : 0,
      d: club.record ? club.record.d : 0,
      l: club.record ? club.record.l : 0,
      gf: club.record ? club.record.gf : 0,
      ga: club.record ? club.record.ga : 0,
      pts: club.record ? club.record.pts : 0,
    },
  }));
}


function playerById(league, id) {
  if (!id) return null;
  for (const club of league.clubs || []) {
    const player = club.team && club.team.players
      ? club.team.players.find((p) => p.id === id)
      : null;
    if (player) return player;
  }
  return null;
}


/* Accept both current snapshots and v7's old id/reference shape. The legacy
   format omitted several awards, so those fields can only remain null; the
   important guarantee is that loading never creates live references again. */
function normaliseAwardsSnapshot(awards, league) {
  if (!awards) return null;

  const history = Array.isArray(league.history) && league.history.length
    ? league.history[league.history.length - 1]
    : null;
  const championSource = awards.champion
    || (history && history.champion ? {
      id: awards.championId ?? null,
      name: history.champion,
      isPlayer: awards.championId === playerClubId(league),
    } : null)
    || (awards.championId ? (league.clubs || []).find((c) => c.id === awards.championId) : null);
  const mostImprovedSource = awards.mostImproved
    || playerById(league, awards.mostImprovedId);
  const position = Number.isFinite(awards.position)
    ? awards.position
    : history && Number.isFinite(history.position) ? history.position : null;

  return deepFreeze({
    snapshotVersion: AWARDS_SNAPSHOT_VERSION,
    seasonNo: Number.isFinite(awards.seasonNo)
      ? awards.seasonNo
      : history && Number.isFinite(history.seasonNo) ? history.seasonNo : null,
    champion: awardClubSnapshot(championSource),
    table: awardTableSnapshot(awards.table),
    mostImproved: awardPlayerSnapshot(mostImprovedSource),
    improvements: Number.isFinite(awards.improvements) ? awards.improvements : 0,
    position,
    golden: awardLeaderSnapshot(awards.golden),
    wall: awardLeaderSnapshot(awards.wall),
    queen: awardLeaderSnapshot(awards.queen),
    countyCallUp: awardPlayerSnapshot(awards.countyCallUp),
    squadStats: awardSquadStatsSnapshot(awards.squadStats),
    development: awardDevelopmentSnapshot(awards.development),
    managerOfSeason: typeof awards.managerOfSeason === 'boolean'
      ? awards.managerOfSeason
      : position === 1,
  });
}


function serialiseLeague(league) {
  const out = { ...league };
  if (league.awards) out.awards = normaliseAwardsSnapshot(league.awards, league);
  return out;
}


/* Bring a save forward rather than throwing it away.

   Deliberately crude: anything missing gets a plausible value and the career
   carries on. It is not worth reconstructing what a girl's ballChoice "would
   have been" — she simply has one now, at roughly the level of her other
   understanding, and the manager can coach it from there.

   With keyRoll in place this should be the last time a squad needs patching at
   all: new concepts land as extra keys on existing players without disturbing
   anything else. */
function migrateSave(raw) {
  if (!raw || !raw.league) return raw;
  if (raw.version === SAVE_VERSION) return raw;
  if (!(raw.version >= 1)) return null;      // too old to reason about
  const from = raw.version;

  const rng = mulberry32(0xC0FFEE ^ (raw.savedAt ? raw.savedAt.length : 1));
  for (const club of raw.league.clubs || []) {
    for (const p of (club.team && club.team.players) || []) {
      if (!p.understanding) p.understanding = {};
      // Roughly where the rest of her sits, so nobody arrives as a prodigy.
      const known = UNDERSTANDING_KEYS.filter((k) => p.understanding[k] !== undefined);
      const avg = known.length
        ? known.reduce((a, k) => a + p.understanding[k], 0) / known.length : 1;
      for (const k of UNDERSTANDING_KEYS) {
        if (p.understanding[k] === undefined) {
          p.understanding[k] = clamp(Math.round(avg + (rng() - 0.5) * 1.2), 0, 3);
        }
      }
      const caps = p.hidden && p.hidden.tierCap;
      if (caps) {
        for (const k of UNDERSTANDING_KEYS) {
          if (caps[k] === undefined) {
            caps[k] = clamp(Math.round(p.understanding[k] + 0.8 + rng() * 1.6), p.understanding[k], 3);
          }
        }
      }
    }
    if (club.isPlayer && !club.playbook) club.playbook = newPlaybook();
  }

  /* v11: quarters in each bib. Everyone starts with the seed in her registered
     bib, plus whatever the match archive remembers of the manager's girls.
     Players outside the clubs (development group, festival squads) get the
     same seed the first time they play, from addBibQuarters. */
  if (from < 11) {
    const archived = {};
    for (const r of raw.league.recapHistory || []) {
      for (const e of r.performances || []) {
        const id = e.player && e.player.id;
        if (!id) continue;
        const a = archived[id] || (archived[id] = {});
        for (const [pos, q] of Object.entries(e.positions || {})) a[pos] = (a[pos] || 0) + q;
      }
    }
    for (const club of raw.league.clubs || []) {
      for (const p of (club.team && club.team.players) || []) {
        if (p.bibQuarters) continue;
        p.bibQuarters = { [p.pos]: BIB_SEED_QUARTERS };
        for (const [pos, q] of Object.entries(archived[p.id] || {})) {
          p.bibQuarters[pos] = (p.bibQuarters[pos] || 0) + q;
        }
      }
    }
  }
  /* v12: ages run on real time. Birthdays come from each girl's id
     (birthTermOf), so nothing on the players needs writing; their ages and
     the league's tier are kept. Old squads are all one age until new girls
     arrive, so they move up on the old timetable for now. */
  if (from < 12 && raw.league.bandSeason === undefined) {
    const s = raw.league.seasonNo || 1;
    raw.league.bandSeason = (raw.league.tier || 1) < 4 ? ((s - 1) % 3) + 1 : Math.max(1, s - 9);
  }
  /* v13: expectations (trust plan, phase 3). Nobody is holding the manager
     to anything yet: every girl starts with none, which is what a missing
     list already means. Nothing to change. */
  raw.version = SAVE_VERSION;
  // Was written after `version` was overwritten, so it recorded the new one.
  raw.migratedFrom = raw.migratedFrom || from;
  return raw;
}


function reviveLeague(raw) {
  const league = { ...raw };
  if (raw.awards) league.awards = normaliseAwardsSnapshot(raw.awards, league);
  return league;
}


/* A save holds the league, the manager, and enough of the week's
   working state that reloading puts her back where she was.        */
function makeSave(name, league, manager, extra) {
  return {
    version: SAVE_VERSION,
    name,
    savedAt: new Date().toISOString(),
    manager,
    league: serialiseLeague(league),
    ...extra,
  };
}


function listSaves() {
  const saves = [];
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (!key || !key.startsWith(SAVE_PREFIX)) continue;
      try {
        const raw = unsealSave(JSON.parse(window.localStorage.getItem(key)));
        const mig = migrateSave(raw);
        if (!mig) continue;
        const you = raw.league.clubs.find((c) => c.isPlayer);
        saves.push({
          key,
          slot: key.slice(SAVE_PREFIX.length),
          name: raw.name,
          manager: raw.manager,
          savedAt: raw.savedAt,
          club: you ? you.name : '—',
          week: raw.league.week,
          season: raw.league.seasonNo,
          // Saved on the season review: the end of the season before.
          seasonEnd: !!(raw.league.awards && raw.league.lastReport),
          record: you ? you.record : null,
        });
      } catch (e) { /* skip a corrupt slot rather than lose the list */ }
    }
  } catch (e) { return []; }
  return saves.sort((a, b) => (b.savedAt || '').localeCompare(a.savedAt || ''));
}


/* SEALED FIELDS. A save is plain JSON, in the browser and as a downloaded
   file, so anything stored in it can be read. The fields below would give a
   girl's hidden personality away (her traits, how they are changing, her
   trust in the manager, which check-in states she has been in), so they are
   sealed when a save is written and unsealed when it is read. A sealed value
   is a string, 'nm1:' and then the value's JSON, scrambled and in base64.

   This keeps the traits out of sight of anyone opening the file. It is not
   encryption: the game has to read them back, so the key is in the game. */
const SEALED_KEYS = new Set(['hidden', 'checkIn', 'checkInSeen', 'checkInLog', 'trustRecord', 'formerCaptain', 'posTalk', 'trustLog',
  'expectations', 'promiseNews', 'hardMoment', 'tauStart', 'heardNews', 'heardWeek']);
const SEAL_TAG = 'nm1:';

function sealStream(n) {
  const out = new Uint8Array(n);
  let a = 0x5EA1ED;
  for (let i = 0; i < n; i++) {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    out[i] = ((t ^ (t >>> 14)) >>> 0) & 0xFF;
  }
  return out;
}

function sealValue(v) {
  const bytes = new TextEncoder().encode(JSON.stringify(v));
  const key = sealStream(bytes.length);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i] ^ key[i]);
  return SEAL_TAG + btoa(bin);
}

function unsealValue(s) {
  const bin = atob(s.slice(SEAL_TAG.length));
  const key = sealStream(bin.length);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i) ^ key[i];
  return JSON.parse(new TextDecoder().decode(bytes));
}

/* A copy of `x` with every sealed field sealed (sealSave) or opened
   (unsealSave). Saves from before sealing have nothing sealed, and pass
   through unsealSave unchanged. */
function walkSave(x, fn) {
  if (Array.isArray(x)) return x.map((v) => walkSave(v, fn));
  if (!x || typeof x !== 'object') return x;
  const out = {};
  for (const [k, v] of Object.entries(x)) out[k] = SEALED_KEYS.has(k) ? fn(v) : walkSave(v, fn);
  return out;
}
function sealSave(raw) {
  return walkSave(raw, (v) => (v === undefined || (typeof v === 'string' && v.startsWith(SEAL_TAG)) ? v : sealValue(v)));
}
function unsealSave(raw) {
  return walkSave(raw, (v) => {
    if (typeof v !== 'string' || !v.startsWith(SEAL_TAG)) return v;
    const open = unsealValue(v);
    return open && typeof open === 'object' ? unsealSave(open) : open;
  });
}

function writeSave(slot, payload) {
  try {
    window.localStorage.setItem(SAVE_PREFIX + slot, JSON.stringify(sealSave(payload)));
    return { ok: true };
  } catch (e) {
    // Most likely the browser quota, which a long career can reach
    return { ok: false, error: e && e.name === 'QuotaExceededError'
      ? 'No room left to save. Delete an old save and try again.'
      : 'Could not save.' };
  }
}


function readSave(key) {
  try {
    const raw = unsealSave(JSON.parse(window.localStorage.getItem(key)));
    return migrateSave(raw);
  } catch (e) { return null; }
}


function deleteSave(key) {
  try { window.localStorage.removeItem(key); return true; } catch (e) { return false; }
}


/* SAVES AS FILES. A save lives in this browser only: clearing its data, or
   playing on another device or at another address, loses it. A save can be
   downloaded as a file and loaded back from one.

   exportSave(key) gives the save exactly as stored, and a file name.
   importSave(text) checks a file is a Netball Manager save this version can
   read, stores it in a new slot (never over an existing save), and returns
   that slot's key. */
function exportSave(key) {
  let text = null;
  try { text = window.localStorage.getItem(key); } catch { text = null; }
  if (!text) return null;
  let raw = null;
  try { raw = JSON.parse(text); } catch { return null; }
  const you = raw && raw.league && (raw.league.clubs || []).find((c) => c.isPlayer);
  const slug = String(you ? you.name : 'career').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'career';
  const lg = (raw && raw.league) || {};
  const season = lg.seasonNo || 1;
  // Saved on the season review: the new season is built, but this is the
  // end of the one before.
  const when = lg.awards && lg.lastReport && season > 1 ? `season${season - 1}-end` : `season${season}-week${lg.week || 1}`;
  return { text, filename: `netball-manager-${slug}-${when}.json` };
}


function importSave(text) {
  let raw = null;
  try { raw = unsealSave(JSON.parse(text)); } catch {
    return { ok: false, error: 'That file is not a Netball Manager save.' };
  }
  const looksRight = raw && typeof raw === 'object' && raw.league && Array.isArray(raw.league.clubs)
    && raw.league.clubs.some((c) => c && c.isPlayer && c.team && Array.isArray(c.team.players));
  if (!looksRight) return { ok: false, error: 'That file is not a Netball Manager save.' };
  if (raw.version > SAVE_VERSION) {
    return { ok: false, error: 'That save comes from a newer version of the game. Reload the page to get the latest version, then try again.' };
  }
  let mig = null;
  try { mig = migrateSave(raw); } catch { mig = null; }
  if (!mig) return { ok: false, error: 'That save is too old for this version of the game to read.' };
  let slot = `slot-${Date.now()}`;
  try {
    while (window.localStorage.getItem(SAVE_PREFIX + slot) !== null) slot = `slot-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  } catch { /* storage unavailable: writeSave reports it */ }
  const res = writeSave(slot, raw);
  return res.ok ? { ok: true, key: SAVE_PREFIX + slot } : res;
}


/* ============================================================
   MORALE AND LEAVING

   A player who never gets on court, is played out of her position,
   or stops improving will drift away. The manager should be able to
   see it coming: morale moves slowly and is shown on the squad
   screen long before anyone hands her bib in.
   ============================================================ */

const MORALE_START = 70;


/* Why she is unhappy, in the order a coach would notice. */
const MORALE_REASONS = {
  benched:      { label: 'Hardly playing', note: 'She has barely been on court.' },
  outOfPos:     { label: 'Out of position', note: 'She is being asked to play somewhere she does not want to.' },
  stalled:      { label: 'Not improving', note: 'She has not got better in a long time.' },
  losing:       { label: 'Fed up of losing', note: 'The results are wearing her down.' },
  overlooked:   { label: 'Overlooked', note: 'She is good enough to start and is not starting.' },
  stoodDown:    { label: 'Stood down', note: 'She has been moved to the development group.' },
  waiting:      { label: 'Waiting for a chance', note: 'She has been in the development group a long time and wants the first team.' },
};


function newMorale() {
  return { value: MORALE_START, reasons: [], warned: false, seasonsUnhappy: 0 };
}

/* Count the weeks the squad has done the same session in a row. `key` is
   this week's session (null for none). Idempotent within a week, so a
   prepared week read again does not count twice. Returns the run, this week
   included; 0 when there was no squad session. */
function noteSessionRun(club, league, key) {
  const stamp = `${league.seasonNo}:${league.week}`;
  const r = club.sessionRun || { key: null, n: 0, stamp: null };
  if (r.stamp === stamp) return r.key === key ? r.n : (key ? 1 : 0);
  const n = key && r.key === key ? r.n + 1 : key ? 1 : 0;
  club.sessionRun = { key, n, stamp };
  return n;
}

/* ============================================================
   RELATIONSHIPS

   Beyond best friends (mateStatus), four more ways the girls bear on each
   other. Every one works through mood and training, never the match engine,
   and every one is heard about in check-ins (checkin.js).

   RIVALS. Two first-team girls who think of the same bib as theirs and are
   close in ability. While neither is clearly winning, they push each other
   and both train harder. Once one is getting the quarters (two or more
   more than the other last Saturday), the one left out minds, a fierce girl
   most; the one ahead enjoys it. An easygoing girl does not see it as a
   rivalry at all.

   CAPTAIN. The manager names one. Her temperament decides how she carries
   it: a leader grows into it and lifts the squad; a nervy girl feels the
   weight, and the squad feels her nerves. Taking the armband away stings,
   unless she was glad to give it back.

   LOOKING AFTER A NEWER GIRL. The manager can ask one girl to look after
   another. A leader or a dedicated girl makes a good mentor and her charge
   learns faster and settles quicker; a distracted or nervy one, less so.
   Leaders and girls who are there for their friends enjoy it; an ambitious
   girl would rather be working on her own game.

   SQUAD MIX. A joker (a new trait, about one girl in seven) takes the edge
   off a defeat for everyone. Four or more fierce competitors in the first
   team start bickering after a defeat, unless a leader in the first team
   calms them, whether or not she is captain.

   Having a captain is the manager's choice, and a team without one is never
   worse off for it: with no captain, nothing here adds or takes away.
   ============================================================ */

const RIVAL_GAP = 1.5;            // positionRating points between rivals
const RIVAL_CLEAR = 2;            // quarters' difference that settles it

function lastQuarters(club, p) {
  const m = club.morale && club.morale[p.id] && club.morale[p.id].lastMatch;
  return m ? m.quarters : null;
}

/* Her rival for her bib in the first team, and how it stands: 'neck' (neither
   is winning it), 'behind' or 'ahead'. Null if she has none. */
function rivalStatus(club, p) {
  if (competitivenessOf(p) === 'easygoing') return null;
  const first = club.team.players;
  if (!first.some((x) => x.id === p.id)) return null;
  const pos = preferredPos(p);
  const mine = positionRating(p, pos);
  let rival = null;
  let gap = Infinity;
  for (const q of first) {
    if (q.id === p.id || preferredPos(q) !== pos) continue;
    const d = Math.abs(positionRating(q, pos) - mine);
    if (d <= RIVAL_GAP && d < gap) { gap = d; rival = q; }
  }
  if (!rival) return null;
  const a = lastQuarters(club, p);
  const b = lastQuarters(club, rival);
  const state = a === null || b === null ? 'neck'
    : b - a >= RIVAL_CLEAR ? 'behind' : a - b >= RIVAL_CLEAR ? 'ahead' : 'neck';
  return { rival, state };
}

/* The captain, while she is in the first team. */
function captainOf(club) {
  if (!club.captainId) return null;
  return club.team.players.find((x) => x.id === club.captainId) || null;
}

/* How she carries the armband (her own mood each week), and what she does
   for the squad's (theirs). By temperament. */
const CAPTAIN_SELF = { leader: 0.6, steady: 0.2, bigGame: 0.2, battler: 0.2, frontrunner: 0, nervy: -0.8 };
const CAPTAIN_SQUAD = { leader: 0.3, steady: 0.1, bigGame: 0.1, battler: 0.1, frontrunner: 0.05, nervy: -0.2 };

function captainFit(p) {
  const t = (p.hidden && p.hidden.temperament) || 'steady';
  const d = outlookOf(p).drive;
  return (CAPTAIN_SELF[t] ?? 0) + (d === 'ambitious' ? 0.3 : d === 'social' ? 0.1 : 0);
}

/* Make `playerId` captain, or pass null to have none. Returns { ok, text }
   with how she took it, or { ok: false, error }. */
function setCaptain(league, playerId) {
  const club = playerClub(league);
  if (!club.morale) club.morale = {};
  const before = captainOf(club);
  if (playerId && !club.team.players.some((x) => x.id === playerId)) {
    return { ok: false, error: 'The captain has to be in the first team.' };
  }
  if (before && before.id === playerId) return { ok: false, error: 'She is already captain.' };
  if (before) {
    const mor = club.morale[before.id] || (club.morale[before.id] = newMorale());
    const relieved = captainFit(before) < 0;
    mor.value = clamp(mor.value + (relieved ? 4 : -6), 0, 100);
    mor.formerCaptain = { seasonNo: league.seasonNo, week: league.week, relieved };
    /* Taking the armband from a girl who wanted it is a broken promise: the
       more she trusted you, the more it hurts (trust plan). */
    if (!relieved) {
      const tau = trustLevel(club, before);
      const cost = shiftTrust(league, club, before, CAPTAIN_STRIPPED * (0.75 + 0.5 * tau), 'captain', { change: 'stripped' });
      noteHardMoment(league, mor, 'stripped', cost);
    }
  }
  club.captainId = playerId || null;
  if (!playerId) return { ok: true, text: before ? `${before.name} is no longer captain.` : '', fit: null };
  const p = club.team.players.find((x) => x.id === playerId);
  const mor = club.morale[p.id] || (club.morale[p.id] = newMorale());
  const fit = captainFit(p);
  mor.value = clamp(mor.value + (fit < 0 ? -2 : 6), 0, 100);
  const took = fit >= 0.4 ? 'proud' : fit >= 0 ? 'pleased' : 'daunted';
  /* The biggest show of faith a manager can make, and she takes it that way.
     Given back in the same season after it was taken away: half, because
     she remembers. */
  const again = mor.formerCaptain && mor.formerCaptain.seasonNo === league.seasonNo;
  shiftTrust(league, club, p, CAPTAIN_TRUST[took] * (again ? 0.5 : 1), 'captain', { change: again ? 'restored' : 'made', took });
  mor.captainSince = { seasonNo: league.seasonNo, week: league.week };
  delete mor.formerCaptain;
  settleNow(league, club, p, ['NOTICED'], 'met');
  return { ok: true, fit, mood: took };
}

/* How good a mentor she would be, 0 to 1.3. */
function mentorQuality(p) {
  const t = (p.hidden && p.hidden.temperament) || 'steady';
  const ethic = p.hidden && p.hidden.application ? p.hidden.application.ethic : 'ordinary';
  const base = { leader: 1, steady: 0.7, battler: 0.6, bigGame: 0.5, frontrunner: 0.4, nervy: 0.2 }[t] ?? 0.6;
  return clamp(base + (ethic === 'dedicated' ? 0.3 : ethic === 'distracted' ? -0.3 : 0), 0, 1.3);
}

/* Whether looking after somebody suits her own mood: leaders and social girls
   enjoy it, an ambitious girl would rather be working on her own game. */
function mentoringFeel(p) {
  const t = p.hidden && p.hidden.temperament;
  const d = outlookOf(p).drive;
  if (d === 'ambitious' && t !== 'leader') return 'minds';
  return 'enjoys';
}

function everyoneAt(club) { return [...club.team.players, ...(club.development || [])]; }

/* Who is looking after her, and how well. */
function mentorOf(club, p) {
  const id = club.mentors && club.mentors[p.id];
  if (!id) return null;
  const mentor = everyoneAt(club).find((x) => x.id === id);
  return mentor ? { mentor, quality: mentorQuality(mentor) } : null;
}

/* Who she is looking after. */
function menteeOf(club, p) {
  if (!club.mentors) return null;
  const id = Object.keys(club.mentors).find((k) => club.mentors[k] === p.id);
  return id ? everyoneAt(club).find((x) => x.id === id) || null : null;
}

/* Ask `mentorId` to look after `menteeId`, or pass null to end it. Returns
   { ok, mood } with how the mentor took it, or { ok: false, error }. */
function setMentor(league, menteeId, mentorId) {
  const club = playerClub(league);
  const all = everyoneAt(club);
  const mentee = all.find((x) => x.id === menteeId);
  if (!mentee) return { ok: false, error: 'She is not at the club.' };
  if (!club.mentors) club.mentors = {};
  if (!mentorId) { delete club.mentors[menteeId]; return { ok: true, mood: null }; }
  const mentor = all.find((x) => x.id === mentorId);
  if (!mentor || mentor.id === mentee.id) return { ok: false, error: 'Choose somebody else to look after her.' };
  if (menteeOf(club, mentor)) return { ok: false, error: `${mentor.name.split(' ')[0]} is already looking after somebody.` };
  if (club.mentors[mentor.id] === mentee.id) return { ok: false, error: 'They cannot look after each other.' };
  club.mentors[mentee.id] = mentor.id;
  /* Being trusted with a younger girl is being noticed. */
  noticeFromRole(league, club, mentor);
  const q = mentorQuality(mentor);
  return { ok: true, mood: mentoringFeel(mentor) === 'minds' || q < 0.4 ? 'reluctant' : q >= 0.8 ? 'keen' : 'willing' };
}

/* The squad's jokers. */
function isJoker(p) { return traitHash(p.id, 'joker') < 0.15; }

/* How the squad's make-up colours a defeat, for everyone in the first team. */
function squadMix(club, result) {
  const first = club.team.players;
  const jokers = first.filter(isJoker);
  const fierce = first.filter((x) => competitivenessOf(x) === 'fierce').length;
  const calm = first.some((x) => x.hidden && x.hidden.temperament === 'leader');
  const loss = result === 'loss';
  return {
    lossCushion: loss ? Math.max(0.7, 1 - 0.15 * jokers.length) : 1,
    bickering: loss && fierce >= 4 && !calm,
    joker: loss && jokers.length ? jokers[0] : null,
  };
}

/* Everything above as it bears on one girl this week, for updateMorale (the
   `relations` part of its context) and for training. */
function relationsFor(club, p, result = null) {
  const rival = rivalStatus(club, p);
  const cap = captainOf(club);
  const mentor = mentorOf(club, p);
  const mentee = menteeOf(club, p);
  const mix = squadMix(club, result);
  const inFirst = club.team.players.some((x) => x.id === p.id);
  const t = cap && cap.hidden ? cap.hidden.temperament : null;
  let captain = 0;
  if (cap && cap.id === p.id) captain += captainFit(p);
  else if (cap && inFirst) captain += (CAPTAIN_SQUAD[t] ?? 0) - (t === 'frontrunner' && result === 'loss' ? 0.25 : 0);
  return {
    rival: rival ? rival.state : null,
    captain,
    mentee: mentor ? mentor.quality : 0,
    mentoring: mentee ? (mentoringFeel(p) === 'minds' ? -0.3 : 0.3) : 0,
    lossCushion: inFirst ? mix.lossCushion : 1,
    bickering: inFirst && mix.bickering,
  };
}

/* What her relationships add to a session: a rival she is level with pushes
   her; a good mentor helps her learn. */
function relationsTraining(club, p) {
  const rival = rivalStatus(club, p);
  const mentor = mentorOf(club, p);
  return (rival && rival.state === 'neck' ? 1.06 : 1) * (mentor ? 1 + 0.12 * mentor.quality : 1);
}

/* WHAT HAPPENED TO HER ON SATURDAY, for the check-in the week after (development:
   the check-in can talk about the real match: the opponent, the score, her
   goals, and what the manager did with her). Read-only on the match; writes
   only `mor.lastMatch` and the little she needs to compare with next time.

   info: { seasonNo, week, opp, us, them, part (her participation entry or
   null), history (the match's lineupHistory), available, potm, clubQuarters
   (her career quarters for the club, this match included) } */
const QUARTER_MILESTONE = 50;
/* PRESSURE MOMENTS (src/emulate.js, matchPressure): possessions with a close
   score, late. A girl is judged against HERSELF: what she did in them set
   against the rest of her match. Then a C's twenty passes and a GD's one
   intercept are each measured against her own normal, and the verdict is
   about her nerve, not her bib or how good her side is. Her plays are
   passes + 2 x shots + 3 x balls won; her mistakes are turnovers and
   penalties. Chance is allowed for: a girl who makes few plays is not
   called missing for one quiet spell. */
const PRESSURE_MIN_MOMENTS = 8;   // fewer than this and the match tells us nothing about her nerve
const PRESSURE_MIN_REST = 10;     // possessions outside them, to know her normal

function pressureVerdict(part) {
  const c = part && part.clutch;
  if (!c || c.moments < PRESSURE_MIN_MOMENTS || (c.all || 0) - c.moments < PRESSURE_MIN_REST) return null;
  const st = part.stats || {};
  const plays = (x) => (x.passes || 0) + 2 * (x.shots || 0) + 3 * (x.won != null ? x.won : (x.intercepts || 0) + (x.forced || 0));
  const restN = c.all - c.moments;
  const rate = Math.max(0, plays(st) - plays(c)) / restN;
  const errRate = Math.max(0, (st.turnovers || 0) + (st.penalties || 0) - c.errors) / restN;
  const expected = rate * c.moments, allowed = errRate * c.moments;
  const acts = plays(c), sd = Math.sqrt(expected);
  return {
    moments: c.moments, goals: c.goals, won: c.won,
    stood: acts >= expected - 0.5 * sd && c.errors <= allowed + 1,
    wilted: acts < expected - 1.5 * sd - 0.5 || c.errors >= allowed + 2 + Math.sqrt(allowed),
  };
}

function noteMatchForCheckIn(mor, p, info) {
  const part = info.part;
  const quarters = part ? part.quarters || 0 : 0;
  /* Her bib in each quarter, null when she was off. */
  const byQuarter = (info.history || []).map((h) => {
    const pos = Object.keys(h.lineup || {}).find((k) => h.lineup[k] === p.id);
    return pos || null;
  });
  const played = byQuarter.map((x, i) => (x ? i + 1 : 0)).filter(Boolean);
  const last = played.length ? played[played.length - 1] : 0;
  const firstQ = played.length ? played[0] : 0;
  const bibs = [];
  for (const b of byQuarter) if (b && bibs[bibs.length - 1] !== b) bibs.push(b);
  const before = info.clubQuarters - quarters;
  const milestone = Math.floor(info.clubQuarters / QUARTER_MILESTONE) > Math.floor(before / QUARTER_MILESTONE)
    ? Math.floor(info.clubQuarters / QUARTER_MILESTONE) * QUARTER_MILESTONE : null;
  mor.lastMatch = {
    seasonNo: info.seasonNo, week: info.week, opp: info.opp,
    us: info.us, them: info.them,
    quarters,
    goals: part && part.stats ? part.stats.goals || 0 : 0,
    intercepts: part && part.stats ? part.stats.intercepts || 0 : 0,
    /* Off at a break and not back on: the quarter after which she came off. */
    takenOffAfter: last && last < byQuarter.length && played.length === last - firstQ + 1 ? last : null,
    cameOnAt: info.available && firstQ > 1 ? firstQ : null,
    dropped: !!(info.available && quarters === 0 && (mor.prevQuarters || 0) >= 2),
    bibs,
    potm: !!info.potm,
    milestone: milestone && milestone > 0 ? milestone : null,
    /* For her personality (personalityWeek): quarters she started with the
       team behind, whether the team came back from behind to avoid defeat
       while she was on, and quarters out of her own bib. */
    ...(() => {
      const sc = info.scores || [];
      const behindAt = (q) => q > 1 && sc[q - 2] && sc[q - 2].home < sc[q - 2].away;
      const behindQs = played.filter(behindAt);
      const pref = preferredPos(p);
      return {
        behindQuarters: behindQs.length,
        cameBack: behindQs.length > 0 && info.us >= info.them,
        offBib: isAllRounder(p) ? 0 : byQuarter.filter((b) => b && b !== pref).length,
        pressure: pressureVerdict(part),
      };
    })(),
  };
  mor.prevQuarters = quarters;
  return mor.lastMatch;
}

/* ============================================================
   PERSONALITIES THAT CHANGE

   Who she is is not fixed. Over a career, what happens to her, and what the
   manager does with her, can change her:

     CALM    A nervy girl who keeps coming through close games (on court for
             two quarters or more, not lost) slowly becomes steady. Losing a
             close one sets her back a little; captaincy weighs on her.
     GRIT    A front-runner played while the team is behind, who sees the
             team come back, becomes a battler.
     SCAR    A front-runner played while the team is behind too often, when
             it ends in defeat, never gets over it, and becomes nervy.
     LEAD    A steady girl given responsibility (the armband, a newer girl to
             look after, and enjoying it) becomes a leader, from fourteen.
     FOCUS   A distracted girl who is happy and playing, given responsibility,
             or challenged and rising to it, becomes ordinary; an ordinary one
             keeps going and becomes dedicated.
     NEGLECT A dedicated or ordinary girl left out for weeks on end, or
             properly unhappy, slips a step.
     OPEN    A specialist or willing girl who plays out of her own bib while
             happy, or is talked into one that proves right, loosens up a step.

   Each is a counter on her (`hidden.arc`) that fills over weeks and empties
   when it fires. Nothing is drawn from the random stream. The manager is
   never told: she says so in check-ins, both while it is coming (halfway
   there) and for a few weeks after it has happened (checkin.js). A change in
   temperament changes how she plays (temperamentOnCourt); a change in work
   ethic changes how she trains and how reliably she turns up; a change in
   attitude to bibs changes how she plays and trains away from her own.
   ============================================================ */
const ARC_NEED = { calm: 6, grit: 5, scar: 6, lead: 10, focus: 8, focusUp: 16, neglect: 8, neglectDown: 10, open: 10 };
const ARC_ECHO_WEEKS = 6;          // weeks she talks about a change once it has happened
const ARC_LEAD_AGE = 14;

function arcOf(p) {
  const h = p.hidden || (p.hidden = {});
  if (!h.arc) h.arc = { calm: 0, grit: 0, scar: 0, lead: 0, focus: 0, neglect: 0, open: 0, changes: [] };
  return h.arc;
}

/* Which counters matter for her now, and how far along each is (0..1). For
   the check-in's "it is coming" lines. */
function arcProgress(p) {
  const a = arcOf(p);
  const h = p.hidden;
  const t = h.temperament;
  const ethic = h.application ? h.application.ethic : 'ordinary';
  const bibs = attitudeToBibs(p);
  const out = {};
  if (t === 'nervy') out.calm = a.calm / ARC_NEED.calm;
  if (t === 'frontrunner') { out.grit = a.grit / ARC_NEED.grit; out.scar = a.scar / ARC_NEED.scar; }
  if (t === 'steady' && (p.age ?? 12) >= ARC_LEAD_AGE) out.lead = a.lead / ARC_NEED.lead;
  if (ethic === 'distracted') out.focus = a.focus / ARC_NEED.focus;
  else if (ethic === 'ordinary') out.focus = a.focus / ARC_NEED.focusUp;
  if (ethic === 'dedicated' || ethic === 'ordinary') out.neglect = a.neglect / (ethic === 'dedicated' ? ARC_NEED.neglect : ARC_NEED.neglectDown);
  if (bibs !== 'adaptable' && bibs !== 'allrounder') out.open = a.open / ARC_NEED.open;
  return out;
}

/* Her most recent change, while she still talks about it. */
function recentArcChange(p, league) {
  const a = p.hidden && p.hidden.arc;
  const c = a && a.changes && a.changes[a.changes.length - 1];
  if (!c) return null;
  const perSeason = (league.fixtures && league.fixtures.length) || 14;
  const weeks = (league.seasonNo - c.seasonNo) * perSeason + (league.week - c.week);
  return weeks >= 0 && weeks <= ARC_ECHO_WEEKS ? c : null;
}

function setEthic(app, ethic) {
  if (app.trainingBase === undefined) app.trainingBase = app.training;
  if (ethic === 'dedicated') {
    app.training = Math.max(app.training, 1.25); app.reliability = Math.max(app.reliability, 0.94);
  } else if (ethic === 'ordinary' && app.ethic === 'distracted') {
    app.training = Math.max(app.training, 0.85); app.reliability = Math.max(app.reliability, 0.85);
  } else if (ethic === 'ordinary') {
    app.training = Math.min(app.training, 1.1); app.reliability = Math.min(app.reliability, 0.92);
  } else {
    app.training = Math.min(app.training, 0.72); app.reliability = Math.min(app.reliability, 0.74);
  }
  app.trainingBase = app.training;
  app.ethic = ethic;
}

/* Fire any counter that is full. Returns the change, or null. */
function settleArc(league, p) {
  const a = arcOf(p);
  const h = p.hidden;
  const app = h.application;
  const record = (kind, trait, from, to) => {
    const c = { kind, trait, from, to, seasonNo: league.seasonNo, week: league.week };
    a.changes = [...(a.changes || []), c].slice(-12);
    return c;
  };
  const t = h.temperament;
  if (t === 'nervy' && a.calm >= ARC_NEED.calm) { a.calm = 0; h.temperament = 'steady'; return record('calm', 'temperament', t, 'steady'); }
  if (t === 'frontrunner' && a.grit >= ARC_NEED.grit) { a.grit = 0; a.scar = 0; h.temperament = 'battler'; return record('grit', 'temperament', t, 'battler'); }
  if (t === 'frontrunner' && a.scar >= ARC_NEED.scar) { a.scar = 0; a.grit = 0; h.temperament = 'nervy'; return record('scar', 'temperament', t, 'nervy'); }
  if (t === 'steady' && a.lead >= ARC_NEED.lead && (p.age ?? 12) >= ARC_LEAD_AGE) { a.lead = 0; h.temperament = 'leader'; return record('lead', 'temperament', t, 'leader'); }
  if (app) {
    const e = app.ethic;
    if (e === 'distracted' && a.focus >= ARC_NEED.focus) { a.focus = 0; a.neglect = 0; setEthic(app, 'ordinary'); return record('focus', 'ethic', e, 'ordinary'); }
    if (e === 'ordinary' && a.focus >= ARC_NEED.focusUp) { a.focus = 0; a.neglect = 0; setEthic(app, 'dedicated'); return record('dedicated', 'ethic', e, 'dedicated'); }
    if ((e === 'dedicated' && a.neglect >= ARC_NEED.neglect) || (e === 'ordinary' && a.neglect >= ARC_NEED.neglectDown)) {
      a.neglect = 0; a.focus = 0;
      const to = e === 'dedicated' ? 'ordinary' : 'distracted';
      setEthic(app, to);
      return record('neglect', 'ethic', e, to);
    }
  }
  const bibs = attitudeToBibs(p);
  if (bibs !== 'adaptable' && bibs !== 'allrounder' && a.open >= ARC_NEED.open) {
    a.open = 0;
    const to = bibs === 'specialist' ? 'willing' : 'adaptable';
    h.bibAttitude = to;
    return record('open', 'bibs', bibs, to);
  }
  return null;
}

/* Add to one of her counters from outside the week (a check-in answer, a
   position talk that proved right). Never below zero. */
function nudgeArc(league, p, key, amount) {
  const a = arcOf(p);
  a[key] = Math.max(0, (a[key] || 0) + amount);
  return settleArc(league, p);
}

/* The week's experiences, once the match is played and morale is updated.
   `club` is the managed club; `lm` is what happened to her on Saturday
   (noteMatchForCheckIn), or null if she was not in the squad. */
function personalityWeek(league, club, p, lm) {
  const a = arcOf(p);
  const h = p.hidden;
  const mor = (club.morale && club.morale[p.id]) || { value: MORALE_START };
  const cap = captainOf(club);
  const captain = !!(cap && cap.id === p.id);
  const mentee = menteeOf(club, p);
  const mentoringWell = mentee && mentoringFeel(p) === 'enjoys';
  const t = h.temperament;
  const ethic = h.application ? h.application.ethic : 'ordinary';
  const result = lm ? (lm.us > lm.them ? 'win' : lm.us < lm.them ? 'loss' : 'draw') : null;
  const close = lm && Math.abs(lm.us - lm.them) <= 3;

  /* How she handled the match's pressure moments (pressureVerdict): what
     moves her, more than the result. A match with too few of them (or an old
     save) falls back on the result alone. */
  const pv = lm && lm.pressure;
  const stood = !!(pv && pv.stood), wilted = !!(pv && pv.wilted);
  if (t === 'nervy') {
    if (pv) {
      /* Standing up in a close finish is how she gets calmer; a big play in
         one counts extra. Wilting sets her back a little. */
      if (stood) a.calm += 1 + (pv.goals + pv.won >= 1 ? 0.5 : 0);
      else if (wilted) a.calm = Math.max(0, a.calm - 0.5);
      else if (close) a.calm += result === 'loss' ? 0 : 0.25;
    } else if (lm && close && lm.quarters >= 2) a.calm = result === 'loss' ? Math.max(0, a.calm - 0.5) : a.calm + 1;
    if (captain) a.calm = Math.max(0, a.calm - 0.3);
  }
  if (t === 'frontrunner' && lm && lm.behindQuarters > 0) {
    if (lm.cameBack) a.grit += 2;
    /* Behind and beaten, but she kept doing her job when it was close: grit,
       and no scar. Wilting in a defeat scars her more. */
    else if (stood) a.grit += 1;
    else if (result === 'loss') a.scar += (lm.behindQuarters >= 2 ? 1.5 : 1) + (wilted ? 0.5 : 0);
  }
  if (t === 'steady') a.lead += (captain ? 1 : 0) + (mentoringWell ? 0.5 : 0) + (stood ? 0.5 : 0);
  if (ethic === 'distracted' || ethic === 'ordinary') {
    a.focus += (mor.value >= 65 && lm && lm.quarters >= 2 ? 0.5 : 0) + (captain || mentee ? 1 : 0);
  }
  if (ethic === 'dedicated' || ethic === 'ordinary') {
    a.neglect += ((mor.unusedWeeks || 0) >= 4 ? 1 : 0) + (mor.value < 35 ? 1 : 0);
  }
  if (!['adaptable', 'allrounder'].includes(attitudeToBibs(p)) && lm && mor.value >= 55) a.open += 0.25 * (lm.offBib || 0);
  return settleArc(league, p);
}

/* Her best friend at the club and whether they are in the same group, for
   a girl who cannot be without her (content.js, bestMateOf). Null for
   everyone else. */
function mateStatus(club, p) {
  const first = club.team.players;
  const dev = club.development || [];
  const mate = bestMateOf(p, [...first, ...dev]);
  if (!mate) return null;
  const inDev = (x) => dev.some((d) => d.id === x.id);
  return { mate, together: inDev(p) === inDev(mate) };
}


/* Recompute morale at the end of a week. Deliberately slow: a single
   bad week should not lose a player, but a term of neglect should.   */
function updateMorale(player, mor, dev, ctx) {
  const reasons = [];
  let drift = 0;

  // 1. Court time. Four quarters a match is a full game.
  const share = ctx.quartersAvailable > 0 ? ctx.quartersPlayed / ctx.quartersAvailable : 0;
  if (share === 0) {
    // Never used at all. Counted over a run of weeks, not one bad Saturday.
    mor.unusedWeeks = (mor.unusedWeeks || 0) + 1;
    drift -= mor.unusedWeeks >= 4 ? 3.2 : 1.4;
    if (mor.unusedWeeks >= 4) reasons.push('benched');
  } else {
    mor.unusedWeeks = 0;
    if (share < 0.3) drift -= 0.5;
    else if (share < 0.6) drift += 0.4;
    else drift += 0.8;
  }

  // 2. Playing her preferred position: the bib she thinks of as hers, the
  //    same one the squad screen shows as Prefers. It used to be her hidden
  //    best bib, which differed from the screen for most girls. Elsewhere,
  //    how much she minds depends on how well the bib fits her, experience
  //    included. The thresholds are the old aptitude ones (0.75 and 0.9)
  //    expressed as fit, so a girl who has never played the bib is judged
  //    exactly as before.
  if (ctx.playedPos) {
    mor.lastPlayedPos = ctx.playedPos;
    const pref = preferredPos(player);
    // An all-rounder is at home in every bib.
    if (ctx.playedPos === pref || isAllRounder(player)) drift += 1.2;
    else if (ctx.playedPos === player.pos) drift += 0.4;
    else {
      /* How much she minds depends on her attitude to other bibs: a girl who
         commits to wherever she is put (0.7) hardly notices, a specialist
         (1.16) feels every game away from her own. */
      const minds = 0.7 + (1 - bibEffort(player, ctx.playedPos, pref)) * 1.2;
      const fit = suitability(player, ctx.playedPos);
      if (fit < 0.66) { drift -= 2.6 * minds; reasons.push('outOfPos'); }
      else if (fit < 0.78) drift -= 0.9 * minds;
      else drift -= 0.4 * (minds - 0.7);
    }
  }

  // 3. Is she getting better? A girl who has stopped improving can lose
  //    heart, but how much depends on her (development plan P5.1). Ambitious
  //    girls mind most and social ones least; and a girl playing well (her
  //    recent form, the recap's performance score, 0.6 or better) mostly
  //    does not mind at all. It used to be -2.4 a week for everyone after four
  //    flat weeks, so a girl at her ceiling was unhappy whatever she did.
  if (typeof ctx.form === 'number') {
    mor.form = mor.form === undefined ? ctx.form : mor.form * 0.65 + ctx.form * 0.35;
  }
  const gains = dev ? (dev.improvements || 0) : 0;
  const sinceLast = gains - (mor.lastGains ?? 0);
  mor.lastGains = gains;
  if (sinceLast > 0) drift += 0.9;
  else {
    mor.flatWeeks = (mor.flatWeeks || 0) + 1;
    if (mor.flatWeeks >= 4) {
      const drive = outlookOf(player).drive;
      const minds = drive === 'ambitious' ? 1 : drive === 'social' ? 0.25 : 0.65;
      const playingWell = (mor.form ?? 0.5) >= 0.6;
      const hit = 2.4 * minds * (playingWell ? (drive === 'ambitious' ? 0.5 : 0) : 1);
      if (hit > 0) drift -= hit;
      if (hit >= 1) reasons.push('stalled');
    }
  }
  if (sinceLast > 0) mor.flatWeeks = 0;

  // 4. Results. Everyone puts up with losing for a while. How much a result
  //    moves her, and how long she puts up with losing, depends on how
  //    competitive she is (content.js, RESULT_FEELING).
  const feel = RESULT_FEELING[competitivenessOf(player)];
  if (ctx.result === 'win') drift += 1.3 * feel.win;
  else if (ctx.result === 'draw') drift += 0.2;
  else if (ctx.result === 'loss') {
    // Losing wears on them, but a girl who is playing and improving will
    // put up with a bad season. Neglect is what actually loses players.
    drift -= 0.55 * feel.loss * ((ctx.relations && ctx.relations.lossCushion) ?? 1);
    mor.lossRun = (mor.lossRun || 0) + 1;
    /* A girl who trusts her coach takes a losing run better (trust plan E4):
       1.2 times the drop at no trust, 0.8 at full trust, as before at 0.5. */
    if (mor.lossRun >= feel.losingRun) { drift -= 0.7 * feel.loss * (1 - 0.4 * (tauEffect(mor, player) - 0.5)); reasons.push('losing'); }
  }
  if (ctx.result === 'win') mor.lossRun = 0;
  /* The run of wins, for the check-in. */
  if (ctx.result === 'win') mor.winRun = (mor.winRun || 0) + 1;
  else if (ctx.result) mor.winRun = 0;

  // 4b. The same squad session week after week: a restless girl gets bored
  //     and a little fed up; one who likes routine does not mind at all.
  if (ctx.sessionRun && sessionAppetite(player, ctx.sessionRun) < 1) drift -= 0.5;

  // 4c. Her best friend at the club, if she has one she cannot be without:
  //     happier together, missing her when they are split between the groups.
  if (ctx.mate === 'together') drift += 0.25;
  else if (ctx.mate === 'apart') drift -= 0.8;

  // 4d. Rivals, the captain, a mentor, and the squad's mix (relationsFor).
  const rel = ctx.relations;
  if (rel) {
    if (rel.rival === 'behind') drift -= 0.8 * (competitivenessOf(player) === 'fierce' ? 1.5 : 1);
    else if (rel.rival === 'ahead') drift += 0.4;
    drift += rel.captain || 0;
    drift += 0.6 * (rel.mentee || 0);
    drift += rel.mentoring || 0;
    if (rel.bickering) drift -= competitivenessOf(player) === 'fierce' ? 0.8 : 0.3;
  }

  // 5. A good player who is not starting notices.
  if (share < 0.4 && ctx.rank !== undefined && ctx.rank <= 4) {
    drift -= 1.8;
    if (!reasons.includes('benched')) reasons.push('overlooked');
  }

  // Temperament colours how she takes it
  const t = player.hidden ? player.hidden.temperament : 'steady';
  if (t === 'steady') drift *= 0.75;
  else if (t === 'nervy') drift *= 1.2;
  else if (t === 'leader' && drift < 0) drift *= 0.7;

  // A player who is being picked and used has a floor: she may be fed up,
  // but she is not walking out. Only genuine neglect goes below it.
  const neglected = reasons.includes('benched') || reasons.includes('outOfPos');
  const floor = neglected ? 0 : 32;
  mor.value = clamp(mor.value + drift, floor, 100);
  mor.reasons = reasons;
  return mor;
}


/* How likely she is to walk at the end of the season. */
function departureRisk(mor, player) {
  if (mor.value >= 30) return 0;
  const base = (30 - mor.value) / 30;          // 0 at 30, 1 at 0
  const ethic = player.hidden ? player.hidden.application.ethic : 'ordinary';
  const loyalty = ethic === 'dedicated' ? 0.55 : ethic === 'distracted' ? 1.35 : 1.0;
  /* A girl who has already left one club over not being picked finds it
     easier to leave the next. */
  const restless = player.hidden && player.hidden.outlook && player.hidden.outlook.movedClubs ? 1.3 : 1;
  /* Trust keeps her (trust plan E6): 1.3 times the risk at no trust, 0.7 at
     full trust, as before at 0.5. Only an unhappy girl is at risk at all:
     trust never makes a happy girl walk. */
  const kept = 1 - 0.6 * (tauEffect(mor, player) - 0.5);
  return clamp(base * base * 0.85 * loyalty * restless * kept, 0, 0.9);
}


/* The excuses. She always gives one, and it is never the real reason. */
const DEPARTURE_EXCUSES = [
  'has not renewed her membership this season. She has decided to pursue her true life passion: competitive duck herding.',
  'has left the club. She bought a metal detector last weekend and claims she is "on the absolute verge" of finding Roman gold in Heaton Park.',
  'has handed in her bib. She got cast as "Background Tree #3" in a touring musical and says netball conflicts with her rigorous stage rehearsals.',
  'has decided to step away from netball after accidentally joining an underwater hockey team and realising she prefers playing without shoes.',
  'will not be returning this season. She took up the ukulele and refuses to play any sport that might risk a callus on her strumming fingers.',
  'has left the team to focus entirely on launching an artisan sourdough bakery from her mum\u2019s kitchen.',
  'has resigned from the squad. She won a local raffle for a year\u2019s supply of craft slime and has dedicated all her weekend time to making ASMR videos.',
  'has left the club. She insists her true calling is high-speed competitive cup stacking and says netball court lines are "too emotionally restrictive".',
  'has informed you she cannot play this season because she is running an increasingly demanding Instagram fan page for her neighbour\u2019s cat.',
  'has retired from netball. She took one look at the horizontal winter rain at Wright Robinson Sports College and decided to learn flamenco instead.',
  'has left the team. She claims she needs to retire from sports to focus strictly on her upcoming GCSEs\u2026 despite only being 12 years old.',
  'has quit the squad after taking up roller derby, citing a desire for a sport where "stepping" is actively encouraged.',
  'has handed in her kit. She won a year-long pass to a local trampoline park and refuses to land on hardwood courts ever again.',
  'has left the club. Her parents report she has become deeply involved in the world of competitive alpaca breeding.',
  'has decided not to re-register. She is convinced she has mastered the game of netball and wishes to "leave while at the top of her craft".',
];


function departureExcuse(rng, playerName, used) {
  // Try not to repeat an excuse the manager has already seen
  const pool = DEPARTURE_EXCUSES.map((_, i) => i).filter((i) => !used || !used.includes(i));
  const list = pool.length ? pool : DEPARTURE_EXCUSES.map((_, i) => i);
  const idx = list[Math.floor(rng() * list.length)];
  return { idx, text: `${playerName} ${DEPARTURE_EXCUSES[idx]}` };
}


/* A new girl joins. She is generated at the squad's current age band, so
   an U17 side does not suddenly acquire a twelve-year-old.            */
function makeReplacement(rng, club, seasonNo, idx) {
  const band = bandForSeason(seasonNo);
  // New arrivals are a little below the squad's standard: she has to earn it
  const strength = Math.max(4, club.strength - 0.8 - rng() * 1.2);
  const posCounts = {};
  for (const p of club.team.players) posCounts[p.pos] = (posCounts[p.pos] || 0) + 1;
  // Fill the thinnest position first
  const pos = POS_ORDER.reduce((a, b) => ((posCounts[b] || 0) < (posCounts[a] || 0) ? b : a), POS_ORDER[0]);

  const taken = new Set(club.team.players.map((p) => p.name));
  let player = makePlayer(rng, pos, strength, 900 + idx);
  let guard = 0;
  while (taken.has(player.name) && guard < 40) { player = makePlayer(rng, pos, strength, 900 + idx); guard++; }

  // The age of one of the girls she joins
  player.age = 12;
  setAge(rng, player, ageLikeSquad(player, club.team.players, band.tier));
  return player;
}


/* End of season: who has had enough? Called after the last match, before
   the new season is built. Never leaves the squad unable to field seven. */
function processDepartures(rng, club, seasonNo, usedExcuses, opts = {}) {
  /* `opts.squads`: the managed club runs a first team and a development
     group. Development players can leave too, and nobody is put in
     automatically: newcomers come through the taster sessions instead. */
  if (opts.squads) return processSquadDepartures(rng, club, usedExcuses);
  const departures = [];
  const MIN_SQUAD = 10;        // never leave her without proper cover
  const MAX_DEPARTURES = 2;    // losing the whole squad is not a story

  const candidates = club.team.players
    .map((p) => ({ p, mor: club.morale ? club.morale[p.id] : null }))
    .filter((x) => x.mor)
    .map((x) => ({ ...x, risk: departureRisk(x.mor, x.p) }))
    .filter((x) => x.risk > 0)
    .sort((a, b) => b.risk - a.risk);

  for (const c of candidates) {
    if (departures.length >= MAX_DEPARTURES) break;
    if (club.team.players.length - departures.length <= MIN_SQUAD) break;
    if (rng() >= c.risk) continue;
    const ex = departureExcuse(rng, c.p.name, usedExcuses);
    usedExcuses.push(ex.idx);
    departures.push({
      player: c.p,
      morale: Math.round(c.mor.value),
      reasons: c.mor.reasons.slice(),
      excuse: ex.text,
    });
  }

  // Remove them, and bring in replacements to get back to a full squad
  const arrivals = [];
  if (departures.length) {
    const gone = new Set(departures.map((d) => d.player.id));
    club.team.players = club.team.players.filter((p) => !gone.has(p.id));
    for (const id of gone) {
      delete club.avail[id]; delete club.dev[id];
      if (club.morale) delete club.morale[id];
      if (club.seasonStats) delete club.seasonStats[id];
    }
    const target = 12;
    for (let i = club.team.players.length; i < target; i++) {
      const np = makeReplacement(rng, club, seasonNo, i);
      club.team.players.push(np);
      club.avail[np.id] = newAvailability();
      club.dev[np.id] = newDevelopment(np);
      if (club.morale) club.morale[np.id] = newMorale();
      if (club.morale) seedNewcomerTrust(null, club, np);
      arrivals.push(np);
    }
  }
  return { departures, arrivals };
}



function processSquadDepartures(rng, club, usedExcuses) {
  const departures = [];
  const consider = (list, max, floor) => {
    const out = [];
    const candidates = list
      .map((p) => ({ p, mor: club.morale ? club.morale[p.id] : null }))
      .filter((x) => x.mor)
      .map((x) => ({ ...x, risk: departureRisk(x.mor, x.p) }))
      .filter((x) => x.risk > 0)
      .sort((a, b) => b.risk - a.risk);
    for (const c of candidates) {
      if (out.length >= max || list.length - out.length <= floor) break;
      if (rng() >= c.risk) continue;
      const ex = departureExcuse(rng, c.p.name, usedExcuses);
      usedExcuses.push(ex.idx);
      out.push({ player: c.p, morale: Math.round(c.mor.value), reasons: c.mor.reasons.slice(), excuse: ex.text });
    }
    return out;
  };
  departures.push(...consider(club.team.players, 2, 7));
  departures.push(...consider(developmentOf(club), 2, 0).map((d) => ({ ...d, fromDevelopment: true })));

  /* STEPPING AWAY. Not every girl who goes is unhappy. A girl in the
     development group with a lot else on may decide to take a year out, for
     an ordinary reason rather than a joke one. The door stays open: she is
     remembered, and may come back to a taster session in a later season,
     skills intact, once her life has room for netball again. */
  const leaving = new Set(departures.map((d) => d.player.id));
  for (const p of developmentOf(club)) {
    if (leaving.has(p.id)) continue;
    const o = outlookOf(p);
    if (o.busy < 0.6 || rng() >= 0.3) continue;
    const why = LIFE_REASONS[Math.floor(rng() * LIFE_REASONS.length)];
    departures.push({
      player: p, morale: Math.round(club.morale?.[p.id]?.value ?? MORALE_START), reasons: [],
      excuse: `${p.name} is taking a break from netball to concentrate on ${why}. She says she might come back.`,
      fromDevelopment: true, steppingAway: true,
    });
    club.steppedAway = (club.steppedAway || []).concat({ player: p, dev: club.dev[p.id] }).slice(-10);
  }
  const gone = new Set(departures.map((d) => d.player.id));
  club.team.players = club.team.players.filter((p) => !gone.has(p.id));
  club.development = developmentOf(club).filter((p) => !gone.has(p.id));
  for (const id of gone) {
    delete club.avail[id]; delete club.dev[id];
    if (club.morale) delete club.morale[id];
    if (club.seasonStats) delete club.seasonStats[id];
  }
  return { departures, arrivals: [], notes: reviewHelpers(rng, club) };
}


/* ============================================================
   SQUADS: THE FIRST TEAM AND THE DEVELOPMENT GROUP

   Junior netball has no transfer market. Girls play for the club where they
   live, and they rarely move. What a coach controls is who is registered for
   the first team, who trains with the development group, and who she invites
   in from the taster sessions at the start of a season.

   `club.team.players` stays the first team, because everything that plays a
   match reads it. `club.development` is the second group. Both share the
   club's `avail`, `dev` and `morale` maps, keyed by player id, so a girl keeps
   her history whichever group she is in.

   BEING STOOD DOWN IS NOT THE END. Three things make sure of it:
     - She keeps training. The development group has its own weekly session,
       and the hidden development rates (early, typical, late) carry on
       exactly as before. A late developer stood down at twelve can be the
       best player in the club at fifteen.
     - How she takes it depends on who she is. Her OUTLOOK is hidden: how much
       netball matters to her (`drive`) and how much else is going on in her
       life this year (`busy`). A girl who wants it badly takes it hard and
       trains harder for a while — she has a point to prove. A girl who is
       mostly there for her friends shrugs. A girl with exams and three other
       clubs may be relieved.
     - Outlook changes. Every season `busy` is drawn again: the girl who had
       no time last year may have plenty this year, and the news says so in a
       line a coach would actually hear.
   She only ever leaves of her own accord, through the same morale and
   departure-risk system as everybody else.
   ============================================================ */

/* Real reasons a twelve-to-sixteen-year-old steps back for a while. */
const LIFE_REASONS = [
  'her swimming squad', 'her music exams', 'the school play', 'her schoolwork',
  'her dancing', 'Scouts and Duke of Edinburgh', 'her football team', 'helping out at home',
];

const FIRST_TEAM_MIN = 10;   // seven on court and cover for knocks and holidays
const FIRST_TEAM_MAX = 12;   // the league's registered squad
const DEV_PLACES = 8;        // what the volunteer coaches and the court can take
const HELPER_PLACES = 2;     // each parent helper makes room for two more
const MAX_HELPERS = 2;

/* Development places: the coaches' own eight, and two for each parent who
   helps out. */
function devPlacesOf(club) {
  return DEV_PLACES + HELPER_PLACES * ((club.helpers || []).length);
}

function developmentOf(club) {
  if (!club.development) club.development = [];
  return club.development;
}

/* The first team proper: everyone in it except a development girl who is
   only playing up this week. Limits are counted on this. */
function registeredOf(club) {
  return club.team.players.filter((p) => !p.playingUp);
}

/* The bare moves, with no checks and no news. New arrays, not edits in
   place, so anything holding the old list sees that it changed. */
function moveToDevelopment(club, p) {
  club.team.players = club.team.players.filter((x) => x.id !== p.id);
  club.development = [...developmentOf(club), p];
}
function moveToFirstTeam(club, p) {
  club.development = developmentOf(club).filter((x) => x.id !== p.id);
  if (!club.team.players.some((x) => x.id === p.id)) club.team.players = [...club.team.players, p];
}

/* Her outlook, created on first use for players from before squads existed.
   Deterministic from her id, so it does not consume the game's random stream
   and an old save gets the same answer every time it is loaded. */
const DRIVES = ['social', 'steady', 'ambitious'];
function outlookOf(player) {
  const h = player.hidden || (player.hidden = {});
  if (!h.outlook) {
    const d = traitHash(player.id, 'drive');
    const b = traitHash(player.id, 'busy:1');
    h.outlook = {
      drive: d < 0.28 ? 'social' : d < 0.72 ? 'steady' : 'ambitious',
      busy: b < 0.22 ? 0.6 + b * 1.6 : b * 0.5,
      pointToProve: 0,
    };
  }
  return h.outlook;
}

/* A new season can change what else is going on in her life. Persistent but
   not permanent: a busy year is more likely to follow a busy year. Hashed on
   her id and the season rather than drawn from the game's rng. */
function renewOutlook(player, seasonNo) {
  const o = outlookOf(player);
  const before = o.busy;
  const stay = traitHash(player.id, `stay:${seasonNo}`);
  const roll = traitHash(player.id, `busy:${seasonNo}`);
  if (!(before >= 0.6 && stay < 0.45)) {
    o.busy = roll < 0.22 ? 0.6 + roll * 1.6 : roll * 0.5;
  }
  /* Rarely, what netball means to her shifts a step. */
  const shift = traitHash(player.id, `drive:${seasonNo}`);
  const i = DRIVES.indexOf(o.drive);
  if (shift < 0.06 && i > 0) o.drive = DRIVES[i - 1];
  else if (shift > 0.92 && i < DRIVES.length - 1) o.drive = DRIVES[i + 1];
  if (before >= 0.6 && o.busy < 0.4) return 'freer';
  if (before < 0.4 && o.busy >= 0.6) return 'busier';
  return null;
}

/* The registration windows: pre-season (week 1) and halfway. Moves between
   the groups are only possible while one is open, so a decision has to be
   lived with for half a season. */
function registrationWindow(league) {
  const mid = Math.floor(league.fixtures.length / 2) + 1;
  if (league.week === 1) return { open: true, kind: 'preseason', label: 'Pre-season registration', mid };
  if (league.week === mid) return { open: true, kind: 'midseason', label: 'Mid-season registration', mid };
  return { open: false, nextWeek: league.week < mid ? mid : null, mid };
}

function canMove(league) {
  const w = registrationWindow(league);
  if (!w.open) return 'Squads can only change in a registration window.';
  if (league.weekLifecycle && league.weekLifecycle.fixturesComplete) return 'This week is finished.';
  return null;
}

const MORALE_FOR_STANDING_DOWN = { ambitious: -20, steady: -11, social: -4 };
const MORALE_FOR_PROMOTION = { ambitious: 15, steady: 10, social: 6 };

/* Move a first-team player to the development group. */
function standDown(league, playerId) {
  const club = playerClub(league);
  const why = canMove(league);
  if (why) return { ok: false, error: why };
  const i = club.team.players.findIndex((p) => p.id === playerId);
  if (i < 0) return { ok: false, error: 'She is not in the first team.' };
  if (club.team.players[i].playingUp) return { ok: false, error: 'She is only playing up this week. She is still in the development group.' };
  if (registeredOf(club).length <= FIRST_TEAM_MIN) {
    return { ok: false, error: `The first team needs at least ${FIRST_TEAM_MIN}. Register someone else first.` };
  }
  /* No place check here. Places limit how many NEW girls the club can take
     in; a girl already at the club can always move between the groups.
     With both groups full, checking here left nobody able to move at all. */
  const p = club.team.players[i];
  moveToDevelopment(club, p);
  const o = outlookOf(p);
  const mor = club.morale[p.id] || (club.morale[p.id] = newMorale());
  let delta = MORALE_FOR_STANDING_DOWN[o.drive];
  let text;
  if (o.busy >= 0.6) {
    delta = 4;
    text = `${p.name} seemed almost relieved. She has a lot on this year.`;
  } else if (o.drive === 'ambitious') {
    o.pointToProve = 12;
    text = `${p.name} took it hard. She asked what she needs to work on.`;
  } else if (o.drive === 'steady') {
    text = `${p.name} went quiet, but she says she'll keep coming.`;
  } else {
    text = `${p.name} shrugged it off. She is mostly here for her friends.`;
  }
  mor.value = clamp(mor.value + delta, 0, 100);
  mor.stoodDown = (mor.stoodDown || 0) + 1;
  /* Told straight this season where she stood: it stings her trust half as
     much (trust plan, "Be straight with her"). */
  if (mor.toldStraight && mor.toldStraight.seasonNo === league.seasonNo) mor.stoodDownSoft = (mor.stoodDownSoft || 0) + 1;
  mor.devWeeks = 0;
  /* Promised a place this season: now broken. And being moved down never
     counts towards being with her friend (trust plan, clashes). */
  const recBefore = mor.trustRecord || 0;
  settleNow(league, club, p, ['PLACE'], 'broken');
  noteHardMoment(league, mor, 'stoodDown', (mor.trustRecord || 0) - recBefore);
  for (const e of expectationsOf(club, p)) if (e.kind === 'TOGETHER') e.movedDown = true;
  mor.reasons = delta < 0 ? ['stoodDown'] : [];
  logEntry(league, club, p.id, { kind: 'squad', text: `Stood down to the development group. ${text}` });
  return { ok: true, news: [{ kind: 'squad', text }] };
}

/* Register a development player for the first team. */
function promote(league, playerId) {
  const club = playerClub(league);
  const why = canMove(league);
  if (why) return { ok: false, error: why };
  const dev = developmentOf(club);
  const upNow = club.team.players.find((p) => p.id === playerId && p.playingUp);
  const p = upNow || dev.find((x) => x.id === playerId);
  if (!p) return { ok: false, error: 'She is not in the development group.' };
  if (registeredOf(club).length >= FIRST_TEAM_MAX) {
    return { ok: false, error: `The first team is full (${FIRST_TEAM_MAX}). Stand someone down first.` };
  }
  /* A girl playing up this week is registered where she stands. */
  if (upNow) delete upNow.playingUp;
  else moveToFirstTeam(club, p);
  const o = outlookOf(p);
  const mor = club.morale[p.id] || (club.morale[p.id] = newMorale());
  const back = (mor.stoodDown || 0) > 0;
  let delta = MORALE_FOR_PROMOTION[o.drive];
  let text = back
    ? `${p.name} is back in the first team.`
    : `${p.name} is registered for the first team.`;
  if (o.busy >= 0.6) {
    delta = 2;
    text += ' She is pleased, though she is worried about fitting it all in.';
  } else if (o.drive === 'ambitious') text += ' She is thrilled.';
  else if (o.drive === 'social') text += ' Pleased, if a bit nervous.';
  mor.value = clamp(mor.value + delta, 0, 100);
  mor.reasons = [];
  mor.devWeeks = 0;
  /* A way back she was promised, kept; or one she did not expect. */
  for (const e of expectationsOf(club, p)) if (e.kind === 'TOGETHER') e.movedDown = false;
  if (!settleNow(league, club, p, ['CHANCE'], 'met')) surprise(league, club, p, 0.04, 'promoted');
  o.pointToProve = 0;
  logEntry(league, club, p.id, { kind: 'squad', text: `Registered for the first team. ${text}` });
  return { ok: true, news: [{ kind: 'squad', text }] };
}

/* ============================================================
   TRUST (docs/trust-plan.html)

   How far she believes her coach's words. Not her mood: mood is how she
   feels about her situation this week and moves quickly; trust moves slowly,
   and only when what the manager says meets what actually happens.

   Her TRUST LEVEL (tau, 0..1) is where her personality starts her, plus
   `trustRecord`, the hidden running record that check-in replies, position
   talks and captaincy write to. Nothing in it reads her mood, so nothing
   built on it counts a happy girl's mood twice.

   Phase 1: the level, the record fading slowly back to nothing (2% a week,
   a half-life of about two and a half seasons), check-ins that count for
   less when they come every week, the armband, newcomers who hear what the
   manager is like, and a developer's view of all of it (trustSnapshot and
   the story log). Nothing here touches a match.
   ============================================================ */

const TRUST_RECORD_MIN = -0.4;
const TRUST_RECORD_MAX = 0.3;
const TRUST_DRIFT = 0.02;                // of the record, back towards 0, each week
const REPLY_PACING_WEEKS = 4;            // a talk sooner than this after the last earns a share (weeks / 4)
const TALK_MOOD_TILT = 0.3;              // how far mood tilts the position talk
const TALK_OFFSET = 0;                   // tuned so the talk agrees as often as before
const CAPTAIN_TRUST = { proud: 0.15, pleased: 0.15, daunted: 0.08 };
const CAPTAIN_STRIPPED = -0.10;
const NEWCOMER_SHARE = 0.5;              // of the squad's average record
const NEWCOMER_BURNED = -0.05;           // left her last club over not being picked
const TRUST_LOG_MAX = 4000;

/* Where her personality starts her, before anything the manager has done. */
function trustBaseline(p) {
  const temper = p.hidden ? p.hidden.temperament : 'steady';
  let t = 0.5;
  if (temper === 'nervy') t += 0.05;                      // looks to the coach
  else if (temper === 'leader') t -= 0.05;                // has her own ideas
  if (outlookOf(p).drive === 'ambitious') t += 0.04;      // listens to anything that helps
  return t;
}

/* Her trust level, tau, 0..1. Read-only. */
/* τ from her morale record alone, for code that has no club to hand. */
function tauOf(mor, p) {
  return clamp(trustBaseline(p) + ((mor && mor.trustRecord) || 0), 0, 1);
}

/* For harnesses only (tools/dev-harness/spiral.mjs): switch off what trust
   does to a losing run and to leaving (E4, E6), to measure the game without
   them. The game never calls it. */
let trustEffectsOn = true;
function setTrustEffects(on) { trustEffectsOn = !!on; }
const tauEffect = (mor, p) => (trustEffectsOn ? tauOf(mor, p) : 0.5);

function trustLevel(club, p) {
  const mor = club.morale && club.morale[p.id];
  return clamp(trustBaseline(p) + ((mor && mor.trustRecord) || 0), 0, 1);
}

const r3 = (x) => Math.round(x * 1000) / 1000;

/* The story log: every change to trust, as plain records, when a developer
   or a harness has turned it on (league.trustLogOn). Off, it costs nothing
   and the save does not grow. */
function logTrust(league, entry) {
  if (!league || !league.trustLogOn) return;
  const log = league.trustLog || (league.trustLog = []);
  log.push({ season: league.seasonNo, week: league.week, ...entry });
  if (log.length > TRUST_LOG_MAX) log.splice(0, log.length - TRUST_LOG_MAX);
}

/* Move her trust record by `delta`, within its bounds, and log it. Returns
   the change actually made. */
function shiftTrust(league, club, p, delta, event, extra = {}) {
  if (!delta) return 0;
  if (!club.morale) club.morale = {};
  const mor = club.morale[p.id] || (club.morale[p.id] = newMorale());
  const tauBefore = trustLevel(club, p);
  const before = mor.trustRecord || 0;
  mor.trustRecord = clamp(before + delta, TRUST_RECORD_MIN, TRUST_RECORD_MAX);
  logTrust(league, {
    id: p.id, name: p.name, event, ...extra,
    delta: r3(mor.trustRecord - before), record: r3(mor.trustRecord),
    trustBefore: r3(tauBefore), trustAfter: r3(trustLevel(club, p)),
  });
  return mor.trustRecord - before;
}

/* Weeks from a check-in key ('season:week') to now. */
function weeksSinceKey(league, key) {
  if (!key) return Infinity;
  const [seasonNo, week] = String(key).split(':').map(Number);
  return weeksBetween(league, { seasonNo, week });
}

/* What a check-in reply does to trust (checkin.js). A good answer earns its
   full amount only if you had not talked with her for four weeks; sooner,
   a share. Checking in with everyone every week is not free trust. A bad
   one always costs in full. */
function replyTrust(league, club, p, amount, replyId, earlier = null) {
  if (!amount) return 0;
  const mor = club.morale && club.morale[p.id];
  /* The talks before this one: her last check-in and her last word at a hard
     moment (checkin.js, wordWithHer), unless the caller says otherwise. */
  const keys = earlier || (mor ? [mor.checkInPrev, mor.lastWord] : []);
  /* Graded (retuned in phase 3): a week after the last talk earns a quarter,
     two weeks half, three weeks three quarters, four or more the lot. So
     checking in weekly earns no more over a season than once a month. */
  const since = mor ? Math.min(...keys.map((k) => weeksSinceKey(league, k))) : Infinity;
  const share = amount > 0 && since < REPLY_PACING_WEEKS ? Math.max(1, since) / REPLY_PACING_WEEKS : 1;
  return shiftTrust(league, club, p, amount * share, 'reply', { reply: replyId, paced: share < 1 });
}

/* Once a week for the managed club: every girl's record fades a little back
   towards nothing. Mistakes heal; good work has to be kept up. */
function trustWeek(league, club) {
  let n = 0;
  let total = 0;
  for (const p of [...club.team.players, ...developmentOf(club)]) {
    const mor = club.morale && club.morale[p.id];
    /* Where she started the season, for the season review's "who came
       round" (seasonTrustLines). */
    if (mor && (!mor.tauStart || mor.tauStart.seasonNo !== league.seasonNo)) {
      mor.tauStart = { seasonNo: league.seasonNo, tau: r3(trustLevel(club, p)) };
    }
    if (!mor || !mor.trustRecord) continue;
    const before = mor.trustRecord;
    mor.trustRecord = Math.abs(before) < 0.0005 ? 0 : before * (1 - TRUST_DRIFT);
    n++;
    total += mor.trustRecord - before;
  }
  if (n) logTrust(league, { event: 'drift', count: n, delta: r3(total) });
}

/* A girl joining the managed club hears what the manager is like: she starts
   part of the way towards the squad's average record. One who left her last
   club over not being picked starts a little warier. Call after she has a
   morale record and before she is counted in the squad. */
function seedNewcomerTrust(league, club, p) {
  if (!club || !club.isPlayer) return;
  if (!club.morale) club.morale = {};
  const mor = club.morale[p.id] || (club.morale[p.id] = newMorale());
  if (mor.trustRecord !== undefined) return;
  const others = [...club.team.players, ...developmentOf(club)].filter((x) => x.id !== p.id);
  const recs = others.map((x) => (club.morale[x.id] && club.morale[x.id].trustRecord) || 0);
  const avg = recs.length ? recs.reduce((a, b) => a + b, 0) / recs.length : 0;
  const burned = outlookOf(p).movedClubs ? NEWCOMER_BURNED : 0;
  mor.trustRecord = 0;
  shiftTrust(league, club, p, NEWCOMER_SHARE * avg + burned, 'newcomer', { squadAverage: r3(avg) });
}

/* ============================================================
   EXPECTATIONS (trust plan, phase 3)

   What the manager says can leave her expecting something. She never says
   what, and the manager is never shown it. Whether it comes true moves her
   trust record, and she talks about how it turned out at the next check-in.

   Seven kinds, all about things the manager controls:
     MINUTES   more court time soon
     BIB       her own bib (Prefers) back
     CHANCE    a fair chance: a match with 2+ quarters, or back to the first team
     PLACE     safe in the first team this season; broken if she is stood down
     NOTICED   her effort seen: picked for 2+ quarters, a role, or later a
               reply that lands well (half)
     TOGETHER  in the same squad as her best friend (half strength)
     TRIAL     played in the bib she agreed to try in a position talk

   Each has a patience window in league weeks (her personality sets it);
   weeks she was not available add to it, and the breaks between seasons do
   not count. PLACE, and a CHANCE given in the development group, last the
   season. Settled each week after the match (managedSquadWeek): met as soon
   as its target is reached; at the window's end, met, partly met or missed.
   What a result is worth depends on how far she trusted you before it, on
   who she is, on how crowded the promise was, and on her own form.

   Deterministic: no random numbers. Sealed in saves.
   ============================================================ */

const EXP_MAX = 3;
const EXP_SHARED = { MINUTES: true, CHANCE: true, BIB: true, TRIAL: true };
const EXP_MET = 0.6;
const EXP_PARTLY = 0.25;
const TRIAL_QUARTERS = 8;
const SURPRISE_GAP = 4;                  // weeks between unexpected kindnesses

/* How many league weeks she waits before judging. */
function patienceOf(p) {
  const h = p.hidden || {};
  const o = outlookOf(p);
  let w = 4;
  if (h.temperament === 'nervy') w--;
  if (o.drive === 'ambitious') w--;
  if (competitivenessOf(p) === 'fierce') w--;
  if (h.temperament === 'steady') w += 2;
  if (o.drive === 'social') w += 2;
  if ((p.age ?? 12) >= 18) w++;
  return clamp(w, 2, 8);
}

function expectationsOf(club, p) {
  const mor = club.morale && club.morale[p.id];
  return (mor && mor.expectations) || [];
}

function hasOpen(club, p, kinds) {
  return expectationsOf(club, p).some((e) => kinds.includes(e.kind));
}

/* Something she might say about it at her next check-in (checkin.js reads
   mor.promiseNews; saying it clears it). */
function promiseNews(league, mor, kind, result) {
  const news = (mor.promiseNews || []).filter((n) => !(n.kind === kind && n.result === result));
  news.push({ kind, result, seasonNo: league.seasonNo, week: league.week });
  mor.promiseNews = news.slice(-3);
}

/* Take an expectation away without any effect on trust. */
function dropExpectation(league, club, p, e, how) {
  const mor = club.morale[p.id];
  mor.expectations = (mor.expectations || []).filter((x) => x !== e);
  logTrust(league, { id: p.id, name: p.name, event: how, kind: e.kind, strength: e.strength, progress: r3(e.progress || 0) });
}

/* Make one. opts: strength (before crowding), source, topic, pos (BIB,
   TRIAL), seasonLong, friendId, from and prevPref (TRIAL). Returns it, or
   null if it cannot apply to her. */
function createExpectation(league, club, p, kind, opts = {}) {
  if (!club.morale) club.morale = {};
  const mor = club.morale[p.id] || (club.morale[p.id] = newMorale());
  const list = mor.expectations || (mor.expectations = []);
  const inFirst = club.team.players.some((x) => x.id === p.id);
  if (kind === 'PLACE' && !inFirst) return null;
  const pos = opts.pos || (kind === 'BIB' ? preferredPos(p) : null);
  /* Clash: agreeing to try a new bib means she no longer holds you to her old one. */
  if (kind === 'TRIAL') for (const e of list.filter((x) => x.kind === 'BIB')) dropExpectation(league, club, p, e, 'cancelled');
  let strength = opts.strength ?? 1;
  /* A crowded bench weakens a promise: she can see who else is waiting. */
  if (EXP_SHARED[kind]) {
    const bibKind = kind === 'BIB' || kind === 'TRIAL';
    const others = everyoneAt(club).filter((x) => x.id !== p.id && expectationsOf(club, x).some((e) =>
      (bibKind ? (e.kind === 'BIB' || e.kind === 'TRIAL') && e.pos === pos : e.kind === kind))).length;
    strength /= 1 + 0.5 * others;
  }
  const window = opts.seasonLong || kind === 'PLACE' ? null : patienceOf(p) + (kind === 'TRIAL' ? 2 : 0);
  const same = list.find((e) => e.kind === kind && (!pos || e.pos === pos));
  if (same) {
    /* The same promise again renews it; it does not stack. */
    if (window) { same.window = window; same.weeksLeft = window; }
    same.strength = r3(Math.max(same.strength, strength));
    logTrust(league, { id: p.id, name: p.name, event: 'renewed', kind, strength: same.strength });
    return same;
  }
  if (list.length >= EXP_MAX) dropExpectation(league, club, p, list[0], 'replaced');
  const e = {
    kind, strength: r3(strength), source: opts.source || 'checkin', topic: opts.topic || null,
    seasonNo: league.seasonNo, week: league.week,
    window, weeksLeft: window,
    seasonLong: window === null ? league.seasonNo : null,
    progress: 0,
  };
  if (pos) e.pos = pos;
  if (kind === 'TRIAL') { e.from = opts.from || null; e.prevPref = opts.prevPref ?? null; e.bibQ = 0; }
  if (kind === 'MINUTES') { e.baseShare = r3(mor.minutesShare ?? 0.5); e.qPlayed = 0; e.qAvail = 0; e.matches = 0; }
  if (kind === 'BIB') { e.bibQ = 0; e.totalQ = 0; }
  if (kind === 'TOGETHER') { e.friendId = opts.friendId || null; e.weeks = 0; e.togetherWeeks = 0; }
  mor.expectations.push(e);
  logTrust(league, { id: p.id, name: p.name, event: 'created', kind, strength: e.strength, window, source: e.source, topic: e.topic });
  return e;
}

/* What a result is worth to her trust record. One rule for every kind. */
function expectationDelta(club, p, e, result) {
  const mor = club.morale[p.id];
  const tau = trustLevel(club, p);
  const h = p.hidden || {};
  const o = outlookOf(p);
  const compete = competitivenessOf(p);
  let r = result;
  let scale = 1;
  /* Her own form can excuse it: dropping a girl who is struggling is fair. */
  const poorForm = mor.form !== undefined && mor.form < 0.4;
  if (poorForm && (r === 'missed' || r === 'broken') && ['PLACE', 'MINUTES', 'CHANCE'].includes(e.kind)) {
    if ((p.age ?? 12) >= 18 || insightOf(p) >= 1.25) return { delta: 0, result: 'excused' };
    if (r === 'broken') r = 'missed';
    else scale = 0.5;
  }
  let d;
  if (r === 'met') d = 0.05 * (1 - 0.5 * tau);
  else if (r === 'partly') {
    d = compete === 'fierce' || o.drive === 'ambitious' ? -0.025
      : compete === 'easygoing' || o.drive === 'social' || h.temperament === 'steady' ? 0.025 : 0;
  } else if (r === 'missed') d = -0.075 * (1.25 - 0.5 * tau);
  else if (r === 'broken') d = -0.12 * (0.75 + 0.5 * tau);
  else if (r === 'withdrawn') d = -0.075 * (1.25 - 0.5 * tau) / 4;
  else d = 0;
  /* Who she is. */
  const factor = h.temperament === 'nervy' ? 1.2
    : h.temperament === 'steady' || o.drive === 'social' ? 0.8 : 1;
  d *= factor;
  if (d < 0 && compete === 'fierce') d *= 1.2;
  /* Told straight this season: a broken place stings half as much. */
  if (r === 'broken' && mor.toldStraight && mor.toldStraight.seasonNo === e.seasonNo) d *= 0.5;
  return { delta: d * scale * (e.strength ?? 1), result: r };
}

/* Settle several results at once. If one decision meets one expectation and
   misses or breaks another, only the larger change applies. */
function applyResults(league, club, p, results) {
  if (!results.length) return;
  const mor = club.morale[p.id];
  const scored = results.map(({ e, result }) => ({ e, ...expectationDelta(club, p, e, result), asked: result }));
  const mixed = scored.some((x) => x.delta > 0) && scored.some((x) => x.delta < 0);
  const keep = mixed ? [scored.reduce((a, b) => (Math.abs(b.delta) > Math.abs(a.delta) ? b : a))] : scored;
  for (const x of scored) {
    mor.expectations = (mor.expectations || []).filter((y) => y !== x.e);
    const used = keep.includes(x);
    if (used && x.delta) {
      shiftTrust(league, club, p, x.delta, x.result, { kind: x.e.kind, strength: x.e.strength, progress: r3(x.e.progress || 0) });
    } else {
      logTrust(league, { id: p.id, name: p.name, event: used ? x.result : 'superseded', kind: x.e.kind, progress: r3(x.e.progress || 0) });
    }
    if (x.e.kind === 'TRIAL') {
      if (x.asked === 'met') mor.value = clamp(mor.value + 3, 0, 100);
      if (x.asked === 'missed') {
        mor.value = clamp(mor.value - 4, 0, 100);
        /* Never given a go there: she goes back to her old bib. */
        if (p.prefPos === x.e.pos) {
          if (x.e.prevPref) p.prefPos = x.e.prevPref; else delete p.prefPos;
          if (mor.posTalk && mor.posTalk.pos === x.e.pos) mor.posTalk.reviewed = true;
        }
      }
    }
    if (!used) continue;
    const said = x.result === 'met' || (x.result === 'partly' && x.delta > 0) ? 'kept'
      : x.result === 'missed' || x.result === 'broken' || (x.result === 'partly' && x.delta < 0) ? 'broken' : null;
    if (said) promiseNews(league, mor, x.e.kind, said);
    /* The big ones get round the squad (spreadEvent). */
    if ((x.e.kind === 'PLACE' && x.result === 'broken') || (['CHANCE', 'MINUTES'].includes(x.e.kind) && x.result === 'met')) {
      spreadEvent(league, club, p, x.e, x.result);
    }
  }
}

/* TRUST SPREADS (trust plan, phase 6). Only events spread, never trust
   levels, or every girl would drift to the squad average. Only the big
   ones: a broken PLACE, and a CHANCE or MINUTES fully met. Each goes one
   step, along relationships the game already has: her best friend (either
   way round) at half strength, her mentor or mentee at 40%, the captain at
   30%. The captain passes on good news and bad to the whole squad at 20%:
   what happened to her, and what she heard from others. A rival hears
   nothing: she isn't sorry. Each girl takes in at most one a week, the
   biggest to reach her, and takes it as she would (her own trust and
   personality). */
const SPREAD_SHARE = { friend: 0.5, mentor: 0.4, captain: 0.3, squad: 0.2 };

/* What hearing it is worth to her, before the share: the same rule as her
   own result (expectationDelta), with her trust and personality, but no
   excuses about form, which were the other girl's. */
function heardDelta(club, q, result, strength, undo = 0) {
  /* `undo`: what she took in earlier this week, judged as if she had not. */
  const rec = ((club.morale[q.id] && club.morale[q.id].trustRecord) || 0) - undo;
  const tau = clamp(trustBaseline(q) + rec, 0, 1);
  const h = q.hidden || {};
  const o = outlookOf(q);
  let d = result === 'met' ? 0.05 * (1 - 0.5 * tau) : -0.12 * (0.75 + 0.5 * tau);
  d *= h.temperament === 'nervy' ? 1.2 : h.temperament === 'steady' || o.drive === 'social' ? 0.8 : 1;
  if (d < 0 && competitivenessOf(q) === 'fierce') d *= 1.2;
  return d * (strength ?? 1);
}

/* Who hears about something that happened to her, and how: a list of
   { q, share, via }, in squad order. */
function spreadReach(club, p) {
  const all = everyoneAt(club);
  const reach = new Map();
  const offer = (q, via) => {
    if (!q || q.id === p.id) return;
    const cur = reach.get(q.id);
    if (!cur || SPREAD_SHARE[via] > cur.share) reach.set(q.id, { q, share: SPREAD_SHARE[via], via });
  };
  offer(bestMateOf(p, all), 'friend');
  for (const q of all) { const m = bestMateOf(q, all); if (m && m.id === p.id) offer(q, 'friend'); }
  const mentor = mentorOf(club, p);
  if (mentor) offer(mentor.mentor, 'mentor');
  offer(menteeOf(club, p), 'mentor');
  const cap = captainOf(club);
  if (cap) {
    offer(cap, 'captain');
    for (const q of all) offer(q, 'squad');
  }
  return all.filter((q) => reach.has(q.id)).map((q) => reach.get(q.id))
    .filter(({ q }) => { const r = rivalStatus(club, q); return !(r && r.rival.id === p.id); });
}

function spreadEvent(league, club, p, e, result) {
  const said = result === 'met' ? 'kept' : 'broken';
  for (const { q, share, via } of spreadReach(club, p)) {
    const mor = club.morale[q.id] || (club.morale[q.id] = newMorale());
    /* One a week, and it is the biggest that sticks, whatever order the
       week's news came in: bigger news undoes what she heard earlier this
       week (exactly what it changed), and smaller news is ignored. Each is
       judged by her trust before this week's news. */
    const hw = mor.heardWeek;
    const thisWeek = hw && hw.seasonNo === league.seasonNo && hw.week === league.week;
    const d = heardDelta(club, q, result, e.strength, thisWeek ? hw.applied || 0 : 0) * share;
    if (thisWeek) {
      if (Math.abs(d) <= Math.abs(hw.delta ?? 0)) continue;
      if (hw.applied) shiftTrust(league, club, q, -hw.applied, 'unheard', { from: hw.from, replacedBy: p.id });
    }
    const applied = shiftTrust(league, club, q, d, 'heard', { from: p.id, kind: e.kind, via, said });
    mor.heardWeek = { seasonNo: league.seasonNo, week: league.week, from: p.id, delta: r3(d), applied };
    mor.heardNews = { said, from: p.id, via, seasonNo: league.seasonNo, week: league.week };
  }
}

/* Settle one expectation now with a given result (stood down, promoted, a
   role). */
function settleNow(league, club, p, kinds, result, pick = () => true) {
  const list = expectationsOf(club, p).filter((e) => kinds.includes(e.kind) && pick(e));
  if (list.length) applyResults(league, club, p, list.map((e) => ({ e, result })));
  return list.length;
}

/* "Be straight with her" on the same topic withdraws a promise honestly:
   a quarter of the cost of letting it lapse. */
function withdrawExpectations(league, club, p, kinds) {
  return settleNow(league, club, p, kinds, 'withdrawn');
}

/* A hard moment (stood down, left out, the armband taken): what it cost her
   trust, so "a word with her" straight after can cushion it (checkin.js,
   wordWithHer). Only that week. */
function noteHardMoment(league, mor, moment, cost = 0) {
  mor.hardMoment = { moment, seasonNo: league.seasonNo, week: league.week, cost: r3(cost), cushioned: false };
}

/* Told straight at the hard moment: half its trust cost back, the stood-down
   cushion, and any promised place withdrawn honestly. Returns the refund. */
function cushionHardMoment(league, club, p, moment) {
  const mor = club.morale[p.id];
  const h = mor && mor.hardMoment;
  mor.toldStraight = { seasonNo: league.seasonNo, week: league.week };
  let back = 0;
  if (h && h.moment === moment && !h.cushioned && h.seasonNo === league.seasonNo && h.week === league.week) {
    h.cushioned = true;
    if (h.cost < 0) back = shiftTrust(league, club, p, -h.cost / 2, 'cushion', { moment });
    if (moment === 'stoodDown' && (mor.stoodDownSoft || 0) < (mor.stoodDown || 0)) mor.stoodDownSoft = (mor.stoodDownSoft || 0) + 1;
  }
  withdrawExpectations(league, club, p, moment === 'dropped' ? ['PLACE', 'MINUTES'] : ['PLACE']);
  return back;
}

/* She played 2+ quarters in each of her last three matches. */
function isRegularStarter(club, p) {
  const mor = club.morale && club.morale[p.id];
  const r = (mor && mor.recentQuarters) || [];
  return r.length >= 3 && r.every((q) => q >= 2);
}

/* Left out of the matchday squad after starting regularly (the app calls
   this at the lineup). Nothing promised breaks: PLACE is about her
   registration. It is a hard moment all the same. */
function leftOut(league, club, p) {
  const mor = club.morale[p.id] || (club.morale[p.id] = newMorale());
  noteHardMoment(league, mor, 'dropped', 0);
}

/* A reply that lands well counts half towards being noticed. */
function noticeFromReply(league, club, p) {
  const e = expectationsOf(club, p).find((x) => x.kind === 'NOTICED');
  if (!e) return;
  e.progress = Math.min(1, (e.progress || 0) + 0.5);
  if (e.progress >= 1) applyResults(league, club, p, [{ e, result: 'met' }]);
}

/* A role (captain, mentor) is being noticed. With nothing promised, it is a
   kindness she did not expect. */
function noticeFromRole(league, club, p) {
  if (!settleNow(league, club, p, ['NOTICED'], 'met')) surprise(league, club, p, 0.03, 'role');
}

/* Something good she did not expect, with nothing of that kind promised. At
   most one in four weeks. */
function surprise(league, club, p, amount, why) {
  const mor = club.morale[p.id] || (club.morale[p.id] = newMorale());
  if (weeksBetween(league, mor.lastSurprise) < SURPRISE_GAP) return 0;
  mor.lastSurprise = { seasonNo: league.seasonNo, week: league.week };
  const d = shiftTrust(league, club, p, amount * (1 - 0.5 * trustLevel(club, p)), 'surprise', { why });
  promiseNews(league, mor, why, 'surprise');
  return d;
}

/* Her week, after the match. wk: { available, quarters, positions,
   inFirst, together, lastWeek (of the season), seasonNo }. */
function settleExpectations(league, club, p, wk) {
  const mor = club.morale[p.id];
  const list = [...(mor.expectations || [])];
  const results = [];
  for (const e of list) {
    const q = wk.quarters || 0;
    const at = (pos) => (wk.positions && wk.positions[pos]) || 0;
    if (e.kind === 'MINUTES' && wk.available) {
      e.qAvail += 4; e.qPlayed += q; e.matches++;
      const share = e.qPlayed / e.qAvail;
      e.progress = clamp(Math.max((share - e.baseShare) / 0.25, (e.qPlayed / e.matches) / 3), 0, 1);
    } else if (e.kind === 'BIB' && q > 0) {
      e.bibQ += at(e.pos); e.totalQ += q;
      e.progress = e.totalQ >= 4 ? clamp((e.bibQ / e.totalQ) / 0.6, 0, 1) : 0;
    } else if (e.kind === 'CHANCE' && q >= 2) {
      e.progress = 1;
    } else if (e.kind === 'NOTICED' && q >= 2) {
      e.progress = 1;
    } else if (e.kind === 'TOGETHER') {
      e.weeks++;
      if (wk.together && !e.movedDown) e.togetherWeeks++;
      e.progress = clamp(e.togetherWeeks / Math.max(1, (e.window || 4) / 2), 0, 1);
    } else if (e.kind === 'TRIAL') {
      e.bibQ += at(e.pos);
      e.progress = clamp(e.bibQ / TRIAL_QUARTERS, 0, 1);
    } else if (e.kind === 'PLACE') {
      e.progress = wk.inFirst ? 1 : 0;
    }
    e.progress = r3(e.progress);
    if (e.window !== null && (wk.available || e.kind === 'TOGETHER')) e.weeksLeft--;
    /* Met as soon as it reaches its target (a place, only at the season's end). */
    if (e.kind !== 'PLACE' && e.progress >= 1) { results.push({ e, result: 'met' }); continue; }
    const seasonOver = e.seasonLong !== null && (wk.lastWeek || wk.seasonNo > e.seasonLong);
    const ended = e.window !== null ? e.weeksLeft <= 0 : seasonOver;
    if (ended) {
      let r;
      if (e.kind === 'PLACE') r = wk.inFirst ? 'met' : 'broken';
      else if (e.kind === 'TRIAL') r = e.bibQ >= 3 ? 'partly' : 'missed';
      else if (e.kind === 'TOGETHER' && wk.together && !e.movedDown) r = 'met';
      else r = e.progress >= EXP_MET ? 'met' : e.progress >= EXP_PARTLY ? 'partly' : 'missed';
      results.push({ e, result: r });
      continue;
    }
    /* Two-thirds through and nothing much yet: she hints. Once. */
    if (e.window && !e.hinted && e.window - e.weeksLeft >= Math.ceil(e.window * 2 / 3) && e.progress < EXP_MET) {
      e.hinted = true;
      promiseNews(league, mor, e.kind, 'waiting');
    }
  }
  applyResults(league, club, p, results);
}

/* THE MANAGED SQUAD'S WEEK AFTER THE MATCH: what happened to each girl for
   next week's check-ins, how she feels about it (morale), and then her
   expectations and anything good she did not expect. Moved here from the
   app so harnesses run exactly what the game runs.

   info: { playedWeek, playedSeason, oppName, fixtureAvailability, result }.
   Mutates the club's morale records. */
function managedSquadWeek(league, club, mm, info) {
  const squad = club.team.players;
  if (!club.morale) club.morale = {};
  const fixtureAvailability = info.fixtureAvailability || {};
  const result = info.result;
  // Rank the squad on overall ability, so a good player being left out counts
  const ranked = [...squad].sort((a, b) =>
    Object.values(b.attr).reduce((x, y) => x + y, 0) - Object.values(a.attr).reduce((x, y) => x + y, 0));
  // Where did each player actually spend her quarters?
  const posPlayed = {};
  for (const entry of mm.lineupHistory || []) {
    for (const pos of POS_ORDER) {
      const id = entry.lineup[pos];
      if (!id) continue;
      posPlayed[id] = posPlayed[id] || {};
      posPlayed[id][pos] = (posPlayed[id][pos] || 0) + 1;
    }
  }
  const managed = managedMatchSummary(mm);
  /* What happened to each of them, for next week's check-ins, and before
     morale, which compares rivals' quarters in it. */
  const clubPlayers = (league.clubRecords && league.clubRecords.players) || {};
  for (const p of squad) {
    if (!club.morale[p.id]) club.morale[p.id] = newMorale();
    noteMatchForCheckIn(club.morale[p.id], p, {
      seasonNo: info.playedSeason, week: info.playedWeek, opp: info.oppName,
      us: managed.ourScore, them: managed.theirScore,
      part: mm.participation && mm.participation.home ? mm.participation.home[p.id] || null : null,
      history: mm.quarterLineups || mm.lineupHistory || [],
      scores: mm.quarterScores || [],
      available: !!fixtureAvailability[p.id],
      // Her Players' Player of the Match, chosen by the other team.
      potm: !!(mm.awards && mm.awards.home && mm.awards.home.ppom && mm.awards.home.ppom.playerId === p.id),
      clubQuarters: clubPlayers[p.id] ? clubPlayers[p.id].quarters || 0 : 0,
    });
  }
  const unusedBefore = {};
  for (const p of squad) {
    const mor = club.morale[p.id] || (club.morale[p.id] = newMorale());
    unusedBefore[p.id] = mor.unusedWeeks || 0;
    const participation = mm.participation && mm.participation.home ? mm.participation.home[p.id] : null;
    const played = participation ? participation.positions : (posPlayed[p.id] || {});
    const mainPos = Object.keys(played).sort((a, b) => played[b] - played[a])[0] || null;
    updateMorale(p, mor, club.dev[p.id], {
      quartersPlayed: participation ? participation.quarters : ((mm.quartersPlayed && mm.quartersPlayed[p.id]) || 0),
      quartersAvailable: fixtureAvailability[p.id] ? 4 : 0,
      playedPos: mainPos,
      result,
      rank: ranked.findIndex((x) => x.id === p.id) + 1,
      // The same squad session week after week, and her best friend at the club.
      sessionRun: club.sessionRun ? club.sessionRun.n : 0,
      mate: (() => { const ms = mateStatus(club, p); return ms ? (ms.together ? 'together' : 'apart') : null; })(),
      // Rivals, the captain, a mentor, and the squad's make-up.
      relations: relationsFor(club, p, result),
      // Her form in this match, judged for her bib (the recap's measure).
      form: participation && participation.quarters && mainPos
        ? performanceScore(p, participation.stats, participation.quarters, mainPos) : undefined,
    });
  }

  /* Expectations, and kindnesses she did not expect. Every girl at the
     club: a development girl may be holding you to a way back. */
  const lastWeek = info.playedWeek >= ((league.fixtures && league.fixtures.length) || 14);
  for (const p of everyoneAt(club)) {
    const mor = club.morale[p.id] || (club.morale[p.id] = newMorale());
    const part = mm.participation && mm.participation.home ? mm.participation.home[p.id] : null;
    const quarters = part ? part.quarters || 0 : 0;
    const positions = part ? part.positions || {} : (posPlayed[p.id] || {});
    const available = !!fixtureAvailability[p.id];
    if (available) mor.minutesShare = r3((mor.minutesShare ?? 0.5) * 0.5 + (quarters / 4) * 0.5);
    /* Her last three matches, for "a regular starter" (isRegularStarter). */
    if (squad.some((x) => x.id === p.id)) mor.recentQuarters = [...(mor.recentQuarters || []), quarters].slice(-3);
    const ms = mateStatus(club, p);
    settleExpectations(league, club, p, {
      available, quarters, positions,
      inFirst: squad.some((x) => x.id === p.id),
      together: !!(ms && ms.together),
      lastWeek, seasonNo: info.playedSeason,
    });
    /* Picked after weeks unused, with nothing promised. */
    if (quarters >= 2 && (unusedBefore[p.id] || 0) >= 3 && !hasOpen(club, p, ['MINUTES', 'CHANCE'])) {
      surprise(league, club, p, 0.03, 'picked');
    }
    /* Back in her own bib after a run elsewhere, with nothing promised. */
    if (quarters > 0 && !isAllRounder(p)) {
      const home = (positions[preferredPos(p)] || 0) * 2 >= quarters;
      if (home && (mor.awayRun || 0) >= 2 && !hasOpen(club, p, ['BIB', 'TRIAL'])) surprise(league, club, p, 0.03, 'ownBib');
      mor.awayRun = home ? 0 : (mor.awayRun || 0) + 1;
    }
  }
  return { managed };
}

/* TRUST IN WORDS (trust plan, phase 5). What trust looks like from the
   sideline: what girls do, never how they feel, and never a number. Chosen
   by hash, so no random numbers are drawn. */
const hashPick = (key, list) => list[Math.floor(traitHash(key, 'trustWords') * list.length)];
const nameOf = (p) => p.name.split(' ')[0];

const AFTER_DEFEAT_HIGH = [
  '{n} asked what she should work on this week.',
  '{n} stayed behind to help collect the balls and asked what you saw.',
  '{n} was first to ask when training is.',
];
const AFTER_DEFEAT_LOW = [
  '{n} went straight to the car without a word.',
  '{n} had her coat on before the team talk finished.',
  '{n} looked at her phone all through the team talk.',
];

/* One line for the match report after a defeat, about the girl who stands
   out most: a trusting one (0.7 or more) or a wary one (under 0.3). None if
   nobody does. */
function defeatTrustLine(league, club, played, matchKey) {
  let best = null;
  for (const p of played) {
    const t = trustLevel(club, p);
    const d = t >= 0.7 ? t - 0.5 : t < 0.3 ? 0.5 - t : 0;
    if (d > 0 && (!best || d > best.d)) best = { p, t, d };
  }
  if (!best) return null;
  const list = best.t >= 0.7 ? AFTER_DEFEAT_HIGH : AFTER_DEFEAT_LOW;
  return hashPick(`${best.p.id}:${matchKey}`, list).replace('{n}', nameOf(best.p));
}

const SEASON_HIGH = [
  '{n} gives you a double high-five on the way out.',
  '{n} stays behind to help carry the bibs.',
  '{n} asks what she should work on over the break.',
  '{n} has already asked when the first session back is.',
];
const SEASON_LOW = [
  '{n} has her coat on before you have finished talking.',
  '{n} leaves with her friends without looking back.',
  '{n} hands back her bib and goes.',
];
const SEASON_ROSE = [
  '{n}, who hardly said a word to you in the autumn, asks if you are coaching next season.',
  '{n}, who used to hang back at the end, comes over to say thanks.',
  '{n} asks if she can help set up the cones next season.',
];

/* The season review's paragraph: up to three girls, those whose trust stands
   out (0.7 or more, or under 0.25) and the one whose trust rose most this
   season (0.15 or more). Two trusting girls become one line ("Ella and Priya
   both..."). Nothing if nobody stands out. Read before the season rolls
   over. */
function seasonTrustLines(league, club) {
  const girls = [...club.team.players, ...developmentOf(club)].map((p) => {
    const mor = club.morale && club.morale[p.id];
    const t = trustLevel(club, p);
    const start = mor && mor.tauStart && mor.tauStart.seasonNo === league.seasonNo ? mor.tauStart.tau : t;
    return { p, t, rise: t - start };
  });
  const key = `${league.seasonNo}`;
  const lines = [];
  const used = new Set();
  const riser = girls.filter((g) => g.rise >= 0.15).sort((a, b) => b.rise - a.rise)[0];
  if (riser) { used.add(riser.p.id); lines.push(hashPick(`${riser.p.id}:${key}:rose`, SEASON_ROSE).replace('{n}', nameOf(riser.p))); }
  const high = girls.filter((g) => !used.has(g.p.id) && g.t >= 0.7).sort((a, b) => b.t - a.t).slice(0, 2);
  if (high.length === 2 && lines.length < 3) {
    lines.push(`${nameOf(high[0].p)} and ${nameOf(high[1].p)} both give you double high-fives on the way out.`);
    high.forEach((g) => used.add(g.p.id));
  } else if (high.length === 1) {
    lines.push(hashPick(`${high[0].p.id}:${key}:high`, SEASON_HIGH).replace('{n}', nameOf(high[0].p)));
    used.add(high[0].p.id);
  }
  const low = girls.filter((g) => !used.has(g.p.id) && g.t < 0.25).sort((a, b) => a.t - b.t)[0];
  if (low && lines.length < 3) lines.push(hashPick(`${low.p.id}:${key}:low`, SEASON_LOW).replace('{n}', nameOf(low.p)));
  return lines.slice(0, 3);
}

/* Each girl's trust in the coach, for the match (trust plan, phase 5; read by
   emulate-match.js). A plain map of id to τ, so it crosses to the match
   worker as it is. */
function trustOnCourt(club) {
  const out = {};
  for (const p of [...club.team.players, ...developmentOf(club)]) out[p.id] = r3(trustLevel(club, p));
  return out;
}

/* For developers and harnesses only: every girl at the managed club, as
   plain JSON. Read-only. */
function trustSnapshot(league) {
  const club = playerClub(league);
  if (!club) return [];
  return [...club.team.players, ...developmentOf(club)].map((p) => {
    const mor = (club.morale && club.morale[p.id]) || {};
    return {
      id: p.id,
      name: p.name,
      squad: club.team.players.some((x) => x.id === p.id) ? 'first' : 'development',
      tau: r3(trustLevel(club, p)),
      baseline: r3(trustBaseline(p)),
      trustRecord: r3(mor.trustRecord || 0),
      talkReadiness: r3(managerTrust(club, p)),
      mood: mor.value === undefined ? null : Math.round(mor.value),
      form: mor.form === undefined ? null : r3(mor.form),
      captain: club.captainId === p.id,
      expectations: (mor.expectations || []).map((e) => ({ ...e })),
      straightRun: mor.straightRun || 0,
      lastSurprise: mor.lastSurprise || null,
    };
  });
}

/* ============================================================
   TALKING ABOUT HER POSITION

   Prefers, on the squad screen, is the bib she thinks of as hers: by default
   the one she has worn most. Her hidden best bib may be somewhere else, and
   finding it is the manager's job. Once she thinks she has found it, she can
   sit the girl down and say so.

   Whether she listens depends on two things:

   - TRUST. How much she trusts her coach: a happy girl who is being picked
     listens; one who was stood down, or was talked into a bib before that did
     not suit her, does not. Temperament colours it. Good advice that she
     later sees was right builds trust for the next conversation; bad advice
     costs more than good advice earns.
   - CONVICTION. Whether it rings true. She has a feel, not a number, for how
     naturally the bib suits her (naturalFit, with some noise), and that feel is
     much sharper once she has actually played there. A girl who has never
     worn the bib wants to try it first.

   If she agrees, the bib becomes her preferred position (player.prefPos), so
   her mood now reads it the way it read the old one. One conversation per
   girl every few weeks: nagging is not coaching. The result is drawn from a
   hash of her id and the week, so asking again cannot reroll it and the
   game's random stream is never touched.
   ============================================================ */

const POSITION_TALK_GAP = 4;          // weeks between conversations with one girl
const POSITION_TALK_TRIAL = 8;        // quarters in the new bib before she judges it

function weeksBetween(league, from) {
  if (!from) return Infinity;
  const perSeason = (league.fixtures && league.fixtures.length) || 14;
  return (league.seasonNo - from.seasonNo) * perSeason + (league.week - from.week);
}

/* How ready she is to listen to a position talk, 0..1. Read-only.
   Trust leads, mood only tilts it (trust plan, phase 1): a happy girl is a
   little more open to an idea, but a girl who has been let down is not won
   back by one good week. Being stood down and being in the development
   group still count against it, as they always have. */
function managerTrust(club, p) {
  const mor = (club.morale && club.morale[p.id]) || { value: MORALE_START };
  let t = trustLevel(club, p) + TALK_MOOD_TILT * (mor.value - MORALE_START) / 100 + TALK_OFFSET;
  // Being stood down stings; half as much each time she had been told straight.
  t -= Math.min(0.24, ((mor.stoodDown || 0) - 0.5 * (mor.stoodDownSoft || 0)) * 0.12);
  if ((club.development || []).some((x) => x.id === p.id)) t -= 0.05;
  return clamp(t, 0, 1);
}

/* How naturally a bib suits her, leaving out experience: her hidden aptitude,
   or for a player without one, the old positional rule. This is what she can
   feel and what decides whether the manager was right. Fit including
   experience (suitability) would always favour the bib she has worn for years,
   which is exactly what the conversation is trying to get past. */
function naturalFit(p, pos) {
  const apt = p.hidden && p.hidden.aptitude;
  return apt ? (apt[pos] ?? 0.8) : suitability(p, pos);
}

function trustWord(t) {
  if (t >= 0.6) return 'She trusts your judgement.';
  if (t >= 0.4) return 'She will hear you out.';
  if (t >= 0.2) return 'She is not sure about you yet.';
  return 'She does not trust you much at the moment.';
}

/* What the squad screen needs to offer the conversation. */
function positionTalkStatus(league, playerId) {
  const club = playerClub(league);
  const p = [...club.team.players, ...developmentOf(club)].find((x) => x.id === playerId);
  if (!p) return null;
  const mor = club.morale && club.morale[p.id];
  const last = mor && mor.posTalk;
  const since = weeksBetween(league, last);
  const trust = managerTrust(club, p);
  return {
    prefers: preferredPos(p),
    allRounder: isAllRounder(p),
    trust, trustText: trustWord(trustLevel(club, p)),
    canTalk: since >= POSITION_TALK_GAP,
    nextWeek: since >= POSITION_TALK_GAP ? null : league.week + (POSITION_TALK_GAP - since),
    last: last || null,
  };
}

/* Suggest to her that `pos` is her position. Returns { ok, news, outcome }
   with outcome 'agreed', 'unsure' or 'refused'. */
function positionTalk(league, playerId, pos) {
  const club = playerClub(league);
  const p = [...club.team.players, ...developmentOf(club)].find((x) => x.id === playerId);
  if (!p) return { ok: false, error: 'She is not at the club.' };
  if (!POS_ORDER.includes(pos)) return { ok: false, error: 'That is not a position.' };
  const from = preferredPos(p);
  const first = p.name.split(' ')[0];
  if (isAllRounder(p)) return { ok: false, error: `${first} is happy to play anywhere. There is nothing to talk her into.` };
  if (pos === from) return { ok: false, error: `${first} already thinks of ${pos} as her position.` };
  if (!club.morale) club.morale = {};
  const mor = club.morale[p.id] || (club.morale[p.id] = newMorale());
  const since = weeksBetween(league, mor.posTalk);
  if (since < POSITION_TALK_GAP) {
    return { ok: false, error: `You talked to ${first} about her position ${since === 0 ? 'this week' : `${since} week${since === 1 ? '' : 's'} ago`}. Give it until week ${league.week + POSITION_TALK_GAP - since}.` };
  }

  const trust = managerTrust(club, p);
  /* Her feel for it. Real fit, blurred; much less blurred once she has
     played there. Quarters beyond her seed are what she has seen for herself. */
  const tried = Math.max(0, bibQuartersOf(p, pos) - (pos === p.pos ? BIB_SEED_QUARTERS : 0));
  const realGain = naturalFit(p, pos) - naturalFit(p, from);
  const blur = tried >= POSITION_TALK_TRIAL ? 0.05 : 0.15;
  const sensed = realGain + (traitHash(p.id, `postalk:${league.seasonNo}:${league.week}:feel`) - 0.5) * 2 * blur;
  /* Trust can carry a doubtful suggestion only so far: the further it is from
     how she feels, the less trust counts. */
  const chance = clamp(0.1 + trust * 0.55 + sensed * 1.6 + (tried >= POSITION_TALK_TRIAL ? 0.1 : tried > 0 ? 0 : -0.1), 0.03, 0.92);
  const roll = traitHash(p.id, `postalk:${league.seasonNo}:${league.week}:say`);

  const talk = { seasonNo: league.seasonNo, week: league.week, pos, from };
  let outcome;
  let text;
  let delta = 0;
  const prevPref = p.prefPos ?? null;
  if (roll < chance) {
    outcome = 'agreed';
    p.prefPos = pos;
    talk.quartersAt = bibQuartersOf(p, pos);
    talk.fitFrom = naturalFit(p, from);
    delta = 3;
    text = trustLevel(club, p) >= 0.6
      ? `${p.name} thought about it and nodded. If you think she is a ${pos}, she is a ${pos}.`
      : tried >= POSITION_TALK_TRIAL
        ? `${p.name} agreed. She had felt at home at ${pos} herself, and now thinks of it as her position.`
        : `${p.name} agreed to give ${pos} a proper go. It is her position now, as far as she is concerned.`;
  } else if (sensed < -0.15 && trust < 0.35) {
    outcome = 'refused';
    delta = -4;
    text = `${p.name} was not having it. She is a ${from}, and she does not see why you would think otherwise.`;
  } else {
    outcome = 'unsure';
    text = tried < POSITION_TALK_TRIAL
      ? `${p.name} listened, but she is not convinced. She would want to play ${pos} in a few matches before she thought of it as hers.`
      : `${p.name} listened politely. She still sees herself as a ${from}.`;
  }
  talk.outcome = outcome;
  mor.posTalk = talk;
  /* She now expects a go there (trust plan, TRIAL): in full if she agreed,
     half if she would want to try it first. */
  if (outcome !== 'refused') {
    createExpectation(league, club, p, 'TRIAL', {
      strength: outcome === 'agreed' ? 1 : 0.5, source: 'talk', pos, from, prevPref,
    });
  }
  mor.value = clamp(mor.value + delta, 0, 100);
  logEntry(league, club, p.id, { kind: 'talk', text: `You suggested ${pos}. ${text}` });
  return { ok: true, outcome, news: [{ kind: 'squad', text }] };
}

/* Once she has played POSITION_TALK_TRIAL quarters in a bib she was talked
   into, she knows whether you were right. Called weekly for the managed club;
   returns news. Right: she trusts you more. Wrong: she trusts you less, and
   goes back to thinking of her old bib as hers. */
/* Whether you were right about her bib: today's sizes at an ordinary trust
   level, scaled like every other result by how far she trusted you and by
   who she is (trust plan). */
function talkVerdict(club, p, d) {
  const h = p.hidden || {};
  const o = outlookOf(p);
  d *= h.temperament === 'nervy' ? 1.2 : h.temperament === 'steady' || o.drive === 'social' ? 0.8 : 1;
  if (d < 0 && competitivenessOf(p) === 'fierce') d *= 1.2;
  return d;
}

function reviewPositionTalks(club, league = null) {
  const news = [];
  for (const p of [...club.team.players, ...developmentOf(club)]) {
    const mor = club.morale && club.morale[p.id];
    const t = mor && mor.posTalk;
    if (!t || t.outcome !== 'agreed' || t.reviewed) continue;
    if (p.prefPos !== t.pos) { t.reviewed = true; continue; }
    if (bibQuartersOf(p, t.pos) - (t.quartersAt || 0) < POSITION_TALK_TRIAL) continue;
    t.reviewed = true;
    const right = naturalFit(p, t.pos) >= (t.fitFrom ?? naturalFit(p, t.from)) - 0.03;
    if (right) {
      shiftTrust(league, club, p, talkVerdict(club, p, 0.12 * (1 - 0.5 * trustLevel(club, p)) / 0.75), 'positionTalk', { right: true, pos: t.pos });
      mor.value = clamp(mor.value + 4, 0, 100);
      news.push({ kind: 'squad', text: `${p.name} is glad she listened. She feels at home at ${t.pos} now.` });
      if (league) logEntry(league, club, p.id, { kind: 'talk', text: news[news.length - 1].text });
      /* Being shown a new bib that suits her opens her mind to others. */
      arcOf(p).open += 3;
    } else {
      shiftTrust(league, club, p, talkVerdict(club, p, -0.18 * (0.75 + 0.5 * trustLevel(club, p))), 'positionTalk', { right: false, pos: t.pos });
      mor.value = clamp(mor.value - 5, 0, 100);
      delete p.prefPos;
      news.push({ kind: 'squad', text: `${p.name} has given ${t.pos} a fair go and does not think it is her. She sees herself as a ${preferredPos(p)} again, and will think twice next time.` });
      if (league) logEntry(league, club, p.id, { kind: 'talk', text: news[news.length - 1].text });
    }
  }
  return news;
}

/* The development group's week: its own session, then how each girl feels
   about being there. Called once a week for the managed club. */
/* The development group's rotation. These named sessions that no longer
   existed ('passing_pressure', 'footwork', ...), so only shooting practice
   survived the filter and the group did it every single week. */
const DEV_SESSIONS = ['passing_drill', 'footwork_drill', 'shooting_drill', 'defensive_drill', 'spacing_work', 'rebound_drill'];
const DEV_GAME_QUARTERS = 2;
/* The development group's honours this season, per girl: how often she was
   the pick of the weekly game, and Player of the festival. Cleared with the
   other season numbers. */
function devHonour(club, id) {
  if (!club.devHonours) club.devHonours = {};
  return club.devHonours[id] || (club.devHonours[id] = { session: 0, festival: 0 });
}

function developmentWeek(rng, club, week) {
  const news = [];
  const dev = club.development || [];
  if (!dev.length) return news;
  const sessions = DEV_SESSIONS.filter((k) => TRAINING[k]);
  const session = sessions.length ? sessions[(week - 1) % sessions.length] : TRAINING_KEYS[0];
  const trained = [];   // who took part, and whether she came on, for the pick of the week
  for (const p of dev) {
    const av = club.avail[p.id];
    const d = club.dev[p.id];
    const o = outlookOf(p);
    const mor = club.morale[p.id] || (club.morale[p.id] = newMorale());
    mor.devWeeks = (mor.devWeeks || 0) + 1;
    let improved = false;
    /* A busy girl misses sessions; nobody else does. */
    if (av && d && canTrain(av) && rng() >= o.busy * 0.55) {
      /* A point to prove is a second session's worth of effort. */
      const extra = o.pointToProve > 0 ? TRAINING_KEYS[Math.floor(rng() * TRAINING_KEYS.length)] : null;
      const results = trainPlayer(rng, p, d, av, session, extra, null,
        club.morale && club.morale[p.id] ? club.morale[p.id].value : null, 1,
        club.isPlayer ? relationsTraining(club, p) : 1);
      /* Logged and counted exactly as the first team's training is. It was
         not, so a development girl's improvement never registered anywhere
         that looks for it (the check-in, the season's improvement tally). */
      storeTrainingResults(club, p, results);
      /* Every session ends with a small-sided game, which is where most of
         a first-team girl's improvement comes from: matches. Without it the
         group improved at a sixth of the first team's rate, measured over
         five-season careers, and being stood down was a dead end. */
      results.push(...applyMatchExperience(rng, p, d, DEV_GAME_QUARTERS, p.pos));
      if (results.length) improved = true;
      trained.push({ p, improved });
      news.push(...results.map((r) => ({ ...r, text: `Development group: ${r.text}` })));
    }
    if (o.pointToProve > 0) o.pointToProve -= 1;
    /* Where her mood settles while she is in the group. A girl there for her
       friends is happy there; one who wants the first team gets restless if
       nobody notices her, unless she can see herself getting better. */
    let settle = o.drive === 'social' ? 68 : o.drive === 'steady' ? 56 : 52;
    if (o.busy >= 0.6) settle += 6;
    const ms = mateStatus(club, p);
    if (ms) settle += ms.together ? 3 : -6;
    /* Somebody looking after her helps her settle; looking after somebody
       suits some girls and not others. */
    if (club.isPlayer) {
      const mt = mentorOf(club, p);
      if (mt) settle += 4 * mt.quality;
      if (menteeOf(club, p)) settle += mentoringFeel(p) === 'minds' ? -3 : 3;
    }
    const reasons = [];
    if (o.drive === 'ambitious' && mor.devWeeks > 8) {
      settle -= Math.min(26, (mor.devWeeks - 8) * 1.2);
      reasons.push('waiting');
    }
    if (mor.devWeeks <= 4 && (mor.stoodDown || 0) > 0 && o.busy < 0.6 && o.drive !== 'social') reasons.push('stoodDown');
    mor.value = clamp(mor.value + (settle - mor.value) * 0.12 + (improved ? 2 : 0), 0, 100);
    mor.reasons = reasons;
  }
  /* THE WEEK IN THE DEVELOPMENT GROUP, for the managed club's news: the
     session, who stood out in the game at the end, and who could not train.
     The pick is the coach's eye on one evening: the better girls stand out
     more often, but anyone can have her night. */
  if (club.isPlayer) {
    const missing = dev.length - trained.length;
    const sessionName = TRAINING[session] ? TRAINING[session].label.toLowerCase() : 'training';
    if (trained.length === 1) {
      news.push({ kind: 'squad', dev: true,
        text: `Development group: only ${trained[0].p.name} made it to ${sessionName} this week, so there was no game at the end.` });
    } else if (trained.length) {
      const look = (x) => Object.values(x.p.attr).reduce((a, b) => a + b, 0) / 12;
      const pick = trained
        .map((x) => ({ ...x, s: look(x) / 6 + (x.improved ? 0.6 : 0) + rng() * 1.6 }))
        .sort((a, b) => b.s - a.s)[0];
      devHonour(club, pick.p.id).session += 1;
      news.push({
        kind: 'squad', dev: true,
        text: `Development group: ${sessionName} this week, ${trained.length} of ${dev.length} there.`
          + ` Pick of the game at the end: ${pick.p.name}.`
          + (missing > 0 ? ` ${missing} missed it.` : ''),
      });
    } else {
      news.push({ kind: 'squad', dev: true, text: 'Development group: nobody could make the session this week.' });
    }
  }
  return news;
}

/* TASTER SESSIONS. At the start of every season a few girls come along to
   try netball. The coach sees what a coach would see — a couple of things
   that stood out — and decides who to invite into the development group.
   They replace the automatic newcomers that used to appear in the squad. */
const TASTER_LINES = {
  tall: ['Tall for her age.', 'Has height, and does not know what to do with it yet.'],
  short: ['One of the smallest there.'],
  quick: ['Quick off the mark.', 'Got to everything first in the tag game.'],
  slow: ['Not the quickest.'],
  hands: ['Catches cleanly.', 'Safe pair of hands.'],
  fumbles: ['Dropped a few.'],
  shoots: ['Put a few in at the end without much fuss.'],
  reads: ['Seemed to know where the ball was going before it went.'],
  stamina: ['Still running at the end.'],
  keen: ['First to arrive, last to leave.', 'Asked if there was another session this week.'],
  chatty: ['Chatted through most of the drills.', 'Spent a lot of time talking to her friend.'],
  nervy: ['Very quiet. Hung at the back.'],
  bold: ['Not shy about calling for the ball.'],
  beginner: ['Has never played before.'],
};

function tasterObservations(rng, p, squad) {
  const pick = (k) => TASTER_LINES[k][Math.floor(rng() * TASTER_LINES[k].length)];
  const avgH = squad.length ? squad.reduce((a, x) => a + x.heightCm, 0) / squad.length : p.heightCm;
  const seen = (v) => v + (rng() - 0.5) * 4;   // one evening is not much to go on
  const notes = [];
  if (p.heightCm > avgH + 4) notes.push(pick('tall'));
  else if (p.heightCm < avgH - 6) notes.push(pick('short'));
  const a = p.attr;
  const skills = [
    ['quick', seen(a.speed)], ['hands', seen((a.holding + a.feed) / 2)], ['shoots', seen(a.shooting)],
    ['reads', seen((a.vision + a.intercepting) / 2)], ['stamina', seen(a.stamina)],
  ].sort((x, y) => y[1] - x[1]);
  if (skills[0][1] > 9) notes.push(pick(skills[0][0]));
  const worst = skills[skills.length - 1];
  if (worst[1] < 6 && rng() < 0.6) notes.push(pick(worst[0] === 'quick' ? 'slow' : worst[0] === 'hands' ? 'fumbles' : 'beginner'));
  const ethic = p.hidden && p.hidden.application ? p.hidden.application.ethic : 'ordinary';
  if (ethic === 'dedicated' && rng() < 0.7) notes.push(pick('keen'));
  else if (ethic === 'distracted' && rng() < 0.7) notes.push(pick('chatty'));
  const t = p.hidden ? p.hidden.temperament : null;
  if (t === 'nervy' && rng() < 0.6) notes.push(pick('nervy'));
  else if ((t === 'leader' || t === 'battler') && rng() < 0.5) notes.push(pick('bold'));
  if (!notes.length) notes.push(pick('beginner'));
  return notes.slice(0, 3);
}

function makeTasterPlayer(rng, club, seasonNo, idx, taken) {
  const band = bandForSeason(seasonNo);
  /* Newer to the game than anyone in the club, but anything is possible:
     potential and development rate are drawn exactly as for anyone else. */
  const strength = Math.max(3.5, club.strength - 1.6 - rng() * 1.8);
  const pos = POS_ORDER[Math.floor(rng() * POS_ORDER.length)];
  let p = makePlayer(rng, pos, strength, 700 + idx);
  let guard = 0;
  while (taken.has(p.name) && guard < 40) { p = makePlayer(rng, pos, strength, 700 + idx); guard++; }
  p.age = 12;
  setAge(rng, p, ageLikeSquad(p, club.team.players, band.tier));
  for (const k of Object.keys(p.understanding)) p.understanding[k] = Math.max(0, p.understanding[k] - 1);
  outlookOf(p);
  return p;
}

/* HOW MANY COME. A club's reputation travels by word of mouth: a happy
   squad brings friends, a good season gets noticed, and a coach who gives up
   a week's training to run a session at a local school is remembered by the
   girls who were there. None of this is shown as a number; the manager sees
   only who turns up. */
function tasterTurnout(league, club, kind) {
  const all = [...registeredOf(club), ...developmentOf(club)];
  const moods = all.map((p) => (club.morale && club.morale[p.id] ? club.morale[p.id].value : MORALE_START));
  const mood = moods.length ? moods.reduce((a, b) => a + b, 0) / moods.length : MORALE_START;
  const word = mood > 70 ? 2 : mood > 58 ? 1 : mood < 40 ? -1 : 0;
  let results = 0;
  if (kind === 'preseason') {
    const pos = club.lastPosition;
    results = pos === 1 ? 2 : pos && pos <= 3 ? 1 : 0;
  } else {
    const table = leagueTable(league);
    const pos = table.findIndex((c) => c.id === club.id) + 1;
    results = pos === 1 ? 1 : 0;
  }
  const schools = Math.min(2, club.schoolVisits || 0) * 2;
  const base = kind === 'preseason' ? 3 : 1;
  return { n: Math.max(kind === 'preseason' ? 2 : 1, base + word + results + schools), word };
}

/* The girls at a taster session: anyone who stepped away and now has more
   time (pre-season only), then newcomers. Shared by the manager's club and
   the AI clubs, so both draw from the same kind of intake. */
function buildTasterAttendees(rng, league, club, kind) {
  const dev = developmentOf(club);
  const registered = registeredOf(club);
  const turnout = tasterTurnout(league, club, kind);
  const shortBy = Math.max(0, FIRST_TEAM_MIN - registered.length - dev.length);
  const n = Math.max(turnout.n + Math.floor(rng() * 2), shortBy + 2);
  const taken = new Set([...club.team.players, ...dev].map((p) => p.name));
  const attendees = [];
  /* Girls who stepped away and now have more time come back. They are
     remembered, so the coach knows who they are; and they are as good as
     when they left, give or take, because nothing is lost in a year out. */
  /* The club's own girls, coming up from the younger team, head the list. */
  if (kind === 'preseason' && club.comingUp && club.comingUp.length) {
    for (const c of club.comingUp) {
      const notes = [`Played for the club’s ${c.from}s.`, ...tasterObservations(rng, c.player, registered).slice(0, 1)];
      attendees.push({ player: c.player, comingUp: true, from: c.from, invited: false, notes });
      taken.add(c.player.name);
    }
    club.comingUp = [];
  }
  if (kind === 'preseason') {
    const stillAway = [];
    for (const r of club.steppedAway || []) {
      const o = outlookOf(r.player);
      renewOutlook(r.player, league.seasonNo);
      if (o.busy < 0.4 && attendees.length < 2) {
        attendees.push({ player: r.player, dev: r.dev, returning: true, invited: false,
          notes: ['Played for the club before.', 'Says she has more time for netball now.'] });
        taken.add(r.player.name);
      } else stillAway.push(r);
    }
    club.steppedAway = stillAway;
  }
  for (let i = 0; i < n; i++) {
    const p = makeTasterPlayer(rng, club, league.seasonNo, league.seasonNo * 40 + league.week + i, taken);
    taken.add(p.name);
    const notes = tasterObservations(rng, p, registered);
    /* Word of mouth, made visible the way a coach would see it. */
    if (turnout.word > 0 && registered.length && rng() < 0.35) {
      const friend = registered[Math.floor(rng() * registered.length)];
      notes.unshift(`Came along with her friend ${friend.name.split(' ')[0]}.`);
    }
    attendees.push({ player: p, notes: notes.slice(0, 3), invited: false });
  }
  /* A school visit is spent once the girls it reached have come along. */
  club.schoolVisits = 0;
  return attendees;
}

const tasterKey = (league) => `${league.seasonNo}:${league.week}`;

/* Open the taster session for this registration window if it is not already
   open: a full one before the season, a smaller one at halfway. Seeded per
   career, per season and per week, and never from the game's own stream. */
function tasterSession(league) {
  const club = playerClub(league);
  if (!club) return null;
  const win = registrationWindow(league);
  const key = tasterKey(league);
  /* A pre-season taster saved before sessions were keyed by week. */
  if (league.taster && !league.taster.key && league.taster.seasonNo === league.seasonNo && league.week === 1) {
    league.taster.key = key;
    league.taster.kind = 'preseason';
  }
  if (league.taster && league.taster.key === key) return league.taster;
  if (!win.open) return null;
  /* Seeding on the season alone sent the same girls to every career's
     sessions, so a career seed is fixed the first time it is needed, from
     the squad the manager started with, and saved with the league. */
  if (!Number.isFinite(league.tasterSeed)) {
    league.tasterSeed = Math.floor(traitHash(club.team.players.map((p) => p.id).join('|'), 'taster') * 1e9);
  }
  const rng = makeSeededRng((league.seasonNo * 104729) ^ league.tasterSeed ^ (league.week * 2654435761) ^ 0x51ED);
  /* Anyone left over from the last window goes where she was going. */
  settleTaster(league);
  const attendees = buildTasterAttendees(rng, league, club, win.kind);
  let notice = null;
  if (league.squads) {
    /* Girls leaving rival clubs. Over the summer for pre-season, decided
       when last season ended; at halfway, now. Some come here. */
    if (win.kind === 'preseason') {
      const others = league.clubs.filter((c) => !c.isPlayer);
      for (const r of league.pendingRivals || []) {
        const fb = others.length ? others[Math.floor(rng() * others.length)] : null;
        if (r.toAI) { if (fb) placeElsewhere(fb, r.player, r.dev); continue; }
        attendees.unshift({ ...r, fallbackClubId: fb ? fb.id : null });
      }
      league.pendingRivals = [];
    } else {
      attendees.unshift(...rivalMoves(rng, league, club));
    }
    /* When things are going well, a parent may offer before being asked. */
    if (win.kind === 'preseason' && (club.helpers || []).length < MAX_HELPERS && squadMood(club) > 68 && rng() < 0.3) {
      const h = recruitHelper(rng, club);
      if (h) notice = `${h.of}’s ${h.parent} has offered to help with the development group. Two more places.`;
    }
  }
  league.taster = { key, seasonNo: league.seasonNo, week: league.week, kind: win.kind, attendees, notice };
  return league.taster;
}

/* Bring a girl into a club's development group with everything she needs. */
function joinDevelopment(club, a, league = null) {
  const p = a.player;
  club.development = [...developmentOf(club), p];
  club.avail[p.id] = newAvailability();
  club.dev[p.id] = a.dev || newDevelopment(p);
  if (!club.morale) club.morale = {};
  club.morale[p.id] = { ...newMorale(), value: a.returning ? 70 : 64, devWeeks: 0 };
  // She has heard what the manager is like (TRUST). Your club only.
  seedNewcomerTrust(league, club, p);
}

function inviteFromTaster(league, playerId) {
  const club = playerClub(league);
  const t = league.taster;
  if (!t || t.key !== tasterKey(league)) return { ok: false, error: 'The taster session is over.' };
  const a = t.attendees.find((x) => x.player.id === playerId);
  if (!a || a.invited) return { ok: false, error: 'She has already been invited.' };
  if (developmentOf(club).length >= devPlacesOf(club)) return { ok: false, error: `The development group is full (${devPlacesOf(club)}).` };
  a.invited = true;
  joinDevelopment(club, a, league);
  const p = a.player;
  if (a.experienced) club.morale[p.id].value = 66;
  return { ok: true, news: [{ kind: 'squad', text: a.returning
    ? `${p.name} is back at the club, in the development group.`
    : a.experienced ? `${p.name} has joined from ${a.from}, into the development group.`
      : a.comingUp ? `${p.name} has come up from the club’s ${a.from}s, into the development group.`
        : `${p.name} has joined the development group.` }] };
}

/* A SCHOOL VISIT. The coach gives up the week's team session to run one at a
   local school. Remembered at the next taster session. */
const SCHOOLS = ['St Mary’s Primary', 'Kingsway High', 'Oakfield Academy', 'Brookside Primary',
  'Hillcrest School', 'Meadowbank Primary', 'Fairfield High', 'Ashgrove Academy'];
function schoolVisit(league, club) {
  club.schoolVisits = Math.min(2, (club.schoolVisits || 0) + 1);
  const school = SCHOOLS[(league.seasonNo * 3 + league.week) % SCHOOLS.length];
  return { kind: 'squad', text: `Ran a session at ${school}. A few girls asked about the club.` };
}

/* ---- PARENT HELPERS ----------------------------------------------------

   A development group is as big as the adults running it. A parent who helps
   makes room for two more girls. Whether anyone will give up their Tuesday
   evenings depends on how the squad feels: happy girls make for willing
   parents. The coach can ask once in each registration window, and now and
   then, when things are going well, someone offers before being asked.

   Each helper is somebody's mum or dad. If her daughter leaves the club, so
   does she, and occasionally a parent has to step back for her own reasons. */
function squadMood(club) {
  const all = [...registeredOf(club), ...developmentOf(club)];
  const moods = all.map((p) => (club.morale && club.morale[p.id] ? club.morale[p.id].value : MORALE_START));
  return moods.length ? moods.reduce((a, b) => a + b, 0) / moods.length : MORALE_START;
}

function recruitHelper(rng, club) {
  const linked = new Set((club.helpers || []).map((h) => h.playerId));
  const pool = [...registeredOf(club), ...developmentOf(club)].filter((p) => !linked.has(p.id));
  if (!pool.length) return null;
  /* A happier girl's parent is likelier to offer. */
  pool.sort((a, b) => ((club.morale[b.id]?.value) || 0) - ((club.morale[a.id]?.value) || 0));
  const p = pool[Math.floor(rng() * Math.min(4, pool.length))];
  const helper = { playerId: p.id, parent: rng() < 0.5 ? 'mum' : 'dad', of: p.name };
  club.helpers = [...(club.helpers || []), helper];
  return helper;
}

const helperLabel = (h) => `${h.of.split(' ')[0]}’s ${h.parent}`;

function askForHelper(league) {
  const club = playerClub(league);
  const win = registrationWindow(league);
  if (!win.open) return { ok: false, error: 'Ask at a registration window, when the parents are all there.' };
  const key = tasterKey(league);
  if (club.helperAskKey === key) return { ok: false, error: 'You have already asked this time.' };
  if ((club.helpers || []).length >= MAX_HELPERS) return { ok: false, error: 'You already have as many helpers as the hall can take.' };
  club.helperAskKey = key;
  const rng = makeSeededRng((league.tasterSeed || 1) ^ (league.seasonNo * 7919) ^ (league.week * 104729) ^ 0x4E1F);
  const mood = squadMood(club);
  const table = leagueTable(league);
  const pos = table.findIndex((c) => c.id === club.id) + 1;
  const chance = clamp(0.2 + (mood - 50) / 80 + (pos && pos <= 3 ? 0.1 : 0), 0.08, 0.7);
  if (rng() >= chance) {
    return { ok: true, news: [{ kind: 'squad', text: 'You asked around the parents for a helper. Nobody could commit this time.' }] };
  }
  const h = recruitHelper(rng, club);
  if (!h) return { ok: true, news: [{ kind: 'squad', text: 'Nobody could commit this time.' }] };
  return { ok: true, news: [{ kind: 'squad', text: `${h.of}’s ${h.parent} has offered to help with the development group. Two more places.` }] };
}

/* Helpers whose daughters have gone go with them; now and then one has to
   step back anyway. Run at the end of a season. */
function reviewHelpers(rng, club) {
  const notes = [];
  const here = new Set([...club.team.players, ...developmentOf(club)].map((p) => p.id));
  const keep = [];
  for (const h of club.helpers || []) {
    if (!here.has(h.playerId)) notes.push({ kind: 'squad', text: `${helperLabel(h)} will not be helping next season now that ${h.of.split(' ')[0]} has left.` });
    else if (rng() < 0.2) notes.push({ kind: 'squad', text: `${helperLabel(h)} has had to step back from helping. Too much on.` });
    else keep.push(h);
  }
  club.helpers = keep;
  return notes;
}

/* ---- PLAYERS FROM RIVAL CLUBS -------------------------------------------

   The one real transfer in junior netball: a girl who is unhappy at her club
   — almost always because she is not getting a game — leaves at a window and
   turns up somewhere else. Sometimes that is here. She arrives with her
   record from her old club, and with the experience she has, but she has
   left one coach over not being picked and will find it easier to leave the
   next. If she is not invited she goes to another club, or stops playing. */
const RIVAL_UNHAPPY = 38;

function removeFromClub(club, p) {
  club.team.players = club.team.players.filter((x) => x.id !== p.id);
  club.development = developmentOf(club).filter((x) => x.id !== p.id);
  delete club.avail[p.id];
  if (club.morale) delete club.morale[p.id];
}

/* `seasonEnd`: decided over the summer, before morale drifts back for the new
   season, and held until the pre-season taster session. Girls bound for
   another AI club are placed then too, once the new season's clubs exist. */
function rivalMoves(rng, league, you, seasonEnd = false) {
  const arrivals = [];
  const when = seasonEnd ? 'last season' : 'this season';
  const others = league.clubs.filter((c) => !c.isPlayer);
  const table = leagueTable(league);
  const rank = (c) => table.findIndex((x) => x.id === c.id) + 1;
  const word = tasterTurnout(league, you, 'midseason').word;
  for (const club of others) {
    const candidates = [...registeredOf(club), ...developmentOf(club)]
      .filter((p) => club.morale && club.morale[p.id] && club.morale[p.id].value < RIVAL_UNHAPPY);
    let leftThisClub = 0;
    for (const p of candidates) {
      /* One girl per club per window at most: a whole squad does not walk. */
      if (leftThisClub >= 1 || rng() >= 0.6) continue;
      /* Her club must still be able to put a first team out. */
      const registered = registeredOf(club);
      if (registered.some((x) => x.id === p.id) && registered.length <= FIRST_TEAM_MIN) {
        const sub = developmentOf(club).filter((x) => x.id !== p.id)
          .sort((a, b) => lookTotal(b) - lookTotal(a))[0];
        if (!sub) continue;
        moveToFirstTeam(club, sub);
      }
      const mor = club.morale[p.id];
      const rs = mor.reasons || [];
      /* What she says, which is what a coach would hear. */
      const reason = rs.some((x) => ['benched', 'overlooked', 'stoodDown', 'waiting'].includes(x))
        ? 'Says she wasn’t getting a game there.'
        : rs.includes('outOfPos') ? 'Says they kept playing her out of position.'
          : rs.includes('losing') ? 'Says she was fed up of losing every week.'
            : 'Says she wanted a change.';
      leftThisClub += 1;
      const st = club.seasonStats && club.seasonStats[p.id];
      const fs = club.festivalStats && club.festivalStats[p.id];
      const record = st && st.matches
        ? `${st.matches} matches for them ${when}${st.goals ? `, ${st.goals} goal${st.goals === 1 ? '' : 's'}` : ''}${st.intercepts ? `, ${st.intercepts} intercept${st.intercepts === 1 ? '' : 's'}` : ''}.`
        : fs && fs.matches ? `Played in their development group.` : 'Did not get many games there.';
      const dev = club.dev[p.id];
      removeFromClub(club, p);
      delete club.dev[p.id];
      if (club.seasonStats) delete club.seasonStats[p.id];
      const o = outlookOf(p);
      o.movedClubs = (o.movedClubs || 0) + 1;
      const toUs = clamp(0.25 + 0.15 * word + (rank(you) && rank(you) < rank(club) ? 0.15 : 0), 0.1, 0.65);
      const r = rng();
      const fallbacks = others.filter((c) => c.id !== club.id);
      const fallback = fallbacks.length ? fallbacks[Math.floor(rng() * fallbacks.length)] : null;
      if (r < toUs && arrivals.length < 2) {
        arrivals.push({ player: p, dev, experienced: true, from: club.name, invited: false,
          fallbackClubId: fallback ? fallback.id : null,
          notes: [`Played for ${club.name}.`, record, reason] });
      } else if (r < toUs + (1 - toUs) * 0.7 && fallback) {
        if (seasonEnd) league.pendingRivals = [...(league.pendingRivals || []), { player: p, dev, toAI: true }];
        else placeElsewhere(fallback, p, dev);
      }
      /* Otherwise she stops playing. */
    }
  }
  return arrivals;
}

function placeElsewhere(club, p, dev) {
  if (developmentOf(club).length >= devPlacesOf(club)) return false;
  joinDevelopment(club, { player: p, dev });
  club.morale[p.id].value = 62;
  return true;
}

/* A girl from a rival club who was not invited this time goes elsewhere. */
function settleTaster(league) {
  const t = league.taster;
  if (!t || t.settled || t.key === tasterKey(league)) return;
  t.settled = true;
  for (const a of t.attendees) {
    if (!a.experienced || a.invited) continue;
    const c = a.fallbackClubId ? clubById(league, a.fallbackClubId) : null;
    if (c) placeElsewhere(c, a.player, a.dev);
  }
}

/* ---- COMING UP FROM THE YOUNGER TEAM ------------------------------------

   When the squad moves up an age band, the club's younger team does too, and
   a few of its girls come up with it. They are the club's own: they have
   played for years, know the coaches, and arrive at the pre-season taster
   session as the first names on the list. */
function makeComingUp(rng, club, seasonNo, label, n, tier = null) {
  // The youngest year of the band the squad is moving into.
  const band = tier ? bandForTier(tier) : bandForSeason(seasonNo);
  const taken = new Set([...club.team.players, ...developmentOf(club)].map((p) => p.name));
  const out = [];
  for (let i = 0; i < n; i++) {
    const strength = Math.max(4, club.strength - 0.9 - rng() * 1.2);
    const pos = POS_ORDER[Math.floor(rng() * POS_ORDER.length)];
    let p = makePlayer(rng, pos, strength, 800 + seasonNo * 10 + i);
    let guard = 0;
    while (taken.has(p.name) && guard < 40) { p = makePlayer(rng, pos, strength, 800 + seasonNo * 10 + i); guard++; }
    taken.add(p.name);
    p.age = 12;
    setAge(rng, p, band.startAge);
    outlookOf(p);
    out.push({ player: p, from: label });
  }
  return out;
}

/* ---- PLAYING UP -------------------------------------------------------

   When knocks and holidays leave the first team short, a development girl can
   be called up for the match. That is how real clubs get through a bad week,
   and it is a chance for the coach to see her against proper opposition.
   Limits, as a league would set them: only when fewer than nine registered
   players are available, two at most in a match, and three times in a season
   before she would have to be registered. She goes back to the development
   group when the week is done. */
const PLAY_UP_FLOOR = 9;
const PLAY_UP_PER_MATCH = 2;
const PLAY_UP_PER_SEASON = 3;

function playUpCount(club, p, seasonNo) {
  const mor = club.morale && club.morale[p.id];
  return mor && mor.playedUp && mor.playedUp.seasonNo === seasonNo ? mor.playedUp.n : 0;
}

/* How many may still be called up this week, and who is eligible. */
function playUpOptions(league) {
  const club = playerClub(league);
  if (!club) return { slots: 0, eligible: [], called: [], available: 0 };
  const done = league.weekLifecycle && league.weekLifecycle.fixturesComplete;
  const available = registeredOf(club).filter((p) => isAvailable(club.avail[p.id])).length;
  const called = club.team.players.filter((p) => p.playingUp);
  const room = done ? 0 : Math.min(PLAY_UP_PER_MATCH, Math.max(0, PLAY_UP_FLOOR - available));
  const slots = Math.max(0, room - called.length);
  const eligible = developmentOf(club).filter((p) => club.avail[p.id] && isAvailable(club.avail[p.id])
    && playUpCount(club, p, league.seasonNo) < PLAY_UP_PER_SEASON);
  return { slots, eligible, called, available };
}

function callUp(league, playerId) {
  const club = playerClub(league);
  const opt = playUpOptions(league);
  const p = opt.eligible.find((x) => x.id === playerId);
  if (!p) return { ok: false, error: 'She cannot play up this week.' };
  if (opt.slots <= 0) return { ok: false, error: 'No more girls can play up this week.' };
  p.playingUp = { seasonNo: league.seasonNo, week: league.week };
  moveToFirstTeam(club, p);
  const o = outlookOf(p);
  const mor = club.morale[p.id] || (club.morale[p.id] = newMorale());
  mor.value = clamp(mor.value + (o.busy >= 0.6 ? 2 : o.drive === 'ambitious' ? 10 : 6), 0, 100);
  return { ok: true, news: [{ kind: 'squad', text: `${p.name} will play up for the first team this week.` }] };
}

function cancelCallUp(league, playerId) {
  const club = playerClub(league);
  const p = club.team.players.find((x) => x.id === playerId && x.playingUp);
  if (!p) return { ok: false, error: 'She is not playing up.' };
  if (league.weekLifecycle && league.weekLifecycle.fixturesComplete) return { ok: false, error: 'The match has been played.' };
  delete p.playingUp;
  moveToDevelopment(club, p);
  return { ok: true, news: [] };
}

/* After the week: back to the development group, and the season count
   goes up for anyone who actually got on court. */
function releaseCallUps(club, match, seasonNo) {
  for (const p of club.team.players.filter((x) => x.playingUp)) {
    delete p.playingUp;
    const part = match && match.participation && match.participation.home && match.participation.home[p.id];
    const mor = club.morale[p.id] || (club.morale[p.id] = newMorale());
    if (part && part.quarters) {
      const n = playUpCount(club, p, seasonNo);
      mor.playedUp = { seasonNo, n: n + 1 };
    }
    moveToDevelopment(club, p);
  }
}

/* ---- FESTIVALS ---------------------------------------------------------

   Every fourth week from the third, the development groups play: each club's
   against its league opponent's, on another court the same weekend. A real
   match, played by the same engine, so the coach gets what she most needs to
   decide who is ready — evidence. Goals, assists, intercepts and rebounds
   for every girl, kept for the season.

   A festival side needs at least three from the development group. The rest
   are made up from first-team girls who saw least of the league match, which
   is what clubs do and which gives them a game too. */
const FESTIVAL_MIN_DEV = 3;
const isFestivalWeek = (week) => week >= 3 && (week - 3) % 4 === 0;

function festivalSquad(club, weekMatch, isHomeInMatch) {
  const quarters = (id) => {
    const part = weekMatch && weekMatch.participation
      && weekMatch.participation[isHomeInMatch ? 'home' : 'away'][id];
    return part ? part.quarters : 0;
  };
  const dev = developmentOf(club).filter((p) => club.avail[p.id] && isAvailable(club.avail[p.id]) && quarters(p.id) === 0);
  if (dev.length < FESTIVAL_MIN_DEV) return null;
  const helpers = registeredOf(club)
    .filter((p) => isAvailable(club.avail[p.id]))
    .sort((a, b) => quarters(a.id) - quarters(b.id))
    .slice(0, Math.max(0, POS_ORDER.length - dev.length));
  return { players: [...dev.slice(0, 10), ...helpers], helpers: new Set(helpers.map((p) => p.id)) };
}

/* A development side as a club the match engine can play. It shares the real
   club's availability so fatigue and condition land where they should. */
function festivalSide(club, squad) {
  return {
    id: `${club.id}-dev`, name: `${club.name} Development`,
    team: { name: `${club.name} Development`, players: squad.players },
    avail: club.avail, dev: club.dev, familiarity: {}, tactics: DEFAULT_TACTICS,
  };
}

function creditFestival(rng, club, side, match, isHome, squad) {
  const sideKey = isHome ? 'home' : 'away';
  if (!club.festivalStats) club.festivalStats = {};
  for (const p of squad.players) {
    const part = match.participation[sideKey][p.id];
    if (!part || !part.quarters) continue;
    if (club.dev[p.id]) applyMatchExperienceByBib(rng, p, club.dev[p.id], part.quarters, part.positions, p.pos);
    const av = club.avail[p.id];
    if (av) av.condition = Math.max(15, av.condition - part.quarters * conditionCost(p, part.positions) * 0.55);
    const fs = club.festivalStats[p.id] || (club.festivalStats[p.id] = { matches: 0, goals: 0, shots: 0, assists: 0, intercepts: 0, rebounds: 0 });
    fs.matches += 1;
    for (const k of ['goals', 'shots', 'assists', 'intercepts', 'rebounds']) fs[k] += part.stats[k] || 0;
    const mor = club.morale && club.morale[p.id];
    if (!mor) continue;
    if (squad.helpers.has(p.id)) {
      mor.value = clamp(mor.value + 2, 0, 100);
      mor.unusedWeeks = Math.max(0, (mor.unusedWeeks || 0) - 1);
    } else {
      /* A game is being noticed. It eases the wait for a girl who wants the
         first team, and a big game lifts anyone. */
      const standout = (part.stats.goals || 0) >= 6 || (part.stats.intercepts || 0) >= 3;
      mor.value = clamp(mor.value + 3 + (standout ? 2 : 0), 0, 100);
      mor.devWeeks = Math.max(0, (mor.devWeeks || 0) - 3);
    }
  }
}

/* Play this week's festivals. Returns news for the managed club only. */
function playFestivals(rng, league, weekResults, managedMatch) {
  const news = [];
  if (!AI_MATCH_ENGINE || !league.squads || !isFestivalWeek(league.week)) return news;
  const you = playerClub(league);
  for (const r of weekResults) {
    const home = clubById(league, r.home);
    const away = clubById(league, r.away);
    if (!home || !away) continue;
    /* The manager is `home` in her own match object, whatever the venue. */
    const weekMatch = r.managed ? managedMatch : r.match;
    const homeIsHomeInMatch = r.managed ? home.id === you.id : true;
    const hs = festivalSquad(home, weekMatch, homeIsHomeInMatch);
    const as = festivalSquad(away, weekMatch, r.managed ? away.id === you.id : false);
    const mine = home.id === you.id ? hs : away.id === you.id ? as : undefined;
    if (r.managed && mine === null) {
      news.push({ kind: 'squad', text: `No development festival this week: it needs ${FESTIVAL_MIN_DEV} from the development group, fit and free.` });
    }
    if (!hs || !as) continue;
    const m = AI_MATCH_ENGINE(festivalSide(home, hs), festivalSide(away, as), Math.floor(rng() * 4294967296));
    creditFestival(rng, home, null, m, true, hs);
    creditFestival(rng, away, null, m, false, as);
    const entry = { seasonNo: league.seasonNo, week: league.week, home: home.name, away: away.name,
      score: { home: m.score.home, away: m.score.away } };
    for (const c of [home, away]) c.festivals = [...(c.festivals || []), entry].slice(-12);
    if (r.managed) {
      const weHome = home.id === you.id;
      const us = weHome ? m.score.home : m.score.away;
      const them = weHome ? m.score.away : m.score.home;
      const opp = weHome ? away : home;
      const ourSquad = weHome ? hs : as;
      const sideKey = weHome ? 'home' : 'away';
      /* The festival is for the development group, so the news names the
         best of them; a first-team girl helping out is only mentioned if no
         development girl did anything worth a line. */
      const line = (p) => {
        const st = m.participation[sideKey][p.id]?.stats || {};
        return { p, g: st.goals || 0, i: st.intercepts || 0, helper: ourSquad.helpers.has(p.id) };
      };
      const rows = ourSquad.players.map(line);
      const devBest = rows.filter((x) => !x.helper && (x.g || x.i))
        .sort((a, b) => (b.g + b.i * 3) - (a.g + a.i * 3))[0];
      const anyBest = rows.filter((x) => x.g).sort((a, b) => b.g - a.g)[0];
      const verdict = us > them ? 'won' : us < them ? 'lost' : 'drew';
      /* Player of the festival: the best of the development girls on the
         day, judged as the first team's Players' Player is. */
      const mainPos = (part) => Object.entries(part.positions || {}).sort((a, b) => b[1] - a[1])[0]?.[0];
      const potf = ourSquad.players
        .filter((p) => !ourSquad.helpers.has(p.id))
        .map((p) => ({ p, part: m.participation[sideKey][p.id] }))
        .filter((x) => x.part && x.part.quarters && mainPos(x.part))
        .map((x) => ({ p: x.p, score: performanceScore(x.p, x.part.stats || {}, x.part.quarters, mainPos(x.part)) }))
        .sort((a, b) => b.score - a.score)[0];
      if (potf) devHonour(you, potf.p.id).festival += 1;
      let star = '';
      if (devBest) star = devBest.g >= devBest.i * 3
        ? ` ${devBest.p.name} scored ${devBest.g}.`
        : ` ${devBest.p.name} made ${devBest.i} interception${devBest.i === 1 ? '' : 's'}.`;
      else if (anyBest) star = ` ${anyBest.p.name}, helping out, scored ${anyBest.g}.`;
      news.push({ kind: 'squad', dev: true, text: `Development festival v ${opp.name}: ${verdict} ${us}–${them}.${star}`
        + (potf ? ` Player of the festival: ${potf.p.name}.` : '') });
    }
  }
  return news;
}

/* ---- AI CLUBS RUN DEVELOPMENT GROUPS TOO --------------------------------

   With the same intake (taster sessions, returners), the same weekly
   session, the same festivals, and the same windows. An AI coach decides on
   what she can see: she invites the girls who look best on the evening and
   swaps a development girl in when she is clearly better than the weakest
   registered one. */
const AI_DEV_TARGET = 5;
const lookTotal = (p) => Object.values(p.attr).reduce((a, b) => a + b, 0) / 12;

function aiSquadWindow(league, club) {
  const key = tasterKey(league);
  if (club.aiWindowKey === key) return;
  club.aiWindowKey = key;
  const win = registrationWindow(league);
  if (!win.open) return;
  const rng = makeSeededRng((league.seasonNo * 104729) ^ (traitHash(club.id, 'aiTaster') * 1e9) ^ (league.week * 2654435761));
  const attendees = buildTasterAttendees(rng, league, club, win.kind);
  const ranked = [...attendees].sort((a, b) => (b.returning ? 1 : 0) - (a.returning ? 1 : 0) || lookTotal(b.player) - lookTotal(a.player));
  for (const a of ranked) {
    if (developmentOf(club).length >= AI_DEV_TARGET && !a.returning) break;
    if (developmentOf(club).length >= devPlacesOf(club)) break;
    joinDevelopment(club, a);
  }
  /* Two swaps at most, only when the difference is clear. */
  for (let k = 0; k < 2; k++) {
    const dev = developmentOf(club).filter((p) => isAvailable(club.avail[p.id]));
    const reg = registeredOf(club);
    if (!dev.length || !reg.length) break;
    const best = dev.reduce((a, b) => (lookTotal(b) > lookTotal(a) ? b : a));
    const worst = reg.reduce((a, b) => (lookTotal(b) < lookTotal(a) ? b : a));
    if (reg.length < FIRST_TEAM_MAX) { moveToFirstTeam(club, best); continue; }
    if (lookTotal(best) <= lookTotal(worst) + 0.4) break;
    moveToDevelopment(club, worst);
    moveToFirstTeam(club, best);
    for (const [p, d] of [[worst, MORALE_FOR_STANDING_DOWN[outlookOf(worst).drive]], [best, MORALE_FOR_PROMOTION[outlookOf(best).drive]]]) {
      const mor = club.morale[p.id] || (club.morale[p.id] = newMorale());
      mor.value = clamp(mor.value + d, 0, 100);
      mor.devWeeks = 0;
    }
  }
}

/* At the end of a season an AI club's busy development girls may take a year
   out too, and are remembered for a later taster session. */
function aiSquadSeasonEnd(rng, club) {
  const going = [];
  for (const p of developmentOf(club)) {
    if (outlookOf(p).busy >= 0.6 && rng() < 0.3) going.push(p);
  }
  if (!going.length) return;
  const gone = new Set(going.map((p) => p.id));
  club.steppedAway = [...(club.steppedAway || []), ...going.map((p) => ({ player: p, dev: club.dev[p.id] }))].slice(-10);
  club.development = developmentOf(club).filter((p) => !gone.has(p.id));
  for (const id of gone) { delete club.avail[id]; delete club.dev[id]; if (club.morale) delete club.morale[id]; }
}

/* Can the first team take the court? Checked before training and before a
   match, so a squad cut below the minimum by departures is put right at the
   pre-season window, before anything is played. */
function squadProblem(league) {
  const club = playerClub(league);
  if (!club) return null;
  const n = registeredOf(club).length;
  if (n < FIRST_TEAM_MIN) {
    return `The first team has ${n}. Register at least ${FIRST_TEAM_MIN} before the first match.`;
  }
  return null;
}

/* ============================================================
   THE WEEK IN REVIEW

   A round-up once the match is done. The numbers are real; the tone
   is the parents' WhatsApp group.
   ============================================================ */

/* Quotes are keyed by the position a player actually spent most of her
   time in, so the joke fits what she was doing.                        */
const RECAP_QUOTES = {
  heavy_loss: {
    GK: [
      '{n} (GK) noted she was "a bit disappointed" to let one or two slip past her, despite the scoreboard.',
      '{n} (GK) was heard asking the umpire whether time-outs could be used for an emergency nap.',
    ],
    GD: [
      '{n} (GD) claims she was running a psychological defence strategy: giving their shooter ten yards of space to make her over-confident.',
      '{n} (GD) reports the opposition were "quite good, actually", which everyone had already worked out.',
    ],
    GS: [
      '{n} (GS) spent the second half counting the ceiling tiles in the sports hall. She counted 144, including three broken ones.',
      '{n} (GS) says her shooting was fine and the problem was that the ball never arrived.',
    ],
    GA: [
      '{n} (GA) spent most of the third quarter mentally designing her dream kitchen, because the ball stayed at the other end.',
      '{n} (GA) would like it noted that she was open the entire time.',
    ],
    C: [
      '{n} (C) reported that the opposition were "a bit pushy", mainly because she was turned into a human pinball for forty minutes.',
      '{n} (C) says her tactical highlight was dodging an aggressive wasp in the centre circle.',
    ],
    WA: [
      '{n} (WA) insists her court vision was excellent — she spotted a drone, a buzzard and a very good leaf.',
      '{n} (WA) is keen to move on and has already deleted the photos.',
    ],
    WD: [
      '{n} (WD) says she marked her player superbly, other than the parts where the ball was involved.',
      '{n} (WD) would like a word about the umpire, at length, with diagrams.',
    ],
  },
  big_win: {
    GK: [
      '{n} (GK) celebrated a clean first quarter with a victory dance that earned a stern warning from the umpire.',
      '{n} (GK) has described the win as "routine" while visibly shaking with adrenaline.',
    ],
    GD: [
      '{n} (GD) was so dominant that the player she was marking reportedly asked to be subbed off to escape the shadow.',
      '{n} (GD) says she was simply standing in the right place, repeatedly, for forty minutes.',
    ],
    GS: [
      '{n} (GS) declared herself an uncrownable legend, despite missing three open shots while waving at a dog.',
      '{n} (GS) took full credit for the victory, having also missed six penalty passes waving at friends in the gallery.',
    ],
    GA: [
      '{n} (GA) says her feeds were pure magic, which is one word for throwing it as hard as she could and hoping.',
      '{n} (GA) has requested that the highlights be set to music.',
    ],
    C: [
      '{n} (C) ran so hard she claims her trainers have permanently melted to her socks.',
      '{n} (C) declared herself basically invisible out there, which turned out to be true — they forgot to mark her four times.',
    ],
    WA: [
      '{n} (WA) reports that everything she tried came off, and would like to try more things next week.',
      '{n} (WA) is already planning what she will do if it happens again.',
    ],
    WD: [
      '{n} (WD) spent the last quarter simply following her player around looking pleased with herself.',
      '{n} (WD) says defending is easy when everyone else does it too.',
    ],
  },
  narrow: {
    GK: [
      '{n} (GK) made a crucial tip in the final seconds, mostly because she flinched when the ball came at her face.',
      '{n} (GK) says she knew it was going in and then knew it was not.',
    ],
    GD: [
      '{n} (GD) made a last-second intercept, largely by stumbling over her own shoelaces into the flight path.',
      '{n} (GD) has aged visibly since the first quarter.',
    ],
    GS: [
      '{n} (GS) says the last two minutes were more intense than her school drama exam.',
      '{n} (GS) would like everyone to know she called for it.',
    ],
    GA: [
      '{n} (GA) sank the winning goal, then immediately asked whether anyone had filmed it.',
      '{n} (GA) admits her match-winning goal was an attempted pass that happened to go in.',
    ],
    C: [
      '{n} (C) claims she knew it was in the bag all along, despite gasping for air with thirty seconds left.',
      '{n} (C) says she has no memory of the fourth quarter whatsoever.',
    ],
    WA: [
      '{n} (WA) survived the last three minutes on pure panic and half a chewable orange tablet.',
      '{n} (WA) says she is fine and has requested a lie-down.',
    ],
    WD: [
      '{n} (WD) reports that the final minute took roughly a year.',
      '{n} (WD) would like the record to show she did not give away the last penalty.',
    ],
  },
  narrow_loss: {
    GK: [
      '{n} (GK) says one more save and it would have been a different afternoon. She is not wrong.',
      '{n} (GK) has replayed the last two minutes roughly forty times on the way home.',
    ],
    GD: [
      '{n} (GD) would like the record to show she did not give away the last penalty.',
      '{n} (GD) says they were beatable, which is somehow worse.',
    ],
    GS: [
      '{n} (GS) is taking the two she missed in the last quarter personally.',
      '{n} (GS) says the ring was definitely a different height at that end.',
    ],
    GA: [
      '{n} (GA) has calculated exactly which shot cost them and would rather not discuss it.',
      '{n} (GA) says she was fouled, repeatedly, and nobody agrees with her.',
    ],
    C: [
      '{n} (C) has no memory of the fourth quarter and considers that a mercy.',
      '{n} (C) says she has never run so far to lose by so little.',
    ],
    WA: [
      '{n} (WA) reports that the final minute took roughly a year and she would like it back.',
      '{n} (WA) is fine. She has said this eleven times.',
    ],
    WD: [
      '{n} (WD) marked her player out of the game and is furious it did not matter.',
      '{n} (WD) says next time will be different, with some conviction.',
    ],
  },
  general: {
    ANY: [
      '{n} spent half of the quarter-time break trying to unstick chewing gum from her left trainer.',
      '{n} insists her footwork calls were bogus because her shoes are a size too big and slid on their own.',
      '{n} says her accuracy dropped because the hall heating was set about a degree and a half too high.',
      '{n} reports that her highlight was catching the ball one-handed, even though she immediately dropped it out of court.',
    ],
  },
};


const RECAP_MORALE = {
  heavy_loss: [
    'Team morale is rock-bottom. The squad consumed their own weight in coping-mechanism Haribo on the minibus home.',
    'Morale took a hit. Half the team have threatened to switch to competitive badminton by Tuesday.',
    'Spirits are low, mostly because someone dropped the post-match donuts jam-side down on the changing room floor.',
    'Morale is on life support. The team-building ice cream was ruined when someone dropped theirs on the bus carpet.',
    'Morale is low. The starting seven have agreed the match did not count because the court lines were the wrong shade of blue.',
  ],
  big_win: [
    'Team morale is dangerously high. The players are singing victory chants in the corridor at an illegal decibel level.',
    'Morale is soaring. The squad are convinced they are going straight to the Super League by Friday.',
    'Morale is elite. Everyone is taking tactical selfies with the match ball.',
    'Morale is dangerously high. The squad are lobbying to change the club crest to a tiger riding a rocket.',
    'Morale is sky-high. The players are insisting on wearing their bibs home over their school uniforms.',
  ],
  narrow_loss: [
    'Morale is flat rather than broken. They know that one was there for the taking.',
    'Spirits are low but not sour. Three players have already asked when the rematch is.',
    'Morale dipped, though the squad are mostly annoyed rather than downhearted.',
  ],
  narrow: [
    'Morale is stable, but the team are collectively suffering from severe adrenaline exhaustion.',
    'Morale is good, though the team are arguing over who gets the last orange slice.',
    'Morale is cautiously optimistic, though three players are lying star-shaped on the court floor refusing to move.',
    'Morale is solid. The squad are debating whether a draw feels like a win or a loss while eating lukewarm sausage rolls.',
  ],
  general: [
    'Morale is fine, but focus has evaporated since someone brought a bag of vintage sour sweets to the bench.',
    'Squad morale is slightly distracted; everyone is currently obsessed with a stray dog near the court perimeter.',
    'Morale is stable, though the players are deeply concerned that the water bottles do not match the new kit.',
  ],
};


const RECAP_PARENTS = {
  heavy_loss: [
    'Parent support: 2/10. Three dads spent the fourth quarter muttering that they could have set up a better zone with four folding chairs.',
    'Parent support: critical. The parent WhatsApp group has generated 84 unread messages demanding tactical changes.',
    'A parent was seen aggressively folding up their lawn chair at the final whistle and driving off without saying goodbye.',
    'Parent support: 1/10. The WhatsApp group has renamed itself "Tactical Emergency Response Unit".',
    'Parent support: fragile. Two mums have offered to take over line-up duties next week to save everyone further embarrassment.',
    'Parent support: toxic. Someone\u2019s grandad spent ten minutes lecturing the assistant coach about the lost art of the chest pass.',
  ],
  big_win: [
    'Parent support: 10/10. The parents are planning a parade down the high street in a rented minibus.',
    'Parent support: ecstatic. One mum produced an emergency batch of cupcakes she had been saving for a miracle.',
    'The sideline was deafening. Two grandmas nearly got carded by the umpire for cheering too loudly.',
    'Parent support: 10/10. An over-enthusiastic dad has already printed "UNDEFEATED LEGENDS" bumper stickers at home.',
    'Parent support: unstoppable. The group chat is flooded with 142 party-popper emojis and a petition for team jackets.',
  ],
  narrow_loss: [
    'Parent support: 5/10. The sideline is quiet, in the way that means people are thinking things.',
    'Parent support: patient. One dad said "that\u2019s progress" and clearly meant it, which was almost worse.',
    'Parent support: steady. The WhatsApp group has gone suspiciously silent.',
  ],
  narrow: [
    'Parent support: 7/10. Most parents are relieved, though two need a lie-down after that finish.',
    'Parent support: solid. The sideline spent the last quarter pacing up and down like Premier League managers.',
    'The applause was loud, followed by a collective sigh of relief from thirty exhausted parents.',
    'Parent support: 6/10. Three parents have officially reported elevated heart rates on their smartwatches.',
    'Parent support: tense. A heated debate has broken out over whether the umpire\u2019s whistle was pitch-defective.',
  ],
  general: [
    'Parent support: confused. Two parents spent the third quarter watching the wrong court and cheering for another club.',
    'Parent support: 5/10. A squad mum was spotted bribing her daughter with a fast-food trip for the next interception.',
    'Parent support: distracted. Half the sideline missed the best goal while looking at a photo of a new labradoodle.',
  ],
};


/* Which flavour of week was it? A narrow defeat is not a disaster, and
   should not get the disaster material. */
function recapScenario(margin, won, drew) {
  if (margin >= 12) return 'big_win';
  if (margin <= -12) return 'heavy_loss';
  if (margin < 0) return 'narrow_loss';
  return 'narrow';        // a close win or a draw
}


function pickFrom(rng, list) {
  return list[Math.floor(rng() * list.length)];
}


/* The match engine has its own side vocabulary. The managed club is always
   the simulation's `home` side: red, attacking towards HOME_POST, with the
   manager's lineup, tactics and instructions. That is deliberately separate
   from the fixture venue in the league schedule.

   Never use the fixture's home/away flag to index match.score or match.stats.
   Use this view for manager-facing results, and fixtureScore() when handing a
   result back to recordResult(), whose score is in real fixture order. */
function managedMatchSummary(match) {
  const managedSide = match && match.managedSide === 'away' ? 'away' : 'home';
  const opponentSide = managedSide === 'home' ? 'away' : 'home';
  const venue = match && match.managedVenue === 'away' ? 'away' : 'home';
  const ourScore = match.score[managedSide];
  const theirScore = match.score[opponentSide];
  return {
    managedSide,
    opponentSide,
    venue,
    atHome: venue === 'home',
    ourScore,
    theirScore,
    margin: ourScore - theirScore,
    // Win/draw/loss belongs here rather than in each caller. The reversal bug
    // was a second copy of this derivation reading the wrong side.
    result: ourScore === theirScore ? 'draw' : ourScore > theirScore ? 'win' : 'loss',
    stats: match.stats[managedSide],
  };
}


/* Convert simulation-side scores into the league fixture's actual home/away
   order. recordResult() must only ever receive scores in this order. */
function fixtureScore(match) {
  const view = managedMatchSummary(match);
  return view.atHome
    ? { home: view.ourScore, away: view.theirScore }
    : { home: view.theirScore, away: view.ourScore };
}


/* Rate a player's contribution from what she actually did on court. */
/* HOW WELL DID SHE PLAY, FOR HER POSITION?

   Used to shortlist the Coach's Player of the Match and to order the changing-room
   quotes. A girl is judged against what is typical for the position she
   mostly played, on the numbers that position is about, so a wing defence
   who kept her wing attack quiet can stand beside a shooter who scored
   twenty. The old score added raw goals, assists and intercepts together,
   and the shortlist was nearly all shooters.

   POSITION_NORMS are per-quarter averages for girls who played one position
   all match, measured over 420 generated league matches. Small counts are
   steadied towards typical (PRIOR_Q quarters' worth of an average girl), so
   one lucky intercept does not make a wing defence the star. A typical match
   in any position scores about 1. */
const POSITION_NORMS = {
  GS: { goals: 3.9, assists: 2.3, turnovers: 0.66, acc: 0.657 },
  GA: { goals: 2.29, feeds: 0.65, assists: 0.44, turnovers: 0.54, acc: 0.63 },
  WA: { feeds: 5.24, assists: 3.45, passes: 22.5, turnovers: 1.78 },
  C: { passes: 26.0, forced: 0.63, turnovers: 1.15 },
  WD: { intercepts: 0.22, forced: 0.16, feedsAgainst: 5.28, penalties: 0.27 },
  GD: { intercepts: 0.48, rebounds: 1.4, forced: 0.33, against: 0.614 },
  GK: { intercepts: 0.84, rebounds: 2.17, forced: 0.52, against: 0.63 },
};
/* [stat, weight, 'more' | 'fewer' | 'rate'] per position. */
const POSITION_MEASURES = {
  GS: [['goals', 2, 'more'], ['acc', 1.5, 'rate'], ['assists', 0.5, 'more'], ['turnovers', 0.5, 'fewer']],
  GA: [['goals', 1.5, 'more'], ['acc', 1, 'rate'], ['feeds', 0.75, 'more'], ['assists', 0.5, 'more'], ['turnovers', 0.5, 'fewer']],
  WA: [['feeds', 1.5, 'more'], ['assists', 1.5, 'more'], ['passes', 0.5, 'more'], ['turnovers', 0.75, 'fewer']],
  C: [['passes', 1, 'more'], ['forced', 1, 'more'], ['turnovers', 1, 'fewer']],
  WD: [['intercepts', 1.5, 'more'], ['forced', 1, 'more'], ['feedsAgainst', 1.5, 'fewer'], ['penalties', 0.5, 'fewer']],
  GD: [['intercepts', 1.5, 'more'], ['rebounds', 1, 'more'], ['forced', 0.5, 'more'], ['against', 1.5, 'rate']],
  GK: [['intercepts', 1, 'more'], ['rebounds', 1.5, 'more'], ['forced', 0.5, 'more'], ['against', 1.5, 'rate']],
};
const PRIOR_Q = 2;      // quarters of typical play blended in
const PRIOR_SHOTS = 4;  // shots of typical accuracy blended in

function performanceScore(player, stats, quarters, pos) {
  if (!stats || !quarters) return 0;
  const norms = POSITION_NORMS[pos] || POSITION_NORMS.C;
  const measures = POSITION_MEASURES[pos] || POSITION_MEASURES.C;
  let sum = 0, wsum = 0;
  for (const [k, w, kind] of measures) {
    let c;
    if (kind === 'rate' && k === 'acc') {
      const a0 = norms.acc;
      c = ((stats.goals || 0) + PRIOR_SHOTS * a0) / ((stats.shots || 0) + PRIOR_SHOTS) / a0;
    } else if (kind === 'rate' && k === 'against') {
      // The share of her shooter's shots that did NOT go in, against typical.
      const a0 = norms.against;
      const faced = stats.shotsFaced || 0, conceded = stats.goalsAgainst || 0;
      c = ((faced - conceded) + PRIOR_SHOTS * (1 - a0)) / (faced + PRIOR_SHOTS) / (1 - a0);
    } else {
      const n = norms[k];
      const ratio = ((stats[k] || 0) + PRIOR_Q * n) / (n * (quarters + PRIOR_Q));
      c = kind === 'fewer' ? 2 - ratio : ratio;
    }
    sum += w * clamp(c, 0, 3);
    wsum += w;
  }
  const raw = sum / wsum;
  if (performanceScore.calibrating) return raw;
  /* Where this match ranks among all matches in that position, 0 to 1, so
     every position has the same chance of the best one. A plain average and
     spread was not enough: a wing defence's numbers are lopsided (mostly
     quiet, now and then a big afternoon), which still flattered her. A full
     match counts for a little more than a quarter or two. */
  return positionPercentile(pos, raw) + 0.04 * (Math.min(4, quarters) - 4);
}

/* Twenty-one points (0%, 5% ... 100%) of the raw score in each position,
   from 448 generated league matches, both sides, everyone who played. */
const POSITION_QUANTILES = {
  GS: [0.443,  0.664,  0.719,  0.758,  0.793,  0.827,  0.857,  0.879,  0.904,  0.924,  0.95,  0.972,  0.998,  1.024,  1.055,  1.082,  1.119,  1.153,  1.2,  1.273,  1.488],
  GA: [0.425,  0.665,  0.733,  0.771,  0.814,  0.845,  0.872,  0.905,  0.936,  0.966,  1,  1.029,  1.059,  1.093,  1.136,  1.184,  1.233,  1.308,  1.375,  1.469,  1.975],
  WA: [0.596,  0.756,  0.794,  0.823,  0.844,  0.867,  0.883,  0.902,  0.918,  0.934,  0.952,  0.971,  0.989,  1.006,  1.025,  1.043,  1.073,  1.1,  1.137,  1.197,  1.478],
  C: [0.478,  0.706,  0.77,  0.802,  0.831,  0.857,  0.882,  0.908,  0.924,  0.942,  0.975,  0.987,  1.014,  1.043,  1.062,  1.093,  1.119,  1.164,  1.21,  1.3,  1.645],
  WD: [0.478,  0.611,  0.652,  0.684,  0.719,  0.755,  0.782,  0.807,  0.864,  0.939,  0.996,  1.034,  1.078,  1.118,  1.165,  1.213,  1.268,  1.383,  1.497,  1.592,  2.163],
  GD: [0.386,  0.566,  0.635,  0.687,  0.729,  0.766,  0.799,  0.837,  0.864,  0.896,  0.929,  0.966,  1.004,  1.038,  1.087,  1.121,  1.179,  1.236,  1.294,  1.402,  1.943],
  GK: [0.33,  0.555,  0.626,  0.669,  0.712,  0.749,  0.785,  0.825,  0.858,  0.897,  0.931,  0.968,  1.001,  1.038,  1.079,  1.118,  1.155,  1.203,  1.284,  1.392,  1.864],
};

function positionPercentile(pos, raw) {
  const qs = POSITION_QUANTILES[pos] || POSITION_QUANTILES.C;
  if (raw <= qs[0]) return 0;
  const last = qs.length - 1;
  if (raw >= qs[last]) return 1 + (raw - qs[last]);   // still ranks a record match above another
  let i = 0;
  while (raw > qs[i + 1]) i++;
  const span = qs[i + 1] - qs[i] || 1e-9;
  return (i + (raw - qs[i]) / span) / last;
}


/* Build the whole round-up. The match itself is the source of truth for both
   simulation side and fixture venue; callers must not swap scores first. */
function buildRecap(rng, match, club, opponent) {
  const view = managedMatchSummary(match);
  const { ourScore, theirScore, margin } = view;
  const won = margin > 0, drew = margin === 0;
  const scenario = recapScenario(margin, won, drew);

  // Where each player actually spent her time
  const posPlayed = {};
  for (const entry of match.lineupHistory || []) {
    for (const pos of POS_ORDER) {
      const id = entry.lineup[pos];
      if (!id) continue;
      posPlayed[id] = posPlayed[id] || {};
      posPlayed[id][pos] = (posPlayed[id][pos] || 0) + 1;
    }
  }

  const played = club.team.players
    .map((p) => {
      const part = participantFor(match, p.id, true);
      const q = part ? part.quarters : (match.quartersPlayed[p.id] || 0);
      if (!q) return null;
      const spread = part ? part.positions : (posPlayed[p.id] || {});
      const mainPos = Object.keys(spread).sort((a, b) => spread[b] - spread[a])[0] || p.pos;
      const st = part ? part.stats : (match.playerStats ? match.playerStats[p.id] : null);
      return { player: p, quarters: q, pos: mainPos, positions: { ...spread }, stats: st || {},
               score: performanceScore(p, st, q, mainPos) };
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score);

  // The opposition pick the Players' Player of the Match from OUR side, at
  // the final whistle (awardMatchAwards in emulate-match.js). A match from
  // before the awards were kept there is scored the same way here
  // (playersPlayerScore, content.js).
  const ppomId = match.awards && match.awards.home && match.awards.home.ppom ? match.awards.home.ppom.playerId : null;
  let oppChoice = ppomId ? played.find((e) => e.player.id === ppomId) || null : null;
  if (!oppChoice && played.length) {
    oppChoice = played
      .map((e) => ({ e, sc: playersPlayerScore(e.stats, e.quarters, e.positions) }))
      .sort((x, y) => y.sc - x.sc)[0].e;
  }

  // Three of our players get a line each, drawn from who did most
  const quoteSet = RECAP_QUOTES[scenario] || RECAP_QUOTES.general;
  const chosen = [];
  const usedQuotes = new Set();
  const pool = [...played];
  for (let i = 0; i < Math.min(3, pool.length); i++) {
    // Mix it up: best, worst, and someone in the middle
    const idx = i === 0 ? 0 : i === 1 ? pool.length - 1 : Math.floor(pool.length / 2);
    const entry = pool[Math.min(idx, pool.length - 1)];
    if (!entry || chosen.some((c) => c.player.id === entry.player.id)) continue;
    const byPos = quoteSet[entry.pos];
    const list = byPos && byPos.length ? byPos : RECAP_QUOTES.general.ANY;
    // Do not repeat a line already used this week — two players in the same
    // position must not both design their dream kitchen.
    const fresh = list.filter((t) => !usedQuotes.has(t));
    const fallback = RECAP_QUOTES.general.ANY.filter((t) => !usedQuotes.has(t));
    const source = fresh.length ? fresh : (fallback.length ? fallback : list);
    const template = pickFrom(rng, source);
    usedQuotes.add(template);
    chosen.push({ ...entry, quote: template.replace('{n}', entry.player.name) });
  }
  // Occasionally throw in a general one instead of a scenario-specific line
  if (chosen.length && rng() < 0.3) {
    const swap = chosen[chosen.length - 1];
    const spare = RECAP_QUOTES.general.ANY.filter((t) => !usedQuotes.has(t));
    if (spare.length) swap.quote = pickFrom(rng, spare).replace('{n}', swap.player.name);
  }

  // Morale and parents: mostly scenario-matched, occasionally the general set
  const moraleList = rng() < 0.22 ? RECAP_MORALE.general : RECAP_MORALE[scenario];
  const parentList = rng() < 0.22 ? RECAP_PARENTS.general : RECAP_PARENTS[scenario];

  // Squad morale, actually measured
  const vals = club.morale
    ? club.team.players.map((p) => (club.morale[p.id] ? club.morale[p.id].value : MORALE_START))
    : [];
  const avgMorale = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : MORALE_START;

  return {
    scenario, ourScore, theirScore, margin, won, drew,
    opponent: opponent ? opponent.team.name : 'the opposition',
    atHome: view.atHome,
    venue: view.venue,
    stats: {
      shots: view.stats.shots,
      goals: ourScore,
      passes: view.stats.passes,
      complete: view.stats.passesComplete,
      intercepts: view.stats.intercepts,
      turnovers: view.stats.turnovers,
    },
    performances: played,
    oppChoice,
    // The other team's two awards: their Players' Player (chosen by our players)
    // and their Coach's Player of the Match (chosen by their coach).
    theirAwards: match.awards ? match.awards.away : null,
    quotes: chosen,
    moraleLine: pickFrom(rng, moraleList),
    /* After a defeat, the girl whose trust in you stands out (trust plan P5). */
    trustLine: !won && !drew && club.morale
      ? defeatTrustLine(null, club, played.map((e) => e.player), `${match.seed || 0}`) : null,
    parentLine: pickFrom(rng, parentList),
    avgMorale,
    // The manager's own award is a decision, made on this screen
    // Everyone who played can be the Coach's Player of the Match, listed by
    // position (GS to GK) so the order says nothing about who did best.
    candidates: [...played].sort((x, y) => POS_ORDER.indexOf(x.pos) - POS_ORDER.indexOf(y.pos)
      || x.player.name.localeCompare(y.player.name)),
  };
}


/* ============================================================
   SEASON STATISTICS AND AWARDS
   ============================================================ */

function newSeasonStats() {
  return { goals: 0, shots: 0, assists: 0, intercepts: 0, rebounds: 0, passes: 0, matches: 0 };
}


/* Fold one match's per-player numbers into the season totals. `isHome`
   identifies the simulation/court side, not the league venue. */
function accumulateSeasonStats(club, match, isHome = true) {
  if (!club.seasonStats) club.seasonStats = {};
  for (const p of club.team.players) {
    const part = participantFor(match, p.id, isHome);
    const compatibilityStats = isHome && match.playerStats ? match.playerStats[p.id] : null;
    const compatibilityQuarters = isHome
      ? (match.quartersPlayed ? match.quartersPlayed[p.id] : 0)
      : (match.awayQuartersPlayed ? match.awayQuartersPlayed[p.id] : 0);
    const stats = part ? part.stats : compatibilityStats;
    const quarters = part ? part.quarters : compatibilityQuarters;
    if (!stats || quarters <= 0) continue;
    const total = club.seasonStats[p.id] || (club.seasonStats[p.id] = newSeasonStats());
    for (const key of ['goals', 'shots', 'assists', 'intercepts', 'rebounds', 'passes']) {
      total[key] += stats[key] || 0;
    }
    total.matches += 1;
  }
}


/* AI clubs do not play out their matches, so their selected seven receive
   plausible season numbers from the scoreline. Appearances are incremented in
   the same call, once per fixture. */
function estimateAISeasonStats(rng, club, goalsFor, participants = aiMatchPlayers(club)) {
  if (!club.seasonStats) club.seasonStats = {};
  const shooters = participants.filter((p) => p.pos === 'GS' || p.pos === 'GA');
  const feeders = participants.filter((p) => p.pos === 'WA' || p.pos === 'C');
  const defenders = participants.filter((p) => ['GK', 'GD', 'WD'].includes(p.pos));
  const share = (list, total, weightKey) => {
    if (!list.length) return;
    const weights = list.map((p) => Math.max(1, p.attr[weightKey]));
    const sum = weights.reduce((a, b) => a + b, 0);
    list.forEach((p, i) => {
      const season = club.seasonStats[p.id] || (club.seasonStats[p.id] = newSeasonStats());
      season[weightKey === 'shooting' ? 'goals' : weightKey === 'feed' ? 'assists' : 'intercepts']
        += Math.round(total * (weights[i] / sum) * (0.85 + rng() * 0.3));
    });
  };
  share(shooters, goalsFor, 'shooting');
  share(feeders, Math.round(goalsFor * 0.72), 'feed');
  share(defenders, Math.round(6 + rng() * 8), 'intercepting');
  for (const p of participants) {
    const season = club.seasonStats[p.id] || (club.seasonStats[p.id] = newSeasonStats());
    season.matches += 1;
  }
}


/* The awards from the uploaded structure, minus anything that needs money. */
const AWARDS = {
  TEAM_CHAMPIONS:    { name: 'League Champions Shield', category: 'Team', prestige: 50 },
  TEAM_PROMOTION:    { name: 'Promotion Badge', category: 'Team', prestige: 25 },
  GOLDEN_HAND:       { name: 'Golden Hand', sub: 'Top shooter in the division', category: 'Player', morale: 30 },
  DEFENSIVE_WALL:    { name: 'Defensive Wall', sub: 'Most interceptions in the division', category: 'Player', morale: 30 },
  CENTRE_PASS_QUEEN: { name: 'Centre Pass Queen', sub: 'Most goal assists in the division: passes that led straight to a goal', category: 'Player', morale: 30 },
  MOST_IMPROVED:     { name: 'Most Improved Player', sub: 'Improved the most this season', category: 'Player', morale: 20 },
  COUNTY_CALL_UP:    { name: 'County Honours', sub: 'Selected for the county academy', category: 'Player', morale: 40 },
  MANAGER_OF_SEASON: { name: 'Coach of the Season', category: 'Manager', reputation: 100 },
};


/* Best player in the division on a given statistic. */
function divisionLeader(league, statKey, eligiblePositions) {
  let best = null;
  for (const c of league.clubs) {
    if (!c.seasonStats) continue;
    for (const p of c.team.players) {
      if (eligiblePositions && !eligiblePositions.includes(p.pos)) continue;
      const s = c.seasonStats[p.id];
      if (!s || !s[statKey]) continue;
      if (!best || s[statKey] > best.value) {
        best = { player: p, club: c, value: s[statKey] };
      }
    }
  }
  return best;
}


/* WORK ETHIC MOVES, SLOWLY (development plan P5.3). At each season's end a
   girl's attitude to training shifts a little with how the season went: a
   happy season, real progress or a point to prove lift it; an unhappy one or
   a long run unused wears it down. Never more than ETHIC_SEASON_CAP of where
   she started in one season, and always within the 0.45–1.60 she could be
   born with. Her starting value is kept as trainingBase. */
const ETHIC_SEASON_CAP = 0.15;
function shiftWorkEthic(player, dev, mor) {
  const app = player.hidden && player.hidden.application;
  if (!app) return 0;
  if (app.trainingBase === undefined) app.trainingBase = app.training;
  let delta = 0;
  if (mor) {
    if (mor.value >= 80) delta += 0.03;
    else if (mor.value < 40) delta -= 0.04;
    if ((mor.unusedWeeks || 0) >= 4) delta -= 0.04;
  }
  if ((dev.seasonImprovements || 0) >= 4) delta += 0.03;
  const o = player.hidden.outlook;
  if (o && o.pointToProve > 0) delta += 0.02;
  const cap = ETHIC_SEASON_CAP * app.trainingBase;
  delta = clamp(delta, -cap, cap);
  app.training = clamp(app.training + delta, 0.45, 1.60);
  return delta;
}


/* A rival club's girls who have aged out of the band leave, and new girls
   of the band's youngest year join in the same bibs, made at the club's own
   strength so the opposition does not weaken year by year. Returns how many. */
function ageOutClub(rng, club, band) {
  let n = 0;
  const taken = new Set(club.team.players.map((p) => p.name));
  club.team.players = club.team.players.map((p, i) => {
    if ((p.age ?? 12) <= band.maxAge) return p;
    let np = makePlayer(rng, p.pos, club.strength, 950 + i);
    let guard = 0;
    while (taken.has(np.name) && guard < 40) { np = makePlayer(rng, p.pos, club.strength, 950 + i); guard++; }
    taken.add(np.name);
    setAge(rng, np, band.startAge);
    if (club.avail) { delete club.avail[p.id]; club.avail[np.id] = newAvailability(); }
    if (club.dev) { delete club.dev[p.id]; club.dev[np.id] = newDevelopment(np); }
    if (club.morale) { delete club.morale[p.id]; club.morale[np.id] = newMorale(); }
    n++;
    return np;
  });
  if (club.development) club.development = club.development.filter((p) => (p.age ?? 12) <= band.maxAge);
  return n;
}


/* Roll the whole competition on a season: movement between divisions,
   graduation to the next age band, ageing, and a fresh fixture list.
   Returns a report the manager can read.                              */
function advanceSeason(league) {
  const rng = makeSeededRng((league.seasonNo * 7919) ^ 0x2545F491);
  const table = leagueTable(league);
  const report = { graduated: false, movements: [], growth: [], band: null, agedOut: 0 };

  /* BIRTHDAYS. Everyone whose birthday falls at the end of this season gets a
     year older, wherever she is: every club's first team, development group,
     girls taking a year out, girls coming up, and rivals heading here. The
     managed squad's growth goes in the report. */
  const term = seasonOfYear(league.seasonNo);
  const youBefore = playerClub(league);
  const ownSquad = new Set(youBefore ? youBefore.team.players.map((p) => p.id) : []);
  const birthday = (p) => {
    if (birthTermOf(p) !== term) return;
    const change = agePlayer(rng, p, 1);
    if (ownSquad.has(p.id)) {
      report.growth.push({
        name: p.name, pos: p.pos, age: p.age,
        from: change.heightBefore, to: change.heightAfter,
        grew: change.grew, spurt: !!change.spurt,
      });
    }
  };
  for (const c of league.clubs) for (const p of everyGirlOf(c)) birthday(p);
  for (const r of league.pendingRivals || []) if (r.player) birthday(r.player);
  report.growth.sort((a, b) => b.grew - a.grew);

  const graduating = graduationDue(league, true);
  report.graduated = graduating;

  /* 0. Over the summer: girls at rival clubs who have had a miserable season
     decide not to re-register. Decided now, before the new season's fresh
     start softens how they feel. Those heading here wait for the pre-season
     taster session, grown up a band if the squads are moving up. */
  if (league.squads) {
    const you0 = playerClub(league);
    const coming = rivalMoves(rng, league, you0, true);
    league.pendingRivals = [...(league.pendingRivals || []), ...coming];
  }

  // 1. Where does every club go?
  for (let i = 0; i < table.length; i++) {
    const club = table[i];
    const position = i + 1;
    let move;
    if (graduating) {
      const placed = applyGraduation(league.tier, league.division, position);
      move = { action: 'GRADUATE', tier: placed.tier, div: placed.div };
    } else if (league.tier === 4) {
      const r = applySeniorMovement(league.division, position);
      move = { action: r.action, tier: 4, div: r.div };
    } else {
      const r = applyStandardMovement(league.division, position);
      move = { action: r.action, tier: league.tier, div: r.div };
    }
    club.lastPosition = position;
    club.pendingMove = move;
    if (club.isPlayer) {
      report.movements.push({ club: club.name, position, ...move });
      report.playerMove = { position, ...move };
    }
  }

  // 2. The managed club's move decides the competition everyone plays in next
  const you = playerClub(league);
  const dest = you.pendingMove;
  league.tier = dest.tier;
  league.division = dest.div;

  // 3. Graduation: age the cohort, rebrand the club, and find new opposition
  if (graduating) {
    const band = bandForTier(dest.tier);
    report.band = band;

    // The managed club travels with the manager and keeps its identity
    const you2 = playerClub(league);
    const yourBase = you2.baseName || you2.name.replace(/ (Juniors|U15s|U17s|Seniors)$/, '');
    you2.name = `${yourBase} ${band.suffix}`;
    you2.team.name = you2.name;
    /* Everyone has already aged on her own birthday (above). A few girls come
       up from the club's younger team, to the pre-season taster session. */
    if (league.squads) {
      const younger = bandForTier(dest.tier - 1).label;
      you2.comingUp = makeComingUp(rng, you2, league.seasonNo + 1, younger, 2 + (rng() < 0.5 ? 1 : 0), dest.tier);
    }

    // Everyone else is replaced by clubs from the appropriate area. A U13
    // side from Cheadle does not follow you into the national league.
    // Senior sides are already senior clubs; they do not take a suffix.
    const suffix = band.key === 'SENIOR' ? '' : band.suffix;
    const rebuild = rebuildOpposition(rng, league, dest.tier, dest.div, suffix);
    report.newOpposition = rebuild;
  }

  // 3b. Moving between divisions inside the same age band: she does not meet
  //     a whole new league, but the sides at the top and bottom change over.
  if (!graduating && dest.action !== 'RETAIN') {
    const poolKey = poolForTier(dest.tier);
    const pool = CLUB_POOLS[poolKey];
    league.seenClubs = league.seenClubs || [];
    const band = bandForTier(dest.tier);
    const suffix = (band && band.key !== 'SENIOR') ? band.suffix : '';
    const strip = (n) => n.replace(/ (Juniors|U15s|U17s|Seniors)$/, '');
    const present = new Set(league.clubs.map((c) => strip(c.name)));
    const fresh = pool.clubs.filter((n) => !present.has(n));

    // Swap out the three furthest from the managed club in the table:
    // going up she leaves the weak ones behind, coming down the strong ones.
    const others = league.clubs.filter((c) => !c.isPlayer);
    const ordered = [...others].sort((a, b) =>
      dest.action === 'PROMOTE' ? a.strength - b.strength : b.strength - a.strength);
    const centre = tierStrengthBand(dest.tier, dest.div);
    const swapped = [];
    for (let i = 0; i < Math.min(3, ordered.length, fresh.length); i++) {
      const outgoing = ordered[i];
      const name = fresh[Math.floor(rng() * fresh.length)];
      if (!name || present.has(name)) continue;
      present.add(name);
      if (!league.seenClubs.includes(name)) league.seenClubs.push(name);
      const strength = clamp(centre + (rng() - 0.35) * 2.2, 4, 19);
      outgoing.name = suffix ? `${name} ${suffix}` : name;
      outgoing.strength = strength;
      outgoing.team = makeTeam(Math.floor(rng() * 1e9), outgoing.name, strength, outgoing.colour);
      outgoing.avail = {}; outgoing.dev = {}; outgoing.morale = {};
      outgoing.seasonStats = {};
      /* A new club: its own development group starts at its first window. */
      outgoing.development = []; outgoing.steppedAway = []; outgoing.festivalStats = {};
      outgoing.festivals = []; outgoing.aiWindowKey = null;
      for (const p of outgoing.team.players) {
        outgoing.avail[p.id] = newAvailability();
        outgoing.dev[p.id] = newDevelopment(p);
        outgoing.morale[p.id] = newMorale();
        setAge(rng, p, bandAgeFor(p, dest.tier));
      }
      assignClubTactics(rng, [outgoing], league.seasonNo || 1);
      swapped.push(outgoing.name);
    }
    if (swapped.length) report.newOpposition = { poolLabel: CLUB_POOLS[poolKey].label, newClubs: swapped };
  }

  // 3c. At a year's end, the other clubs' girls who are now too old for the
  //     band move on, and girls of the band's youngest year take their places
  //     at the club's own standard. (At a graduation the opposition is new.)
  if (!graduating && isYearEnd(league.seasonNo) && league.tier < 4) {
    const band = bandForTier(league.tier);
    for (const c of league.clubs) {
      if (c.isPlayer) continue;
      report.agedOut += ageOutClub(rng, c, band);
    }
  }
  // 3d. Retirements, at a year's end in the senior game. Rival clubs replace
  //     theirs with young seniors; the manager's go in the report, never
  //     more than two a year or below ten in the first team.
  report.retired = [];
  if (isYearEnd(league.seasonNo) && league.tier >= 4) {
    for (const c of league.clubs) {
      if (c.isPlayer) {
        const going = c.team.players
          .filter((p) => rng() < retireChance(p.age ?? 12))
          .sort((a, b) => (b.age ?? 0) - (a.age ?? 0));
        for (const p of going) {
          if (report.retired.length >= 2 || c.team.players.length <= 10) break;
          c.team.players = c.team.players.filter((x) => x.id !== p.id);
          report.retired.push({ name: p.name, pos: p.pos, age: p.age });
        }
      } else {
        c.team.players = c.team.players.map((p, i) => {
          if (rng() >= retireChance(p.age ?? 12)) return p;
          const np = makePlayer(rng, p.pos, c.strength, 970 + i);
          setAge(rng, np, 18 + Math.floor(traitHash(np.id, 'senior-age') * 5));
          if (c.avail) { delete c.avail[p.id]; c.avail[np.id] = newAvailability(); }
          if (c.dev) { delete c.dev[p.id]; c.dev[np.id] = newDevelopment(np); }
          if (c.morale) { delete c.morale[p.id]; c.morale[np.id] = newMorale(); }
          return np;
        });
      }
    }
  }

  league.bandSeason = graduating ? 1 : (league.bandSeason || 1) + 1;

  // 4. Everyone's development counter ticks on, and the season's improvement
  //    tally is closed. seasonAwards() has already run by this point — it must,
  //    because this function clears the season it reports on.
  for (const c of league.clubs) {
    for (const p of [...c.team.players, ...(c.development || [])]) {
      const dev = c.dev[p.id];
      if (!dev) continue;
      shiftWorkEthic(p, dev, c.morale ? c.morale[p.id] : null);
      dev.seasonsTrained = (dev.seasonsTrained || 0) + 1;
      dev.seasonImprovements = 0;
    }
  }

  /* A new season can change what else is going on in a girl's life. Only
     for clubs running squads (the managed club), and only what a coach would
     hear: who has more time this year, and who has less. */
  report.squadNews = [];
  for (const c of league.clubs) {
    if (c.isPlayer) continue;
    aiPlanSeasonEnd(rng, league, c);
    aiPlaybookSeasonEnd(rng, league, c);
  }
  if (league.squads) {
    for (const c of league.clubs) {
      if (c.isPlayer) continue;
      aiSquadSeasonEnd(rng, c);
      for (const p of [...c.team.players, ...developmentOf(c)]) renewOutlook(p, league.seasonNo + 1);
    }
  }
  const squadClub = league.clubs.find((c) => c.isPlayer && Array.isArray(c.development));
  if (squadClub) {
    for (const p of [...squadClub.team.players, ...squadClub.development]) {
      const change = renewOutlook(p, league.seasonNo + 1);
      if (change === 'freer') report.squadNews.push({ kind: 'squad', text: `${p.name} says she has more time for netball this year.` });
      if (change === 'busier') report.squadNews.push({ kind: 'squad', text: `${p.name} has a lot on this year. She may miss a few sessions.` });
    }
  }

  // 5. Reset for the new season. Capture the coaching record first — the app
  // writes its history entry after this function returns, by which point the
  // live record has been cleared.
  report.coaching = coachingSummary(
    league,
    report.playerMove ? report.playerMove.position : null,
    report.playerMove ? report.playerMove.action : null,
  );
  league.seasonNo += 1;
  league.week = 1;
  league.results = [];
  league.awards = null;
  league.weekLifecycle = null;
  league.coaching = { matches: [], months: [] };
  for (const c of league.clubs) {
    c.record = { p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 };
    c.seasonStats = {};
    if (c.festivalStats) c.festivalStats = {};
    if (c.devHonours) c.devHonours = {};
    delete c.pendingMove;
    /* THE SUMMER BREAK. Weeks off between seasons: everyone comes back
       fresh, and knocks and holiday absences have cleared up. Tiredness
       from the last few matches does not follow a girl into the new season.
       A suspension is a ruling, not an injury, so it still stands. */
    if (c.avail) {
      for (const av of Object.values(c.avail)) {
        if (!av) continue;
        av.condition = 100;
        if (av.status !== 'fit' && av.reason !== 'suspended') {
          av.status = 'fit'; av.reason = null; av.matchesOut = 0;
          av.excuse = null; av.excuseCat = null; av.knock = null;
        }
      }
    }
    // A new season is a fresh start: everyone drifts back towards neutral,
    // but a badly unhappy player does not forget entirely.
    if (c.morale) {
      for (const id of Object.keys(c.morale)) {
        const mor = c.morale[id];
        mor.value = clamp(mor.value + (MORALE_START - mor.value) * 0.7, 0, 100);
        mor.lossRun = 0;
        mor.flatWeeks = 0;
        mor.unusedWeeks = 0;
        mor.warned = false;
      }
    }
  }
  league.fixtures = buildFixtures(league.clubs.map((c) => c.id));
  return report;
}


/* The new season has already been built by advanceSeason(). Awards and the
   report remain attached only so the manager must acknowledge the review
   before playing again. Return a fresh league object so React sees the
   transition and the previous state remains safe for any in-flight work. */
function acknowledgeSeasonEnd(league) {
  return { ...league, awards: null, lastReport: null };
}


function seasonAwards(league) {
  const table = leagueTable(league);
  const you = playerClub(league);
  const position = table.findIndex((c) => c.isPlayer) + 1;

  // Biggest gain across THIS season. dev.improvements is a career total and
  // reading it here made the award a career one: whoever came on strongest in
  // her first season kept it for good. A season with no milestone at all
  // leaves the award unclaimed rather than handing it to the first name in the
  // squad list.
  let mostImproved = null, bestGain = 0;
  for (const p of you.team.players) {
    const dev = you.dev[p.id];
    const gained = dev ? (dev.seasonImprovements || 0) : 0;
    if (gained > bestGain) { bestGain = gained; mostImproved = p; }
  }

  const golden = divisionLeader(league, 'goals', ['GS', 'GA']);
  const wall = divisionLeader(league, 'intercepts', ['GK', 'GD', 'WD']);
  const queen = divisionLeader(league, 'assists', ['WA', 'C']);

  // A standout player in a good side may be called up by the county
  let countyCallUp = null;
  if (position <= 3) {
    const candidates = you.team.players
      .map((p) => ({ p, s: you.seasonStats ? you.seasonStats[p.id] : null }))
      .filter((x) => x.s)
      .map((x) => ({
        p: x.p,
        score: (x.s.goals * 1.2) + (x.s.intercepts * 2.2) + (x.s.assists * 1.4)
             + Object.values(x.p.attr).reduce((a, b) => a + b, 0) / 12,
      }))
      .sort((a, b) => b.score - a.score);
    if (candidates.length) countyCallUp = candidates[0].p;
  }

  // Capture the whole review before advanceSeason() mutates the competition.
  // Keep the UI-facing shape, but every nested value is copied plain data.
  return normaliseAwardsSnapshot({
    snapshotVersion: AWARDS_SNAPSHOT_VERSION,
    seasonNo: league.seasonNo,
    champion: table[0],
    table,
    mostImproved,
    improvements: bestGain,
    position,
    golden, wall, queen, countyCallUp,
    squadStats: you.team.players
      .map((p) => ({ p, s: you.seasonStats ? you.seasonStats[p.id] : null }))
      .filter((x) => x.s && x.s.matches > 0)
      .map(({ p, s }) => ({
        id: p.id, name: p.name, pos: preferredPos(p), age: p.age ?? 12,
        goals: s.goals, assists: s.assists, intercepts: s.intercepts, rebounds: s.rebounds, matches: s.matches,
      })),
    managerOfSeason: position === 1,
    development: developmentSeason(league, you),
  }, league);
}

/* THE DEVELOPMENT GROUP'S SEASON, for the season review: its festivals, and
   each girl in the group now, with her festival numbers, her honours and
   whether she came on. Copied out before advanceSeason() clears them. */
function developmentSeason(league, you) {
  if (!league.squads) return null;
  const fest = you.festivalStats || {};
  const hon = you.devHonours || {};
  const festivals = (you.festivals || []).filter((f) => f.seasonNo === league.seasonNo).map((f) => {
    const weHome = f.home === you.name;
    return { week: f.week, opponent: weHome ? f.away : f.home, us: weHome ? f.score.home : f.score.away, them: weHome ? f.score.away : f.score.home };
  });
  const players = (you.development || []).map((p) => {
    const st = fest[p.id] || {};
    const h = hon[p.id] || {};
    const d = you.dev && you.dev[p.id];
    return {
      id: p.id, name: p.name, pos: preferredPos(p), age: p.age ?? 12,
      matches: st.matches || 0, goals: st.goals || 0, shots: st.shots || 0, intercepts: st.intercepts || 0, rebounds: st.rebounds || 0,
      picks: h.session || 0, potf: h.festival || 0, improvements: d ? (d.seasonImprovements || 0) : 0,
    };
  });
  return { festivals, players };
}


/* ============================================================
   GROWING UP

   Height velocity in girls peaks around 11-12 and is close to
   finished by 16. So the U13 -> U15 jump changes the squad a great
   deal and the U17 -> Senior jump barely at all. That matters
   tactically: a keeper who was tall for U13 can be ordinary at U15
   if the others outgrow her.
   ============================================================ */

/* Roughly cm gained per year at a given age, for girls. */
function heightVelocity(age) {
  if (age <= 10) return 5.8;
  if (age <= 11) return 6.4;
  if (age <= 12) return 6.0;   // peak
  if (age <= 13) return 4.6;
  if (age <= 14) return 2.8;
  if (age <= 15) return 1.4;
  if (age <= 16) return 0.6;
  if (age <= 17) return 0.25;
  return 0.05;
}


/* HEIGHT IN WORDS. The game keeps centimetres, but a number means little
   without knowing what is normal for her age: 160cm is tall at eleven and
   short at sixteen. So the screens show a word, judged against girls of her
   own age as this game grows them: the typical height at twelve (where new
   girls are made, about 161cm, spread about 5.5cm) plus the standard growth
   curve above, and a spread that widens as early and late developers pull
   apart. `z` is how many spreads above typical she is, for sorting. */
const HEIGHT_TYPICAL_AT_12 = 161;
function typicalHeight(age) {
  let h = HEIGHT_TYPICAL_AT_12;
  for (let a = 12; a < age; a++) h += heightVelocity(a) + (a >= 15 ? 0.45 : 0);
  for (let a = 11; a >= age; a--) h -= heightVelocity(a);
  return h;
}
const HEIGHT_BANDS = [
  [1.4, 'Very tall'], [0.5, 'Tall'], [-0.5, 'Medium'], [-1.4, 'Short'], [-Infinity, 'Very short'],
];
/* `p` is a player, or a height in cm with `age` given. */
function heightBand(p, age = (p && p.age) ?? 12) {
  const cm = p && typeof p === 'object' ? p.heightCm : p;
  const typical = typicalHeight(age);
  const spread = 5.5 + Math.max(0, typical - HEIGHT_TYPICAL_AT_12) * 0.1;
  const z = (cm - typical) / spread;
  return { word: HEIGHT_BANDS.find(([min]) => z >= min)[1], z };
}
function heightWord(p, age) { return heightBand(p, age).word; }


/* Every player gets her own growth character, decided at creation and
   hidden: an early developer is tall at 13 and ordinary at 17, a late
   one is the other way round.                                         */
function rollGrowth(rng) {
  const r = rng();
  const pattern = r < 0.22 ? 'early' : r < 0.44 ? 'late' : 'typical';
  return {
    pattern,
    // Multiplier on the standard velocity curve
    rate: pattern === 'early' ? 1.15 + rng() * 0.25
        : pattern === 'late'  ? 0.72 + rng() * 0.2
        : 0.9 + rng() * 0.22,
    // Late developers keep growing after the others have stopped
    tail: pattern === 'late' ? 2.5 + rng() * 1.5 : pattern === 'early' ? 0 : 0.8 + rng(),
  };
}


/* Age a player on by a number of years: height, and the physical
   attributes that follow from getting bigger and stronger.           */
function agePlayer(rng, player, years) {
  const changes = { heightBefore: player.heightCm, declined: [] };
  const g = player.hidden && player.hidden.growth ? player.hidden.growth : { rate: 1, tail: 1, pattern: 'typical' };
  const ageBefore = player.age ?? 12;

  for (let y = 0; y < years; y++) {
    const age = player.age ?? 12;
    let vel = heightVelocity(age) * g.rate;
    // Late developers get a little extra once the others have stopped
    if (age >= 15) vel += g.tail * 0.35;
    player.heightCm = Math.round(player.heightCm + vel + (rng() - 0.5) * 1.2);
    player.age = age + 1;
  }
  changes.heightAfter = player.heightCm;
  changes.grew = changes.heightAfter - changes.heightBefore;

  // Potential opens up as she matures — a 16-year-old has ceilings a
  // 12-year-old did not. The ceilings open BEFORE the growth below is applied:
  // the bumps clamp to the ceiling, and against the old one a girl already at
  // her speed ceiling gained nothing from a 10 cm spurt. (Nothing between here
  // and the old position drew random numbers, so the sequence is unchanged.)
  //
  // Scaled per year, since this now runs on every birthday: about one point of
  // headroom a year (it was 1–3 every two years) and a 26% chance a year of an
  // understanding ceiling rising (45% over two years, as before).
  //
  // THE SENIOR YEARS. Ceilings stop opening at PEAK_END (27), except vision
  // and feed, the reading of the game, which keep opening to CRAFT_END (32).
  //
  // How much a ceiling opens tapers with age (headroomForYear): about a point a
  // year to 17, so 12 to 18 opens about what the old three graduations did,
  // then less each year to PEAK_END.
  const h = player.hidden;
  if (h && years > 0) {
    for (const k of Object.keys(h.potential.byAttr)) {
      const draw = rng();
      const craft = CRAFT_ATTRS.includes(k);
      let open = 0;
      for (let a = ageBefore + 1; a <= player.age; a++) open += headroomForYear(a, craft);
      const headroom = Math.round(open * (0.5 + draw));
      h.potential.byAttr[k] = Math.min(20, h.potential.byAttr[k] + headroom);
    }
    const capChance = 1 - Math.pow(1 - 0.26, years);
    for (const k of UNDERSTANDING_KEYS) {
      if (h.tierCap[k] < 3 && rng() < capChance) h.tierCap[k] += 1;
    }
  }

  // Growing brings strength and reach, but a growth spurt costs coordination.
  // A spurt is 4.5 cm a year or more (it was 9 cm over the two-year jump).
  const spurt = years > 0 && changes.grew >= 4.5 * years;
  /* Growing always counts: a gain from getting bigger lifts that attribute's
     ceiling with it if it has to (never past 20). Losses from a spurt clamp
     as before. */
  const bump = (key, amount) => {
    const target = Math.round(player.attr[key] + amount);
    if (h && amount > 0 && target > h.potential.byAttr[key]) {
      h.potential.byAttr[key] = Math.min(20, target);
    }
    const cap = h ? h.potential.byAttr[key] : 20;
    player.attr[key] = clamp(target, 1, Math.max(cap, player.attr[key]));
  };
  const physicalGain = Math.round(changes.grew * 0.28);
  bump('speed', physicalGain);
  bump('stamina', physicalGain);
  bump('rebounding', Math.round(changes.grew * 0.20));
  bump('holding', Math.round(changes.grew * 0.16));
  if (spurt) {
    // Temporarily clumsy: a real effect in a fast-growing teenager
    bump('accuracy', -1);
    bump('driving', -1);
    changes.spurt = true;
  }

  /* Slow physical decline after 28: each birthday from 29, each physical
     attribute has a rising chance of dropping a point, and its ceiling comes
     down with it so the work cannot simply win it back. */
  for (let a = Math.max(ageBefore + 1, DECLINE_FROM); a <= player.age; a++) {
    const chance = Math.min(0.8, 0.15 + (a - DECLINE_FROM) * 0.1);
    for (const k of PHYSICAL_ATTRS) {
      if (player.attr[k] === undefined || rng() >= chance) continue;
      player.attr[k] = Math.max(1, player.attr[k] - 1);
      if (h) h.potential.byAttr[k] = Math.max(player.attr[k], h.potential.byAttr[k] - 1);
      changes.declined.push(k);
    }
  }

  return changes;
}

/* Mean ceiling opening for the birthday that makes her `age`. */
function headroomForYear(age, craft) {
  if (age <= 17) return 1.0;
  if (age <= 21) return craft ? 0.5 : 0.35;
  if (age <= PEAK_END) return craft ? 0.3 : 0.1;
  if (craft && age <= CRAFT_END) return 0.25;
  return 0;
}

const PEAK_END = 27;      // physical and most skill ceilings stop opening
const CRAFT_END = 32;     // vision and feed keep opening until here
const DECLINE_FROM = 29;  // physical decline starts on her 29th birthday
const CRAFT_ATTRS = ['vision', 'feed'];
const PHYSICAL_ATTRS = ['speed', 'stamina', 'driving', 'rebounding'];

/* Retirement: from 30, a senior's chance of calling it a day at the end of a
   year rises by 15% a year, to at most 80%. */
const RETIRE_FROM = 30;
function retireChance(age) {
  return age < RETIRE_FROM ? 0 : Math.min(0.8, (age - RETIRE_FROM + 1) * 0.15);
}


/* ============================================================
   AGE BANDS, TIERS AND DIVISIONS

   Three seasons make a year at each age band. After the third the
   cohort graduates: U13 -> U15 -> U17 -> Seniors, and the club is
   rebranded with them. The manager travels with the cohort, so
   Trafford Juniors eventually become Trafford Seniors.
   ============================================================ */

/* Each band is open to two years of age: U13 to girls of 11 and 12, and so
   on. Ages run on real time (SEASONS_PER_YEAR seasons a year), and each girl
   has her own birthday, so a squad holds girls up to two years apart.
   `startAge` is the youngest age in the band, `maxAge` the oldest. */
const AGE_BANDS = [
  { tier: 1, key: 'U13', label: 'U13', suffix: 'Juniors', startAge: 11, maxAge: 12,
    note: 'Junior league, for girls of 11 and 12.' },
  { tier: 2, key: 'U15', label: 'U15', suffix: 'U15s', startAge: 13, maxAge: 14,
    note: 'Faster and stronger, and the gap between good and weak teams grows.' },
  { tier: 3, key: 'U17', label: 'U17', suffix: 'U17s', startAge: 15, maxAge: 16,
    note: 'The National Performance League. Serious netball.' },
  { tier: 4, key: 'SENIOR', label: 'Senior', suffix: 'Seniors', startAge: 17, maxAge: 99,
    note: 'Adult netball, in many leagues, one above another. The Super League is the top.' },
];


/* TIME. A season is a tournament, and there are three a year. Girls get a
   year older on their own birthday, at the end of one of the year's three
   seasons (birthTermOf). The squad moves up a band when enough of the first
   team will be too old for it next year (graduationDue), which with two
   school years in a squad is every two years from U15 on. It used to be a
   fixed three seasons a band with two years of ageing at once, stopping at
   18. SEASONS_PER_BAND and YEARS_PER_GRADUATION remain for old saves and
   the season-review wording: the first band still lasts three seasons. */
const SEASONS_PER_YEAR = 3;
const SEASONS_PER_BAND = 3;
const YEARS_PER_GRADUATION = 2;

/* The squad moves up when at least this share of the first team would be
   over age next year: the older school year ageing out. */
const GRADUATE_SHARE = 1 / 3;

function bandForTier(tier) {
  return AGE_BANDS.find((b) => b.tier === tier) || AGE_BANDS[0];
}

/* The band a league is playing in. Kept for callers that only know the
   season: it reads the league's tier when it is given one. */
function bandForSeason(seasonNo, league = null) {
  if (league && league.tier) return bandForTier(league.tier);
  const idx = Math.min(AGE_BANDS.length - 1, Math.floor((seasonNo - 1) / SEASONS_PER_BAND));
  return AGE_BANDS[idx];
}

/* 0, 1 or 2: which of the year's three seasons this is. */
function seasonOfYear(seasonNo) {
  return ((seasonNo - 1) % SEASONS_PER_YEAR + SEASONS_PER_YEAR) % SEASONS_PER_YEAR;
}

function isYearEnd(seasonNo) {
  return seasonOfYear(seasonNo) === SEASONS_PER_YEAR - 1;
}

/* Which season's end she has her birthday at: 0, 1 or 2. Worked out from
   her id, so it is the same on every load and draws no random numbers. */
function birthTermOf(player) {
  if (player.birthTerm === undefined) {
    player.birthTerm = Math.min(SEASONS_PER_YEAR - 1, Math.floor(traitHash(player.id, 'birthday') * SEASONS_PER_YEAR));
  }
  return player.birthTerm;
}

/* Set a newly made girl (made at 12) to an age. Younger means shorter, by
   the growth she has not had yet; older runs agePlayer. */
function setAge(rng, player, age) {
  const now = player.age ?? 12;
  if (age > now) { agePlayer(rng, player, age - now); return; }
  if (age < now) {
    const g = player.hidden && player.hidden.growth ? player.hidden.growth : { rate: 1 };
    for (let a = now - 1; a >= age; a--) player.heightCm = Math.round(player.heightCm - heightVelocity(a) * g.rate);
    player.age = age;
  }
}

/* An age for a girl joining a side in this band. Juniors: either of the
   band's two years, from her id (no random draw). Seniors: 17 to 30. */
function bandAgeFor(player, tier) {
  const b = bandForTier(tier);
  const h = traitHash(player.id, 'band-age');
  if (b.key === 'SENIOR') return 17 + Math.floor(h * 14);
  return h < 0.5 ? b.startAge : b.maxAge;
}

/* An age like the squad's: a team-mate's, so a replacement fits in. */
function ageLikeSquad(player, players, tier) {
  if (!players.length) return bandAgeFor(player, tier);
  const mate = players[Math.floor(traitHash(player.id, 'mate') * players.length)];
  return mate.age ?? bandAgeFor(player, tier);
}

function overAgeShare(players, band, extraYear = () => 0) {
  if (!players.length || band.key === 'SENIOR') return 0;
  const over = players.filter((p) => (p.age ?? 12) + extraYear(p) > band.maxAge).length;
  return over / players.length;
}

/* Will the squad move up at the end of this season? Only at a year's end,
   below seniors, when enough of the first team will be over age. `afterBirthdays`
   says whether this season's birthdays have already happened. */
function graduationDue(league, afterBirthdays = false) {
  if (!isYearEnd(league.seasonNo) || league.tier >= 4) return false;
  const you = playerClub(league);
  if (!you) return false;
  const term = seasonOfYear(league.seasonNo);
  const extra = afterBirthdays ? () => 0 : (p) => (birthTermOf(p) === term ? 1 : 0);
  return overAgeShare(you.team.players, bandForTier(league.tier), extra) >= GRADUATE_SHARE;
}

/* The old signature, for anything that only knows the season number. */
function isGraduationSeason(seasonNo, league = null) {
  if (league) return graduationDue(league);
  return seasonNo % SEASONS_PER_BAND === 0
      && Math.floor(seasonNo / SEASONS_PER_BAND) < AGE_BANDS.length;
}

/* Every girl a club holds, wherever she is: first team, development group,
   a year out, or coming up from the younger team. */
function everyGirlOf(club) {
  return [
    ...club.team.players,
    ...(club.development || []),
    ...(club.steppedAway || []).map((r) => r.player),
    ...(club.comingUp || []).map((c) => c.player),
  ].filter(Boolean);
}


/* Division names change with the tier, following the uploaded structure. */
function divisionName(tier, div) {
  const band = AGE_BANDS.find((b) => b.tier === tier) || AGE_BANDS[0];
  if (tier === 3) return div === 'D1' ? 'NPL Premier' : 'NPL Championship';
  if (tier === 4) {
    if (div === 'NSL') return 'Super League';
    return div === 'D1' ? 'Regional Division 1' : 'Regional Division 2';
  }
  return `${band.label} Division ${div === 'D1' ? '1' : '2'}`;
}


/* Promotion and relegation within an age band (the uploaded
   standard_season_rules).                                          */
function applyStandardMovement(div, position) {
  if (div === 'D2' && position <= 2) return { action: 'PROMOTE', div: 'D1' };
  if (div === 'D1' && position >= 7) return { action: 'RELEGATE', div: 'D2' };
  return { action: 'RETAIN', div };
}


/* Where a club lands when the cohort graduates (placement_matrix). */
function applyGraduation(tier, div, position) {
  if (tier === 1) {
    if (div === 'D1') return { tier: 2, div: position <= 2 ? 'D1' : 'D2' };
    return { tier: 2, div: 'D2' };
  }
  if (tier === 2) {
    if (div === 'D1') return { tier: 3, div: position <= 2 ? 'D1' : 'D2' };
    return { tier: 3, div: 'D2' };
  }
  if (tier === 3) {
    if (div === 'D1') return { tier: 4, div: position <= 2 ? 'D1' : 'D2' };
    return { tier: 4, div: 'D2' };
  }
  return { tier, div };
}


/* The senior pyramid, which runs on for as long as she wants to play. */
function applySeniorMovement(div, position) {
  if (div === 'D2' && position === 1) return { action: 'PROMOTE', div: 'D1' };
  if (div === 'D1' && position === 1) return { action: 'PROMOTE', div: 'NSL' };
  if (div === 'D1' && position >= 9) return { action: 'RELEGATE', div: 'D2' };
  if (div === 'NSL' && position >= 8) return { action: 'RELEGATE', div: 'D1' };
  return { action: 'RETAIN', div };
}


/* ============================================================
   SEASON

   Eight clubs, each playing the others home and away: 14 matches.
   Opposition coaches develop their players too, a little slower.
   ============================================================ */

const CLUB_NAMES = [
  'Trafford Juniors', 'Marple Meadows', 'Hazelford Hawks', 'Didsbury Darts',
  'Alderley Arrows', 'Bramhall Blues', 'Cheadle Comets', 'Poynton Pumas',
];

const CLUB_COLOURS = ['#E2483D', '#2F6FA8', '#4E9B6A', '#C08A3E',
                      '#7B5EA7', '#C4566F', '#3E8FC4', '#8A9B3E'];


/* Club strength is fixed per club rather than random, so the choice of
   who to manage is a real difficulty setting. Trafford Juniors sit at
   the bottom: the hardest job and the most room to improve.           */
/* The starting ladder. Compressed deliberately: picking the bottom club
   should be the hardest job in the division, not an unwinnable one. A
   well-run Trafford can climb; a badly-run Poynton can fall. */
const CLUB_STRENGTH = [9.0, 9.5, 10.0, 10.4, 10.8, 11.2, 11.6, 12.1];


const CLUB_BLURB = [
  'Bottom of the division and short on confidence. Plenty to work with, if you are patient.',
  'A young side that competes without quite winning. Room to grow.',
  'Solidly mid-table. Neither the best nor the worst of them.',
  'Well drilled, if a little predictable. A steady job.',
  'A good side with a couple of real talents in it.',
  'Strong and organised. Expectations come with the badge.',
  'One of the best in the division. The pressure is on from week one.',
  'Champions in waiting. Anything less will be a disappointment.',
];


function makeLeague(seed, playerClubIndex = 0) {
  const rng = mulberry32(seed);
  const clubs = CLUB_NAMES.map((name, i) => ({
    id: `club-${i}`,
    name,
    colour: CLUB_COLOURS[i],
    isPlayer: i === playerClubIndex,
    strength: CLUB_STRENGTH[i],
    team: null,
    avail: {},
    dev: {},
    record: { p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 },
  }));
  assignClubTactics(rng, clubs);
  for (const c of clubs) {
    c.team = makeTeam(Math.floor(rng() * 1e9), c.name, c.strength, c.colour);
    c.morale = {};
    for (const p of c.team.players) {
      setAge(rng, p, bandAgeFor(p, 1));   // 11 or 12; draws nothing
      c.avail[p.id] = newAvailability();
      c.dev[p.id] = newDevelopment(p);
      c.morale[p.id] = newMorale();
    }
  }

  return {
    clubs,
    fixtures: buildFixtures(clubs.map((c) => c.id)),
    week: 1,
    seasonNo: 1,
    bandSeason: 1,       // seasons played in the current age band
    tier: 1,
    division: 'D2',      // everyone starts in the lower junior division
    results: [],
    awards: null,
    history: [],
    // Per-season coaching record; a summary is folded into history at rollover.
    coaching: { matches: [], months: [] },
    weekLifecycle: null,
  };
}


/* Round robin, home and away. Rebuilt at the start of every season. */
function buildFixtures(ids) {
  const n = ids.length;
  const rounds = [];
  const rot = ids.slice(1);
  for (let r = 0; r < n - 1; r++) {
    const pairs = [];
    const order = [ids[0], ...rot];
    for (let i = 0; i < n / 2; i++) {
      pairs.push({ home: order[i], away: order[n - 1 - i] });
    }
    rounds.push(pairs);
    rot.unshift(rot.pop());
  }
  const secondHalf = rounds.map((rd) => rd.map((f) => ({ home: f.away, away: f.home })));
  return [...rounds, ...secondHalf].map((pairs, week) => ({ week: week + 1, pairs }));
}


function clubById(league, id) { return league.clubs.find((c) => c.id === id); }


/* The club the manager is running. Never assume club-0: she chooses. */
function playerClub(league) { return league.clubs.find((c) => c.isPlayer); }

function playerClubId(league) { const c = playerClub(league); return c ? c.id : null; }


function playerFixture(league) {
  const wk = league.fixtures.find((f) => f.week === league.week);
  if (!wk) return null;
  const me = playerClubId(league);
  return wk.pairs.find((p) => p.home === me || p.away === me);
}


// The seven an AI coach would use for a quick-sim fixture. Availability is
// prepared for the whole league before any fixture is played, so this selection
// is shared by both the score model and the season-stat model.
function aiMatchPlayers(club) {
  const fit = club.team.players.filter((p) => isAvailable(club.avail[p.id]));
  const pool = fit.length >= POS_ORDER.length ? fit : club.team.players;
  return [...pool].sort((a, b) => {
    const sa = Object.values(a.attr).reduce((x, y) => x + y, 0);
    const sb = Object.values(b.attr).reduce((x, y) => x + y, 0);
    return sb - sa;
  }).slice(0, POS_ORDER.length);
}


/* THE MATCH ENGINE FOR AI-v-AI FIXTURES.

   Registered from outside rather than imported, because this file must stay
   concatenable with content.js and match.js (tools/bundle.mjs) and the
   emulation engine is neither. `engine.js` registers `playAIMatch` from
   `emulate-match.js` on load, so the game always has it. Anything that loads
   career.js on its own — the concat tests — gets the old quick formula below,
   unchanged, and every existing pinned result still holds. */
let AI_MATCH_ENGINE = null;
function registerMatchEngine(engine) {
  AI_MATCH_ENGINE = engine && typeof engine.playAIMatch === 'function' ? engine.playAIMatch : null;
}


/* What a match does to the girls who played it, for an AI club. The same
   consequences the manager's players have always had in processMatchEnd —
   match experience in the bib she wore, the condition it costs, and a
   suspension for persistent infringing — and nothing that needs a manager:
   no briefs, no news. Before this, an AI girl's only development was a
   training session that landed 62% of the time, and she never tired, never
   learned from a match and was never suspended. */
function processAIMatchEnd(rng, match, club, isHome, opts = {}) {
  const side = isHome ? 'home' : 'away';
  const conditionBefore = Object.fromEntries(club.team.players
    .map((p) => [p.id, club.avail && club.avail[p.id] ? club.avail[p.id].condition : 100]));
  for (const p of club.team.players) {
    const part = participantFor(match, p.id, isHome);
    if (!part || !part.quarters) continue;
    if (club.dev && club.dev[p.id]) {
      applyMatchExperienceByBib(rng, p, club.dev[p.id], part.quarters, part.positions, p.pos,
        matchLesson(match, p, part, isHome));
    }
    const av = club.avail && club.avail[p.id];
    if (av) av.condition = Math.max(15, av.condition - part.quarters * conditionCost(p, part.positions));
  }
  /* Briefs teach AI girls too, by the manager's rule (development plan G16):
     the match gives every AI side a brief for each bib (aiBriefsFor). */
  if (club.dev) applyInstructionLearning(rng, match, club, conditionBefore, side);
  /* How the week felt, by the same rule as the manager's girls: court time,
     position, results, and whether a good player was left out. Only when the
     game runs squads, because only then does it lead anywhere (a girl
     unhappy enough may leave for another club at a window). */
  if (opts.morale) {
    const ranked = [...club.team.players].sort((a, b) =>
      Object.values(b.attr).reduce((x, y) => x + y, 0) - Object.values(a.attr).reduce((x, y) => x + y, 0));
    const us = match.score[side];
    const them = match.score[isHome ? 'away' : 'home'];
    const result = us > them ? 'win' : us < them ? 'loss' : 'draw';
    if (!club.morale) club.morale = {};
    for (const p of club.team.players) {
      const av = club.avail && club.avail[p.id];
      if (!av) continue;
      const part = participantFor(match, p.id, isHome);
      const spread = part ? part.positions : {};
      const mainPos = Object.keys(spread).sort((a, b) => spread[b] - spread[a])[0] || null;
      const mor = club.morale[p.id] || (club.morale[p.id] = newMorale());
      updateMorale(p, mor, club.dev[p.id], {
        quartersPlayed: part ? part.quarters : 0,
        quartersAvailable: isAvailable(av) ? 4 : 0,
        playedPos: mainPos, result,
        mate: (() => { const ms = mateStatus(club, p); return ms ? (ms.together ? 'together' : 'apart') : null; })(),
        rank: ranked.findIndex((x) => x.id === p.id) + 1,
        form: part && part.quarters && mainPos ? performanceScore(p, part.stats, part.quarters, mainPos) : undefined,
      });
    }
  }
  for (const [pid, count] of Object.entries((match.infringements && match.infringements[side]) || {})) {
    if (count < 6) continue;
    const av = club.avail && club.avail[pid];
    if (!av || av.status !== 'fit') continue;
    if (rng() < 0.45) { av.status = 'out'; av.reason = 'suspended'; av.matchesOut = 1; }
  }
}


// Quick simulation for matches not involving the player's club. Used only
// when no match engine has been registered (see registerMatchEngine).
function simulateAI(rng, homeClub, awayClub) {
  const rate = (c) => {
    const best = aiMatchPlayers(c);
    const skill = best.reduce((sum, p) => sum + Object.values(p.attr).reduce((x, y) => x + y, 0) / 12, 0) / best.length;
    const understanding = best.reduce((sum, p) => sum + Object.values(p.understanding).reduce((x, y) => x + y, 0) / 6, 0) / best.length;
    return skill + understanding * 1.6;
  };
  const hr = rate(homeClub) * 1.02;  // slight home advantage (about half a goal)
  const ar = rate(awayClub);
  const scale = 2.1;
  const hs = Math.max(0, Math.round(hr * scale + (rng() - 0.5) * 16));
  const as = Math.max(0, Math.round(ar * scale + (rng() - 0.5) * 16));
  return { home: hs, away: as };
}


/* ============================================================
   THE COACHING RECORD

   The game already tracks how every player develops. It tracked nothing
   about the manager, which is odd for a game whose whole point is that she
   gets better at netball.

   The hard part is what to measure. League position is a bad proxy: get
   promoted and you face better sides, so finishing 8th in a strong division
   can be better coaching than winning a weak one. Goals conceded has the same
   flaw, and gets worse at every graduation as the opposition ages up.

   So the headline number is MARGIN AGAINST EXPECTATION. Before each match we
   work out what an average coach would do against this opponent, given the
   two clubs' standing. Beating that is good coaching whatever the scoreline.
   Losing 30-38 to the runaway leaders is a better afternoon than beating the
   bottom club by two, and the number says so.
   ============================================================ */

/* What should this fixture look like for an average coach? Returns the goal
   difference we would expect, positive meaning we are favoured.

   Deliberately based on SQUAD STRENGTH, not on league form. An earlier version
   used each club's goal difference so far, which was self-reinforcing: lose a
   few, and the expectation for every later fixture collapses to -13 or worse,
   so merely losing narrowly scores well and the measure ends up rewarding
   being bad. A side once awarded Coach of the Month having won none of four.
   Squad strength is a fixed yardstick within a season and cannot be gamed by
   losing. */
function expectedMargin(league, ourId, theirId, atHome) {
  const us = clubById(league, ourId);
  const them = clubById(league, theirId);
  if (!us || !them) return 0;

  // Mean of the best seven, which is roughly who takes the court.
  const strength = (c) => {
    const squad = c.team.players
      .map((pl) => Object.values(pl.attr).reduce((a, b) => a + b, 0) / 12)
      .sort((a, b) => b - a)
      .slice(0, 7);
    return squad.reduce((a, b) => a + b, 0) / squad.length;
  };

  /* What an AVERAGE coach gets from these two squads: an AI coach's
     selection, rotation and drilled plays on both sides, which is the league's
     norm. Refitted on 3,937 AI-coached fixtures played by the match engine,
     across eight leagues and three age bands: 5.3 goals of margin per point of
     squad strength, and 0.5 for playing at home (home advantage was cut from
     1.5 goals to 0.5 in Dec 2026: it should not be major in netball). This
     measure of strength explains 85% of the variation in margins; a
     position-aware one did no better.

     It was 2.2, fitted to an older engine. Against the current one that
     under-predicted every mismatch by more than half, so a strong squad
     beating a weak one by the expected 16 was scored as 9 goals of good
     coaching, and a weak squad was blamed for losing by what anyone would.

     6.5 since the pass-chain engine went live (12 Dec 2026). On the same 672
     fresh-league fixtures it gives 5.74 goals a point where the classic
     engine gave 4.68, so the 5.3 fitted across all three age bands was
     scaled by the same 1.23. Strength also explains more of the margin now
     (r² 0.66, was 0.53): the better squad wins more reliably. */
  return (strength(us) - strength(them)) * 6.5 + (atHome ? 0.5 : -0.5);
}


/* Log one match into the season's coaching record. */
function recordCoaching(league, ourId, theirId, ourScore, theirScore, atHome) {
  const you = clubById(league, ourId);
  if (!you || !you.isPlayer) return null;
  league.coaching = league.coaching || { matches: [], months: [] };

  const expected = expectedMargin(league, ourId, theirId, atHome);
  const actual = ourScore - theirScore;
  const entry = {
    week: league.week,
    opponent: clubById(league, theirId)?.name || '',
    gf: ourScore, ga: theirScore,
    expected: Math.round(expected * 10) / 10,
    actual,
    over: Math.round((actual - expected) * 10) / 10,
  };
  league.coaching.matches.push(entry);
  return entry;
}


/* Coach of the Month. The season runs in blocks of MONTH_LENGTH fixtures.
   Awarded on performance against expectation across the block, so that
   holding a strong side to a narrow defeat can win it and thrashing the
   bottom club need not. Returns the award if a block just closed. */
const MONTH_LENGTH = 4;


function coachOfTheMonth(league) {
  const c = league.coaching;
  if (!c || !c.matches.length) return null;
  const played = c.matches.length;
  if (played % MONTH_LENGTH !== 0) return null;

  const monthNo = played / MONTH_LENGTH;
  if (c.months.some((mm) => mm.monthNo === monthNo)) return null;

  const block = c.matches.slice(-MONTH_LENGTH);
  const over = block.reduce((a, b) => a + b.over, 0) / block.length;
  const won = block.filter((b) => b.actual > 0).length;

  // The bar is "clearly better than expected", but a month with nothing to
  // show for it does not win an award however flattering the expectation was.
  const earned = over >= 2.5 && won >= 1;
  const award = {
    monthNo, over: Math.round(over * 10) / 10, won, played: block.length, earned,
    seasonNo: league.seasonNo,
  };
  c.months.push(award);
  return award;
}


/* The season summary that survives into the permanent record. */
function coachingSummary(league, position, action) {
  const c = league.coaching || { matches: [], months: [] };
  const n = c.matches.length || 1;
  const over = c.matches.reduce((a, b) => a + b.over, 0) / n;
  const gf = c.matches.reduce((a, b) => a + b.gf, 0);
  const ga = c.matches.reduce((a, b) => a + b.ga, 0);
  return {
    played: c.matches.length,
    won: c.matches.filter((m) => m.actual > 0).length,
    drawn: c.matches.filter((m) => m.actual === 0).length,
    lost: c.matches.filter((m) => m.actual < 0).length,
    gf, ga,
    avgFor: Math.round((gf / n) * 10) / 10,
    avgAgainst: Math.round((ga / n) * 10) / 10,
    overExpectation: Math.round(over * 10) / 10,
    monthsWon: c.months.filter((mm) => mm.earned).length,
    position, action,
  };
}


function recordResult(league, homeId, awayId, score) {
  const h = clubById(league, homeId), a = clubById(league, awayId);
  // Coaching is logged BEFORE the table is updated, or this match would be
  // folded into the expectation it is being judged against.
  if (h && h.isPlayer) recordCoaching(league, homeId, awayId, score.home, score.away, true);
  else if (a && a.isPlayer) recordCoaching(league, awayId, homeId, score.away, score.home, false);
  h.record.p++; a.record.p++;
  h.record.gf += score.home; h.record.ga += score.away;
  a.record.gf += score.away; a.record.ga += score.home;
  if (score.home > score.away) { h.record.w++; a.record.l++; h.record.pts += 3; }
  else if (score.home < score.away) { a.record.w++; h.record.l++; a.record.pts += 3; }
  else { h.record.d++; a.record.d++; h.record.pts++; a.record.pts++; }
  league.results.push({ week: league.week, homeId, awayId, score });
}


function leagueTable(league) {
  return [...league.clubs].sort((x, y) =>
    y.record.pts - x.record.pts ||
    (y.record.gf - y.record.ga) - (x.record.gf - x.record.ga) ||
    y.record.gf - x.record.gf ||
    x.name.localeCompare(y.name));
}


/* HER OWN CHOICE. A girl the coach has not given extra work picks some for
   herself, so nobody does nothing: a session for one of the key skills of
   the position she thinks of as hers, the weakest one she still has room to
   improve. Something other than the week's squad session when she can, and
   never the fitness session (nobody volunteers to be tired on match day).
   No randomness, so the Training tab can show her choice before the week
   runs and it is the one she makes. */
function ownFocusFor(player, teamSession = null) {
  const pos = preferredPos(player);
  const keys = POS_KEY_ATTRS[pos] || [];
  const h = player.hidden;
  const room = (k) => (!h || player.attr[k] < (h.potential.byAttr[k] ?? 20) ? 1 : 0);
  const order = [...keys].sort((a, b) => (room(b) - room(a)) || (player.attr[a] - player.attr[b]));
  const fits = (k) => {
    const t = TRAINING[k];
    return !!t.skills && !t.condCost && (!t.appliesTo || t.appliesTo.includes(pos));
  };
  for (const avoidSquad of [true, false]) {
    for (const attr of order) {
      let best = null, bestW = 0;
      for (const k of TRAINING_KEYS) {
        if (!fits(k) || (avoidSquad && k === teamSession)) continue;
        const w = TRAINING[k].skills[attr] || 0;
        if (w > bestW) { best = k; bestW = w; }
      }
      if (best) return best;
    }
  }
  return TRAINING_KEYS.find(fits) || null;
}

/* AI clubs train on the same rules as the manager's squad (development plan
   G16): every girl who can train gets the week's squad session and an
   individual focus of her own. It used to be one random session that landed
   for 62% of girls, with no focus, so AI girls developed at well under half
   the manager's rate. The coach still picks the squad session at random from
   the sessions that teach something (skills or understanding); the focus goes
   on the weakest key attribute of the bib she thinks of as hers.
   Condition recovery belongs to availability preparation and must not happen
   a second time here. */
const AI_SESSIONS = TRAINING_KEYS.filter((k) => TRAINING[k].skills || TRAINING[k].understanding);

function aiFocusFor(player) {
  const keys = POS_KEY_ATTRS[preferredPos(player)] || [];
  const h = player.hidden;
  const open = keys.filter((k) => !h || player.attr[k] < (h.potential.byAttr[k] ?? 20));
  const weakest = (open.length ? open : keys)
    .reduce((a, b) => (player.attr[b] < player.attr[a] ? b : a), keys[0]);
  let best = null, bestW = 0;
  for (const k of TRAINING_KEYS) {
    const t = TRAINING[k];
    if (!t.skills || !t.skills[weakest]) continue;
    if (t.appliesTo && !t.appliesTo.includes(preferredPos(player))) continue;
    if (t.skills[weakest] > bestW) { best = k; bestW = t.skills[weakest]; }
  }
  return best;
}

/* An AI coach's week, at her standard (coachQuality). The squad session is
   picked at random and some weeks doesn't happen at all. Each girl's own
   focus is aimed at her weakest key skill when the coach is paying
   attention, and at something that suits her position otherwise. And some
   girls get overlooked: the quiet ones, the same ones most weeks, more often
   at a careless club. */
function aiTrain(rng, club) {
  const q = coachQuality(club.team);
  /* No squad session in a week she gave to the plan or the playbook. */
  const elsewhere = club.aiWeek && club.aiWeek.slot && club.aiWeek.slot !== 'session';
  const session = elsewhere || rng() < (1 - q) * 0.25 ? null : AI_SESSIONS[Math.floor(rng() * AI_SESSIONS.length)];
  for (const p of club.team.players) {
    const dev = club.dev[p.id];
    const av = club.avail[p.id];
    if (!canTrain(av)) continue;
    const overlooked = (1 - q) * (0.2 + 0.8 * traitHash(p.id, 'overlooked'));
    let focus = null;
    if (rng() >= overlooked) {
      if (rng() < q) focus = aiFocusFor(p);
      else {
        const suits = AI_SESSIONS.filter((k) => !TRAINING[k].appliesTo || TRAINING[k].appliesTo.includes(p.pos));
        focus = suits[Math.floor(rng() * suits.length)];
      }
    }
    trainPlayer(rng, p, dev, av, session, focus, null,
      club.morale && club.morale[p.id] ? club.morale[p.id].value : null);
  }
}



/* ============================================================
   WEEKLY LIFECYCLE

   The interactive match splits a week into two phases, but the league-wide
   ordering is fixed:
     prepare: availability for every club, then training for every club;
     complete: every fixture, every stat update, served absences, then the
               managed side's post-match consequences and the week increment.
   These are the only application-level entry points for weekly progression.
   ============================================================ */

function availabilityAtFixture(league) {
  return Object.fromEntries(league.clubs.map((club) => [
    club.id,
    Object.fromEntries(club.team.players.map((p) => [p.id, isAvailable(club.avail[p.id])])),
  ]));
}


function storeTrainingResults(club, player, results) {
  const dev = club.dev[player.id];
  if (!dev) return;
  for (const result of results) {
    dev.log.push(result);
    if (result.kind === 'skill' || result.kind === 'tier') {
      dev.improvements = (dev.improvements || 0) + 1;
      dev.seasonImprovements = (dev.seasonImprovements || 0) + 1;
    }
  }
  if (dev.log.length > 40) dev.log = dev.log.slice(-40);
}


function prepareWeeklyLifecycle(rng, league, options = {}) {
  const existing = league.weekLifecycle;
  if (existing
      && existing.seasonNo === league.seasonNo
      && existing.week === league.week
      && existing.prepared) {
    return {
      alreadyPrepared: true,
      news: [...(existing.preparationNews || [])],
      availabilityAtFixture: existing.availabilityAtFixture || {},
    };
  }

  const you = playerClub(league);
  if (!you) throw new Error('Cannot prepare a week without a managed club.');

  // 0. AI coaches' registration windows: their taster sessions and swaps.
  // Only when the game runs squads, so a league without them is untouched.
  if (league.squads) {
    settleTaster(league);
    for (const club of league.clubs) if (!club.isPlayer) aiSquadWindow(league, club);
  }
  // 0b. AI coaches drill their plans (a side on a bad run may change one) and
  // work on their playbooks.
  for (const club of league.clubs) {
    if (club.isPlayer) continue;
    const slot = aiWeekSlot(rng, league, club);
    aiPlanWeek(rng, league, club, slot);
    aiPlaybookWeek(rng, league, club, slot);
  }

  // 1. Availability is decided for every club before anybody trains. This
  // includes the managed opponent, which used to be skipped accidentally.
  const eventsByClub = {};
  for (const club of league.clubs) {
    eventsByClub[club.id] = prepareClubAvailability(
      rng, club.team.players, club.avail, league.week, club.dev,
    );
  }
  /* The development group's availability, quietly: knocks and holidays stop
     a girl training, but they are not first-team news. */
  for (const club of league.clubs) {
    if (club.development && club.development.length && (club.isPlayer || league.squads)) {
      prepareClubAvailability(rng, club.development, club.avail, league.week, club.dev);
    }
  }

  // 2. The managed session. Players away or carrying a knock do not train;
  // suspended players may train but remain unavailable for the fixture.
  const news = (eventsByClub[you.id] || []).map((event) => ({
    kind: event.kind,
    text: event.text,
  }));
  const individual = options.individual || {};
  /* A school visit takes the place of the team session: the squad does not
     train together this week, but the club is remembered. */
  const schoolWeek = options.teamSession === 'school_visit';
  const planWeek = options.teamSession === 'plan_drill';
  if (schoolWeek) news.push(schoolVisit(league, you));
  const squadSession = schoolWeek || planWeek ? null : (options.teamSession || null);
  /* How many weeks running the squad has done this same session, for the
     girls who get bored of it and the ones who like routine. */
  const runKey = schoolWeek ? 'school_visit' : planWeek ? 'plan_drill'
    : options.tacticDrill ? `tactic:${options.tacticDrill}` : (options.teamSession || null);
  const sessionRun = noteSessionRun(you, league, runKey);
  const sessionEntries = [];
  const missedSession = [];
  for (const player of you.team.players) {
    if (!canTrain(you.avail[player.id])) { missedSession.push(player); continue; }
    const track = {};
    const results = trainPlayer(
      rng,
      player,
      you.dev[player.id],
      you.avail[player.id],
      squadSession,
      individual[player.id] || ownFocusFor(player, squadSession),
      track,
      you.morale && you.morale[player.id] ? you.morale[player.id].value : null,
      squadSession ? sessionAppetite(player, sessionRun) : 1,
      relationsTraining(you, player),
    );
    news.push(...results);
    storeTrainingResults(you, player, results);
    sessionEntries.push({ player, track, results });
  }
  /* THE TEAM PLAN. Drilling it is a squad session of its own now (it was a
     free tickbox, worth more than most sessions and costing nothing). The
     plan drilled is the one on the Line-up tab when training runs. */
  if (!you.familiarity) you.familiarity = newFamiliarity();
  let planDrill = null;
  if (planWeek && options.tactics) {
    const before = Math.round(familiarityOf(you.familiarity, options.tactics));
    drillTactic(you.familiarity, options.tactics, PLAN_DRILL_AMOUNT + rng() * 4);
    const after = Math.round(familiarityOf(you.familiarity, options.tactics));
    planDrill = { plan: options.tactics, before, after };
    news.push({
      kind: 'tactics',
      text: `The week went on the team plan, ${tacticsLabel(options.tactics).toLowerCase()} (${before} → ${after}).`,
    });
  }

  /* The assistant coach's account of the session. Built from what happened
     above, so it reads the same week the same way after a reload. */
  const report = sessionReport(league, you, {
    teamSession: schoolWeek || planWeek ? null : (options.teamSession || null),
    planWeek, planDrill,
    tacticDrill: options.tacticDrill || null,
    schoolWeek, entries: sessionEntries, missed: missedSession,
  });
  if (report) news.unshift(report);


  /* 2b. The playbook. This is the same slot as the team session — a week spent
     rehearsing the double drive is a week not spent on their fronting — so the
     UI offers the two as one exclusive choice and only one of them arrives
     here. It runs inside the lifecycle for the reason invariant 12 gives:
     weekly progression has one order, and React does not get to add steps to
     it. Who is drilling it is read off the named seven where she has picked
     one, which is why the lineup comes in. */
  if (options.tacticDrill && TACTICS[options.tacticDrill]) {
    news.push(...drillTacticSession(rng, you, options.tacticDrill, options.lineup || null));
  }

  // 2c. The development group's own session, and how each girl feels about
  // being in it. Nothing runs, and no randomness is used, without one.
  news.push(...developmentWeek(rng, you, league.week));
  if (league.squads) {
    for (const club of league.clubs) if (!club.isPlayer) developmentWeek(rng, club, league.week);
  }

  // 3. Opposition training runs after the same league-wide availability pass.
  for (const club of league.clubs) if (!club.isPlayer) aiTrain(rng, club);

  const snapshot = availabilityAtFixture(league);
  league.weekLifecycle = {
    seasonNo: league.seasonNo,
    week: league.week,
    prepared: true,
    fixturesComplete: false,
    availabilityAtFixture: snapshot,
    preparationNews: news.map((event) => ({ ...event })),
  };

  return { alreadyPrepared: false, news, availabilityAtFixture: snapshot };
}


function lifecycleForCompletion(league) {
  const state = league.weekLifecycle;
  if (state
      && state.seasonNo === league.seasonNo
      && state.week === league.week
      && state.prepared) return state;

  // Compatibility with saves made before lifecycle state was persisted. Their
  // training has already happened, so do not replay it; snapshot the current
  // match-day availability and continue from the completion phase.
  const migrated = {
    seasonNo: league.seasonNo,
    week: league.week,
    prepared: true,
    fixturesComplete: false,
    availabilityAtFixture: availabilityAtFixture(league),
    preparationNews: [],
    migratedLegacySave: true,
  };
  league.weekLifecycle = migrated;
  return migrated;
}


function completeWeeklyLifecycle(rng, league, managedMatch) {
  if (!managedMatch || !managedMatch.finished) {
    throw new Error('Cannot complete the week before the managed match finishes.');
  }
  if (managedMatch.completedLeagueWeek) {
    throw new Error('This match has already completed a league week.');
  }
  if (Number.isFinite(managedMatch.leagueWeek) && managedMatch.leagueWeek !== league.week) {
    throw new Error(`Match belongs to week ${managedMatch.leagueWeek}, not week ${league.week}.`);
  }
  if (Number.isFinite(managedMatch.leagueSeasonNo)
      && managedMatch.leagueSeasonNo !== league.seasonNo) {
    throw new Error('Match belongs to a different season.');
  }

  const lifecycle = lifecycleForCompletion(league);
  if (lifecycle.fixturesComplete) throw new Error('This league week is already complete.');

  const completedWeek = league.week;
  const completedSeasonNo = league.seasonNo;
  const fixture = playerFixture(league);
  const you = playerClub(league);
  if (!fixture || !you) throw new Error('Cannot complete a week without the managed fixture.');
  const opponentId = fixture.home === you.id ? fixture.away : fixture.home;
  const opponent = clubById(league, opponentId);
  if (!opponent) throw new Error('Managed fixture opponent is missing.');

  // 4. Record the played fixture, then simulate every remaining fixture once.
  const managedScore = fixtureScore(managedMatch);
  recordResult(league, fixture.home, fixture.away, managedScore);
  const results = [{ home: fixture.home, away: fixture.away, score: managedScore, managed: true }];

  const round = league.fixtures.find((entry) => entry.week === completedWeek);
  for (const pair of round.pairs) {
    if (pair.home === you.id || pair.away === you.id) continue;
    const home = clubById(league, pair.home);
    const away = clubById(league, pair.away);
    let score;
    let match = null;
    if (AI_MATCH_ENGINE) {
      match = AI_MATCH_ENGINE(home, away, Math.floor(rng() * 4294967296));
      score = { home: match.score.home, away: match.score.away };
    } else {
      score = simulateAI(rng, home, away);
    }
    recordResult(league, pair.home, pair.away, score);
    results.push({ home: pair.home, away: pair.away, score, managed: false, match });
  }

  // 5. Season statistics are accumulated once, after all scores exist. The
  // full simulation supplies both managed and opponent participation ledgers.
  accumulateSeasonStats(you, managedMatch, true);
  accumulateSeasonStats(opponent, managedMatch, false);
  for (const result of results) {
    if (result.managed) continue;
    const home = clubById(league, result.home);
    const away = clubById(league, result.away);
    if (result.match) {
      // Played by the engine: real numbers, read exactly as the manager's are.
      accumulateSeasonStats(home, result.match, true);
      accumulateSeasonStats(away, result.match, false);
    } else {
      estimateAISeasonStats(rng, home, result.score.home);
      estimateAISeasonStats(rng, away, result.score.away);
    }
  }

  // 6. Every existing absence or suspension now serves exactly one fixture.
  // This happens before processMatchEnd() can create a new suspension, which
  // therefore remains in force for the following fixture.
  const availabilityNews = [];
  for (const club of league.clubs) {
    if (club.development && club.development.length) settleClubAvailability(club.development, club.avail);
    const events = settleClubAvailability(club.team.players, club.avail);
    if (club.isPlayer) availabilityNews.push(...events.map((event) => ({
      kind: event.kind,
      text: event.text,
    })));
  }

  // 7. Managed post-match development, condition cost, instruction learning
  // and any new suspension are applied once after the fixture has been served.
  const matchNews = processMatchEnd(rng, managedMatch, you);
  // What the manager saw them play, remembered for next time.
  rememberPlan(league, opponent, managedMatch.awayTactics || opponent.tactics, completedSeasonNo, completedWeek);
  /* Playing a plan settles it too: each quarter played in a plan adds to the
     side's familiarity with it, up to PLAN_MATCH_CAP. A change of plan during
     the match shares it out by quarter. */
  if (managedMatch.planQuarters) {
    if (!you.familiarity) you.familiarity = newFamiliarity();
    for (const { plan, quarters, briefs = 0 } of Object.values(managedMatch.planQuarters)) {
      const now = familiarityOf(you.familiarity, plan);
      const gain = planMatchGain(now, quarters, briefs);
      if (gain <= 0) continue;
      drillTactic(you.familiarity, plan, gain);
      const before = Math.round(now);
      const after = Math.round(familiarityOf(you.familiarity, plan));
      if (after > before) {
        matchNews.push({
          kind: 'tactics',
          text: `Playing ${tacticsLabel(plan).toLowerCase()} for ${quarters} quarter${quarters === 1 ? '' : 's'}`
            + (briefs ? `, with your instructions from the sideline,` : '')
            + ` settled the plan in (${before} → ${after}).`,
        });
      }
    }
  }
  // The same consequences for every AI girl who played this week, including
  // the manager's opponents, whose match was the manager's own.
  if (AI_MATCH_ENGINE) {
    const moodOpts = { morale: !!league.squads };
    processAIMatchEnd(rng, managedMatch, opponent, false, moodOpts);
    for (const result of results) {
      if (!result.match) continue;
      processAIMatchEnd(rng, result.match, clubById(league, result.home), true, moodOpts);
      processAIMatchEnd(rng, result.match, clubById(league, result.away), false, moodOpts);
    }
  }
  // Anyone who played up goes back to the development group, and then the
  // development groups play their festival, if it is a festival week.
  releaseCallUps(you, managedMatch, completedSeasonNo);
  matchNews.push(...playFestivals(rng, league, results, managedMatch));

  lifecycle.fixturesComplete = true;
  managedMatch.completedLeagueWeek = { seasonNo: completedSeasonNo, week: completedWeek };
  league.lastCompletedLifecycle = { seasonNo: completedSeasonNo, week: completedWeek };
  league.week = completedWeek + 1;
  league.weekLifecycle = null;

  return {
    seasonNo: completedSeasonNo,
    week: completedWeek,
    fixture,
    score: managedScore,
    // Scores only: the AI match objects are large and are finished with here.
    results: results.map(({ match, ...rest }) => rest),
    news: [...matchNews, ...availabilityNews],
    availabilityAtFixture: lifecycle.availabilityAtFixture || {},
  };
}


/* What a coach could reasonably have noticed, from evidence only.
   Never reads hidden values directly — it reads the record.          */
function coachNotes(player, dev, avail) {
  const notes = [];
  if (!dev) return notes;

  const seasons = dev.seasonsTrained || 0;
  const gains = (dev.log || []).filter((l) => l.kind === 'skill' || l.kind === 'tier').length;

  // Rate of improvement, judged against time served
  if (seasons >= 1) {
    const perSeason = gains / Math.max(1, seasons);
    if (perSeason >= 4) notes.push({ tone: 'good', text: 'Coming on quickly — quicker than anyone else in the squad.' });
    else if (perSeason >= 2) notes.push({ tone: 'good', text: 'Steadily getting better.' });
    else if (perSeason < 0.6 && seasons >= 2) notes.push({ tone: 'flat', text: 'Has not moved on much in a while. May have found her level.' });
  }

  // Attendance, from the record rather than the hidden trait
  const missed = dev.missedMatches || 0;
  const cats = dev.absenceCats;
  /* Family and illness are not held against her: only the rest count
     towards "hard to pin down". */
  const doubtful = missed - ((cats && cats.life) || 0);
  if (doubtful >= 4) notes.push({ tone: 'bad', text: `Hard to pin down — unavailable ${missed} times.` });
  else if (missed >= 2) notes.push({ tone: 'flat', text: 'Has missed a few matches.' });
  else if (seasons >= 1 && missed === 0) notes.push({ tone: 'good', text: 'Has not missed a match.' });

  // What sort of excuses does she give? Enough of them and a pattern shows.
  if (cats && missed >= 3) {
    const flaky = (cats.drama || 0) + (cats.absurd || 0);
    if (flaky >= missed * 0.7) {
      notes.push({ tone: 'bad', text: 'Her reasons for missing matches are getting harder to believe.' });
    } else if ((cats.genuine || 0) + (cats.life || 0) >= missed * 0.7) {
      notes.push({ tone: 'flat', text: 'Unlucky rather than unreliable — her excuses check out.' });
    }
  }

  // Training response, from how much of her progress came in training
  const trainingGains = (dev.log || []).filter((l) => (l.kind === 'skill' || l.kind === 'tier')
    && l.from !== 'match' && !(l.text || '').includes('match experience')).length;
  if (gains >= 4) {
    const share = trainingGains / gains;
    if (share > 0.75) notes.push({ tone: 'good', text: 'Gets a lot out of training.' });
    else if (share < 0.3) notes.push({ tone: 'flat', text: 'Learns on the court more than in the gym.' });
  }

  if (avail && avail.condition < 50) notes.push({ tone: 'flat', text: 'Looking jaded.' });
  return notes;
}


function emptyLineup() {
  return { GS: null, GA: null, WA: null, C: null, WD: null, GD: null, GK: null };
}


function lineupComplete(lu) {
  return POS_ORDER.every((p) => lu[p]);
}


/* Complete AND every named player actually available. The screens can be
   visited in any order, so this is checked at the point of kick-off rather
   than trusted from earlier in the week.                                  */
function lineupValid(lu, avail) {
  if (!lineupComplete(lu)) return false;
  if (!avail) return true;
  return POS_ORDER.every((p) => avail[lu[p]] && isAvailable(avail[lu[p]]));
}


/* Can she field a full seven from the players available to her? */
function canFieldSeven(players, avail) {
  return players.filter((p) => !avail || isAvailable(avail[p.id])).length >= POS_ORDER.length;
}


/* Which named players are unavailable, if any. */
function lineupProblems(lu, avail, players) {
  const out = [];
  if (!avail) return out;
  for (const pos of POS_ORDER) {
    const id = lu[pos];
    if (!id) continue;
    const av = avail[id];
    if (av && !isAvailable(av)) {
      const p = players.find((x) => x.id === id);
      out.push({ pos, player: p, av });
    }
  }
  return out;
}


function benchFor(team, lineup) {
  const on = new Set(Object.values(lineup));
  return team.players.filter((p) => !on.has(p.id));
}


function participantFor(match, playerId, isHome = true) {
  if (!match || !match.participation) return null;
  return match.participation[isHome ? 'home' : 'away']?.[playerId] || null;
}


/* ============================================================
   CORE MODEL v2, LAYER 4 — ASSIGNMENT
   ============================================================

   Until now every defender has marked the same girl all match, because her mark
   was looked up from her position: GK takes GS, GD takes GA, and that never
   changes no matter what the attackers do. Two attackers who swap places
   therefore swapped their markers too, instantly and for free, which is why
   every attempt at a crossover play in v1 did nothing. There was no switch to
   execute because there was no assignment to switch.

   So a defender now carries an assignment, and it can change. The rules are
   the spec's, and the important thing about them is where the cost lands.

   A SWITCH IS A PAIR DECISION, NOT AN INDIVIDUAL ONE. One defender deciding
   she would rather mark someone else is not a switch, it is abandoning her
   player. A switch happens when two defenders would EACH be closer to the
   other's mark, which is the situation a crossover creates and very little
   else does. The margin is hysteresis: without it a pair sitting near the
   crossing point would trade marks every tick.

   ONLY DEFENDERS WHO UNDERSTAND HELP COVER SWITCH AT ALL. Below `helpCover`
   tier 2 a defender never voluntarily hands over, and that is precisely what
   the low tier means — she stays with her player and lets the crossover work.
   This is the tier doing something visible for the first time.

   THE COST IS PAID IN PERCEPTION, AND ONLY THERE. During a handover both
   defenders' latency doubles: for a moment neither is properly watching
   anybody, because both are working out who has whom. A well-drilled pair is
   through it in a third of a second; a poor one takes twice as long, with
   doubled latency the whole way, while the shooters are already moving again.
   Nothing else is charged. No gap penalty, no confusion multiplier, no
   bespoke code keyed to a play id — the metres come out of the perception
   model that was built in step 2, which is the whole reason it was built. */

/* v1 hooks scheduled for deletion in step 7, kept switchable so their removal
   can be justified by measurement instead of asserted. */
/* Empty. `rotationConfusion` was the last one and it has gone: a hand-rolled
   simulation of a defender caught between two crossing shooters, written
   before there was an assignment layer or bodies to be caught between. It was
   measured at zero contribution four times — three in step 4 and once in step
   5 at 20 matches a cell with occupancy on, at -0.08m and +0.06m — and the
   spec listed it for deletion once layer 4 produced the effect for free.
   Kept as an empty object because the shape is exported. */
const V1_HACKS = {};


/* ---------- Rotation ----------
   Every squad member must play at least one quarter. With 9 players and
   4 quarters there are 28 player-quarters to distribute across 9 players,
   so nobody need sit out more than two.                                  */

function rotationCheck(team, quartersPlayed, lineup, quarter) {
  const onNow = new Set(Object.values(lineup));
  const problems = [];
  const remaining = 4 - quarter; // quarters after this one
  for (const p of team.players) {
    const played = (quartersPlayed[p.id] || 0) + (onNow.has(p.id) ? 1 : 0);
    const maxPossible = played + remaining;
    if (maxPossible < 1) problems.push(`${p.name} cannot now reach one quarter.`);
  }
  // Warn if someone is heading for a full match while another sits
  const counts = team.players.map((p) => (quartersPlayed[p.id] || 0) + (onNow.has(p.id) ? 1 : 0));
  const spread = Math.max(...counts) - Math.min(...counts);
  return { ok: problems.length === 0, problems, spread };
}


// Who must play in the remaining quarters to satisfy the rule?
function mustPlay(team, quartersPlayed, quarter) {
  const remaining = 4 - quarter + 1; // including the quarter being picked
  return team.players
    .filter((p) => (quartersPlayed[p.id] || 0) === 0 && remaining <= 1 + 0)
    .map((p) => p.id);
}


/* Fatigue for one player right now, whether she is on court or on the bench.
   The UI needs this for everybody, not just the seven playing. */
function fatigueOf(m, playerId, isHome) {
  if (!m) return 0;
  const agents = isHome ? m.home : m.away;
  const on = agents && agents.find((a) => a.player.id === playerId);
  if (on) return on.fatigue;
  const store = m.fatigueStore && m.fatigueStore[isHome ? 'home' : 'away'];
  return (store && store[playerId]) ?? 0;
}


/* ---------- Circle drama ----------
   The circle is where a netball match is decided, and where the mechanics
   are hardest to follow at speed. The UI slows down for these moments.    */
function circleMoment(m) {
  if (!m) return null;
  if (m.shotFlight) return { kind: 'shot', isHome: m.shotFlight.shooter.isHome };
  const c = m.ballCarrier;
  if (c && POSITIONS[c.pos].attackCircle && inOwnAttackCircle(c, c.isHome)) {
    return { kind: 'holding', isHome: c.isHome, player: c };
  }
  // A feed travelling into the circle counts too
  if (m.flight && m.flight.isFeed) {
    return { kind: 'feed', isHome: m.flight.thrower.isHome };
  }
  return null;
}
/* --- Exports --- */
export {
  FIRST_TEAM_MIN, FIRST_TEAM_MAX, DEV_PLACES,
  developmentOf, registrationWindow, standDown, promote, developmentWeek,
  tasterSession, inviteFromTaster, squadProblem, outlookOf, renewOutlook,
  registeredOf, playUpOptions, callUp, cancelCallUp, isFestivalWeek, schoolVisit,
  devPlacesOf, askForHelper, squadMood,
  registerMatchEngine,
  processAIMatchEnd,
  tacticBlockedBy,
  drillableTactics,
  ABSENCE_CATEGORY_LABEL,
  ABSENCE_EXCUSES,
  ABSENCE_REASONS,
  AGE_BANDS,
  INTEREST_ABSENCE_RATE,
  BRIEF_LEARNING,
  LIFE_ABSENCE_CHANCE,
  ATTACK_STYLES,
  AWARDS,
  CLUB_BLURB,
  CLUB_COLOURS,
  CLUB_NAMES,
  CLUB_POOLS,
  CLUB_STRENGTH,
  DEFENCE_STYLES,
  DEPARTURE_EXCUSES,
  FIRST_NAMES,
  HAND_LABEL,
  INSTRUCTION_KEYS,
  KNOCKS,
  LAPSES,
  LAPSE_KEYS,
  LAST_NAMES,
  MAX_SET_PLAYS,
  MONTH_LENGTH,
  MORALE_REASONS,
  MORALE_START,
  POSITION_INFO,
  RECAP_MORALE,
  RECAP_PARENTS,
  RECAP_QUOTES,
  SAVE_PREFIX,
  SAVE_VERSION,
  SEASONS_PER_BAND,
  SKILL_GROUPS,
  SKILL_INFO,
  SKILL_PROGRESS,
  TACTIC_LEARN,
  TEMPERAMENTS,
  TEMPERAMENT_KEYS,
  TIER_PROGRESS,
  TRAINING,
  TRAINING_KEYS,
  ownFocusFor,
  V1_HACKS,
  WEAKNESSES,
  WEAKNESS_KEYS,
  YEARS_PER_GRADUATION,
  absenceExcuse,
  accumulateSeasonStats,
  acknowledgeSeasonEnd,
  addUnderstandingProgress,
  advanceSeason,
  agePlayer,
  aiMatchPlayers,
  aiTrain,
  applyGraduation,
  applyInstructionLearning,
  applyMatchExperience,
  matchLessonValue,
  matchLesson,
  applySeniorMovement,
  applyStandardMovement,
  assignClubTactics,
  atCeiling,
  bandForSeason,
  bandForTier,
  graduationDue,
  seasonOfYear,
  isYearEnd,
  birthTermOf,
  setAge,
  ageOutClub,
  everyGirlOf,
  SEASONS_PER_YEAR,
  moodUptake,
  shiftWorkEthic,
  retireChance,
  earnAttributePoint,
  headroomForYear,
  benchFor,
  briefsForPosition,
  buildFixtures,
  buildRecap,
  canFieldSeven,
  canTrain,
  circleMoment,
  clubById,
  coachNotes,
  coachOfTheMonth,
  coachingSummary,
  completeWeeklyLifecycle,
  deleteSave,
  exportSave,
  importSave,
  departureExcuse,
  departureRisk,
  divisionLeader,
  divisionName,
  drillTactic,
  planMatchGain,
  PLAN_MATCH_CAP,
  drillTacticSession,
  emptyLineup,
  epiphanyOf,
  estimateAISeasonStats,
  expectedMargin,
  fatigueOf,
  fixtureScore,
  heightVelocity,
  insightOf,
  instructionLadder,
  isGraduationSeason,
  keyRoll,
  leagueTable,
  learnedTactics,
  learningRate,
  lineupComplete,
  lineupProblems,
  lineupValid,
  listSaves,
  makeLeague,
  makePlayer,
  makeReplacement,
  makeSave,
  makeSeededRng,
  makeTeam,
  managedMatchSummary,
  migrateSave,
  mustPlay,
  newAvailability,
  newDevelopment,
  newFamiliarity,
  newMorale,
  newPlaybook,
  newSeasonStats,
  participantFor,
  performanceScore,
  pickFrom,
  playbookEntry,
  playerClub,
  playerClubId,
  playerFixture,
  poolForTier,
  prepareClubAvailability,
  prepareWeeklyLifecycle,
  processDepartures,
  processMatchEnd,
  readSave,
  rebuildOpposition,
  recapScenario,
  recordResult,
  rehearseTactic,
  reviveLeague,
  rollApplication,
  rollAvailability,
  rollGrowth,
  rollLearning,
  rollPotential,
  rollTemperament,
  rotationCheck,
  scoutReport,
  currentSession,
  sessionBuilds,
  aiPlaybookOf,
  rememberedPlan,
  whenRemembered,
  seasonAwards,
  serialiseLeague,
  sealSave, unsealSave,
  settleClubAvailability,
  simulateAI,
  tacticAptitude,
  tacticProgress,
  tacticsLabel,
  tierStrengthBand,
  trainPlayer,
  understandingRate,
  updateMorale, mateStatus, noteSessionRun, noteMatchForCheckIn,
  arcOf, arcProgress, recentArcChange, personalityWeek, pressureVerdict, nudgeArc, settleArc, ARC_NEED,
  rivalStatus, captainOf, setCaptain, captainFit, mentorOf, menteeOf, setMentor, mentorQuality,
  mentoringFeel, isJoker, squadMix, relationsFor, relationsTraining,
  positionTalk, positionTalkStatus, reviewPositionTalks, managerTrust,
  trustLevel, trustBaseline, trustSnapshot, trustWeek, replyTrust, seedNewcomerTrust, shiftTrust,
  createExpectation, expectationsOf, settleExpectations, withdrawExpectations, noticeFromReply,
  cushionHardMoment, leftOut, isRegularStarter, trustOnCourt, seasonTrustLines, defeatTrustLine, spreadReach, setTrustEffects,
  managedSquadWeek, patienceOf, surprise,
  heightBand, heightWord,
  ARRIVAL_REASONS, ARRIVAL_LABEL, tiredArrival,
  validatePlaybookSelection,
  writeSave,
};
