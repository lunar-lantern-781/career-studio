# UX baseline: Career Studio (Onboard sprint)

Measured by `ux-test-engineer` against a private copy of the app (web 4120, API 5300, database `CareerStudio_UX`, every external key blanked, `JobInventory__Enabled=false`) at **1440x900 and 390x844**. All numbers below come from `.squadwright/baseline/ux-metrics.json` and the raw run files in `.squadwright/tmp/ux/raw/`; specs are in `.squadwright/baseline/journeys/`. This is a baseline: nothing was tuned, and it is expected to break budgets.

## What was stood in for (fictional data)

- Job listings (`/job-search*`, preview and full) and recruiter search results: fictional answers (Contoso Mutual, Fabrikam).
- AI steps: reading an uploaded resume, tailoring proposals, interview preparation: answered as the project's own e2e tests do. **Real AI time is therefore not in any `time_to_value_s`**; it is not verified with my tools.
- The account holder has a base resume set through the API (the AI reader that would make one is blanked); the guest uploads a fictional .docx.
- Posting pages (jobs.example) are not opened; saving a recruiter creates a fictional contact for the account and is answered with it.

## Counting choices (rules from `ux-budgets.json`, applied as follows)

- Clicks/taps: pointer activations; typing counts as keystrokes (text length); a file choice counts as 1 click. 
- Scrolls: counted on the phone, once whenever the next target was not fully visible before acting. Desktop scrolls are recorded in the JSON as `scrolls_desktop`.
- Primary actions: visible `.btn-primary` elements inside `main` (header, nav, footer excluded), worst of the two viewports.
- Primary action above the fold: the screen's main next action, or its first field when it is a form, fully visible at BOTH viewports. For **result screens** (preparation, written message) there is no action, so the result itself was used; the rule does not fit these, flagged to the Architect.
- Words above the fold: visible words in the first 390x844 viewport, including the header and bottom bar.
- Human time to value = machine time (measuring overhead removed) + 2 s per screen + 0.3 s per keystroke + 1 s per click; screens = those read up to and including the result. The shown working is per journey.
- Dead ends: a step that could not be completed in the stood-in environment. None occurred; one failure path (AI reader unavailable) is described under journey 1 and not counted.
- Accessibility: axe-core (WCAG 2.0/2.1 A and AA) run on every screen at both sizes; critical and serious counted.

## Summary

| Journey | Clicks (budget 3) | Keystrokes (60) | Scrolls, phone (1) | Max fields in a step (5) | Time to value, human (60s) | a11y critical | Dead ends |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1. New visitor: jobs for a role, free try, tailored resume | 7 **over** | 16 | 3 **over** | 7 **over** | 28.4 | 0 | 0 |
| 2. Account holder: Find jobs, tailor to a listing | 3 | 0 | 2 **over** | 8 **over** | 11.3 | 0 | 0 |
| 3. Account holder: prepare for an interview from a listing | 2 | 0 | 1 | 6 **over** | 8.2 | 0 | 0 |
| 4. Account holder: My jobs, open a job, next-steps row | 2 | 0 | 0 | 1 | 8.3 | 0 | 0 |
| 5. Account holder: Network, find, save a recruiter, write | 8 **over** | 25 | 3 **over** | 8 **over** | 30.3 | 0 | 0 |

Working for the human time: J1: machine 0.6s + 2s x 8 screens + 0.3s x 16 keystrokes + 1s x 7 clicks = 28.4s; J2: machine 0.3s + 2s x 4 screens + 0.3s x 0 keystrokes + 1s x 3 clicks = 11.3s; J3: machine 0.2s + 2s x 3 screens + 0.3s x 0 keystrokes + 1s x 2 clicks = 8.2s; J4: machine 0.3s + 2s x 3 screens + 0.3s x 0 keystrokes + 1s x 2 clicks = 8.3s; J5: machine 0.8s + 2s x 7 screens + 0.3s x 25 keystrokes + 1s x 8 clicks = 30.3s.

Screens measured: 24. Over the primary-actions budget: 17. Over the words budget: 17. Primary action not above the fold at both sizes: 9. Accessibility: **no critical or serious axe violation on any screen** (tags wcag2a, wcag2aa, wcag21a, wcag21aa).

## 1. New visitor: jobs for a role, free try, tailored resume

Steps (phone run; desktop identical): click: nav Find jobs -> type 16: job title or skill -> click: Show me jobs -> click: Open the first listing -> click: Tailor my resume to this job (starts the free try) -> upload (counted as 1 click): resume file -> click: Tailor my resume -> click: Create and preview.

| Measure | 1440x900 | 390x844 | Budget |
| --- | --- | --- | --- |
| Clicks to first value | 7 | 7 | 3 |
| Keystrokes | 16 | 16 | 60 |
| Scrolls | 1 | 3 | 1 |
| Machine time (s, stand-ins) | 0.5 | 0.6 | - |
| Clicks, whole run | 7 | 7 | - |
| Reached first value | True | True | yes |
| Critical / serious axe | 0 / 0 | 0 / 0 | 0 critical |

Human time to value: **28.4 s** (budget 60). machine 0.6s + 2s x 8 screens + 0.3s x 16 keystrokes + 1s x 7 clicks = 28.4s.

Screens (worst of the two sizes; words at 390x844):

| Screen | Filled buttons | Main action above the fold, desktop | phone | Words above the fold |
| --- | --- | --- | --- | --- |
| Start page | 2 **over** | True | True | 124 **over** |
| Find jobs (preview) | 2 **over** | True | True | 144 **over** |
| Jobs found (preview) | 3 **over** | True | True | 129 **over** |
| Listing opened (preview) | 4 **over** | True | False | 174 **over** |
| Tailor form (pre-filled) | 2 **over** | True | True | 217 **over** |
| Tailor form with the resume chosen | 2 **over** | False | False | 217 **over** |
| Tailoring review | 3 **over** | True | False | 152 **over** |
| Tailored resume made | 3 **over** | True | True | 148 **over** |

Problems, by the effort they cost the user, with a fix:

| # | Problem | Evidence | Fix and what it saves |
| --- | --- | --- | --- |
| 1 | A listing leads into 'My jobs', a page built for something else | 'Tailor my resume to this job' (inside the opened preview listing) lands on the My jobs page: an empty 'Jobs you have added' card takes the left half, the page header repeats a filled 'Tailor a resume' button, and the form (title, client, description, resume file, Options) is beside it. Two filled buttons and about 215 words above the fold on the phone. See `new-visitor-desktop-5-tailor-form-pre-filled-.png`. | Show only the form for a visitor with no history (no empty history card, no duplicate header button): fewer words, 1 filled button. |
| 2 | The one thing the visitor still has to supply, the resume file, is the last field and the submit is below the fold | Title, client and description arrive filled (no typing: 16 keystrokes in the whole journey, all in the role search). The visitor must read past a 270-character description to reach 'Your resume'; 'Tailor my resume' is below the fold at both sizes. | Put 'Your resume' first (or beside the title), collapse the description to 3 lines with 'Edit', and make the submit a sticky bar. |
| 3 | Seven clicks to a tailored resume, each on a different screen | Find jobs, Show me jobs, Open the listing, Tailor my resume to this job, choose the file, Tailor my resume, Create and preview. 'Open' is needed before the tailor button exists (the preview rows have none). | Put 'Tailor my resume to this job' on each previewed row, as the account view does: saves 1 click and 1 screen. Let 'Tailor my resume' on the review go straight to the file when nothing needs a yes: saves 1 click. |
| 4 | On a phone the opened listing's own buttons are below the fold | After 'Open' the listing expands under the search box; 'Tailor my resume to this job' needs a scroll (3 scrolls on the phone in total: here, on the form's submit, and on the review's 'Create and preview'). | Scroll the opened listing to the top of the screen; keep the review's main button sticky. |
| 5 | Start page and preview screens are over the word budget on a phone | 124 and 144 words above the fold (budget 120) with two filled buttons ('Tailor a resume' plus 'Create an account' / 'Show me jobs' plus 'Prepare me'). | Trim the two-line sub-headings; keep one filled button per screen. |
| 6 | If the AI reader cannot read the file, a guest is left with no way forward (observed in an unstubbed run, not counted) | With the AI key blanked, the job saved and the page said: 'The resume you chose when adding this job could not be used. Upload it again here, or use your base resume.' A guest has no base resume, and the 'My base resume' radio is useless to them. Screenshot: shots/new-visitor-desktop-resume-reader-unavailable.png | For a guest, drop 'or use your base resume' and say what to do next (try another file, or create an account); keep the form values. |

Screenshots (phone): `new-visitor-mobile-1-start-page.png`, `new-visitor-mobile-2-find-jobs-preview-.png`, `new-visitor-mobile-3-jobs-found-preview-.png`, `new-visitor-mobile-4-listing-opened-preview-.png`, `new-visitor-mobile-5-tailor-form-pre-filled-.png`, `new-visitor-mobile-6-tailor-form-with-the-resume-chosen.png`, `new-visitor-mobile-7-tailoring-review.png`, `new-visitor-mobile-8-tailored-resume-made.png`. Desktop: same names with `-desktop-`.

## 2. Account holder: Find jobs, tailor to a listing

Steps (phone run; desktop identical): click: nav Find jobs -> click: Tailor my resume to this job -> click: Tailor my resume.

| Measure | 1440x900 | 390x844 | Budget |
| --- | --- | --- | --- |
| Clicks to first value | 3 | 3 | 3 |
| Keystrokes | 0 | 0 | 60 |
| Scrolls | 1 | 2 | 1 |
| Machine time (s, stand-ins) | 0.3 | 0.3 | - |
| Clicks, whole run | 3 | 3 | - |
| Reached first value | True | True | yes |
| Critical / serious axe | 0 / 0 | 0 / 0 | 0 critical |

Human time to value: **11.3 s** (budget 60). machine 0.3s + 2s x 4 screens + 0.3s x 0 keystrokes + 1s x 3 clicks = 11.3s.

Screens (worst of the two sizes; words at 390x844):

| Screen | Filled buttons | Main action above the fold, desktop | phone | Words above the fold |
| --- | --- | --- | --- | --- |
| Home (signed in) | 3 **over** | True | True | 136 **over** |
| Find jobs results (listing card with its buttons) | 3 **over** | True | False | 123 **over** |
| Tailor form (pre-filled from a listing, account) | 2 **over** | False | False | 246 **over** |
| Tailoring review | 3 **over** | True | False | 152 **over** |

Problems, by the effort they cost the user, with a fix:

| # | Problem | Evidence | Fix and what it saves |
| --- | --- | --- | --- |
| 1 | The listing's 'Tailor my resume' hands over to a form that must be confirmed | The form arrives filled (title, client, description) with a notice 'Check the title, client and description, then choose how to tailor'; the user presses 'Tailor my resume' a second time. This costs a click, a screen and 8 fields to read. | From a listing, run the tailoring straight away (the job is already known), with 'Edit job first' as the secondary link: saves 1 click, 1 screen and 8 fields. |
| 2 | Pre-filled form: submit below the fold at both sizes | 'Tailor my resume' is below the fold at 1440x900 as well as 390x844: the notice, three fields, the resume choice and Options sit above it. | Same fix as above; otherwise put the submit button in a sticky bar. |
| 3 | Review has to be scrolled to on a phone, and has a competing primary | After tailoring, the job page opens on the Tailor tab with 'Resume for this job' first and the review below it; the page's filled 'Analyse against my profile' button competes with 'Create and preview'. | Open the tab on the review when changes are waiting and scroll it into view; make 'Analyse against my profile' a quiet button once a tailoring exists. |
| 4 | The phone's results list starts below the fold | On Find jobs the pre-filled search form fills the first screen at 390x844; the first listing and its buttons are below it (one scroll). | Collapse the pre-filled search into a one-line summary with 'Change' on a phone. |
| 5 | Reading the job description first is optional and costs one click | Not counted: the card shows 'Tailor my resume', 'Prepare for the interview' and 'Apply' without opening it. | None. |

Screenshots (phone): `tailor-from-listing-mobile-1-home-signed-in-.png`, `tailor-from-listing-mobile-2-find-jobs-results-listing-card-with-its-buttons-.png`, `tailor-from-listing-mobile-3-tailor-form-pre-filled-from-a-listing-account-.png`, `tailor-from-listing-mobile-4-tailoring-review.png`. Desktop: same names with `-desktop-`.

## 3. Account holder: prepare for an interview from a listing

Steps (phone run; desktop identical): click: nav Find jobs -> click: Prepare for the interview.

| Measure | 1440x900 | 390x844 | Budget |
| --- | --- | --- | --- |
| Clicks to first value | 2 | 2 | 3 |
| Keystrokes | 0 | 0 | 60 |
| Scrolls | 0 | 1 | 1 |
| Machine time (s, stand-ins) | 0.2 | 0.2 | - |
| Clicks, whole run | 2 | 2 | - |
| Reached first value | True | True | yes |
| Critical / serious axe | 0 / 0 | 0 / 0 | 0 critical |

Human time to value: **8.2 s** (budget 60). machine 0.2s + 2s x 3 screens + 0.3s x 0 keystrokes + 1s x 2 clicks = 8.2s.

Screens (worst of the two sizes; words at 390x844):

| Screen | Filled buttons | Main action above the fold, desktop | phone | Words above the fold |
| --- | --- | --- | --- | --- |
| Home (signed in) | 3 **over** | True | True | 136 **over** |
| Find jobs results | 3 **over** | True | False | 123 **over** |
| Your preparation | 2 **over** | True | True | 152 **over** |

Problems, by the effort they cost the user, with a fix:

| # | Problem | Evidence | Fix and what it saves |
| --- | --- | --- | --- |
| 1 | Shortest journey of the five | Find jobs, then 'Prepare for the interview': the preparation is made on arrival and shown. 'Your preparation' is reached with no typing and no form. | None for the path. The AI time (real preparation takes many seconds) is stood in here and is not in the measured time. |
| 2 | Preparation screen: 2 filled actions, page header 'Analyse against my profile' | The Interview prep tab opens under the same header as the tailoring page. | Hide 'Analyse against my profile' on the Interview prep tab or make it quiet. |
| 3 | On a phone the listing's 'Prepare for the interview' button is below the fold on the results screen | The pre-filled search form takes the first screen (one scroll). | As in journey 2: collapse the search on a phone. |

Screenshots (phone): `interview-prep-mobile-1-home-signed-in-.png`, `interview-prep-mobile-2-find-jobs-results.png`, `interview-prep-mobile-3-your-preparation.png`. Desktop: same names with `-desktop-`.

## 4. Account holder: My jobs, open a job, next-steps row

Steps (phone run; desktop identical): click: nav My jobs -> click: open the job -> click: Apply on LinkedIn (opens the posting) -> click: Yes, I applied -> select: Status -> click: Find recruiters -> click: Reply to the recruiter.

| Measure | 1440x900 | 390x844 | Budget |
| --- | --- | --- | --- |
| Clicks to first value | 2 | 2 | 3 |
| Keystrokes | 0 | 0 | 60 |
| Scrolls | 0 | 0 | 1 |
| Machine time (s, stand-ins) | 0.3 | 0.3 | - |
| Clicks, whole run (includes every next-steps action) | 7 | 7 | - |
| Reached first value | True | True | yes |
| Critical / serious axe | 0 / 0 | 0 / 0 | 0 critical |

Human time to value: **8.3 s** (budget 60). machine 0.3s + 2s x 3 screens + 0.3s x 0 keystrokes + 1s x 2 clicks = 8.3s.

Screens (worst of the two sizes; words at 390x844):

| Screen | Filled buttons | Main action above the fold, desktop | phone | Words above the fold |
| --- | --- | --- | --- | --- |
| Home (signed in) | 3 **over** | True | True | 136 **over** |
| My jobs (history) | 1 | True | True | 116 |
| My jobs with the Tailor panel open (observed, not counted) | 2 **over** | True | True | 235 **over** |
| Job page: Next steps row | 2 **over** | True | True | 78 |
| Recruiters tab | 2 **over** | True | True | 151 **over** |
| Reply tab | 3 **over** | True | False | 160 **over** |

Problems, by the effort they cost the user, with a fix:

| # | Problem | Evidence | Fix and what it saves |
| --- | --- | --- | --- |
| 1 | The path itself is short: My jobs, then the job | History is the first thing on the page and a job opens in one click; the 'Next steps' row (Apply on LinkedIn, Reply to the recruiter, Find recruiters, Status) is above the fold at both sizes. | None. |
| 2 | The Tailor side panel adds a nine-field form beside the history | Opened by 'Tailor a resume' (observed, not counted): 9 fields/controls and about 235 words above the fold on a phone. | On a phone open it as its own screen with 'Back to history'; keep the visible fields to title and description. |
| 3 | After 'Find recruiters' or 'Reply', the user is carried to a tab with a different primary | Clicking those buttons selects a tab on the same page, which is fine, but each tab shows 2 to 3 filled buttons (header 'Analyse against my profile' plus the tab's own). | Make 'Analyse against my profile' quiet on all tabs but Match. |
| 4 | The Reply tab's first action is below the fold on a phone | Measured: 'Write reply' is not fully visible at 390x844. | Move the tab strip and form up; shorten the explanation above the form. |

Screenshots (phone): `my-jobs-mobile-1-home-signed-in-.png`, `my-jobs-mobile-2-my-jobs-history-.png`, `my-jobs-mobile-3-my-jobs-with-the-tailor-panel-open-observed-not-counted-.png`, `my-jobs-mobile-4-job-page-next-steps-row.png`, `my-jobs-mobile-5-recruiters-tab.png`, `my-jobs-mobile-6-reply-tab.png`. Desktop: same names with `-desktop-`.

## 5. Account holder: Network, find, save a recruiter, write

Steps (phone run; desktop identical): click: nav Network -> click: tab Find recruiters -> type 8: company -> type 17: role they hire for -> click: Search -> click: Save Dana Lee -> click: tab Contacts -> click: pick Dana Lee in the list -> click: Cancel the Add someone form to see the contact -> click: Write it.

| Measure | 1440x900 | 390x844 | Budget |
| --- | --- | --- | --- |
| Clicks to first value | 8 | 8 | 3 |
| Keystrokes | 25 | 25 | 60 |
| Scrolls | 0 | 3 | 1 |
| Machine time (s, stand-ins) | 0.8 | 0.8 | - |
| Clicks, whole run | 8 | 8 | - |
| Reached first value | True | True | yes |
| Critical / serious axe | 0 / 0 | 0 / 0 | 0 critical |

Human time to value: **30.3 s** (budget 60). machine 0.8s + 2s x 7 screens + 0.3s x 25 keystrokes + 1s x 8 clicks = 30.3s.

Screens (worst of the two sizes; words at 390x844):

| Screen | Filled buttons | Main action above the fold, desktop | phone | Words above the fold |
| --- | --- | --- | --- | --- |
| Home (signed in) | 3 **over** | True | True | 136 **over** |
| Network (Contacts) | 1 | True | True | 113 |
| Find recruiters | 1 | True | True | 97 |
| Recruiter results | 1 | True | False | 100 |
| Contacts after saving (contact not selected; Add someone form open) | 1 | True | True | 98 |
| Contact open | 1 | True | True | 89 |
| Message written | 1 | False | False | 131 **over** |

Problems, by the effort they cost the user, with a fix:

| # | Problem | Evidence | Fix and what it saves |
| --- | --- | --- | --- |
| 1 | Eight clicks: saving a recruiter does not lead to writing to them | After 'Save Dana Lee' the user must go to the Contacts tab (1), click the contact in the list (1), and close the 'Add someone' form (1) before the 'Write a message' group is visible. The Add form is open because there were no contacts when the page first loaded (source: Contacts.tsx, adding starts as contacts.length === 0), and choosing a contact does not close it. | After a save, open that contact straight away (select it and show its message group), or give the saved row a 'Write a message' button. Closing 'Add someone' when a contact is picked saves 1 click; going to the contact directly saves 3 clicks and 2 screens. |
| 2 | A first-time user lands on an open 'Add someone' form | With no contacts the Contacts tab shows a text-entry form (8 controls) as the first thing; the useful path for this user is the 'Find recruiters' tab beside it. | Show 'Find recruiters' first when there are no contacts, with 'Add someone you know' as a link. |
| 3 | Search needs two typed fields and two screens | Company and role are typed (25 keystrokes) before results show; nothing is pre-filled from the user's profile or jobs. | Pre-fill the role from the profile and the company from the job being viewed or the last job kept: saves up to 25 keystrokes. |
| 4 | On a phone, tabs are clipped and the result's Save button is below the fold | The tab strip shows 'Reminders' cut off at the right edge; 'Save' on the first result needs a scroll; the fixed bottom bar covers the foot of every screen. | Wrap or scroll-hint the tabs; keep the first result's action above the fold. |
| 5 | The written message is below the fold on both sizes | The result of 'Write it' is an article appended under the form. | Scroll it into view and focus it. |

Screenshots (phone): `network-mobile-1-home-signed-in-.png`, `network-mobile-2-network-contacts-.png`, `network-mobile-3-find-recruiters.png`, `network-mobile-4-recruiter-results.png`, `network-mobile-5-contacts-after-saving-contact-not-selected-add-someone-form-open-.png`, `network-mobile-6-contact-open.png`, `network-mobile-7-message-written.png`. Desktop: same names with `-desktop-`.

## Budget gate output (`--baseline`, informational; expected to fail)

```
UX gate [baseline (informational)]: 107 checks, 52 over budget, 0 missing, stale or untrusted
  OVER     1. New visitor: jobs for a role, free try, tailored resume: clicks = 7 (budget 3)
  OVER     1. New visitor: jobs for a role, free try, tailored resume: scrolls = 3 (budget 1)
  OVER     1. New visitor: jobs for a role, free try, tailored resume: max_fields_in_step = 7 (budget 5)
  OVER     2. Account holder: Find jobs, tailor to a listing: scrolls = 2 (budget 1)
  OVER     2. Account holder: Find jobs, tailor to a listing: max_fields_in_step = 8 (budget 5)
  OVER     3. Account holder: prepare for an interview from a listing: max_fields_in_step = 6 (budget 5)
  OVER     5. Account holder: Network, find, save a recruiter, write: clicks = 8 (budget 3)
  OVER     5. Account holder: Network, find, save a recruiter, write: scrolls = 3 (budget 1)
  OVER     5. Account holder: Network, find, save a recruiter, write: max_fields_in_step = 8 (budget 5)
  OVER     Start page: primary_actions = 2 (budget 1)
  OVER     Start page: words_above_fold = 124 (budget 120)
  OVER     Find jobs (preview): primary_actions = 2 (budget 1)
  OVER     Find jobs (preview): words_above_fold = 144 (budget 120)
  OVER     Jobs found (preview): primary_actions = 3 (budget 1)
  OVER     Jobs found (preview): words_above_fold = 129 (budget 120)
  OVER     Listing opened (preview): primary_actions = 4 (budget 1)
  OVER     Listing opened (preview): words_above_fold = 174 (budget 120)
  OVER     Listing opened (preview): primary_action_above_fold = false (required)
  OVER     Tailor form (pre-filled): primary_actions = 2 (budget 1)
  OVER     Tailor form (pre-filled): words_above_fold = 217 (budget 120)
  OVER     Tailor form with the resume chosen: primary_actions = 2 (budget 1)
  OVER     Tailor form with the resume chosen: words_above_fold = 217 (budget 120)
  OVER     Tailor form with the resume chosen: primary_action_above_fold = false (required)
  OVER     Tailoring review: primary_actions = 3 (budget 1)
  OVER     Tailoring review: words_above_fold = 152 (budget 120)
  OVER     Tailoring review: primary_action_above_fold = false (required)
  OVER     Tailored resume made: primary_actions = 3 (budget 1)
  OVER     Tailored resume made: words_above_fold = 148 (budget 120)
  OVER     Home (signed in): primary_actions = 3 (budget 1)
  OVER     Home (signed in): words_above_fold = 136 (budget 120)
  OVER     Find jobs results (listing card with its buttons): primary_actions = 3 (budget 1)
  OVER     Find jobs results (listing card with its buttons): words_above_fold = 123 (budget 120)
  OVER     Find jobs results (listing card with its buttons): primary_action_above_fold = false (required)
  OVER     Tailor form (pre-filled from a listing, account): primary_actions = 2 (budget 1)
  OVER     Tailor form (pre-filled from a listing, account): words_above_fold = 246 (budget 120)
  OVER     Tailor form (pre-filled from a listing, account): primary_action_above_fold = false (required)
  OVER     Find jobs results: primary_actions = 3 (budget 1)
  OVER     Find jobs results: words_above_fold = 123 (budget 120)
  OVER     Find jobs results: primary_action_above_fold = false (required)
  OVER     Your preparation: primary_actions = 2 (budget 1)
  OVER     Your preparation: words_above_fold = 152 (budget 120)
  OVER     My jobs with the Tailor panel open (observed, not counted): primary_actions = 2 (budget 1)
  OVER     My jobs with the Tailor panel open (observed, not counted): words_above_fold = 235 (budget 120)
  OVER     Job page: Next steps row: primary_actions = 2 (budget 1)
  OVER     Recruiters tab: primary_actions = 2 (budget 1)
  OVER     Recruiters tab: words_above_fold = 151 (budget 120)
  OVER     Reply tab: primary_actions = 3 (budget 1)
  OVER     Reply tab: words_above_fold = 160 (budget 120)
  OVER     Reply tab: primary_action_above_fold = false (required)
  OVER     Recruiter results: primary_action_above_fold = false (required)
  OVER     Message written: words_above_fold = 131 (budget 120)
  OVER     Message written: primary_action_above_fold = false (required)
```

## Notes for the Architect

- `_counting_rules` does not fit result screens or tabbed pages where one header button ('Analyse against my profile') stays on every tab; both were counted as the rules read (filled buttons in main).
- The brief's 'open a listing' step in journey 2 was not needed: the card shows 'Tailor my resume' unopened, so the shortest path (3 clicks) is the one measured.
- `@playwright/test` and `@axe-core/playwright` were already installed in `apps/web`; nothing was installed. Specs import the project's `apps/web/e2e/helpers` for a .docx builder only. The web build for this run used `CAREERSTUDIO_DIST_DIR=.next-ux` inside `apps/web` (build output only).
