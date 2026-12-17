# Sprint 04 backlog: flow v2, part 1 (planned 2026-12-16)

Goal: `goal.md`. Design: `design/flow-v2/notes.md` (N§n = its section), mockups beside it.
Owner decisions held: four places Today | Jobs | Prepare | Me; Network under Me > People, each job keeps its People tab; **the tailoring review step stays** (one-tap tailoring is dropped, so notes story 6 shrinks); Sprint 04 now, synopsis moves to Sprint 06, AI search Sprint 05.
Standing rules: one persimmon action per screen; tabs or side by side; no invented data; drafts only (never send); never apply for the user; every old URL redirects; every feature keeps working (N§2 is the checklist); no paid service; **every story keeps the full Playwright suite (319) green**.
File names come from the design notes and the Sprint 03 summary; devs confirm paths with Grep.

## Split: Sprint 04 and 04b

| In Sprint 04 | Moves to 04b |
|---|---|
| Notes 1+2 shell and routes (with thin Jobs, Prepare, Me hosts) | 3 one Jobs list, 4 search sheet |
| 5 one job page (stage track, next-step card, tabs, side column) | 6 reduced to the return prompt only |
| 8 Today | 7 email "Tailor & draft reply" as one action, "Yes, I sent it" |
| Cuts 3 and 4, the 9 above-the-fold rows | 9 Prepare in full, 10 Me in full (People merge, Email words cut) |
| Test share of each story | 11 remaining journeys and budget rows |

Why: 1, 2 and 5 fix the bar and give every job one page; that is already shippable. The one list (3) and the search sheet (4) rebuild the biggest screens and the server query, and cannot share a sprint with 319 route-bound tests.
Interim in 04 (thin hosts, no new design): **Jobs** hosts the current My jobs with its tabs (Mine | From your email | Search, the existing Find jobs content as a tab); **Prepare** hosts Interviews | Learn tabs around the existing pages; **Me** is an index of links to Profile, Resumes, People (the existing Network), Portfolio, Email, Appearance, Account, Sign out. All features stay reachable from day one.

## Priority

| # | Story | Value | Reach | Conf. | Effort |
|---|---|---|---|---|---|
| 1 | Four-place shell, routes and redirects (notes 1+2) | 5 | 5 | 4 | M |
| 2 | One job page for every job (notes 5, cut 3) | 5 | 5 | 3 | L |
| 3 | Today (notes 8) | 4 | 5 | 4 | S |
| 4 | Above-the-fold cuts: Find jobs phone search (cut 4), People pages | 4 | 4 | 4 | S |
| 5 | Journeys, budgets and Playwright for the new routes (notes 11, share) | 4 | 5 | 4 | M |

## Story 1. Four-place shell, routes and redirects
As anyone, I want four clear places and the same bar on phone and desktop, so that I always know where things are.

Acceptance criteria
- Given a phone (390x844), then the bottom bar has 4 items: Today, Jobs, Prepare, Me. Current place is peach. Today carries the only count (butter). No top brand strip; the page title is first. The bar hides while a sheet or the keyboard is open.
- Given desktop (1440x900), then Today, Jobs, Prepare sit in the bar and Me is the person's pill at the right; the theme switch is in Me > Appearance.
- Routes: `/today`, `/jobs`, `/jobs/{id}`, `/prepare`, `/me`, `/me/profile`, `/me/resumes`, `/me/people`, `/me/portfolio`, `/me/email`, `/me/appearance`. Old to new, all permanent (client redirect, query and hash kept): `/home`, `/find-jobs`, `/find-jobs/{id}`, `/job-emails`, `/interview-prep`, `/network`, `/learn...`, `/portfolio`, `/profile`, `/resumes...`, `/settings...`. Public `/p/{slug}`, About, privacy, terms and sign-in stay as they are.
- Given a signed-out visitor opens an old signed-in URL, then sign-in, and after it the new page.
- Given an old URL inside a morning email or a Gmail draft already sent, it still lands on the right page (check the server's email templates for hard-coded paths and update them to new routes).
- `lib/navTrail.ts` labels and back-arrow fallbacks use the new names; Learn lesson pages keep their own arrows.
- Nothing in N§2 is lost: each row has a reachable home (a test per row group, listed in the build notes).
- Accessibility: bar is a `nav` with labelled items and `aria-current`; the count is in the accessible name ("Today, 3 need you"); focus order unchanged; 44 px targets.

UX budget: any place is 1 click from any page; the bar has 4 items; phone first screen has 0 extra scrolls to reach the bar.
Out of scope: the one Jobs list, the search sheet, Me and Prepare redesign.
Gate rows cleared: none directly (shell). Removes the congested phone bar.
Touches: `AppShell` (including `PROFILE_PAGES`), router, `navTrail.ts`, nav label strings, the theme switch, new thin Me and Prepare pages, server email templates (links only). Backend: none except link templates. Shares `AppShell`/router with everything: land first, alone.

## Story 2. One job page for every job
As someone looking at any job (found, from email, pasted or saved), I want one page with one next step and one place to change its stage, so that I never wonder where to go.

Acceptance criteria
- A listing opens the same page as a saved job (unsaved state: "Not in your list yet" under the track). A job is kept the moment I act on it (tailor, reply, apply, prep, Save for later). "Add to My jobs" is gone as a step; "Save for later" and "Not for me" are quiet links.
- Tabs **Job | Resume | Reply (named Note for a job not from email) | People | Prep**; on desktop a side column (Where it stands, People). Default tab follows the stage (N§3). Tabs use `role=tablist`, arrow-key support; the back arrow ignores tab changes.
- **Stage track** under the title (Saved, Tailored, Applied, Interview, Offer) is the only manual status control; tapping Interview asks for the date. Actions move it on their own (tailor made: Tailored; "Yes, I applied": Applied). The Status select and "Yes, I applied" as a separate control are removed. "Not going ahead" and Delete are in the ... menu with Undo; a closed job leaves Saved into a "Closed" filter.
- **Next-step card**: exactly one filled button per stage (N§3 table). New or Saved: Tailor my resume (search or pasted) or the existing email action (Prepare reply & open the job, until 04b). Tailored: Apply on {site} (opens their site in a new tab) or Open the draft in Gmail. Applied: Write a follow-up when due, else Start interview prep. Interview: Practise the next question. Offer: Write a reply (draft only). Copy on the card says nothing is sent and nothing is applied for you.
- **The tailoring review stays.** Tailor my resume proposes; every change is listed before the file is made; Create and preview, Adjust changes and Undo behave as in Sprint 03. The review sits in the Resume tab, not a long stack: the set-up form is folded (cut 3) so the proposed changes and the one filled button show first.
- "Tailored" is derived from an existing tailored resume; no new status values, no migration unless the architect finds one is needed (decision card then).
- Match and pay chips show only data the app holds: a match count only after Analyze has run (it runs on open if it is already free of cost, else on tap); pay only if the listing has it; "asks for your rate" only if the stored reply's notes say so; otherwise nothing.
- Given a listing that has expired, the page shows what was stored when opened plus "This listing may be closed"; the snapshot is stored on open without creating a job.
- Given AI is off or over its allowance, Tailor says so, keeps the job, and offers Save for later.
- No sending, no applying on the user's behalf. Drafts only.
- Empty and error states for every tab (no email, no people, no prep).

UX budget: search job to tailored resume at most 3 clicks, 2 pages, 0 fields from Jobs; email job at most 3 clicks from Today; at most 1 filled button per tab and per screen; filled button above the fold at 390x844 and 1440x900; words above the fold at most 120 on every tab.
Out of scope: the one list, return prompt (04b), one-tap tailoring (rejected), assisted apply.
Gate rows targeted (about 19 exceptions and all 9 above-the-fold rows that can't be excepted): Listing opened (preview) fold; Tailoring review fold, primary_actions, words; Job page with the proposed changes words and fold; Job page tailored resume made words; Tailored resume made primary_actions and words; Reply tab primary_actions, words and fold; Recruiters tab words; Job page Next steps row primary_actions; Job page Interview prep tab primary_actions and words (147 over 120); Tailor form rows (pre-filled, resume chosen, from a listing; primary, words); My jobs Tailor panel rows; journeys 2 and 10 fields (0 fields); journey 9 fields are left to 04b.
Touches: `PositionDetail.tsx` (split into tab components), `JobResume.tsx`, `TailoringPanel.tsx`, `TailoringReview.tsx`, Reply and Recruiters tab components, the listing page (now the same page), the stage control, `lib/navTrail.ts` (arrow). Backend: stage change with interview date through the existing status path; the job view for an unsaved listing (stored snapshot); confirm `from-listing` still creates on first action and stays idempotent. Backend contract first, then frontend.

## Story 3. Today
As someone opening the app, I want one next thing and what is new, so that I start in one tap.

Acceptance criteria
- `/today` shows one "next" card with the only filled button, then Needs you and New for you (tabs on the phone, columns on desktop), using the Sprint 02/03 Home data (nothing new stored). The stage strip counts real jobs per stage.
- Given nothing needs me, then one empty state with the one action (Find jobs) and no filled buttons elsewhere.
- Given a new email lead is the top item, the card's button opens that job page (the tailor-and-draft one-tap is 04b).
- Today's count in the bar equals needs-you plus new (shows 9+ above 9) and matches the page.
- Words above the fold at most 120 at 390x844; no invented counts.

UX budget: 1 filled button; top item to its job page in 1 click.
Out of scope: pull to refresh, notifications.
Gate rows cleared: Home (signed in) words 121; My jobs (history) words 132 (the list now opens under Jobs with a trimmed intro).
Touches: `HomePage.tsx` becomes Today, the bar count, a small server count if Home data needs one. Disjoint from story 2 after story 1.

## Story 4. Above-the-fold cuts
As someone on a phone, I want the main action visible without scrolling on search results and the people pages.

Acceptance criteria
- Cut 4: on the phone, the filled Find jobs search collapses to one line ("Platform engineer · Remote · Change") after a search so the first result and its action show; "Skills, keywords and sort" stay behind a link. Every field and the daily search count are kept.
- Recruiter results, Contact open and Message written (people pages): the main action is above the fold at 390x844 (shorter intro, sticky action).
- Keyboard and screen reader unchanged; no feature removed.

UX budget: first result action above the fold at 390x844; words at most 120.
Out of scope: the search sheet (04b), the People merge into Me (04b).
Gate rows cleared (5 fold rows, which can't be excepted): Find jobs results (card with its buttons) fold; Find jobs results fold; Recruiter results fold; Contact open fold; Message written fold.
Touches: `FindJobs.tsx`, Network recruiter results and contact components. Disjoint from stories 2 and 3. Shares the Find jobs tab host with story 1 (merge 1 first).

## Story 5. Journeys, budgets and the Playwright migration
As the team, I want the suite and the gate to follow the new routes, so that nothing regresses.

Acceptance criteria
- First, before stories 2 to 4: one route and nav helper module for the specs (labels and paths in one place); the old URL tests keep passing through the redirects, and each old route has a redirect test (hash and query kept).
- Per story, the dev updates that story's specs in the same change; the full suite (319 plus new) is green before each story is accepted; no skipped tests; no loosened assertions to pass.
- New journeys: Today to a tailored resume (search and email), Today to Applied, a profile route, a Prepare route, Me > People, redirect smoke for every old URL.
- `ux-budgets.json`: remove exceptions for rows that pass; rows that remain get a Sprint 05 expiry with a decision row; no above-the-fold row is excepted (not allowed).
- Gate preview run and posted; the 16 rows exposed when Sprint 02 exceptions expire are listed with their story.

UX budget: n/a. Out of scope: browser tests in CI (owner said not now).
Touches: `apps/web/e2e/**`, `ux-budgets.json`, journey scripts. The helper part goes first; the rest is per story.

## How

| Story | Role | Order | Parallel? | Files shared with | Risks |
|---|---|---|---|---|---|
| 5a helper | frontend-dev | 1 | Beside the backend contract | e2e only | Hidden label assertions |
| 2 backend | backend-dev | 1 | With 5a | none | Unsaved listing snapshot; stage change with date |
| 1 | frontend-dev A | 2 | Alone (touches shell and router) | all | Broken deep links, email links, signed-out redirect |
| 2 frontend | frontend-dev A | 3 | With 3 and 4 | 4 (nothing), 1 | Largest; phone layout; tab default per stage |
| 3 | frontend-dev B | 3 | With 2 and 4 | 1 | Count mismatch |
| 4 | frontend-dev C (or B after 3) | 3 | With 2 and 3 | 1 (tab host) | Cuts must not hide fields |
| 5b | tester | after each | Sequential per story | all | Suite flakes (the DB is on the Windows host over Tailscale, 30 ms per query) |

Sequential chains: 5a, then 1, then {2, 3, 4}. 2's backend must land before 2's frontend.

## Risks
- The 319 tests: redirects protect old-URL tests but nav-label tests break; the helper first limits the damage. Run the suite after each story, not at the end.
- Interim hosts (Jobs tabs, Me index) are plain; the owner sees a half-redesign until 04b. Keep them clean, not styled twice.
- Stage rename ("Saved" as filter and stage): rename the filter "Mine" if testing shows confusion.
- Return prompt and one-tap are deliberately absent; Apply no longer has the "Did you apply?" help until 04b, so keep "I applied another way" visible.
- Morning email and sent Gmail drafts carry old links: redirects must stay (no expiry).
- Backend: no migration planned; if the stage needs one, decision card first (add-only).
- Security: redirects must not become open redirects (only same-origin paths); the unsaved snapshot is per user.

## Mockup data check (no invented data)

| Mockup shows | Backed by | Verdict |
|---|---|---|
| "8 of 10 skills" on rows and Job tab | Analyze result, only once run | Job page only after analysis; rows only in 04b and only for analysed jobs |
| "Asks your day rate", "asks yours" | Reply "Before you send" notes (Sprint 03) | Only when a stored reply says so; else dropped |
| "$165k-$185k" | Listing pay field | Only when present |
| "4 of 12 questions practised", prep progress bars | Not known to be stored | Dropped unless practise state exists (04b check) |
| "sent from your Gmail" on Applied | The app only drafts | Reword: "You said you sent it" |
| "they list it in the posting" under a question | Not known to be stored | Dropped |
| Stage strip counts, Today count | Real job and reminder data | Kept |

## Open questions for the owner (max 4)
1. **Ship Sprint 04 on its own (thin Jobs, Prepare and Me hosts) or hold until 04b?** Recommended: ship it. It fixes the phone bar and gives every job one page; 04b then unifies the list.
2. **Mockup data above:** drop what the app does not hold (match counts on list rows, practise progress, "asks your day rate" without a reply note, "sent from your Gmail" reworded). Recommended: approve.
3. **Bar count on Today:** needs-you plus new, shown as 9+ above nine. Recommended: yes.
4. **Old links:** keep every redirect permanently (morning emails and Gmail drafts already out). Recommended: yes, no expiry.
