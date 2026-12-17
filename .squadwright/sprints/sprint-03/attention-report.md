# Attention check: Sprint 03 (2026-12-16, refreshed after `5ef12b9`)

**Refresh (22:55 re-measure).** I re-scored the screens the last cuts touched:
- **From your email:** the header button is now outline. The tester now counts 1 primary action, so my override is gone.
- **Settings > Email:** split into Connect and Automatic sub-tabs. Each sub-tab now has at most one filled button, and it is visible without scrolling.
- **Interview prep:** the explainer is hidden once a preparation exists, so the first screen is the preparation itself.
- **Home:** lost a label. The "today" state is 87 to 96 words. The "setting up" state is still 121 and decides the row.

The other rows follow the tester's new values: My jobs 116, People 117, Reply 150, Listing 118. Their scores did not change.

## How this was measured
- **Sources:** the screenshots (`shots/ux/`, `shots/ux/audit/`, `shots/after/`), `ux-metrics.json` (12:08) and `flow-audit-recheck.md`. I did not run the app.
- **Method:** the same as Sprint 02. Where the tester measured a screen, I keep the tester's counts. Where they did not, I counted the words visible at 390x844, marked "est.".
- **Overrides:** none since the refresh. The From your email row is now measured at 1 primary action by the tester.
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
- **Settings > Email.** One 3,100 px phone page with five stacked cards and two filled Save buttons. Fixed in the refresh: now two sub-tabs, each with at most one filled Save.

## Five-second test (first viewport, phone)

| Screen | What a person would say | Verdict |
| --- | --- | --- |
| Job page, untailored | "Tailor my resume" (filled). The Resume block below repeats the same button in outline. | Clear |
| Job page, from an email | "A draft is waiting in my Gmail. Download resume. Next: prepare for the interview." | Clear |
| Job page, Tailor tab | "Tailor from? How long? Where are the changes?" The proposals start below the fold. | Unclear |
| My jobs > From your email | "Prepare reply & open the job." Add and Not for me are quiet links. | Clear (after the outline change) |
| Settings > Email, Connect | "Gmail is connected; I can turn on Promotions." Two intros (the Settings one and the email one) come before the card. | Clear, wordy |
| Settings > Email, Automatic | "Replies and the morning email are saved together. Save." One filled button, visible without scrolling. | Clear |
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
| People | 1 / 117 t / 2 | Fine | Recruiters tab 1 / 136, Fine | Two outline buttons, then an empty "Named on this job" card. "Not recorded. Something went wrong" showed after a status change (stand-in, not verified). |
| Prep (made) | 0 / 147 t / 2 | Effortless | 2 / 110 a, Demanding | The explainer is gone. The words over budget are now the preparation itself (the value), not instructions. I would accept this row as an exception. |
| Reply tab, job not from email | 1 / 150 t / 2 | Demanding | 2 / 160, Demanding | Write reply is still below the fold on the phone |

**My jobs, Settings, Find jobs**

| Screen | Sprint 03 | Score | Sprint 02 | Reason |
| --- | --- | --- | --- | --- |
| My jobs, History | 1 / 116 t / 3 | Fine | 1 / 132 / 3, Fine | "From your email" became a tab, leaving 2 header buttons. The 22-word "Analysis uses basic reading..." note still comes before the list. |
| My jobs, From your email | 1 / 119 t (re-measured) / 3 | Effortless | Job emails 2 / 115 / 5, Demanding | Header 296 px became 184 px. Check email is an outline button on the tab. Promotions moved to Settings. One filled button on the row. |
| Settings (Account) | 0 / 85 t / 2 | Fine | ~70 a (est.), Fine | Calm. The 27-word intro sends people elsewhere ("Appearance ... is under the Settings button"). |
| Settings > Email: Connect | 0 / 131 t / 2 | Fine | one long page: 2 / ~113 a / 5, Demanding | The tabs fixed the length and the two Saves. Over budget because two intros (27 + 33 words) come before the Connect card. |
| Settings > Email: Automatic & morning email | 1 / 157 t / 4 | Fine | (same page) | One filled Save, above the fold. The 45-word "Prepare replies automatically" explanation is the bulk. |
| Find jobs + Kind of job | 2 / 86 t / 4 | Fine | 2 / 115 / 3, Fine | The 5-option switch adds a row ("Full time" and "Part time" wrap onto two lines; "Internship" is clipped). The first listing moves further down. Tailor is still below the fold. |
| Listing page | 1 / 118 t / 3 | Effortless | 1 / 74 a / 3, Effortless | Unchanged. Pay chip still runs past the card edge on the phone. |

**Profile and Home**

| Screen | Sprint 03 | Score | Sprint 02 | Reason |
| --- | --- | --- | --- | --- |
| Profile (view) | 1 / 69 t / 2 | Effortless | 1 / 169 / 3, Demanding | One-line intro, one button |
| Target role + Looking for | 1 / ~38 a (est.) / 1 | Effortless | 1 / 51 a / 2, Effortless | "Looking for" is one more fact; it also sets the Find jobs default. The shot predates the field, so the count comes from `ProfileEditor.tsx:795`. |
| Add / edit job form | 1 / 59 t / 4 | Fine (empty), Effortless (filled) | 1 / 75, Demanding | One exit, sticky Save, Delete under More. The month select + year field is still there. |
| Add project form | 1 / 54 t / 1 | Effortless | 1 / 70, Demanding | Type defaults to Personal, sticky Save. Journey 8 dropped from 5 to 4 clicks. |
| Fill review | 1 / 105 t / 2 | Fine | 1 / 167, Fine | The merged card helps, but in view mode the Base resume card (a 30-word formatting paragraph) still comes first |
| Fill done | 1 / 98 t / 1 | Fine | 1 / 165, Fine | Under budget |
| Home (signed in) row | 1 / 121 t / 2 | Fine | 1 / 121, Effortless | Today state: 87-96 words (Effortless). Setting-up state: 121, because "Say what you do" is said 3 times (subtitle, card, step 1). |
| Home, new account | 1 / about 60 a (desktop) / 1 | Effortless | 1 / 89 a, Effortless | Step 3 says "tailor to one of the jobs below", but no jobs are shown below on a new account |

Interruptions: 0 everywhere.

## Top 5 cuts: status after `5ef12b9`

| # | Cut | Status |
| --- | --- | --- |
| 1 | Home: trim one line | **Partly done.** Today state 87-96 words. Setting-up state still 121: drop the subtitle's ": say what you do" (it repeats the card), which saves 4 words. XS, `HomePage.tsx`. |
| 2 | Prep: hide the explainer once prepared | **Done.** 147 words are now the preparation itself. Accept as an exception, or start the preparation collapsed to its headings (saves about 40 words, est.). |
| 3 | Tailor tab: fold set-up before proposing | **Open.** It still causes 3 of the over-budget rows (proposed changes: words and primary action below the fold; resume made: words). S, `JobResume.tsx`, `TailoringPanel.tsx`. |
| 4 | Find jobs, phone: collapse the filled search | **Open.** Causes 2 rows (Find jobs results: primary action below the fold). S, `FindJobs.tsx`. |
| 5 | Settings > Email: two tabs | **Done.** One filled Save, visible without scrolling. Left to do: drop the Settings intro on the Email tab and cut the email intro to one line ("Job emails from recruiters, found for you."). Both sub-tabs would then fall under 120 words (est.). XS, Settings email component. |

## What the Sprint 03 rework fixed, compared with Sprint 02's list

| Problem | Result |
| --- | --- |
| Competing job-page header (2 filled buttons, Analyze, Delete) | 1 filled button, Analyze and Delete quiet: **fixed** |
| Job emails: dead end after Add, 296 px header | **Fixed** (3 clicks to the reply; header 184 px) |
| Wrong back arrows | **Fixed** per `flow-audit-recheck.md` |
| Read-only tailoring review | Adjust built. **Not seen by me.** |
| Reply tab asks to paste an email it already holds | **Fixed** for email jobs |

## Gate output (re-run after the 22:55 re-measure; full output in `ux-gate.txt`)

```
UX gate [sprint gate]: 206 checks, 16 over budget, 0 missing, stale or untrusted
```

**Exit 1.** The run is trusted, with no disagreements and nothing stale, but 16 rows are over budget. The Sprint 02 exceptions still apply this sprint; none of the 16 rows below is covered by one, and none fails because one expired.

**Rows over budget, by screen:**
- **Journeys:** J9 fields 7, J10 fields 6.
- **Job page:**
  - proposed changes: 148 words, main action below the fold;
  - resume made: 124 words;
  - Interview prep: 147 words;
  - Reply tab: main action below the fold.
- **Settings > Email:** Connect 131 words, Automatic 157 words.
- **Find jobs:** both results rows have the main action below the fold.
- **Guest path:** Listing opened (preview) and Tailoring review have the main action below the fold.
- **Network:** Recruiter results, Contact open and Message written have the main action below the fold.

**From Sprint 04 the expiring exceptions stop covering 16 more rows:**
- J2 fields, and the clicks of J6, J7 and J8;
- both Tailor forms (primary actions and words);
- Tailoring review and Tailored resume made (words);
- Home (121 words);
- the Tailor panel (primary actions and words);
- Reply tab and Message written (words).

My jobs (history) is now 116 words and passes.
