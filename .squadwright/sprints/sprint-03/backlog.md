# Sprint 03 backlog: flows (planned 2026-12-15)

Goal: `goal.md`. Source: `sprints/sprint-02/flow-audit.md` (sections cited as FA§n), `attention-report.md`.
Rules held: tabs or columns, never long stacks; one persimmon main action per screen; no invented data; drafts only (never send); never apply for the user; no paid service; no AI in the adjust feature.
File names below come from the audit and the code paths it cites; devs confirm exact paths with Grep.

## Priority

| # | Story | Value | Reach | Conf. | Effort | Why this order |
|---|---|---|---|---|---|---|
| 1 | Backend contracts and the flaky test | 5 | 5 | 4 | M | Blocks 3, 4, 5 |
| 2 | Back arrows return to where you came from | 4 | 5 | 5 | S-M | Core-journey bug, owner's complaint; shared piece |
| 3 | One job, one page (blocks, email landing, Find jobs one-step) | 5 | 5 | 4 | L | Biggest friction (FA§1 #1,5,7) |
| 4 | Adjust tailored points after the resume is made | 4 | 3 | 4 | M | No path today (FA§6) |
| 5 | Job emails become a tab in My jobs; settings move | 4 | 4 | 4 | M | Needs 1 and 3's landing |
| 6 | The 5 profile cuts | 4 | 4 | 5 | S-M | Disjoint; can start day one |

## Story 1. Backend contracts first, plus the flaky test
As the app, I need three stable contracts and a trustworthy test suite, so the screens can be built on them.

Acceptance criteria
- **Adjust** `PUT /positions/{id}/tailoring/{tailoringId}/decisions { accepted: [ids] }`. Given an applied tailoring, when ids change, then for each flipped change the inverse is applied to the CURRENT resume (rewrite: after<->before; new point: delete or re-insert at `where`; skills order: restore `before`; removal: re-insert), `Decision` and `DecidedAt` in `ChangesJson` are updated, and one new resume revision is written per flipped change.
- Given a point the person edited by hand (text no longer equals `after`), then it is left alone and the response lists it as `skipped: edited_by_you` (no overwrite). Nothing else is lost.
- Given Status is not `applied`, then 409 `invalid_state`. Given an unknown id, 400. Given the base resume changed and the change needs the base, 409 `proposal_stale` ("Propose again"); changes needing only the current resume still work. Given two quick calls, then the result is the same as applying them in order (no lost update).
- Given a preview Remove of a bullet equal to an accepted `after`, then that change is marked `rejected`.
- Only the owner can call it; no AI call is made (test asserts the AI fake was never used).
- **Reply prefill:** the job's detail returns the source email it came from (sender, subject, received date, body) and the stored reply and draft state, when there is one. Given a job not from email, these fields are absent (no invented data). Given a user who does not own the job, 404.
- **One-step tailor:** one call creates the job from a listing (or returns the existing job for that listing) AND the proposal, returns `positionId` and the proposal. Given the same listing twice, no second job. Given the AI is off or over its allowance, the job is still created and the error says so (job is not lost). Server change only if the current API needs two calls; devs confirm first.
- **Flaky test** `JobAcquisitionTests.Discovery_checks_the_directory_against_each_system_...` (in `tests/CareerStudio.IntegrationTests/JobInventoryTests.cs:245`; expected 0, got 1): find the cause (suspects: the 10 s poll loop ends before the background run has drained, `pending` read while the run is still marking; a shared static or another test's discovery run; a timer-started run). Fix the cause, not a longer wait; run the test 50 times in a loop and record the result. If not reproducible, make the assertion wait on the server's own "finished" state and say so in the build notes.
- Tests: inverse of each change type; manual edit kept; stale base; double toggle; prefill present and absent; one-step idempotent.

UX budget: none (no screen). Security: ownership checks on all three; no secrets logged.
Out of scope: any AI in adjust; sending email; changing how the proposal is created.
Gate rows cleared: none directly; unblocks 3 to 5.
Touches: `Jobs/DataObjects/Tailoring.cs`, `TailoringManager`, `TailoringRules`, `MailManager` / `MailPrepManager`, the position detail DTO and controller, `JobInventoryTests.cs`, new tailoring tests. Backend only.

## Story 2. Back arrows return to where you came from
As a person who opened a page from Home, Job emails or a job, I want the arrow to take me back there, so that I am not dropped in a list I never visited.

Acceptance criteria (map in FA§2)
- Given I open a job from Home "Needs you", Job emails, Find jobs or Network, when I press the arrow, then I return to that page and the label says it ("Back to Home"). Same for: Listing (from Home "New for you"), Resume view (from a job), Network contact (from a job's "Open in Network"), Prep on the job.
- Given a direct URL or a reload (no origin known), then the fixed parent shows (My jobs, Find jobs, Resumes, Home).
- Given the origin page no longer exists or is another user's session, then the fixed parent.
- Resumes list and Interview prep hub keep their fixed parents. `/resumes/new` goes back to Resumes (not Profile). Learn keeps fixed parents.
- Tab changes on the job page do not add arrow steps; the browser Back and the arrow agree.
- Given a profile record form is open, then one exit shows (the form's), the page-level arrow is hidden (FA§1 #8). Given the Tailor panel on My jobs, then one arrow.
- No stored personal data in the origin hint (a path only, short-lived, cleared on sign-out).
- Home "Needs you" untailored row opens `#tailor` (done in Sprint 02; keep a test).
- Accessibility: arrow is a link with the full label; focus returns to the item that opened the page where practical.

UX budget: 0 extra clicks anywhere; the arrow is 1 click from every page.
Out of scope: a breadcrumb trail; changing top-level navigation.
Gate rows cleared: none by itself; removes the dead-end finding for the journey rows (journey 5 stays carried).
Touches: shared `BackLink`, `AppShell` (including `PROFILE_PAGES`), plus one-line changes on each page's arrow in `PositionDetail`, listing, resume view, Network, `ProfileEditor` (form arrow only). Shares `PositionDetail.tsx` and `ProfileEditor.tsx` with stories 3 and 6: do the shared `BackLink` and `AppShell` first and merge before 3 starts.

## Story 3. One job, one page
As someone working on one job, I want the resume, the reply, the people and the prep on the job's page, so that I never travel between four places.

Acceptance criteria (sketch FA§5, flows FA§4)
- Job page shows blocks **Resume | Reply | People | Prep**: two columns on desktop, tabs on the phone (no long stack). Deep tabs stay: Match, Tailor (full review), Job description, Email.
- One persimmon action on the job page at a time (the next step for the status). Apply on ..., Analyze, Delete, Status move into a quiet row or a "..." menu. Given a job with tailoring done, the filled action is the next step, not Apply and Prepare together.
- **Email job.** Given a job that came from an email, then the header says "Came from email (Dana Lee, today)", the Reply block opens first with the stored reply, the Gmail draft state ("A draft is waiting in your Gmail" / "Open Gmail draft"), "Before you send" notes, "Resume attached" and **Download resume**, all without scrolling on desktop. Given no reply yet, Reply shows the email and one "Write reply" action, prefilled: no pasting. Given the email is gone or unreadable, show an empty-state, not a blank field.
- **Find jobs / listing "Tailor my resume"** (one click): creates the job and the proposal (story 1) and lands on the job page with the proposed changes. Given it fails, the person stays on the listing with a message and the job is kept if it was made. Given a kept job, the button opens that job, no duplicate. The second "Tailor again" form is gone for this path. The pasted-job panel on My jobs stays (one arrow, no duplicate Back).
- Resume block: tailored resume name, Download Word, Preview, Edit in full editor (link to `/resumes/{id}/edit`, arrow returns to the job), "N of M changes used" with Adjust (story 4).
- People block: contacts for this job, Write, Add someone, Find recruiters; "Open in Network" returns to the job (story 2). Prep block: ready count + Open, or Prepare.
- Home first row: trim to at most 120 words above the fold (budget 120, measured 121).
- Keyboard order follows block order; each block has a heading; tabs have `role=tablist`; no 3rd-party calls added.
- Drafts only: no send action exists anywhere.

UX budget: Find jobs to the tailored job page: at most 3 clicks, 2 pages (today 6 and 4). Email job from Home: at most 3 clicks (needs story 5). Core task still at most 3 clicks, 0 extra scrolls on the phone for the main action; primary actions at most 1 per tab; words above the fold at most 120 at 390x844.
Out of scope: auto-apply or assisted apply; a new resume editor; changing how the AI reply is written.
Gate rows targeted (19): Reply tab (primary_actions, words); Job page Next steps row (primary_actions); Job page Interview prep tab (primary_actions); Recruiters tab (words); Message written (words); Tailor form pre-filled (primary_actions, words); Tailor form with resume chosen (primary_actions, words); Tailor form pre-filled from a listing, account (primary_actions, words); My jobs with Tailor panel open (primary_actions, words); Tailoring review (primary_actions, words); Tailored resume made (primary_actions, words); Home signed in (words); journey 2 max_fields_in_step.
Touches: `PositionDetail.tsx` (+ new block components), `JobResume.tsx`, the Reply and Recruiters tab components, Find jobs listing and card Tailor buttons, `HomePage.tsx`, My jobs Tailor panel. Needs story 1 (prefill, one-step) and 2 (`BackLink`). Shares `PositionDetail.tsx`/`JobResume.tsx`/`TailoringReview.tsx` with 4: run 4 after 3.

## Story 4. Adjust tailored points after the resume is made
As someone whose tailored resume exists, I want to put a wording change back or add one I rejected, so that I am not stuck with Propose again or hand edits.

Acceptance criteria
- Given an applied tailoring, then "N of M changes used" is a button **Adjust** (Resume block and Tailor tab); the review list becomes toggles (untick = take out, tick = add back). Not a persimmon button.
- Given I untick a point, then the resume updates, a notice shows "Taken out. Undo" and Undo restores it in 1 click (the revision from story 1); the Versions list shows one revision per change.
- Given I edited that point by hand, then it stays and the row says "You changed this point yourself; edit it in the editor" with a link to the editor.
- Given the proposal is stale, then "Propose again" with the reason; toggles that still work remain.
- Given a request fails, then the row returns to its old state and says why; two quick toggles never show a wrong state.
- Keyboard and screen reader: each toggle is a labelled checkbox with state announced; the result is announced in a live region.
- No AI call, no new cost.

UX budget: untick one point = 2 clicks (Adjust, tick). Panel words at most 120 above the fold on the phone.
Out of scope: editing the wording of a point; a new proposal; AI.
Gate rows targeted: none new; supports the Tailoring review and Tailored resume made rows in story 3.
Touches: `TailoringReview.tsx` (add `onToggle` after apply), Resume block in job page, API client. Needs story 1 and 3.

## Story 5. Job emails: a tab in My jobs; email settings move
As someone who gets recruiter emails, I want them as a tab next to my jobs, with the controls in Settings, so that triage is one click away and the page is calm.

Acceptance criteria
- My jobs gets a tab **From your email** with a new-count badge, the same triage rows, no separate page; `/job-emails` redirects to the tab. Home banner stays when new items exist; the arrow from a job opened here returns to the tab (story 2).
- Row for a new lead has one persimmon action: **Prepare reply & open the job** (story 3 landing; shows progress on the job page while the AI works, about a minute). "Add to My jobs" becomes a quiet secondary link. After either, the row stays with "Added" and **Open the job**; it is never folded away from its job.
- **Check** is a compact outline button ("Check now", "Checked 2 h ago", about 32 px high) on the tabs row; not filled.
- Connect, Automatic, Promotions and "What is kept" move to **Settings > Email**; Promotions is one checkbox with a one-line hint; defaults unchanged (off). Given Gmail is not connected, the tab says so with a link to Settings > Email (one line).
- Header is one line; on the phone the first email row starts above y = 400 at 390x844 (was 482).
- Drafts only: Prepare writes a Gmail draft, never sends.

UX budget: Home to an email job with reply and download: at most 3 clicks; primary actions on the tab at most 1; words above the fold at most 120.
Out of scope: new email providers; auto-sending; changing what is fetched or the AI filter.
Gate rows targeted: Job emails (one new lead) primary_actions; My jobs (history) words (the intro and note are trimmed to one line).
Touches: My jobs page and tabs, Job emails page (retired into a tab component), `SettingsTabs.tsx` + new Email tab, router redirect, Home banner link. Needs 1 and 3 (landing). Disjoint from 4 and 6.

## Story 6. The 5 profile cuts
As someone editing my profile, I want fewer decisions and one clear exit, so that adding a project or importing a resume is quick.

Acceptance criteria (attention report, cuts 1 to 5)
- Project Type defaults to "Personal". Given Save with no change to Type, then it saves. Type is marked in text if required.
- Fill review hides field rows where the resume says "Not set"; the rest are pre-ticked when the profile value is empty. Given every field is hidden, the entry shows "Nothing changes". Add is within the fold at 390x844.
- Forms: one exit (Cancel); the form's own arrow and the page arrow do not both show; Save is sticky at the bottom on the phone; Delete is in "More" or at the end of Details, never beside Save and with a confirm.
- Profile header is one line ("Resumes start from what is here."); "Your resumes" and "Your portfolio" are quiet links inside the Resume tab or the header row; tab content starts above y = 300 at 390x844.
- The two resume imports are one card "Fill from a resume": saved base resume first, "or upload another" as a link, one-line explainers, "What is kept?" in a disclosure. Fill done links to the Experience, Projects and Education tabs it names.
- Existing fill and no-overwrite behaviour is unchanged (tests stay green); keyboard, labels and `aria-required` kept.

UX budget: add a project at most 4 clicks (was 5); Fill from my resume at most 3 clicks (was 4); Resume tab (edit) under 120 words; Profile view under 120 words above the fold.
Out of scope: auto-fill of an empty profile with Undo (to consider, see question 2); month/year single field.
Gate rows targeted (7): Profile (view) words; Fill review words; Fill done words; Fill review changed entry words; journey 6 clicks; journey 7 clicks; journey 8 clicks.
Touches: `profile/fields.tsx`, project form, `ProfileEditor.tsx` (header lines ~630-680, forms), `ResumeImportCard.tsx`. Shares `ProfileEditor.tsx` with story 2 (only the form arrow): merge 2 first or coordinate by function.

## How

| Story | Role | Order | Parallel? | Files shared with | Risks |
|---|---|---|---|---|---|
| 1 | backend-dev | 1 | Alone first; flaky test can run beside | none | Inverse ops on hand-edited text; migration-free by design (no new columns), confirm; flaky cause may be a real race |
| 2 | frontend-dev A | 1 (with story 1) | Parallel with 1 and 6 | 3, 6 | Origin hint stale or leaking across sessions |
| 6 | frontend-dev B | 1 | Parallel with 1, 2 | 2 (`ProfileEditor.tsx`) | Fill tests are strict about "no overwrite" |
| 3 | frontend-dev A | 2 (after 1, 2) | Parallel with 5 only after the job page route and landing contract are fixed | 4 | Largest; layout on the phone; one-step failure paths |
| 5 | frontend-dev B | 2 (after 1, 6) | Parallel with 3 | 2 (BackLink) | Prepare takes about a minute; progress must live on the job page |
| 4 | frontend-dev A | 3 (after 3) | Sequential | 3 | Wrong state on fast toggles |

Sequential chains: 1 then 3 then 4; 2 before 3; 1 and 3 before 5's landing. Disjoint and parallel: 2, 6 and 1 on day one; 3 and 5 next.

## Left out on purpose
- Auto-fill of an empty profile with Undo; assisted apply; paid services; a breadcrumb trail; new Interview prep features; the Fill done link is in, the month/year field is out.

## UX exceptions (47 expire at this sprint's gate)
- **Targeted: 29 rows** (stories 3, 5, 6 above). The Tailor-form, Tailoring-review, Tailored-resume-made and Tailor-panel rows may disappear when the screens change; the tester re-measures and the dev removes cleared rows from `ux-budgets.json`.
- **Not targeted: 18 rows**, no story clears them: journey 1 (clicks, scrolls, fields); journey 3 fields; journey 5 (clicks, scrolls, fields); journey 7 and 8 fields; visitor preview screens (Start page, Find jobs preview, Jobs found x2, Listing opened x2); Find jobs results x2; Your preparation words. Need a decision (question 1).

## Open questions for the owner (max 4)
1. **The 18 rows no story targets** (visitor path, Network journey, profile form fields): renew them with expiry Sprint 05 and a named story, or add a story for them here? Recommended: renew for Sprint 05 and plan the visitor path and Network rows there; this sprint is already full.
2. **Empty profile fills from the first resume at once, with Undo** (the "unfair advantage"): in this sprint or later? Recommended: later (Sprint 05). It changes data without review, so it should follow cut 2 and a real test.
3. **"Prepare reply & open the job" takes about a minute of AI work.** Go to the job page at once with "Writing your reply" shown there, or wait on the email tab? Recommended: go at once; the job exists first, so nothing is lost if the AI fails.
4. **Sprint 04 inputs:** five untracked files sit in the project root (the P0 copy pack, app and subscription plan, learning synopsis prototype, role skill graphs seed, synopsis free-preview spec). May I move them under `.squadwright/product/` and commit them? Recommended: yes; none are read by the build.

## Owner decisions at the gate (2026-12-15)
- The 18 untargeted UX rows are renewed to Sprint 05.
- **"Prepare reply & open the job": wait, then go.** The email row shows progress until the reply is written, then lands on the job page's Reply view. This overrides the "go at once" recommendation.
- No empty-profile auto-fill: the review always shows.
- The owner's root documents are committed as edited copies in `.squadwright/product/owner-docs/`, with personal details removed.

## Story 7 (added 2026-12-16, owner): job type
- **Find jobs:** a switch **All · Full time · Contract · Part time · Internship**, with counts per type, from each listing's `employmentType`. Temporary and unstated types show under All only.
- **Profile > Target role:** "Looking for:" with the same five choices (All = no preference). It sets Find jobs' starting choice and Home "New for you".
- **Search:** when a preference is set, the search asks the listings service for that type (e.g. full-time only), so results are more of that type rather than filtered down. Employer-board jobs are filtered by their stated type. Listings with no type stay under All.
- **Data/API:** one additive profile field (migration) plus a search parameter; existing callers are unaffected.
- **Tests:** counts, switching, the preference default, the search parameter sent (stubbed provider), axe.
