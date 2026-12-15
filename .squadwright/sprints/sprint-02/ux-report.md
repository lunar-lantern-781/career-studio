# UX report: Sprint 02

Generated from `ux-metrics.json` by `apps/web/e2e/journeys/report.py`. Measured by ux-test-engineer on the working tree (uncommitted Sprint 02 work included), web 4107 / API 5287, every secret blanked, listings/AI/mail answered by stand-ins. Desktop 1440x900 and phone 390x844. Companion: `flow-audit.md` (the owner's back-arrow and flow audit).

## Gate preview

```
UX gate [sprint gate]: 196 checks, 58 over budget, 1 missing, stale or untrusted
```

Baseline gate was 52 over budget; this run is 58. No critical accessibility violations, no dead ends. The count rose because 3 new journeys and their new screens were measured; the journeys and screens that exist in both runs are compared below.

## Journeys vs baseline

| Journey | Clicks | Keys | Scrolls (phone) | Max fields in a step | Time to value (s) | Dead ends | Critical a11y | vs baseline (clicks / scrolls / fields / time) |
|---|---|---|---|---|---|---|---|---|
| 1. New visitor: jobs for a role, free try, tailored resume | 7 | 16 | 2 | 7 | 28.8 | 0 | 0 | = / -1 / = / +0.4 |
| 2. Account holder: Find jobs, tailor to a listing | 3 | 0 | 1 | 11 | 12.1 | 0 | 0 | = / -1 / +3 / +0.8 |
| 3. Account holder: prepare for an interview from a listing | 2 | 0 | 1 | 6 | 8.5 | 0 | 0 | = / = / = / +0.3 |
| 4. Account holder: My jobs, open a job, next-steps row | 2 | 0 | 0 | 3 | 8.4 | 0 | 0 | = / = / +2 / +0.1 |
| 5. Account holder: Network, find, save a recruiter, write | 8 | 25 | 4 | 8 | 30.5 | 0 | 0 | = / +1 / = / +0.2 |
| 6. Account holder: Profile, Fill from my resume | 4 | 0 | 0 | 2 | 14.6 | 0 | 0 | new in Sprint 02 |
| 7. Account holder: Profile, add an experience | 5 | 33 | 1 | 10 | 23.3 | 0 | 0 | new in Sprint 02 |
| 8. Account holder: Profile, add a project | 5 | 12 | 1 | 13 | 17.0 | 0 | 0 | new in Sprint 02 |

Time to value working (machine + 2 s per screen + 0.3 s per keystroke + 1 s per click):

- 1. New visitor: jobs for a role, free try, tailored resume: machine 1.0s + 2s x 8 screens + 0.3s x 16 keystrokes + 1s x 7 clicks = 28.8s
- 2. Account holder: Find jobs, tailor to a listing: machine 1.1s + 2s x 4 screens + 0.3s x 0 keystrokes + 1s x 3 clicks = 12.1s
- 3. Account holder: prepare for an interview from a listing: machine 0.5s + 2s x 3 screens + 0.3s x 0 keystrokes + 1s x 2 clicks = 8.5s
- 4. Account holder: My jobs, open a job, next-steps row: machine 0.4s + 2s x 3 screens + 0.3s x 0 keystrokes + 1s x 2 clicks = 8.4s
- 5. Account holder: Network, find, save a recruiter, write: machine 1.0s + 2s x 7 screens + 0.3s x 25 keystrokes + 1s x 8 clicks = 30.5s
- 6. Account holder: Profile, Fill from my resume: machine 0.6s + 2s x 5 screens + 0.3s x 0 keystrokes + 1s x 4 clicks = 14.6s
- 7. Account holder: Profile, add an experience: machine 0.4s + 2s x 4 screens + 0.3s x 33 keystrokes + 1s x 5 clicks = 23.3s
- 8. Account holder: Profile, add a project: machine 0.4s + 2s x 4 screens + 0.3s x 12 keystrokes + 1s x 5 clicks = 17.0s

Caveat on field counts: the counter counts every visible input and select in the main area, and My jobs shows one status select per history row behind the Tailor panel. J2 and J4 were re-run on an account with 3 saved jobs; the baseline account had fewer, so the J2/J4 field deltas are mostly that, not a regression in the form.

## Steps per journey (desktop run)

**1. New visitor: jobs for a role, free try, tailored resume**: click: nav Find jobs > type 16: job title or skill > click: Show me jobs > click: Open the first listing > click: Tailor my resume to this job (starts the free try) > upload (counted as 1 click): resume file > click: Tailor my resume > click: Create and preview

**2. Account holder: Find jobs, tailor to a listing**: click: nav Find jobs > click: Tailor my resume to this job > click: Tailor my resume

**3. Account holder: prepare for an interview from a listing**: click: nav Find jobs > click: Prepare for the interview

**4. Account holder: My jobs, open a job, next-steps row**: click: nav My jobs > click: open the job > click: Apply on LinkedIn (opens the posting) > click: Yes, I applied > select: Status > click: Find recruiters > click: Reply to the recruiter

**5. Account holder: Network, find, save a recruiter, write**: click: nav Network > click: tab Find recruiters > type 8: company > type 17: role they hire for > click: Search > click: Save Dana Lee > click: tab Contacts > click: pick Dana Lee in the list > click: Cancel the Add someone form to see the contact > click: Write it

**6. Account holder: Profile, Fill from my resume**: click: Profile (menu or bottom bar) > click: tab Experience > click: Fill from my resume > click: Add what was found

**7. Account holder: Profile, add an experience**: click: Profile (menu or bottom bar) > click: tab Experience > click: Add experience > type 12: employer > type 17: job title > select: start month > type 4: start year > click: Save

**8. Account holder: Profile, add a project**: click: Profile (menu or bottom bar) > click: tab Projects > click: Add project > type 12: project name > select: type > click: Save

## Screens vs baseline (screens present in both runs)

| Screen | Primary actions | Words above fold (phone) | Primary above fold (desktop / phone) |
|---|---|---|---|
| Start page | 2 (was 2) | 95 (was 124) | True / True (was True / True) |
| Find jobs (preview) | 2 (was 2) | 114 (was 144) | True / True (was True / True) |
| Jobs found (preview) | 3 (was 3) | 126 (was 129) | True / True (was True / True) |
| Listing opened (preview) | 4 (was 4) | 174 (was 174) | True / False (was True / False) |
| Tailor form (pre-filled) | 2 (was 2) | 203 (was 217) | True / True (was True / True) |
| Tailor form with the resume chosen | 2 (was 2) | 203 (was 217) | True / True (was False / False) |
| Tailoring review | 2 (was 3) | 149 (was 152) | True / False (was True / False) |
| Tailored resume made | 2 (was 3) | 142 (was 148) | True / True (was True / True) |
| Home (signed in) | 1 (was 3) | 121 (was 136) | True / True (was True / True) |
| Find jobs results (listing card with its buttons) | 2 (was 3) | 115 (was 123) | True / False (was True / False) |
| Tailor form (pre-filled from a listing, account) | 2 (was 2) | 218 (was 246) | True / True (was False / False) |
| Find jobs results | 2 (was 3) | 115 (was 123) | True / False (was True / False) |
| Your preparation | 1 (was 2) | 149 (was 152) | True / True (was True / True) |
| My jobs (history) | 1 (was 1) | 132 (was 116) | True / True (was True / True) |
| My jobs with the Tailor panel open (observed, not counted) | 2 (was 2) | 251 (was 235) | True / True (was True / True) |
| Job page: Next steps row | 2 (was 2) | 78 (was 78) | True / True (was True / True) |
| Recruiters tab | 1 (was 2) | 136 (was 151) | True / True (was True / True) |
| Reply tab | 2 (was 3) | 160 (was 160) | True / False (was True / False) |
| Network (Contacts) | 1 (was 1) | 108 (was 113) | True / True (was True / True) |
| Find recruiters | 1 (was 1) | 71 (was 97) | True / True (was True / True) |
| Recruiter results | 1 (was 1) | 108 (was 100) | True / False (was True / False) |
| Contacts after saving (contact not selected; Add someone form open) | 1 (was 1) | 97 (was 98) | True / True (was True / True) |
| Contact open | 1 (was 1) | 77 (was 89) | True / False (was True / True) |
| Message written | 1 (was 1) | 131 (was 131) | False / False (was False / False) |

New screens this sprint:

| Screen | Primary actions | Words above fold (phone) | Primary above fold (desktop / phone) |
|---|---|---|---|
| Profile (view) | 1 | 169 | True / True |
| Experience tab, empty | 0 | 82 | True / True |
| Fill review (what the resume holds) | 1 | 167 | True / True |
| Fill done | 1 | 165 | True / True |
| Add job form | 1 | 75 | True / True |
| Add job form, filled | 1 | 75 | True / False |
| Experience list with the new job | 0 | 65 | True / True |
| Add project form | 1 | 70 | True / True |
| Add project form, filled | 1 | 70 | True / False |
| Projects list with the new project | 0 | 59 | True / True |

## Problems, ranked by effort cost

| # | Problem | Effort it costs | Fix |
|---|---|---|---|
| 1 | Add a project: **Type** is required but not marked, so a person who types the name and presses Save is refused ("Choose the type of project") and must pick a type and press Save again. Seen at both viewports on the first run of journey 8. | 1 extra click and 1 failed-submit screen | Mark Type as required, or default it to Personal (the commonest); saves 1 click and the failure |
| 2 | Add an experience / project: the form shows 10 / 13 fields for 4 / 1 needed; on the phone the filled form's Save is below the fold (screens "Add job form, filled", "Add project form, filled"). | A scroll on the phone per entry | Keep Save in a sticky footer (as the Tailor review's apply bar already is), and keep optional fields behind the existing "Details" fold, including Month on the end date |
| 3 | Month is a select and year a text field per date (two controls, 5 keystrokes of effort for "03 / 2022"). | 1 click + 4 keystrokes per date | One month-year field (type `03/2022`), or default Month to January and ask only for the year |
| 4 | Fill from my resume works in 4 clicks with no typing (journey 6) but its review and done screens carry many words above the fold on the phone (see table) and the Add button's result ("Added ... Nothing was deleted.") is easy to miss. | Reading time | Shorten the review intro to one line; keep the count and the button above the fold |
| 5 | Network journey is unchanged from baseline: 8 clicks, 25 keystrokes, and the "Add someone" form stays open on top of a chosen contact. | 1 click | Close "Add someone" after the first save (carried over from the baseline report) |
| 6 | Home (signed in) now has one filled button (baseline: 3 primary actions) and fewer words; it is 1 word over the 120 budget. Improvement, not a problem. | none | none |
| 7 | Phone: Find jobs results and the Reply tab still have their primary action below the fold (carried over from baseline). | A scroll | Put "Tailor my resume" first in the card on the phone; move "Write reply" above the optional details |

The larger problems found this sprint (back arrows that go to a fixed parent, a 404 link on the job's Tailor tab, no way to undo an accepted point, Job emails placement and its oversized header) are in `flow-audit.md`, with the measured sizes and proposed fixes.
