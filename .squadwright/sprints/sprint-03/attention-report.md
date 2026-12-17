# Attention check: Sprint 03 (2026-12-16)

## How this was measured
- **Sources:** the screenshots (`shots/ux/`, `shots/ux/audit/`, `shots/after/`), `ux-metrics.json` (12:08) and `flow-audit-recheck.md`. I did not run the app.
- **Method:** the same as Sprint 02. Where the tester measured a screen, I keep the tester's counts. Where they did not, I counted the words visible at 390x844, marked "est.".
- **One override:** My jobs > From your email ("Job emails (one new lead)") is counted with **1** primary action, not the tester's 2.
  - The reason: `JobsList.tsx` changed after the measurement, so the header "Tailor a resume" is now an outline button.
  - This comes from the coordinator's note, not a screenshot. The metrics file predates the change.
  - That code change is also why the gate exits 2: the tester has to re-measure.
- **Not seen:** "Adjust" open. No screenshot exists (the build notes say none was taken), so I have not scored it.

## In one paragraph
Sprint 03 did what the rework promised: every job-page state I measured has **at most one filled button**.
- Find jobs to the job page with the proposed changes takes 2 clicks (it was 6).
- An email job reaches its reply, draft and resume download in 3 clicks with no scroll.
- The Sprint 02 profile cuts all landed:
  - a one-line header;
  - one exit per form;
  - a sticky Save;
  - Type defaults to Personal;
  - Delete is under "More";
  - one "Fill from a resume" card.

  Profile (view) dropped from 169 to 69 words.

The new noise is in two places:
- **The job page's Tailor tab.** It is set-up first and the work second. Before any proposal it asks three set-up questions: tailor from, length, extra experience. After the resume is made, the same tab stacks set-up, the editor, the preview, download, keyword match, wording changes and Propose again into one long column.
- **Settings > Email.** One 3,100 px phone page with five stacked cards and two filled Save buttons.

## Five-second test (first viewport, phone)

| Screen | What a person would say | Verdict |
| --- | --- | --- |
| Job page, untailored | "Tailor my resume" (filled). The Resume block below repeats the same button in outline. | Clear |
| Job page, from an email | "A draft is waiting in my Gmail. Download resume. Next: prepare for the interview." | Clear |
| Job page, Tailor tab | "Tailor from? How long? Where are the changes?" The proposals start below the fold. | Unclear |
| My jobs > From your email | "Prepare reply & open the job." Add and Not for me are quiet links. | Clear (after the outline change) |
| Settings > Email | "Gmail is connected." Nothing tells me what to do next, and the page goes on for 3.7 screens. | Unclear |
| Find jobs | "A search form, then a row of job kinds." Still no listing in the first screen. | Next step below the fold |

## Per screen, compared with Sprint 02

Primary actions / words at 390x844 / decisions. "t" = the tester's count; "a" = my count.

**Job page**

| Screen | Sprint 03 | Score | Sprint 02 | Reason |
| --- | --- | --- | --- | --- |
| Overview blocks (desktop) / next steps row (phone) | 1 / 71 t / 4 | Effortless | 2 / 78 / 5, Fine | One filled next step. Resume, People, Prep and Reply sit side by side on desktop. "Tailor my resume" appears twice (header filled, block outline). |
| Reply view (email job) | 1 / 104 t / 2 | Effortless | Reply tab 2 / 160, Demanding | Draft link and download in the first screen |
| Resume block, untailored | as next steps row | Effortless | - | A 13-word status line and the same button again |
| Adjust open | not seen | - | no path | Build notes: one filled Save, off until something changes; Cancel; Undo afterwards. Not scored without a screen. |
| Tailor tab, proposed changes | 1 / 148 t / 3 | Demanding | Tailoring review 2 / 149 / 4, Demanding | One primary action fewer, but the 3 set-up controls and a 30-word length hint push the changes and Create below the fold |
| Tailor tab, resume made | 1 / 124 t / 3 | Fine | Tailored resume made 2 / 142, Fine | One filled Download. On desktop the tab then runs about 1,900 px: set-up, editor, preview, keywords, wording and Propose again. |
| People | 1 / 114 t / 2 | Fine | Recruiters tab 1 / 136, Fine | Two outline buttons, then an empty "Named on this job" card. "Not recorded. Something went wrong" showed after a status change (stand-in, not verified). |
| Prep (made) | 0 / 142 t / 2 | Fine | 2 / 110 a, Demanding | Nothing competes. The 39-word "what this is" paragraph stays after the preparation exists. |
| Reply tab, job not from email | 1 / 147 t / 2 | Demanding | 2 / 160, Demanding | Write reply is still below the fold on the phone |

**My jobs, Settings, Find jobs**

| Screen | Sprint 03 | Score | Sprint 02 | Reason |
| --- | --- | --- | --- | --- |
| My jobs, History | 1 / 121 t / 3 | Fine | 1 / 132 / 3, Fine | "From your email" became a tab, leaving 2 header buttons. The 22-word "Analysis uses basic reading..." note still comes before the list. |
| My jobs, From your email | 1 / 119 t / 3 | Effortless | Job emails 2 / 115 / 5, Demanding | Header 296 px became 184 px. Check email is an outline button on the tab. Promotions moved to Settings. One filled button on the row. |
| Settings > Email | 2 / ~113 a (est.) / 5 | Demanding | - | Five stacked cards about 300 words of explanation and two filled Saves, neither in the first screen. Stacking cards down the page goes against the owner's "tabs or side by side" rule. |
| Find jobs + Kind of job | 2 / 86 t / 4 | Fine | 2 / 115 / 3, Fine | The 5-option switch adds a row ("Full time" and "Part time" wrap onto two lines; "Internship" is clipped). The first listing moves further down. Tailor is still below the fold. |
| Listing page | 1 / 123 t / 3 | Effortless | 1 / 74 a / 3, Effortless | Unchanged. Pay chip still runs past the card edge on the phone. |

**Profile and Home**

| Screen | Sprint 03 | Score | Sprint 02 | Reason |
| --- | --- | --- | --- | --- |
| Profile (view) | 1 / 69 t / 2 | Effortless | 1 / 169 / 3, Demanding | One-line intro, one button |
| Target role + Looking for | 1 / ~38 a (est.) / 1 | Effortless | 1 / 51 a / 2, Effortless | "Looking for" is one more fact; it also sets the Find jobs default. The shot predates the field, so the count comes from `ProfileEditor.tsx:795`. |
| Add / edit job form | 1 / 59 t / 4 | Fine (empty), Effortless (filled) | 1 / 75, Demanding | One exit, sticky Save, Delete under More. The month select + year field is still there. |
| Add project form | 1 / 54 t / 1 | Effortless | 1 / 70, Demanding | Type defaults to Personal, sticky Save. Journey 8 dropped from 5 to 4 clicks. |
| Fill review | 1 / 105 t / 2 | Fine | 1 / 167, Fine | The merged card helps, but in view mode the Base resume card (a 30-word formatting paragraph) still comes first |
| Fill done | 1 / 98 t / 1 | Fine | 1 / 165, Fine | Under budget |
| Home, needs you | 1 / 121 t / 2 | Effortless | same | Unchanged, and still 1 word over budget |
| Home, new account | 1 / about 60 a (desktop) / 1 | Effortless | 1 / 89 a, Effortless | Step 3 says "tailor to one of the jobs below", but no jobs are shown below on a new account |

Interruptions: 0 everywhere.

## Top 5 cuts, smallest first

| # | Cut | Attention saved (est.) | Effort | File(s) |
| --- | --- | --- | --- | --- |
| 1 | **Home: trim one line** (e.g. drop "Your applications" above the counters). On a new account, drop "or tailor to one of the jobs below" when none are shown. | Home 121 to under 120, so the expiring row passes. Removes a promise the page does not keep. | XS | `HomePage.tsx` |
| 2 | **Prep tab: hide the 39-word explainer once a preparation exists** (keep it for "not prepared yet") | 142 to about 105 words, so the over-budget row passes | XS | Interview prep block (`PositionDetail` / prep component) |
| 3 | **Job page Tailor tab, before proposing: fold "Tailor from", "Length" and "Experience added" under one "Settings: base resume, 1 page" line, closed by default.** The proposed changes and Create then sit directly under the tab. | 3 decisions become 0. About 60 words less. Create comes into the phone's first screen. Fixes 2 rows, words 148 and primary action below the fold. | S | `JobResume.tsx`, `TailoringPanel.tsx` |
| 4 | **Find jobs on the phone: collapse the filled search to one line** ("Backend Engineer · Chicago · 24 h · Change"). Make Kind of job a single select or a horizontally scrolling chip row. | The first listing and its Tailor button come into the fold. Fixes 2 rows: Find jobs results and the listing card, primary action below the fold. This cut has been open since the baseline. | S | `FindJobs.tsx` |
| 5 | **Settings > Email: two tabs or two columns**: "Connection" (Gmail, forwarding, Promotions) and "Automatic" (auto-prepare, morning email). One Save per tab. "What is kept" moves behind a link. | About 3.7 phone screens become about 1.5 per tab. Two filled Saves become one per view. Fixes both Settings: Email rows and the conflict with the owner's no-stacking rule. | S-M | Settings email component (`SettingsTabs.tsx`) |

Not in the 5:
- The Tailor tab after the resume is made should show the result first (preview + Download), with the set-up and wording history folded.
- My jobs' 22-word analysis note could become a tooltip.
- The listing page's pay chip overflows the card.

## What the Sprint 03 rework fixed, compared with Sprint 02's list

| Problem | Result |
| --- | --- |
| Competing job-page header (2 filled buttons, Analyze, Delete) | 1 filled button, Analyze and Delete quiet: **fixed** |
| Job emails: dead end after Add, 296 px header | **Fixed** (3 clicks to the reply; header 184 px) |
| Wrong back arrows | **Fixed** per `flow-audit-recheck.md` |
| Read-only tailoring review | Adjust built. **Not seen by me.** |
| Reply tab asks to paste an email it already holds | **Fixed** for email jobs |

## Gate output (full output in `ux-gate.txt`)

```
UX gate [sprint gate]: 193 checks, 17 over budget, 1 missing, stale or untrusted
  NOTE     Job emails (one new lead): primary_actions tester=2 analyst=1 (using analyst)
  MISSING  code changed after the measurement (apps/web/src/components/JobsList.tsx): re-test
```

**Exit 2.** `JobsList.tsx` changed after the tester measured, so the tester must re-measure the From your email tab. The 29 Sprint 02 exceptions still apply in this run (the gate expires them after sprint-03).

**16 rows the exceptions hide today will fail from Sprint 04:**
- J2 fields 6, and the clicks of J6 (4), J7 (5) and J8 (4);
- Tailor form (pre-filled) and Tailor form with the resume chosen: 2 primary actions and 201 words each;
- Tailoring review: 147 words;
- Tailored resume made: 142 words;
- Home: 121 words;
- My jobs (history): 121 words;
- the Tailor panel: 2 primary actions and 238 words;
- Reply tab: 147 words;
- Message written: 131 words.

Job emails' row passes with the outline change. Cuts 1 and 3 clear Home and part of the Tailor-tab rows (est.).
