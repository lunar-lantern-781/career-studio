# Attention check: Sprint 04, flow v2 part 1 (2026-12-17)

## How this was measured
- **Sources:** the screenshots (`shots/`, `shots/after/`) and `ux-metrics.json`, which the tester wrote after the last code change. I did not run the app.
- **Ignored:** `shots/audit/` is the Sprint 02 flow-audit script run against the old routes (mostly ERR shots), so I did not use it.
- **Method:** the same as Sprint 03. Words and primary actions are the tester's (re-measure of 13:27). There are no overrides. I first counted "Job page, tailored resume made" at 2, but the Download button was made plain before the re-measure (shot at 13:25), so I withdrew that count.
- **Known 04b scope, scored but not counted as Sprint 04 misses:** the visitor free-try screens, and Find jobs results on a phone.

## In one paragraph
The four-place shell landed and it is the biggest calm-down since the baseline.
- **The phone bar went from 7 items (two-line labels) to 4:** Today, Jobs, Prepare, Me. Today carries the only count.
- **Every job opens one page:** a stage track, then a "Next step" card holding the page's only filled button (one exception is listed below). Today hands off to it in 1 tap. Marking Applied takes 2 clicks; it used to be 4 plus a select.

What is still noisy:
- **Jobs is not yet the one list.** It is the old My jobs: 3 tabs, a filled header button, a status select and a Delete on every row, and "Add to My jobs" still shown. Story 3 is not built yet.
- **The tailoring step still shows its action twice.** "Review changes" sits in the card and "Create and preview" sits in the apply bar. The bar now sits above the bottom bar and is in view (fixed before the re-measure).
- **Settings > Email, Automatic, grew to 176 words.**

## Time to first value (from `ux-metrics.json`; human time excludes AI time)

| Journey | Sprint 03 | Sprint 04 | Note |
| --- | --- | --- | --- |
| 12. Today, open the top item, mark it Applied | - | 2 clicks, 9.8 s | New. The old path was 4 clicks and a select. |
| 9. Email job to reply, draft and resume | 3 clicks | 3 clicks, 10.4 s | Unchanged. Flow v2 targets 1-2 clicks (story 7). |
| 2. Find jobs, tailor to a listing | 2 to the proposal, 3 with Create | 3 clicks, 11.1 s | Plus a tab click: Search is a tab inside Jobs |
| 10. Same via the listing page | 3 | 4 clicks, 12.5 s | Over the budget of 3 |
| 1. New visitor to a tailored resume | 7 clicks | 7 clicks, 30.4 s | 04b scope |
| 5-8. Network and Profile | 8 / 4 / 5 / 4 | 9 / 5 / 6 / 5 | Each is +1 because Me is now a stop on the way. The tester counted Profile as one click in Sprint 03, which was undercounted. |

The budget is 60 s; every journey is between 7 and 33 s of human time.

## Per screen (phone 390x844; primary / words / decisions)

| Screen | Sprint 04 | Score | Sprint 03 | Reason |
| --- | --- | --- | --- | --- |
| Today, needs you | 1 / 117 / 2 | Effortless | 1 / 121, Fine | One filled button on the top item (e.g. "Prepare for it"). Needs you and New for you are tabs. The stage strip takes about 70 px. |
| Today, top item to its job | 1 / 71 / 1 | Effortless | - | One tap |
| Job page, stage track + next step | 1 / 107 / 2 | Effortless | 1 / 71, Effortless | One card, one button. The default Resume tab adds a 40-word explainer under it. "Prep" is clipped in the 5-tab strip. |
| Job page, marked Applied | 1 / 112 / 2 | Fine | - | Next step is "Start interview prep", but the open tab is still Resume (the design says People or Prep) |
| Job page, proposed changes | 1 / 129 / 3 | Fine | 1 / 148, Demanding | Create and preview is now in view above the bottom bar. Still two controls for one step: the card's "Review changes" (outline) and the bar's "Create and preview" (filled). |
| Job page, resume made | 1 / 114 / 3 | Effortless | 1 / 124, Fine | Calmer. "Apply on LinkedIn" is the only filled button; Download Word is an outline button and the card has a "Download resume" link. |
| Reply view (email job) | 1 / 118 / 2 | Fine | 1 / 104, Effortless | Main action below the fold on the phone |
| Reply tab | 1 / 118 / 2 | Effortless | 1 / 150, Demanding | Was 150 words and below the fold |
| Note tab | 1 / 133 / 2 | Fine | - | Over on words only |
| People (Recruiters tab) | 1 / 100 / 2 | Effortless | 1 / 117, Fine | Calmer |
| Prep tab | 1 / 102 / 1 | Effortless | 0 / 147, Effortless | Calmer |
| Jobs > History (My jobs) | 1 / 118 / 4 | Fine | 1 / 116, Fine | A filled "Tailor a resume" in the header. Each row has a status select (a second status control beside the stage track) and a pink Delete. A 22-word "Analysis uses..." note. |
| Jobs > From your email | 1 / 104 / 4 | Fine | 1 / 119, Effortless | "Add to My jobs" is still a link, although flow v2 removes that step |
| Jobs > Search (results) | 2 / 121 / 4 | Demanding (04b) | 2 / 86, Fine | The one-line search landed. Sort, Kind of job and source chips still push Tailor below the fold. A second "Find jobs" title and intro sit inside the Jobs tab. |
| Listing page | 1 / 124 / 3 | Fine | 1 / 118, Effortless | 4 words over |
| Me > Email: Connect | 0 / 124 / 2 | Fine | 0 / 131, Fine | |
| Me > Email: Automatic | 1 / 176 / 4 | Demanding | 1 / 157, Fine | 19 more words of explanation above the Save |
| Profile (view) | 1 / 56 / 2 | Effortless | 1 / 69, Effortless | The tab strip opens scrolled to Resume, so the first tabs need a swipe |
| Fill review / Fill done | 1 / 92 ; 1 / 85 | Fine / Effortless | 105 / 98 | Calmer |
| Recruiter results | 1 / 136 / 2 | Fine | 1 / 108 | Main action now above the fold, but more words |
| Visitor: Listing opened, Tailor form, Tailoring review | 4 / 164 ; 2 / 189 ; 1 / 128 | Demanding (04b) | same | Unchanged; main action below the fold or covered |

Interruptions: 0 everywhere.

## Calmer and busier than Sprint 03

**Calmer**
- Phone bar: 7 items became 4.
- One next-step card with one filled button on the job page.
- Reply tab: 150 words became 118, and the action is now above the fold.
- People: 117 words became 100. Prep: 147 became 102.
- Today: 121 words became 117, with tabs instead of a stacked list.
- Profile and Fill screens: down 10-15%.
- Marking Applied: 2 clicks.
- Resume made: 124 words became 114, with one filled button.
- Proposed changes: Create and preview is no longer covered by the bottom bar.

**Busier**
- Proposed changes: two controls for one step.
- Jobs: three places on one screen ask about status (row select, stage track, Delete).
- Settings > Email Automatic: 176 words.
- Note tab: 133 words.
- Every Me-based journey: +1 click.

## Top cuts for Sprint 04b (in order of the table; the visitor and phone-search work is already in 04b scope)

The earlier cut 1 (plain Download on Resume made) is done, and so is the "lift the bar" half of the earlier cut 2.

| # | Cut | Attention saved (est.) | Effort | Where |
| --- | --- | --- | --- | --- |
| 1 | **Proposed changes: one control.** The card's button becomes "Create and preview" (filled) and scrolls to the list. The apply bar keeps only the count and "Propose again". (Lifting the bar above the bottom bar is already done.) | 2 controls become 1 | S | `PositionDetail.tsx` next-step card, `TailoringPanel.tsx` apply bar |
| 2 | **Open the tab that matches the stage** (Applied opens People or Prep, Tailored opens Resume). Fold the Resume tab's 40-word "Tailored resume" explainer into the "Set-up for this job" disclosure. | About 40 words less on every job page. The next step and the content beneath it agree. | S | `PositionDetail.tsx` default tab, Resume tab intro |
| 3 | **Jobs > History: take the status select and Delete off the rows** (the stage track is the only status control, per the design; Delete goes in the job's ⋯ menu). Make the header "Tailor a resume" outline, or move it to "Paste a job" at the top. Drop "Add to My jobs" from email rows. | About 30 words and 2 controls less per row. Aligns with the one-pipeline rule before story 3 replaces the tabs. | S-M | `JobsList.tsx` |
| 4 | **Me > Email, Automatic: cut the explanation to one line** with "How it works" behind a disclosure | 176 becomes about 110 words; the row passes | XS | Settings email component |

Carry-overs already in 04b: the visitor free-try screens, and phone Find jobs results (move Sort and Kind behind "Change", drop the second "Find jobs" title inside the Jobs tab).

## Owner's quick actions on Today (Tailor a resume, Search jobs, Check my email)

Goal: clearly visible, with zero added filled buttons and no new row of chrome. The top item keeps the only filled button.

| Action | Where it costs the least attention | Added |
| --- | --- | --- |
| **Check my email** | On the New for you tab header row, at the right: "↻ Check email" with "checked 20 min ago" as its hint. It sits beside the email-fed list it refreshes. The same pattern is already on the Jobs email tab. | About 3 words, 1 outline icon button |
| **Search jobs** | Turn the existing "Search in Find jobs →" link at the foot of New for you into a search line at the top of that tab ("Search jobs: Backend Engineer, Chicago"), which opens the Jobs search. Show it on both tabs. | 0 new controls (it replaces the link), about 3 words |
| **Tailor a resume** | One outline chip, "Paste a job to tailor", in the greeting block, right of "4 things need you". On the phone it goes under the greeting line, where the stage strip now starts. Consider folding the 5-number stage strip into one line ("3 saved · 1 interviewing") to make room. | 1 outline chip, about 4 words. The stage strip would save about 50 px. |

Net: about 10 words and 2 outline controls added, 0 filled, and the stage strip shrinks. Today stays at 1 primary action and about 120 words (est.). All three are one tap from Today without entering the bar.

## Gate output (after the tester's 14:25 re-measure; full output in `ux-gate.txt`)

```
UX gate [sprint gate]: 219 checks, 22 over budget, 0 missing, stale or untrusted
```

**Exit 1.** The run is trusted, with no tester/analyst disagreements, and 22 rows are over budget.

What the re-measure changed against the 13:27 run:
- **The visitor's "Tailored resume made" is now 1 primary action** (it was 2), because the plain download also reaches the free try. Its 145 words are still over.
- **New row over: J1 (the visitor) max fields 8, against an exception of 7.** It is in the 04b visitor scope, so worth checking which step added a field.

**Rows over budget, by screen:**
- **Journeys:** J1 fields 8 (04b), J5 clicks 9, J6 clicks 5, J7 clicks 6, J10 clicks 4.
- **Visitor (04b):**
  - Jobs found: 130 words;
  - Listing opened, Tailor form and Tailoring review: main action below the fold;
  - Tailored resume made: 145 words.
- **Find jobs results, both rows (04b):** 121 words, main action below the fold.
- **Job page:** Reply view main action below the fold; Note tab 133 words.
- **Jobs:** Tailor panel main action below the fold.
- **Listing page:** 124 words.
- **People:** Recruiter results 136 words; Message written main action below the fold.
- **Profile (view):** main action below the fold.
- **Me > Email, Automatic:** 176 words.
