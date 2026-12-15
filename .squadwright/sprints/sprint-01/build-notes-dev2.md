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

## Story 10: the listing page
- New `/find-jobs/[id]` (`FindJobListing.tsx`): details card (avatar, title, company, Direct badge, where/type/pay pill/posted/found on, matched skills mint, actions) beside the description card on desktop; stacked on phone. Actions: Tailor my resume (the one persimmon button, same handoff), Prepare for the interview (same keep-or-reuse logic as a card), Apply (external, noopener). Data without any API change: `keepListing(job)` leaves the listing in sessionStorage when a card title or a Home row is opened; on reload or a shared address it is found in `job-search/latest` (no search); otherwise "This listing is not here any more" with a link back.
- Card: the title is a link (`row-main`) to the page, so the whole card opens it. "Job description" is a quiet toggle, first control of the last row, with `aria-expanded`; the text opens below everything, so nothing moves (checked by a test under reduced motion, exact box). Home "New for you" links to `/find-jobs/<id>` and keeps the listing.
- `?job=<id>` now redirects (`router.replace`) to the listing page. The highlight/scroll code (review M1) and the 5-of-N list (M2, n1) are gone with it. Review items done: m8 (`.job-tabs` out of the 1360 lists, incl. `d-shell.css:98`), n2 (JobsList JSDoc), n4 (duplicate rule), m5 (`.find-facts` selectable).
- Not done, and why: no "Save to My jobs" button (no such action exists on Find jobs; saving happens through Prepare or Apply). "Skills the job names that you lack" is not shown: a listing carries only the matched skills; deriving others would be invented. The "did you apply?" prompt after Apply stays on the cards only.
- Tests: find-jobs.spec: card opens page / button keeps its action; toggle position unchanged; listing page (from card, reload from latest with no search, actions, not found, axe light and dark); old `?job=` redirect. whole-rows updated for the new href. Vitest: +2 (keepListing).
- Results (own config, rebuilt after dev1's changes to playwright config and fixtures): full suite 217 passed, 8 failed. Mine pass alone: `find-jobs:218` failed only under full load (7s wait for the list). Not mine: `account:247` (port 4101), `a11y-audit:69 /settings` (passes alone), `editor:245` (fails alone too), `job-emails:328`, and `jobs.spec:709/926/1050` which now fail alone/loaded because the per-worker account has no base resume (the page shows "Upload your resume to tailor it"); that is the fixtures work. Not verified: Safari/Firefox.
- Shots: `shots/after/find-jobs-*`, `find-jobs-dense-*`, `find-listing-*` (desktop/phone, light/dark).

## Story 12: "+N more" skills
- New `components/SkillChips.tsx`: `MoreSkills` (button `+N more` / `Show fewer`, `aria-expanded`, `title` lists the hidden skills, sr-only "skills") and `SkillChips` (Find jobs card chips). Home "New for you" uses `MoreSkills` after the first four skills. The button sits above the `.is-row` overlay (z-index 1), so it never opens the page; 24px minimum on desktop, 44px on phone (`.chip-more` in `d-screens.css`). Listing page already shows all matched skills (confirmed).
- Test: find-jobs.spec "+N more" (title, reveal, no navigation, toggle back, axe light and dark). No Home e2e added (Home's text is unchanged when there are 4 or fewer; the existing home specs pass). While here, found why `find-jobs:218` flaked: both stand-in listings share a company and a timestamp, so `.first()` could be either card; the test now picks the card by title (same assertion).
- Results: find-jobs + home + whole-rows + shots run 28 passed, 1 failed (the flake above, since fixed; 3 reruns passed). Shots: `shots/after/find-jobs-more-skills-{desktop,phone}-light.png`.

## Story 13: "Also check Promotions" switch (Job emails)
- `JobEmails.tsx` (small change): a `role="switch"` checkbox with the label "Also check Promotions" and the hint "Job alerts and some recruiters land there. Social is never read." sits in the head actions beside "Check my email now", only when Gmail is connected. Optimistic; the server's status replaces it on success and the previous status is put back on failure with a `role="alert"` message; disabled while saving; success is announced in the page's existing status notice; it does not run a check. `d-screens.css`: switch look (mint when on), 44px target on phone.
- Test (job-emails.spec, route mocks only, nothing else touched): hidden when Gmail is not connected; shown off when connected; turning on sends `PUT {on:true}` and shows on, announced; axe light and dark; a failing save reverts and shows the error.
- Migration: the local API applies migrations at startup in Development (`Database:MigrateOnStartup` true), so the E2E API on 5282 gets `20261215035009_AddGmailPromotionsSwitch` by itself (the specs mock the endpoint; not exercised against the real database here).
- Results: job-emails + home + a11y-audit + shots: 67 passed, 0 failed. tsc clean, Vitest 366 passed. Shots: `shots/after/job-emails-{desktop-light,desktop-dark,phone-light}.png`.
