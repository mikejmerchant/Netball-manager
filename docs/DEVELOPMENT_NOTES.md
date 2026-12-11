# Development notes: open topics

A running list of known loose ends, things to keep an eye on, and ideas for
improvement that were left on purpose. Each entry says what it is, why it was
left, how to check it, and what to do if it turns out to matter.

**Add to this file** when you leave something unfinished, find something worth
watching, or make a decision that a later change might undo. **Remove an
entry** (or move it to "Closed" with a line on how) when it is done.

Related plans: [`trust-plan.html`](trust-plan.html) (trust and expectations,
P0–P7 done), [`player-development-plan.html`](player-development-plan.html),
[`dyslexia-mode-plan.md`](dyslexia-mode-plan.md),
[`HELP_MAINTENANCE.md`](HELP_MAINTENANCE.md).

---

## Trust and expectations (added 9 Dec 2026, after P7)

### Monitor

**T1. Hearsay can fill a whole week of check-ins.**
When the captain passes something on, nearly every girl has a `heard:captain:`
state the next week, and with no news of her own she raises it first three
times in four. There are six lines per state, so in a squad of twelve some
girls say the same line in one week.
*Check:* play a week after a broken promise with a captain, then check in with
everyone. *If it grates:* raise only `heard:` news told directly (friend,
mentor, captain) first, and let `heard:captain:` take its normal weight; or
let only the first few girls checked in that week raise it; or write more
lines. `src/checkin.js` (onMind).

**T2. Weekly check-ins raise trust a little faster than the target.**
`reply-policy.mjs --every 1`: "suit her" raises squad trust 0.092–0.094 a
season against the A12 target of 0.03–0.08. Every two or three weeks is in
range. Left as it is in P3 and P6: "suit her" reads every girl perfectly, so it
is an upper bound.
*Check:* `node tools/dev-harness/reply-policy.mjs --every 1 --captain`.
*If real play shows it:* trim the gain for a challenge that is noticed, or the
`REPLY_PACING_WEEKS` share.

**T3. Trust's effect on leaving (E6) is barely exercised.**
In `spiral.mjs` almost nobody leaves unhappy (0–0.02 a season), because the
harness manager always plays the best seven and never stands anyone down. E6
only acts on a girl with mood under 30. The same manager rarely breaks a promised place, so
the spread of bad news is also lightly tested across seasons.
*Next step:* add a harsher policy to `tools/dev-harness/spiral.mjs` that benches
a fixed few, stands girls down mid-season and promises places it doesn't keep.
Then compare departures with trust's effects on and off (`setTrustEffects`).

**T4. The captain's own trust doesn't colour what she passes on.**
The plan says a captain who has been let down is "a problem in the changing
room". At the moment every girl hears the captain at 20%, whatever the
captain thinks of you. P7 found no need for it (no spiral). Revisit after T3: if a wary
captain should make bad news spread further, scale `SPREAD_SHARE.squad` by
her trust in `spreadEvent` (`src/career.js`) and re-check A10 in
`tests/spread.test.mjs`.

**T6. "On the way out" can contradict departures.**
`seasonTrustLines` runs before `processDepartures`, as the app's season end
needs. A girl described as trusting can still leave if her mood is under 30
(rare). A wary girl's line "hands back her bib and goes" can read as leaving
when she stays. *Fix if seen:* pass the departures in and skip girls who are
leaving, or reword the low lines so they can't be read as leaving
(`SEASON_LOW` in `src/career.js`).

**T7. "On the way out" has never been seen rendered.**
The panel only appears when some girl's trust stands out. The season-end
save used for the Help screenshots has none, so neither the classic picture
nor the dyslexia-friendly audit has covered it. The trust lines after a
defeat in the match report are in the same position.
*Next step:* in `tools/help-screenshots/make-saves.mjs`, give two girls in
`seasonend.json` a high trust record and one a low one, so the season review
shows the panel. Then add a `check()` step for it in `capture.mjs`.

**T8. E1 works on bib habits, not briefs.**
The plan hooked E1 (listens to instructions) to `insEffect` in `match.js`. In
the emulation engine the game uses, briefs change only learning, not the
score, so E1 multiplies the quality of her bib's habit (`habitEdge` in
`src/emulate.js`). *If briefs ever affect the score:* move or add E1 there and
re-run the budget.

**T9. The feelings budget must be re-measured after engine changes.**
Last measured (9 Dec): trust 0.5 → 1 is worth 70% of 2% of ability with bib
habits, and 85% with a mid-match change of plan. Any change to `emulate.js`
strengths, habits or the plan-change muddle can move these.
*Check:* `node tools/dev-harness/trust-on-court.mjs --matches 1500`
(about 10 minutes for each `--only habits|change`). Both must stay under 100%.

### Deferred by decision

**T10. The coach's words (COACH_DB).** The plan (`trust-plan.html`, "Every
reply on every topic has words") wants a line for what the coach says for every
reply and topic. The user decided on 8 Dec not to write these yet. When it is
picked up: every reply on every topic needs words, or the words give away which
replies make promises.

### Small housekeeping

**T11. The `reply-policy.mjs` harness passes no trust map into matches.**
It was written before trust reached the court (P3). Its matches play as if
every girl were at 0.5. That doesn't affect its gate (it measures trust, not
results), but it differs from the game. `spiral.mjs` does pass one. Add
`trust: E.trustOnCourt(you)` to its `createMatch` options when next touched.

**T12. `setTrustEffects` is a module-level switch.** It exists only for
`spiral.mjs`, which turns it back on at the end of each career. A harness that
throws midway in the same process would leave E4 and E6 off for the rest of
that process. Never call it from the game.

---

## Elsewhere

**E1. Goals in AI matches** average 41.4, with 80% of matches between 33
and 50 (320 matches, 9 Dec). The trust plan quoted 42, with 34 to 50–52.
This has nothing to do with trust, since AI sides carry none. Check against
the development plan's target before the next engine change.

**E2. Lint baseline: 47 warnings, 0 errors.** They are mostly unused imports
and variables in `src/emulate.js` and `src/app.jsx`, from before the trust
work. Keep errors at zero, and clear warnings when touching a file.

**E3. The help-screenshots README says "26 screenshots"** (`capture.mjs`
step). There are now 39.

---

## Training rebalance (added 11 Dec 2026)

Checked against `player-development-plan.html` and the notes above after
the training rebalance (`docs/training-audit.md`). Before and after are
commits 7e02f60 and 1d62e0c, measured with the existing harnesses.

**R1. Goals per AI match moved above the plan's target.** 40.9 → 43.5, with
80% of matches between 35 and 52 (was 33–50); home edge 1.36 → 1.48. That's
560 matches, 10 fresh leagues. The rise comes from sides with few set plays
miscalling less. The plan's rule is an average of about 42 with 80% between
34 and 50–52. *Fix:* trim `BASE_SHOT` (0.555) until the average is about 42,
then update the fingerprints.
*Decided 11 Dec:* keep the goals. Home advantage should not be major in
netball, so it was cut from +1.5 to +0.5 goals (`VENUE_EDGE` 0.041 → 0.016;
`expectedMargin` ±0.5; the quick AI simulation ×1.02). Goals per AI match are
now 42.6, with 80% between 34 and 52. **Fixed.**

**R2. Briefs no longer keep pace with sessions (reverses P3.2).** It was
decided on 3 Dec that a full-match brief is worth about 0.8 of a focused week
of sessions. With `squadScale`/`focusScale`, a focused week on spacing (squad
and focus) moves a tier-1 girl 44 points against 11.6 for the brief, so a
brief is worth about 0.26 of a week (`tools/dev-harness/understanding.mjs`).
*Decide:* accept it, raise brief learning to match, or cap the understanding
sessions' scales.
*Decided 11 Dec:* raise brief learning. `BRIEF_LEARNING` = 2.6 multiplies
both brief gains, so a full match on a stretching brief is worth about 0.7 of
a focused spacing week (`understanding.mjs` now prints the ratio), and more
of a week on concepts whose sessions carry smaller scales. **Fixed.**

**R3. Conditioning reversed a decision (G17).** The plan kept the 14-point
cost as "a real trade-off for the manager to discover". The audit measured it
as a net loss of about 2.3 goals for about 0.015 a match of stamina, so it was
cut to 1. *Decide:* confirm, or restore a real trade-off by a different route,
for example a bigger stamina payoff.
*Decided 11 Dec:* restore a real trade-off, with a bigger stamina payoff.
`staminaDrain` (content.js) makes stamina twice as steep in how fast a girl
tires, in the match and in her week, and is unchanged at stamina 11 so an
average side tires as before. A stamina point is now worth about 1.4× what it
was. The session costs 6 condition (about 0.5 goals that week, 0.85 in all)
and its scales are fitted to about twice the median session. It pays back its
own cost in about nine matches and passes an ordinary session after about a
season. A test pins the cost at 4–8 and the steepness. **Fixed.**

**R4. AI clubs have closed most of the gap to a plain manager (G16).** It was
scaled back on 4 Dec so that AI coaches sit below a plain manager.
`ai-parity.mjs 4`, per girl per season, attribute points and understanding
tiers:

| | before | after |
|---|---|---|
| plain manager | 2.3 / 0.31 | 2.5 / 0.48 |
| careful AI | 1.7 / 0.23 | 2.4 / 0.44 |
| careless AI | 1.5 / 0.06 | 1.9 / 0.22 |

Understanding rises 55% at your club and about 90% at AI clubs. *Fix:*
retune the AI coach standard, or the understanding scales (see R2).
*Decided 11 Dec:* AI sides must make the same choices as a manager. An AI
coach now has one weekly slot (`aiWeekSlot`): a squad session, a week on the
plan (`PLAN_DRILL_AMOUNT`) or a week on the playbook (one play, learned or
sharpened at the manager's rates, the rest slipping). It used to get all
three every week. Plan growth from *playing* stays, as the manager's does.
AI playbooks now grow by about 0.4 plays a season, not 1.0. After this and
R2, `ai-parity.mjs 4`:

| | attribute points | understanding tiers |
|---|---|---|
| plain manager | 2.4 | 1.37 |
| careful AI | 2.4 | 1.16 |
| careless AI | 1.9 | 0.71 |

AI coaches no longer out-learn the manager. **Fixed.** Note that
understanding now grows about three times as fast per season everywhere,
because both sessions (the rebalance) and briefs (R2) were raised. The
manager here briefs all seven every match, the most a manager can.
Ceilings on each concept will bind sooner. *Watch:* whether three tiers in a
concept in two or three seasons is too quick.

**R5. The trust budget's "change" case is over (T9), and it already was.**
`trust-on-court.mjs --matches 1500`: habits 68% → 58% (fine); plan change
111% → 131%. It was already over at 7e02f60, against 85% on 9 Dec, so
something between 9 and 11 Dec moved it before the rebalance. Both are noisy
at 1,500 matches. *Next step:* rerun at 4,000+, then bisect the 9–11 Dec
commits if it holds.
*Checked 11 Dec at 4,000 matches:* it doesn't hold. The 1,500-match figures
were noise. The "change" case is inside the budget at every commit:

| commit | share of the budget |
|---|---|
| 2337030 (9 Dec) | 84% |
| a5b9343 | 83% |
| 7e02f60 (before the rebalance) | 83% |
| babcfd3 (after the rebalance) | 77% |
| 9fd7ede (after R1–R4) | 80% |

Trust from 0.5 to 1 is worth about 0.6 goals a match against 0.75 for 2% of
ability. **Closed, no fix needed.** Run the trust harness at 4,000 matches
or more in future; 1,500 is too few for this case.

**R6. Stale texts.** The G3 row in `player-development-plan.html` still says
"2.7× one squad session" (the test now pins 1.35 × (squadScale + focusScale)
/ squadScale). The TRAINING header in `career.js` still gives the old
calibration target ("a season … one full tier in a focused area").
**Fixed 11 Dec:** both rewritten.

Unchanged: `lifetime.mjs` (ceilings still decide the long run: 74% of key
attributes at the ceiling by 15–16, 82% stalled), match growth (training
only), save format.

---

## Closed

- *9 Dec 2026.* T5: one heard event a week went to the first news to reach
  her, so the order events were settled in decided which stuck. Now the
  biggest sticks: bigger news undoes exactly what the earlier one changed
  (logged as `unheard`), and each is judged by her trust before that week's
  news, so the order makes no difference. No new saved data: `heardWeek`
  (sealed) now remembers what was applied. Test in `tests/spread.test.mjs`.
- *9 Dec 2026.* Hearsay crowded out a girl's own promise news. With the
  captain passing news on, her own result came first at only 42% of check-ins
  (designed: about 75%). Her own news now comes first, and hearsay only when
  she has none: 78%. Test in `tests/spread.test.mjs`.
- *9 Dec 2026.* `docs/checkin-database.md` was missing the 20 promise,
  surprise and heard states. Regenerated: 118 states, 1,068 lines.
