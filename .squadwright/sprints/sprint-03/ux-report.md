# UX report: Sprint 03

Generated from `ux-metrics.json` by `apps/web/e2e/journeys/report.py`, compared with Sprint 02. Measured by ux-test-engineer on the working tree (uncommitted Sprint 03 work included): web 4107 / API 5287, every secret blanked, database on the Windows machine through the relay (about 30 ms a query, so machine times are longer than Sprint 02's). Listings, AI, Gmail and the inbox are stand-ins; jobs and resumes are real. Desktop 1440x900 and phone 390x844. Companion: `flow-audit-recheck.md` in this folder.

## Journeys vs Sprint 02

| Journey | Clicks | Keys | Scrolls (phone) | Max fields in a step | Time to value (s) | Dead ends | Critical a11y | Clicks, whole journey | vs Sprint 02 (clicks / scrolls / fields / time) |
|---|---|---|---|---|---|---|---|---|---|
| 1. New visitor: jobs for a role, free try, tailored resume | 7 | 16 | 2 | 7 | 29.4 | 0 | 0 | 7 | = / = / = / +0.6 |
| 2. Account holder: Find jobs, tailor to a listing | 2 | 0 | 1 | 6 | 9.6 | 0 | 0 | 3 | -1 / = / -5 / -2.5 |
| 3. Account holder: prepare for an interview from a listing | 2 | 0 | 1 | 6 | 9.0 | 0 | 0 | 2 | = / = / = / +0.5 |
| 4. Account holder: My jobs, open a job, next-steps row | 2 | 0 | 0 | 5 | 8.5 | 0 | 0 | 8 | = / = / +2 / +0.1 |
| 5. Account holder: Network, find, save a recruiter, write | 8 | 25 | 4 | 8 | 30.7 | 0 | 0 | 8 | = / = / = / +0.2 |
| 6. Account holder: Profile, Fill from my resume | 4 | 0 | 0 | 1 | 15.2 | 0 | 0 | 4 | = / = / -1 / +0.6 |
| 7. Account holder: Profile, add an experience | 5 | 33 | 0 | 10 | 23.3 | 0 | 0 | 5 | = / -1 / = / = |
| 8. Account holder: Profile, add a project | 4 | 12 | 0 | 13 | 16.1 | 0 | 0 | 4 | -1 / -1 / = / -0.9 |
| 9. Account holder: email job, Prepare reply and open the job, reply with the resume to download | 3 | 0 | 0 | 7 | 9.8 | 0 | 0 | 3 | new in Sprint 03 |
| 10. Account holder: Find jobs, open the listing, Tailor, job page | 3 | 0 | 1 | 6 | 11.3 | 0 | 0 | 4 | new in Sprint 03 |
| 11. Account holder: Settings, Email, Connect and Automatic | 2 | 0 | 0 | 5 | 8.2 | 0 | 0 | 3 | new in Sprint 03 |

Time to value working (machine + 2 s per screen + 0.3 s per keystroke + 1 s per click):

- 1. New visitor: jobs for a role, free try, tailored resume: machine 1.6s + 2s x 8 screens + 0.3s x 16 keystrokes + 1s x 7 clicks = 29.4s
- 2. Account holder: Find jobs, tailor to a listing: machine 1.6s + 2s x 3 screens + 0.3s x 0 keystrokes + 1s x 2 clicks = 9.6s
- 3. Account holder: prepare for an interview from a listing: machine 1.0s + 2s x 3 screens + 0.3s x 0 keystrokes + 1s x 2 clicks = 9.0s
- 4. Account holder: My jobs, open a job, next-steps row: machine 0.5s + 2s x 3 screens + 0.3s x 0 keystrokes + 1s x 2 clicks = 8.5s
- 5. Account holder: Network, find, save a recruiter, write: machine 1.2s + 2s x 7 screens + 0.3s x 25 keystrokes + 1s x 8 clicks = 30.7s
- 6. Account holder: Profile, Fill from my resume: machine 1.2s + 2s x 5 screens + 0.3s x 0 keystrokes + 1s x 4 clicks = 15.2s
- 7. Account holder: Profile, add an experience: machine 0.4s + 2s x 4 screens + 0.3s x 33 keystrokes + 1s x 5 clicks = 23.3s
- 8. Account holder: Profile, add a project: machine 0.5s + 2s x 4 screens + 0.3s x 12 keystrokes + 1s x 4 clicks = 16.1s
- 9. Account holder: email job, Prepare reply and open the job, reply with the resume to download: machine 0.8s + 2s x 3 screens + 0.3s x 0 keystrokes + 1s x 3 clicks = 9.8s
- 10. Account holder: Find jobs, open the listing, Tailor, job page: machine 2.3s + 2s x 3 screens + 0.3s x 0 keystrokes + 1s x 3 clicks = 11.3s
- 11. Account holder: Settings, Email, Connect and Automatic: machine 0.2s + 2s x 3 screens + 0.3s x 0 keystrokes + 1s x 2 clicks = 8.2s

Journeys 2 and 4 were re-recorded for the new flows under the same names and ids; 9 and 10 are new. Journey 2 now stops at the proposed changes (first value, as in the baseline) and counts Create and preview in the whole journey.

## Steps per journey (desktop run)

**1. New visitor: jobs for a role, free try, tailored resume**: click: nav Find jobs > type 16: job title or skill > click: Show me jobs > click: Open the first listing > click: Tailor my resume to this job (starts the free try) > upload (counted as 1 click): resume file > click: Tailor my resume > click: Create and preview

**2. Account holder: Find jobs, tailor to a listing**: click: nav Find jobs > click: Tailor my resume to this job (one step) > click: Create and preview

**3. Account holder: prepare for an interview from a listing**: click: nav Find jobs > click: Prepare for the interview

**4. Account holder: My jobs, open a job, next-steps row**: click: nav My jobs > click: open the job > click: Apply on LinkedIn (opens the posting) > click: Yes, I applied > select: Status > click: Find recruiters (People block)

**5. Account holder: Network, find, save a recruiter, write**: click: nav Network > click: tab Find recruiters > type 8: company > type 17: role they hire for > click: Search > click: Save Dana Lee > click: tab Contacts > click: pick Dana Lee in the list > click: Cancel the Add someone form to see the contact > click: Write it

**6. Account holder: Profile, Fill from my resume**: click: Profile (menu or bottom bar) > click: tab Experience > click: Fill from my resume > click: Add what was found

**7. Account holder: Profile, add an experience**: click: Profile (menu or bottom bar) > click: tab Experience > click: Add experience > type 12: employer > type 17: job title > select: start month > type 4: start year > click: Save

**8. Account holder: Profile, add a project**: click: Profile (menu or bottom bar) > click: tab Projects > click: Add project > type 12: project name > click: Save

**9. Account holder: email job, Prepare reply and open the job, reply with the resume to download**: click: nav My jobs > click: tab From your email > click: Prepare reply & open the job

**10. Account holder: Find jobs, open the listing, Tailor, job page**: click: nav Find jobs > click: open the listing > click: Tailor my resume (one step) > click: Create and preview

**11. Account holder: Settings, Email, Connect and Automatic**: click: Settings (menu or bottom bar) > click: tab Email > click: sub-tab Automatic & morning email

## Screens vs Sprint 02

| Screen | Primary actions | Words above fold (phone) | Primary above fold (desktop / phone) |
|---|---|---|---|
| Start page | 2 (was 2) | 95 (was 95) | True / True (was True / True) |
| Find jobs (preview) | 2 (was 2) | 114 (was 114) | True / True (was True / True) |
| Jobs found (preview) | 3 (was 3) | 126 (was 126) | True / True (was True / True) |
| Listing opened (preview) | 4 (was 4) | 174 (was 174) | True / False (was True / False) |
| Tailor form (pre-filled) | 2 (was 2) | 201 (was 203) | True / True (was True / True) |
| Tailor form with the resume chosen | 2 (was 2) | 201 (was 203) | True / True (was True / True) |
| Tailoring review | 1 (was 2) | 145 (was 149) | True / False (was True / False) |
| Tailored resume made | 1 (was 2) | 142 (was 142) | True / True (was True / True) |
| Home (signed in) | 1 (was 1) | 121 (was 121) | True / True (was True / True) |
| Find jobs results (listing card with its buttons) | 2 (was 2) | 85 (was 115) | True / False (was True / False) |
| Find jobs results | 2 (was 2) | 86 (was 115) | True / False (was True / False) |
| Your preparation | 0 (was 1) | 147 (was 149) | True / True (was True / True) |
| My jobs (history) | 1 (was 1) | 116 (was 132) | True / True (was True / True) |
| My jobs with the Tailor panel open (observed, not counted) | 2 (was 2) | 233 (was 251) | True / True (was True / True) |
| Job page: Next steps row | 1 (was 2) | 71 (was 78) | True / True (was True / True) |
| Recruiters tab | 1 (was 1) | 117 (was 136) | True / True (was True / True) |
| Reply tab | 1 (was 2) | 150 (was 160) | True / False (was True / False) |
| Network (Contacts) | 1 (was 1) | 108 (was 108) | True / True (was True / True) |
| Find recruiters | 1 (was 1) | 71 (was 71) | True / True (was True / True) |
| Recruiter results | 1 (was 1) | 108 (was 108) | True / False (was True / False) |
| Contacts after saving (contact not selected; Add someone form open) | 1 (was 1) | 97 (was 97) | True / True (was True / True) |
| Contact open | 1 (was 1) | 77 (was 77) | True / False (was True / False) |
| Message written | 1 (was 1) | 131 (was 131) | False / False (was False / False) |
| Profile (view) | 1 (was 1) | 69 (was 169) | True / True (was True / True) |
| Experience tab, empty | 0 (was 0) | 67 (was 82) | True / True (was True / True) |
| Fill review (what the resume holds) | 1 (was 1) | 105 (was 167) | True / True (was True / True) |
| Fill done | 1 (was 1) | 98 (was 165) | True / True (was True / True) |
| Add job form | 1 (was 1) | 59 (was 75) | True / True (was True / True) |
| Add job form, filled | 1 (was 1) | 59 (was 75) | True / True (was True / False) |
| Experience list with the new job | 0 (was 0) | 50 (was 65) | True / True (was True / True) |
| Add project form | 1 (was 1) | 54 (was 70) | True / True (was True / True) |
| Add project form, filled | 1 (was 1) | 54 (was 70) | True / True (was True / False) |
| Projects list with the new project | 0 (was 0) | 44 (was 59) | True / True (was True / True) |

New or renamed screens this sprint:

| Screen | Primary actions | Words above fold (phone) | Primary above fold (desktop / phone) |
|---|---|---|---|
| Job page: Interview prep tab | 0 | 147 | True / True |
| Job emails (one new lead) | 1 | 119 | True / True |
| Job page, Reply view (reply, draft, resume to download) | 1 | 104 | True / True |
| Listing page | 1 | 118 | True / True |
| Job page with the proposed changes | 1 | 148 | True / False |
| Job page, tailored resume made | 1 | 124 | True / True |
| Settings | 0 | 85 | True / True |
| Settings > Email: Connect | 0 | 131 | True / True |
| Settings > Email: Automatic & morning email | 1 | 157 | True / True |

## The 29 targeted exception rows

A row passes when this run's value is within the budget (`ux-budgets.json`). "Gone" means the screen no longer exists after the redesign. "Not measured by me" rows come from the attention analyst's screens, which my journeys do not reach.

| Row | Metric | Exception max | Sprint 02 | Sprint 03 | Budget | Result |
|---|---|---|---|---|---|---|
| 2. Account holder: Find jobs, tailor to a listing | max_fields_in_step | 11 | 11 | 6 | 5 | over |
| 6. Account holder: Profile, Fill from my resume | clicks | 4 | 4 | 4 | 3 | over |
| 7. Account holder: Profile, add an experience | clicks | 5 | 5 | 5 | 3 | over |
| 8. Account holder: Profile, add a project | clicks | 5 | 5 | 4 | 3 | over |
| Tailor form (pre-filled) | primary_actions | 2 | 2 | 2 | 1 | over |
| Tailor form (pre-filled) | words_above_fold | 203 | 203 | 201 | 120 | over |
| Tailor form with the resume chosen | primary_actions | 2 | 2 | 2 | 1 | over |
| Tailor form with the resume chosen | words_above_fold | 203 | 203 | 201 | 120 | over |
| Tailoring review | primary_actions | 2 | 2 | 1 | 1 | PASS |
| Tailoring review | words_above_fold | 149 | 149 | 145 | 120 | over |
| Tailored resume made | primary_actions | 2 | 2 | 1 | 1 | PASS |
| Tailored resume made | words_above_fold | 142 | 142 | 142 | 120 | over |
| Home (signed in) | words_above_fold | 121 | 121 | 121 | 120 | over |
| Tailor form (pre-filled from a listing, account) | primary_actions | 2 | 2 | - | 1 | PASS (screen gone: one step) |
| Tailor form (pre-filled from a listing, account) | words_above_fold | 218 | 218 | - | 120 | PASS (screen gone: one step) |
| My jobs (history) | words_above_fold | 132 | 132 | 116 | 120 | PASS |
| My jobs with the Tailor panel open (observed, not counted) | primary_actions | 2 | 2 | 2 | 1 | over |
| My jobs with the Tailor panel open (observed, not counted) | words_above_fold | 251 | 251 | 233 | 120 | over |
| Job page: Next steps row | primary_actions | 2 | 2 | 1 | 1 | PASS |
| Recruiters tab | words_above_fold | 136 | 136 | 117 | 120 | PASS |
| Reply tab | primary_actions | 2 | 2 | 1 | 1 | PASS |
| Reply tab | words_above_fold | 160 | 160 | 150 | 120 | over |
| Message written | words_above_fold | 131 | 131 | 131 | 120 | over |
| Profile (view) | words_above_fold | 169 | 169 | 69 | 120 | PASS |
| Fill review (what the resume holds) | words_above_fold | 167 | 167 | 105 | 120 | PASS |
| Fill done | words_above_fold | 165 | 165 | 98 | 120 | PASS |
| Fill review, a changed entry (field by field) | words_above_fold | 126 | - | - | 120 | not measured |
| Job page: Interview prep tab | primary_actions | 2 | - | 0 | 1 | PASS |
| Job emails (one new lead) | primary_actions | 2 | - | 1 | 1 | PASS |

**13 of 29 targeted rows now pass.** See the table for the ones still over.

## Gate preview (budgets with the standing exceptions applied)

`ux-gate-preview.txt`: UX gate [baseline (informational)]: 203 checks, 16 over budget, 0 missing, stale or untrusted

Over budget after exceptions:

- 9. Account holder: email job, Prepare reply and open the job, reply with the resume to download: max_fields_in_step = 7 (budget 5)
- 10. Account holder: Find jobs, open the listing, Tailor, job page: max_fields_in_step = 6 (budget 5)
- Listing opened (preview): primary_action_above_fold = false (required)
- Tailoring review: primary_action_above_fold = false (required)
- Find jobs results (listing card with its buttons): primary_action_above_fold = false (required)
- Find jobs results: primary_action_above_fold = false (required)
- Job page: Interview prep tab: words_above_fold = 147 (budget 120)
- Reply tab: primary_action_above_fold = false (required)
- Recruiter results: primary_action_above_fold = false (required)
- Contact open: primary_action_above_fold = false (required)
- Message written: primary_action_above_fold = false (required)
- Job page with the proposed changes: words_above_fold = 148 (budget 120)
- Job page with the proposed changes: primary_action_above_fold = false (required)
- Job page, tailored resume made: words_above_fold = 124 (budget 120)
- Settings > Email: Connect: words_above_fold = 131 (budget 120)
- Settings > Email: Automatic & morning email: words_above_fold = 157 (budget 120)

## Problems still open, ranked by effort cost

| # | Problem | Effort it costs | Fix |
|---|---|---|---|
| 1 | Journey 6, **Fill from my resume**, is still 4 clicks (Profile, Experience tab, Fill from my resume, Add what was found); the story targeted 3. Words above the fold fell a lot (see the table). | 1 click | Open the Fill review from one "Fill from a resume" card on the Resume tab, or count the Profile click as part of the menu |
| 2 | Journey 7, **add an experience**, is unchanged: 5 clicks, 33 keystrokes, 10 fields visible for 4 needed (month select plus year field per date). The story left the date field out on purpose. | 1 click and 4 keystrokes per date | Single month-year field, or default the month (next sprint) |
| 3 | The job page after "Tailor my resume" (one step) carries many words above the fold on the phone ("Job page with the proposed changes", "Job page, tailored resume made", Interview prep tab) and on the phone the Create and preview button is below the fold on that screen. | A scroll on the phone | Keep the apply bar sticky at the bottom of the phone screen; fold the keyword match under a disclosure |
| 4 | Settings > Email, new sub-tabs: Connect and Automatic & morning email carry more than 120 words above the fold on the phone (the Automatic sub-tab is the longer). | Reading time | One-line explainers; keep each sub-tab to one card above the fold |
| 5 | Home in its "setting up" state (a new account, journey 6) is 1 word over 120; in the "today" state (journeys 3, 4, 5, 9) it is 87 to 96. The aggregate keeps the larger. "Message written" and the Tailor panel are unchanged. | Reading time | Trim one line from the setting-up card |
| 6 | Phone: Find jobs results still has the card's Tailor button below the fold. | A scroll | Card order on the phone: Tailor first |
| 7 | Journeys 9 and 10 show 7 and 6 fields in a step (budget 5): the job page counts the Reply block's collapsed fields and the status select. | Visual noise | Count only visible fields, or fold the reply details |

Improvements since the first Sprint 03 run: the email tab now has one filled button; My jobs (history) is under 120 words; Recruiters tab is under 120. Find jobs to a tailored job page is 2 clicks to the proposal and 3 with Create and preview, on 2 pages (was 6 clicks, 4 pages); an email job reaches its reply, draft state and resume download in 3 clicks and no scroll.
