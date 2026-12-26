# Dyslexia-friendly mode: research and plan

Status: **steps 0–4 built** (theme foundations, every screen on the theme,
the dyslexia theme applied everywhere, the busy screens restructured, the
words in plain English). Written 5 December 2026; decisions recorded in
section 4; what was built in sections 5 to 7.

## 1. What the research says

The sources agree on most points. Where they disagree, or the evidence is
thin, that is noted.

| Topic | Guidance | How strong |
|---|---|---|
| **Size** | Body text 12–14pt, which is about 16–19px on screen. Headings at least 20% larger. Larger text is read faster, by readers with and without dyslexia. | Strong. Rello & Baeza-Yates (2017) measured it. BDA style guide. |
| **Letter and word spacing** | Spacing helps more than the choice of font. Wider letter spacing makes reading faster. Word spacing should be clearly larger than letter spacing. | Strong. The most consistent finding. |
| **Line spacing** | About 1.5× the font size. Very tight or very wide spacing both hurt. Extra space between paragraphs. | Agreed by all guides. |
| **Line length** | 50–75 characters, or 11–15 words a line. | Practitioner guides (Dyslexia Scotland, Scope). |
| **Background** | Dark text on a light background that is **not pure white**: cream or a soft tint. One plain colour, no patterns or textures behind text. | BDA, Dyslexia Scotland. The speed gain is reported but often not cited. |
| **Contrast** | At least 4.5:1 (WCAG). But not maximum contrast: pure black on pure white can make letters "swim". | WCAG plus BDA. |
| **Dark mode** | Not a fix for dyslexia. It helps some readers and hurts others. | Mixed. Practitioner sources only. |
| **Colour meaning** | Avoid relying on red against green. People with dyslexia are as likely as anyone to be colour-blind, and the BDA calls it out. Never let colour be the only signal. | BDA, WCAG. |
| **Font** | A plain sans-serif with clear letter shapes: Verdana, Arial, Helvetica, Tahoma. Special "dyslexia fonts" (OpenDyslexic, Dyslexie) did **not** beat Arial in independent tests. | Good evidence that the special fonts don't help on average. Some readers still prefer them. |
| **Emphasis** | Use **bold**. Avoid italics and underlining: they make letters crowd. | BDA. |
| **Capitals** | Avoid ALL CAPITALS for anything longer than a word or two. Lower-case word shapes are easier to recognise. | BDA. |
| **Alignment** | Left-aligned. Never justified. Avoid centred paragraphs. | BDA and others. |
| **Writing** | Short sentences. One idea per paragraph. Clear instructions. No double negatives. Avoid abbreviations. | BDA, Scope. |
| **Choice** | No single setting suits every dyslexic reader. Let people choose their own background colour and size. Visual stress often comes with dyslexia, and often prefers lower contrast. | All sources. |
| **Time** | Reading takes longer. Don't make text disappear on a timer. | General accessibility guidance. |

### What this means for Netball Manager today

I measured the current game:

- **Text is very small.** Of 412 font sizes in `app.jsx`, 308 are 9, 10 or 11px. The research floor is 16px.
- **Much of the quiet text fails contrast.** The muted browns on the dark panels measure 3.9:1 (`#8A7758`), 3.1:1 (`#7A6849`) and 2.6:1 (`#6B5B42`). WCAG asks for 4.5:1.
- **Labels are in capitals with wide tracking.** 65 uses of uppercase: every tab, button, heading and column label.
- **Colour carries meaning.** Skill numbers run red → orange → gold → green. Good and bad news are green and pink.
- **Screens are dense.** The week review shows the score, three awards, the changing-room jokes, morale, parents, a vote, match numbers and a 12-column table on one page.
- **Abbreviations are everywhere.** Column heads like SH LD FD VI AC MK, GLS AST INT REB.
- **Flavour lines are italic.** The commentary's colour lines ("Umpires check nails and jewellery") are set in italics.
- **Colours are written inline.** 875 hex colours (113 different ones) and 412 font sizes are typed straight into the components. There is no theme to switch.

That last point decides how the work has to be done.

## 2. The design

### 2.1 The setting

- Called **Dyslexia-friendly mode**. On or off.
- Stored on the device (`localStorage`), not in the save. It belongs to the person, not the career. Loading a save does not change it.
- Reachable from:
  - the **title screen**, before any reading is needed;
  - an **"Aa"** button in the header on every screen;
  - the **Club** tab, with the other settings.
- Switching is instant. No reload, and no lost place.

### 2.2 Colours

A warm cream theme. It keeps the game's amber and brown identity, turned
light.

| Role | Colour | Contrast |
|---|---|---|
| Page background | `#F6EFDF` cream | — |
| Panel | `#FCF7EC` lighter cream | — |
| Main text | `#2E2A24` warm charcoal, not black | 12.4 : 1 |
| Quiet text | `#5C5245` | 6.7 : 1 |
| Accent text (headings, links) | `#8A4F10` deep amber | 5.7 : 1 |
| Primary button | `#E3AE5C` amber, with charcoal text | 7.1 : 1 |
| "Good" | `#1D5F9E` blue (replaces green) | 5.8 : 1 |
| "Bad" | `#A3481A` burnt orange (replaces red and pink) | 5.2 : 1 |

Every text colour clears 4.5:1, and none is harsh black-on-white.

**Colour is never the only signal.** Wherever colour carries meaning, a
shape or word goes with it:

- Skill numbers: the number is always shown. The scale becomes orange → amber → teal → blue, which colour-blind players can tell apart.
- Good and bad news get a small symbol (▲ ▼, ✓ ✗) as well as colour.
- Positions keep their letters (GS, GA…) beside their colour.
- Energy and morale bars also show the number and a word.

**Background tint (proposed extra).** Because no single colour suits
everyone, offer four tints inside the mode: cream (default), peach, pale
blue, and a soft dark (dark grey-brown with off-white text, not the current
very dark theme). With the theme built on variables this costs very little.
See question 2.

### 2.3 Type

| | Now | Dyslexia mode |
|---|---|---|
| Font | system UI | Verdana, then Tahoma, then system sans (already on almost every device, no download) |
| Smallest text | 9px | 15px (table figures and small labels only) |
| Body text | 11–12px | 18px |
| Headings | 12px capitals | 21px+, sentence case, bold |
| Line spacing | 1.4–1.5 or unset | at least 1.55 |
| Letter spacing | 0 (or 1.4px on capitals) | 0.04em |
| Word spacing | 0 | 0.16em |
| Paragraph gap | small | 1em |
| Line length | panel width | at most 65 characters for prose |
| Capitals | headings, tabs, buttons, columns | sentence case everywhere |
| Italics | flavour lines | none: a different colour and a small icon instead |
| Dotted underline (tooltip words) | yes | a small ⓘ after the word instead |

### 2.4 More screens, less on each

This is where most of the work is. The rule: **one job per screen, short
chunks, a clear "Next".** Numbers stay. Every joke stays; most get more room.

A shared building block, **Steps**, does most of this: a row of numbered
step dots, one section at a time, Back and Next buttons, and a "Show all on
one page" link for anyone who prefers the long view. Classic mode keeps
today's single page.

| Screen | Dyslexia mode |
|---|---|
| **Header and tabs** | Eleven capitalised tabs become two short labelled rows. **This week:** Squad, Training, Line-up, Match, Week review. **Club:** League, Season, Record, Replays, Club, Help. Each tab gets an icon. The "needs you" dot becomes the word "New". |
| **Title, new game, load** | Bigger club cards, one blurb line each. The difficulty word goes beside the dots, not in small capitals. Delete confirmation gets its own clear box. |
| **Squad** | The 12-column table is split into column groups the player flips between: *Attacking*, *Passing*, *Defending*, *Physical*. Column heads are full words ("Shooting", not "SH"). Player detail opens as its own page, not a side panel, in two steps: *Skills* then *Understanding*. Squad moves (stand down, promote, invite, parent helpers) become their own screen. |
| **Check-ins and position talks** | Chat bubbles at full reading size, one exchange at a time, with a "Next" to reveal the reply. |
| **Training** | Week plan, session choice and individual focus are already separate; they get the Steps bar. Session cards show a one-line summary; the full description opens on tap. The session report becomes a Steps sequence: *What you did* → *Who stood out* → *What they said*. |
| **News** | One story per card, with a small icon for its kind (squad, injury, club, league). Long news lists are paged, five at a time. |
| **Line-up** | Steps: *1 Pick the team* → *2 Team plan* → *3 Instructions* → *4 Scouting the opposition*. The court picker stays; its labels get bigger and spelled out. |
| **Match** | Court and commentary get most of the screen; stats move to their own tab within the match. Commentary at 18px, newest line in a highlighted box, older lines below. Flavour lines lose the italics and gain a small 📣 icon. Default speed is the slowest one. |
| **Quarter break** | Steps: *Score so far* → *How they're feeling* → *Changes*. |
| **Week review (recap)** | Steps: *1 The result* → *2 Awards* (player of the match, their players' player) → *3 From the changing room* (each joke on its own card, two or three to a screen) → *4 Morale and parents* → *5 Your players' player* (the vote) → *6 Match numbers* → *7 Everyone who played* (column groups, like the squad). |
| **Replays** | Larger controls, labelled with words as well as symbols. |
| **League** | Table at 16px, full-word column heads, your club highlighted by a bold border as well as colour. Long tables page by division. |
| **Season report and awards** | Steps, one award or section a screen, so each punchline lands on its own. |
| **Record** | Sections become Steps or collapsible blocks. Tables use full-word heads. |
| **Club** | Kit pickers bigger. The dyslexia settings live here. |
| **Help** | One entry per page, bigger screenshots, the entry list as a plain list of links. Help screenshots in dyslexia mode where the layout differs. |
| **Tooltips (ⓘ)** | Instead of a small floating box, a larger panel at reading size, closed with a clear "Close" button. |

### 2.5 Words

"Rewrite every screen" covers two kinds of text, which need different care.

1. **Instructions and explanations.** Panel intros, tooltips, help entries, session descriptions, button labels. These get rewritten to the plain-English rules: short sentences, one idea each, no abbreviations, no double negatives, verbs first on buttons ("Pick team", not "TEAM SHEET").
2. **Flavour and jokes.** Commentary colour, the changing room, morale and parent lines, departures ("deeply involved in the world of competitive alpaca breeding"), news, chat replies. These **keep their wording**. The humour depends on it, and most lines are already one sentence. What changes is presentation: one line per card, never squeezed into a paragraph. If a joke runs over about 25 words, it gets split into two beats, with the punchline as its own line, rather than reworded.

**Decided:** the plain-English rewrite is done, in **both modes** (section 4,
decision 3; section 7). The flavour and jokes keep their wording.

## 3. How it gets built

### Step 0: theme foundations

- `src/theme.js`: the two themes as sets of named tokens: `bg`, `panel`, `border`, `text`, `textQuiet`, `accent`, `good`, `bad`, position colours, skill scale, and so on. About 30 tokens replace the 113 raw colours.
- The tokens become CSS custom properties on the page root. A component writes `color: 'var(--text)'` instead of `'#F0E7D8'`. Switching mode only swaps the variables, so nothing has to re-render to change colour.
- Font sizes go through one helper, `fs(11)`, which returns today's size in classic mode and the mapped dyslexia size otherwise. The same goes for letter spacing, text case and italics.
- `useReadingMode()` hook (React context) for the places where layout differs, not just look.
- The toggle and its storage.

### Step 1: move every screen onto the tokens

Mechanical, file by file, with **classic mode unchanged to the pixel**.
Checked by taking the Help screenshots before and after and diffing them.
Covers `app.jsx`, plus the colours in `kits.js`, `career.js` and `match.js`
that reach the screen (kit colours on the court are left alone).

### Step 2: the dyslexia theme, applied everywhere

Palette, font, sizes, spacing, sentence case, no italics, ⓘ markers,
non-colour signals. After this, every screen is readable in the new mode,
though some will be crowded or need scrolling.

**First review point:** you try it before the layouts change.

### Step 3: restructure the screens

The **Steps** component first, then the screens in this order (densest
first): Week review → Squad and player detail → Line-up → Match and quarter
break → Training and news → Season and awards → League, Record, Replays,
Club → Title screens → Help → tooltips.

**Second review point** after the week review and the squad, since they set
the pattern for the rest.

### Step 4: the words

Rewrite pass on instructions and explanations (section 2.5). The jokes are
read for presentation only.

### Step 5: Help, checks and tests

- Help entries for the new setting, and updates for anything that moved (per `docs/HELP_MAINTENANCE.md`). Screenshots retaken; dyslexia-mode shots added where the screen differs.
- **Contrast test:** a unit test that checks every text colour in the dyslexia theme against its background is at least 4.5:1.
- **Screen sweep:** a Playwright script that opens every screen in dyslexia mode and fails if any text is drawn smaller than 15px, any text is italic or all capitals, or anything spills off the side at laptop and tablet widths.
- `npm run check` passes. The engine fingerprint is untouched: none of this changes how a match plays.

Each step is its own commit, pushed to the working branch.

## 4. Decisions (5 December 2026)

1. **Light theme:** yes. Dyslexia mode uses dark text on a light background.
2. **Background tints:** yes. Cream (default), peach, pale blue and soft dark.
3. **Plain-English rewrite:** at first, not now. Changed on 6 December 2026:
   yes, for both modes, without losing any of the jokes. Built (section 7).
4. **OpenDyslexic:** yes, as a font choice beside Verdana. Bundled from
   Fontsource under the SIL Open Font License (`public/fonts/`), and only
   downloaded when someone picks it.
5. **Hold on big moments:** no.

## 5. What was built in steps 0–2

- `src/theme.js`: the reading setting (stored on the device under
  `netball-manager:reading`), the four palettes, and the helpers every
  screen now calls: `fg` `bg` `bd` `ac` for colours, `fs` `ft` `ff` `ls`
  `lh` `wd` for type and size, `tt` `fst` `up` `prose` for capitals and
  italics. In classic mode each returns exactly what it was given.
- Colours are translated, not hand-listed: each classic colour is placed in
  the chosen tint by its lightness and role (text, background, border), and
  text colours are darkened or lightened until they reach 4.5:1 against the
  page, the panels and raised surfaces. Greens become blue and reds become
  burnt orange. The skill, energy and morale scales are set by hand
  (orange → amber → teal → blue) so their steps stay apart. Position colours
  keep their own hues, because their letters carry the meaning.
- Settings panel on the title screen, behind the **Aa** button in the
  header, and on the Club tab.
- Words you can tap for an explanation get an ⓘ instead of a dotted
  underline. Explanation cards are wider, at reading size, with a Close
  button. News stories get a mark (▲ ▼ ✗ ★) beside their colour.
- Checks:
  - `tests/theme.test.mjs`: classic mode changes nothing; every text colour
    in `app.jsx` and in the game data reaches 4.5:1 in all four tints;
    good/bad colours are blue/orange; type sizes, sentence case.
  - `tools/help-screenshots/audit.mjs`: plays through the game in dyslexia
    mode and fails on text under 15px, italics, capitals, low contrast or
    sideways scrolling. Clean in cream and soft dark.
  - Classic mode compared pixel by pixel against screenshots taken before
    the change: identical on every screen.

## 6. What was built in step 3

All in dyslexia mode only; classic mode was compared pixel by pixel after
each screen and is unchanged.

- **Building blocks:** `Steps` (numbered step buttons, Back / Next, "Show
  all on one page") and `GroupedTable` (one group of columns at a time,
  headings in full words, ⓘ explanations). Each screen builds its panels
  once; classic mode puts them back in the old layout, dyslexia mode feeds
  them to `Steps`.
- **Tabs:** two labelled rows, This week and Club, with icons and "New".
- **Squad:** views Squads / Players / Player (Overview left out); the squad
  table in five column groups. **Player page:** steps Skills → Understanding
  → Notes, with a wider skill-name column.
- **Line-up:** "Step by step" (Pick the team → Team plan → Playbook →
  Instructions → Scouting, then the PLAY button) and Plan. The Team sheet
  layout, whose statistics board needs two-letter headings, is left out:
  the grouped squad table covers it. Team-sheet cards give skills in full
  words on their own line.
- **Quarter break:** steps Score so far → Their players → Your players (in
  groups: Where, Attacking, Defending, Mistakes). Differs from the plan's
  "How they're feeling → Changes": the panel shows facts, and changes are
  made on the team sheet below it.
- **Match:** Commentary and Match stats one at a time, chosen by two
  buttons; the newest commentary line in a highlighted box; matches start
  at 1×.
- **Training:** session cards show the summary, with the full description
  on the chosen card; the session report in one column; news five stories
  a page, with more room around each.
- **Week review:** steps The result → Awards → Changing room (one card per
  quote) → Morale and parents → Match numbers → Everyone who played →
  Your players' player.
- **Season:** steps How it went → New faces → Retiring → Leaving →
  Birthdays → one step per award → Squad statistics → Your record, then
  ON TO NEXT SEASON. Column headings in full.
- **League:** one column, headings in full (Played … Points), your club
  marked by a bar as well as colour, "Week 3" instead of "W3".
- **Record:** "Season 2, week 5" instead of "S2 wk 5". **Replays:** the step
  buttons and marking switch labelled in words. **Club:** the kit preview's
  names fit.
- **Help:** the entry for dyslexia-friendly mode describes all of this.
  The help screen already shows one entry at a time.
- **Checks:** the dyslexia audit walks every step of every Steps screen and
  every column group. It is clean in cream (Verdana) and soft dark
  (OpenDyslexic). The screenshot tools build a save at the end of a season
  (`seasonend.json`), so the season review and its award steps are captured
  and audited too; it is also the Help's Season review screenshot.

## 7. What was built in step 4 (6 December 2026)

The instructions and explanations were rewritten in plain English, in both
modes: short sentences, one idea each, everyday words, and netball words
explained where they appear.

- **Game data:** the skill and position descriptions, the training sessions,
  the understanding and its levels, the match instructions, every tactic
  (what it is, when to use it, how it works, the notes on the court), the
  award descriptions and the age-group notes.
- **On screen:** panel intros, tooltips, the column and stat explanations,
  the Training tab's page intros. A few names were made plainer: "What the
  team can do", "How well the team knows its plan", "Which plan to
  practise", "Practise the team plan", "step" for rung and "instruction" for
  brief.
- **Help:** every entry rewritten the same way, with the new names.
- **Left exactly as they were:** the check-in replies, the coach's lines in
  the session report, the week-in-review quotes, morale and parent lines,
  the reasons for missing a match or turning up tired, departures and
  arrivals, the commentary and the news. Lines that were already funny in
  the explanations (a tier like "Stands still and hopes.") were kept too.
- **Checks:** classic-mode screenshots compared before and after with a fixed
  seed; only screens whose words changed differ, and their Help screenshots
  were retaken. The dyslexia audit is clean in cream (Verdana) and soft dark
  (OpenDyslexic).

## 8. One map for both modes (26 December 2026)

The two rows of tabs, the Squad and Line-up views and the separate reading
and options panels described above were replaced by six tabs with pictures,
the same in both modes. See [interface-review.md](interface-review.md) and
vignettes V17 and V18 in the log.

## Sources

- [Dyslexia Scotland: Dyslexia-friendly typed formats](https://dyslexiascotland.org.uk/dyslexia-friendly-typed-formats)
- [Dyslexia Scotland formats guide (PDF)](https://dyslexiascotland.org.uk/wp-content/uploads/2025/10/formats.pdf)
- [Ako Aotearoa: Dyslexia Friendly Style Guide, citing the BDA 2023 guide (PDF)](https://ako.ac.nz/assets/Knowledge-centre/ALNACC-Resources/Dyslexia-resources/230907-Dyslexia-Friendly-Style-Guide.pdf)
- [Boston University: Dyslexia friendly style guide](https://www.bumc.bu.edu/jmedday/files/2025/05/Dyslexia-friendly-style-guide.docx)
- [Wigan Council: Dyslexia Style Guide (BDA) (PDF)](https://www.wigan.gov.uk/Docs/PDF/Business/Professionals/SEN/HEFA/Dyslexia-Style-Guide.pdf)
- [Rello & Baeza-Yates (2017), How to present more readable text for people with dyslexia](https://link.springer.com/article/10.1007%2Fs10209-015-0438-8)
- [Rello & Baeza-Yates, Good fonts for dyslexia (2013)](https://www.changedyslexia.org/publications/pdfs/2013-ASSETS-An%20iOS%20Reader%20Dyslexia.pdf)
- [Kuster et al. (2017), Dyslexie font does not benefit reading in children with or without dyslexia](https://link.springer.com/article/10.1007%2Fs11881-017-0154-6)
- [Smashing Magazine: Adding a dyslexia-friendly mode to a website](https://smashingmagazine.com/2021/11/dyslexia-friendly-mode-website)
- [Scope for Business: The challenges people face with dyslexia](https://business.scope.org.uk/?p=2447)
- [BOIA: Dark mode can improve text readability, but not for everyone](https://www.boia.org/blog/dark-mode-can-improve-text-readability-but-not-for-everyone)
- [Adobe research on digital reading needs (2023)](https://blog.adobe.com/en/publish/2023/04/25/new-adobe-research-examines-user-centric-designs-diverse-digital-reading-needs)
