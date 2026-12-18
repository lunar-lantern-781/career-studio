# UX report: Sprint 04

Generated from `ux-metrics.json` by `apps/web/e2e/journeys/report.py`, compared with Sprint 03. Measured by ux-test-engineer on the working tree (Sprint 04 code as built, review fixes included): web 4116 / API 5296, every secret blanked, database on the Windows machine through the relay (about 30 ms a query). Listings, AI, Gmail and the inbox are stand-ins; jobs and resumes are real. Desktop 1440x900 and phone 390x844. Companion: `shots/` (desktop, phone and `-dark` screenshots).

## Journeys vs Sprint 03

| Journey | Clicks | Keys | Scrolls (phone) | Max fields in a step | Time to value (s) | Dead ends | Critical a11y | Clicks, whole journey | vs Sprint 03 (clicks / scrolls / fields / time) |
|---|---|---|---|---|---|---|---|---|---|
| 1. New visitor: jobs for a role, free try, tailored resume | 7 | 16 | 2 | 8 | 33.0 | 0 | 0 | 7 | = / = / +1 / +3.6 |
| 2. Account holder: Find jobs, tailor to a listing | 3 | 0 | 0 | 6 | 11.8 | 0 | 0 | 4 | +1 / -1 / = / +2.2 |
| 3. Account holder: prepare for an interview from a listing | 3 | 0 | 1 | 6 | 11.5 | 0 | 0 | 3 | +1 / = / = / +2.5 |
| 4. Account holder: My jobs, open a job, next-steps row | 2 | 0 | 0 | 4 | 9.5 | 0 | 0 | 6 | = / = / -1 / +1 |
| 5. Account holder: Network, find, save a recruiter, write | 9 | 25 | 1 | 8 | 32.9 | 0 | 0 | 9 | +1 / -3 / = / +2.2 |
| 6. Account holder: Profile, Fill from my resume | 5 | 0 | 0 | 1 | 16.3 | 0 | 0 | 5 | +1 / = / = / +1.1 |
| 7. Account holder: Profile, add an experience | 6 | 33 | 0 | 10 | 24.9 | 0 | 0 | 6 | +1 / = / = / +1.6 |
| 8. Account holder: Profile, add a project | 5 | 12 | 0 | 13 | 18.2 | 0 | 0 | 5 | +1 / = / = / +2.1 |
| 9. Account holder: email job, Prepare reply and open the job, reply with the resume to download | 3 | 0 | 0 | 6 | 10.4 | 0 | 0 | 3 | = / = / -1 / +0.6 |
| 10. Account holder: Find jobs, open the listing, Tailor, job page | 4 | 0 | 0 | 6 | 14.8 | 0 | 0 | 5 | +1 / -1 / = / +3.5 |
| 11. Account holder: Me, Email settings, Connect and Automatic | 3 | 0 | 0 | 5 | 7.3 | 0 | 0 | 4 | +1 / = / = / -0.9 |
| 12. Account holder: Today, open the top item, mark it Applied | 2 | 0 | 0 | 3 | 9.8 | 0 | 0 | 2 | new in Sprint 03 |

Time to value working (machine + 2 s per screen + 0.3 s per keystroke + 1 s per click):

- 1. New visitor: jobs for a role, free try, tailored resume: machine 5.2s + 2s x 8 screens + 0.3s x 16 keystrokes + 1s x 7 clicks = 33.0s
- 2. Account holder: Find jobs, tailor to a listing: machine 2.8s + 2s x 3 screens + 0.3s x 0 keystrokes + 1s x 3 clicks = 11.8s
- 3. Account holder: prepare for an interview from a listing: machine 2.5s + 2s x 3 screens + 0.3s x 0 keystrokes + 1s x 3 clicks = 11.5s
- 4. Account holder: My jobs, open a job, next-steps row: machine 1.5s + 2s x 3 screens + 0.3s x 0 keystrokes + 1s x 2 clicks = 9.5s
- 5. Account holder: Network, find, save a recruiter, write: machine 2.4s + 2s x 7 screens + 0.3s x 25 keystrokes + 1s x 9 clicks = 32.9s
- 6. Account holder: Profile, Fill from my resume: machine 1.3s + 2s x 5 screens + 0.3s x 0 keystrokes + 1s x 5 clicks = 16.3s
- 7. Account holder: Profile, add an experience: machine 1.0s + 2s x 4 screens + 0.3s x 33 keystrokes + 1s x 6 clicks = 24.9s
- 8. Account holder: Profile, add a project: machine 1.6s + 2s x 4 screens + 0.3s x 12 keystrokes + 1s x 5 clicks = 18.2s
- 9. Account holder: email job, Prepare reply and open the job, reply with the resume to download: machine 1.4s + 2s x 3 screens + 0.3s x 0 keystrokes + 1s x 3 clicks = 10.4s
- 10. Account holder: Find jobs, open the listing, Tailor, job page: machine 4.8s + 2s x 3 screens + 0.3s x 0 keystrokes + 1s x 4 clicks = 14.8s
- 11. Account holder: Me, Email settings, Connect and Automatic: machine 0.3s + 2s x 2 screens + 0.3s x 0 keystrokes + 1s x 3 clicks = 7.3s
- 12. Account holder: Today, open the top item, mark it Applied: machine 1.8s + 2s x 3 screens + 0.3s x 0 keystrokes + 1s x 2 clicks = 9.8s

Journeys 2 and 4 were re-recorded for the new flows under the same names and ids; 9 and 10 are new. Journey 2 now stops at the proposed changes (first value, as in the baseline) and counts Create and preview in the whole journey.

## Steps per journey (desktop run)

**1. New visitor: jobs for a role, free try, tailored resume**: click: bar: Jobs > type 16: job title or skill > click: Show me jobs > click: Open the first listing > click: Tailor my resume to this job (starts the free try) > upload (counted as 1 click): resume file > click: Tailor my resume > click: Create and preview

**2. Account holder: Find jobs, tailor to a listing**: click: bar: Jobs > click: tab Search > click: Tailor my resume to this job (one step) > click: Create and preview

**3. Account holder: prepare for an interview from a listing**: click: bar: Jobs > click: tab Search > click: Prepare for the interview

**4. Account holder: My jobs, open a job, next-steps row**: click: bar: Jobs > click: open the job > click: stage track: Applied > click: tab People > click: Find recruiters > click: tab Note

**5. Account holder: Network, find, save a recruiter, write**: click: Me menu > click: People > click: tab Find recruiters > type 8: company > type 17: role they hire for > click: Search > click: Save Dana Lee > click: tab Contacts > click: pick Dana Lee in the list > click: Cancel the Add someone form to see the contact > click: Write it

**6. Account holder: Profile, Fill from my resume**: click: Me menu > click: Profile > click: tab Experience > click: Fill from my resume > click: Add what was found

**7. Account holder: Profile, add an experience**: click: Me menu > click: Profile > click: tab Experience > click: Add experience > type 12: employer > type 17: job title > select: start month > type 4: start year > click: Save

**8. Account holder: Profile, add a project**: click: Me menu > click: Profile > click: tab Projects > click: Add project > type 12: project name > click: Save

**9. Account holder: email job, Prepare reply and open the job, reply with the resume to download**: click: bar: Jobs > click: tab From your email > click: Prepare reply & open the job

**10. Account holder: Find jobs, open the listing, Tailor, job page**: click: bar: Jobs > click: tab Search > click: open the listing > click: Tailor my resume (one step) > click: Create and preview

**11. Account holder: Me, Email settings, Connect and Automatic**: click: Me menu > click: All of Me > click: Email > click: sub-tab Automatic & morning email

**12. Account holder: Today, open the top item, mark it Applied**: click: Needs you: the job > click: stage track: Applied

## Screens vs Sprint 03

| Screen | Primary actions | Words above fold (phone) | Primary above fold (desktop / phone) |
|---|---|---|---|
| Start page | 2 (was 2) | 92 (was 95) | True / True (was True / True) |
| Find jobs (preview) | 2 (was 2) | 119 (was 114) | True / True (was True / True) |
| Jobs found (preview) | 3 (was 3) | 130 (was 126) | True / True (was True / True) |
| Listing opened (preview) | 4 (was 4) | 164 (was 174) | True / False (was True / False) |
| Tailor form (pre-filled) | 2 (was 2) | 189 (was 201) | False / False (was True / True) |
| Tailor form with the resume chosen | 2 (was 2) | 189 (was 201) | True / True (was True / True) |
| Tailoring review | 1 (was 1) | 128 (was 145) | True / False (was True / False) |
| Tailored resume made | 1 (was 1) | 145 (was 142) | True / True (was True / True) |
| Home (signed in) | 1 (was 1) | 117 (was 121) | True / True (was True / True) |
| Find jobs results (listing card with its buttons) | 2 (was 2) | 121 (was 85) | True / False (was True / False) |
| Find jobs results | 2 (was 2) | 121 (was 86) | True / False (was True / False) |
| Your preparation | 1 (was 0) | 102 (was 147) | True / True (was True / True) |
| Job page: Interview prep tab | 1 (was 0) | 102 (was 147) | True / True (was True / True) |
| My jobs (history) | 1 (was 1) | 118 (was 116) | True / True (was True / True) |
| My jobs with the Tailor panel open (observed, not counted) | 2 (was 2) | 235 (was 233) | True / False (was True / True) |
| Job page: Next steps row | 1 (was 1) | 110 (was 71) | True / True (was True / True) |
| Recruiters tab | 1 (was 1) | 100 (was 117) | True / True (was True / True) |
| Network (Contacts) | 1 (was 1) | 85 (was 108) | True / True (was True / True) |
| Find recruiters | 1 (was 1) | 69 (was 71) | True / True (was True / True) |
| Recruiter results | 1 (was 1) | 136 (was 108) | True / True (was True / False) |
| Contacts after saving (contact not selected; Add someone form open) | 1 (was 1) | 72 (was 97) | True / True (was True / True) |
| Contact open | 1 (was 1) | 80 (was 77) | True / True (was True / False) |
| Message written | 1 (was 1) | 105 (was 131) | False / True (was False / False) |
| Profile (view) | 1 (was 1) | 56 (was 69) | True / False (was True / True) |
| Experience tab, empty | 0 (was 0) | 54 (was 67) | True / True (was True / True) |
| Fill review (what the resume holds) | 1 (was 1) | 92 (was 105) | True / True (was True / True) |
| Fill done | 1 (was 1) | 85 (was 98) | True / True (was True / True) |
| Add job form | 1 (was 1) | 46 (was 59) | True / True (was True / True) |
| Add job form, filled | 1 (was 1) | 46 (was 59) | True / True (was True / True) |
| Experience list with the new job | 0 (was 0) | 37 (was 50) | True / True (was True / True) |
| Add project form | 1 (was 1) | 41 (was 54) | True / True (was True / True) |
| Add project form, filled | 1 (was 1) | 41 (was 54) | True / True (was True / True) |
| Projects list with the new project | 0 (was 0) | 31 (was 44) | True / True (was True / True) |
| Job emails (one new lead) | 1 (was 1) | 104 (was 119) | True / True (was True / True) |
| Job page, Reply view (reply, draft, resume to download) | 1 (was 1) | 118 (was 104) | True / False (was True / True) |
| Reply tab | 1 (was 1) | 118 (was 150) | True / True (was True / False) |
| Listing page | 1 (was 1) | 124 (was 118) | True / True (was True / True) |
| Job page with the proposed changes | 1 (was 1) | 129 (was 148) | True / True (was True / False) |
| Job page, tailored resume made | 1 (was 1) | 114 (was 124) | True / True (was True / True) |
| Settings > Email: Connect | 0 (was 0) | 124 (was 131) | True / True (was True / True) |
| Settings > Email: Automatic & morning email | 1 (was 1) | 176 (was 157) | True / True (was True / True) |

New or renamed screens this sprint:

| Screen | Primary actions | Words above fold (phone) | Primary above fold (desktop / phone) |
|---|---|---|---|
| Note tab | 1 | 133 | True / True |
| Today (the top item to its job page) | 1 | 71 | True / True |
| Job page (stage track and next step) | 1 | 107 | True / True |
| Job page, marked Applied | 1 | 112 | True / True |

## Focus rows, per journey and viewport (light theme)

Main action above the fold means fully inside the first screen and not covered by anything (the phone's bottom bar counts).

| Screen | Journey | Viewport | Filled buttons | Main action above fold | Words above fold | Main action |
|---|---|---|---|---|---|---|
| Job page, Reply view (reply, draft, resume to download) | email-job | desktop | 1 | True | 203 | Download resume (Avery Example, tailored |
| Reply tab | email-job | desktop | 1 | True | 203 | Open the draft in Gmail (opens in a new  |
| Job page, Reply view (reply, draft, resume to download) | email-job | mobile | 1 | False | 118 | Download resume (Avery Example, tailored |
| Reply tab | email-job | mobile | 1 | True | 118 | Open the draft in Gmail (opens in a new  |
| Find jobs results | interview-prep | desktop | 2 | True | 285 | Prepare for the interview for Senior Bac |
| Job page: Interview prep tab | interview-prep | desktop | 1 | True | 195 | Tailor my resume |
| Find jobs results | interview-prep | mobile | 2 | False | 121 | Prepare for the interview for Senior Bac |
| Job page: Interview prep tab | interview-prep | mobile | 1 | True | 102 | Tailor my resume |
| Find jobs results | listing-tailor | desktop | 2 | True | 285 | Senior Backend Engineer |
| Listing page | listing-tailor | desktop | 1 | True | 189 | Tailor my resume |
| Job page with the proposed changes | listing-tailor | desktop | 1 | True | 186 | Create and preview |
| Job page, tailored resume made | listing-tailor | desktop | 1 | True | 193 | Apply on LinkedIn (opens in a new tab) |
| Find jobs results | listing-tailor | mobile | 2 | True | 121 | Senior Backend Engineer |
| Listing page | listing-tailor | mobile | 1 | True | 124 | Tailor my resume |
| Job page with the proposed changes | listing-tailor | mobile | 1 | True | 129 | Create and preview |
| Job page, tailored resume made | listing-tailor | mobile | 1 | True | 114 | Apply on LinkedIn (opens in a new tab) |
| Recruiters tab | my-jobs | desktop | 1 | True | 195 | Start interview prep |
| Recruiters tab | my-jobs | mobile | 1 | True | 100 | Start interview prep |
| Listing opened (preview) | new-visitor | desktop | 4 | True | 197 | Tailor my resume to this job |
| Tailor form (pre-filled) | new-visitor | desktop | 2 | False | 131 | (field) |
| Tailor form with the resume chosen | new-visitor | desktop | 2 | True | 235 | Tailor my resume |
| Tailoring review | new-visitor | desktop | 1 | True | 210 | Create and preview |
| Tailored resume made | new-visitor | desktop | 1 | True | 223 | Download Word |
| Listing opened (preview) | new-visitor | mobile | 4 | False | 164 | Tailor my resume to this job |
| Tailor form (pre-filled) | new-visitor | mobile | 2 | False | 189 | (field) |
| Tailor form with the resume chosen | new-visitor | mobile | 2 | True | 189 | Tailor my resume |
| Tailoring review | new-visitor | mobile | 1 | False | 112 | Create and preview |
| Tailored resume made | new-visitor | mobile | 1 | True | 145 | Download Word |
| Find jobs results (listing card with its buttons) | tailor-from-listing | desktop | 2 | True | 285 | Tailor my resume for Senior Backend Engi |
| Tailoring review | tailor-from-listing | desktop | 1 | True | 185 | Create and preview |
| Tailored resume made | tailor-from-listing | desktop | 1 | True | 192 | Apply on LinkedIn (opens in a new tab) |
| Find jobs results (listing card with its buttons) | tailor-from-listing | mobile | 2 | False | 121 | Tailor my resume for Senior Backend Engi |
| Tailoring review | tailor-from-listing | mobile | 1 | True | 128 | Create and preview |
| Tailored resume made | tailor-from-listing | mobile | 1 | True | 113 | Apply on LinkedIn (opens in a new tab) |

Dark theme: 24 journey runs (all journeys, desktop and phone); journeys with a failed step or a critical or serious axe violation: 0.


## Exception rows (all now expiring Sprint 05)

A row passes when this run's value is within the budget (`ux-budgets.json`), so its exception can be dropped. Rows marked not measured are screens that no longer exist or come from the attention analyst's screens, which my journeys do not reach.

| Row | Metric | Exception max | Sprint 02 | Sprint 03 | Budget | Result |
|---|---|---|---|---|---|---|
| 1. New visitor: jobs for a role, free try, tailored resume | clicks | 7 | 7 | 7 | 3 | over |
| 1. New visitor: jobs for a role, free try, tailored resume | scrolls | 2 | 2 | 2 | 1 | over |
| 1. New visitor: jobs for a role, free try, tailored resume | max_fields_in_step | 7 | 7 | 8 | 5 | over |
| 2. Account holder: Find jobs, tailor to a listing | max_fields_in_step | 11 | 6 | 6 | 5 | over |
| 3. Account holder: prepare for an interview from a listing | max_fields_in_step | 6 | 6 | 6 | 5 | over |
| 5. Account holder: Network, find, save a recruiter, write | clicks | 8 | 8 | 9 | 3 | over |
| 5. Account holder: Network, find, save a recruiter, write | scrolls | 4 | 4 | 1 | 1 | PASS |
| 5. Account holder: Network, find, save a recruiter, write | max_fields_in_step | 8 | 8 | 8 | 5 | over |
| 6. Account holder: Profile, Fill from my resume | clicks | 4 | 4 | 5 | 3 | over |
| 7. Account holder: Profile, add an experience | clicks | 5 | 5 | 6 | 3 | over |
| 7. Account holder: Profile, add an experience | max_fields_in_step | 10 | 10 | 10 | 5 | over |
| 8. Account holder: Profile, add a project | clicks | 5 | 4 | 5 | 3 | over |
| 8. Account holder: Profile, add a project | max_fields_in_step | 13 | 13 | 13 | 5 | over |
| Start page | primary_actions | 2 | 2 | 2 | 1 | over |
| Find jobs (preview) | primary_actions | 2 | 2 | 2 | 1 | over |
| Jobs found (preview) | primary_actions | 3 | 3 | 3 | 1 | over |
| Jobs found (preview) | words_above_fold | 126 | 126 | 130 | 120 | over |
| Listing opened (preview) | primary_actions | 4 | 4 | 4 | 1 | over |
| Listing opened (preview) | words_above_fold | 174 | 174 | 164 | 120 | over |
| Tailor form (pre-filled) | primary_actions | 2 | 2 | 2 | 1 | over |
| Tailor form (pre-filled) | words_above_fold | 203 | 201 | 189 | 120 | over |
| Tailor form with the resume chosen | primary_actions | 2 | 2 | 2 | 1 | over |
| Tailor form with the resume chosen | words_above_fold | 203 | 201 | 189 | 120 | over |
| Tailoring review | primary_actions | 2 | 1 | 1 | 1 | PASS |
| Tailoring review | words_above_fold | 149 | 145 | 128 | 120 | over |
| Tailored resume made | primary_actions | 2 | 1 | 1 | 1 | PASS |
| Tailored resume made | words_above_fold | 142 | 142 | 145 | 120 | over |
| Home (signed in) | words_above_fold | 121 | 121 | 117 | 120 | PASS |
| Find jobs results (listing card with its buttons) | primary_actions | 2 | 2 | 2 | 1 | over |
| Tailor form (pre-filled from a listing, account) | primary_actions | 2 | - | - | 1 | PASS (screen gone) |
| Tailor form (pre-filled from a listing, account) | words_above_fold | 218 | - | - | 120 | PASS (screen gone) |
| Find jobs results | primary_actions | 2 | 2 | 2 | 1 | over |
| Your preparation | words_above_fold | 149 | 147 | 102 | 120 | PASS |
| My jobs (history) | words_above_fold | 132 | 116 | 118 | 120 | PASS |
| My jobs with the Tailor panel open (observed, not counted) | primary_actions | 2 | 2 | 2 | 1 | over |
| My jobs with the Tailor panel open (observed, not counted) | words_above_fold | 251 | 233 | 235 | 120 | over |
| Job page: Next steps row | primary_actions | 2 | 1 | 1 | 1 | PASS |
| Recruiters tab | words_above_fold | 136 | 117 | 100 | 120 | PASS |
| Reply tab | primary_actions | 2 | 1 | 1 | 1 | PASS |
| Reply tab | words_above_fold | 160 | 150 | 118 | 120 | PASS |
| Message written | words_above_fold | 131 | 131 | 105 | 120 | PASS |
| Profile (view) | words_above_fold | 169 | 69 | 56 | 120 | PASS |
| Fill review (what the resume holds) | words_above_fold | 167 | 105 | 92 | 120 | PASS |
| Fill done | words_above_fold | 165 | 98 | 85 | 120 | PASS |
| Fill review, a changed entry (field by field) | words_above_fold | 126 | - | - | 120 | not measured |
| Job page: Interview prep tab | primary_actions | 2 | 0 | 1 | 1 | PASS |
| Job emails (one new lead) | primary_actions | 2 | 1 | 1 | 1 | PASS |
| 9. Account holder: email job, Prepare reply and open the job, reply with the resume to download | max_fields_in_step | 7 | 7 | 6 | 5 | over |
| 10. Account holder: Find jobs, open the listing, Tailor, job page | max_fields_in_step | 6 | 6 | 6 | 5 | over |
| Job page: Interview prep tab | words_above_fold | 147 | 147 | 102 | 120 | PASS |
| Job page with the proposed changes | words_above_fold | 148 | 148 | 129 | 120 | over |
| Job page, tailored resume made | words_above_fold | 124 | 124 | 114 | 120 | PASS |
| Settings > Email: Connect | words_above_fold | 131 | 131 | 124 | 120 | over |
| Settings > Email: Automatic & morning email | words_above_fold | 157 | 157 | 176 | 120 | over |

**20 of 54 exception rows now pass the budget.**

## Gate preview (budgets with the standing exceptions applied)

`ux-gate-preview.txt`: UX gate [baseline (informational)]: 219 checks, 22 over budget, 0 missing, stale or untrusted

Over budget after exceptions:

- 1. New visitor: jobs for a role, free try, tailored resume: max_fields_in_step = 8 (budget 7)
- 5. Account holder: Network, find, save a recruiter, write: clicks = 9 (budget 8)
- 6. Account holder: Profile, Fill from my resume: clicks = 5 (budget 4)
- 7. Account holder: Profile, add an experience: clicks = 6 (budget 5)
- 10. Account holder: Find jobs, open the listing, Tailor, job page: clicks = 4 (budget 3)
- Jobs found (preview): words_above_fold = 130 (budget 126)
- Listing opened (preview): primary_action_above_fold = false (required)
- Tailor form (pre-filled): primary_action_above_fold = false (required)
- Tailoring review: primary_action_above_fold = false (required)
- Tailored resume made: words_above_fold = 145 (budget 142)
- Find jobs results (listing card with its buttons): words_above_fold = 121 (budget 120)
- Find jobs results (listing card with its buttons): primary_action_above_fold = false (required)
- Find jobs results: words_above_fold = 121 (budget 120)
- Find jobs results: primary_action_above_fold = false (required)
- My jobs with the Tailor panel open (observed, not counted): primary_action_above_fold = false (required)
- Note tab: words_above_fold = 133 (budget 120)
- Recruiter results: words_above_fold = 136 (budget 120)
- Message written: primary_action_above_fold = false (required)
- Profile (view): primary_action_above_fold = false (required)
- Job page, Reply view (reply, draft, resume to download): primary_action_above_fold = false (required)
- Listing page: words_above_fold = 124 (budget 120)
- Settings > Email: Automatic & morning email: words_above_fold = 176 (budget 157)

## Problems, ranked by effort cost (screenshots in `shots/`)

| # | Problem | Evidence | Effort it costs | Fix |
|---|---|---|---|---|
| 1 | **Phone: the sticky "Create and preview" bar sits under the bottom bar.** On the proposed-changes screen only "2 of 2 selected" and half of "Propose again" show; the one filled button is covered. | `tailor-from-listing-mobile-3-tailoring-review.png`, `listing-tailor-mobile-3-job-page-with-the-proposed-changes.png`; fold check false at 390x844 (new check: the button must also not be covered) | The person must scroll to find the main action of the key flow | Lift the apply bar above the bar (bottom offset = bar height) |
| 2 | **Phone: Find jobs results still show no action above the fold.** The filter block ("Sort by", "Kind of job", source chips) sits above the first card, so Tailor / Prepare start under the bar. Cut 4 collapsed the search to one line but added the sort and kind rows. | `tailor-from-listing-mobile-2-find-jobs-results-listing-card-with-its-buttons-.png` | A scroll on every search | Put sort and kind behind the "Change" link, or show them after the first card |
| 3 | **After "Create and preview" the page shows two filled buttons** ("Apply on LinkedIn" in the next-step card and "Download Word" in the Resume tab); Sprint 03 had one. The card is meant to draw plain when the tab has its own filled button. | `listing-tailor-desktop-4-job-page-tailored-resume-made.png` (2 filled in the run; gate row `primary_actions`) | Choosing between two filled buttons | Draw the card's button plain while the Resume tab shows Download Word, or the reverse |
| 4 | **Clicks went up for Network and Profile journeys** because they now start from Me: Network 9 (was 8), Fill from my resume 5 (was 4), add an experience 6 (was 5), add a project 5 (was 4). Sprint 03 counted Profile as one click; it is two (Me, then the page). | journeys 5 to 8 | 1 click each | Keep a Profile link in the bar's Me menu top level on desktop (it is) and a "Profile" shortcut on Today; consider a Me menu on the phone's Me button |
| 5 | **Email settings are three clicks on desktop** (Me menu, All of Me, Email). The menu's "Job emails" goes to the My jobs tab, not to the Gmail settings. | journey 11 (4 clicks desktop, 3 phone) | 1 to 2 clicks | Add "Email settings" to the Me menu, or a link from the tab's "Gmail not connected" line |
| 6 | **Visitor preview is unchanged and fails on the phone:** Listing opened (4 filled buttons), Tailor form (pre-filled), and the visitor's Tailoring review have the main action below the fold or covered. | journey 1 | Scrolls in the first-minute path | Out of this sprint's stories; carry |
| 7 | **Words above the fold, phone, over 120:** Listing page (125), Note tab (133), Recruiter results (136), the Tailor panel (235), Settings > Email Automatic (176, was 157 in Sprint 03), Jobs found preview (130). | screens table | Reading time | Trim one explainer each; Settings > Email Automatic needs the most |
| 8 | **Profile (view) on the phone opens with the tab strip scrolled to Resume**, so the Experience tab is off screen; the page's own action (Fill from my resume) is in view. Reading the fold as "the Experience tab" is a measurement choice; the strip needs a swipe to reach the first tabs. | `profile-add-project-mobile-1-profile-view-.png` | A swipe | Scroll the strip to the active tab only when it is not the first |
| 9 | Message written (people pages) is still below the fold on desktop (long thread above the action). | network journey | A scroll | Sticky action |

What got better: Reply tab is one filled button, one tap above the fold and 118 words on the phone (was 150 and below the fold); Recruiters (People) is 100 words; Interview prep tab 102 words and one filled button; the next-step row has exactly one filled button; Home 117 words; My jobs 118 words; Profile view 56 words, Fill review 92, Fill done 85; Recruiter results and Contact open are above the fold on the phone. Dark theme: no failed step and no critical or serious axe violation in any of the 25 runs.
