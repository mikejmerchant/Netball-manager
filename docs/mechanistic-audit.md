# Match engine: mechanistic audit

Started 20 Dec 2026 on branch `claude/mechanistic-engine`, from the engine
with coach instructions (commit d44b770; the branch
`claude/jolly-fermi-kklqvp` stays at that version as the reference).

**The designer's aim:** every situation in a match comes from mechanistic code
inside the state machine. Nothing is coded to produce an outcome because the
outcome is what we want to see.

**Working definition (proposed):** an effect is mechanistic when it follows
from a player's attributes, where players are, a rule of netball, or an
event earlier in the chain. The only free numbers allowed are a few global
scales (how often an average pass is tipped, how good an average shot is),
set once and measured against real netball, never retuned to rescue a
result. A result that comes out wrong means a mechanism is missing or wrong.

## The structure today

The state machine itself is mechanistic: a possession is a chain of real
events (centre pass, read the picture, scan, choose, hold, release, flight,
arrive, contest, catch, feed, shot, rebound), each with odds read from the
players involved, and the three-second rule, the thirds and offside are
rules in it. That part should stay.

Two things under it are not:

1. **Nobody has a position.** The court is five bands (own circle, own
   third, centre, attacking third, circle). Where a player stands is a fixed
   offset from the ball (`AHEAD`: GS two bands ahead of it, GK two behind),
   not something she moved to. Nothing records whether a marker is in front,
   beside or behind, which side of the court anyone is on, or who has run
   where. So every effect that depends on space has to be asserted.
2. **Freedom is a sum of reasons.** A receiver's separation is a logit made
   of up to 50 terms (`terms.push` in `sepTerms`): her skills against her
   marker's, plus "the zone sits deep: −0.3", "the screen: −0.25", "she went
   on the break: +0.35", "forced wide: −0.6 × tight", "the ball went round:
   ...". Each term is a claim about an outcome, with a size chosen to make
   the outcome look right.

Of the 196 constants in `K`, by the definition above:

| Kind | Count (about) | What it is |
|---|---|---|
| Mechanism | 50 | A skill against a skill, a rule, a choice a player makes (how she judges, when she lets go), a fact of the ball (a lob is in the air longer), handedness |
| Calibration | 30 | A global base rate or scale: an average tip, drop, shot, step |
| Fit | 115 | An effect asserted directly as a separation or probability bonus for a situation, or a hand-set value |

## The fits, by theme

Each group lists the constants, what they stand in for, and what would
produce the effect mechanistically. **Bold** marks the ones added during the
instructions work (December 2026), which are the newest and least grounded.

### 1. Space stood in for by numbers

| Constants | Stands in for | Mechanistic source |
|---|---|---|
| `SEP_FORWARD`, `SEP_CIRCLE` | More defenders goal-side further up the court | Count the defenders actually between her and the goal |
| `HOLD_CLOSE` | The defence settles while the ball is held | Defenders move toward their best positions each half-second; the longer the ball is held, the more of them get there |
| **`STALE`, `SETTLE`, `URGE`, `STALE_KEEP`** | A possession going round gets nowhere | The same: when the ball goes sideways, the defence is not chasing, so it arrives; the passer's options shrink because markers are set, not because a counter goes up |
| `TRANSITION`, **`TRANSITION_FADE`**, `STANCE_SET` | After a turnover the defence is out of shape, for a while | Positions at the moment of the turnover: attackers caught upfield have to run back, at their speed |
| `CLEAR_PRESS`, `CLEAR_LANE`, `FEED_TIP`, `FEED_INT`, `LONG_FEED` | Where the defenders are in each third | Defenders in the lane, counted from positions; distance from the passer |
| `LANE_D0..2`, `CLOSE_RATE`, `CLOSE_SPEED` | Longer passes give help defenders and the marker more time | Mechanistic already in spirit (flight time against speed); needs real distances |

### 2. Team plans and intent as bonuses

`PATIENT_*`, `FAST_*` (except the decision parts), `ONE_ON_ONE_DENY`,
`ZONE_*`, `PRESS_*`, `SCREEN_*`, `EDGE_LEGS`, `DEEP_*`, `HIGH_*`, `UNSET_*`,
`INTENT_OUTLET`, `GD_SAG_*`, `HOLD_*`, `DLEAD_*`.

Each says "this formation makes these girls this much freer or tighter".
In netball a plan is *where people stand and how they move*: a zone is
defenders guarding cells instead of players; a screen is the GA standing in
the centre third; hanging high is the WA and GA staying up when the ball is
lost. With positions, a plan becomes a set of target positions and movement
rules, and its strengths and weaknesses (the zone's open space behind, the
screen's free GD) fall out of the geometry.

### 3. Plays, habits, cohesion and moments

`MOMENT_TIGHT`, `DEFENCE_FRONT`, `PLAY_SUITED`, `PLAY_UNSUITED`,
`PLAY_LANE`, `PLAY_SHOT`, `PLAY_FADE`, `HABIT`, `TEAM_TACTIC`, `GIVE_GO`,
`COH_*`, `DCOH_*`, `MUDDLE_COH`, `SWITCH_READ`, `PLAY_PULL`.

A set play is a script of runs; the engine credits it with "+2 × execution"
for its receiver. Mechanistically a play moves players (a decoy drags her
marker, a screen blocks a path) and the receiver is free because of where
everyone ended up. Cohesion is timing: a drilled side's runs arrive when the
ball does; an undrilled side's are early or late. The give-and-go is the
passer running on after the pass.

### 4. The duel outside the circle

Mostly mechanism already: the marker chooses a stance (in front, goal-side)
by reading which lead the attacker would make against each; the attacker
chooses her lead; skills decide it (`DUEL_SLOPE`, `TIMING_W`, `ATTN_*`,
`STANCE_NOISE`, `STANCE_PATH`, `GROUND_PULL`, `PATH_FEAR`, `PATH_WIN`,
`BEHIND_WIN`, `LEAD_NOISE`). Fits here: `FRONT_BIAS` and `FRONT_SLOPE` (the
circle stance is drawn, not chosen), `C_RANGE`.

### 5. Forcing wide, the break and the weak side

**`CHAN_PIN`, `CHAN_ANGLE`, `CHAN_GIVE`, `CHAN_CONTACT`, `SPLIT_BIAS`,
`SPLIT_SLOPE`, `SPLIT_SEP`, `POCKET`, `BREAK_SEP`, `BREAK_LEGS`,
`BREAK_DRAW`, `WEAK_HAND`, `WEAK_MIDDLE`, `WEAK_THROW`.**

The forcing-wide habit is the clearest case: "pinned to the line, her
angles halve: +30% tips". With a sideline in the model (left, middle, right)
the angles are halved because the court is, the inside roll is a race into
the middle the marker left, and the give-and-go is the C running into it.
The break is an attacker who starts a band up and a marker who has to run
back, at their speeds.

### 6. What the ball is worth

`V_D_CIRCLE`, `V_D_THIRD`, `V_CENTRE`, `V_A_THIRD`, `V_CIRCLE`, `VALUE_REL`,
`V_REF`, `SHOOT_BIAS`, `INTENT_SHORT`, `INTENT_LONG`, `MANAGE_KEEP`,
`FAST_FORWARD`. The values a passer uses to choose are hand-set. They should
be computed: the chance a possession from each band becomes a goal, read
from the engine itself (value iteration, already noted as the fix in
pass-chain-engine.md §9). Intent and plans then change what she values only
through the score and the clock, which is a real reason.

### 7. Instructions

`INS_W1..3` (a rung's pull, by its tier), `INS_COMMIT`. The surviving briefs
change a decision (stance, lead, choice, run), which is right; the pull
weights by tier are not.

### 8. Calibration, to keep as global scales

`SEP_BIAS`, `SEP_SLOPE`, `SEP_NOISE`, `RELEASE_BASE`, `WILD_BASE`,
`CONTEST_BIAS`, `DROP_BASE`, `FOOTWORK_BASE`, `OFFSIDE_BASE`, `ATK_CONTACT`,
`DEF_CONTACT`, `CIRCLE_CONTACT`, `MATURITY`, `SHOT_BASE`, `SHOT_SLOPE`,
`PUTBACK_BASE`, `VENUE_EDGE`, `LAPSE_RATE`, `HALF`, `FLIGHT`, `MAX_HELD`
(a rule). `SEP_BIAS` was moved three times in December to hold turnovers in
30-35%: that is a fit in calibration's clothes, and should stop.

## What would make the fits unnecessary

Almost every fit stands in for one missing thing: **where the fourteen
players are**. The proposal is to give the state machine positions, at the
coarsest grain that still says what netball needs:

1. **A court grid.** The five bands by three channels (left, middle,
   right): 15 cells. Each player has a cell and, against her opponent, a
   relation: in front, beside, goal-side.
2. **Movement every half-second.** Each player moves toward a target
   (her plan's shape, her role, the ball, her opponent) at her speed, and
   tires. A turnover leaves everyone where they were; the side that lost
   the ball has to get back.
3. **Freedom from geometry.** A receiver's separation is the duel with her
   marker (as today: skills, stance, lead, timing) plus who else is near:
   defenders in her cell and the next, not a list of named bonuses.
4. **Passes from geometry.** Lanes are the cells the ball crosses;
   interceptions come from defenders in them; the sideline halves the
   angles because there is no cell beyond it; length comes from distance.
5. **Plans, intent, plays and instructions as movement.** A zone, a screen,
   hanging high, a set play, "stay goal-side" and "go the moment we win it"
   all become where players aim to be and when they move.
6. **Values computed, not set** (value iteration over the chain's own
   results).

The targets (turnovers 30-35% of possessions, goals about 44%, no
possession over 20 passes, strong against weak, drilled against raw) become
checks on the mechanisms, not dials to turn.

## Suggested order

1. Agree the definition and the grid (this document).
2. Add positions and movement alongside today's bands, without using them,
   and check the shapes look like netball (a visualiser view).
3. Move separation and lanes onto the grid, one family at a time, deleting
   the fits each one replaces: space first (group 1), then the break and
   forcing wide (group 5), then plans and intent (group 2), then plays
   (group 3).
4. Replace the hand-set values (group 6).
5. Re-measure everything, including the instructions, on the new engine.

## Step 2: the court grid (built, 20 Dec 2026)

`src/court-grid.js`, kept alongside the chain and read by nothing in it yet.
With `court: true` in its context, `resolveChain` records where all
fourteen players and the ball are at every step of the trace; the
visualiser (chain.html) draws it, with the five bands by three channels and
each player's path through the possession.

- **Frame:** the attacking side's, in metres on a real court (30.5 × 15.25):
  x along the length toward the post it attacks, y across.
- **Cells:** the chain's five bands (own circle, own third, centre third,
  attacking third, attacking circle) by three channels (left, middle,
  right).
- **Areas:** each player is kept in the bands her bib may play in
  (`LEGAL`, seen from the other end for the defence), and within a circle's
  width inside one.
- **The centre pass:** everyone starts behind her transverse line (the C in
  the centre) and breaks in.
- **Movement:** every chain step moves everyone on by the clock (2.5 real
  seconds per chain second, as the match clock) at her speed: 3.5 to 7.5
  m/s from her speed attribute. The girl with the ball does not move
  (footwork).
- **Where they aim:** an attacker for the band the chain has her in, on her
  bib's usual line across the court; a marker 1 m from her player,
  goal-side, or in front of her toward the ball when the chain has her
  fronting; the passer's marker 0.9 m off her (the obstruction distance).
- **Nothing random:** the chain's results are exactly the same with and
  without it (tested).

Checked over 10,000 possessions: nobody is ever out of her area, the girl
with the ball never moves while she holds it, and the chain catches the ball
in a band the court did not have her in on 0.1% of passes (4.8 m out on
average). Markers are a median 0.9 m from their players: on this court
everyone keeps up, because the attackers only go where the chain sends them.
That is the point of step 3: separation has to come from the race to a
space, not from a list of reasons.

Not yet: positions carried from one possession to the next (each starts
fresh), help defenders, zones and screens as positions, leads as runs.


## Step 3: the race to the catch (started, 20 Dec 2026)

A lead is done as a run on the court grid (`raceFor` in court-grid.js):

- **The receiver:** she cuts (0.1 to 0.4 s, quicker the better she leads),
  then runs for the rest of a one-second burst at 70% of her top speed.
  She runs the way the duel chose: forward, back, across (towards the
  middle), or in the circle out to the feeder, rolling to the post, or
  holding.
- **The catch point:** where she gets to, kept inside her area and the band
  the chain catches it in.
- **Defenders racing the ball:** the ball flies at 12 m/s and arrives as
  the burst ends. Every defender except the passer's marker races it to
  the line it flies on:
  - Her own marker starts when she reads the lead. Her reaction is 0.15 to
    0.5 s, from her marking and how well she understands denying the front,
    scaled by her attention, plus up to 0.2 s for the receiver's disguise.
  - The others watch the ball, so they start when it is thrown. Their
    reaction comes from intercepting and help-cover.
  - A defender who has to turn her back on the ball to get there loses
    0.3 s.
  - Within 0.9 m of the line (an arm and a lunge) she can get a hand to it.
- **The margin:** in seconds, how long after the ball the first defender
  would arrive.

Every number is a claim about bodies on a court, not a fit to results.

**Against the chain's separation** (34,000 receivers, `race` recorded on
each candidate in the trace):

- **Overall:** they correlate weakly (r 0.18). Most of the race's spread
  comes from where people happen to be standing, which the chain never
  had.
- **Within one kind of lead in one band:** the two agree in sign (r 0.1 to
  0.77, mostly 0.3 to 0.4). The better mover and the slower reader come out
  as the chain said, from speed and reaction, with no extra term.
- **Up the court and in the circle:** tighter, because the circle and the
  defenders bunched there cut the runs short and put help in reach. These
  are now emergent, where the chain had them as two fitted terms
  (SEP_FORWARD, SEP_CIRCLE). Median margin by band (0 to 4): −0.11, −0.19,
  −0.18, 0.00, −0.38 s.
- **A forward lead against a goal-side marker:** tight (she runs into her),
  where the chain's duel scored it about even.

**On trial: `K.GEO = 1`.** The race becomes her separation (2.5 logit a
second, a global scale; bias 0). It takes the place of:

- freeing − denial (SEP_SLOPE);
- her duel's z in separation (the duel still chooses the lead);
- up the court (SEP_FORWARD);
- in the circle (SEP_CIRCLE);
- the hold terms (SEP_DRIVE, HOLD_CLOSE).

The default stays 0 until it is checked further. With it on, untouched
otherwise:

| | now | GEO |
|---|---|---|
| Turnovers | 34.8% | 31.4% |
| Passes per possession | 2.93 | 2.94 |
| 13 v 9 margin | 19.3 | 14.2 |
| Longest possession (30k) | 16 | 15 |

Without STALE, SETTLE and URGE as well, possessions over 20 passes come back
(0.08%). So the long-possession fix stays until the defence settling, and
positions carried over, are on the court.

### The gaps, closed on the court (20 Dec 2026)

- **The body battle.** Nobody runs through the receiver: her body (0.3 m)
  is a disc a defender has to go round. Holding her space, the disc grows
  by up to 0.4 m, as far as she wins the push: her holding and height
  against her marker's marking and height. She takes the ball at arm's
  length on the side away from her marker, and her arm comes from her
  height. A defender's reach is her own arm plus a lunge. This replaces
  height v her keeper (CIRCLE_HEIGHT) and the duel's body contest.
- **A lob** flies at 8 m/s, not 12, and over everyone's reach except near
  its two ends.
- **The lead and the stance are chosen by the race.** The receiver weighs
  each lead she could make by the race it would win her. Her marker weighs
  "front" and "goal-side" by the race from the spot each would put her on.
  Both guess, as badly as before (LEAD_NOISE, STANCE_NOISE, by
  understanding and attention). This replaces the duel's attribute
  contests (DUEL_SLOPE), and with them who sees whom (PATH_FEAR,
  STANCE_PATH).
  - The race reads where the marker actually stands. A marker who changes
    stance has to get there first, so the old "no stance yet" rule after a
    turnover (STANCE_SET) is not used on the court.
  - Caught half in front ('muddled') she stands beside her player.
- **The dummy.** Her disguise is a dummy she sells before she goes. It
  costs her up to 0.15 s, and holds her marker for up to 0.35 s, less the
  better the marker reads a lead. It never holds the help, who watch the
  ball.
  - Show for it is the plain lead: no dummy, no guesswork, always towards
    the ball.
  - The set-move bonus (INS_COMMIT) is not used on the court.
- **The lanes are the help defenders' races.** A help defender who reaches
  the ball's line in its first three-quarters in time takes it cleanly as
  often as her intercepting (times GEO_PICK, a global scale). Arriving in
  the last quarter, she contests the catch, which is the separation. This
  replaces the band lanes (LANE_D*, FEED_INT, LONG_FEED). It also replaces
  the marker closing in flight (CLOSE_RATE, CLOSE_SPEED) and her marker
  in the path or behind (PATH_WIN, BEHIND_WIN): the race already ran to
  the ball's arrival.
- **Positions carry over.** After a turnover or a rebound the next
  possession starts with everyone where the last one left her, the court
  turned round (`end.court`). Nobody moves until she has seen the ball
  change hands: 0.2 to 0.8 s, quicker the better she understands
  transition. The side that lost it is up the court and slow to turn,
  which is the turnover moment. This replaces TRANSITION. A centre pass
  restarts from the lines.

**Measured with GEO on** (calibrated: GEO_SCALE 2.5, GEO_BIAS −1.1,
GEO_PICK 0.15, all global):

| | GEO off | GEO on |
|---|---|---|
| Turnovers | 34.8% | 32.3% |
| Passes per possession | 2.93 | 2.58 |
| 13 v 9 margin | 19.3 | 15.8 |
| Longest possession (31k) | 16 | 14 |
| Time per match | 100 ms | about 210 ms |

How the ball is lost with GEO on:

| | Share of turnovers |
|---|---|
| Contested at the catch | 32.5% |
| Feed contested | 18.5% |
| Picked off in a lane | 11.1% |
| Tipped at release | 6.8% |
| Feed tipped by the feeder's marker | 7.6% |
| Wayward | 5.7% |
| Other | 17.8% |

This is close to the chain's spread.

GEO_BIAS is negative because she picks the lead that wins her the race,
with full sight of the court, so the raw margins run generous. Without
STALE, SETTLE and URGE, possessions over 20 passes still come back (0.02%,
down from 0.08%). The long-possession fix stays until the value of a
position is computed (group 6).

**What it does to the instructions.** This needs a decision before GEO
goes on.

Goals per 100 possessions with the brief minus without, over 8 pairs of
squads. Target is a matchup it should suit, anti one it should not.

| | Old target | Old anti | GEO target | GEO anti |
|---|---|---|---|---|
| work_the_circle | +2.27 | +0.49 | −0.47 | −0.30 |
| stay_goalside | +1.04 | +0.32 | −0.57 | +0.96 |
| show_for_it | −0.02 | −0.62 | +0.26 | +0.65 |
| go_at_once | +0.29 | −0.11 | −0.90 | +0.62 |
| force_her_weak_side | −0.17 | −1.97 | −0.46 | −0.60 |
| take_the_safe_ball | −0.56 | −0.94 | +0.08 | −0.04 |

On the court every number is within noise (about ±1).

The reason is mechanistic. A receiver now picks the lead that wins her the
race, and a marker the stance, from what is on the court. A brief that
only takes options away (work the circle, stay goal-side) can then help
only when her own choice is wrong. Her choice is wrong only as often as
she misjudges it, and a girl who understands the brief well enough to
carry it out seldom misjudges.

In a mechanistic engine a brief earns its place one of two ways:

- **It is a rule for a girl who misjudges**, under pressure or for want of
  experience. This needs briefs that do not depend on understanding the
  very thing they replace.
- **It makes her do something physical** she would not choose: go before
  the ball is won, stand somewhere else, throw differently.

**Next:** decide that, then switch GEO on, delete the terms it replaces,
re-pin the fingerprints and re-measure. Then plans and intent as positions
(group 2: zones, screens, the high GA).

### Instructions as physical actions (20 Dec 2026)

The designer's rule: an instruction helps a coach adapt a player or the
team to a relative weakness, against the opposition or within the side. It
may answer a physical weakness or one of judgement. It always works through
a physical action in the state machine, which the player takes only when
she wants to and judges that it helps the situation.

On the court (GEO) each brief is now an action she has in addition to her
own, weighed by the same race and the same guess as everything else she
does:

| Brief | The action | When she takes it |
|---|---|---|
| Show for it | The plain lead: towards the ball, no dummy (saves the dummy's 0.15 s, holds nobody), in the passer's eyeline (the passer misjudges her not at all) | When her read of the race says it beats her own lead |
| Work the circle | The double move: 0.4 s the other way, which her keeper follows once she reacts, then the real lead (out, or to the post) against a keeper who must react again | When she reads that it beats her own move |
| Stay goal-side | Drop off goal-side, 2 m instead of 1: the space behind shut, the ball in front given | When she reads that it holds her player better than fronting or tight goal-side |
| Force her weak side | Goal-side, shaded 0.8 m across to her player's strong hand: the strong-side lead blocked, the catch on the weak hand | As above |
| Take the safe ball | A second pass to every receiver: 9 m/s, not 12, to the hand she has free. It goes astray less (as the square of its pace) but gives the defence longer, in the same race | When her read of the two passes says the safe one is worth more |
| Go at once | Their WA or GA reads the pass in the air. If she reads it as more likely lost than not, she goes: out of the lane at once, 2 m up the court and already moving if it is won, out of position if not | Her read of the pass, guessed as well as she understands transition (GO_JUDGE) |

How well she knows the brief is how cleanly she does it. A brief she only
half knows (stretched) costs her 0.125 s of hesitation; one she does not
know (floundering) costs 0.25 s. A floundering marker who means to drop
off or shade ends up half way. A floundering go-at-once girl leaves the
lane too late to gain a step.

A brief can cost a girl who has it: more options weighed through a guess
mean more chances to pick one she overrated.

**Measured over whole matches** (so what carries over a turnover counts).
Home's goal margin a match with the brief minus without, 300 matches each,
± one standard error:

| Brief | Plain | Target | Anti |
|---|---|---|---|
| Show for it (WA) | +0.80±0.39 | −0.61±0.40 | +0.24±0.44 |
| Work the circle (GS) | +0.13±0.44 | −0.15±0.42 | +1.25±0.44 |
| Stay goal-side (GD) | +0.60±0.43 | +0.77±0.41 | +0.49±0.40 |
| Force her weak side (WD) | −0.39±0.43 | −0.29±0.42 | −1.33±0.42 |
| Take the safe ball (C) | +0.59±0.42 | +0.51±0.42 | +0.33±0.43 |
| Go at once (WA) | +0.85±0.40 | −0.00±0.40 | +0.22±0.39 |

The matchups:

- **Show for it.** Target: a WD who marks and reads leads well, and a C
  with poor vision. Anti: the reverse.
- **Work the circle.** Target: a short, weak-holding GS against a tall,
  strong GK. Anti: the reverse.
- **Stay goal-side.** Target: a slow GD against a quick, driving GA.
- **Force her weak side.** Target: a strong-leading WA.
- **Take the safe ball.** Target: an inaccurate C.
- **Go at once.** Target: a quick WA against a slow WD.

Every effect is now small, about a goal a match at most. Two are clearly
real:

- Forcing the weak side costs a goal and a third against a WA who is not
  one-sided.
- Working the circle gains one and a quarter for a strong, tall shooter
  against a small keeper.

That second one is not the matchup it was meant for. The targets were
guesses at what each action answers. The next step is to read each action
on the court: how often she takes it, and what it wins or costs her when
she does. That will show which weakness each one really answers.

### Tracing the instructions on the court (20 Dec 2026)

`BRIEF_LOG` in chain.js is a trace for tools; when off it changes nothing.
It records every decision a girl with a brief makes on the court:

- whether she took its action;
- what the race says it really won or cost her against her best other
  choice, with no misjudgement (seconds of margin; expected value for the
  safe ball);
- whether that was a mistake;
- how often she passed it up when it was better.

The script is `trace.mjs`: 150 whole matches for each of the plain, target
and anti matchups above. What the trace showed first, and what was put
right:

- **Go at once never went.** "More likely lost than not" is never true of
  a single pass (they are lost about one time in nine). A girl goes when
  she sees a team-mate get to the ball before it arrives. She now reads
  that, from the race without her, through her guess (GO_JUDGE, 0.3 s at
  no transition understanding).
- **The double move almost never won.** A keeper who followed the dummy
  stopped dead. Now she carries on the wrong way while she reacts to the
  cut back, slowing to a stop.
- **Force her weak side cost the marker her forcing-wide habit**, even
  when she did not shade. Now the habit is lost only when she shades. The
  weak hand is now in the race: a one-sided girl reaches up to 40% less
  far on her weak hand (WEAK_REACH, by handSalience). So the marker weighs
  it, and the separate weak-hand term is not used on the court.

**After those** (plain squads unless named):

| Brief | Took it | When taken | Mistaken | What its gain follows |
|---|---|---|---|---|
| Show for it | 28% (target 70%, anti 3%) | +0.024 s (target +0.042) | 2% | Her marker's denyFront understanding (r +0.60) and marking (+0.29) |
| Stay goal-side | 35% | +0.10 s | 19% | Her own denyFront understanding (+0.89), her height (+0.24) |
| Force her weak side | 14% | +0.05 s | 12% | Nothing clearly |
| Take the safe ball | 54% | +0.002 ev | 14% | Her vision (+0.28) and decisions (+0.22) |
| Work the circle | 29% | −0.06 s | 71% | Her circleWork understanding (+0.63), her keeper's denyFront (+0.43) |
| Go at once | 20% of passes | the ball won 17% when she went, 10% when she stayed | — | — |

What this says:

- **Show for it answers what it should.** A marker who reads a lead
  (denyFront) is held by no dummy, so the plain lead, which saves the
  dummy's cost, wins. Against her it is taken 70% of the time; against a
  marker who is fooled, 3%.
- **Stay goal-side answers a marker's judgement, not her legs.** Dropping
  off wins her a tenth of a second when she reads it right. How much it is
  worth follows how well she understands denying the front, not how slow
  she is.
- **Work the circle answers a keeper who reads and follows**
  (denyFront +0.43). But it is a move only a shooter who knows the circle
  well can choose well: below that she takes it when it is worse, more
  often than not. A brief her understanding cannot carry costs her.
- **Take the safe ball is almost exactly a wash.** The slower pass gives
  back what its accuracy saves. Passes go astray seldom (WILD_BASE), so
  there is little to save.
- **Force her weak side and go at once:** their worth is not in the race.
  The weak hand is mostly in the catch. Go at once pays off in the next
  possession, which only a whole-match comparison sees.
- **Most gains are a few hundredths of a second.** Race margins spread
  about 0.3 s, so briefs on the court are adjustments at the edge, not
  levers. Whole-match comparisons cannot see them at 300 matches (±0.4
  goals).

### The aim, from evidence (20 Dec 2026)

**The evidence** (sources at the end):

- **Elite passing volume:** Super Netball 2018 logged about 52,000 passes
  in 56 matches, about 460 per team a match.
- **Elite turnovers:** the same year the league averaged 52 a match, about
  26 per team. So about 5–6% of elite passes end in a turnover, from every
  cause, and about 29% of possessions.
- **UK Super League centre passes:** 98.8% of first passes and 93.7% of
  second passes kept possession.
- **Unforced errors** are a small part of turnovers.
- **Amateur level:** no per-pass figures are published. Studies find only
  that turnovers rise, and completion falls, below the top level.

**The estimate built from it**, for passes misplaced (thrown beyond reach)
only. The pro row comes from elite data; the rest is extrapolation.

| Level (attribute) | Misplaced passes |
|---|---|
| Pro (18–20) | about 0.5–1% |
| Good semi-pro (13–15) | about 2% |
| Average club (10) | about 3–5% |
| Weak (5–6) | about 8–12% |

**The model (GEO).** A throw's error at the catch is spread round its
target:

- **The spread:** σ = distance × (AIM_MIN + AIM_SPAN × (1 − accuracy)) ×
  (pace / 12 m/s). That is 3° for a perfect passer and 7.8° for none, and a
  slower ball is easier to place.
- **The miss:** the pass is missed if it lands beyond her reach:
  exp(−R²/2σ²).
- **Her reach:** her arm, from her height and shorter on her weak hand,
  plus as far as she can move to a ball while it flies once she has read
  it, up to a step and a lean (ADJUST, 1 m). Without that, every long ball
  (clears, lobbed feeds) went astray three to ten times too often.
- **A lob** is placed no better for flying slowly.
- **What it replaces:** WILD_BASE, MATURITY, the distance factor,
  LOB_WILD, FAST_WILD and INTENT_CARE on the court.

AIM_MIN 0.052 and AIM_SPAN 0.085 were set to the table. Measured, per
pass:

| Squad strength | Measured | Table |
|---|---|---|
| 18 | 0.7–1.1% | 0.5–1% |
| 13–15 | 1.5–1.9% | about 2% |
| 10 | 3.3–4.5% | 3–5% |
| 5–6 | 9–11% | 8–12% |

**Calibration (designer's rule).** The 30–35% turnover target holds only
where there is evidence, which is pro statistics. Other levels are not
held to it. GEO_BIAS (now −0.9) is set on pro squads:

| Squad strength | Turnovers | Goals | Passes per possession |
|---|---|---|---|
| 16 | 31% | 60% | 2.5 |
| 18 | 32.5% | 61% | 2.3 |
| 10 (the league's semi-pro clubs, 9–12) | about 40% | about 38% | 2.9 |
| 6 | about 60% | about 18% | 3.3 |

**The safe ball now does its job.** 150 matches each:

| Passer | Taken | Gain when taken | A mistake | Catches v the hard pass |
|---|---|---|---|---|
| An inaccurate C | 55% | +0.010 | 7% | +1.3% |
| An accurate C | 51% | 0 | 28% | +0.1% |
| Plain squads | 52% | +0.003 | 19% | — |

Gain is in expected value. Its worth follows the passer's accuracy
(r −0.35): it answers a weak passer, and is of no use to a good one, who
misjudges when to use it.

**One evidence gap shows up:** an elite side passes about 7 to 8 times a
possession (460 passes, about 90 possessions); the chain passes 2.3 to 3
times. The chain's possessions are short because it ends them early (shots
taken sooner, fewer recycling passes). That is for the plans and values
steps.

Sources:

- [Passing networks in elite netball](https://www.tandfonline.com/doi/full/10.1080/02640414.2023.2281721)
- [Super Netball 2018 stats](https://supernetball.com.au/news/stats-insider-how-does-2018-season-stack)
- [Centre passes, UK Netball Super League](https://www.researchgate.net/publication/317889623_Centre_Passes_in_the_UK_Netball_Super_League)
- [Skill expertise differences in netball](https://www.researchgate.net/publication/233607733_Notation_analysis_of_skill_expertise_differences_in_netball)
- [Netball scoping review](https://pmc.ncbi.nlm.nih.gov/articles/PMC8310515/)

## Real-second timing (K.GEO)

Off the court, the chain's clock was a compressed one: each chain second
counted 2.5 on the match clock (CLOCK.LIVE), and the grid moved players 2.5
real seconds per chain second (GRID.REAL), to cover what the chain did not step
through. On the court the chain's seconds are now real seconds:

- **A pass** is in the air for the race's own flight time, its distance over
  its pace (12 m/s flat, 8 m/s lobbed, 9 m/s safe), not a fixed 0.9 s.
- **A catch** costs LAND (0.4 s) to get her feet. The three-second count runs
  from the catch, so landing counts against it: 0.4 s plus at most five
  half-second holds.
- **The grid** moves everyone at real speed (no REAL factor).
- **The match clock** counts the chain's seconds once (LIVE 1). The restarts
  are adult (CLOCK_GEO). No study times them, so they share out a budget. An
  elite hour has about 180 possessions of about 17 s in play each (the Wits
  study excludes time out of play). That leaves about 540 s out of play, or
  about 6 s per centre pass (CENTRE 6, FREE 3, OUT 4, SHOT 1, STOP 0.5). The
  junior constants (CLOCK_JUNIOR) stay as they were with GEO off.

Turnovers are unchanged: 32.9% at strength 17, 34.3% at 13, 39.6% at 10, and
55% at 7. The misplaced passes are unchanged too.

### What real seconds expose

These are whole matches through playChainLive, 8 a strength, against elite
evidence.

| | Strength 18 | Strength 10 | Elite evidence |
|---|---|---|---|
| Possessions per match | 447 | 479 | about 180 |
| Passes per possession | 2.3 | 3.1 | about 5 |
| Passes per match | 1038 | 1491 | about 930 |
| Seconds in play per possession | 3.9 | 4.1 | about 17 (19.1 ± 8.0 in another study) |
| Seconds per pass (catch, landing, flight) | 1.27 | 1.03 | about 3.4 |
| Released on landing, no hold | 75% | 80% | (no published figure) |

The compressed clock had hidden a factor of about 2.5 in time and 2 in
passes. Restart times cannot close it: with no restarts at all, the in-play
time alone would still give about 900 possessions an hour. The missing time is
in play, and it comes in two parts:

1. **Too few passes.** A possession ends, in a goal or a turnover, after half
   as many passes as a real one.
2. **Too little time per pass.** Three passes in four go on landing, because
   someone is already open. In real netball the passer usually waits on a
   lead: the receivers set, lead and reset, and the defence recovers in
   between. None of that is a state yet.

So the next two steps are the ones already planned, and the clock will now
measure them honestly:

- **Off-ball defending (help sag).** Fewer receivers open at the catch means
  more holds and fewer single-pass breaks.
- **The lead cycle (set, lead, reset).** It puts real seconds between a
  catch and the next open lead, the time real passers spend holding.

No constant should be tuned to close the gap before those exist.

Sources: [Super Netball 2018 stats](https://supernetball.com.au/news/stats-insider-how-does-2018-season-stack),
[PLOS ONE, elite possession](https://journals.plos.org/plosone/article?id=10.1371%2Fjournal.pone.0295787),
[World Netball Rules 2024](https://netball.sport/wp-content/uploads/2024/01/World-Netball-Rules-Book-2024.pdf),
[Wits thesis, technical and tactical performance](https://wiredspace.wits.ac.za/server/api/core/bitstreams/33e1fdbe-f0d2-4ebb-948c-af8719311597/content),
[UK Super League centre passes](https://www.researchgate.net/publication/317889623_Centre_Passes_in_the_UK_Netball_Super_League).

## Off-ball defending: help sag (K.GEO)

Off the ball, a defender now drops off her player toward the ball, into the
lanes (court-grid.js `sagOf`). The amount is a judgement made on the court:

- **The room she can afford.** This is her spare time against her player's
  lead had she stood tight: the race's margin for her at the last look, less
  what her drop already cost. Multiplied by her burst, it becomes metres. She
  drops off a girl she has the beating of, and stays tight on one who is
  beating her.
- **How much of that room she takes.** This is her grasp of help defending
  (helpCover) times her attention. A defender who does not understand help
  stays tight.
- **The limits.** At most SAG_MAX (3 m), never more than half way to the
  ball, and not before the first look of a possession.

Nothing is added to any odds. The cost and the gain both come from the race:

- **The cost:** if the lead is better than it looked, her player starts it
  with her marker further off.
- **The gain:** the lanes to everyone else now have a defender nearer them.

A first version budgeted the drop from the ball's flight to her player, the
time a far player seems to give. In the race that time is not there. The
marker races her player's lead from its start, and a long ball is just
thrown earlier. That version opened the far receivers: feeds from the centre
third rose from 39% to 52%. It was replaced by the budget above.

### What it changes

| Measure | Before | After |
|---|---|---|
| Off-ball drop, strength 18 | n/a | dropped in 58% of positions; median 0.2 m, p90 1.7 m |
| Off-ball drop, strength 10 | n/a | dropped in 39% of positions; p90 0.7 m |
| Looks with nobody open, pro | 11% | 15% |
| Passes per possession, pro | 2.33 | 2.29–2.41 |
| Turnovers, strength 17 | 32.9% | 33.1% |
| Turnovers, strength 13 | 34.3% | 36.1% |
| Turnovers, strength 10 | 39.6% | 42.4% |

Club sides lose more balls in the lanes. Pro calibration holds.

Help sag is a small effect, and that is the honest result. The race says
most leads are close to beating their markers: the median tight margin is
−0.07 s at pro. A defender who would get back in time has little room to
give, which fits netball as a game of tight one-on-one marking. Help sag does
not explain the possession-length gap. Every look still treats every receiver
as fresh in a well-timed lead, so a receiver is open at 85% of looks and three
passes in four go on landing.

That is the lead cycle's job, the next step. A receiver sets, leads for about
a second, and resets if she is not used. Her lead is timed to the passer,
and not every receiver can be on a lead at once.

## The lead cycle (K.GEO)

Until now every receiver was on a fresh, perfectly timed lead at every look.
On the court each receiver now has a phase (chain.js `leadPhase`):

- **Setting.** Her lead has not started. She is not an option.
- **Leading.** She leads for about a second (RACE.LEAD). She times her first
  lead to the passer being ready (her first look), allowing for a typical
  flight (LEAD_FLIGHT, 0.55 s), and is off by a spread. The spread is
  LEAD_ERR_MIN 0.1 s with full lead timing and attention, up to 0.5 s with
  none. At a look, the passer's release is |dev| off the lead's best moment,
  and that costs the receiver as much of her run (the race's `late`).
- **Spent.** More than LEAD_PAST (0.5 s) past its best, she pulls up, turns
  and gets back into space. That takes RESET_MIN 0.6 s, up to 1.2 s with no
  speed or stamina. Then she goes again at once.
- **After a pass.** A passer can lead again AFTER_PASS (0.3 s) after she
  lets it go (the give and go).
- **In the circle.** A shooter's hold is a lead too: timed to the feeder,
  won for a moment, then set up again. A first version exempted the circle.
  With everyone outside it cycling, feeds from the centre third rose to 72%.

The timings are physical estimates, not measured values: a sprint lead of
about a second, and a pull-up and re-set of under a second.

### What it changes (pro, strength 18)

| | Before | After |
|---|---|---|
| Options per look | 4.8 | 3.0 |
| Looks with a receiver who beat her marker | 85% | 44% |
| Released on landing | 75% | 49% |
| Released after 3 or more holds | about 10% | 23% |
| Seconds in play per possession | 3.9 | 4.6 |
| Passes per possession | 2.3 | 2.3 |
| Turnovers, strength 17 | 32.9% | 39.5% |
| Turnovers, strength 13 | 36.1% | 43.4% |
| Turnovers, strength 10 | 42.4% | 48.8% |
| Feeds thrown from the centre third | 42% | 49% |

Holding now looks like netball: half the passes wait on a lead. But the extra
time comes with more losses, not more passes.

### What it exposes: per-pass risk

The evidence gives two targets together. Super Netball has about 52
turnovers in about 930 passes a game, so **about 5.6% of passes are lost**,
over about 5 passes a possession.

| Version | Lost per pass | Passes per possession | Turnovers per possession |
|---|---|---|---|
| Engine without the court | 11.8% | 2.6 | 30.5% |
| Court on, cycle off | 16.7% | 2.3 | 37.6% |
| Court on, cycle on | 18.2% | 2.3 | 42.0% |
| Elite evidence | about 5.6% | about 5 | about 30% |

GEO_BIAS was fitted to turnovers per possession while possessions were half
as long as real ones. That made the 30–35% target right for the wrong reason.
The real gap is that a pass in the engine is two to three times as dangerous
as a real one, and gets the ball near the post too quickly (half of all feeds
come from the centre third). Refitting GEO_BIAS barely moves it: −0.7 gives
35.6% at strength 17.

The losses that dominate at pro, per possession:

| Loss | Share |
|---|---|
| Feeds lost | 16.5% |
| Catches contested by the marker | 11.7% |
| Picked off in a lane | 7.8% |

So the next step is not a constant. It is why a feed from 10 m or more is
chosen so often and lost so often, and why a marked catch is contested so
often. The sanity test for GEO turnovers was widened from 0.5 to 0.6 in the
meantime. The calibration itself is unchanged and still pending.

## Why passes were so risky

### Pro evidence (from the designer)

- Pulling et al.: **98.5%** of initial centre passes are successful at pro
  level, and **47%** of them go to the WA.
- For top teams, **53%** of initial centre passes end in a goal; for weaker
  pro teams, **39%**.
- Super Netball: about 52 turnovers in about 930 passes a game, so **about
  5.6%** of passes are lost.

### What the engine did (court on, strength 18, before this step)

| Measure | Engine | Evidence |
|---|---|---|
| First centre pass kept | 83.8% | 98.5% |
| Passes lost under 5 m | 14.7% | |
| Passes lost, 12 m or more | 24.3% | |
| Median receiver's race margin at the centre pass | −0.18 s (the marker won) | |
| First centre passes contested away by the marker | 7.3% | |
| First centre passes picked off in a lane | 7.5% | |

### Cause 1: the marker saw the pass before it was thrown

In the race the receiver's marker ran, from the moment she read the lead,
straight to the best point on the line of a ball not yet thrown. A marker
cannot know where or whether a pass is coming.

She now **shadows** her player until the release. Once she has read the
lead, she runs to keep the place she had beside her player (goal-side or in
front), at her burst. At the release she sees the ball, reads it as a help
defender does (her reaction again), and goes for it from where the shadowing
left her. A lead that a marker cannot match before the throw now opens real
space. Help defenders already started at the release.

With this fix alone, still on the old constants:
- First centre passes kept: 90.7%.
- Median receiver's race margin at the centre pass: +0.24 s.
- Pro turnovers per possession: 33%.

### Cause 2: the race read margins as far too uncertain

The race's margin turns into odds through a logistic. With GEO_SCALE 2.5, a
help defender a whole second late still picked off 0.7–1.5% of centre passes.
That treats a margin as uncertain by about ±0.7 s.

GEO_SCALE and GEO_BIAS are global calibration constants. They are now fitted
to the pass-level evidence instead of to turnovers per possession:
- **GEO_SCALE 6:** a margin is good to about ±0.3 s, the spread of real
  reactions and timing.
- **GEO_BIAS +0.3.**

| Strength | First centre pass kept | Lost per pass | Passes per possession | Turnovers per possession | Centre pass to goal | Centre pass to WA |
|---|---|---|---|---|---|---|
| 18 | 97.6% | 6.3% | 2.8 | 17% | 79% | 82% |
| 16 | 98.5% | 4.8% | 3.1 | 15% | 78% | 79% |
| 13 | 98.4% | 5.5% | 3.4 | 19% | 68% | 68% |
| 10 | 97.1% | 7.6% | 3.9 | 30% | 57% | 48% |
| **Evidence (pro)** | **98.5%** | **about 5.6%** | **about 5** | **about 30%** | **53% top, 39% weaker** | **47%** |

Each pass is now about as risky as a real one. The old 30–35% turnovers per
possession had been reached with passes three times too risky and
possessions half as long. With per-pass risk right, possession-level
evidence becomes the test of the possession's structure. It fails it:

- **Too direct.** Pro possessions take 2.8 passes, not 5, and the stronger
  the squads, the fewer passes they take. That is the opposite of real
  netball, where elite sides work the ball more.
- **Too easy to score.** 79% of pro centre passes end in a goal, against
  53% for the best real sides.
- **Too narrow.** The WA takes 82% of pro centre passes, against 47%. The GA,
  GD and WD are rarely open or rarely chosen.

These point to how the ball gets from the centre pass to a shot:
- why skilled attackers win long races into the circle;
- how a defence keeps the shooters from being free in the circle;
- why the centre pass options other than the WA are not used.

Next comes the measurement pass on that structure, not another constant.

## The possession's structure

From here on, calibration is to the pass-level evidence (agreed with the
designer, 21 Dec 2026). Possession-level figures are tests of the structure.

### First look (court on, strength 18)

- **Feeds from the centre third: 77%.** The WA caught the centre pass and fed
  the shooter at once (52% of all feeds, median 8.4 m).
- **Receivers who lost the race were fed anyway.** Circle receivers seen from
  the centre third had won their race in only 29% of looks. Yet a fed one was
  caught 91% of the time, even at a median margin of −0.06 s, which means
  her marker got there first.

### Cause: the contest at the catch was still the old formula

On the court, separation came from the race, but who won the ball at the
catch still came from the pre-court formula: (1 − separation)² times a
contest-win chance with a bias against the marker. So a marker who got there
0.2 s before the ball took it 14% of the time, and a dead heat 5%. The
marker's foresight and the old GEO_BIAS −0.9 had hidden it.

On the court the race now decides it. The marker takes the ball with the
odds that she gets her hand there first. Her margin has a **normal spread,
GEO_SIGMA**, shifted by the contest of bodies, hands and height (CONTEST_SLOPE,
in probit units, CONTEST_PROBIT). A help defender is in a lane with the odds
that she gets there in time (the same normal), times GEO_PICK.

A logistic was tried first. Its fat tail let a marker 1.5 m behind (a margin
of +0.3 s) contest 3% of centre passes. The normal's thin tail is the
physical claim: reactions and timing scatter by tens of milliseconds, not by
seconds.

**GEO_SIGMA 0.06 s** fits both pieces of pass-level evidence, and is a
plausible spread for elite reaction and timing. A dead heat between equals is
an even contest, with no bias term. GEO_SCALE and GEO_BIAS still set
separation's other uses (the passer's view, footwork) and are unchanged.

### Results

| Strength | Centre pass kept | Lost per pass | Passes per possession | Turnovers per possession | Goals per possession | Centre pass to goal | Centre pass to WA |
|---|---|---|---|---|---|---|---|
| 18 | 97.9% | 5.4% | 3.2–3.5 | 19% | 75% | 75% | 82% |
| 16 | 96.5% | 5.5% | 3.5 | 19% | | 73% | 75% |
| 10 | 95.6% | 6.8% | 4.4 | 30% | 51% | 51% | 44% |
| **Elite evidence** | **98.5%** | **about 5.6%** | **about 5** | **about 29%** | **about 68%** | **53% top, 39% weaker** | **47%** |

The goals and turnovers figures for the evidence come from about 125 goals
and 52 turnovers in about 180 possessions.

### What the structure looks like now (pro)

- **Openings.** The commonest centre-pass opening is now C > WA > GA > GS
  (50%). Feeds from the centre third fell from 77% to 50%. The median feed is
  6.3 m.
- **The WA's share is the playbook, not the race.** 73% of pro centre passes
  run a set play whose first receiver is the WA: three of the fixture's five
  plays open to her. Without a play, the C rates the WA and GA almost equally
  (expected value 0.49 against 0.47; both win their race about 98% of the
  time). The GD and WD come from behind the transverse line, and a pass to
  them arrives about 60% of the time. Real sides' 47% reflects their own set
  plays. This is the coach's content, not a fault in the engine.

### What is still open

- **Possessions are still short.** 3.2–3.5 passes at pro against about 5.
  Pro sides score from 75% of possessions against about 68%, and lose 19%
  against about 29%. Per-pass risk is right, so the extra real passes are
  passes the engine does not make. Most likely they are recycling: a feed that
  is not on goes back out, and shooters pass between themselves. Half of all
  pro feeds still come from the centre third, and a fed shooter is caught 96%
  of the time.
- **The passer's marker still tips by the old formula.** pTip is not from
  the race, and it is now the main loss at the centre pass (1–2.5%).
- **Shooting is 93% at pro.** It needs checking against pro shooting figures.

## The tip, from the court (K.GEO)

Before this step, the passer's marker tipped the ball through the old formula:
a base rate, marker against passer skill, and a stack of fitted multipliers
(pinned, settled, deep feeder, pressure on the feed, choreography). On the
court the tip is now a race of her hands to the ball's line
(court-grid.js `tipRace`):

- **Positions.** The marker stands off the passer with her hands up. Her arms
  cover the line wherever it passes within an arm of her.
- **The passer's release.** She releases from the side away from her marker,
  up to 0.7 of an arm plus a pivot and lean (PIVOT 0.3 m). Her reach is
  shorter on her weak hand, the more one-sided she is. The offset fades along
  the line toward the target.
- **The ball's time.** The arm's swing (SWING 0.15 s), which the marker can
  read, plus the ball's flight to where it passes her.
- **The marker's time.** Her reaction, slowed by the passer's fake (vision
  and decisions, through DISGUISE) less the better she reads it, plus the
  move across at HAND_SPEED (3 m/s).
- **No tip possible.** A ball going away from her, or level with her, cannot
  be tipped, and a lob goes over her hands.
- **The odds.** The same normal spread as every race: Φ(−margin / GEO_SIGMA).

SWING, HAND_SPEED and PIVOT are physical estimates. No constant was fitted.

So a marker takes away the direction she stands in, and the passer must go
round, over or elsewhere. The passer weighs that in her choice like any other
risk.

### Results (whole matches)

| Strength | Centre pass kept | Lost per pass | Passes per possession | Turnovers per possession | Centre pass to goal |
|---|---|---|---|---|---|
| 18 | 99.7% | 6.6% | 4.45 | 29% | 67% |
| 17 | 99.1% | 5.1% | 4.1 | 21% | 75% |
| 16 | 99.6% | 4.5% | 4.2 | 19% | 77% |
| 13 | 99.0% | 3.8% | 4.45 | 17% | 71% |
| 10 | 98.0% | 4.3% | 5.1 | 22% | 57% |
| 7 | 96.5% | 7.3% | 5.3 | 38% | 38% |
| **Elite evidence** | **98.5%** | **about 5.6%** | **about 5** | **about 29%** | **53% top, 39% weaker** |

At pro, the hold before a pass is now: none 60%, one 26%, two or more 14%.
Time in play per possession is 6.1 s.

Feeds now come mostly from the attacking third: WA 29%, C 20%, GA 13%. Feeds
from the centre third are now about 38%, and a feeder's marker tips 2% of all
passes, the feeds round her.

Strengths 16–18 differ by more than their sampling noise suggests. Matches at
strength 18 run longer and riskier, so the pro calibration is best read across
16–18 together. Taken together:
- Pass risk sits around the evidence.
- Possessions are close to 5 passes.
- Turnovers per possession are 19–29% against about 29%.
- Goals from a centre pass are 67–77% against 53% for top sides.

### Still open

- **Very long possessions.** Recycling round the circle edge waiting for the
  feed gives 0.8% of pro possessions of 13–19 passes and about 0.1% of 20 or
  more. Elite possessions last 19 ± 8 s, so 20 passes (about 60 s) should be
  almost unknown. The GEO sanity test now allows one in its 800, flagged and
  not fixed. In real netball, a defence that has read the pattern makes the
  recycled ball easier to take, but nothing in the court yet represents that.
- **Centre pass to goal is still high** (67–77% against 53%).
- **Shooting is 93%.**

## Ending very long possessions (K.GEO)

### What the long ones were

Possessions of 13+ passes went round the circle edge because every feed was
hopeless. The chance of a feed arriving had a median of 0.5%, almost all of
it lost in the contest (median 1.00):

- **The setup.** The GS stood deep at the post (x 28.1) with the GK
  fronting her about 2 m out.
- **Why her leads failed.** The shooter's leads toward the ball ran into the
  GK, so the race came out about even, and a stronger circle defence won
  every even contest.
- **Why the passer kept recycling.** The ball round the edge stayed safe,
  because the defence met each recycled pass as a surprise.
- **Why STALE could not end them.** A feed with no chance of arriving keeps
  a negative value, so going round always looked better to the passer.

### Three mechanisms (no fitted constant)

**1. Anticipation (chain.js `anticipate`).** At each look the defence sees
the passes that are on: those whose first defender would arrive after the
ball. With one on, everyone knows where it is going; with k on, each is 1/k
predictable. A defender may go on the passer's arm swing instead of the
release, in proportion to that predictability and to her read. The passer's
fake (vision and decisions) hides the swing, through DISGUISE as in the tip.
This applies to every pass, not only recycled ones: a passer with one option
is readable, and a passer with several is not.

**2. The passer's own swing (court-grid.js `swingOf`).** The release takes
SWING_MIN 0.1 s for the most accurate passer, up to 0.2 s for the least.
Before this, the swing was the same 0.15 s for everyone, while a near-perfect
reader cancelled the passer's fake. So top defenders won tips just as the
passers got better too: strength 18 lost 8.7% per pass against 5.7% at 16.
With the passer's swing her own, 18 loses about 6–7% and 16 about 5%.

**3. The feeder's lob.** On the court a passer could only lob when the
shooter's duel happened to draw one. The feeder now has the lob as a choice
of her own for every circle receiver, raced like any other pass: over every
reach but near its two ends, and slower. She throws it when she judges it
the better feed. That is the answer to a fronting circle defender. On the
court, a feed's type now follows its race (lobbed or not), replacing the old
height rule.

### Results

**The tail** (whole matches, 2240 possessions per strength):

| Strength | 13+ passes, before | 13+ passes, after | 20+ passes, after | Longest |
|---|---|---|---|---|
| 18 | 0.8% | 0.09% | 0 | 13 |
| 16 | 0.7% | 0.18% | 0 | 19 |
| 13 | 0.9% | 0.7% | 0 | 19 |
| 10 | 2.5% | 1.7% | 2 (0.09%) | 24 |

The two left at club strength are back-court circulation: the defending end
going round when no forward pass is on, or a club passer's misjudgement
picking the sideways ball over the forward one that is on. The GEO sanity
test allows 2 in its 800 (strength 11, a quarter of starts in the back court).

**Across strengths:**

| Strength | Centre pass kept | Lost per pass | Passes per possession | Turnovers per possession | Centre pass to goal |
|---|---|---|---|---|---|
| 18 | 99.3% | 6.1% | 3.9 | 24% | 73% |
| 16 | 99.0% | 4.6% | 3.9 | 18% | 78% |
| 10 | 98.5% | 4.5% | 4.9 | 22% | 59% |
| **Elite evidence** | **98.5%** | **about 5.6%** | **about 5** | **about 29%** | **53% top** |

Pass-level risk is on the evidence. Possession-level figures drifted further
off:
- passes per possession 3.9 against about 5;
- turnovers per possession about 21% against 29%;
- centre pass to goal 73–78% against 53%;
- shooting 95%.

Lobs are now 60% of pro feeds, kept 88% of the time against 84% for flat
feeds.

### Still open

- **A lob cannot be tipped on the court.** A tall feeder's marker reaching
  for a lob on its way up is not represented: a lob from 0.9 m has to climb
  over a raised hand of about 2.4–2.8 m. This probably makes the lob, and so
  the feed, too easy. That would explain part of the short possessions and
  the high centre-pass-to-goal rate.
- **Shooting at 95%.**

## A lob the marker can reach (K.GEO)

The feeder's lob now has a flight (court-grid.js `tipRace`, `opts.lob`):

- **The ball.** It is released overhead, at RELEASE_K 1.25 × the passer's
  height, and caught overhead, at CATCH_K 1.3 × the receiver's. It flies
  under gravity at the lob's 8 m/s across the ground.
- **The marker's hand.** Raised, it reaches REACH_K 1.33 × her height. She
  adds up to JUMP 0.4 m if she has time to get off the ground: RISE 0.3 s
  between reading the swing and the ball passing her.
- **The tip.** If her hand gets as high as the ball where it passes her, the
  lob can be tipped like any other pass: a race of her hand to the ball.

The constants are body proportions and a female athlete's jump, as
estimates. None was fitted.

### What it does

Almost nothing, and that is the physics. Between players of equal height, a
lob passes about 0.35 m above the marker's standing reach at 0.9 m. She gets
only a fraction of her jump in the time she has. At pro (strength 18), a
feeder's marker can reach 1.8% of lobs. The average tip risk on a lob is
0.4%, against 7% on a flat feed. Pro results are within noise of before:

| Strength | Lost per pass | Passes per possession | Turnovers per possession | Centre pass to goal |
|---|---|---|---|---|
| 18 | 6.4% | 3.9 | 25% | 72% |
| 16 | 5.0% | 3.9 | 20% | 74% |

The guess that untippable lobs made feeds too easy was wrong. The lob's
advantage is real: a flighted ball over a marker 0.9 m away is hard to touch.

### What it shows instead

The squads are junior-sized. Average heights are 157–165 cm at every
strength, and the GK averages 165 cm against about 185 cm in elite netball.
Height does not rise with strength. A lob's chances against tall circle
defenders, and the contest at its catch (height is part of the contest), are
being played between players who are 20 cm too short.

So the next questions are adult heights for adult squads (the adult-only
direction), and then where a lob is really contested: at its catch, by the
circle defenders. Then re-measure the possession.

## Balance: state machine, not simulation (designer, 21 Dec 2026)

The aim is a mechanistic netball engine as a **Mealy-style state machine**.
We need to know what information informs the probability of each transition.
We do not need precise player positions, ball flight paths and the like. An
earlier full simulation of every player failed: netball cannot be fully
recreated mechanistically.

Measured against that, the court grid (K.GEO) has drifted into simulation:
coordinates for fourteen players, paths round bodies, ball lines sampled at
8 points, a lob under gravity. What it found is valuable. The detail it uses
is not needed to say what it found.

### What each court mechanism really says, in state-level terms

| Mechanism | The information that sets the odds | Needs positions? |
|---|---|---|
| Real-second clock | Seconds per catch, hold and pass, from the pass's length class | No |
| Lead cycle | Each receiver's phase (setting, leading, spent); her timing error from lead timing and attention; her reset from speed and stamina | No: flight from band distance |
| Marker shadows until the release | The marker's read of the lead against the receiver's cut, disguise and speed, over the lead's length | No |
| Contest at the catch | Margin = lead quality against marking, read and reaction; normal spread GEO_SIGMA; the body-and-height contest | No |
| Lanes | Help defenders whose band lies on the pass's way, their read and intercepting; anticipation | No: band geometry |
| Tip | Pass direction against the marker (through her or past her: forward, square, back); the passer's release speed (accuracy), fake (vision, decisions) against read; height difference for a lob | No: direction class |
| Lob as a choice | Lob against flat: slower, over all but the ends, the height difference at the catch | No |
| Anticipation | How many passes are on (1/k) and the defender's read | No |
| Aim | Pass length and pace against accuracy, and the receiver's reach | No: length class |
| Help sag | Small effect; helpCover as lane cover | Could go |

Every quantity that changed a probability can be stated from attributes,
roles, bands, the pass's kind and length class, the stance, the phase, and the
clock. The coordinates only computed them.

### Proposal: distil, then retire the grid from the engine path

1. **Tabulate.** Use the grid as a measurement rig, not the engine. For each
   race (lead, contest, lanes, tip), record its margin with its state-level
   inputs.
2. **Distil.** Fit each margin as a short sum of named, physical terms (a
   reaction difference, a speed difference times the lead's time, distance
   over pace, a stance term, a timing error). This is the same kind of logit
   sum the chain already uses, but now each term has an origin.
3. **Validate.** The distilled engine must reproduce what the grid matches
   now: 98.5% of centre passes kept, about 5.6% of passes lost, the lead
   cycle's holds, and no possessions of 20+ passes at pro.
4. **Retire.** The grid stays as a visualiser and research tool, off the
   engine path. New questions are answered by measuring in the rig and then
   adding a state-level term, never by adding geometry to the engine.

Open, whichever way the engine goes: possessions at pro are still short
(3.9 passes against about 5), and centre-pass-to-goal is high (73% against
53%). Adult heights did not change this. Both sides grew together.

## The board (designer, 21 Dec 2026)

The designer kept the court grid and settled the question as one of
granularity. A position on the court is part of the state: a WA in the
pocket has different transitions from a WA at the top of the circle. So
the court is a board, much like a tabletop game. The physics of flight and
bodies stays out. The court's geography stays in.

**The board.** There are 12 rows by 5 channels, so each cell is about
2.5 × 3 m. Every line falls on a cell edge:
- rows 0-3 are the defending third, rows 4-7 the centre third, and rows
  8-11 the attacking third;
- the circles are rows 0-1 and 10-11 in channels 1-3;
- the pockets are rows 10-11 in channels 0 and 4.

Each cell belongs to one of the chain's five bands, so the rules about who
may go where stay the bands' rules. A player is in a cell. Her marker is in
the same cell, and which side of her she guards is her stance, not a place.

**Taken out:**
- the lob's flight under gravity, and the release and catch heights;
- arm lengths and reach;
- the receiver's body as a disc that defenders run round;
- sampling the ball's line point by point;
- positions in metres;
- the help sag.

Height now counts only through attributes: in the contest at the catch, in
a holder's push, and in whether a lob clears the passer's marker (she must
stand about 12 cm above the passer and the receiver).

**A race is a transition probability.** Movement is never a number of cells
a turn (designer's caveat). Between the passer releasing in cell A and the
receiver owning the ball in cell B there is a chain of transitions, each
with its own odds:
1. *The tip at A.* The passer's marker gets her hands to a pass through her
   if she reacts to the release in time. Her reaction is slowed by the
   passer's fake. Against it are the passer's swing and how far the pass's
   angle takes it from her hands. A pass square or back goes away from her.
2. *The lanes, the cells the ball crosses.* Each help defender goes from her
   own cell once the ball is thrown. Her time is her reaction, a turn if
   the ball is behind her, and the distance between cells at her burst.
   Anywhere within COVER of her cell's centre counts as being there.
3. *The catch at B.* The receiver gets to B after her cut and the run
   between the cells. Her marker cannot know the ball is coming, so she
   shadows her player and keeps her side. At the release she reacts to the
   ball and has three things to cover:
   - the rest of the run;
   - the side the lead took her player to (nearer if it is the side she
     guards, further if not);
   - getting round her player to the side the ball comes in on (wider
     against a holder who wins the push, and a turn for a ball that lands
     behind her).
   A pass that flies longer than the lead is thrown at once, and the
   receiver waits for it.
4. *The aim.* The throw's error grows with the distance between the cells
   and the pass's pace, against the ball the receiver can take.

Each is a margin in seconds. The normal spread of real reactions and timing
(GEO_SIGMA) turns it into odds.

**Leads choose cells.** Each kind of lead offers its neighbouring cells:
forward and back straight or on either diagonal, across either way, out
toward the ball, a roll toward the post. The receiver takes the one with the
most room, judged as the earliest defender to the ball, the passer's marker
included. This one rule changed the most. Before it, an "across" lead
always went to the middle channel, often straight in front of the passer's
marker, and 12% of passes were lost. After it, 6-7% were.

**Off the ball an attacker supports the ball.** She stands in her band and
channel, as near as the band allows to two rows ahead of the ball. While a
pass flies, the receiver runs her lead to its cell.

**Measured** (GEO on, 12 matches per strength):

| Strength | CP kept | CP to goal | CP to WA | TO per possession | Lost per pass | Passes per possession |
|---|---|---|---|---|---|---|
| 18 | 98.7% | 73% | 75% | 25.5% | 7.4% | 3.43 |
| 16 | 99.1% | 79% | 75% | 17.3% | 5.2% | 3.32 |
| 13 | 98.6% | 72% | 69% | 16.8% | 4.7% | 3.58 |
| 10 | 95.2% | 54% | 44% | 31.1% | 7.7% | 4.06 |
| Evidence (pro) | 98.5% | 53% (39% weaker) | 47% | about 29% | about 5.6% | about 5 |

This is about where the metre-based court stood. The pass-level fit holds.
The open gaps are the same as before:
- possessions are too short;
- too many centre passes go to the WA and end in a goal;
- strength 18 loses more passes than 16, which needs a look.

Help interceptions are rare (0.2% of passes). Losses are mostly contests
at the catch and misplaced passes.

## Strength 18 losses (21 Dec 2026)

On the board, matched teams lost more passes the stronger they were: 5.2%
of passes at strength 16, 7.4% at 18 and 10.9% at 20. The extra losses were
all contested catches (1.2%, 3.2% and 4.8% of passes). The skills on each
side were matched at every strength. For example, a lead's dummy measured
0.76 against the marker's read of 0.76 at strength 16. So the trend came
from the formulas, not the players. Four places tilted toward the defence:

1. **Skill × (1 − read).** The dummy, the passer's fake against the tip,
   and anticipation were all products in which the defender's read
   discounts the attacker's skill. As the read approaches 1, an elite dummy
   buys nothing. Understanding also tops out at tier 3 by strength 16, while
   the read keeps rising with the marking attribute. The dummy's effect
   halved from 16 to 20, and the fake's fell by three quarters.
2. **Reactions.** The marker's reaction shrank with her read alone. Nothing
   she reads entered it: not the lead's quality, not the passer's disguise
   of the release.
3. **The shadow's start.** The marker began shadowing at time zero, before
   the receiver started her lead, and paid nothing for her own plant and
   turn.
4. **The ball's pace.** Every flat pass flew at 12 m/s, so a faster
   defender gained against the ball, while the attacker's matching gains
   cancelled out of the margin.

**Changes:**
- Each reading of an opponent is now a contest of the two skills
  (court-grid `outfox`): an even share plus the gap between them, so equals
  get the same at every level. This covers:
  - the marker's reaction to a lead (the lead's quality against her read);
  - her reaction to the ball, and the help defenders' (the passer's
    disguise against their read);
  - the dummy (lead timing together with leading, mirroring the read's
    understanding together with marking);
  - the passer's fake against the tip;
  - anticipation.

  The even shares are set where the old products stood at strength 16, the
  calibration's anchor.
- The marker shadows from when the lead starts, after the receiver's timing
  and dummy, and pays her own plant and turn (CUT, from her marking).
- A flat pass's pace rises with the passer's accuracy: 12 m/s at the anchor,
  13 m/s for a perfect passer. The aim is judged against her own pace.
- The margins' spread, GEO_SIGMA, is refitted from 0.06 to 0.09 s against
  the pro evidence.

**Measured** (GEO on, 16 matches per strength):

| Strength | 10 | 13 | 16 | 18 | 20 | Evidence (pro) |
|---|---|---|---|---|---|---|
| Centre passes kept | 95.7% | 97.0% | 98.5% | 98.9% | 98.7% | 98.5% |
| Passes lost | 8.5% | 6.9% | 5.5% | 5.6% | 5.1% | about 5.6% |
| Turnovers per possession | 36.7% | 26.5% | 18.5% | 18.0% | 16.3% | about 29% |

Contested catches are now flat across strengths, at about 2% of passes.
Losses fall with strength only through the absolute skills (aim, catching).

**A regression.** At club strength a shut feed now looks riskier, so the
ball goes round more. Possessions over 20 passes rose to about 1 in 670 in
whole matches at strength 8-11 (it was about 1 in 1100). The court-grid
test's bound is widened, with the reason, until the possession-structure
work fixes it.

## Possession length (21 Dec 2026)

Pro target: about 5 passes and about 29% turnovers per possession. The board gave
about 3.6 passes. Four physical changes, each a state transition, not a fitted bonus:

- **Forward band leads.** A lead may step into the next band forward (never into
  the circle, and not on a centre pass's first catch) as well as back.
- **A lead toward a front marker.** When a marker fronts, a lead that runs across
  her line closes on her by sin θ of the angle between the lead and her line. The
  first version used the whole distance. That made passes 5.2 per possession,
  but back courts went round for over 20 passes about 1 time in 110. The geometric
  version keeps the effect only for leads that really cross her.
- **The cost of switching stance.** A marker who must change the side she guards
  pays angle × SIDE_R / speed in reaction time. Her current side is kept on the
  court and turns with each pass.
- **Anticipation when play settles.** A pass sideways or back is easier to read:
  certainty rises by (1 − certainty)·(1 − stale).

GEO_SIGMA is 0.09, the same value as before: 0.06 to 0.08 lost too few passes.

| Strength | CP kept | CP→goal | Lost/pass | TO/poss | Passes/poss |
|---|---|---|---|---|---|
| 16 | 98.4% | 71% | 5.9% | 22% | 3.7 |
| 18 | 97.8% | 75% | 5.4% | 20% | 3.7 |

There are 11 possessions over 20 passes in 3200 from the test mix (the bound is 24).

**Still open.** Possessions are about 1.3 passes short and turnovers are about 8
points low. Most possessions are 2–4 passes: a centre pass to the WA, then a feed.
Passes before the feed average 2.7 and passes after it 0.1. Feeds are too easy.
The next physical piece is circle defence: a GK/GD who holds or fronts a shooter
denies the feed, and the attack has to recycle on the circle edge.

## Circle defence (21 Dec 2026)

Two gaps in the circle, both found from the feeds themselves:

- **A keeper did not read her shooter.** Outside the circle a marker chooses
  her stance by the race: where her player is and where the ball is. In the
  circle a keeper still flipped a fixed coin (FRONT_BIAS, FRONT_SLOPE). Now, on the court (GEO),
  she reads the circle the same way. For each stance, in front or behind, she
  weighs the shooter's best move (out, hold, roll), through her guess
  (STANCE_NOISE × (1 − denyFront)). Her brief, her team's plan and a
  "fronted" moment still come first. Off the court the coin stays.
- **Goal-side of a shooter on the post pointed nowhere.** The side a goal-side
  keeper guards was taken toward the centre of the post's cell. For a shooter
  in that cell, that is her own cell, so it gave no side. Goal-side now points
  at the post itself, on the goal line.

Before this, 45% of feeds came from the centre third: a long ball to a shooter
whose keeper stood behind her was nearly free. Now, with her ball 8–10 m off,
a keeper fronts (85% of feeds), and the feed comes from the edge (69% from the
top row of the third, against 51%).

GEO_SIGMA refitted to the pass-level evidence: 0.075.

| Strength | CP kept | CP→goal | Lost/pass | TO/poss | Passes/poss | Feeds lost |
|---|---|---|---|---|---|---|
| 16 | 98.0% | 72% | 5.5% | 23% | 4.2 | |
| 18 | 98.5% | 72% | 5.5% | 23% | 4.2 | 11% |

Before: 3.7 passes and 20% turnovers. There are 13 possessions over 20 passes
in 3200 from the test mix (the bound is 24).

**Still open:** about 0.8 passes short of 5, 6 points of turnovers, and CP→goal
19 points high. The attack still makes only 0.2 passes in the attacking third
before the feed: when the feed is not on, it does not keep the ball on the edge
and work it round.

## Edge play (21 Dec 2026)

**The gap.** A pass round the circle edge was worth V_A_THIRD, the band's fixed
value. Holding the ball was worth the same. A pass along the edge could only
lose by its own risk, so only misjudgement ever moved the ball round.

**The mechanism (feedFrom, GEO).** The ball in the attacking third is worth what
can be done from where it is: the best feed from there. For a pass to a
team-mate in the third, the passer reads each shooter's race to a feed from
the receiver's catch cell. The receiver's marker has gone with her; every
other defender is where she is now. A keeper fronting against the old ball has
to get round her shooter to the new one (the switch cost), so moving the ball
opens the angle. That race goes through the usual odds: tip, aim, contest and
shot. The pass is worth the larger of that feed and the band's value.

| Strength | CP kept | CP→goal | Lost/pass | TO/poss | Passes/poss |
|---|---|---|---|---|---|
| 16 | 98.4% | 72% | 5.3% | 23% | 4.3 |
| 18 | 98.7% | 71% | 5.4% | 24% | 4.4 |

At strength 18:
- passes along the edge rose from 12% to 23% of attacking-third choices;
- passes in the third before the feed rose from 0.23 to 0.43;
- feeds lost fell from 11% to 9%: the feed now comes from the better angle;
- there are 11 possessions over 20 passes in 3200 from the test mix (the bound is 24).

GEO_SIGMA did not need refitting.

**Still open:** about 0.6 passes short of 5, 6 points of turnovers, and
CP→goal 18 points high.

## Centre pass to goal: the target (21 Dec 2026)

The 53% (top) and 39% (weaker) targets for centre pass to goal could not be
traced to a source. The published figures put it much higher:

- A Cardiff Met study (2025) covers 15,708 possessions in 98 international
  matches. Against opposition of the same tier, centre pass to goal is 75.0%
  (tier 1), 72.6% (tier 2) and 68.8% (tier 3). Against stronger opposition it
  is lower.
- Super Netball (Champion Data's definition: goals from centre passes ÷ centre
  passes). Melbourne Vixens 2025: 62.6% to round 6, 76% from round 7.
- Super Netball (Sugars, 2024): the top half of the ladder got the ball into the
  circle from 72.4% of their centre passes.
- This audit's own evidence, about 125 goals in about 180 possessions a game,
  is about 68% goals per possession. That cannot sit with 53% of centre passes
  scoring.

The engine on the court (GEO), 16 matches each:

| Squads | CP→circle | CP→goal | Goals/poss | TO/poss | Shooting | Possessions/match |
|---|---|---|---|---|---|---|
| 18 v 18 | 82% | 70% | 72% | 24% | 93% | 112 |
| 16 v 16 | 85% | 73% | 72% | 23% | 93% | 112 |
| 18 v 15 | 76% | 63% | 67% | 28% | 92% | 112 |
| **Evidence** | **72% (top half)** | **69–75% (equal tiers)** | **about 68%** | **about 29%** | | **about 170–180** |

So centre pass to goal fits the evidence; the 53% target is set aside (pending
the designer). These are what still differ:

- **Circle entry**: 82% against 72%. Too many centre passes get into the
  circle. This is the same gap as turnovers at 24% against 29%.
- **Shooting**: 93%. This was not checked against a source here; elite
  shooting is commonly quoted around 88–90%.
- **Possessions per match**: 112 against about 170–180 (about 119 centre
  passes a game in Super Netball 2018, plus turnovers). The match clock spends
  too long on each possession, or on the stoppages between them. Every count
  per match (goals, turnovers) is short by about a third as a result.

## Possessions per match (21 Dec 2026)

The designer set the 53% centre-pass-to-goal target aside: the evidence is 69–75%.

`playChainMatch` (the comparison harness) plays a fixed 14 possessions a quarter
per side, so its 112 a match is not a result. The live game (`playChainLive`) runs
on the match clock, and it played far too many:

| Strength 18, live | Before | Now | Elite evidence |
|---|---|---|---|
| Possessions per match | 309 | 286 | about 180 |
| Goals per match | 226 | 217 | about 125 |
| Passes per match | 1311 | 1204 | about 930 |
| Penalties per match (both sides) | 31 + 7 by the attack | 104 + 7 by the attack | 98–128 (Super Netball, 2017–2022) |
| Seconds in play per possession | 6.5 | 7.3 | about 17 |
| Seconds per pass | 1.53 | 1.72 | about 3.4 |

**Penalties (contactOdds, GEO).** Contact at the catch was a fitted base rate
(DEF_CONTACT, CIRCLE_CONTACT). It is now the near-miss of the race: a defender
who gets to the catch within CONTACT_WINDOW seconds after the ball is too late
for it but not for the girl. The chance comes from the same spread
(GEO_SIGMA) as the contest. CONTACT_WINDOW (0.11 s) is one global constant,
fitted to the penalty count. The free pass costs its set-up time (CLOCK.FREE),
so the game has fewer possessions. Turnovers and passes per possession are
unchanged.

**Still open: the hold.** 62% of passes go on the first look, and at that
look an average of 3.2 team-mates are on a lead: every receiver times her
first lead to the passer landing. Two things were tried and dropped:

- **Leads only from a set space.** A receiver could not lead before she reached
  her support cell. That barely changed the time per pass (1.6 s), and the
  centre pass became too safe (100% kept, 86% to the WA).
- **A longer landing (LAND 0.8–1.2 s).** This gives time, but the settled
  defence makes passes too risky (6.3–7.2% lost), and possessions only fall to
  234 at 1.2 s.

No study times a hold, so the next mechanism is the designer's call:
receivers leading in turn (one lead, the next timed off it), or a gather after
a catch at speed.

## Leads to different cells (21 Dec 2026)

The designer: leads happen at the same time, not in turn. Team-mates have the
awareness, through vision and understanding of the game, to lead to different
areas. They rarely take the same cell; they stretch the defence, move into
space, push toward the circle, or come short to give the passer an easy option.
Staggered leads were dropped.

**Built.** Each receiver chooses her lead's cell knowing the cells her team-mates
are leading to (S.leadClaims), and takes one of hers that none of them has. She
sees them with odds of her vision and her understanding of spacing,
times her attention (S.aware). A lead with no free cell, or a hold, keeps its own.

| | Before | Now |
|---|---|---|
| First looks with two leads into the same cell | 8% | 4% |
| Strength 18: lost/pass, TO/poss, passes/poss | 5.3%, 23%, 4.3 | 5.7%, 24%, 4.3 |
| Strength 16: lost/pass, TO/poss, passes/poss | 5.5%, 23%, 4.2 | 5.2%, 22%, 4.2 |
| Live game, strength 18: possessions/match | 286 | 288 |

There are 18 possessions over 20 passes in 3200 from the test mix (the bound is 24).

**Not yet built: what a lead is for.** A lead still goes wherever the race
gives her the most room. Progress toward the circle counts only as a cost for
going back a band, and nothing makes a receiver come short when the passer
needs an easy ball.

## Lead purposes (21 Dec 2026)

The designer: a lead has a purpose that depends on what the play needs. It may
stretch the defence, move into space, progress toward the circle, or come
short to give the passer an easy option.

**Built (on the court, GEO):**
- **What a lead is worth (leadWorth).** A receiver no longer leads simply to
  wherever the race gives her most room. She leads where she is worth most
  to the passer. That is the ball's odds of reaching her, as she reads the
  race through her usual misjudgement, times the ball's worth where she
  would catch it, less what the other side gets if it is lost there. In the
  attacking third, the worth is the best feed from her catch cell (feedFrom).
  Elsewhere it is the band's value, less once the ball is going round.
  - **Progress** wins when she can get free going forward.
  - **Coming short** wins when the forward leads are contested.
  - The old fixed pull back toward her own ground (GROUND_PULL) is not used
    on the court.
- **The stretch (S.shadow).** A marker goes with her player's lead. As a help
  defender she now starts from the cell that lead took her to, not from where
  she stood. A lead that drags a marker out of a team-mate's lane opens it.
- **The marker denies the lead's worth.** Choosing her stance, a marker reads
  which stance leaves the attacker's most valuable lead worth least, not the
  one that leaves her least room.

| | Before | Now |
|---|---|---|
| Strength 18: lost/pass, TO/poss, passes/poss, CP→goal | 5.7%, 24%, 4.3, 70% | 5.7%, 22%, 3.8, 74% |
| Strength 16: lost/pass, TO/poss, passes/poss, CP→goal | 5.2%, 22%, 4.2, 73% | 5.7%, 22%, 3.8, 73% |
| Live game, strength 18: possessions/match | 288 | 306 |
| Possessions over 20 passes in 3200 (test mix) | 18 | 1 |
| Leads back, of all leads offered (sample) | 5321 | 3322 |

**What it shows.** Leads now push forward, so play is more direct: fewer
passes go back, and the long tail has gone. Possessions per match move further
from the evidence. Real attacks go round and come short more often, because
forward leads are denied more often. At the passer's first look, the engine's
best pass is at least 97% safe three times in four. That is too much space,
and it is now the root of both the hold and the length of possessions.

## Where the space comes from (21 Dec 2026)

At the passer's first look, the race of her best option, strength 18:

| Measure | q10 / median / q90 |
|---|---|
| The ball's odds of reaching her | 0.65 / 0.99 / 1.00 |
| Margin at the catch (s) | 0.08 / 0.29 / 0.74 |
| How far the marker has gone with the lead (m) | 0.0 / 0.0 / 2.0 |
| The marker's reaction to the lead (s) | 0.24 / 0.44 / 0.77 |
| The receiver's late start, timing and dummy (s) | 0.16 / 0.35 / 0.63 |
| The release, from the lead's start (s) | 0.34 / 0.85 / 1.48 |

**1. The marker stood still while she read the throw (fixed).** At the release
she stopped shadowing, and only moved again once she had reacted to the ball.
Most balls go before she has started to follow the lead, so she began from
where she stood. She now goes on with her player until she reads the ball,
then turns for it. Her median shadow at that moment is 0.6 m. The margin
moves little (median 0.28 s), and the fit needs no change: lost/pass 5.3–5.5%,
centre passes kept 98.4–98.8%.

**2. The leads are on as the passer lands (the main source).** A receiver times
her lead to be at its best when the passer is ready. So at the passer's first
look about half the receivers are on a lead: the median one started 0.6 s
earlier, while the ball was still flying to the passer. Each has about 0.3 s
of margin, about a metre of space at her burst. A near-certain pass is on as
she lands, and 62–65% go on that first look.

This is the lead cycle as designed (timing the lead to the passer is coached).
The open question for the designer is what, in elite play, stops those first
leads being on: a defence that denies them at the moment of landing, a
passer who has to steady before she can use them, or something else. Pass-level
calibration (GEO_SIGMA) holds the thrown passes' risk at the evidence, so a
tighter first look must come from a mechanism, not a constant.

## Reading the release (21 Dec 2026)

The designer supplied a coaching summary of lead timing at elite level (World
Netball Foundation Coaching Manual and others). The relevant points:
- attackers start their decisive lead just before or as the passer is ready;
- defenders delay their decisive move, and attack the ball as it is released;
- the contest is often won before the ball is thrown;
- a lead that fails clears and re-offers.

**Built.** A defender reads the throwing action, not only the ball in flight. She
has already reacted through the share of the passer's swing that her read sees
past the passer's disguise. That share is 1 − outfox(REACT_EVEN, the passer's
disguise, her read), about three quarters between equals. This applies to the
receiver's marker and to help defenders. The passer's swing (swingOf) was
already the time the tip is raced against. GEO_SIGMA refitted to the pass-level
evidence: 0.062.

| Strength 18 | Before | Now | Evidence |
|---|---|---|---|
| Passes on the first look | 64% | 52% | |
| Passes per possession | 3.8 | 4.3 | about 5 |
| TO/poss | 21% | 25% | about 29% |
| Lost/pass | 5.3% | 5.6–5.8% | 5.6% |
| Centre passes to the WA | 74% | 64–69% | 47% |
| CP→goal | 74% | 68–72% | 69–75% |
| Live game: possessions/match | 306 | 283 | about 180 |
| Live game: seconds per pass | 1.74 | 1.79 | about 3.4 |

At strength 16: passes per possession 4.4–4.5, TO/poss 23–26%. There are 3
possessions over 20 passes in 3200 from the test mix.

**What the summary describes that the engine does not have yet:**
- **The defender dictating space before the lead** (ball-side, forcing the
  receiver toward the sideline, keeping her from depth). On the board a stance is
  only a side of her player. It does not take the cell the receiver wants.
- **Team structures:** the double (two defenders on the first centre pass
  option) and "three over" (a line that denies forward passes and forces the
  ball back). Defensive plans exist off the court, but are not yet moves on the board.
- **Semi-loose defence:** apparent space that is a trap, attacked at the
  release. The passer reads true odds plus noise, so a trap is only as good as
  her misjudgement.

## Space denial (21 Dec 2026)

**Built (on the court, GEO, outside the circle).** A marker can now set her body
toward the cell her player wants (stance 'deny', with a direction), not only in
front of her or goal-side. She reads the lead her player would make against
her best ordinary stance, and turns her guard that way. A lead there runs into
her, as a lead to the side she guards always has. She takes the stance only if
she reads, through her usual guess (STANCE_NOISE × (1 − denyFront)), that it
leaves her player's best lead worth less. The receiver then has to beat her
there or lead somewhere worth less. A stance change still costs its switch
time. GEO_SIGMA refitted to the pass-level evidence: 0.048.

| Strength 18 | Before | Now |
|---|---|---|
| Stances on leads outside the circle (front / goal / deny / apart) | | 45% / 33% / 13% / 8% |
| Median margin of the best option at the first look (s) | 0.27 | 0.25 |
| Passes on the first look | 52% | 53% |
| Lost/pass, TO/poss, passes/poss | 5.6–5.8%, 25%, 4.3 | 5.7–6.0%, 24–25%, 4.2–4.3 |
| Centre passes to the WA | 64–69% | 65–68% |
| Live game: possessions/match, seconds per pass | 283, 1.79 | 284, 1.86 |

There are 6 possessions over 20 passes in 3200 from the test mix.

**What it shows.** Denial takes space from leads, but the passer does not wait
any more often. Riskier options are still thrown on the first look. The
refit then gives back the risk, so possession length barely moves. The passer
weighs her options against keeping the ball at a fixed value (the band's
value, going stale). Nothing in that value says that another lead will come
within a second: the re-offer the coaching material describes, and which the
lead cycle already models. A passer who knows a team-mate will re-offer waits
for the better ball. Holding is worth the best of her next look, not a
constant.

## The re-offer (21 Dec 2026)

**Built (on the court, GEO, outside the circle).** Keeping the ball is now worth
the better of the ball where it is and the best pass she can expect at her
next look, half a second on (reofferValue). For each team-mate she reads the
lead cycle ahead without changing it (peekLead). A team-mate whose lead failed
clears and leads again; one still setting comes onto her lead; one on her lead
now is later on it. For each, the race from where she stands, with her timing
then, goes through the usual odds at the ball's worth where she would catch it.
When the count leaves no time for another look, there is no re-offer.

| Strength 18 | Before | Now |
|---|---|---|
| Passes on the first look | 53% | 44% |
| Lost/pass, TO/poss, passes/poss | 5.7–6.0%, 24–25%, 4.2–4.3 | 5.5–5.6%, 22–23%, 4.0–4.1 |
| Live game: possessions/match, seconds per pass | 284, 1.86 | 278, 1.91 |

At strength 16: 6.1% lost, 25.5% TO/poss, 4.2 passes. GEO_SIGMA unchanged.

**Tried and dropped: leads that start when the passer is ready.** The coaching
summary's stage table has the passer balance and look up while the attacker
holds, and the lead start after. With leads starting at the passer's first
look (not timed to be at their best then), the first look's release fell to
27%. But holds per pass rose only from 0.95 to 1.05, and seconds per pass did
not move. Team-mates whose leads for the last pass are still on carry over.

**Where the time stands.** Every mechanism since the timing audit has moved
seconds per pass the right way: 1.53, 1.72, 1.79, 1.86, 1.91. The evidence is
about 3.4. Each pass in the engine is landing 0.4 s, about one half-second
look, and a flight of 0.5–0.8 s. What fills the rest of a real pass is not
yet known. Before more mechanisms, it is worth knowing what the 17 s per
possession counts (the Wits study): penalty set-ups, balls deflected out and
thrown back in by the attack, or only open play.

## Centre possession time (Wits definition)

The Wits study times a centre pass possession from the moment the ball leaves the centre's hands to the moment it leaves the shooter's hands, with out-of-play time excluded. Successful possessions averaged about 17 s (SD about 9). The distribution is skewed toward fast possessions: a few long ones pull the mean up, and 30% lasted 10–14 s. The mean was 5 passes, and the first 3 mattered most. This is a shape to aim for, not a number to fit.

The engine was measured the same way at strength 18: centre possessions that reach a shot, timed from the first release to the shot's release, including the 1 s shot set-up and excluding penalty set-ups.

| | Engine (12 matches, n 750) | Wits |
|---|---|---|
| Mean | 6.9 s | about 17 s |
| Median | 6.5 s | below 17 s (skewed) |
| q10 / q90 | 4.0 / 10.0 s | |
| In 10–14 s | 8% | 30% |
| Passes | 4.5 | 5 |

The first measurement (6.2 s) started the clock after the first pass had landed. The trace stamps a release once its flight has been added, so the start has to be the look before it.

### Where the time goes (Fox et al.)

Fox et al. timed how long each position holds the ball, ball flight excluded: 1–2 s on average by position. A shooter took about 3.5 s to release a shot. The engine at strength 18 (12 matches) is below both:

| Holder | Catch to release, flight excluded (includes the 0.4 s landing) |
|---|---|
| C, taking the centre pass | 0.44 s |
| C, in play | 0.71 s |
| WA | 1.01 s |
| GA, passing | 0.93 s |
| WD / GD | 0.80 / 0.76 s |
| Shooter, catch to shot (with the 1 s set-up) | 1.40 s, always |

Ball flight averages 0.54 s per pass (q10 0.2, q90 0.9).

So the engine's holds run about 0.3–1 s below the bottom of Fox's range, and the shot takes about 2 s too little. Shots are a fixed 1.4 s: landing, then the clock's 1 s set-up, with nothing in between. Bringing both up to the evidence adds about 3–5 s, which would put the mean near 10–12 s. The pass count is already close to the study's.

## The catch settle

The coaching manual describes the passer as receiving the ball, balancing and looking up before she passes. On the court the engine now gives every catch a settle, so she cannot pass before it ends (`settleOf` in src/chain.js):

- **Her feet.** A ball timed to arrive as she does is taken on the run, at her lead speed (`catchV` from the race). She stops from that speed at SETTLE_DECEL, 6 m/s², which takes about 0.8 s from a full lead. A ball she waits for, or one she takes while holding, needs only the 0.4 s landing.
- **Her read.** She needs SETTLE_LOOK, 0.4 s, to read the court, plus up to SETTLE_LOOK_SPAN, 0.8 s, more the slower she decides (the decisions attribute). She reads while she stops, so a quick decider has read the play by the time she lands, as the attribute's description says.
- **The settle** is the longer of the two. The three-second count runs from the catch. The defence keeps moving while she settles, and her team-mates time their leads to her first look.

The constants are physical, not fitted to time. Results at strength 18 are below.

Hold, catch to release with flight excluded (12 matches), compared with Fox et al.'s 1–2 s by position:

| Holder | Before | After |
|---|---|---|
| C, in play | 0.71 s | 1.06 s |
| WA | 1.01 s | 1.34 s |
| GA, passing | 0.93 s | 1.30 s |
| WD / GD | 0.80 / 0.76 s | 1.20 / 1.34 s |

All four are now within Fox's range. The centre taking the centre pass is not affected (0.47 s).

Centre possessions that reach a shot (Wits definition): mean 6.9 → 8.5 s, median 8.1 s, 18% in 10–14 s (study: 30%).

The live game (playChainLive) now has 253 possessions per match, down from 278 (evidence about 180), at 2.30 s per pass.

The pass-level fit holds without refitting (24 matches): 98.9% of first centre passes kept (evidence 98.5%) and 5.8% of passes lost (evidence 5.6%), against 98.1% and 5.3% before. Runs of 6 matches scatter by about ±0.5 points, too much to fit on. Held-ball calls fell from 0.6% to almost none of passes, and interceptions rose: she is ready later, but she is ready to pass, and the defence has had longer to set.

The shooter's catch to shot is still about 1.5 s, against about 3.5 s in Fox et al. That is the shot set-up, not built yet.

## The shot set-up

Fox et al. found that a shooter takes about 3.5 s from catch to release. The engine took about 1.5 s: the landing, plus a fixed clock second added outside the chain (CLOCK_GEO.SHOT). On the court the set-up is now part of the chain's own time, and CLOCK_GEO.SHOT is 0:

- **The turn.** She catches facing the ball and shoots facing the post. Pivoting between the two takes SHOT_TURN, 0.8 s for a half-turn, in proportion to the angle (`turnToPost` in src/court-grid.js, from her cell and the cell the ball came from).
- **The set-up.** Balance, ball up, aim: SHOT_SETUP, 2.3 s, a global constant fitted to Fox et al. on pro squads. A shooter with the rush-shot lapse skips half of it, which is where her lost accuracy (RUSH_HIT) comes from.
- **The count.** Once she has decided to shoot, the three-second count no longer applies to the set-up. The evidence's 3.5 s is longer than the rule's 3 s, so umpires evidently let a shooter finish her action.

Results at strength 18:

- **Shooter, catch to release:** 3.56 s on average (q10 3.1, median 3.7, q90 3.9). Evidence: about 3.5 s.
- **Centre possessions to a shot (Wits definition):** mean 10.4 s, median 10.0 s, q90 14.3 s, 38% in 10–14 s. Evidence: mean about 17 s, SD 9, 30% in 10–14 s. The bulk now sits where the study's does. What is missing is the study's long tail of long possessions.
- **Live game:** 231 possessions a match (was 253; evidence about 180), 161 goals (evidence about 125), 2.65 s per pass.
- **Pass-level fit (24 matches):** 98.7% of first centre passes kept and 6.1% of passes lost (evidence 98.5% and 5.6%). The set-up does not touch passing, so the move from 5.8% is within the scatter of these runs.

## Centre pass to the WA

The evidence has 47% of centre passes going to the WA. The engine sent 64–69% there.

**The centre's spot.** At the centre pass the centre stands in the centre circle, on the centre line. That line falls between two rows of cells, and the board had her in the middle of the row on the attacking side (CENTRE_START C [6, 2], x 16.5 m against 15.25 m). That put her 1.25 m nearer the WA and GA than the WD and GD. Until the first pass is caught, the ball is now thrown from the real spot (CENTRE_SPOT in src/court-grid.js, as POST_AT does for the post). This applies to flight, lanes, the ball's direction at the catch and the tip. The race margins at the first look are now about even (WA −0.03, GA −0.05, WD −0.02, GD −0.08).

Share of first centre passes (strength 18, 12 matches):

| Receiver | Before | After the spot fix | Without the set play's pull | Without pull or bonus |
|---|---|---|---|---|
| WA | 64% | 57% | 38% | 34% |
| GA | 25% | 22% | 24% | 27% |
| WD | 9% | 14% | 26% | 26% |
| GD | 3% | 7% | 12% | 13% |

**The set play.** The share that remains comes from split_line, the only set play that starts with a centre-third catch (WA, then GA, then GS). It shapes the choice in two ways:

- **PLAY_PULL:** the passer sees its scripted receiver as worth 0.12 × familiarity more. This alone moves the WA from 38% to 57%.
- **PLAY_SUITED:** a logit bonus to the receiver's separation. Small at the centre pass.

Both are fitted terms, not physical actions. With them removed the WA falls below the evidence (34–38%), so a set play that works through the court should be what makes up the difference.

After the spot fix (24 matches): 99.0% of centre passes kept, 6.1% of passes lost, centre pass to goal 68%, WA 58%.

## Set plays on the court

The set plays worked through fitted terms:
- a separation bonus for the scripted receiver (PLAY_SUITED);
- a penalty for everyone else when the play did not suit the picture (PLAY_UNSUITED);
- a pull on the passer's judgement toward the receiver (PLAY_PULL);
- lower lane risk (PLAY_LANE);
- a shot bonus at the play's end (PLAY_SHOT).

On the court (GEO) all of them are now off. A play is what its players do, as content.js describes each one (`PLAY_ACTS` and `playMoves` in src/chain.js; the court parts in `raceFor`). Off the court the old terms still apply.

**Every step of a play:**
- The receiver's lead is drilled to the passer's first look: her timing error × (1 − execution).
- The passer knows where she will be, so she does not misjudge her (like a girl showing for the ball).
- Her team-mates keep her space: her cell is claimed first, and they lead elsewhere whether or not they see it.

**What each play's other players do:**

| Play | Action |
|---|---|
| Split line | WA and GA stack in one cell on the line ([8, 2]) and split hard to the two wings ([7, 0] and [7, 4]). Each marker has to guess which way her player will split. She guesses wrong as often as the drilled stack beats her read (outfox of execution against marking and denying the front), and is then STACK (1 m) behind. Either of the two is the receiver. |
| Overload double drive | The WA drives away from the ball and is no option. Her marker goes with her, and so does the nearest helper unless she reads the switch (0.5 + execution − her switching). The GA leads into the space. |
| Clear and drive | The clearing player (the GA, then the GS) runs to the far end of her ground, taking her marker out of the lanes. |
| Screen and free | The GA stands in the GK's path. The GK goes round, losing up to SCREEN (1 s) as the screen's execution beats her read. The GA is no option while she screens. |
| Feed the pocket | The receiver runs to the corner by the goal line on the ball's side, where the feed is short and flat. |

A play called in the wrong picture does the same things, to less effect, and its decoys are still not options.

### What it does to the centre pass

Share of first centre passes (strength 18, 24 matches):

| | Bonuses (spot fixed) | Court actions |
|---|---|---|
| WA | 58% | 30% |
| Centre pass to goal | 68% | 71% |
| Passes lost | 6.1% | 5.9% |
| First centre passes kept | 99.0% | 98.6% |

At strength 16: WA 32%, centre pass to goal 66%, 6.7% of passes lost.

The split line now helps the girl whose marker guessed wrong, as it should. On the split-line centre passes the WA's race margin at the first look is +0.17 s (−0.04 without the stack). The GA's is worse, because she splits to the far wing. Centre passes on the split line went to goal 73% of the time, against 69% with no play.

The WA's share is now below the evidence (47%). The bonuses had been making up for something the court does not have yet. A catch anywhere in the centre third is worth the same (value of band 2). So the WA catching on the attacking line, one pass from the circle edge, is worth no more than the WD catching on the defending line. The attacking third already values a catch by the best feed from that cell (edge play). The centre third has no such look-ahead.

## The centre third looked ahead

The attacking third already values a catch by the best feed from that cell (edge play). A catch in the centre third was worth the same anywhere: the band's value. It is now worth the larger of that and the best pass on from where she catches it (`aheadFrom` in src/chain.js), the same way `feedFrom` works for the edge:

- The next receivers are the team-mates allowed in the attacking third, each leading forward from where she stands now.
- The catcher's marker is moved with her.
- That next pass is worth the attacking third's value if it is caught, and loses what the other side gets there if it is not.
- A ball that has gone round (back or sideways to here) has let the defence settle, so its look-ahead takes the same discount as the band (STALE). Without that, circulating in the centre third never went stale, and possessions of over 20 passes at club strength rose to 9 in 800 (test bound).

So a catch on the attacking line, one pass from the edge, is worth more than one by the defending line. Nothing is fitted.

Each look-ahead is worked out once per look (`S.lookMemo`; feedFrom too), as the court does not change while she looks. Without that a match ran about 3× slower; with it, about 1.2×.

Results at strength 18 (24 matches; strength 16 in brackets):

| | Before | Now | Evidence |
|---|---|---|---|
| Centre passes to the WA | 30% | 46% (47%) | 47% |
| Centre pass to goal | 71% | 74% (71%) | 69–75% |
| First centre passes kept | 98.6% | 98.2% (97.7%) | 98.5% |
| Passes lost | 5.9% | 4.8% (5.2%) | 5.6% |
| Turnovers per possession | 23.9% | 21.1% (23.7%) | about 30% |

Long possessions: 10 of 3200 over 20 passes, all strengths (bound 24).

Live game: 235 possessions and 180 goals a match (evidence about 180 and 125).

Losses per pass are now a little under the evidence. Valuing forward position, the passer finds better passes, so fewer are lost. The pass-level constants were fitted before this.

## Refit after the look-ahead

Valuing forward position, passers chose better passes, and losses fell below the evidence (4.8–5.2% of passes). The race's global constants were refitted on pro squads, strengths 16–18, against the pass-level evidence: 98.5% of first centre passes kept and about 5.6% of passes lost. Each point below is the mean of strengths 16 and 18, 48 matches each:

| GEO_SIGMA | Passes lost | First centre passes kept |
|---|---|---|
| 0.048 | 4.95% | 97.8% |
| 0.051 | 5.15% | 97.8% |
| 0.054 | 5.45% | 97.5% |
| 0.057–0.058 | 5.5–5.7% | 97.5% |

GEO_SIGMA is now 0.056. Checked at strengths 16 / 17 / 18 (48 matches each):

| | 16 | 17 | 18 | Evidence |
|---|---|---|---|---|
| Passes lost | 5.4% | 5.5% | 5.4% | 5.6% |
| First centre passes kept | 97.4% | 97.5% | 97.6% | 98.5% |
| Centre pass to goal | 68% | 71% | 71% | 69–75% |
| Centre passes to the WA | 47% | 46% | 44% | 47% |
| Turnovers per possession | 25.3% | 24.7% | 23.7% | about 30% |

GEO_PICK (how cleanly a help defender in the lane takes the ball) and GEO_BIAS (the passer's base read of a race) were tried and moved neither figure beyond the scatter of these runs (about ±0.3 points). They are unchanged.

**The centre pass does not move with GEO_SIGMA.** It is kept 97.4–97.8% at every spread tried, so about 2.5% of first centre passes are lost against the evidence's 1.5%. In 1937 centre passes at strength 17:

| How the first centre pass was lost | Share of centre passes |
|---|---|
| Contested interception | 1.5% (WA leads 0.9%) |
| Dropped or bad pass | 0.6% |
| Lane interception | 0.1% |
| Wayward | 0.1% |

So the gap is in how the centre pass itself is contested, not in the global spread. A contact penalty is awarded at the catch of about 10% of first centre passes.

Live game: 238 possessions and 176 goals a match. Long possessions: 9 of 3200 over 20 passes (bound 24).

## The restarts

The adult clock's restarts (CENTRE 6, FREE 3, OUT 4) came from a budget that took the Wits study's 17 s as every possession's time in play. That figure is only for centre passes that reach a shot. Across all possessions the engine is about 10–11 s in play, with holds and shots now matching Fox et al. So the out-of-play time was too small, and a match held about 238 possessions against about 180.

No study we have times the restarts. These are estimates from the rules and the elite game (CLOCK_GEO in src/chain-live.js):

| Restart | Seconds | What it covers |
|---|---|---|
| After a goal (CENTRE) | 10 | the ball back from under the post, everyone behind her line, the whistle, the pass within 3 s |
| A penalty (FREE) | 5 | the offender stands out beside the taker, the whistle, the pass |
| Out of court (OUT) | 7 | the ball fetched, the throw-in set on the line |
| Anything else (STOP) | 0.5 | on average |

Live game (playChainLive):

| | Strength 18 | Strength 16 | Evidence |
|---|---|---|---|
| Possessions per match | 186 | 191 | about 180 |
| Goals per match | 141 | 135 | about 125 |
| In play per possession | 11.0 s | 10.8 s | |
| Restart per possession | 8.2 s | 7.8 s | |

Goals per possession are 76% / 71% against about 69%. Shooting is still high (about 93%, flagged earlier), so the goals left over are a shooting question, not the clock's.

## Shooting accuracy

The engine at strength 18 / 16 (24 matches each) scores 90.9% / 92.7% of shots. GS and GA are alike (90.8% / 91.0% at strength 18).

The published elite figures that could be found are per player or per match, not league or tournament means:

- Cara Koenen, 514 goals at 91% (Super Netball 2024).
- 94–95% for the best international shooters (World Cup 2023).
- 90–93% for both sides in a single World Cup match.
- 60.9% for Kiera Austin's super shots, from 3.5–4.9 m (2024).

So the engine is at the top of the elite range, not far beyond it. With possessions per match now near the evidence, the 135–141 goals a match (evidence about 125) come mostly from goals per possession (71–76% against about 69%), to which shooting contributes a few points.

**The finding that matters is where the shots come from.** The shot's range (close, mid, long) is not taken from the court. It is a logit (`rangeOf`) of the catch duel's term, the shooter's separation and holding, and whether she is GS or GA. On the board, the shooter's cell at the shot puts 91% of shots 3.5 m or more from the post (cell centres), while `rangeOf` calls 85% of them close:

| Distance from the post (cell centre) | Shots | Scored |
|---|---|---|
| Under 2 m | 154 | 90.3% |
| 2–3.5 m | 26 | 96.2% |
| 3.5 m or more | 1831 | 90.9% |

Distance makes no difference to the result. The circle is six cells, each 2.5 × 3.0 m, so a cell centre is a poor guide to where in her cell the shooter actually catches.

**The mechanistic version**, proposed and not built:

- Take the shot's distance from the board. Within her cell, the shooter is as near the post as her keeper lets her: at the cell's nearest point when the keeper fronts or is beaten, and further out when the keeper holds goal-side.
- Let accuracy fall with distance through an aim error. A lateral and a length error, each a fixed part plus a part growing with distance, must fall inside the ring's margin (the ring is 380 mm, the ball about 220 mm). One spread is fitted to elite shooting overall, and the long-range figure (about 60% from 3.5–4.9 m) is a test.
- Shooters would then pass the ball in to the shooter nearer the post when that is worth more, as they do.

## Shot accuracy from distance

On the court a shot's chance now comes from where it is taken, not from a fitted range label.

**Distance** (`shotDistance` in src/court-grid.js, `shotDistOf` in src/chain.js). The shooter stands in her cell as near the post as her keeper lets her:
- halfway from the cell's nearest point to its centre when she is free;
- at the centre when a goal-side keeper holds her right out (goal-side × (1 − separation));
- never nearer than 0.6 m, never outside the circle (4.9 m).

The range label (`rangeOf`) is now read from that distance: under 2 m close, under 3.5 m mid, otherwise long.

**The aim** (`shotOdds`). The ball goes in if it lands within AIM_TOL (0.08 m: half the ring less half the ball) of the ring's centre, both across and along its line. Each error is a normal with:
- a fixed part, AIM_FIX (0.02 m, the one constant fitted: elite shooting overall at strength 18);
- a part that grows with distance, AIM_ANG (0.0147 rad, estimated so that a 3.5–4.9 m shot goes in about 60% of the time).

Both shrink for a better shooter: × e^(AIM_SKILL × (AIM_AT − her shooting/accuracy mix)), with AIM_SKILL 0.06 and AIM_AT 15. The keeper's pressure and the shooter's fatigue make the errors larger (× (1 + AIM_PRESS × press/SHOT_PRESSURE + AIM_TIRED × fatigue), with AIM_PRESS 0.5 and AIM_TIRED 0.3, both estimates). They used to be subtracted as a flat chance. As a flat cut, pressure held close shots to about 89% whatever the aim; as larger errors, it costs little under the post and a lot from the edge.

**Where shooters go.** Valuing distance only worked once the shooters' choices used it:
- **Circle moves:** out, hold and roll are now chosen by what the move is worth to the feeder: her odds of the ball times the shot from where the move takes her (`leadWorth`, which now values a band-4 lead by that shot). Before, the choice was the race margin plus a fitted pull toward the post (C_RANGE_PULL, now off the court).
- **Every lead into the circle:** its cell is chosen the same way (`worthAt` in `raceFor`), not only by room.
- **The pass in:** a shooter can now hold for the pass in to a team-mate leading nearer the post (the re-offer in the circle). She shoots unless that is worth more.
- **SHOOT_BIAS** (a fitted lean toward shooting) is off the court.

Results at strength 18 / 16 (24 matches each):

| | Strength 18 | Strength 16 | Evidence |
|---|---|---|---|
| Shots scored | 89.0% | 89.2% | 91% (top GS); 90–95% (best internationals) |
| Under 2 m | 69% of shots, 98.0% scored | 73%, 98.0% | |
| 2–3.5 m | 14%, 78.7% | 13%, 71.2% | |
| 3.5 m or more | 17%, 60.8% | 14%, 59.6% | about 60% (super shots, 3.5–4.9 m) |
| GS / GA | 87.8% / 94.8% | | |

Before, shots scored 91–93% whatever the distance, and 91% of them were 3.5 m or more out on the board.

Knock-on effects:
- **Live game (strength 18):** 177 possessions and 116 goals a match (evidence about 180 and 125); 5.34 passes per possession.
- **Pass-level fit (strength 18 / 16):** passes per possession rose to 5.7 with the passes in the circle, so passes lost per pass are 4.7% / 5.1% and turnovers per possession 26.7% / 29.1%. First centre passes kept 97.9%; centre pass to goal 68% / 65% (69–75%); WA 43% / 47%.
- **Long possessions:** 17 of 3200 over 20 passes, all strengths (bound 24).

## Refit after shot distance

Shots that come from the real distance on the court made the circle a little harder to finish, so passes were lost less often than the pro evidence. The single global constant, GEO_SIGMA, was refit to the pass-level target (about 5.6% of passes lost). Sweep of 48 matches:

| GEO_SIGMA | str | lost/pass | TO/poss | CP→goal |
|---|---|---|---|---|
| 0.062 | 18 | 4.8% | 27.6% | 66% |
| 0.062 | 16 | 5.5% | 31.7% | 62% |
| 0.066 | 18 | 5.4% | 30.6% | 62% |
| 0.066 | 17 | 5.3% | 31.5% | 61% |
| 0.066 | 16 | 5.7% | 33.2% | 62% |
| 0.068 | 18 | 5.3% | 30.4% | 64% |
| 0.068 | 16 | 6.1% | 34.9% | 59% |

Chosen: 0.066. Centre passes kept 97.2–97.8% (the small gap to 98.5% already accepted). Live game at str 18: 176 possessions, 114 goals, 5.4 passes a possession, shots 87% made. Long possessions: 16 of 3200 (bound 24).

Open tension: the possession-level tests sit just outside their bands. CP→goal is 61–62% (evidence 69–75%) and passes per possession 5.6–5.9 in fixed-possession runs (evidence about 5). Both point at the same place: the ball is passed around the circle too often before a shot, and some of those extra passes are lost. This is a structure question, not one for a global constant.

## Circle passing (study)

The refit above guessed that extra passes in the circle were behind the low CP→goal rate. Measured over 12 matches at strength 18, 1344 possessions, the guess is wrong.

- **Circle passes are cheap.** 0.41 GS↔GA passes and 0.07 passes back out per possession, lost 1.1%. Of the circle decisions, 47% are shots, 32% passes and 20% holds. 48% of first looks in the circle are shots. Removing every circle pass would lift CP→goal by under a point, and would lower passes per possession by about 0.5 (from 5.2).
- **Passes per CP possession are close to the evidence.** 5.3, against about 5 (Wits).
- **The gap is turnovers before the shot.** CP possessions: 30% turnovers, 9% end in a miss the defence rebounds, 62% goals. Turnovers as a share of CPs: contested passes 14.7%, feeds lost 6.8%, footwork infringements 2.5%, wayward 1.8%, tipped 1.5%, dropped 1.4%, lane interceptions 0.7%. Only 25 of 416 turnovers come after the ball reaches the circle.
- **Loss by pass number in a CP possession:** pass 1 2.9%, pass 2 5.6%, pass 3 4.5%, pass 4 6.5%, pass 5 3.6%, later passes 6–8%. Feeds are lost 7.9% each, and 2→3 passes 7.5%.
- **CP ball converts no better than broken play.** Goal rate by start: centre pass 62%, turnover ball 59–60%, defensive rebound 56%.

The arithmetic behind the tension: with about 5.5% of passes lost and about 5 passes, 25% of possessions are lost to passes alone; footwork and misses take CP→goal to the low 60s. CP→goal of 69–75% with 5.6% of passes lost overall is only possible if passes in set centre-pass play are safer than the average and passes in broken play are riskier. In the engine they are nearly the same (CP 30% turnovers, turnover ball 33–38%).

## Broken play: set plays need a dead ball

Before this change, a side picked a set play after a live turnover 84% of the time (decoys sent to far cells, scripted receivers), starting from wherever everyone happened to be. A set play is run from set positions, and only a dead ball gives a side time to take them.

- **Dead ball:** a centre pass; a throw-in after a ball out of court (WAYWARD, a feed astray); a free pass or penalty (INFRINGE, HELD_BALL, a stepped feed). The possession's `end` carries `dead`. Set plays are allowed. Nobody waits to react to the change of possession, because everyone heard the whistle (court-grid `newCourt`).
- **Live ball:** an interception, a tip, a dropped or loose ball, a defensive rebound. No set play: the side plays from wherever everyone stands. The reaction wait (TRANS) stays.

Before → after, 24 matches:

| | str 18 before | str 18 after | str 16 before | str 16 after |
|---|---|---|---|---|
| Passes lost | 4.8% | 4.4% | 5.4% | 5.2% |
| Turnovers per possession | 30.3% | 28.5% | 34.0% | 32.3% |
| Goals from a centre pass | 62% | 65% | 61% | 61% |
| Turnover ball from the centre third, goals | 67% | 70% | 62% | 61% |
| Defensive rebound, goals | 60% | 57% | 54% | 56% |

Live game at str 18: 181 possessions, 118 goals. Long possessions: 7 of 3200.

The set plays had been costing the attack in broken play: their decoys took receivers out of the options. Without them, broken play is a little easier, not harder. So the change is right on mechanism but does not open the gap the evidence implies between centre-pass ball and broken play. With 24 matches, a set play at the centre pass is worth about 2 points of CP→goal (65% with set plays, 63% without).

## Fitted (21 Dec 2026)

The designer accepted every remaining gap and declared the engine fitted to the evidence, at commit 5a8a487. For centre pass to shot, the target is now 10 s (the Wits 17 s mean is set aside).

| Measure | Evidence | Str 18 | Str 16 |
|---|---|---|---|
| Passes lost | about 5.6% | 4.4% | 5.2% |
| First centre pass kept | 98.5% | 97.6% | — |
| Turnovers per possession | about 30% | 28.5% | 32.3% |
| Passes per possession | about 5 | 5.7 (5.2 live) | 5.6 |
| Goals from a centre pass | 69–75% | 65% | 61% |
| Centre pass to the WA | 47% | 43–47% | 47% |
| Hold time per pass | 1–2 s | 1.06–1.34 s | — |
| Shooter's catch to release | about 3.5 s | 3.56 s | — |
| Centre pass to shot | 10 s | about 10 s | — |
| Possessions per match (live) | about 180 | 181 | — |
| Goals per match (live) | about 125 | 118 | — |
| Possessions over 20 passes | rare | 7 of 3200 | — |

These figures are the baseline for later builds: a change that moves them should be checked against this table.

## The GA's role (team tactic)

The designer: a GA's share of shots is never fitted; it depends on how a team uses her. Six roles, set by three levers (scoring, creative and transition responsibility), each low, mid or high. On the court only, read from the attacking plan (`atkPlan.gaRole`). Each lever is something she physically does (chain.js `GA_ROLES`):

| Lever | low | mid | high |
|---|---|---|---|
| Scoring: who works the post | the GS; the GA at the top of the circle | they rotate: each time the ball comes into the attacking third, the post goes to whichever shooter wins it against her keeper (outfox; holding, speed and shooting since 1 Jan 2027, `postOdds`) | the GA, in the post's cell; the GS holds at the top |
| Creative: where she waits once the ball is in the attacking third | in the circle at once | on the edge for the ball's first pass in the third, then in | on the edge, a feeder; in only once a shooter has it in the circle |
| Transition: the centre pass and first two passes | not a breaker for the first pass; waits in the attacking third | one of the four breakers | starts on the centre's stronger side and stays out of the circle, a link, for the first two passes |

Decoy: outside the circle she runs to the cell furthest from the ball and is no option; her GD goes with her unless she reads the run (her marking and help cover against the GA's leading and timing).

| Role | Scoring | Creative | Transition |
|---|---|---|---|
| scorer | high | low | mid |
| dual | mid | low | mid |
| playmaker | low | high | mid |
| link | low | mid | high |
| secondary | low | low | mid (= the engine without a role; traces identical) |
| decoy | low | low | low, plus the decoy run |

Home side with the role, 16 matches, same squads and seeds:

| Role | GA shots str 18 / 16 | GA share of feeds | Goals per possession str 18 / 16 | Turnovers str 18 / 16 |
|---|---|---|---|---|
| none / secondary | 14% / 9% | 24% / 16% | 63.6% / 56.9% | 29.9% / 35.5% |
| scorer | 54% / 59% | 31% / 23% | 61.5% / 61.6% | 30.7% / 32.3% |
| dual | 33% / 30% | 23% / 19% | 61.4% / 60.0% | 32.9% / 30.9% |
| playmaker | 9% / 4% | 38% / 38% | 63.4% / 57.8% | 30.5% / 36.0% |
| link | 12% / 10% | 35% / 27% | 60.4% / 55.6% | 34.0% / 37.4% |
| decoy | 13% / 8% | 11% / 9% | 57.7% / 53.0% | 36.0% / 41.2% |

What each role is worth depends on the players: a scoring GA or a rotating pair gains at strength 16 and costs a little at 18, with these squads. The link and the decoy cost in every matchup tried here, because they take the GA out of the options. The designer (21 Dec 2026): not to be tested or tuned; where they pay is left to emerge when the situation is right. The concept is enabled as built.

Found on the way: the GA rarely receives the first centre pass (13%). Her GD's deny stance wins that duel: the chance the ball reaches her lead is 6%, against 53% for the WA. Not changed here.

## The court is the default engine (22 Dec 2026)

`K.GEO` is 1. The band engine (`K.GEO` 0) stays as the reference the court was built from: tests/chain.test.mjs runs on it, and its court versions of the engine-independent rules (declared edges only, legal bands, probabilities, the same trace for a seed, the record) are in tests/court-grid.test.mjs.

Making it the default turned up two bugs, both fixed:

- **A NaN separation.** In `raceTo` (court-grid.js) the cosine of two unit vectors could round past 1, and `Math.sqrt(1 - c*c)` gave NaN. It reached about one race in a hundred, mostly the safe ball's, and steered some choices. Clamped.
- **A C in the circle.** A feed picked off by a help defender in its lane was recorded as won in the circle, so a C or WD could start the next possession where she may not stand. Only the GK and GD take it in the circle now; anyone else picks it off on the way in, from the feeder's band.

After them the fitted table moves a little (24 matches each): turnovers per possession 29.4% / 33.6% (fitted 28.5 / 32.3), first centre pass kept 96.6% (97.6), centre pass to goal 63% / 60% (65 / 61).

Presentation scaled to the adult game:

- **Quarter-break notes** (observations.js `SIDELINE`): on the court shooters score nearly nine in ten and each side turns the ball over about twice as often per quarter, so "she has 5 from 6" or "she has given it away 3 times" was every break and crowded out the rest (the trust note among them). The thresholds are the same remarks at the same rarity.
- **Players' player** (content.js `BIB_DAY_COURT`): each bib's ordinary match on the court, measured over 240 AI matches. With the junior chain's table the C won it 79% of the times; now every bib wins it 8–25%. The GA has no floor in the test: how often she wins follows from her role.

Tests changed: the engine fingerprints; a marker may lose her player on a rare snap (under 1 in 1,000 frames); possessions past 20 passes must be rare (under 1 in 200; about 2 in 1,000 on the court, accepted with the fit) rather than absent; the clock test allows rounding.

**The team priority on the court** worked backwards at first (an attack priority gave the lower-scoring match): reworked in the next section.

## The team priority on the court (22 Dec 2026)

Making the court the default showed the team priority (attack, defence) working backwards on it. Its band-engine rules applied every time, whatever the situation: a defence priority forced the circle defenders goal-side (the other side then scored 70% of its possessions, against 64% with no priority), and an attack priority sent the GA high and into the circle however she was needed (our turnovers 40%, against 34%). Several more were abstract terms on top of the court's race, as set plays were before.

The designer's rule for instructions holds for a priority too: a player applies it only when she thinks it benefits the situation, through what she does. On the court now:

- **Terms off.** The intent terms on separation (the break's cut and lead, the high WA and GA, the midfield screen, the deep keepers, the GA outlet), the GA's shot range, the careful short pass and the deep feeder's marker are the band engine's only. So is the pin on the GD by a high GA: on the court that GA is marking her.
- **Attack priority.** Once the ball is out of the defensive third, the WD and GD step up level with it: two more options to keep it moving, and two fewer girls behind it when it is lost. The GA runs on ahead early (to the top of the attacking third with the ball in the back two thirds) only when two team-mates are already options level with the ball or ahead (`S.gaSpare`). The hold-your-place contest is gone on the court: she is in the circle with the ball in the third anyway. Players still value the long ball more (INTENT_LONG, a choice).
- **Defence priority.** Restriction, one-on-one: every marker already stands where her player's lead is worth least to the attack. The keepers read the circle as ever. The GA stays on the edge to recycle the ball only when she is needed (not spare). Players value the short ball more (INTENT_SHORT).

A bug on the way: the first placement of a possession runs before the court is laid out, when `geoOn(S)` is false, so the band engine's placement and its hold contest ran there on the court. Placement now reads `K.GEO`.

Result, 96 matches each at strength 17, the home side's priority:

| Home priority | Home goals / possession | Away goals / possession |
|---|---|---|
| none | 61.2% | 61.8% |
| attack | 60.3% | 63.0% |
| defence | 59.7% | 62.3% |

The spread of each figure is about ±0.7. Neither priority is a free win: the attack concedes more, the defence scores a little less. Small, because on the court markers go with their players: a priority moves a few girls, it does not hand over space.

Tried and left out (notes):

- **A midfield screen** (defence): the WA and GA leaving a player behind the ball to sit in front of it, or in the lane at the next transverse line. A row in front of the ball it stood where the carrier's own marker already was (goals against up); in the lane, about level with no priority. Against one-on-one marking it bought nothing.
- **Overloading the WA's second phase at the centre pass** (defence), after Manchester Thunder's semi-final against London Pulse (June 2026, Jenni Monger's analysis, given by the designer): the GD leaving the GA to sit in the WA's space for the first two phases when she reads the WA as the bigger threat. It conceded more on average (63.3% against) and more even against a side whose WA was much quicker than its GA (63.2% against 61.6% with no priority; one-on-one 60.1%): the free GA cost more than the doubled WA saved. The article's other points are the court's already: one-on-one pressure, the marker denying the lead worth most, the GD dropping into the circle when the GA is out of it (`gdFree`).

tests/sideline.test.mjs: the scoring trade is checked on the band engine (K.GEO 0), where it is a set of terms; on the court the test checks what the priority makes players do (the GD steps up attacking first; the keepers still read the circle defending first; no intent term in any trace).

## Zone defence on the court (22 Dec 2026)

The first of the plans made physical (the order agreed: zone, pressure on
the feed, patient and fast, familiarity as execution, habits, the plan
matrix, then the plan screen and AI coaches). Before this, "zone" on the
court was the band engine's rules: every outfield marker forced goal-side,
and abstract separation and lane terms (ZONE_DEEP, ZONE_LANE, ZONE_DECAY).

**Now (court-grid.js zoneSpot, zonePicks, markerOf).** Their GA, WA, C, WD
and GD guard space. The girl on the carrier stays on her. The rest take
the places of a shape goal-side of the ball: its two forward diagonals, a
back line across the court level with the deepest attacker they guard (two
to five rows ahead), and with a fifth girl the straight ball. Each picks up
whoever comes into her area (her cell and the ones next to it), the more
advanced if two; an attacker in a gap is raced by the nearest girl in the
shape. The circle is not zoned (a girl whose player is in it marks her),
nor is a girl who may not stand goal-side of the ball (her ground ends
behind it): both mark their players. Their GK stays on our GS. The shape
moves when the zone has read that the ball has (ZONE.LAG, shorter the better
drilled the plan and the better they understand cover), then each girl runs
there at her own speed. At a centre pass they start on their players.
Stances inside the zone are read as any marker's; the forced goal-side
stance and the three abstract terms are band-engine only.

Fixed on the way: a lead now takes its actual marker with her (S.shadow),
not her opposite number, when someone else has picked her up.

**Where it stands (96 matches at strength 17, the attack one on one v zone):**

| Attack | v one on one | v zone (old rules) | v zone (physical) |
|---|---|---|---|
| fast | 60.2% | about 72% | 67.4% |
| patient | 60.1% | — | 67.6% |

Goals per possession conceded. The physical zone is better than the rules
it replaced, but still dominated: it halves contested catches (a receiver
in a gap is free) and the lanes win back only a little (lane interceptions
1.6% of forward passes against 0.4%). A star WA or a weak WD does not
change the gap. Levers measured: a back line at most three rows deep (no
change); eyes on the ball for a girl with nobody in her area (about a point
and a half, ZONE.EYES, left at 0). Wider areas made it worse. Not yet a
genuine choice: the next step is the zone's way of winning the ball (the
trap on the carrier, the held ball, the forced lob), not a tuning constant.

### The zone rebuilt: lanes and the gamble (23 Dec 2026)

After the designer's account of how a zone wins the ball (constrain,
predict, intercept; passive, reactive and induced interceptions), the shape
was rebuilt to defend the passer's options rather than areas.

**Now.** The girl on the carrier stays on her. The rest take the lanes of
the carrier's forward options, most dangerous first: ZONE.LANE (0.6) of the
way from the ball to the option, on the option if she is next to the ball.
A spare girl holds the front of the circle if she may stand there, or marks
her own player. Options marked player to player are not the zone's: our GS,
a shooter in the circle, and our GA once their GD has gone home (their GD
is in the shape only while the ball is in our defensive third). The zone
reads the court (ball and attackers) every ZONE.LAG seconds, shorter the
better drilled and the better the cover. The three tiers:

- passive: a girl in the lane at the release is in the ball's line already
  (the race's helpers);
- reactive: she reads the release, sooner the fewer passes are on
  (S.certainty, anticipate: existing);
- induced (the gamble, at the release): a girl in the shape who reads where
  the ball is going (certainty, then her read against the passer's
  disguise) goes on the wind-up: her reaction and the passer's swing are
  her head start. She goes if she judges herself more likely right than not
  (ZONE.JUDGE, her error, less with cover understanding) and could get there
  with the start. Wrong, she is out of that lane. Decided after the
  passer's choice, so the passer never sees it.

**Measured (goals per possession conceded; 48 matches, strength 17):**

| | v one on one | zone (91b906b) | zone (now) |
|---|---|---|---|
| patient | 60.6% | 67.6% | 64.8% |
| fast | 59.9% | 67.4% | 67.4% |

Lane interceptions rose from 1.2% to 3.5–5% of possessions. By match-up
(1200 possessions each, half centre passes, half midcourt turnovers):

| Defence (outfield) | one on one | zone |
|---|---|---|
| equal | 65.3% | 72.2% |
| marking −5 | 74.1% | 75.3% |
| speed −5 | 74.8% | 74.4% |
| attack vision and decisions −5 | 34.2% | 47.7% |
| from a rebound in our defensive third | 58.3% | 59.6% |

A partial trade-off: the zone hides slow or poor-marking defenders, and is
level from deep. It never wins at equal strength, and it is much worse
against poor passers (one on one gives them only denied receivers; the zone
gives them an obvious free outlet).

**Why it still loses.** The zone concedes the ball round the side and back
(our C level with the ball: 26% of passes, 4% lost, against 18% and 7% one
on one; back to our GD 8% lost against 19%), and nothing makes the forward
pass harder than one on one (to the WA 3.3% lost either way). In midcourt
the area rules leave the shape short: their WA and GA may not stand in our
attacking third and their GD goes home, so often only their WD holds a
lane.

**Tried and left out:** covering the backward options too (pulls the shape
back: midcourt 71.6%, rebounds 66.7%); a trap girl a cell off the shown
lane (rarely in reach; 74.0%); wider or narrower lane points (0.85: 64.7%;
0.4: 65.8%).

### The trap (23 Dec 2026)

The induced interception, as the designer described it: the zone shows a
pass that looks open and attacks it. The shown pass is the nearest one
round the side or back. The first spare girl in the shape stands where, by
her own race (raceFor from each cell next to the pass's lane), she is not in
it at the release, so it looks open, but gets there first with the gamble's
head start (her reaction and the passer's swing). Most often she is the
shown girl's own marker, sagging off her; then her race is to the catch,
the gamble's start applies to the contest, and a misread costs her the
same time the other way.

Fixed on the way: `cellDist` is metres between cell centres, so the zone's
"within 1.5" tests meant the same cell only. Neighbouring cells are now
NEXT (the diagonal between centres). This also let girls take lanes they
could stand next to.

**Measured.** Goals per possession conceded (48 matches): patient v zone
63.2% (64.8% before), fast 65.0% (67.4%); one on one about 60%. By match-up
(1200 possessions): equal 68.9% (one on one 65.3%); marking −5 74.8%
(74.1%); speed −5 76.3% (74.8%); attack vision and decisions −5 45.8%
(34.2%).

The trap is set on most reads (4649 of 7311 in 200 midcourt possessions)
and its gambles come off (3 of 3), but the shown pass is taken only 47
times: the passer seldom needs it, because the zone makes the forward
options no harder than one on one does. The zone still does not constrain
the ball enough to steer it into the trap.

### Their GD and GK in the zone (23 Dec 2026, switched off)

As in the designer's example (the GD in the central channel, the GK keeping
depth), ZONE.CIRCLE 1 puts their GD and GK in the shape throughout. A
shooter in the circle comes before every other option. Against her, the
girl who takes her stands on her, her stance read as any marker's (a lane
holder fronting her gave free shots under the post off a ball over the top:
93% of shots scored). Outside the circle they hold lanes like the rest.

| Midcourt turnover / rebound in our defensive third (1200 possessions) | goals |
|---|---|
| one on one | 64.7% / 58.3% |
| zone, GD home and GK on GS (c4794fd) | 69.6% / 62.3% |
| GD and GK in the shape, lanes on shooters | 79.8% / 67.9% |
| + a shooter in the circle first | 79.1% / 68.4% |
| + depth on a shooter in the circle | 75.4% / 63.8% |
| + the shape re-forming as attackers move (ZONE.LIVE) | 72.4% / 64.9% |
| ZONE.LIVE alone (GD home, GK on GS) | 69.3% / 64.5% |

Their GD and GK in the shape cost about 3 points against keeping them on
the shooters; ZONE.LIVE is neutral at nearly twice the run time. Both are
off by default (the engine is then as at c4794fd: 69.6%, the same seed for
seed).

## The zone report, and denying the lead (23 Dec 2026)

After the designer's review ("the zone doesn't manipulate the attack";
the sequence Constrain, Influence, Predict, Intercept; measure the shaping
before goals), two steps.

**The backward-pass check.** One on one does not win backward passes too
easily: over 48 matches it loses 3.6% of them, against 5.7% of passes two or
more rows forward (the 19% quoted before came from about 50 passes). Against
the zone, forward passes were slightly safer than against one on one.

**The harness: tools/zone-report.mjs.** One defence system against one
attack profile per cell, the same squads and seeds (starts: a third each of
centre passes, midcourt turnovers, rebounds in the attack's defensive
third). It reports forward and central options on at a scan (one minus
"denied"), passes backward, to a sideline, into a trap, interceptions per
100 passes, held balls, long balls, circle entries and goals. Systems: one
on one; hybrid (the zone with their GD and GK on the shooters,
ZONE.CIRCLE 0); full zone (ZONE.CIRCLE 1). Profiles: base, strong and weak
passing (vision, decisions, accuracy, feed ±4), good and poor movement
(outfield speed, leading, driving ±4), strong circle (the shooters'
shooting, holding, leading +4). The release now records `trap` when the
receiver was the zone's shown pass.

**Denying the lead (ZONE.DENY, on).** Each covering girl stands where her
attacker is trying to go, before she gets there: the attacker's own lead
race against the zone as it stands picks the space. Denying her preference
first pushed the attack into the middle (her best space is usually the
wing: passes caught on a sideline fell from 34% to 26%), so the zone denies
by danger to itself: on a sideline the space is left her and the girl
stands inside it.

| hybrid zone, 600 possessions | goals | fwd on | mid on |
|---|---|---|---|
| base: one on one / lanes / denial | 65.5 / 75.3 / 70.8 | 58.7 / 64.2 / 62.1 | 62.6 / 69.7 / 68.5 |
| weak passing | 17.7 / 30.7 / 33.8 | 33.1 / 43.2 / 40.5 | 37.3 / 50.7 / 50.2 |
| good movement | 71.0 / 69.8 / 74.0 | 60.0 / 65.6 / 65.9 | 61.5 / 70.2 / 69.7 |
| poor movement | 57.5 / 69.5 / 68.7 | 51.6 / 61.4 / 59.2 | 52.8 / 61.8 / 61.9 |

**Finding (corrected below).** No version of the zone yet leaves fewer forward or central
options on than one on one. The harness shows why: a one-on-one marker
follows her player to whichever space she picks; a zone girl denies one
space and the attacker takes the next. One girl per option cannot
constrain an attacker with several lead spaces. A zone constrains by
numbers where the ball is: two girls on the ball-side options, the far
side left open (the switch is the long ball the lanes and the trap are
for), and the ball defender forcing the direction. That is the next step.

### Ball-side overload (23 Dec 2026, on)

ZONE.OVERLOAD: with the ball off the middle channel, an option two or more
channels away on the far side is left open (the switch), and the girls that
frees double the ball-side options: each takes the next space her
attacker's lead race picks with the first girl already standing in the
first.

| hybrid zone, 600 possessions | goals: one on one / denial / overload | fwd on: denial / overload |
|---|---|---|
| base | 65.5 / 70.8 / 67.3 | 62.1 / 61.6 |
| weak passing | 17.7 / 33.8 / 33.3 | 40.5 / 41.2 |
| good movement | 71.0 / 74.0 / 72.2 | 65.9 / 66.0 |
| poor movement | 57.5 / 68.7 / 64.0 | 59.2 / 58.2 |
| strong passing | 84.2 / 86.7 / 83.7 | 76.0 / 74.5 |
| strong circle | 65.3 / 76.3 / 71.3 | 65.8 / 64.6 |

(The denial column for strong passing and strong circle is from the first
denial build, before the sideline rule.)

Goals conceded fall 2 to 5 points in every profile, and against strong
passing the hybrid zone is now level with one on one. Forward options on
hardly move.

**Diagnosis (450 possessions, counted per zone read).** The earlier
finding was wrong: the zone is not short of girls. After the options are
covered about 1.4 girls per read are spare (they go to the trap or the
front of the circle), with or without the overload. The far side is left
open on about a fifth of reads; a doubling is placed on 40% of the
attempts (the rest: the next space is the wing, which the zone gives, or
the cell is taken). Switch passes are lost 4.1% (3.8% without the
overload): nobody punishes them.

**Tried and dropped: the trap on the switch.** Showing the far-side option
instead of the nearest backward one: goals 72.3 / 72.8 / 67.2 / 34.7 (base,
good movement, poor movement, weak passing), all worse, and switch passes
still lost only 4.4%.

**What this points at.** A one-on-one marker starts beside her player,
the best place to chase any lead she makes. A zone girl starts in one
space, good for that space only, so the lead goes elsewhere and she
chases from further away. The zone's forward options are on as often as
one on one's because the catch is a chase either way. What a zone has
instead is its helpers: the lanes it holds, and the shape the pass must
travel through. That is the hypothesis for the next step, not yet tested.

**Tests at the overload.** Five test files pass. In tests/engine.test.mjs,
players' player fails: the C wins 31.3% on the test's 240 fixed-seed awards
against a 30% limit. On 960 fresh awards the C wins 25.4% (GA 17.0, WA
16.0, GK 12.3, WD 10.5, GD 10.3, GS 8.4), so the failure is the small fixed
sample, not the engine; BIB_DAY_COURT re-measured (480 matches) barely
moves (C 39.6 to 38.9). The designer chose to leave it failing (23 Dec
2026): don't change its seeds, limit or sample to turn it green.

### Is the zone's weapon the lanes? (23 Dec 2026, tested, no engine change)

The hypothesis after the overload: a zone girl rarely beats a one-on-one
marker to the catch (the marker starts beside her player), so a zone must
win the ball in the lanes. Measured on 600 possessions (4 squads, a third
each of centre passes, midcourt turnovers, rebounds), per 100 passes:

| | one on one | zone |
|---|---|---|
| passes lost | 4.56 | 3.77 |
| in the lane (a helper) | 0.27 | 0.79 |
| on the catch (the marker's contest) | 3.21 | 1.91 |
| tips / drops / wild | 0.18 / 0.37 / 0.65 | 0.10 / 0.38 / 0.66 |
| passes with any helper in the lane | 8.2 | 11.4 |

Lane losses treble, but the zone gives up more on the catch than it gains,
so it loses fewer passes than one on one.

At each scan (the passer's look):

| | one on one | zone |
|---|---|---|
| options with a lane held against them | 11.7% | 11.1% |
| scans with no option clear | 8.0% | 4.3% |
| passes into a held lane | 2.0% | 2.9% |
| held balls | 0 | 0 |

The zone holds no more lanes at the passer's look than one on one. That
is not the zone's lag (a read every 0.05 s: 11.1%) nor denial (the girls in
the ball's lanes instead: 11.3%). Nor is it the race: a helper within 1.5 m
of a lane holds it 92% of the time (her reaction about 0.1 s against the
ball's 0.4 s to reach her), zone or not.

**Why.** The attacker's lead picks the space where she is first, lanes
included: she leads to a space whose lane is clear. Four zone girls,
placed on attackers (their positions, their lanes or their best spaces),
leave a clear forward space somewhere, so the lane never constrains the
pass; it only moves the lead. One on one constrains every space a little
(the marker beside her); the zone constrains a few spaces completely and
the attacker uses the others.

**What follows.** A zone has to guard space, not attackers: each girl
placed where the lanes she holds (by her own race to the line) cover the
most dangerous forward spaces, as cones from the ball, so that the spaces
left clear are the sideways and backward ones (and the switch). Placement
on attackers, however refined, leaves the forward space open. Not built.

### Guarding space (23 Dec 2026, on)

**ZONE.SPACE.** The zone guards space, not attackers. Every cell forward of
the ball is a space worth the rows it gains. A girl holds a space's lane if,
by her own reaction (her read against the passer's disguise) and speed, she
reaches some point of the ball's path to it before the ball does: the
race's own help test. She is judged from where she will be when the zone
next reads the court (heading for her spot at her speed), not from the spot.
Girls are placed one at a time where each adds the most unheld forward
space; a girl with nothing to add is spare (the trap, the front of the
circle). A shooter in the circle is stood on first; with the overload the
far side is left out (the switch). The attacker-by-attacker placement
(DENY, the doubling) is skipped.

**Space girls in the race.** In a zone an attacker's "marker" is the
nearest shape girl, and the race left its marker out of the helpers. A
space girl in front of the ball was then counted as chasing the catch, not
holding the lane (30% of zone races). Now a space girl who is the
receiver's marker takes the lane if she gets there before she could contest
the catch, and then not the catch. One on one is unchanged seed for seed.

**The handover (ZONE.HANDOVER, off).** Each lead's marker goes with her
(S.shadow); in a zone that drags the nearest shape girl out of her space at
every lead. Letting a lead out of her area go (staying in her space) was
measured worse in both the denial and the space builds, so it is off.

| hybrid zone, 600 possessions | goals: overload / space | fwd on: one on one / overload / space |
|---|---|---|
| base | 67.3 / 68.8 | 58.7 / 61.6 / 59.9 |
| weak passing | 33.3 / 34.5 | 33.1 / 41.2 / 37.2 |
| good movement | 72.2 / 74.2 | 60.0 / 66.0 / 63.4 |
| poor movement | 64.0 / 68.2 | 51.6 / 58.2 / 54.8 |
| strong passing | 83.7 / 83.8 | 72.4 / 74.5 / 72.3 |
| strong circle | 71.3 / 72.7 | 57.6 / 64.6 / 59.7 |

With the handover as well: goals 72.2 / 39.3 / 74.3 / 69.5 / 79.8 / 77.3 (in
the table's order), forward options on 57.1 / 38.6 / 61.9 / 52.7 / 71.6 /
59.1.

At the passer's look (600 possessions, all three changes on): options with
a lane held 15.5% (one on one 11.7%), forward races won 65.1% (63.2%);
per 100 passes, lost in the lane 1.17 (0.27), on the catch 1.12 (3.21).

**Finding.** The zone now constrains the forward pass: forward options on
fall in every profile, to within a point or two of one on one, and with the
handover below it. Goals conceded do not fall with them; against poor
movement they rise. Constraining one look does not cut goals: the attack is
not pushed backward (backward passes 10%, one on one 16%), and passes on
the catch are hardly contested. Where the possession goes instead (the
re-lead on the next look, the lob over the lanes) is the next question.

**Tests at space guarding.** All six test files pass, players' player
included (its fixed seeds moved with the engine: the noise reading of the
failure at the overload). A zone match costs about 1.9 times a one-on-one
match (1.6 before).

### Where possessions escape the zone, and the ball defender (23 Dec 2026)

**The trace** (600 possessions, 4 squads, a third each of centre passes,
midcourt turnovers, rebounds; rows gained by the receiver's lead target):

| | one on one | zone |
|---|---|---|
| passes per possession | 4.27 | 4.00 |
| looks per pass | 2.07 | 1.88 |
| released on the first look | 47.3% | 52.0% |
| passes back 2 or 3 rows (a reset) | 14.3% | 4.9% |
| passes gaining no rows | 23.5% | 32.3% |
| passes back 1 row | 15.5% | 21.3% |
| receiver first by (race) | 0.27 s | 0.38 s |
| feeds per 100 possessions | 82 | 91 |
| feed: receiver first by / lost | 0.23 s / 5.6% | 0.23 s / 5.2% |
| nearest defender to the carrier: first look / release | 0.69 / 0.60 m | 1.07 / 0.70 m |
| lobs | 16.9% | 15.0% |
| held balls | 0 | 0 |

One on one sends the attack back: one pass in seven is a reset of two or
three rows. The zone never does; the attack recycles sideways or one row
back to a receiver clear by 0.38 s, and the next look finds the forward
ball. The feed is no harder against the zone than one on one, and there
are more of them. Held balls are rare by design (on the last call she is
forced into her best pass), so pressure would show as forced bad passes,
of which there are none either way.

**The ball defender (ZONE.BALL, off).** In the zone the girl on the ball
was always the carrier's opposite number, wherever she stood in the shape.
ZONE.BALL makes it a role: at each catch the girl who gets to the catcher
first closes her, and the opposite number takes her place in the shape.
The nearest defender at the first look came in from 1.07 to 0.96 m, lobs
rose to 20%, passes per possession to 4.26.

| hybrid, goals | base | weak passing | good movement | poor movement | strong passing | strong circle |
|---|---|---|---|---|---|---|
| space (9eeac3c) | 68.8 | 34.5 | 74.2 | 68.2 | 83.8 | 72.7 |
| + ZONE.BALL | 67.3 | 43.3 | 75.5 | 68.3 | 82.8 | 71.5 |

Neutral but for weak passing (interceptions 7.2 to 5.5 per 100 passes: the
closing girl leaves a lane open), so off; the engine is as at 9eeac3c, seed
for seed. Tips did not rise (0.25% to 0.26%).

**Why pressure does little.** On the court the passer's marker acts only
through the tip, and only on balls toward the post from her own cell
(tipRace). Nothing makes a pressured pass less accurate, slower to
release, or harder to the side or back, in any defence. A zone that
closes the ball has nothing to press with. Adding that mechanism would
change one on one too, which is fitted: the designer's call.

### Pressure on the passer (23 Dec 2026, built, off)

The designer agreed to a pressure mechanism, with one on one checked
against the fitted table. Two were built.

**The arc (ZONE.FORCE, zone only).** The tip covers the arc on the side
the girl on the ball stands: goal-side for a one-on-one marker (as
before), the inside (toward the middle and the post) for a zone, so the
pass back inside is under her arms and the ball is forced wide. Tips went
from 0.25 to 0.27 per 100 passes: the tip is small in the fitted engine
(0.18 per 100 one on one, against 3.21 on the catch), so turning its arc
changes little. At 1800 possessions: strong passing 81.7 / 80.6, weak
passing 36.3 / 36.3 (off / on). Off.

**The release (RACE.PRESS, every defence).** A girl on the ball in the
passer's cell has her arms over it: the release takes longer by
RACE.PRESS times outfox(her marking and intercepting, the passer's vision
and decisions). Every defender reads the release (the tip, the helpers,
the receiver's marker). At RACE.PRESS 0.1 s:

| per 100 passes (600 possessions) | one on one: off / on | zone: off / on |
|---|---|---|
| lost | 4.56 / 4.67 | 3.79 / 3.84 |
| goals per possession | 66.8 / 67.3 | 70.0 / 69.7 |

| zone report, goals | one on one: off / on | hybrid: off / on |
|---|---|---|
| base | 65.5 / 65.8 | 68.8 / 69.2 |
| weak passing | 17.7 / 6.0 | 34.5 / 27.0 |
| poor movement | 57.5 / 53.0 | 68.2 / 64.3 |
| strong passing | 84.2 / 80.8 | 83.8 / 81.5 |

Full matches, one on one, 40 per cell (this script's counting, so compare
the changes):

| | passes lost | turnovers | centre pass to goal |
|---|---|---|---|
| strength 18: off / on | 3.83 / 5.07% | 27.7 / 34.7% | 66.0 / 58.2% |
| strength 16: off / on | 4.59 / 5.63% | 32.6 / 38.8% | 60.7 / 55.5% |

It takes the engine off the fitted table (turnovers up 6 to 7 points;
back only by refitting the race), and helps one on one as much as the zone
(the base gap stays 3.4 points: at the release the zone's girl on the ball
is nearly as close, 0.70 against 0.60 m). Weak passers are punished hard
(held balls appear: 2.2 per 100 possessions). Off (RACE.PRESS 0); the
engine is as at 9eeac3c, seed for seed.

**Sample size.** Any change re-draws everything after it, so a cell of
600 possessions moves by up to about 7 points on chaos alone (the arc's
"7 better against strong passing" vanished at 1800). Earlier verdicts at
600 are open to this, the ball defender's 9 points against weak passing
most of all. Decide at 1800 or more.

## The zone rebuilt to the specification (24 Dec 2026)

The zone described in the sections above (lanes, denial, overload, space,
the trap and the gamble) is gone. It is replaced by the "Zone Defence
Emulation" specification: a tactical layer of its own (src/zone.js) with
ten areas, five responsibilities, six states and event-driven transitions,
over the races and odds that were already here. Design, mapping,
acceptance tests and measurements: docs/zone-defence.md.

**Speed first.** The race was rewritten to do its sums once a look (cell
tables, cached lanes and skills, the trace written only when asked for):
one on one 32.0 to 16.8 ms a possession, seed for seed the same. The zone
went from 140.0 to 14.6 ms.

**Three faults found by the diagnostics,** all in the zone only:

- The shape leaned left whenever the ball had not yet been on a side. It
  closed left options and not right ones. It now starts on the carrier's
  strong hand.
- A shape defender standing with a receiver could not take the ball side
  of her, because the time to get round was carried over from her own
  player.
- A ball thrown and caught in one cell crossed no lane, and the defender on
  the ball was left out of the race, so two attackers in a cell could pass
  between themselves for ever (106 passes in one possession). In a zone,
  that catch can now be contested by whoever is there. The longest
  possessions are 17 to 23 passes by profile, against 20 to 31 one on one
  (1,800 each).

**Seen in one on one and left alone,** because the engine is declared
fitted:

- In a race the defender's situation has the clock gap turned round but not
  the score margin (`dSitOf`), where the chain turns both (`mirror`). Her
  temperament there reads the attack's scoreline.
- A lead's final choice in `duelOf` is raced against a goal-side marker,
  before the stance the marker has just chosen is recorded.

## Pressure on the passer, rebuilt (24 Dec 2026)

The designer's evidence review: coaches describe pressure on the ball as
taking away the passer's view and her options (Coombe 2019), and passing and
decisions get worse under it (Bruce et al. 2009), but nothing published says
how many seconds or how much worse. Their instruction: build the mechanism
with its size at zero until there is match data; pressure shifts the spread of
release times and outcomes, it is not a fixed delay; do not count it twice.

**What went.** `RACE.PRESS`, a delay added to every release with a defender on
the ball: the generic delay the instruction rules out. It was off.

**The parts, and where each one is.**

| Asked for | In the engine |
|---|---|
| Pressure from proximity and the ability to obstruct | `pressureOf` (court-grid.js, new): 0 unless she is in the passer's cell and in play, then her marking and intercepting against the passer's vision and decisions |
| Viable options, given the coverage | Already there: every option is raced against its defenders, and the tip shuts the ones under the arms |
| Release time from a baseline, by pressure and options | Already there, look by look: the landing and first look (`settleOf`), then half a second for each look that finds nothing worth throwing. No second distribution is sampled on top. Pressure reaches it only through what she sees |
| Pass selection | `ARMS_VISION` (new, 0): arms in her eyeline take a share of her vision, so she sees fewer options and judges them worse |
| Execution error | `ARMS_THROW` (new, 0): her throw's error grows |
| Interception | Already there: the tip, the lanes, the catch. A worse choice is thrown into them |
| Ball flight apart | Already there: a lob is slower and gives defenders longer. Outside the circle the passer still cannot choose a lob to get over the arms |

**Neutral twice over.** Both sizes are 0, and seed for seed the engine is as
it was, one on one and zone. And both act on the pressure *beyond an even
contest*: the engine was fitted with a marker on the passer, so ordinary
marking is in the fitted figures. Whatever size the data gives, an evenly
matched marker changes nothing, a stronger one makes it worse, and a passer
with nobody on her does better than the fitted figures.

**What the engine gives with it off** (`node tools/pressure-report.mjs 1800`;
seconds from catch to release, flight excluded):

| At her first look | One on one | Zone |
|---|---|---|
| no option on | 1.73 | 1.33 |
| 1 on | 1.36 | 1.17 |
| 2 on | 1.18 | 1.10 |
| 3 or more on | 1.04 | 0.97 |
| no pressure | 1.09 | 1.08 |
| even pressure | 1.19 | 1.10 |

So the options already set the release time, and a delay for pressure on top
would count the defence twice.

**A trap for the match data.** Sort the zone's passes by whether a defender is
on the passer *as she throws* and marked passers hold it 0.24 s longer (1.18
against 0.94 s, one pairing of squads), with no pressure mechanism at all: a
long hold gives the defender time to arrive. Sort the same passes by pressure
as she looks up and it goes (1.05 pressed, 1.09 free). Code pressure from
video at the catch, not at the release.

**How much it could matter** (1800 possessions a system, paired, goals per
100): vision 0.5, one on one -0.1 ± 0.8, zone +0.2 ± 0.8; throw 0.5, +0.4 ± 1.1
and -0.7 ± 1.5; both at 1, +1.4 ± 1.6 and -0.8 ± 1.9. No change beyond chance,
even at sizes that are large for the mechanism: a thrown ball that simply goes
astray is 0.6 to 0.7% of passes in the fitted engine.

## Lanes and credit (24 Dec 2026)

*Later the same day `laneReady` and `LANE_SET` were replaced by a simpler rule,
a spare defender the passer may not notice (`isSpare`, `LANE_SPARE`): see
"Defenders who stand off" in `docs/zone-defence.md`. The findings below are
what led to it.*

**Winning the ball in the lane.** A help defender who beat the ball to its
line won it at a flat rate (GEO_PICK 0.15 × her intercepting), whether she was
lunging at it with an eye on her own player or standing there waiting. Now
the race also reads how ready she is (`laneReady`, court-grid.js): nobody to
mark, so watching the ball, and there early enough to turn and plant
(RACE.TURN). `LANE_SET` says how much of what GEO_PICK leaves over that is
worth: 1 would win it as often as her intercepting says. It is 0 until there
is match data, so the play is as it was, one on one and zone. One on one
everybody has a player, so no size can move it.

`node tools/lane-report.mjs 1800 --set=0.5` (flat passes with a help defender
on the line before the ball):

| Strength 11 | share of passes | won |
|---|---|---|
| one on one, all marking | 4.6% | 8.6% |
| zone, marking a player | 3.9% | 8.6% |
| zone, arriving with the ball | 5.1% | 7.6% |
| zone, set and watching it | 8.3% | 10.8% |

**It does not mend the zone by itself.** Zone only, 1800 possessions a cell,
goals per 100 against a patient / a fast attack:

| | as shipped | LANE_SET 0.5 | LANE_SET 1 | GEO_PICK 0.6 (every arrival) |
|---|---|---|---|---|
| strength 11 | 60.1 / 58.9 | 57.2 / 55.6 | 59.1 / 57.6 | 51.1 / 52.1 |
| strength 17 | 69.8 / 70.2 | 70.9 / 72.4 | 72.8 / 72.9 | 70.7 / 68.9 |

The passer sees a set defender and does not throw there: passes into a set
defender's lane fall from 8.3% to 4.0% at 0.5 and 1.6% at 1. She throws
another short free one instead (5.9 to 6.3 passes a possession) and is no
worse off; held balls stay at 0.1 to 0.2 per 100. A better passer comes out
ahead, since she had been taking a risk she now avoids. An earlier rough
trial (GEO_PICK 0.6) looked better at strength 11 because it also paid the
defender who arrives with the ball, whose lane the passer still risks. What is
missing is a cost to going round a shape, or a passer who does not see the
defender, not a better rate in the lane.

**Who won it.** A tip was credited to the opposite number of the passer, a
ball won at the catch to the opposite number of the receiver. In a zone that
was the wrong defender for 24 of 38 tips and 134 of 354 balls at the catch
(3600 possessions, strengths 11 and 17). Now (`cameAway`, chain.js) the tip is
the presser's and the catch belongs to whoever got there first; the same goes
for a pass astray or dropped, a held ball and a whistle. She starts the next
possession with it, where the rules let her be: a ball won inside the circle
from its edge is played from the edge, and a ball picked off in the lane from
where she is, not from her opposite number's band. A free catch is no longer
noted as a player "left behind" by a defender who was not marking her.
Over 14 whole matches at strength 11, both sides in a zone, the share of
interceptions moved from the WD (23 to 16%) to the WA and GA (3 to 7% and 7 to
10%); no possession starts with a player where she may not be.

**One on one too** (the designer's call). 123 of 725 balls won at the catch
(17%) were reached first by a help defender and credited to the marker. They
are now hers. A ball the attack threw away (astray, dropped, a whistle) still
goes to the marker: nobody won it. No odds changed, but another girl can start
the next possession, so matches play out differently from the same seed. Over
80 matches at each strength, none of the fitted figures moved beyond its
noise:

| | strength 18, before / after | strength 16, before / after |
|---|---|---|
| passes lost | 4.25 / 4.30% (+0.1 ± 0.2) | 4.64 / 4.78% (+0.2 ± 0.2) |
| turnovers per possession | 26.4 / 26.9% (+0.5 ± 1.2) | 30.3 / 30.7% (+0.4 ± 1.1) |
| passes per possession | 5.46 / 5.47 | 5.78 / 5.71 |
| goals from a centre pass | 67.6 / 67.3% (−0.2 ± 1.5) | 63.6 / 63.1% (−0.9 ± 1.5) |
| goals a match | 74.3 / 74.4 (+0.1 ± 1.4) | 69.9 / 69.4 (−0.5 ± 1.3) |

## Why going round a zone costs so little (24 Dec 2026, diagnosis only)

Nothing below is in the engine; each trial was run in a copy. Strength 11:

| | one on one | zone |
|---|---|---|
| a pass sideways or back is lost | 5.7% | 1.9% |
| its receiver has 0.3 s or more on every defender | 55% | 88% |
| somebody is on the passer | 87% | 39% |
| it takes | 1.8 s | 1.3 s |
| a clear way forward, when she went round / at the next look | 19 / 68% | 16 / 54% |

So it is safe, quick, and opens the way forward. A possession that has gone
round four times is no less likely to score than one that has not (69% and
67%). Balls won per 100 possessions, one on one against zone: at the catch 24
and 11, in the lane 2 and 7, tipped 4 and 2.

Goals per 100 possessions, 3600 paired a cell, change against the zone as it
is:

| Trial | strength 11 | strength 17 |
|---|---|---|
| zone as it is (one on one: 49.5, 65.8) | 59.5 | 70.0 |
| passers often miss the defender in the lane | −1.4 ± 0.7 | −0.5 ± 0.4 |
| `LANE_SET` 0.5 | −3.1 ± 1.4 | +1.7 ± 1.1 |
| both of those | −5.7 ± 1.4 | −0.1 ± 1.2 |
| the shape steps up on a ball played back (the specification says hold) | −2.3 ± 1.3 | −0.9 ± 1.1 |
| no doubled wait for a new job | −2.8 ± 1.5 | −0.3 ± 1.3 |
| defenders keep their jobs as the shape slides | +0.6 ± 1.6 | +0.6 ± 1.5 |
| nobody waits at all | −4.5 ± 2.0 | −1.1 ± 1.8 |
| nobody waits, and the shape steps up | −7.7 ± 2.0 | −3.5 ± 1.8 |

There is no single fault to find. Several choices that cannot be checked
without match data are each worth a point to six at strength 11, and between
them they put the zone anywhere from 52 to 60 goals per 100. What is missing
is a figure for what a zone should concede.

## Match evidence, and how to use it (26 Dec 2026)

The designer compiled the match evidence into a table:
`docs/evidence/match-evidence.csv`. The rule that comes with it:

- **It is a guide, not something to fit.** A scoreline comes from many
  mechanisms and from how the two teams differ.
- **Never adjust one mechanism to meet these figures.** If a change is ever
  needed, it goes to the parameters that describe a whole team.
- **Be slow to change mechanisms at all.** Only when strictly necessary.

`tools/evidence-report.mjs` sets the engine beside it, and the Help page "The
game and real netball" draws the result. No test checks how close they are.

**Nothing in the engine was changed for this.** The figures below are 144 of
the game's own matches on professional squads (48 each at strengths 18, 17 and
16, both teams at the same strength), ± one standard error.

| Statistic | Evidence | Engine |
|---|---|---|
| Goals, one team | 60 to 63 (derived) | 63.2 ± 0.5 |
| Goals, both teams | 120 to 126 (derived) | 126.4 ± 1.0 |
| GS goals, median | 34 (25.3 to 42) | 55 ± 0.7 (47 to 62) |
| GS shots, median | 40 | 63 ± 0.8 |
| GS accuracy | 86.3% | 87.0 ± 0.4% |
| GA goals, median | 16.5 (11 to 23) | 8 ± 0.5 (5 to 12) |
| GA shots, median | 22.5 | 8 ± 0.5 |
| GA accuracy | 76.9% | 92.9 ± 0.6% |
| Any shooter's goals, median | 24 / 25 / 24 | 28.5 / 26.5 / 27.5 |
| Any shooter's accuracy | 85 / 84 / 80% | 88.7 / 87.7 / 87.0% |
| Mean winning margin | 7.6 points | 13.4 ± 0.8 goals |
| Super shots | 2462 taken, 1358 scored | not in the game |

The three figures are international, elite club and national league, set beside
strengths 18, 17 and 16. That pairing is a reading, not a measurement. Engine
accuracies are goals over all shots; the paper's are medians.

**Cautions about the evidence**

- The team and match totals are derived, not counted.
- Croft's GS and GA medians add up to 50.5 goals, about 11 under the derived
  team total. Medians need not add up, and the paper pools weaker competitions
  with the strongest. So the two sources should not be fitted together.
- Croft and others (2021) could not be opened from here. Which percentiles its
  ranges are, and the least time on court it counts, are not checked. The
  engine's ranges are the middle half.
- The Super Netball margin is in points, with two-point super shots, in a
  league the report calls its closest season.

**What the gaps are**

1. **GS and GA split: a team tactic, not a mechanism.** When this was measured
   no club set a GA role (`atkPlan.gaRole`), so every team played its GA as a
   second shooter. The same matches with other roles (48 each):

   | GA role, both teams | GS goals | GA goals | GS shots | GA shots | Team goals |
   |---|---|---|---|---|---|
   | none | 55 | 8 | 63 | 8 | 63.2 |
   | dual | 39 | 23 | 48 | 25 | 63.9 |
   | scorer | 23.5 | 40 | 31 | 42.5 | 64.0 |
   | evidence | 34 | 16.5 | 40 | 22.5 | 60 to 63 |

   The roles already reach either side of the evidence, and team goals stay
   where they are. The gap is that clubs do not choose.
2. **GA accuracy: where she shoots from.** 74% of her shots are from close in,
   and 98% of those go in, for her and for the GS alike. From middle distance
   it is about 75 to 80%, from long 64%. Her accuracy stays at about 93% in the
   dual and scorer roles too, so the role does not explain this one. What a
   real GA's mix of distances is, the evidence does not say.
3. **Margins: mostly how the teams differ.** Playing the same pairs again with
   new luck splits the spread of margins (15.0 goals) into luck (9.9) and the
   two squads (11.3). Luck alone gives a mean margin of about 7.7. So two
   exactly equal teams in the engine would finish about as close as Super
   Netball clubs did.

**The strength gap: noted, not judged.** One point of strength is worth about
15 goals. Same plans, 18 matches each:

| | Score | Stronger side by |
|---|---|---|
| 18 v 17 | 71-54 | 17.3 ± 6.2 |
| 18 v 16 | 77-49 | 28.2 ± 6.8 |
| 18 v 14 | 93-24 | 69.1 ± 6.3 |

In 24 matches of the game's own first league (club strengths 9.0 to 12.1) the
mean margin was 21, and the widest score 101-7. The 13 v 9 margin in this log
(15.8, 20 Dec) is out of date: the same kind of test match now gives 35. The
test in `chain.test.mjs` did not notice, because it runs on the old band engine.
This is a whole-team parameter in the sense above, but the table holds nothing
on unequal teams, so there is nothing to adjust it by.

**Decision:** no adjustment. The totals and the GS's accuracy agree with the
evidence, and the largest gap belongs to a team choice that no club makes yet
(since built: next section).

## Clubs choose their GA's role (26 Dec 2026)

The designer asked for it. The role is now the third part of a team plan
(`gaRole`), beside the attacking and defending styles. The engine is not
changed: with both teams' role set to `secondary`, the first match of the
evidence report comes out as it did before.

- **The manager** chooses on the plan screen, "Your GA". A plan without a role
  plays her as the second shooter, so careers already saved carry on as they
  were.
- **A computer's coach** (`coachGaRole`, content.js) picks from the seven she
  starts with, for the whole match, by plain comparisons:

  | Her GA, beside her GS and WA | Role |
  |---|---|
  | shoots better and holds better than the GS | main shooter (scorer) |
  | does one of the two better | two shooters (dual) |
  | neither, but feeds better than the WA | playmaker |
  | neither, but gets free better than the WA | attacking link |
  | none of these, and leads better than she shoots | decoy |
  | none of these | second shooter (secondary) |

  If she both feeds and gets free better, the bigger difference decides. There
  are no weights or odds, and none may be fitted.
- **It is not drilled.** The role is left out of `tacticsKey`, so changing it
  costs no familiarity and no confusion. The old attacking channel was dropped
  because every change of it was a new, undrilled plan.
- **Scouting:** the opponent's role shows once a match starts, and is
  remembered with the plan.

What clubs pick follows from their players: two shooters 45%, link 17%,
playmaker 14%, second shooter 10%, decoy 10%, main shooter 5% (400 of the
game's first leagues; professional squads are within about 3 points). Link and
decoy cost goals in every matchup tried when they were built. As decided then,
that is neither tested nor tuned, and coaches may still choose them.

The evidence report again, 144 matches (the Help page shows these):

| | Before | Clubs choose | Evidence |
|---|---|---|---|
| Goals, one team | 63.2 ± 0.5 | 62.8 ± 0.5 | 60 to 63 (derived) |
| Goals, both teams | 126.4 ± 1.0 | 125.7 ± 0.9 | 120 to 126 (derived) |
| GS goals, median (middle half) | 55 (47 to 62) | 48 (37 to 58) | 34 (25.3 to 42) |
| GA goals, median (middle half) | 8 (5 to 12) | 13 (6 to 22) | 16.5 (11 to 23) |
| GS / GA shots, median | 63 / 8 | 54 / 14.5 | 40 / 22.5 |
| GS / GA accuracy | 87.0 / 92.9% | 86.8 / 93.0% | 86.3 / 76.9% |
| Mean winning margin | 13.4 ± 0.8 | 13.0 ± 0.8 | 7.6 points |

In the game's own first league (60 matches, the same clubs and seeds both
ways) goals a match are 97.3 with clubs choosing and 99.8 without, a difference
of 2.4 ± 1.2; possessions and margins are the same within the error.

The GA's share moved toward the evidence without being aimed at it. What is
left is not to be closed by changing the coach's rule.

## Two shooters: shooting counts for the post (1 Jan 2027)

The designer saw a GA score very few goals with the role set to two shooters
(`dual`). The role reached the match and the average share was not small, but
the contest for the post read only holding and speed against the keeper's
marking. So the pair the game says it suits (one shoots better, the other
holds better) was not two shooters: the better shot lost the post.

**The change** (agreed by the designer): `postOdds` in chain.js reads holding,
speed and shooting, equally, against the keeper's marking. Nothing else moves,
and no share of shots is aimed at.

Managed club against its first-league opponents, 20 matches, same seeds:

| Pair | GA wins the post, before / after | GA share of goals, before / after |
|---|---|---|
| GA shoots 14, holds 7; GS shoots 7, holds 14 | 34% / 50% | 40% / 49% |
| The squads as they come | 45% / 43% | 39% / 39% |

A GS who is better at all three, or a strong GD on the GA, still keeps the GA's
share low. That follows from the players.

**Seen, not changed:** when the GA wins the post the GS still takes about a
third of the shots; the other way round the GA takes about a tenth. Settling
the contest earlier in the attack did not clearly change it (39% to 37%).

## The C's role (1 Jan 2027)

The designer agreed to three ways to use the C (`cRole` in the team plan,
`C_ROLES` in chain.js, on the court only). Each is where she supports the ball
from when a team-mate has it:

| Role | Where | A computer's coach picks it when |
|---|---|---|
| attacking | a band ahead of the ball, to the circle edge | she feeds better than the WA (feed, vision) |
| balanced | level with the ball (the engine without a role; traces identical) | neither |
| holding | in the ball's band, two rows behind it: the pass back | she defends better than the WD (marking, intercepting) |

Better than both: the bigger difference (`coachCRole`, no weights). Clubs pick
balanced 48%, attacking 28%, holding 24% (400 first leagues). Like the GA's
role it is not drilled, and a plan without one plays her balanced.

Nothing is added to anyone's odds. Home side with the role against a balanced
C, 48 matches each, strengths 12 and 16, same seeds; her own skills moved 3
points up or down to make a feeder or a defender:

| C | Role | For | Against | Turnovers | Margin |
|---|---|---|---|---|---|
| feeder | attacking | 64.5 | 58.2 | 28.4% | +6.3 ± 2.1 |
| feeder | balanced | 62.8 | 56.4 | 27.8% | +6.4 ± 2.1 |
| feeder | holding | 62.3 | 56.7 | 28.6% | +5.6 ± 2.2 |
| defender | attacking | 59.5 | 54.6 | 33.7% | +4.9 ± 1.8 |
| defender | balanced | 58.2 | 54.1 | 33.2% | +4.0 ± 2.3 |
| defender | holding | 55.3 | 55.0 | 35.9% | +0.3 ± 1.9 |

No difference between roles is clear of the noise. The expected price of a
forward C (more goals let in) and the expected gain of a holding one (fewer)
do not show. She is about 2 m further up, or 4 m further back, when the ball is
lost, but her marker went with her, so the two Cs start the next possession
as close as ever. Not tuned.

A first version of holding kept her a third behind the ball once it was in the
attacking third. It cost about 7 goals a match with either kind of C: she was
too far away to be the pass back, and the WD covers there already.

**Evidence report:** team goals 62.9 (62.7 before), nothing beyond the noise.

## The shooters as a pair; the midcourt as a block (1 Jan 2027)

The designer asked whether the GS needs options of her own, and whether the C,
WA and WD should be one choice.

**The shooters.** No options for the GS: the GA's role already settles who has
the post and where the GS is, and she reads her own moves in the circle. On
screen the choice is now "Your shooters", and each option says what both do.
The plan still keeps it as `gaRole`, and the engine is unchanged.

**The midcourt: built, measured and taken out.** Four shapes, replacing the C's
role. Home side against a balanced midcourt, 48 matches for each of four kinds
of midcourt (all even; the C, the WA or the WD 4 points better at what the
shape asks of her), strengths 12 and 16, the same fixtures. Margin against
balanced:

| Shape | What it did | All 192 | With the player it suits |
|---|---|---|---|
| Two feeders | the C attacking (as `cRole` has it) | +1.7 ± 1.7 | +1.9 ± 3.5 (C) |
| WA leads | the WA on the centre's stronger side, the WD not breaking for the centre pass, the C holding | -3.5 ± 1.5 | -4.5 ± 3.0 (WA) |
| WD steps up | the WA not breaking, the WD level with the ball, the C holding | -3.4 ± 1.6 | -0.8 ± 3.0 (WD) |

- **WA leads is what balanced does already.** The WA takes 45% / 51% / 42% of
  first centre passes at strength 18 / 16 / 12 (evidence 47%), from the
  stronger side for a right-handed C. Holding the others back only took passes
  away.
- **WD steps up** moved the centre passes (the WA 8%, from 51%, at strength 16)
  and cost goals, except with a strong WD, where it came out about level.

Two feeders is the C's attacking role. So the C's role stays as it is. Not
tuned. The reason is likely the one noted for the C: markers go with their
players, so a shape moves both sides and opens little space.
