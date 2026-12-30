# Interface review: fewer choices, more pictures

26 December 2026. A review of every screen, in both modes, asking three
things: can a choice go, can a picture replace words, and does it hold up
against what the [dyslexia log](dyslexia-log.md) has taught us. "Built" means
done in this pass. "Next" means found, not changed yet, most useful first.

## What was wrong

The words had been worked on. The **choices** had not. Before this pass:

| Where | Choices in front of the player | Now |
|---|---|---|
| Main tabs | 15, all equal | 6, each with a picture |
| Header | Aa, Options, Save, Quit | Notebook, Help, settings |
| Squad | 6 layouts, and a button to cycle them | 3 pages |
| Line-up | 4 layouts, and a button to cycle them | 2 pages |
| Training | 5 pages | 4, and a Report once there is one |
| Team plan | 5 buttons in 2 rows, words only | 6 pictures, one tap |
| Match | Play, 5 speeds, a tick box | Play, 3 speeds |
| Help list | 2 ways to sort it, and a search | The search |
| Whole-club table | 3 filters | None: first team, then reserves |

Several layouts were the same thing twice: Overview was the Squads panel, the
table and a player's details; tapping a player opened both the Player layout
and her page over it.

## The rules this pass followed

1. **A picture beside its word, not instead of it** (log, V1). Tabs, plans and
   roles keep one short caption. A picture stands alone only where it is
   already known everywhere: play, pause, faster, close, help, settings.
   Those have a spoken label and a name on hover.
2. **One picture, one meaning, everywhere.** The six plan pictures are the
   same on the Line-up and in Training.
3. **Explain the thing chosen, not every option.** Six descriptions became one.
4. **The match court stays free of pictures** (log, V4).
5. **Both modes share one map.** Someone who turns the mode on, or is helped
   by a parent who has not, finds everything in the same place.

## The pictures

All in `src/icons.jsx`, drawn as SVG, so they are sharp at any size and need
no download. The plan pictures come from the designer's icon sheet. That sheet
had five of the six plans; *Fast break, Protect the circle edge* is made from
the same parts. One addition: defenders carry a cross, so orange against red
is never the only difference.

## Screen by screen

| Screen | Built | Next |
|---|---|---|
| **All screens** | Six tabs, one row of pages under them. A tab with something waiting goes straight to it. | |
| **News** | The *What next?* button, on every page, replaced its hand-on button. | The colour marks (▲ ◆ ●) could become pictures of the kind of story. |
| **Squad: Players** | Reserves included. One table in place of two. | In dyslexia mode, 13 column buttons (7 positions, 6 areas) is still a lot. Try positions as bibs in one row, and the areas behind a second tap. |
| **Squad: Stars** | A page of its own. Every point named; a ring names the skill areas. | Compare has up to 14 buttons. |
| **Squad: Squads** | A list of names. Tap one for her details and what you can do. 95 buttons became 49, in a week with open trials. | |
| **Player's page** | The only place for a player's details. | The longest page in the game. Season, mood and roles could be steps of their own. |
| **Training** | Intros moved behind the heading. Long descriptions only on the chosen session. The report opens by itself. A picture for each session. | The line about the week's choices repeats what is chosen below it. |
| **Individual focus** | One line, until you want to choose for someone. Then a list of names, one open at a time, skills by their full names. | |
| **Line-up** | Playbook panel removed. Plan, GA role and match instructions as pictures. Priority with pictures. Contrast faults in the player picker fixed. | Nothing planned. |
| **Match plan** | Contrast faults fixed. In classic mode the players' names were pale on white, and could not be read. | |
| **Court** | Three speeds as arrows. Slowing in the circle is automatic, except at the fastest. | |
| **Quarter break** | In dyslexia mode, Start quarter is under every step. The numbers are bars, us against them, shaded by quarter. Their players are inside the bars, so one step fewer. | |
| **Week review** | Match numbers are bars. Everyone who played is a star each, on the page where you choose your Player of the Match, so six steps, not seven. | Changing room and Morale could be one. |
| **League, Cup, Season, Record** | One place, four pages. | Record has seven panels on one page. |
| **Finances** | Bars for money in and out. | Contracts and signings are long lists. |
| **Name and kit** | The second copy of the reading settings is gone. | |
| **Settings** | Reading, match engine, Save and Quit in one panel. | Whether players need to choose a match engine at all. |

## What was taken out

- Squad: Overview and Player layouts. Line-up: Team sheet (with its statistics
  board) and Plan layouts. The board's numbers are in the Players table.
  **The one thing lost** is picking the team from a full table of numbers in
  classic mode; the picker still shows the skills a position uses most.
- Match speeds 2× and 8×. Classic mode now starts at 1×, as dyslexia mode did.
- The "Slow in circle" tick box, the A–Z list in Help, the club table filters.
- "How training works", which repeated the Help tab and the page buttons.

## A fault found on the way

The dyslexia-mode audit (`HELP_AUDIT=1`) had not been able to finish since
steps were made to open in order (log, V10): it tried to press steps that were
locked. Every screen after the line-up had gone unchecked. It now walks the
steps as a reader does, and also covers Finances, the Fast5 Cup, the match
plan, the Fitness page and the settings panel.
