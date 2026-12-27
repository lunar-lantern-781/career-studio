# UX report: Sprint 04b

Generated from `ux-metrics.json` by `apps/web/e2e/journeys/report.py`, compared with Sprint 04. Measured by ux-test-engineer on the uncommitted working tree of branch `tailoring` (Sprint 04b code as built): web 4116 / API 5296, database CareerStudio_E2E_ux4b on the Windows machine through the relay, every secret blanked. Listings, AI, Gmail, the inbox and (for the send flow) the send preview and the sender are stand-ins; jobs, resumes and accounts are real. Desktop 1440x900 and phone 390x844, light and dark. Companion: `shots/` (desktop, phone and `-dark` screenshots).

## Journeys vs Sprint 04

| Journey | Clicks | Keys | Scrolls (phone) | Max fields in a step | Time to value (s) | Dead ends | Critical a11y | Clicks, whole journey | vs Sprint 04 (clicks / scrolls / fields / time) |
|---|---|---|---|---|---|---|---|---|---|
| 1. New visitor: jobs for a role, free try, tailored resume | 7 | 16 | 0 | 6 | 29.5 | 0 | 0 | 7 | = / -2 / -2 / -3.5 |
| 2. Account holder: Find jobs, tailor to a listing | 3 | 0 | 0 | 6 | 10.9 | 0 | 0 | 4 | = / = / = / -0.9 |
| 3. Account holder: prepare for an interview from a listing | 3 | 0 | 0 | 6 | 11.2 | 0 | 0 | 3 | = / -1 / = / -0.3 |
| 4. Account holder: My jobs, open a job, next-steps row | 2 | 0 | 0 | 3 | 9.2 | 0 | 0 | 6 | = / = / -1 / -0.3 |
| 5. Account holder: Network, find, save a recruiter, write | 7 | 25 | 0 | 7 | 28.7 | 0 | 0 | 7 | -2 / -1 / -1 / -4.2 |
| 6. Account holder: Profile, Fill from my resume | 4 | 0 | 0 | 1 | 13.3 | 0 | 0 | 4 | -1 / = / = / -3 |
| 7. Account holder: Profile, add an experience | 5 | 33 | 0 | 10 | 24.4 | 0 | 0 | 5 | -1 / = / = / -0.5 |
| 8. Account holder: Profile, add a project | 5 | 12 | 0 | 13 | 17.8 | 0 | 0 | 5 | = / = / = / -0.4 |
| 9. Account holder: email job, Prepare reply and open the job, reply with the resume to download | 3 | 0 | 0 | 6 | 9.7 | 0 | 0 | 3 | = / = / = / -0.7 |
| 10. Account holder: Find jobs, open the listing, Tailor, job page | 4 | 0 | 0 | 6 | 13.2 | 0 | 0 | 5 | = / = / = / -1.6 |
| 11. Account holder: Me, Email settings, Connect and Automatic | 2 | 0 | 0 | 5 | 6.4 | 0 | 0 | 3 | -1 / = / = / -0.9 |
| 12. Account holder: Today, open the top item, mark it Applied | 2 | 0 | 0 | 3 | 11.1 | 0 | 0 | 2 | = / = / = / +1.3 |
| 13. Account holder: Today, quick actions (Check my email, Tailor a resume, Search jobs) | 1 | 0 | 0 | 0 | 6.7 | 0 | 0 | 3 | new in Sprint 04b |
| 14. Account holder: send a reply from the job page (sending on) | 4 | 0 | 0 | 5 | 13.4 | 0 | 0 | 4 | new in Sprint 04b |
| 14b. Account holder: reply with sending off, as shipped (copy the reply) | 3 | 0 | 0 | 6 | 10.0 | 0 | 0 | 3 | new in Sprint 04b |
| 15. Account holder: Jobs row, set the status and delete | 2 | 0 | 0 | 4 | 6.4 | 0 | 0 | 3 | new in Sprint 04b |
| 16. Account holder: the return prompt, Did you apply, Yes | 4 | 0 | 0 | 0 | 12.1 | 0 | 0 | 4 | new in Sprint 04b |
| 17. Account holder: Me, People | 2 | 0 | 0 | 0 | 8.2 | 0 | 0 | 2 | new in Sprint 04b |

Time to value working (machine + 2 s per screen + 0.3 s per keystroke + 1 s per click):

- 1. New visitor: jobs for a role, free try, tailored resume: machine 1.7s + 2s x 8 screens + 0.3s x 16 keystrokes + 1s x 7 clicks = 29.5s
- 2. Account holder: Find jobs, tailor to a listing: machine 1.9s + 2s x 3 screens + 0.3s x 0 keystrokes + 1s x 3 clicks = 10.9s
- 3. Account holder: prepare for an interview from a listing: machine 2.2s + 2s x 3 screens + 0.3s x 0 keystrokes + 1s x 3 clicks = 11.2s
- 4. Account holder: My jobs, open a job, next-steps row: machine 1.2s + 2s x 3 screens + 0.3s x 0 keystrokes + 1s x 2 clicks = 9.2s
- 5. Account holder: Network, find, save a recruiter, write: machine 2.2s + 2s x 6 screens + 0.3s x 25 keystrokes + 1s x 7 clicks = 28.7s
- 6. Account holder: Profile, Fill from my resume: machine 1.3s + 2s x 4 screens + 0.3s x 0 keystrokes + 1s x 4 clicks = 13.3s
- 7. Account holder: Profile, add an experience: machine 1.5s + 2s x 4 screens + 0.3s x 33 keystrokes + 1s x 5 clicks = 24.4s
- 8. Account holder: Profile, add a project: machine 1.2s + 2s x 4 screens + 0.3s x 12 keystrokes + 1s x 5 clicks = 17.8s
- 9. Account holder: email job, Prepare reply and open the job, reply with the resume to download: machine 0.7s + 2s x 3 screens + 0.3s x 0 keystrokes + 1s x 3 clicks = 9.7s
- 10. Account holder: Find jobs, open the listing, Tailor, job page: machine 3.2s + 2s x 3 screens + 0.3s x 0 keystrokes + 1s x 4 clicks = 13.2s
- 11. Account holder: Me, Email settings, Connect and Automatic: machine 0.4s + 2s x 2 screens + 0.3s x 0 keystrokes + 1s x 2 clicks = 6.4s
- 12. Account holder: Today, open the top item, mark it Applied: machine 3.1s + 2s x 3 screens + 0.3s x 0 keystrokes + 1s x 2 clicks = 11.1s
- 13. Account holder: Today, quick actions (Check my email, Tailor a resume, Search jobs): machine 1.7s + 2s x 2 screens + 0.3s x 0 keystrokes + 1s x 1 clicks = 6.7s
- 14. Account holder: send a reply from the job page (sending on): machine 1.4s + 2s x 4 screens + 0.3s x 0 keystrokes + 1s x 4 clicks = 13.4s
- 14b. Account holder: reply with sending off, as shipped (copy the reply): machine 1.0s + 2s x 3 screens + 0.3s x 0 keystrokes + 1s x 3 clicks = 10.0s
- 15. Account holder: Jobs row, set the status and delete: machine 0.4s + 2s x 2 screens + 0.3s x 0 keystrokes + 1s x 2 clicks = 6.4s
- 16. Account holder: the return prompt, Did you apply, Yes: machine 2.1s + 2s x 3 screens + 0.3s x 0 keystrokes + 1s x 4 clicks = 12.1s
- 17. Account holder: Me, People: machine 0.2s + 2s x 3 screens + 0.3s x 0 keystrokes + 1s x 2 clicks = 8.2s

Journeys 13 to 17 (and 14b, the same send journey with sending off) are new in Sprint 04b. Journeys 6 and 7 now run on an account that has saved a profile (see problem 12 in the findings).

## Steps per journey (desktop run)

**1. New visitor: jobs for a role, free try, tailored resume**: click: bar: Jobs > type 16: job title or skill > click: Show me jobs > click: Open the first listing > click: Tailor my resume to this job (starts the free try) > upload (counted as 1 click): resume file > click: Tailor my resume > click: Create and preview

**2. Account holder: Find jobs, tailor to a listing**: click: bar: Jobs > click: tab Search > click: Tailor my resume to this job (one step) > click: Create and preview

**3. Account holder: prepare for an interview from a listing**: click: bar: Jobs > click: tab Search > click: Prepare for the interview

**4. Account holder: My jobs, open a job, next-steps row**: click: bar: Jobs > click: open the job > click: stage track: Applied > click: tab People > click: Find recruiters > click: tab Note

**5. Account holder: Network, find, save a recruiter, write**: click: account menu > click: People > click: tab Find recruiters > type 8: company > type 17: role they hire for > click: Search > click: Save Dana Lee > click: tab Contacts > click: Write it

**6. Account holder: Profile, Fill from my resume**: click: account menu > click: Profile > click: Fill from my resume > click: Add what was found

**7. Account holder: Profile, add an experience**: click: account menu > click: Profile > click: Add an experience > type 12: employer > type 17: job title > select: start month > type 4: start year > click: Save

**8. Account holder: Profile, add a project**: click: account menu > click: Profile > click: tab Projects > click: Add project > type 12: project name > click: Save

**9. Account holder: email job, Prepare reply and open the job, reply with the resume to download**: click: bar: Jobs > click: tab From your email > click: Prepare reply & open the job

**10. Account holder: Find jobs, open the listing, Tailor, job page**: click: bar: Jobs > click: tab Search > click: open the listing > click: Tailor my resume (one step) > click: Create and preview

**11. Account holder: Me, Email settings, Connect and Automatic**: click: account menu > click: Email settings > click: sub-tab Automatic & morning email

**12. Account holder: Today, open the top item, mark it Applied**: click: Needs you: the job > click: stage track: Applied

**13. Account holder: Today, quick actions (Check my email, Tailor a resume, Search jobs)**: click: Check my email (in place) > click: Tailor a resume > click: Search jobs

**14. Account holder: send a reply from the job page (sending on)**: click: bar: Jobs > click: open the job > click: Send > click: confirm Send

**14b. Account holder: reply with sending off, as shipped (copy the reply)**: click: bar: Jobs > click: open the job > click: Copy reply

**15. Account holder: Jobs row, set the status and delete**: click: bar: Jobs > select: row status: Applied > click: Delete

**16. Account holder: the return prompt, Did you apply, Yes**: click: bar: Jobs > click: open the job > click: Apply on (opens the posting) > click: Yes, I applied

**17. Account holder: Me, People**: click: account menu > click: People

## Screens vs Sprint 04

| Screen | Primary actions | Words above fold (phone) | Primary above fold (desktop / phone) |
|---|---|---|---|
| Start page | 2 (was 2) | 92 (was 92) | True / True (was True / True) |
| Find jobs (preview) | 1 (was 2) | 113 (was 119) | True / True (was True / True) |
| Jobs found (preview) | 0 (was 3) | 105 (was 130) | True / True (was True / True) |
| Listing opened (preview) | 1 (was 4) | 113 (was 164) | True / True (was True / False) |
| Tailor form (pre-filled) | 1 (was 2) | 106 (was 189) | True / True (was False / False) |
| Tailor form with the resume chosen | 1 (was 2) | 106 (was 189) | True / True (was True / True) |
| Tailoring review | 1 (was 1) | 110 (was 128) | True / True (was True / False) |
| Tailored resume made | 1 (was 1) | 112 (was 145) | True / True (was True / True) |
| Home (signed in) | 1 (was 1) | 119 (was 117) | True / True (was True / True) |
| Find jobs results (listing card with its buttons) | 1 (was 2) | 118 (was 121) | True / True (was True / False) |
| Find jobs results | 1 (was 2) | 118 (was 121) | True / True (was True / False) |
| Your preparation | 1 (was 1) | 98 (was 102) | True / True (was True / True) |
| Job page: Interview prep tab | 1 (was 1) | 98 (was 102) | True / True (was True / True) |
| My jobs (history) | 1 (was 1) | 111 (was 118) | True / True (was True / True) |
| My jobs with the Tailor panel open (observed, not counted) | 1 (was 2) | 79 (was 235) | True / True (was True / False) |
| Job page: Next steps row | 1 (was 1) | 93 (was 110) | True / True (was True / True) |
| Recruiters tab | 1 (was 1) | 97 (was 100) | True / True (was True / True) |
| Note tab | 1 (was 1) | 115 (was 133) | True / True (was True / True) |
| Network (Contacts) | 0 (was 1) | 65 (was 85) | True / True (was True / True) |
| Find recruiters | 1 (was 1) | 64 (was 69) | True / True (was True / True) |
| Recruiter results | 1 (was 1) | 112 (was 136) | True / True (was True / True) |
| Contact open | 1 (was 1) | 99 (was 80) | True / True (was True / True) |
| Message written | 1 (was 1) | 96 (was 105) | True / True (was False / True) |
| Profile (view) | 1 (was 1) | 58 (was 56) | True / True (was True / False) |
| Fill review (what the resume holds) | 1 (was 1) | 125 (was 92) | True / True (was True / True) |
| Fill done | 1 (was 1) | 113 (was 85) | True / True (was True / True) |
| Add job form | 1 (was 1) | 55 (was 46) | True / True (was True / True) |
| Add job form, filled | 1 (was 1) | 55 (was 46) | True / True (was True / True) |
| Experience list with the new job | 1 (was 0) | 44 (was 37) | True / True (was True / True) |
| Add project form | 1 (was 1) | 45 (was 41) | True / True (was True / True) |
| Add project form, filled | 1 (was 1) | 45 (was 41) | True / True (was True / True) |
| Projects list with the new project | 1 (was 0) | 40 (was 31) | True / True (was True / True) |
| Job emails (one new lead) | 1 (was 1) | 104 (was 104) | True / True (was True / True) |
| Job page, Reply view (reply, draft, resume to download) | 1 (was 1) | 100 (was 118) | True / True (was True / False) |
| Reply tab | 1 (was 1) | 100 (was 118) | True / True (was True / True) |
| Listing page | 1 (was 1) | 111 (was 124) | True / True (was True / True) |
| Job page with the proposed changes | 1 (was 1) | 108 (was 129) | True / True (was True / True) |
| Job page, tailored resume made | 1 (was 1) | 110 (was 114) | True / True (was True / True) |
| Settings > Email: Connect | 0 (was 0) | 114 (was 124) | True / True (was True / True) |
| Settings > Email: Automatic & morning email | 1 (was 1) | 120 (was 176) | True / True (was True / True) |
| Today (the top item to its job page) | 1 (was 1) | 74 (was 71) | True / True (was True / True) |
| Job page (stage track and next step) | 1 (was 1) | 104 (was 107) | True / True (was True / True) |
| Job page, marked Applied | 1 (was 1) | 109 (was 112) | True / True (was True / True) |

New or renamed screens this sprint:

| Screen | Primary actions | Words above fold (phone) | Primary above fold (desktop / phone) |
|---|---|---|---|
| Today with its tool row | 1 | 87 | True / True |
| Today, mail checked in place | 1 | 96 | True / True |
| Tailor start (from Today) | 1 | 79 | True / True |
| Search jobs (from Today) | 1 | 118 | True / True |
| Reply tab, sending on | 1 | 103 | True / True |
| Send confirm | 1 | 102 | True / True |
| Reply sent | 1 | 90 | True / True |
| Reply tab, sending off | 1 | 98 | True / True |
| Reply copied, sending off | 1 | 102 | True / True |
| Jobs list, a row | 1 | 112 | True / True |
| Jobs list, row marked Applied | 1 | 112 | True / True |
| Jobs list, row deleted (Undo offered) | 1 | 102 | True / True |
| Job page, Apply on | 1 | 112 | True / True |
| Did you apply? (return prompt) | 1 | 89 | True / True |
| Today (start) | 1 | 86 | True / True |
| Account menu open | 1 | 0 | True / True |
| People (Me > People) | 0 | 65 | True / True |
| Me (the list) | 0 | 22 | True / True |

## The 22 gate rows from Sprint 04

Pass means the row is within the budget it was over in the Sprint 04 gate (for the fold rows: the main action is fully inside the first screen on desktop and on the phone). Fold rows cannot be excepted.

| # | Row | Metric | Budget | Sprint 04 | Last run | Now | Result | Story |
|---|---|---|---|---|---|---|---|---|
| 1 | 1. New visitor: jobs for a role, free try, tailored resume | max_fields_in_step | 7 | 8 | 6 | 6 | PASS | 4 (visitor) |
| 2 | 5. Account holder: Network, find, save a recruiter, write | clicks | 8 | 9 | 7 | 7 | PASS | 4 (People) |
| 3 | 6. Account holder: Profile, Fill from my resume | clicks | 4 | 5 | 4 | 4 | PASS | 4 |
| 4 | 7. Account holder: Profile, add an experience | clicks | 5 | 6 | 5 | 5 | PASS | 4 |
| 5 | 10. Account holder: Find jobs, open the listing, Tailor, job page | clicks | 3 | 4 | 4 | 4 | MISS | 3 (list and sheet) |
| 6 | Jobs found (preview) | words_above_fold | 126 | 130 | 105 | 105 | PASS | 3, 4 |
| 7 | Listing opened (preview) | main action above fold (desktop / phone) | both | yes / NO | yes / yes | yes / yes | PASS | 4 (visitor) |
| 8 | Tailor form (pre-filled) | main action above fold (desktop / phone) | both | NO / NO | yes / yes | yes / yes | PASS | 4 (visitor) |
| 9 | Tailoring review | main action above fold (desktop / phone) | both | yes / NO | yes / yes | yes / yes | PASS | 4 (visitor) |
| 10 | Tailored resume made | words_above_fold | 142 | 145 | 114 | 112 | PASS | 4 (visitor) |
| 11 | Find jobs results (listing card with its buttons) | words_above_fold | 120 | 121 | 121 | 118 | PASS | 3 (sheet) |
| 12 | Find jobs results (listing card with its buttons) | main action above fold (desktop / phone) | both | yes / NO | yes / NO | yes / yes | PASS | 3 (sheet) |
| 13 | Find jobs results | words_above_fold | 120 | 121 | 121 | 118 | PASS | 3 (sheet) |
| 14 | Find jobs results | main action above fold (desktop / phone) | both | yes / NO | yes / NO | yes / yes | PASS | 3 (sheet) |
| 15 | My jobs with the Tailor panel open (observed, not counted) | main action above fold (desktop / phone) | both | yes / NO | yes / NO | yes / yes | PASS | 3 (one list; panel gone) |
| 16 | Note tab | words_above_fold | 120 | 133 | 133 | 115 | PASS | 3 (tab copy) |
| 17 | Recruiter results | words_above_fold | 120 | 136 | 114 | 112 | PASS | 4 (People) |
| 18 | Message written | main action above fold (desktop / phone) | both | NO / yes | yes / yes | yes / yes | PASS | 4 (People) |
| 19 | Profile (view) | main action above fold (desktop / phone) | both | yes / NO | yes / NO | yes / yes | PASS | 4 (Me in full) |
| 20 | Job page, Reply view (reply, draft, resume to download) | main action above fold (desktop / phone) | both | yes / NO | yes / NO | yes / yes | PASS | 2 with 3 |
| 21 | Listing page | words_above_fold | 120 | 124 | 124 | 111 | PASS | 3 |
| 22 | Settings > Email: Automatic & morning email | words_above_fold | 157 | 176 | 114 | 120 | PASS | 4 (Email words cut) |

**21 of 22 rows pass; 1 miss.** Fold rows (the nine that cannot be excepted): 7 PASS, 8 PASS, 9 PASS, 12 PASS, 14 PASS, 15 PASS, 18 PASS, 19 PASS, 20 PASS


## Focus rows, per journey and viewport (light theme)

Main action above the fold means fully inside the first screen and not covered by anything (the phone's bottom bar counts).

| Screen | Journey | Viewport | Filled buttons | Main action above fold | Words above fold | Main action |
|---|---|---|---|---|---|---|
| Job page, Reply view (reply, draft, resume to download) | email-job | desktop | 1 | True | 177 | Download resume |
| Reply tab | email-job | desktop | 1 | True | 177 | Open the draft in Gmail (opens in a new  |
| Job page, Reply view (reply, draft, resume to download) | email-job | mobile | 1 | True | 100 | Download resume |
| Reply tab | email-job | mobile | 1 | True | 100 | Open the draft in Gmail (opens in a new  |
| Find jobs results | interview-prep | desktop | 1 | True | 222 | Prepare for the interview |
| Job page: Interview prep tab | interview-prep | desktop | 1 | True | 191 | Tailor my resume |
| Find jobs results | interview-prep | mobile | 1 | True | 118 | Prepare for the interview |
| Job page: Interview prep tab | interview-prep | mobile | 1 | True | 98 | Tailor my resume |
| Find jobs results | listing-tailor | desktop | 1 | True | 222 | Senior Backend Engineer |
| Listing page | listing-tailor | desktop | 1 | True | 175 | Tailor my resume |
| Job page with the proposed changes | listing-tailor | desktop | 1 | True | 165 | Create and preview |
| Job page, tailored resume made | listing-tailor | desktop | 1 | True | 188 | Apply on LinkedIn (opens in a new tab) |
| Find jobs results | listing-tailor | mobile | 1 | True | 118 | Senior Backend Engineer |
| Listing page | listing-tailor | mobile | 1 | True | 111 | Tailor my resume |
| Job page with the proposed changes | listing-tailor | mobile | 1 | True | 108 | Create and preview |
| Job page, tailored resume made | listing-tailor | mobile | 1 | True | 110 | Apply on LinkedIn (opens in a new tab) |
| Recruiters tab | my-jobs | desktop | 1 | True | 192 | Start interview prep |
| Recruiters tab | my-jobs | mobile | 1 | True | 97 | Start interview prep |
| Listing opened (preview) | new-visitor | desktop | 1 | True | 156 | Tailor my resume to this job |
| Tailor form (pre-filled) | new-visitor | desktop | 1 | True | 128 | (field) |
| Tailor form with the resume chosen | new-visitor | desktop | 1 | True | 128 | Tailor my resume |
| Tailoring review | new-visitor | desktop | 1 | True | 147 | Create and preview |
| Tailored resume made | new-visitor | desktop | 1 | True | 168 | Download Word |
| Listing opened (preview) | new-visitor | mobile | 1 | True | 113 | Tailor my resume to this job |
| Tailor form (pre-filled) | new-visitor | mobile | 1 | True | 106 | (field) |
| Tailor form with the resume chosen | new-visitor | mobile | 1 | True | 106 | Tailor my resume |
| Tailoring review | new-visitor | mobile | 1 | True | 110 | Create and preview |
| Tailored resume made | new-visitor | mobile | 1 | True | 112 | Download Word |
| Reply tab, sending off | send-reply-off | desktop | 1 | True | 192 | Copy reply |
| Reply tab, sending off | send-reply-off | mobile | 1 | True | 98 | Copy reply |
| Reply tab, sending on | send-reply-on | desktop | 1 | True | 178 | Send |
| Reply tab, sending on | send-reply-on | mobile | 1 | True | 103 | Send |
| Find jobs results (listing card with its buttons) | tailor-from-listing | desktop | 1 | True | 222 | Tailor my resume |
| Tailoring review | tailor-from-listing | desktop | 1 | True | 165 | Create and preview |
| Tailored resume made | tailor-from-listing | desktop | 1 | True | 188 | Apply on LinkedIn (opens in a new tab) |
| Find jobs results (listing card with its buttons) | tailor-from-listing | mobile | 1 | True | 118 | Tailor my resume |
| Tailoring review | tailor-from-listing | mobile | 1 | True | 108 | Create and preview |
| Tailored resume made | tailor-from-listing | mobile | 1 | True | 110 | Apply on LinkedIn (opens in a new tab) |

Dark theme: 36 journey runs (all journeys, desktop and phone); journeys with a failed step or a critical or serious axe violation: 0.


## Exception rows (all now expiring Sprint 05)

A row passes when this run's value is within the budget (`ux-budgets.json`), so its exception can be dropped. Rows marked not measured are screens that no longer exist or come from the attention analyst's screens, which my journeys do not reach.

| Row | Metric | Exception max | Sprint 02 | Sprint 03 | Budget | Result |
|---|---|---|---|---|---|---|
| 1. New visitor: jobs for a role, free try, tailored resume | clicks | 7 | 7 | 7 | 3 | over |
| 1. New visitor: jobs for a role, free try, tailored resume | scrolls | 2 | 2 | 0 | 1 | PASS |
| 1. New visitor: jobs for a role, free try, tailored resume | max_fields_in_step | 8 | 8 | 6 | 5 | over |
| 2. Account holder: Find jobs, tailor to a listing | max_fields_in_step | 11 | 6 | 6 | 5 | over |
| 3. Account holder: prepare for an interview from a listing | max_fields_in_step | 6 | 6 | 6 | 5 | over |
| 5. Account holder: Network, find, save a recruiter, write | clicks | 9 | 9 | 7 | 3 | over |
| 5. Account holder: Network, find, save a recruiter, write | scrolls | 4 | 1 | 0 | 1 | PASS |
| 5. Account holder: Network, find, save a recruiter, write | max_fields_in_step | 8 | 8 | 7 | 5 | over |
| 6. Account holder: Profile, Fill from my resume | clicks | 5 | 5 | 4 | 3 | over |
| 7. Account holder: Profile, add an experience | clicks | 6 | 6 | 5 | 3 | over |
| 7. Account holder: Profile, add an experience | max_fields_in_step | 10 | 10 | 10 | 5 | over |
| 8. Account holder: Profile, add a project | clicks | 5 | 5 | 5 | 3 | over |
| 8. Account holder: Profile, add a project | max_fields_in_step | 13 | 13 | 13 | 5 | over |
| Start page | primary_actions | 2 | 2 | 2 | 1 | over |
| Find jobs (preview) | primary_actions | 2 | 2 | 1 | 1 | PASS |
| Jobs found (preview) | primary_actions | 3 | 3 | 0 | 1 | PASS |
| Jobs found (preview) | words_above_fold | 130 | 130 | 105 | 120 | PASS |
| Listing opened (preview) | primary_actions | 4 | 4 | 1 | 1 | PASS |
| Listing opened (preview) | words_above_fold | 174 | 164 | 113 | 120 | PASS |
| Tailor form (pre-filled) | primary_actions | 2 | 2 | 1 | 1 | PASS |
| Tailor form (pre-filled) | words_above_fold | 203 | 189 | 106 | 120 | PASS |
| Tailor form with the resume chosen | primary_actions | 2 | 2 | 1 | 1 | PASS |
| Tailor form with the resume chosen | words_above_fold | 203 | 189 | 106 | 120 | PASS |
| Tailoring review | primary_actions | 2 | 1 | 1 | 1 | PASS |
| Tailoring review | words_above_fold | 149 | 128 | 110 | 120 | PASS |
| Tailored resume made | primary_actions | 2 | 1 | 1 | 1 | PASS |
| Tailored resume made | words_above_fold | 145 | 145 | 112 | 120 | PASS |
| Home (signed in) | words_above_fold | 121 | 117 | 119 | 120 | PASS |
| Find jobs results (listing card with its buttons) | primary_actions | 2 | 2 | 1 | 1 | PASS |
| Tailor form (pre-filled from a listing, account) | primary_actions | 2 | - | - | 1 | PASS (screen gone) |
| Tailor form (pre-filled from a listing, account) | words_above_fold | 218 | - | - | 120 | PASS (screen gone) |
| Find jobs results | primary_actions | 2 | 2 | 1 | 1 | PASS |
| Your preparation | words_above_fold | 149 | 102 | 98 | 120 | PASS |
| My jobs (history) | words_above_fold | 132 | 118 | 111 | 120 | PASS |
| My jobs with the Tailor panel open (observed, not counted) | primary_actions | 2 | 2 | 1 | 1 | PASS |
| My jobs with the Tailor panel open (observed, not counted) | words_above_fold | 251 | 235 | 79 | 120 | PASS |
| Job page: Next steps row | primary_actions | 2 | 1 | 1 | 1 | PASS |
| Recruiters tab | words_above_fold | 136 | 100 | 97 | 120 | PASS |
| Reply tab | primary_actions | 2 | 1 | 1 | 1 | PASS |
| Reply tab | words_above_fold | 160 | 118 | 100 | 120 | PASS |
| Message written | words_above_fold | 131 | 105 | 96 | 120 | PASS |
| Profile (view) | words_above_fold | 169 | 56 | 58 | 120 | PASS |
| Fill review (what the resume holds) | words_above_fold | 167 | 92 | 125 | 120 | over |
| Fill done | words_above_fold | 165 | 85 | 113 | 120 | PASS |
| Fill review, a changed entry (field by field) | words_above_fold | 126 | - | - | 120 | not measured |
| Job page: Interview prep tab | primary_actions | 2 | 1 | 1 | 1 | PASS |
| Job emails (one new lead) | primary_actions | 2 | 1 | 1 | 1 | PASS |
| 9. Account holder: email job, Prepare reply and open the job, reply with the resume to download | max_fields_in_step | 7 | 6 | 6 | 5 | over |
| 10. Account holder: Find jobs, open the listing, Tailor, job page | max_fields_in_step | 6 | 6 | 6 | 5 | over |
| Job page: Interview prep tab | words_above_fold | 147 | 102 | 98 | 120 | PASS |
| Job page with the proposed changes | words_above_fold | 148 | 129 | 108 | 120 | PASS |
| Job page, tailored resume made | words_above_fold | 124 | 114 | 110 | 120 | PASS |
| Settings > Email: Connect | words_above_fold | 131 | 124 | 114 | 120 | PASS |
| Settings > Email: Automatic & morning email | words_above_fold | 176 | 176 | 120 | 120 | PASS |
| 10. Account holder: Find jobs, open the listing, Tailor, job page | clicks | 4 | 4 | 4 | 3 | over |
| Find jobs results (listing card with its buttons) | words_above_fold | 121 | 121 | 118 | 120 | PASS |
| Find jobs results | words_above_fold | 121 | 121 | 118 | 120 | PASS |
| Note tab | words_above_fold | 133 | 133 | 115 | 120 | PASS |
| Recruiter results | words_above_fold | 136 | 136 | 112 | 120 | PASS |
| Listing page | words_above_fold | 124 | 124 | 111 | 120 | PASS |

**43 of 60 exception rows now pass the budget.**

## Gate preview (budgets with the standing exceptions applied)

`ux-gate-preview.txt`: UX gate [baseline (informational)]: 309 checks, 3 over budget, 0 missing, stale or untrusted

Over budget after exceptions:

- 14. Account holder: send a reply from the job page (sending on): clicks = 4 (budget 3)
- 14b. Account holder: reply with sending off, as shipped (copy the reply): max_fields_in_step = 6 (budget 5)
- 16. Account holder: the return prompt, Did you apply, Yes: clicks = 4 (budget 3)

## Final round: what was checked (phone 390x844 unless noted; raw in `.squadwright/tmp/ux4b/checks-final.json`)

| Check | Result |
|---|---|
| Reply tab, running, failed (with link), "Did you apply?", unconfirmed send | All inside the screen above the bottom bar (top 771) and not covered; unconfirmed send asks "Was it sent?" and offers no second Send. Pass. |
| Tab strips at 360, 390, 430, heights 844, 700, 844, 600, 844 | 87 frames each; the Profile strip stayed at 2 rows (96 px) with 0 changes at all three widths. No cut labels, no sideways scroll. Pass (was 4 flips in 4 changes). |
| Sort and filter label, sheet focus return | Label matched the controls; focus returned to the opener 3 of 3. Pass. |
| Desktop "My jobs (history)", 5 runs | Main action above the fold 5 of 5, no failures. |
| Visitor's last screen without the "made-up id" stand-in | Used the real-tailoring stand-in (keeps ids consistent): the preview shows the resume (Avery Example, Skills, Experience) and Download Word is in view, 105 words on the phone. The earlier "could not be shown" was the stand-in, not the app. The real AI path is not testable here (AI blanked on the test host); a real visitor-made resume was not produced. |
| Me opens | CLS 0.0001 desktop, 0 phone; no empty pane. The heading text changes Me to Profile once (desktop, about 250 ms) and drifts 8 px over 300 ms (animation). |
| Keyboard | Send is 3 Tab presses from the top; Escape closes the confirm and returns focus to Send; Enter after 700 ms sends once; the account menu passes. |
| Overflow sweep | No sideways overflow on any screen at either size. |

## Corrections suggested by the analyst
| # | Decision | Why |
|---|---|---|
| 1 | Accepted: removed the "tab Reply" press from journey 14 (14b already had no more than the same step; its press was the same line, now an assertion that Reply is selected). | Probed in the browser: from Today, Jobs, the email job's row, the page opens with Reply selected, desktop and phone, sending on and off. |
| 2 | Not accepted, kept the higher number: 14b stays at 6 fields. | `ux-budgets.json` has no rule that excludes fields inside a closed section (only "first field the user must fill" for the fold). Visible-only would be 4; it is recorded as `max_fields_visible_only` in the metrics for information only. |
| 3 | Accepted: `.btn-ink` counted as filled on every screen (also the "filled" helper used to find the main action). | The class is a filled button. Result: no screen changed its count except the ones below. |

## Problems still open, ranked by effort
| # | Problem | Evidence | Fix |
|---|---|---|---|
| 1 | Journey 10 clicks 4 (budget 3), row 5 | gate preview | Owner decision |
| 2 | Journeys 14 (4 clicks), 16 (4 clicks) and 14b (6 fields) over the default budgets, no exceptions | gate preview | Exceptions, or merge a step |
| 3 | Back from a listing resets the chosen sort | checks | Keep the sort in the address |
| 4 | Dark: selected tab pill has low contrast | pictures | Stronger selected state |
