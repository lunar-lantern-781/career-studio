# Build notes, developer 2, stories 3 and 4

## Files
- New: `components/Avatar.tsx` (decorative initials tile, tones peach/mint/sky/butter/plain, round/large), `components/MatchRing.tsx` (flat two-colour SVG ring, wrapper keeps `aria-label="N percent match"`), all styles in `styles/d-screens.css`.
- Edited (markup only, behaviour untouched): `FindJobs` (Avatar, salary as butter pill inside the same facts text, company bold, Search is `btn-ink`, visible aria-hidden "Show jobs from" label), `JobsList` (Avatar tinted by stage), `PositionDetail` (MatchRing; "Analyse" is `btn-quiet` except on Match), `network/Contacts` (Avatar by contact stage, `net-who`), `ResumeLibrary` (`lib-list` class), `d-tabs` class added to the tablists in PositionDetail, FindJobsEntry, ProfileEditor, NetworkPage so the pill-track look is scoped to my screens (story 6 swaps in Tabs).
- Layout via CSS only: Find jobs source rail (>=1021px, sideways strip below), My jobs sheet (peach head, sticky footer with `overflow: clip`, full-screen sheet under 1000px), gaps in butter, Network columns, phone contact strip first (P2), Find jobs search first (P1, unchanged order).

## Pastel meanings used
Tiles/selects by stage: saved sky, applied/interviewing peach, offer mint, closed plain; contacts: saved sky, contacted butter, replied peach, meeting mint, closed plain. Matched skills and "have" mint, gaps butter, pay butter, requirement importance sky/peach, rose only on Delete and late reminders.

## Decisions and deviations
- Phone: the sheet footer's "Back to history" is hidden (the sheet head has the same control); on desktop both exist as before.
- Pay is not a separate element: it is a span inside the same facts line, so the e2e text "Company · place · Full time · $..." still matches.
- Avatars have no accessible name (aria-hidden), names stay next to them.
- No test edited.

## Results (own config, ports 4102/5282, production build)
- tsc clean. Vitest 354 passed, 116 skipped.
- Playwright full suite: run 1 199 passed / 7 failed, run 2 206 passed / 3 failed, of 209. Failures not repeatable: `account.spec.ts:247` hardcodes port 4101 (fails on any other port, environment); `signup.spec.ts:155/:170` (known flaky, dev1 saw it too); `find-jobs:102`, `jobs:709`, `jobs:923`, `network:16` (axe target-size once on `.net-list-head .btn-sm`) passed alone and in run 2; `find-jobs:155`, `home.spec:20` (computed style empty, dev1 area) passed when rerun. find-jobs + home + a11y-audit rerun: 49 passed.
- Not verified: Safari/Firefox sticky footer (only Chromium run); `network:16` target-size flake cause not found.

## Tidy
`apps/web/tsconfig.json` has Next's `.next-dev2` additions (architect restores). `apps/web/.next-dev2` can be deleted. My config and shots spec: `.squadwright/tmp/dev2/`.

## Story 7: density pass (Find jobs, My jobs, job page, Network)
- Files: `d-screens.css`, `FindJobs.tsx` (title+badge in one line, meta line, skills on one line, Job description link moved into the actions row, small buttons), `PositionDetail.tsx` (head buttons small), others unchanged in markup. `JobsList`, `FindJobsEntry`, `JobNextSteps`, network files: CSS only.
- Page up to 1360px (`.shell-main:has(...)`), filter column 210px with 34px rows, search bar one row, job cards about 160px (was about 330px): 3 jobs fit on the first 1440x900 screen (4th starts at the fold). Network list rows about 48px, detail and message cards 16px padding, found recruiters as one-line rows.
- Phone: controls keep 44px targets (stage select, small buttons, tabs, net rows).
- Found by the tests: a 16px-padding rule on every `.tab-panel .card` made `target-size` fail on three jobs.spec screens (scroll-position effect, same kind dev1 saw). Rule dropped; only the match card is tightened. Nothing weakened.
- Results: tsc clean; Vitest 361 passed, 116 skipped. Full Playwright (209): part 1 run 208 passed (only `account.spec:247`, hardcoded port 4101). Final run 208 passed, 4 failed: `account.spec:247` (port), and `/home` in `a11y-audit:108`, `error-states:50`, `guest:12`; the first two fail again alone, all three are Home (dev1's files, loading/unreachable state), not touched by me. Not verified why.
- Shots: `shots/after/` find-jobs, my-jobs-*, job-match, job-recruiters, network, network-contact, network-find, plus `find-jobs-dense-*`.

## Story 9: whole rows and cards
- Find jobs cards: `.is-row`, title is a `button.row-main` (aria-expanded, controls the existing `<details>`, which is now controlled so title, "Job description" and the deep link share one state). Tailor/Prepare/Apply keep their actions. `/find-jobs?job=<id>`: reads `job-search/latest` (no search spent) when the id is in it, shows that result, scrolls to and opens the card, marks it for 2.8s (static outline under reduced motion); an unknown id or failed latest falls back to the normal search.
- My jobs rows: `.is-row`, title link is `.row-main`. Network: contact list rows were already one button for the whole row (unchanged). A saved contact row on a job's Recruiters tab: "Open in Network" is `.row-main`; "Write to" keeps its action. Found (unsaved) recruiter rows are not made clickable: their only action is Save, and saving by a stray click on the row seemed wrong (needs an owner decision).
- CSS: only `d-screens.css` (title button reset, target marker, 24px min height on row links for axe target-size, no hover transition on my rows because axe measured contrast mid-fade). Summary link colour is `--peach-ink` (primary failed contrast on the hover tint).
- New e2e: find-jobs x2 (empty-area click opens and button does only its own action; `?job=` found/unfound, no search request), jobs x1 (row opens job; Delete only opens the dialog), network x1 (Recruiters tab row). Nothing weakened.
- Results: tsc clean. Full suite last run 219 passed, 2 failed: `account.spec:247` (hardcoded port 4101) and my new find-jobs row test timing out waiting for the list under load (passes alone and in find-jobs+a11y rerun; heading wait added after). Earlier runs also showed `jobs.spec:926` axe once (contrast on a row, passes alone and in the next full run: flaky, cause not found), `signup.spec`, and dev1's `job-emails`/`zz-j` row tests. Not verified: Safari/Firefox.
