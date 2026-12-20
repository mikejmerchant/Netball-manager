# Player instructions: what each one means

Agreed one by one with the designer, December 2026.

**Built so far:** the Decisions attribute (16 Dec 2026); the thirteen removals,
with switching handed to the defence's own understanding and a new team
session, Switching marks, to teach it (19 Dec 2026); the four on-ball
instructions (19 Dec 2026, see below: their effect is still within noise);
the instructions without the ball (19 Dec 2026, stage 3 below; Watch for
trouble dropped on 20 Dec 2026); the duel instructions (20 Dec 2026, stage 4
below); forcing wide as the default habit (20 Dec 2026, stage 5 below); six
weak instructions removed after re-measuring (20 Dec 2026, below).

### Instructions no longer teach (20 Dec 2026)

With most rungs gone, the designer chose: understanding is learned in
training and by playing; instructions are match tactics only. A girl one
tier short is still stretched (she manages it some of the time) and two
short still flounders, but neither teaches her anything.

- **Match experience** (`applyMatchExperience`, career.js): every quarter
  in a bib teaches the concepts that bib lives with (`POS_CONCEPTS`: a GK
  denying the front, help cover, switching and boxing out; a GS working the
  circle, leading, spacing, choosing the pass and the turnover moment), at
  `MATCH_UNDERSTANDING` 0.45 points a quarter per concept before her rates,
  each tier harder than the last, up to her ceiling.
- Calibrated so that AI sides grow as before the removals: about 1.0 tiers
  per girl per season (0.65 from training, drilling and epiphanies; briefs
  gave the other 0.35). A managed side that gives no briefs now grows about
  0.6 (it was 0.3).
- AI coaches no longer favour a stretch "to teach". The manager hears only
  when a brief was beyond a girl. An epiphany favours the concepts of the
  bibs she wore that day.

### The weak instructions: re-measured, removals proposed (20 Dec 2026)

Every instruction that had not shown its benefit was measured again on the
current engine (32 squad pairs × 6,000 possessions; net goals per 100
possessions for the side giving it, at both ends; noise about ±0.3):

| Instruction | Where it suits | Plain | Where it doesn't |
|---|---|---|---|
| Take the safe ball (C, 40 pairs) | +0.19 | −0.13 | |
| Take the safe ball (GK) | −0.12 | −0.41 | −0.30 |
| Wait for the better ball (C) | +0.05 | +0.25 | +0.27 |
| Throw it early (C) | −0.35 | −0.19 | −0.60 |
| Look up first (GD) | +0.17 | −0.09 | +0.08 |
| Get in front of her (WD) | −0.21 | −0.54 | −1.03 |
| Show for the ball (WA) | 0.00 | −0.42 | −0.26 |
| Cover across (C) | +0.16 | +0.04 | +0.08 |
| Cover across (GD) | −1.85 | −1.72 | −1.38 |
| Hold the width (WA) | −0.08 | −0.37 | −0.52 |
| Give her room (WA, stage 3) | +0.62 | +0.45 | +0.44 |

Found and fixed: Cover across judged where a defender may go in the
attacking side's bands, so a GD could only double a player where that
player could not go (`defGround`). With the fix, a GD who leaves her GA
to double the WA always costs her side about 1.5 to 2 goals per 100: a free
shooter near the post is worth far more than a tighter WA. That is real
netball, and it means the instruction has no use for a GD or GK.

Tried and dropped, as neither moved the measurement beyond noise: a weak
passer rating her own throw nearer an average one (so that taking the
safe ball away from her would help), and a weak passer's ball being easier
to pick off in the lanes the longer it flies (it also pushed the 13 v 9
margin over its limit).

Proposed to the designer: remove the instructions that never show their
benefit, or that the engine cannot give a realistic reason to use. Agreed;
six removed (below), then Give her room, which helped every side. Take the
safe ball and Show for the ball stay: the first works the right way round,
if weakly; Show for the ball is real netball.

### Removed after re-measuring (20 Dec 2026): kept here for another approach

The designer asked for these to be kept on record, since a different
mechanism might make them work. Save version 18 drops them from a saved
week (version 19 for Give her room). For each: what it meant, what was
built, and why it did not work.

- **Wait for the better ball** (ballChoice, tier 2). Meant: for a girl who
  throws to the first team-mate she sees. Built: first as reading every
  option; then, after it hurt poor judges, as holding while her two best
  options looked closer than her misjudgement (`WAIT_CLOSE` 1), each look
  sharpening the read while the defence closed. Failed: three versions,
  always backwards or flat (latest +0.05 where it suits, +0.27 where it
  does not). One passer's judgement carries little weight in the engine,
  and holding costs as much as the better read gains.
  *Another approach:* a "first option" habit as a real weakness (a girl who
  locks on to one receiver), so that the brief has something to cure.
- **Throw it early** (ballChoice, tier 3). Meant: for a girl who holds on
  too long. Built: her release threshold lowered (`EARLY_GO` 0.1), the
  throw wilder (`HURRY_WILD` 0.5) and easier to tip (`HURRY_Q` 0.05).
  Failed: nothing in the engine makes a girl hold on too long, so only the
  cost showed (−0.35 where it suits). *Another approach:* give slow
  deciders a natural hesitation on a close call; the brief then takes it
  away. A training aid (speeding up her release over time) was also part
  of the meaning and was never built.
- **Look up first** (transition, tier 2). Meant: after winning the ball,
  look up the court before deciding. Built: on the first pass after a
  turnover, Wait for the better ball while reading every option, while the
  turnover edge fades (`TRANSITION_FADE`, which stays for every carrier).
  Failed: a narrower copy of Wait for the better ball, too small to measure
  (+0.17 where it suits, +0.08 where it does not). *Another approach:* a
  defender who wins it and throws to the nearest girl as a habit.
- **Get in front of her** (denyFront, tier 1). Meant: the sideline shout to
  an inexperienced marker. Built: she always fronts instead of reading the
  duel (`STANCE_NOISE` guess). Failed: an always-front was worse than an
  inexperienced marker's guess in every matchup tried (−0.21 where it
  suits, −1.03 where it does not). *Another approach:* fronting needs a
  matchup where it clearly pays (a short attacker, a strong holder, a weak
  lob from the passer) before a brief can help.
- **Cover across** (helpCover, tier 2). Meant: double up on an attacker who
  is beating a team-mate, leaving one's own player freer. Built: the
  defender picks the attacker who most beats her marker on ground they
  share; that receiver less free (`DOUBLE_SEP` 0.5) and her pass read
  twice; her own attacker freer (`DOUBLE_LEAVE` 0.5). A reach bug was fixed
  just before the removal (`defGround`). Failed: for a C it changed nothing
  (+0.16); for a GD it always cost 1.4 to 1.9, as leaving a shooter near
  the post is worth more than a tighter WA. That part is real netball.
  *Another approach:* a C or WD helping only, with the freedom she gives
  scaled by how dangerous her own attacker is; or doubling as a team
  defence rather than a brief. `helpCover` understanding still matters (help
  defenders' reading of the lanes; switching).
- **Hold the width** (spacing, tier 2). Meant: stay wide and spread the
  defence. Built: help defenders read every other lane worse (`WIDE_PULL`
  0.3) and her marker has no help, but the pass to her longer and wilder
  (`WIDE_WILD` 0.5, `WIDE_CLOSE` 0.5). Failed: never helped (−0.08 where it
  suits, −0.52 where it does not). *Another approach:* width as part of the
  forcing-wide duel (an attacker who refuses the sideline), or a team shape.
- **Give her room** (spacing, tier 1). Meant: trust the long pass; stay up
  the court and don't come short, stretching the court for the others; for
  the girls in front of a strong passer. Built: she stays a band up with no
  lead back, her marker goes with her; a team-mate in the space between the
  ball and her is freer (`ROOM_SPACE` 0.15), and lane interceptions on the
  long ball to her fall (`ROOM_LANE` 0.5). Failed the designer's rule: it
  helped every side, by +0.4 to +0.6 goals per 100 possessions, whether or
  not it suited (+0.62 where it suits, +0.44 where it does not). Its cost,
  one fewer short option, almost never mattered. *Another approach:* a real
  cost for a weak passer (the long ball to her floats and is picked off; a
  wild throw over her head), so that it only pays in front of a strong one.
  The spacing understanding stays (it is trained, and shown on her card).

### Stage 2, the on-ball instructions: built, effect still to settle

Built as agreed: Take the safe ball (no pass longer than one band), Wait for
the better ball (weigh what she sees, and hold while two options look close;
since the judgement change) and Look up first (the same, reading every
option), Throw it early (a sooner, wilder
release). Two mechanisms were needed for time to cost anything: the defence
settles while the ball is held (`HOLD_CLOSE`, every receiver), and the
turnover edge fades while it is held (`TRANSITION_FADE`).

Measured (20 squad pairs × 6,000 possessions; goals per 100 possessions,
plain / suits / doesn't suit; noise about ±0.4): every effect is between −0.7
and +0.3, within noise, and Wait for the better ball is still backwards. The
reason is structural: one passer's judgement carries little weight in the
engine. A whole side's vision and decisions at 2 against 18 is worth 5.1 goals
per 100 possessions; perfect judgement, no misjudgement at all, is worth 2.6
over today. An instruction that changes one passer's judgement can only move a
fraction of that.

AI coaches pick instructions by the teaching ladder (the next rung), not by
whether they suit the player. Now that these instructions cost something
where they do not suit, that raised possessions lost from 34.2% to 35.7%.
(Fixed since: see "AI coaches brief by suitability" below.)

### Stage 5, forcing wide as the default habit: built

As agreed under item 21: a WD or GD forces her WA or GA wide as a habit,
not a brief, once she understands denying the front well enough. A tier 1
marker does not channel at all, tier 2 a third of the way, tier 3 fully
(`CHAN_MIN`). In the league nearly every WD and GD is at tier 2. Told to
force her onto her weak side, she does not channel.

- **The benefit:** the attacker is pinned to the sideline, less free
  (`CHAN_PIN`). Passing from the line her angles halve, so her passes are
  easier to tip and read (`CHAN_ANGLE`). In the circle a GA leading out is
  caught further from the post, towards the baseline.
- **The inside roll:** a quick, driving attacker sometimes splits inside
  her marker and is then much freer, the middle open (`SPLIT_*`).
- **The pocket feed:** from a pinned passer, a GS who holds her keeper is
  freer, fed high or behind (`POCKET`).
- **The give-and-go:** a pinned WA passing to the C, who runs through the
  middle her WD has left, unless their C shifts across (`CHAN_GIVE`, less
  as the defending C understands help cover).
- **Penalties:** the marker drifts into her path as she turns inside: more
  defensive contact on her catch (`CHAN_CONTACT`).

The first version cost the defence 0.66 goals per 100 possessions on
average: average attackers split inside on 15% of looks. Splits were made
rarer for an even matchup and more dependent on speed, and the pin firmer.

Measured on the final settings (20 squad pairs × 6,000 possessions; goals per
100 possessions the defence saves by channelling, WD and GD at tier 3, against
each attack; noise about ±0.25):

| Against | Saves |
|---|---|
| An average attack | +0.22 |
| Slow WA and GA | +0.49 |
| Quick, driving WA and GA (the inside roll) | +0.00 |
| A GS who holds her keeper (the pocket feed) | −0.11 |
| Their C slow to cover (the give-and-go) | +0.16 |

The habit pays on average and most against slow attackers, and each counter
takes it away, the pocket feed most. The give-and-go shows only a little. In
the live game possessions lost are 34.8%, goals 44.0%.

### Stage 4, the duel instructions: built

- **A marker reads the duel.** Outside the circle her stance is no longer
  drawn: she weighs, for fronting and for goal-side, the lead her attacker
  would make against it and where it leaves her, and takes the better, through
  a guess that shrinks as she understands denying the front. (In the circle the
  keeper's stance is still drawn.) Markers who read it won more duels:
  possessions lost went 34.5% → 36.0%, and the base separation (`SEP_BIAS`
  0.35 → 0.45) brings it back to 34.4%.
- **Get in front of her** (now tier 1): she always fronts, instead of reading.
- **Stay goal-side** (now tier 2): goal-side always, including the first
  moments of the other side's break, when nobody else has a stance and the
  duel would be a pure race.
- **Force her onto her weak side** (tier 3) replaces Front her and force her
  wide: her strong-side lead is gone, she is less free by how much her hand
  matters to her (it grows with skill), and caught there she passes off her
  weaker hand; but she is shown the middle. The force-wide circle behaviour is
  gone until forcing wide becomes the default habit (stage 5). Saves (v17)
  drop the old instruction.
- **Show for the ball**, re-aimed at the passer: she never runs away from the
  ball, comes early with no disguise, and the passer always has her in view
  with no misjudgement of her. Forcing her to lead back every time cost about
  1.2 goals per 100 possessions wherever it was used (a ball backwards rarely
  beats holding it), so she may come across as well as back.

Measured on the final settings (24 squad pairs × 6,000 possessions; net goals
per 100 possessions for the side giving it; plain / suits / doesn't suit;
noise about ±0.4):

| Instruction | Plain | Suits | Doesn't suit | Profile (suits / doesn't) |
|---|---|---|---|---|
| Stay goal-side (WD) | −0.23 | +0.38 | −0.22 | slow WD, quick WA / the reverse |
| Force her onto her weak side (WD) | +0.08 | +0.82 | −0.49 | WA leading and accuracy 18 / 8 |
| Get in front of her (WD) | −0.39 | −0.00 | −0.61 | denier still learning (tier 1) / experienced interceptor |
| Show for the ball (WA) | −0.28 | −0.23 | −0.18 | slow-deciding C and WD behind her / sharp ones |

Stay goal-side and Force her onto her weak side work as meant. Get in front of
her points the right way but only breaks even where it suits. Show for the
ball does no harm, but the passer gaining a clear view of one option is not
yet worth what it costs.

### Stage 3, the instructions without the ball: built

Built as agreed, with two mechanisms the measurements asked for:

- **Cover across** leaves her own player only while she is doubling (her
  target on ground she can reach). Before, her player was freed all the time
  and the doubling rarely happened.
- **Give her room** frees only the space in front of the passer, not every
  team-mate: before, it helped every side (+1.9 even with a poor passer).

Measured (24 squad pairs × 6,000 possessions; net goals per 100 possessions for
the side giving it, scored minus conceded; plain / suits / doesn't suit; noise
about ±0.4):

| Instruction | Plain | Suits | Doesn't suit | Profile (suits / doesn't) |
|---|---|---|---|---|
| Go the moment we win it (GA) | +1.38 | +2.38 | +0.11 | quick GA, slow GD / the reverse |
| Go the moment we win it (WA) | +0.17 | +0.30 | −0.02 | quick WA, slow WD / the reverse |
| Cover across (GD) | −1.41 | −0.19 | −2.29 | WD badly beaten, own GA weak / nobody beaten, own GA strong |
| Cover across (C) | +0.42 | +0.33 | +0.13 | the same, for the C |
| Give her room (WA) | +0.45 | +0.62 | +0.44 | accurate C and WD behind her / poor ones |
| Hold the width (WA) | −0.32 | +0.04 | −0.48 | interceptors in their midfield / none, poor passers |

Go the moment we win it works as meant. Cover across, Give her room and Hold
the width point the right way but by little. Possessions lost 34.5%, goals
44.4%.

**Watch for trouble: dropped (20 Dec 2026).** To give it a point the engine
needed a side that loses the ball to have its C and WD caught upfield, their
opponents briefly free on the break. The designer's ruling: that is not
netball. The girls they mark were being marked by them until the moment the
ball was lost, so nobody is left free. With nothing to protect against, the
instruction has no value, and both it and the "caught upfield" effect are
gone. Saves from before (v16) drop it from the week's instructions.

### Judgement counts for more (built)

A passer's misjudgement now grows with the square of how far her vision is
short of perfect (`JUDGE_TOP` 1.0, `JUDGE_POW` 2), and her decisions weigh more
(`DECIDE_W` 1.0). An average side plays as before. A whole side's vision and
decisions at 16 against 4 is now worth 14 goals per 100 possessions (it was
6), and one C alone about 1.6 (it was 0.35).

Two mechanisms changed with it, because the first re-measure showed Wait for
the better ball doing harm (−0.8 where it suits):

- **A second look corrects the first.** Her misjudgement of each option is
  drawn once per catch and shrinks as she holds. Before, it was drawn afresh
  every half-second, so each look was another roll of the dice and holding
  for a better read made a bad ball more likely, not less.
- **Wait for the better ball weighs what she sees.** Reading every option
  hurt a poor judge: her first looks (forward, freest first) are usually the
  best balls, and the extra sideways and backward ones only gave her more to
  overrate. Holding on every catch cost time even when the pass was obvious.
  Now she keeps her normal scan, throws a clear best ball at once, and holds
  only while her two best options look closer than her misjudgement
  (`WAIT_CLOSE`). Look up first does the same but still reads every option,
  as the review asked.

Re-measured (20 pairs × 6,000; plain / suits / doesn't suit; noise ±0.4):

| Instruction | Plain | Suits | Doesn't suit |
|---|---|---|---|
| Take the safe ball (C) | −0.08 | −0.54 | +0.06 |
| Take the safe ball (GK) | −0.39 | −0.29 | −0.09 |
| Wait for the better ball (C) | +0.08 | −0.17 | +0.17 |
| Throw it early (C) | −0.36 | −0.31 | −0.57 |
| Look up first (GD) | +0.04 | +0.23 | +0.07 |
| Look up first (WA) | −0.49 | +0.03 | +0.20 |

None does harm beyond noise any longer, but none yet shows the benefit it is
meant to bring where it suits. The ceiling is small: one passer's whole
judgement, 4 to 16, is worth 1.6, and an instruction can recover only part of
that. Settling them needs larger runs or more extreme profiles. Possessions
lost in the live game: 35.8%.

### AI coaches brief by suitability (built)

`briefSuits(key, player, pos, opp)` in content.js scores how well each
instruction answers a girl's weakness, or her opponent's strength, from the
skills a coach can see: above 0 it suits her, below 0 it costs her. An
all-round average girl suits none of them. A careful AI coach gives a bib the
brief that suits best (at least `AI_SUIT_MIN`, 0.2), within reach (tier at
most one above her understanding; a stretch counts half, as it is only half
carried out, with a small nudge towards the one that teaches). Nothing suits,
no brief. She reads who each girl is up against. A careless coach still
sometimes gives whatever comes to mind.

The scores for the instructions without the ball (watch the gap, cover
across, give her room, hold the width, go the moment we win it) follow the
review's meaning of each; they should be revisited when stage 3 rebuilds
those instructions.

Measured (24 squad pairs × 5,000 possessions, an always-careful coach, goals
per 100 possessions for the side giving the briefs):

| | Attacking | Defending |
|---|---|---|
| Teaching ladder (before) | −0.40 | −0.04 |
| By suitability (now) | +0.48 | +0.57 |

**Coaches are not perfect.** How often an AI coach sees the right brief is
her judgement, which grows with her experience (seasons coaching: 0–20 when
she is first needed, one more each season) and never passes 80%: about 30%
for a new coach, 62% after eight seasons, 76% after twenty. When she misses
it she gives one of the briefs within the girl's reach, or none, regardless
of whether it suits: a plausible call, often the wrong one. Her standard
(coachQuality) still governs training, separately.

Measured with that (24 pairs × 5,000, goals per 100 possessions for the side):

| Coach | Attacking | Defending |
|---|---|---|
| New (judgement 30%) | +0.49 | −0.10 |
| Ten seasons (71%) | +0.44 | +0.25 |
| Twenty seasons (76%) | +0.46 | +0.33 |

(Noise about ±0.3: the defensive gain grows with experience; the attacking
one does not show a trend at this size.)

In the league about 10% of bibs carry no brief. Possessions lost 35.1% (35.8% with
every brief deleted), so the AI coaches no longer add turnovers.

## The review

Each entry gives the designer's reading, then how the engine should do it. An instruction with no
value in a match is removed from the game.

Measured before the review (`insall`: goals per 100 possessions for the side
giving it, plain / suits / doesn't suit): see the commit history.

## 1. Take the safe ball (ballChoice, tier 1): keep

**Meaning:** for a player with poor passing ability. She never tries a long
pass, and holds the ball until a player closer to her comes free.

**Engine:** she does not consider a pass longer than one band, so it rules out
the long ball, whatever it looks like. She waits, inside her three seconds, for
a short option instead of throwing the risky one. The cost: the long ball is
gone when it was on, and the defence gets time to close the short options. It
should help a passer with poor accuracy and feed, whose long balls go astray or
are picked off, and cost a good passer who can hit the long ball.

## 2. Wait for the better ball (ballChoice, tier 2): keep

**Meaning:** for a player who passes to the first team-mate she sees instead
of the best option. The trade-off: her passing is slower.

**Engine:** she scans every option before choosing, instead of the few her
vision gives her, so she finds the best one. Scanning takes time: she releases
later, and while she holds, the defence closes the lanes and the options she
saw first may go. It should help a passer with poor vision who settles for the
first option, and cost a passer with good vision, who sees the best option
anyway and only loses the time.

## 3. Throw it early (ballChoice, tier 3): keep, as a different instruction

**Meaning:** for a player who holds on to the ball too long. She releases
sooner, which trains faster passing reactions. The temporary cost: fast,
less accurate passing.

**Engine:** no longer "pass into the space ahead". She lets go at the first
option good enough to take, instead of holding for more, so the ball moves
before the defence has closed the lanes and her receivers' separation is
fresh. The cost is the hurried throw: less accurate (more wild or off-target
passes), and sometimes not the best option. It should help a passer who holds
on (a high release threshold, e.g. a cautious or nervy one) against a
defence that closes quickly, and cost a passer who already moves it quickly,
or an inaccurate one. In the career it is also a training aid: given over
time, it speeds up her release.

## 4. Turn and go back (transition, tier 1): remove

**Meaning:** what every player should do by default when the ball is lost,
unless she is lazy or inattentive. A coach gains nothing by asking for it.

**Engine:** removed. The lazy or inattentive player is already modelled: the
bad habits `slow_recover` and `stops_watching` show at a turnover, and
attention falls with nerves and fatigue.

## 5. Look up first (transition, tier 2): keep (pending: decision speed)

**Meaning:** she uses her vision to pick the best pass after the ball is
won. The natural trade-off is decision speed: a quick decision that may not
be the best one, against the best decision that takes longer. Players have no
decision-speed attribute; perhaps they should, read in or before the scan.

**Engine (proposed):** on her first pass after a turnover she reads the whole
court before choosing. The cost is the moment: the turnover edge is the
defence still turning round, and it fades while she looks. Like "Wait for the
better ball", but at the one moment where time costs most.

### Decision speed: a new attribute (agreed)

Players now have **Decisions** (1 to 20, in the Passing group): how quickly she
sizes up her options once she has the ball. Vision is how much she sees;
decisions is how fast she makes sense of it. A slow decider's first look is
unsure, and every half-second she holds sharpens the picture while the defence
closes. It gives instructions 2, 3 and 5 their real trade-off:

- **Wait for the better ball:** she always takes the full picture: cheap for a
  quick decider, dear for a slow one.
- **Throw it early:** she goes on her first look: dear for a slow decider.
- **Look up first:** "wait for the better ball" at the turnover, where every
  half-second gives the defence its shape back.

Decisions is a craft skill: it keeps improving into her early thirties, and the
"Passing and decisions" session trains it. Older saves give every player one,
close to her passing.

## 6. Go the moment we win it (transition, tier 3): keep, for WA and GA only

**Meaning:** for a WA or GA. She does her share in defence, but the moment
her side wins the ball she clears quickly up the court. She is there for the
long pass towards the circle on a rapid counter-attack, and she draws her
marker (their WD or GD) back into their own third, which takes the danger out
of a press in the centre court.

**Engine (proposed):** like the team's "attack" intent (hang high) but for one
player, and only once the ball is won: she defends in her usual place, so her
side is not caught high. On a turnover she breaks a band up the court at
once, a target for the long ball while the defence is unset, and her marker
goes with her, so the opposition's screen or press in the centre third is a
player short. The costs: she is no longer a short outlet for the girl who won
the ball; a marker quicker than her stays goal-side, and the long ball to her
is then a risky one; and the sprint tires her. It should help a quick WA or GA
with a long, accurate passer behind her, against a side that presses in the
centre court, and cost a slow one against a quick marker, or a side whose
ball-winner needs a short option.

## 7. Watch for trouble (helpCover, tier 1): kept at first; dropped after stage 3 (see above)

**Meaning:** a C or WD is told to be more defensively minded, so she does not
get too far forward in attack. While her side has the ball she keeps an eye on
the opponent she will mark, just in case the ball is lost, so she can step in
and intercept quickly.

**Engine (proposed):** an instruction for when her own side has the ball. She
stays a band further back than usual and close to her opponent. When the ball
is lost she is already marking: her opponent is not free on the break, and the
first pass of the counter-attack near her is read as if her defence were set.
The cost is in attack: she is one fewer option going forward, and a pass to
her gives up ground. It should help a side that gives the ball away often,
against opponents who are quick on the break, and cost a side that keeps the
ball well, against a slow one, where she is only one attacker short.

## 8. Cover across (helpCover, tier 2): keep, as a double-team

**Meaning:** when one player is regularly beaten by her opponent, this lets
another player double up on the marking. The cost: it leaves another
opposition player more open.

**Engine (proposed):** she leaves part of her own opponent to double up on a
team-mate's, in an area of court they share: the opponent who is beating her
marker most (the biggest marking mismatch she can reach). That receiver has
two defenders, so her separation falls and the pass to her is read twice; the
player she was marking is freer by about as much. It should help when a
team-mate is badly beaten and her own opponent is the weaker attacker, and
cost when her own opponent is the danger, or when nobody near her is beaten.
(Open: the coach might name which team-mate she helps, instead of the engine
finding the mismatch.)

## 9. Organise the cover (helpCover, tier 3): remove

**Meaning:** not needed. Cover across already does the doubling up.

**Engine:** removed.

## 10. Turn and find the ball (reboundBox, tier 1): remove

**Meaning:** not needed: every player turns to the ring when the shot goes up.

**Engine:** removed.

## 11. Box out at the ring (reboundBox, tier 2): remove

**Meaning:** not needed as an instruction.

**Engine:** removed.

## 12. Take it at the top (reboundBox, tier 3): remove

**Meaning:** not needed as an instruction.

**Engine:** removed. With it, every rebounding instruction is gone. Boxing out
stays in the game through the team's understanding of it (`reboundBox`, trained
in "Rebounding and boxing out"), which already lowers the attack's chance of
its own rebound, and the players' rebounding skill.

## 13. Take the call (switching, tier 1): remove

**Meaning:** players should do this automatically: when a partner calls the
swap, she takes the player.

**Engine:** removed. Switching stays as the team's understanding of it
(`switching`).

## 14. Call the switch (switching, tier 2): remove

**Meaning:** not needed as an instruction.

**Engine:** removed.

## 15. Trade early and clean (switching, tier 3): remove

**Meaning:** not needed as an instruction.

**Engine:** removed. With it, every switching instruction is gone. Note: the
team's understanding of switching (`switching`) does nothing in the chain
today; only these instructions did. Proposed: since players switch
automatically, they do it as well as the team understands it, so the
defending side's `switching` understanding takes over what the instructions
did (a share off the bonus a set play gives its receiver), the way
`reboundBox` already works for rebounds.

## 16. Give her room (spacing, tier 1): keep, as a different instruction

**Meaning:** a player is told to trust a team-mate to make the long pass, so
she does not come short for the ball. That lets the team stretch the court,
for width or to attack.

**Engine (proposed):** she stays up the court instead of coming back towards
the ball: no lead back, and her place is a band ahead of where she would come
short. Her marker goes with her, so the court is stretched: the space in front
of the passer is clearer, her team-mates find it easier to get free, and the
long ball to her is on, with fewer helpers in its lane. The cost: the passer
has one fewer short option. It should help when the passer behind her has a
long, accurate pass (accuracy and feeding), and cost when she does not: then
the long ball goes astray, or the passer holds on with nobody short to pass
to. It is the other side of "Take the safe ball": that one is for a weak
passer, this one is for the players in front of a strong one.

## 17. Hold the width (spacing, tier 2): keep

**Meaning:** she stays wide and spreads the defence out. Passes are longer,
but the gaps are easier to find.

**Engine (proposed):** she plays on the side-line. The pass to her flies
further, so it is longer and riskier, but the defence has to spread to cover
her: the helpers who would read the passes through the middle are further
from them, so her team-mates' lanes are clearer, and her marker has no help
out wide. Where "Give her room" stretches the court in depth, this stretches
it across. It should help against a defence that packs the middle with
helpers and interceptors (a zone, or strong interceptors), and cost against a
one-on-one defence, where there is no help to pull away, or with a passer
whose long ball is poor.

## 18. Clear early (spacing, tier 3): remove

**Meaning:** not needed as an instruction.

**Engine:** removed. A player who stands still after passing is already the
bad habit `no_clear`.

## Summary

| # | Instruction | Decision |
|---|---|---|
| 1 | Take the safe ball | Keep: no long pass, hold for a closer option |
| 2 | Wait for the better ball | Keep: weigh the options, hold on a close call, at the cost of time |
| 3 | Throw it early | Keep, redefined: release on the first look, less accurate |
| 4 | Turn and go back | Remove |
| 5 | Look up first | Keep: read the court after winning it, at the cost of the turnover edge |
| 6 | Go the moment we win it | Keep, WA and GA only: break on the turnover, pull her marker back |
| 7 | Watch for trouble | Kept at first; dropped after stage 3 |
| 8 | Cover across | Keep, as a double-team |
| 9 | Organise the cover | Remove |
| 10 | Turn and find the ball | Remove |
| 11 | Box out at the ring | Remove |
| 12 | Take it at the top | Remove |
| 13 | Take the call | Remove |
| 14 | Call the switch | Remove |
| 15 | Trade early and clean | Remove |
| 16 | Give her room | Keep, redefined: stay up, trust the long pass |
| 17 | Hold the width | Keep: stretch the court across |
| 18 | Clear early | Remove |

Nine kept, nine removed, and a new attribute (Decisions). What the removals
leave behind:

- **Rebounding and switching** have no instructions left. Their understanding
  still counts: boxing out already does; switching needs to (see 15).
- **Gaps in the ladders:** each understanding unlocks an instruction at
  tiers 1, 2 and 3. Transition loses tier 1, cover tier 3 and spacing tier 3.
  Reaching those tiers will still improve play through the understanding
  itself, but unlocks nothing new.

# The duel instructions

## 19. Stay goal-side (denyFront, tier 2): keep, re-aimed at the slow defender (built)

**Meaning:** for a slow defender who gets too far forward and is then beaten
for speed by a quicker attacker. She makes sure she starts ready to defend:
between her player and the goal.

**Engine (proposed):** she plays goal-side, as now, and also at the moments
when she would otherwise be caught out of position: on the other side's
counter-attack, where today nobody has a stance yet and the duel is a pure
race (speed against speed), she is already goal-side. A forward run past her
is then a body contest, not a race, and she sees every lead. The cost stays:
her player can take the ball in front of her. It should help a slow marker
against a quick attacker, and cost a quick marker, who would win the race and
could deny the ball in front instead.

## 20. Get in front of her (denyFront, tier 1): keep, for the inexperienced (built)

**Meaning:** a standard instruction for inexperienced players, often shouted
from the sideline: get in front, block the pass, and be better placed to
intercept. Experienced players should do it automatically.

**Engine (proposed):** today a marker's stance is drawn at random, fronting
more often the better she understands denying the front. Instead, she should
choose it: an experienced marker reads each duel and fronts when fronting
suits her against this attacker, goal-side when it does not; an inexperienced
one guesses, often wrongly (noise that shrinks with her `denyFront`). The
instruction takes the guess away: she always fronts. That helps an
inexperienced marker in a matchup where fronting suits her, and costs an
experienced one, who loses the moments when she would rightly have stayed
goal-side.

**Its tier (agreed):** an instruction for the inexperienced should be the
easiest rung, so a player who understands little can carry it out. It swaps
with Stay goal-side: Get in front of her becomes tier 1, Stay goal-side tier 2.

## 21. Front her and force her wide (denyFront, tier 3): replaced by Force her onto her weak side; forcing wide is the default habit (both built)

**Meaning (designer's notes, summarised):** forcing the WA or GA wide is a
foundational defensive principle, the default most of the time. The middle
corridor, straight down to the circle edge and the post, is the most dangerous
part of the court: from it a feeder has two options, a straighter line to the
post and an easier angle into the circle. Pinned near the sideline, the line is
an extra defender: her passing angles halve, she cannot drive round the
outside, and a GA's shot from near the baseline is much harder.

Forced blindly every time, a smart attack exploits it:
- **The split, or inside roll:** a quick GA or WA feints outside and spins
  inside, leaving the over-committed defender behind her with a free lane to
  the post.
- **The pocket feed:** from the pocket (by the sideline at the top of the
  circle) an experienced WA or GA feeds high or bounces it behind the GK to a
  holding GS. If the GK is not ready for that angle, forcing wide creates the
  feed.
- **The give-and-go:** a WD forcing the WA wide is pulled out of the middle;
  if the C does not shift across, the ball goes to the WA on the line and the C
  runs straight through the empty middle.
- **Penalties:** channelling a fast player towards the line leads to drifting
  into her path or contact as she turns back inside.

When a coach would say not to force wide: against a pocket feeder with a
strong holding GS (push her high instead, or block the vision into the
circle); when defending without cover (GK pinned to the GS, a tired C slow to
rotate); and against a one-handed player, where the coach may say "force her
onto her weak side", even if that shows her the middle.

In short: channelling wide is the habit GD and WD build by default. The
instruction is about how tightly to dictate the angle, and when to stop.

**Decision (agreed):** forcing wide becomes the default defending habit, but
only once a team is skilled enough to carry it out. Below that, defenders do
not channel at all; above it, they force wide as tightly as they understand
denying the front (`denyFront`), with the benefits and the costs above (the
inside roll, the pocket feed, the give-and-go, penalties). What becomes of the
instruction itself: pending.

**Decision (agreed): the third rung becomes "Force her onto her weak side".**
It replaces "Front her and force her wide", whose job the default habit now
does. She shows the attacker her non-dominant hand, even if that means showing
her the middle on one side of the court.

**Engine (proposed):** the engine already knows each player's hand and how
much it matters to her (`handSalience`: it grows with her skill, so a good
player leans on her strong side more), and an attacker's lead to her strong
side already gains separation (`handLead`). Forced onto her weak side, that
gain is gone and her catch and pass are on her weaker hand. The cost: she is
channelled away from the sideline on one side, so the middle corridor opens on
that side and the benefits of forcing wide are lost there. It should help
against a skilled, strongly one-sided attacker, and cost against a less
skilled one, for whom her hand hardly matters and the middle is all she gains.
Only a side that already forces wide gets this far up the ladder.

## 22. Show for the ball (leadTiming, tier 1): keep, re-aimed at the passer (built)

**Meaning:** when a team-mate is slow at passing or making decisions, or the
opposition marks exceptionally well so there is no clear, obvious pass, the
coach shouts this at a player near her, to give the slow passer an easy option.

**Engine (proposed):** the brief is about the passer, not the receiver's own
leading. She comes towards the ball, early, into the passer's eyeline, and
makes herself the obvious option: the passer sees her clearly on her first
look, with none of the misjudgement a slow decider has (`decisions`), so she
can let go at once instead of holding while the defence closes. The costs: she
gives up her run away from the ball, a lead towards the ball gives up ground,
and her marker knows where she is going (no disguise). It should help a side
whose passer is a slow decider, or whose receivers are tightly marked, and
cost a side with a quick, clear-sighted passer, who would have found the
better ball anyway, and a receiver whose forward runs are worth more.

This replaces the version built on 15 December (the plain lead for a poor or
nervy leader), which helped the receiver's own leading; the new reading helps
the passer, which Decisions now makes possible.

## 23. Time your lead (leadTiming, tier 2): remove

**Meaning:** unnecessary: every player times her lead as well as her ability
allows, always.

**Engine:** removed. Her timing already counts in every duel: her `leadTiming`
understanding sets her disguise and how well she picks her lead.

## 24. Double-lead (leadTiming, tier 3): remove; it is a team tactic

**Meaning:** not a player instruction. It calls for a coordinated attack by two
players: a strategy a team chooses at the right moment, if it has the tactical
sense and the communication.

**Engine:** removed from player instructions. It is already a team play,
**Overload / double drive** (WA runs hard to one side and takes the defenders
with her; GA runs back into the space; for when they mark one each, very
closely, near your goal), drilled through the playbook like every play, with
familiarity deciding when it is called and sharpness how well it is run.
**Split line** is its centre-pass cousin. Nothing new needed.

## 25. Hold the front (circleWork, tier 1): remove

**Meaning:** not needed as an instruction.

**Engine:** removed. A shooter still chooses to hold (seal her keeper) when it
suits her, as well as her `circleWork` understanding lets her read it.

## 26. Work the circle (circleWork, tier 2): keep as it is

**Meaning:** exactly as built. For a shooter out-muscled by her keeper: she
keeps moving, early, and never takes on the body battle. The cost: with her
keeper behind her she leads out, and catches further from the post.

**Engine:** unchanged (measured +1.3 for a small, quick shooter against a
strong, tall keeper; −1.1 the other way round).

## 27. Read the feeder (circleWork, tier 3): remove

**Meaning:** a skill, not an instruction.

**Engine:** removed. Reading the feeder is already part of how well a shooter
works the circle: her `circleWork` understanding sets her disguise and how
well she picks her move.

## Summary of the duel instructions

| # | Instruction | Decision |
|---|---|---|
| 19 | Stay goal-side | Keep, re-aimed at a slow defender (goal-side even on the counter); moves to tier 2 |
| 20 | Get in front of her | Keep, for inexperienced markers; moves to tier 1. Experienced markers choose their stance by reading the duel |
| 21 | Front her and force her wide | Replaced by **Force her onto her weak side** (tier 3). Forcing wide becomes a default habit for sides skilled enough |
| 22 | Show for the ball | Keep, re-aimed at a slow passer or tight marking |
| 23 | Time your lead | Remove |
| 24 | Double-lead | Remove; already the team play Overload / double drive |
| 25 | Hold the front | Remove |
| 26 | Work the circle | Keep as it is |
| 27 | Read the feeder | Remove |

## Overall

Of 27 instructions: 14 kept (6 of them redefined or re-aimed), 1 new (Force
her onto her weak side), 13 removed. Two new mechanisms beyond the
instructions: the Decisions attribute (built) and forcing wide as a default
defensive habit. The team's `switching` understanding should take over what
the switching instructions did.

What each understanding unlocks after the review:

| Understanding | Tier 1 | Tier 2 | Tier 3 |
|---|---|---|---|
| ballChoice | Take the safe ball | Wait for the better ball | Throw it early |
| transition | — | Look up first | Go the moment we win it |
| helpCover | — | Cover across | — |
| denyFront | Get in front of her | Stay goal-side | Force her onto her weak side |
| spacing | Give her room | Hold the width | — |
| leadTiming | Show for the ball | — | — |
| circleWork | — | Work the circle | — |
| reboundBox | — | — | — |
| switching | — | — | — |
