# Sprint 04b, story 1: quick actions on Today (build notes)

Layout A (decision 2026-12-19): three outlined tools under the greeting line, above the stage strip.

## Built
- `components/HomeTools.tsx` (new), used in `HomePage.tsx` (Today state only; the set-up state is unchanged). `icons`: new `mail` icon. Styles `.hm-tool*` in `styles/d-today.css` (`@layer screens`, tokens only).
- **Tailor a resume**: link to `/jobs#tailor`, the tailor start that exists today (My jobs with the choose-a-job / paste panel open). Not the Paste tab of the mockup's search sheet: that sheet is story 3.
- **Search jobs**: link to `/jobs/search`.
- **Check my email**: `GET /mail` for connected state and last check, then `POST /mail/check` (`api.checkMail`, the same call as Jobs > Email) in place. Subtext "20 min ago"-style (`checkedAgo`), "Checking..." while busy, "Checked just now" after, and a line "N new job emails found, under New for you" (leads are refetched, so New for you updates). Failure: the reason and a Retry button (44px) in a `role=status` line. Not connected: the slot says "Connect Gmail" and links to `/me/email`. If `GET /mail` itself fails the tool still shows Check my email and reports the error on use.
- Difference from Jobs > Email: Today does not auto-prepare replies after a check (it ignores `toPrepare`); that stays on the Email tab.
- **Empty Today** (nothing needs the person, nothing new): the separate "Find jobs" button is removed; Search jobs takes the fill (`btn-primary`). Otherwise tools are outlined; exactly one filled button.
- Phone: 3 equal tiles (min 72px); wide: pills (min 48px). Words added above the fold: about 12 (mockup measured 91 of 120).

## Tests
- `e2e/today.spec.ts` extended: tools in the first screen with 44px targets (phone and desktop), outlined; Connect Gmail; check fail then Retry then "Checked just now" (stand-ins via `page.route` for `/mail` and `/mail/check`); tailor and search destinations; empty Today filled Search (light/dark x desktop/phone, axe, one filled button).
- Assertion changed on purpose: the empty-state test expected a "Find jobs" button; it now expects "Search jobs" as the one filled button and no Find jobs link.
- Derived run: `playwright.quick.config.ts` / `playwright.quick.env.ts` (web 4111, API 5291, DB `CareerStudio_E2E_quick`, `.next-quick`, `user-quick.json`).

- The no-Find-jobs assertion uses `exact: true`: New for you keeps its quiet text link "Search in Find jobs" (HomeNewJobs column foot, not a button), which a substring match hit. The separate button is gone; the assertion still fails if a link named exactly "Find jobs" returns.

## Checks run
- `tsc --noEmit`: clean (no output).
- Vitest (incl. `tokens.test.ts`): 422 passed, 116 skipped (the existing skips), 0 failed.
- Playwright (quick config, ports 4111/5291): full suite 388 passed, 1 failed (a11y-audit /job-emails, a timing flake under load; passes alone on rerun, 3 of 3). today.spec.ts all pass.

# Story 2 (frontend): send a reply on the person's click
- `lib/replySend.ts` (types, key, error mapping, wait text, mode), `components/ReplySend.tsx` (preview, Send, confirm line, states), wired in `JobReply.tsx` (email jobs with a written reply only) and `PositionDetail.tsx` (stage to Applied; next step drawn plain while Send is the filled button). `api.ts`: `getReplySendPreview`, `sendReply`, and `ApiError.retryAfter` from the Retry-After header.
- To is read-only text from the preview; Subject and Message are the fields already on the tab. Only the confirm press POSTs (`{subject, body, clientKey}`, never a recipient). Key: one per attempt, reused on a double press, retry or `send_unconfirmed`; new after `send_failed`. Confirm focus uses preventScroll: a scroll under a double press put the second press on the confirm Send (found by the test).
- "Leave it as a draft" is a quiet button that only says "Left as it is. Nothing was sent." (a draft, when there is one, already exists in Gmail; nothing is created).
- Playwright's API host has no Gmail, so the preview and send are stood in for with `page.route` (a recording fake; double press asserted by POST count). Real send not exercised.
- Tests: `lib/replySend.test.ts` (5), `e2e/send-reply.spec.ts` (11, axe in every state, phone). Changed on purpose (new copy): two assertions in `e2e/job-emails.spec.ts`.

# Story 3 (frontend): one Jobs list, search sheet, return prompt, email one-action
- `lib/jobsList.ts` (types from GET /jobs, filters, source tag, kind chips, `Deferred` undo window, prepare status views), `components/JobsAll.tsx` (the list), `components/usePrepareLead.ts` (start, poll about every 2 s, "Step n of 5"), wired in `JobsList.tsx` (signed-in accounts; the guest list is unchanged), `FindJobs.tsx` (`embedded` for the sheet), `PositionDetail.tsx` + `job/NextStepCard.tsx` (return prompt, Tailor & draft reply, progress note), `api.ts` (`getJobs`, `startPrepareLead`, `prepareLeadStatus`, `deletePosition(..., keepalive)`).
- List: source tag, red dot (with "New:" for screen readers), filters All/Search/Email/Saved/Closed with server counts, kind chips only for kinds present in the rows (none invented), stage select on the row (same PUT as the job page track; the list is re-read after), Load more (50 per page). Versions, match and "Not analyzed" come from the positions read the page already makes; rows without one show nothing.
- Delete: position rows leave the list at once and the real DELETE waits the Undo window (6 s); it is sent on pagehide, visibilitychange and unmount (keepalive request). Undo cancels it. A refused delete puts the row back and says why. Leads use dismiss/restore; listings use dismiss / un-dismiss.
- Search sheet: the existing panel beside the list has two tabs, Paste a job | Search (#tailor / #search); Esc closes it and focus returns to the opener. After a search the phone folds to one summary line with Change (existing behaviour of Find jobs; on desktop the results are already below the fields).
- Return prompt: after Apply or the Gmail link opens, the next focus / visibility shows "Did you apply?"; Yes moves to Applied only on the click, "Not yet" changes nothing, once per visit, never above Saved.
- Email one-action: "Tailor & draft reply" (row and job page) calls prepare-start, polls prepare-status, lands on the Reply tab when done. Failed shows the reason (a missing resume links to Profile), 409 prepare_busy and a status lost after a restart each have their own line with Try again. It never sends.

## Decisions for the Architect
- **Delete keeps the resumes unless asked** (owner rule, restored): the Undo line says "Its N resumes are kept." and offers "Delete the resumes too"; the DELETE then carries ?resumes=true (the path the old tick used). Same window and pagehide send.
- **Contract gaps (not blocking):** `JobRow` has no match score, version count or created date, so those come from `GET /positions` that the page still reads; a lead or a listing shows none. The old row's "Added {date, time}" is kept for jobs only.
- With no job at all the filter chips are not drawn (All 0, Search 0 ... is noise; axe `target-size` also flags chips left half under the sticky top bar). A sticky filter row was tried and dropped: rows scrolling under it trip the same rule.

## Changed existing assertions (all route-bound, the screen truly changed)
| File / test | Change | Reason |
|---|---|---|
| job-page.spec.ts (email job next step) | "Write the reply" step text is now "Tailor & draft reply"; the old click on the step is now a click on the Reply tab's "Write reply" button | The next step is the one action; the tab still writes just the reply |
| jobPage.test.ts | email job with no reply: primary is `prepare-email` "Tailor & draft reply" | same |
| jobs.spec.ts "history shows ... versions" | rows now come from a stubbed GET /jobs; the same row text is asserted; the Delete dialog steps (Cancel focus, resumes tick, "deleted with its 3 resumes") replaced by Undo, the delete sent after the window, and the empty list saying "No jobs yet" | Delete is now Undo, resumes kept |
| jobs.spec.ts "a row ... Delete only asks to delete" | dialog assertion replaced by the Undo line, then Undo, then the row still opens | same |
| account-links.spec.ts | the empty list text may be "No jobs yet" | the empty copy changed |
| jobs-list.spec.ts "rows from every source" | positions read is stood in so the paste form does not open itself (a second filled button) | test isolation only |

## Story 4: Me in full (layout A), Profile, People, visitor free try, Email short form (finished 2026-12-23)
**What was built (frontend only; no server change, no decision card needed)**
- `app/me/layout.tsx` + `MeFrame.tsx`: the Me index ("Your things": Profile, Resumes, People, Portfolio; "Settings": Email, Appearance, Account; Sign out at the foot) around every `/me/*` page. Wide screen: index beside the page, `/me` replaces itself with `/me/profile`. Phone: `/me` is the list, pages below it show only the page with the arrow back. Resume editor and New resume are "bare" (no index, full width, arrow to Resumes). No route renamed; `/me/email?gmail=` untouched. `AppShell` became a one-shell host for pages under Me (the shell stays mounted between pages). `lib/me.ts` holds the two pure helpers (Vitest).
- Account dropdown is now a direct link to Me (`AccountMenu.tsx`); everything it held is one click on from the index; Job emails is the Jobs tab. The arrow to Me is hidden on a wide screen only where it points at `/me` (an arrow back to a job stays).
- Profile: "Edit profile" (filled), "Fill from my resume" and "Add an experience" at the top of the view. People: heading "People", tabs wrap (Reminders no longer off-screen at 390), saving a recruiter selects the new contact (no pick, no Cancel), the contact pane shows the last message with "Show N earlier messages" (all are under Messages), the newest message's actions are sticky.
- Email short form (row 22): not connected = one short line plus the approved sentence ("It sends only the one reply you preview and press Send on, and never applies for jobs") and Connect Gmail in view; Google's wording, the unverified warning and the 25-email limit are under "What this means". Automatic: same, the three facts folded, the approved line stays visible. The connected line said "It never sends"; it now says "It sends only a reply you press Send on, and never changes or deletes anything" (it contradicted Send). `/privacy` text not touched. Found and fixed on the way: the Email page was 4 px wider than a 390 phone (grid column min-content), so the Connect button was clipped.
- Visitor free try: the partial work of the paused developer was kept (JobsPreview, FindJobsEntry, TailoringPanel, TailoringReview, ResumeView); verified, not rewritten.
- Recruiter card: the screen-reader-only parts of two controls moved into `aria-label` (same accessible name) so the card counts fewer words.

**Measured (390x844 unless said; helper `MEASURE_LOG`)**
| Row | Result |
|---|---|
| 1 visitor fields | tailor step has at most 7 fields (asserted); 1 click per step |
| 2 journey 5 clicks | 7 (Me, People, Find recruiters tab, Search, Save, Contacts tab, Write it); budget 8 |
| 3 Profile Fill from my resume | 4 taps on a phone from the bar (Me, Profile, Fill, Add); 3 on desktop |
| 4 Profile add an experience | 5 on a phone (Me, Profile, Add, month, Save); 4 on desktop |
| 6 Jobs found | 105 words, first job in view |
| 7 Listing opened | 113 words, Tailor in view |
| 8 Tailor form pre-filled | 104 words, resume field in view |
| 9 Tailoring review | 113 words, Create and preview in view |
| 10 Tailored resume made | 109 words, Apply/Download in view |
| 17 Recruiter results | 94 words, Save in view |
| 18 Message written | 89 words, Copy in view (sticky) |
| 19 Profile (view) | 57 words, Edit profile in view |
| 22 Email Automatic | 108 words (was 176), Save in view; Connect 102 (connected), 116 (not connected) |
At 1440x900 the main action is in view on every screen above; word counts there are higher (Listing 156, Review 150, Made 157, Tailor 128, Recruiters 170, Message 180, Email Automatic 150) because a wide screen shows more of the page. The gate and the helper count words at 390x844 only. If the owner wants 120 at 1440 as well, that is more cutting (decision for the Architect). The UX journeys (ux-gate) were not re-run: they need their own ports; j1, j5, j6, j11 were updated to the new paths.

**Changed existing assertions (screen truly changed; each as strict or stricter)**
| File / test | Change | Reason |
|---|---|---|
| home.spec "app opens on a start page" | arrow to Me: hidden on desktop and the Me index marks the page, on a phone the arrow is clicked as before | index replaces the arrow on a wide screen |
| back-arrows.spec (resume from a job; Network from a job) | same: hidden on desktop, href checked at 390 | same |
| profile.spec (2 arrow tests) | same | same |
| profile.spec role search | h2 list taken from `.me-content` | the index has two h2 groups |
| job-emails.spec Gmail card | click "What this means" before "manage drafts and send emails" | Google's wording folded behind it |
| routes.ts, nav.ts, j1/j5/j6/j11 journeys, ux.ts | open Me by its link and index; People heading, Fill and Add at top of Profile | structure moved |
New specs: `me-full.spec.ts` (index on desktop and phone, redirects and `?gmail=`, editor full width, feature checklist, Me > People tabs at 390, recruiters, no contacts, none found, failed search, sticky message and earlier messages, Profile folds and taps, Email), `visitor-try.spec.ts` (each visitor screen on phone and desktop, failed AI keeps typed text); axe in every state. Vitest: `me.test.ts`.

**Runs**
- tsc: clean. Vitest: 444 passed, 116 skipped (database-gated files that were already skipped), 1 file skipped.
- Quick Playwright: first full run 415 passed, 5 failed (4 arrow-to-Me, 1 index headings) 24 not run; fixes above; second 443 passed, 1 failed (empty-profile arrow, same cause); final run 444 passed, 0 failed.
- Flake seen once: "a written message has its actions in view" (desktop) failed in one partial run and passed on three repeats and in the full runs.
