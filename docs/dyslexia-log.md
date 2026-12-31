# Dyslexia-friendly display: experiment log

A running record of the display experiments tried in Netball Manager's
dyslexia-friendly mode. Each one is written up as a short vignette: what was
noticed, what was changed, what happened and what we learned. The aim is to
build up evidence that can be used to design other dyslexia-friendly
applications.

The research behind the mode's starting point (text size, spacing, colour,
fonts, plain English) is in [dyslexia-mode-plan.md](dyslexia-mode-plan.md).
This log starts where that plan ends: with a real reader.

## Method

- **Participant.** One reader: a child with dyslexia, who plays the game
  with a parent. The parent watches and reports what she finds hard. All
  observations are second-hand from the parent and are qualitative.
- **Design.** A series of single changes. Each was built, used by the
  reader, and kept, adjusted or rolled back based on what the parent
  reported. Each vignette is one change and its outcome.
- **Limits.** One reader, no timing or error counts, and changes build on
  each other, so the order matters. Treat the principles as hypotheses to
  test with more readers, not as findings.

### Template for a new vignette

```
## V<n>. <short title> (<date>)
**Observation.** What the reader found hard, in the parent's words if possible.
**Hypothesis.** Why we thought the change would help.
**Change.** What was built. Where to find it in the game.
**Outcome.** What happened when she used it. Kept, adjusted or rolled back.
**Principle.** What a designer could take from it.
```

---

## V0. Baseline: research-based dyslexia mode (5 December 2026)

**Change.** Larger Verdana text (or OpenDyslexic), wider letter, word and
line spacing, a cream, peach, pale blue or soft dark background, sentence
case with no italics, short plain sentences, busy screens split into steps,
wide tables split into column groups, and blue and orange in place of green
and red. See [dyslexia-mode-plan.md](dyslexia-mode-plan.md).

**Outcome.** This was the starting point for the vignettes below. The text
itself was readable. The problems that followed were about **finding and
comparing** things on a screen, not about reading words.

---

## V1. Skill pictures, short surnames, bars (13 December 2026)

**Observation.** On the squad page, *"it is difficult for my daughter with
all the text to identify what each skill means. E.g. where is 'Shooting'."*

**Hypothesis.** She is searching for a word among many similar words. A
picture can be found without reading, and less text per row means less to
search through.

**Change.**
- Each skill has its own emoji (🎯 Shooting, 🙋 Leading, 💪 Holding,
  🚀 Driving, 👌 Accuracy, 👀 Vision, 🍽️ Feeding, 🧲 Marking,
  ✂️ Intercepting, 🦘 Rebounding, ⚡ Speed, 🔋 Stamina), shown large above
  each column heading and beside each skill name.
- Player names cut to first name and surname initial ("Hope R"), unless
  two girls would then look the same.
- Skill scores drawn as coloured bars with the number beside them.

**Outcome.** Kept. The pictures and short names stayed through every later
change. The bars led straight to V2.

**Principle.** For a reader who struggles to find a word, give each item a
picture **as well as** its word. Cut text that carries no information for
the task (here, the surname).

---

## V2. From bars to a heat map (13 December 2026)

**Observation.** *"It looks very busy."* The bars were small, rounded and
separated by white space, and the colours were too alike.

**Hypothesis.** The gaps between bars made each cell its own small object
to look at. With no gaps and a stronger scale, a column would read as one
band of colour that the eye can scan.

**Change.** The bars fill each cell edge to edge, and each cell is tinted in
its score's colour. The scale went from four steps to six (dark orange,
orange, gold, light blue, blue, deep blue), still avoiding red against green.

**Outcome.** Kept.

**Principle.** For tables of numbers, fewer separate objects is calmer.
Neighbouring colour steps must be clearly different, or the colour adds
clutter without adding meaning.

---

## V3. A face for every player (13 December 2026)

**Observation.** The parent asked for *"a unique emoji of their head/face, so
it's easier to recognise them."*

**Hypothesis.** Recognising a picture is faster than reading a name. A
picture that stays with a girl lets the reader follow her from screen to
screen.

**Change.** Each girl at the club has her own animal face (🦊 🐼 🦁 …),
saved with the club so it never changes, beside her name everywhere.

**Design decision.** Animal faces, not human ones. Human face emojis differ
mostly in hair and skin tone, which look alike at small sizes. The game also
knows nothing about how a girl looks, so it would have had to pick a skin
tone for her at random.

**Outcome.** Kept, and asked for on more screens (V4).

**Principle.** A stable picture for each person works like a name the
reader does not have to read. Pick pictures that differ in **shape**, not
only in colour.

---

## V4. Faces on the line-up and match screens, but not the court (13 December 2026)

**Observation.** The parent asked for the faces on the match and line-up
screens too.

**Change.** Faces were added to the team sheet, bench, instructions,
quarter breaks, match stats and commentary, and above each player's dot on
the court drawing.

**Outcome.** Faces in lists and commentary were kept. Faces on the court
were **rolled back**: *"Definitely don't use the emoji on the court, it makes
it look too busy. The court was fine before."*

**Principle.** Picture clues help in lists and text, where they mark where
a name is. On a spatial or moving display, where position is the
information, extra symbols compete with it. Leave diagrams alone.

---

## V5. How big a face can be (13 December 2026)

**Question.** The largest a face should be on the squad screen.

**Measured.** Names are 16px. Faces show at about 21px (about 24px tall).
A table row leaves about 26px of room before it has to grow.

**Answer.** At most 24 × 24px on screen, so rows don't get taller and fewer
players fit. For drawn artwork, make files 72 × 72px so they stay sharp on
phones that use three screen pixels for each one.

**Principle.** Size picture clues to the text line, not bigger. A picture
that makes rows taller trades findability for less information on screen.

---

## V6. Making the pictures optional (13 December 2026)

**Change.** Two switches in the reading settings, under Pictures: **Player
faces** and **Skill pictures**. Both on by default.

**Outcome.** Kept.

**Principle.** No picture system suits every reader (the same finding as
for fonts and backgrounds in V0). Each layer of help should be possible to
turn off on its own.

---

## V7. Star diagrams for comparing players (13 December 2026)

**Observation.** *"It's difficult for my daughter to compare the tables of
players. It's just a lot of information on screen."*

**Hypothesis.** A table asks the reader to compare numbers one cell at a
time. A shape can be compared at a glance: a girl who is a good defender
has a star that pokes out on the defending side. Fewer spokes make a
simpler shape.

**Change.** A new **Stars** view on the Squad tab:
- One card per player: face, short name, position and a star (spoke)
  diagram.
- **5 skill areas** by default (Scoring, Attacking, Passing, Defending,
  Physical; each the average of its skills), with **All 12 skills** as a
  choice.
- A dashed outline of the squad average behind every star, so "better than
  most" is wherever her shape pokes out past the line.
- **Compare**: choose one area or skill and every star lights up that
  spoke, the cards are sorted best first, and the score is shown large on
  each card.
- The five-area star also sits at the top of each player's Skills page.

**Design notes.**
- On a 0 to 20 scale every star was a similar round blob, because almost
  every score sits between 7 and 15. The star starts above 0 (twelve
  skills run 4 to 18). Averages bunch up even more, so the five areas run
  6 to 15. This exaggerates differences on purpose. The exact numbers are
  still on her page.
- The points are coloured on the same six-step scale as the heat map (V2).

**Outcome.** *To be reported.* Questions to watch:
- Can she say who the best defender is faster than with the table?
- Are five spokes enough, or does she switch to twelve?
- Does Compare (one thing at a time, sorted) do more of the work than the
  shapes themselves?

---

## V8. A match plan on one sheet (13 December 2026)

**Observation.** *"She likes to start games by planning a first match. Who
would play where, in which quarter, all on one sheet, with a column for
each quarter."*

**Hypothesis.** Her own way of thinking about a match is a grid of
positions by quarters. Showing it that way, instead of one quarter at a
time, matches her mental model and lets her plan before the pressure of
the match.

**Change.** A **Match plan** view on the Line-up tab:
- A row for each position and a column for each quarter. Each box is a
  drop-down list of the girls who can play, with their faces.
- Quarter 1 is the team sheet itself. **Same as Q1** (Q2, Q3) copies the
  quarter before, so she only changes what is different.
- At each quarter break the team sheet is filled in from the plan. Anyone
  who can no longer play is skipped and the girl who was there stays on.
  She can still change it before pressing Start quarter.
- **Quarters each**: every girl with four boxes, filled for each quarter
  she is planned to play, and her name in orange if she has none.

**Outcome.** *To be reported.* Questions to watch:
- Does she plan all four quarters before the match, or only Q1?
- Does the Quarters each row change who she picks?
- Are the drop-down lists easy enough, or would tapping a face work better?

---

## V9. Writing out why a player is absent (13 December 2026)

**Observation.** *"In dyslexia mode, it still doesn't tell you why a player
is absent, in the line-up tab."*

**Cause.** Beside an absent girl the game showed one word ("Absent",
"Away"). The reason was in a tooltip, which only appears when you point at
it with a mouse or know to tap it.

**Change.** In dyslexia mode the reason is written in full on its own line
under her name, everywhere absences are shown (line-up picker, Not
selected list, match plan, squad tables, quarter breaks, her page). For
example: *"Away: is away with family, out for 2 matches."* Classic mode
keeps the one-word label and tooltip.

**Outcome.** *To be reported.*

**Principle.** Never hide information the reader needs to make a decision
in a tooltip. A tooltip asks the reader to know that something is there
before they can see it.

---

## V10. Steps that follow each other (13 December 2026)

**Observation.** *"Because single screens are split into many tabs in
dyslexia mode, it is easy to not bother clicking on each tab in a hurry
(for example, post match report). These should naturally follow each
other, rather than being able to skip."*

**Cause.** Splitting a busy screen into steps (V0) made each step easier
to read, but the numbered step buttons and "Show all on one page" let a
reader jump straight to the end. The step that ended the screen (Finish
week, Play match) was the one she wanted, so the middle steps were skipped.

**Change.**
- A step's button only works once every step before it has been shown.
  Later steps are greyed out. Steps already seen get a ✓ and can be
  revisited.
- The finishing button (Finish week, Play match, Next season) and "Show all
  on one page" appear only once the last step has been reached.
- On the line-up's Step by step view, Play match moved from the first step
  (the team sheet) to the end of the steps.
- A player's details are reference pages, not a sequence, so their steps
  can still be visited in any order.

**Design note.** The line-up steps include optional choices (team plan,
playbook, instructions, scouting), so this adds clicks at every quarter
break. Watch whether that becomes tiresome. The **Match plan** view (V8)
still has its own Play button, so a reader who has planned the match is
not made to walk the steps.

**Outcome.** *To be reported.*

**Principle.** Splitting a screen into steps only helps if the steps are
read. When a sequence ends in the action the reader wants, make the
sequence the path to that action. Keep free navigation for reference
material.

---

## V11. Absence reasons in one place, not in the picker (13 December 2026)

**Observation.** *"Reasons for absence shouldn't be in the player picker -
because they disturb the clearness of the interface. They should be
together with where pre-match players fatigue is reported."*

**Cause.** V9 put the full reason under each absent girl's name wherever
she appeared. In the player picker that turned a clean list of names into
a list with long sentences between them. The reader is choosing a player
there, and the reason only matters once: when she first finds out who is
missing.

**Change.** This revises V9.
- The player picker, the Not selected list and the match plan go back to a
  single word (Away, Knock, Absent) beside the name.
- The **Match day** box at the top of the Line-up tab, which already said
  who was arriving tired, now opens with *Cannot play this week*. It lists
  each absent girl with her face, her name and the reason in full, for
  example *"Mia Price is away with family, out for 2 matches."* Next comes
  anyone playing up from the development group (V12), then who is tired.
- This works the same in both modes. The squad tables and her own page
  still give the reason in full in dyslexia mode.

**Outcome.** *To be reported.*

**Principle.** Put explanations where the reader looks for news, not where
they make choices. One place that says "who can't play and why" is better
than the same sentence repeated in every list.

---

## V12. Covering absences automatically (13 December 2026)

**Observation.** *"If more than two players are absent, players from the
development team should be brought up."*

**Cause.** Before, playing up was only offered when fewer than nine girls
were available, and the reader had to notice a box and press PLAY UP. With
several girls out, the squad got thin without her realising.

**Change.**
- When the week's training runs, if more than two first-team players are
  out, the club brings up one development girl for each player out beyond
  two, up to the limit of two a match. Each girl can still play up only
  three times a season.
- It prefers a girl who plays the same position as a missing player, then
  the best girl for her position.
- A news item says who came up and why. The Match day box lists her, and
  the playing-up box still has CANCEL for each one.

**Outcome.** *To be reported.*

**Principle.** When the game can see that the reader will need to take an
action, it can take the action itself and say so plainly. Let the reader
undo it.

---

## V13. Stars in the classic look (13 December 2026)

**Observation.** *"Copy stars to the non-dyslexia interface."* The star
diagrams (V7) were wanted outside dyslexia mode too.

**Change.**
- The **Stars** squad layout was already available in both modes. In the
  classic dark look its cards were drawn on a pale background, which made
  the names hard to read, so they now use the dark card colour.
- A player's page now shows her five-area star above the skill bars in both
  modes, not only in dyslexia mode.
- In the classic look the spokes carry short words (Sco, Att, Pas, Def,
  Phy) instead of pictures, and there are no faces.

**Outcome.** *To be reported.*

**Principle.** A display that helps a dyslexic reader often helps every
reader. Features made for dyslexia mode should be offered to everyone
unless they get in the way (curb-cut effect).

---

## V14. One notebook, on its own tab (13 December 2026)

**Observation.** *"Any entries to the club notebook should appear the one
general notebook, rather than individual notebooks for each player. The
notebook should appear on the main row of tabs, rather than only in the
squad screen."*

**Cause.** The notebook was split in two kinds of place: a page per player,
opened from a button on her details, and a club notebook behind a button on
the Squad tab. To find something, she had to remember who it was about and
where that page lived. Neither place had a tab, so neither was on the map
of the game.

**Change.**
- One **Notebook** tab (📓) in the main row, after Week review, in both
  modes.
- Every entry is in one list, newest first, pinned lines at the top. Each
  line starts with the face and name of the girl it is about, or 🏠 The
  club.
- A new line can be about the club or about one girl (an *About* menu next
  to the box). The plans box sits in the same notebook.
- *Show* narrows the list to one girl, or the club. The NOTEBOOK button on
  a player's page opens the notebook narrowed to her, rather than a
  separate notebook.

**Outcome.** *To be reported.*

**Principle.** One place for one kind of thing. Every separate copy is
another place to remember, and a tab is easier to find than a button inside
a screen.

---

## V15. Finding how to train a skill (13 December 2026)

**Observation.** *"It's not obvious how to train speed."*

**Cause.** Speed was trained by a session called *Footwork and leading*,
and a little by *Conditioning* on the Fitness tab. Neither name said
"speed", and the session cards only had a general tag, "skills", without
saying which ones. To train a skill, she had to read every card's long
description and guess.

**Change.**
- The session is renamed **Speed, footwork and leading**, and its short line
  starts with "Sprints and quick starts".
- Every session card names the skills it trains, main ones first in bold,
  with the skill's picture in dyslexia mode: *⚡ Speed, 🚀 Driving, 🙋 Leading
  (a little)*.
- The Individual focus menus add the skills after each session's name, e.g.
  *Conditioning (stamina, speed)*.
- Every skill's explanation (the ⓘ on the squad table, her page and the
  Individual focus page) now ends with *Trained in: …*, for example *Trained
  in: Speed, footwork and leading, Conditioning (a little).*

**Outcome.** *To be reported.*

**Principle.** Use the reader's word for the thing she is looking for.
If she thinks "speed", the word "speed" must be on the button. And link
both ways: from the skill to the session, and from the session to the
skill.

---

## V16. Holding needed a session of its own (13 December 2026)

**Observation.** *"Make it clear how to train holding too."*

**Cause.** This was not only a labelling problem. Once every card named
its skills (V15), it showed that no session made holding its main skill.
Shooting practice and Rebounding and boxing out each built it "a little".
A simulated season with both chosen for every girl raised holding by about
0.1 points on average. There was nothing clear to point to, because there
was no clear way to do it.

**Change.**
- *Circle craft* becomes **Holding and circle craft**. It now builds
  holding as its main skill (💪 Holding on its card), and still teaches the
  team how to work the circle, a little less than before. It is under The
  team on the Training tab, and can be chosen as Individual focus.
- In the same simulation, choosing it as both squad session and Individual
  focus raises holding by about 1.6 points in a season.
- Help: "Coaching holding" now names the session.

**Outcome.** *To be reported.*

**Principle.** When something is hard to find, check that it exists. Making
the labels clear (V15) is what showed that holding had no session of its
own.

---

## V17. Six places instead of fifteen, and plans as pictures (26 December 2026)

**Observation.** The designer asked to *"reduce menu and interface options
wherever possible"*, in both modes, and to *"replace text with recognisable
game specific icons. For faster navigation"*, with a sheet of court drawings
for the team plans.

**Hypothesis.** Finding the right tab among fifteen is the same task as
finding *Shooting* among twelve headings (V1): a search among similar words.
Fewer places, each with its own shape, should be found without reading. A plan
is about where players go, so a court drawing says it more directly than a
name does.

**Change.**
- Six tabs (News, Squad, Training, Match, League, Club), each a large picture
  over one word. The pages inside a tab are one row below it. The same in both
  modes.
- The Notebook and Help are picture buttons at the top of every screen. This
  revises V14, which put the Notebook in the main row: it is still one tap from
  anywhere, without being a seventh tab.
- The six team plans are court drawings with their name and how well the team
  knows them. The GA's six roles are drawn at the goal circle.
- Repeated or overlapping layouts were taken out. See
  [interface-review.md](interface-review.md).

**Outcome.** *To be reported.* Questions to watch:
- Can she go to the league table, or last week's review, without being told
  which tab it is under?
- Can she tell the six plan pictures apart with the names covered?
- Does she miss any layout that went?

---

## V18. Start quarter under every step (26 December 2026)

**Observation.** V10 put the finishing button at the end of the steps and asked
us to *"watch whether that becomes tiresome"* at quarter breaks. Walking
through a match with the audit tool, it took four or more presses of Next at
each of three breaks before the match could go on. This was seen in testing,
not reported by the reader.

**Hypothesis.** Reading in order matters the first time. At a quarter break
the plan has been read already, and only the change matters.

**Change.** At a quarter break the line-up steps can be opened in any order,
and Start quarter is under each of them. Before the match, V10 still holds.

**Outcome.** *To be reported.* Watch whether she stops looking at the team
plan at breaks altogether.

---

## V19. One job each, as a picture (27 December 2026)

**Observation.** The match instructions were the last choice on the Line-up
page made only of words. Opening one player gave the name of each area of
understanding, her step, a percentage, what she was working towards, a tier
number, and *executes*, *stretched* or *flounders*. This came from the
review of the interface, not from the reader.

**Hypothesis.** The choice needs two things: what the job is, and whether she
can do it. The rest is about her training, and is already on her own page.

**Change.** Each of the six instructions is a picture at the goal circle,
with her own bib letters on the player who does the job, and a short caption.
Under it is one of three signs that differ in shape as well as colour: a full
circle (*Can do it*), a half circle (*Sometimes*) or a cross (*Not ready*).
The words about the chosen one are given once, below. In the closed list, a
player with a job shows its picture; a player without one shows only her
name. The same in both modes.

**Outcome.** *To be reported.* Watch whether *Sometimes* is taken as good
enough or as a warning, and whether the text below is read before choosing.

---

## V20. The word under every picture (27 December 2026)

**Observation.** *"The emojis help, but they should also be accompanied by
the written details, so the user can learn what the emoji means. Otherwise
they have to guess. The emoji is just to enhance recognition."* This was
about the stars, which showed only pictures round the edge in this mode. The
thirteenth skill, Decisions, had no picture either, so its point was blank.

**Hypothesis.** A picture speeds up finding a word already known. It cannot
teach the word by itself. Thirteen points in a row are also a long list;
the five skill areas break it into short ones.

**Change.**
- Every point on a star has its name written under its picture, at full
  reading size. In this mode a phone shows one star across, not two.
- With every skill showing, a ring round the star is divided into the five
  skill areas, each with its name written on it as well as its own colour.
  The ring and the names are in the classic look too.
- A name that had to move away from its point has a thin line back to it.
- Decisions has a picture (a brain), and a test fails if a new skill is
  added without one.

**Outcome.** *To be reported.* Watch whether she uses the names less as the
pictures become familiar, and whether the longer page makes comparing players
harder than two stars side by side did.

---

## V21. Trial: drawn portraits in place of animal faces (27 December 2026)

**Request.** To see whether profile pictures make the game better, and
whether they cut down reading.

**Hypothesis.** A drawn person is a better match for "a player" than a fox,
so she may be remembered sooner, and may make the squad feel like people. The
risk is the one in V3: human faces look alike at list size.

**Change.** A trial, with the animals one tap away.
- *Player pictures* in the settings: **Portraits**, **Animals** or **None**.
  It now works with the mode off as well as on. Portraits is the setting to
  start with. A reader who had turned faces off keeps them off.
- Portraits are pixel art from the designer's generator. Hair was made
  deeper, and each of the six styles given its own outline, because at 24px
  hair is what can be seen.
- Looks are shared out, not left to chance: a newcomer gets the look least
  like her club-mates', with hair shape counting most (V3's principle).
- Lists show the head only, 24px tall (V5). Bigger where there is room: the
  line-up rows, the star cards, and her own page, where the bib shows too.
- The bib's W is five pixels wide. At three, WD read as HD.
- Nothing on the match court (V4).

**Changed after first use (28 December 2026).** *"This is working great.
However the players' headbands and bib colours don't match the team strip."*
The bib had the colour of her position and headbands came in five colours.
Both now use the kit's two colours. Headbands therefore tell players apart
less than they did, so hair and skin do more of that work.

**Outcome.** Portraits kept. *Reading: to be reported.* Things to try: ask her to find a player in the
squad table with Portraits, then with Animals, and time both. After a few
matches, cover the names on the line-up and ask who is who. Watch for two
players she mixes up, and whether losing an animal she already knew is a
step back.

---

## V22. The playbook goes (30 December 2026)

**Observation.** *"The playbook section of squad training is a bit too
complicated. It's not frequently used in game play, and requires a lot of
reading. Let's remove this from the game, and assign that training to the
other relevant sessions."*

**Hypothesis.** Eleven moves, each with a description, a when-to-use, a bar
and a diagram, then a second panel on the Line-up to pick from them, asked
for a lot of reading for something that shows up a few times a match. The
manager's real choice is what the squad works on this week.

**Change.**
- The playbook list and its diagrams are gone from Training, and the
  Playbook panel and step are gone from the Line-up.
- The squad session that teaches the idea behind a move now teaches the
  move: Court spacing (three), Holding and circle craft (five), and Speed,
  footwork and leading (three). One move at a time, simplest first.
- In a match the team uses every move it knows by itself, as the
  computer-run teams already did. One line in the news says when a move is
  learned.
- Moves already learned in an older career are kept.

**Outcome.** *To be reported.* Watch whether a move named in the news or the
commentary now makes her ask what it is, with nowhere left to look it up.

---

## V23. A list of names, and one of them open (30 December 2026)

**Observation.** She asked where else the game could be easier for dyslexic
readers without taking anything from play, and chose the first two
suggestions: the Players page of Training, and the Squads page. Measured on a
phone in dyslexia mode, Training had about 1,570 words, 23 menus and 12
screens to scroll. Squads had 95 buttons.

**Hypothesis.** Both pages said everything about everyone at once. A manager
comes to them about one player, so the page should be a list to find her in.

**Change.**
- Each player is one row: position, face, name and one fact (her mood, or
  her extra work). Tapping opens her, one player at a time.
- Training says *Every player is choosing her own extra work* and stops
  there. *Choose for a player* brings up the list. Players the manager has
  chosen for stay in view. Skills have their full names, not two letters.
- On Squads, the buttons for a player are in her open row, and so is
  whatever she says back. It used to appear below the whole list.
- A player who needs a word is still shown without opening anything.
- Both modes. Now 203 words and 2.3 screens for Training, and 49 buttons for
  Squads in the week of the open trials.

**Outcome.** *To be reported.* Watch whether she finds *Stand down* and
*Check in* now that they are one tap further in.

---

## V24. Read it to me (30 December 2026)

**Observation.** From the list of suggestions, *"Add the read it to me
button."*

**Hypothesis.** News, papers, check-ins and reports are where the game's
character is, so cutting them costs something. A voice gives the same words
to a reader who would skip them.

**Change.**
- One button, *Read it to me*, above the words on News, newspaper stories,
  the session report, check-ins and Help. It becomes *Stop reading*.
- The paragraph being read is marked, so she can follow along.
- It uses the device's own voice, a British one if there is one. Positions
  are said as letters: *W A*, not a word.
- In dyslexia-friendly mode only, so classic mode gains no buttons. It has no
  setting: it does nothing until pressed. Leaving the page stops it.
- The newspaper had never been through the text-size check. Its small print
  is larger now, and its closing button says *Close*: *Read all about it!*
  beside *Read it to me* was two labels alike.

**Outcome.** *To be reported.* Ask whether the voice is one she can listen
to, whether the speed is right, and where else she looked for the button.

### V25: the match in pictures

**What was asked.** Make the numbers during and after a match more
graphical: bars for who did what, scaled to the most on either team, to see
where the team is being beaten; and help with choosing the Coach's Player of
the Match. Both modes. Everyone who played can be chosen, not only those with
three quarters or more. Shade the bars by quarter.

**What changed.**
- Match stats, the quarter break and the week in review show the same bars:
  us to the left, them to the right. Tapping a row shows the players.
- Each bar runs from pale (quarter 1) to full colour (quarter 4).
- Lost the ball and Penalties sit apart, under *Fewer is better*.
- The Player of the Match list is a star for each player who played, with
  the number she stood out for in large print and what she did in words.
- Three tables went: match numbers (twice) and Everyone who played.

**What was tried and dropped.** The opponent's star laid over hers: players
change positions between quarters, so it often compared the wrong two.

**Outcome.** *To be reported.* Ask whether the shading helps or is one thing
too many, and whether the stars make choosing quicker.

---

## V26. What next?, a marked sentence, session pictures, money bars

**Asked for (30 December 2026).** Four ideas from a list, in this order: one
button for the next thing the week needs; read aloud in more places; a
picture for each training session, always with its name; money as bars.

**What changed.**
- *What next?* is at the bottom of the screen in both modes. It names the
  next job and goes there. On the right page already, it rings what to press.
  It never does the job itself. It is hidden while the match is on screen.
- Three buttons it repeats went: News to Training or Line-up, Line-up to
  Training, and the Court page's Pick seven at a quarter break.
- Read it to me is on the sideline notes and the Player of the Match stars.
  The sentence being read now has a coloured ground, everywhere it is used.
- Each squad session has a court picture beside its name.
- Money in and out are bars to one scale, with every amount written.

**Outcome (31 December 2026).** The button got in the way, mostly on a phone.
It is now an option, off by default, and the three buttons it had replaced are
there again while it is off. Still to ask: whether the pictures are understood.

---

## V27. One page at the quarter break and after the match

**Reported (31 December 2026).** In dyslexia mode there was a lot to click
through at match breaks and in the report after a match. Asked for as much as
possible on one page, with more detail when clicked. The Player of the Match
stars work very well: keep them.

**What changed.**
- Quarter break: two rows of steps became one page. Showing: the sideline
  notes, six match numbers, the team sheet, who is not selected and START
  QUARTER. Folded: score by quarter, your players, team plan, instructions.
- Week in review: six steps became one page. Showing: the result, six match
  numbers, the stars and FINISH WEEK. Folded: awards, the changing room and
  supporters.
- Each folded line also says its main fact, such as the plan being played.

This revises V9 and V10 for these two screens: they come round every week, so
their reader already knows what is there.

**Outcome.** *To be reported.*

---

## V28. Names that say what happened: Forced a mistake, Denied a pass

**Reported (31 December 2026).** The difference between *Won the ball back*
and *Interceptions* was not clear. Asked for the stats to show when a player
denies an opponent, such as stopping a pass into the circle.

**What changed.**
- *Won the ball back* is now *Forced a mistake*, everywhere (*Forced* on the
  stars and in tables).
- *Denied a pass* is new, in the bars, the stars and the tables. The passer
  looked further up the court, that player was covered, and the ball went
  sideways or back. The row says how many were into the circle.
- It is read from what the match engine already plays out (`digest` in
  chain-live.js) and changes no result. "Covered" is the engine's existing
  figure for a player caught in a crowd.

**Outcome.** *To be reported.*

---

## V29. The notebook helps you decide (31 December 2026)

**Asked for.** A notebook that is streamlined, easy to read and organise in
both modes, with one consistent interface. It should sum up what players have
said rather than repeat it, and be a place to think: starting a new team, and
choosing who plays where in each quarter.

**Cause.** V14 made it one list, newest first. A list in time order is a
record. To use it, she had to read every line, hold them in her head, and do
the sorting herself.

**Change.** Three pages that look and work alike.
- **Players:** a card each. What she wants, how she has been lately, what you
  said, your newest note. Her words in full are folded underneath.
- **Team:** first and second choice for each position, and what is still to
  decide.
- **Match:** four quarters, filled from the Team page with court time shared
  out, checked against what players asked for. Match plan stays as it was,
  with a *Fill from notebook* button.
- A position is pencilled in once and all three pages use it.
- The *About* and *Show* menus and the pin buttons are gone.
- A summary never explains a hint: a line that points at something hidden
  has no short version (`FACTS` in note-facts.js).
- In dyslexia mode on a phone the match is shown a half at a time, so no name
  runs off the side.

**Outcome.** *To be reported.*

---

## Principles so far

1. **Help readers find before you help them read.** Most trouble was
   locating a thing on a busy screen, not reading the words (V0, V1).
2. **Give each item a picture as well as its word**, with pictures that
   differ in shape (V1, V3).
3. **Cut text that carries nothing for the task** (V1).
4. **Fewer, larger objects are calmer than many small ones** (V2).
5. **Keep diagrams clean.** Picture clues belong in lists and text, not on
   spatial or moving displays (V4).
6. **Size pictures to the line of text** (V5).
7. **Every layer of help can be turned off on its own** (V6).
8. **Match the reader's own picture of the task**, such as a grid of
   quarters (V8).
9. **Don't hide what's needed for a decision in a tooltip** (V9).
10. **Make a split screen a path, not a menu**, when it ends in an action
    (V10).
11. **Explain once, where the reader looks for news**, not in every list
    where they make choices (V11, which revises V9).
12. **If the game can see an action is needed, do it and say so**, with
    a way to undo it (V12).
13. **What helps dyslexic readers usually helps everyone** (V13).
14. **One place for one kind of thing, reachable from the main tabs**
    (V14).
15. **Label actions with the reader's own word for the goal**, and link
    the goal and the action both ways (V15).
16. **Clear labels show gaps.** If the reader can't find how to do
    something, check that the game offers a way at all (V16).
17. **A picture never stands alone.** Write its word beside it, every time
    (V20).
18. **If a choice is rarely worth its reading, take the choice away** and
    let an existing one carry its effect (V22).
19. **A page about many people is a list to find one in.** Show a name and
    one fact, and open the rest for one person at a time (V23).
20. **Where the words are the fun, offer them aloud rather than cutting
    them** (V24).
21. **For a comparison, show lengths side by side and keep the number at
    the end.** Say in words when longer is worse (V25).
22. **Don't float a control over what is being read.** Help that covers the
    page is something to turn on, not to turn off (V26).
23. **Steps are for a page read once; folds are for a page seen every week.**
    A fold's line says its main fact, so it need not be opened (V27).
24. **Name a number after what she did**, not after what the team got (V28).
25. **Sort it by the question, not by the date.** A record in time order leaves the
    remembering to the reader (V29).
