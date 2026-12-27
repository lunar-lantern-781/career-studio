# Sprint 04b backlog: flow v2, part 2 (planned 2026-12-17)

Goal: `goal.md`. Sources: sprint-04 backlog split table, sprint-04 summary (slipped items), `ux-gate.txt` (22 OVER rows), decisions 2026-12-17, `design/flow-v2/notes.md` (N§n).
Standing rules unchanged: one filled button per screen; tabs or side by side; no invented data; never apply for the user; every old URL still redirects; no paid service; full Playwright suite green after each story, no skips, no loosened assertions. **Changed rule (decision 2026-12-17): the app sends only the one reply the person previewed and pressed Send on.**

## Priority (owner's order)

| # | Story | Value | Reach | Conf. | Effort |
|---|---|---|---|---|---|
| 1 | Quick actions on Today | 4 | 5 | 4 | S |
| 2 | Send a job-email reply on the person's click | 5 | 3 | 3 | L |
| 3 | One Jobs list, search sheet, return prompt, email one-action | 5 | 5 | 3 | L |
| 4 | Me in full and the visitor free-try screens | 4 | 4 | 3 | M |
| 5 | Gate rows closed: budgets, journeys, tests | 4 | 5 | 4 | M |

## Story 1. Quick actions on Today
As someone opening the app, I want Tailor a resume, Search jobs and Check my email in plain sight on Today, so that my three main jobs are one tap away.

Layout: options are being drawn in `design/today-quick/` (empty at planning time). **The owner picks one at a gate before any build; frontend does not start until the pick is in decisions.md.** Criteria hold for any layout:
- Given Today at 390x844 and 1440x900, then all three actions are visible without scrolling, each with a label of at least 3 words-or-fewer plain text, 44 px targets, in the bar's place-free body (not in the bottom bar).
- Search jobs opens the search (sheet once story 3 lands; the Jobs search tab until then). Check my email runs the existing check and shows "Checked just now" or the error in place; if Gmail is not connected it goes to Me > Email. Tailor a resume opens the tailor start: choose a job, or paste one.
- Given the top "next" card has the only filled button, then the three quick actions are not filled (outline or quiet) unless the owner's layout makes the next card the only filled one another way. One filled button per screen holds. If the owner's pick needs a second filled button, that is a budget exception decision card, not a silent change.
- Given nothing needs me (empty Today), the three actions still show; Find jobs empty-state action is one of them, not a fourth button.
- Given AI is off or over allowance, Tailor says so and offers paste/save; Check my email while offline shows an error with Retry, no dead end.
- Words above the fold at most 120 at 390x844 including the three labels (Home row 121 is cleared in 04; do not regress). Accessibility: labelled buttons, focus order top to bottom, no icon-only buttons, contrast AA, bar count unchanged.
UX budget: each action 1 click from Today; Today still 1 filled button; words at most 120; 0 scrolls to reach the three.
Out of scope: customising or reordering actions, a floating action button, notifications.
Owner: frontend-dev (backend none; reuse the existing email check and tailor start). Risk: layout choice delays start; word budget. Parallel: waits only on the layout gate; disjoint from story 2 backend; shares `TodayPage` with story 3's return prompt (merge 1 first).

## Story 2. Send a job-email reply on the person's click
As someone who got a job email, I want to preview the reply, change it, and send it myself with my tailored resume attached, so that I can answer in one place.

Acceptance criteria
- Given a stored reply and a tailored resume, then the Reply tab shows a preview (To, Subject, body, attachment name) and two choices: **Send** (the one filled button) and "Leave it as a draft" (quiet, as today). Nothing is sent without Send.
- Given the person edits the body or subject, then Send uses the edited text. To is read-only text.
- Given Send, then a confirm line names the recipient ("Send to name@example.com?") with Send and Cancel; the second press sends.
- Given success, the stage moves to Applied with "You said you sent it" wording replaced by "Sent from your Gmail at {time}"; the page shows the sent message and the attachment; Send is gone. Failure shows the reason and keeps the text; the person can retry or save as a draft.
- Given no tailored resume yet, then Send is disabled with "Make the tailored resume first" and the one action offered is Tailor. Given Gmail is disconnected or the compose permission was not granted, then the page says so with one action to reconnect in Me > Email.
- One reply at a time: no batch, no "send all", no automatic send, no scheduled send, no send from Today or the morning email. The morning email still only links.
- The privacy page and the Gmail copy in Me > Email say the app sends only the reply the person previews and presses Send on, and still never applies for jobs. The page text ships in the same release as the feature (release blocker).

Security acceptance criteria
- **Scope.** `gmail.compose` is already requested (`GmailClient.DraftScope`) and Google's own wording is "manage drafts and send emails", so sending needs no new scope and existing users do not re-consent. Do not add `gmail.send` or `gmail.modify`. To verify (architect, from Google's current scope table, not verified with my tools): whether the existing verification submission's stated use ("drafts only") must be updated and re-submitted because sending is now an actual use. Treat this as a release blocker until answered. See decision card below.
- **Recipient.** The server derives To from the stored original sender (Reply-To if present, else From) of that job email, for the signed-in owner's own record. The request carries no recipient field. Given a request body with a recipient, a different job-email id, or another user's id, then 400/404 and nothing is sent. Header injection: the subject and body are stripped of CR/LF in headers; attachment name is generated by the server.
- **Idempotency.** The Send request carries a client key; the server stores one send record per (user, job email, key) and a unique constraint per job email/reply version. Given a double click, a retry, or two tabs, then one message is sent and the second call returns the first result. A crash after send but before save does not resend (record "sending" first; ambiguous state shows "check Sent in Gmail", no auto-retry).
- **Rate limit.** At most 5 sends per user per hour and 20 per day (proposed; confirm), checked server-side; over the limit shows the time to wait. Also per-job: one successful send per reply version.
- **Audit.** An append-only record per attempt: user, job email id, recipient, subject, attachment id, Gmail message id, outcome, time, client key; not the body. The person can see "Sent" in the job page; the owner can query it. Retained 12 months (proposed).
- **No sending in tests.** Production code goes through one `IMailSender` interface; the test host registers a fake that records calls and cannot reach Gmail; a test fails if the real sender is registered in the test environment; Playwright runs against the fake. Real send is verified once by hand with a test mailbox, owner present.
- Tokens, bodies and resume text are not logged. The sent resume is the person's own tailored file, access-checked by owner id.
- Edge: recipient is a no-reply address, or the sender is the person's own address: show a warning with Send still allowed after the confirm line (no hidden block).

UX budget: from the job page with a ready reply, send in at most 3 clicks (open Reply, Send, confirm) and 0 extra fields; Reply tab one filled button (clears the Reply tab primary_actions exception); words above the fold at most 120 on the tab.
Out of scope: sending anything other than a job-email reply (no follow-ups, no recruiter messages, no cover letters to new people), bulk, scheduling, attachments other than the tailored resume, undo send.
Owner: backend-dev first (sender interface, send record, limits, audit, endpoint, consent/scope check), then frontend-dev (preview, confirm, states, privacy and Me > Email copy). Risks: Google verification wording; ambiguous send state after a timeout; replying to the wrong address (Reply-To rules); real mail in tests. Parallel: backend runs with story 1, 5 helper work and story 4 backend; frontend after backend contract, beside story 3's frontend only if the Reply tab files are split (they share `ReplyTab`; merge story 3's email one-action first or fold the two together).

Decision card (owner): Gmail scope. Recommended: keep `gmail.compose` (no new scope, no re-consent), update the Google verification justification and the privacy page before release. Alternative: none that is smaller; `gmail.send` is a second restricted scope and would force every user to reconsent.

## Story 3. One Jobs list, search sheet, return prompt, email one-action
As someone with many jobs, I want one list with a status and a delete on each row, one search sheet, a prompt when I come back from applying, and one action for an email job, so that I stop hunting for controls.

Acceptance criteria
- **One list.** `/jobs` shows listings, email leads, pasted and saved jobs in one list with a source tag (Search, Email, sender, Pasted), a red dot while new; filters All, Search, Email, Saved, Closed; kind-of-job chips. Every row opens the job page (N§1, §3). On a row the stage can be changed (select or the stage track compact) and deleted (with Undo); changes match the job page track. Given no jobs, one empty state with the Search action. Given 100+ jobs, the list pages or loads more, no sideways overflow.
- **Search sheet.** Search opens a sheet with tabs Search | Paste a job; all current fields stay (title, keywords behind "Skills, keywords and sort", location, remote, posted, kind of job, sort, daily search count). After a search the sheet collapses to one line ("Platform engineer, Remote, Change") so the first result and its action show at 390x844. The bar hides while the sheet is open; Esc and the back gesture close it; focus returns to the opener.
- **Return prompt.** Given the person opened Apply (their site) or the Gmail link, then the next time the page is in view the next-step area shows "Did you apply? Yes, I applied | Not yet"; Yes moves to Applied; "I applied another way" stays visible. Misfire is safe: Not yet changes nothing; the prompt shows once per visit and not for jobs already Applied. No auto-status without a click.
- **Email one-action.** Email job: "Tailor & draft reply" runs tailoring and the reply in one action and lands on Reply with a progress state (the wait is about a minute); the tailoring review stays (decision: not one-tap). After story 2, the same page offers Send. "Yes, I sent it" moves to Applied only when the person says so for a reply they sent elsewhere; a reply sent from the app records it by itself.
- Match chips only after Analyze; pay only if present (no invented data per sprint-04 check).
- Words at most 120 on the Jobs list, Find jobs results, Listing page, Note tab and Reply view; the filled button is above the fold at both sizes on those screens.
UX budget: search job to tailored resume at most 3 clicks, 0 fields, from Jobs; email job to tailored+reply at most 2 clicks from Today; set a stage on a row 2 clicks; delete 2 clicks with Undo; words at most 120.
Out of scope: pull to refresh, AI search (Sprint 05), match scores on rows without analysis, bulk actions, Prepare in full.
Owner: backend-dev first (one list query with source, seen, dismissed; stage and delete on rows through the existing paths; email one-action endpoint chaining tailor and reply; confirm no migration, else a decision card), then frontend-dev A (list, sheet), frontend-dev B (return prompt, email one-action). Risks: biggest query and screen rewrite; 319 route-bound tests; return prompt misfire; one-action wait. Parallel: list/sheet FE beside return prompt and email one-action FE if split by files; backend beside story 2 backend (different modules). If it does not fit: move return prompt and email one-action to Sprint 05, keep the list and sheet (they clear the rows).

## Story 4. Me in full and the visitor free-try screens
As anyone, I want Profile and People one click closer, and as a first-time visitor I want the free try to be short, so that I reach the result quickly.

Acceptance criteria
- **Me in full.** Me is an index with content beside it on desktop and a list on the phone; People and Profile each reachable in 1 click from the bar's Me (was 2). Me > People holds contacts, recruiters and messages; Email wording cut to the short form; Appearance, Account, Sign out remain. Nothing in N§2 is lost (checklist test).
- Profile: the main action is above the fold at 390x844; "Fill from my resume" at most 4 clicks, "add an experience" at most 5; fields per step kept, no feature removed.
- People: recruiter results at most 120 words above the fold and the main action visible; Message written has its action above the fold (sticky); journey 5 at most 8 clicks.
- **Visitor free try** (no account): jobs for a role, the free try and tailored resume screens (Jobs found, Listing opened, Tailor form pre-filled, Tailoring review, Tailored resume made on a phone): the main action is above the fold at 390x844 and 1440x900; words at most 120 on each; the journey has at most 7 fields in a step and 3 clicks per step. Sign-up is offered after value, not before; nothing sent; resume text not kept after the visit beyond the existing rule.
- Empty and error cases: no profile yet, no contacts, no recruiters found; a failed AI call in the free try keeps the typed text.
UX budget: People and Profile 1 click from the bar; journey 1 at most 7 fields; journeys 5, 6, 7 within the base budget (8, 4, 5 clicks) or an extension with a story to remove it; words at most 120; primary action above the fold.
Out of scope: Prepare in full, Portfolio redesign, new Profile fields.
Owner: frontend-dev (Me, Profile, People; visitor screens); backend only if the visitor flow needs a response change (decision card then). Risks: visitor screens depend on the sign-up flow; Profile forms have many fields (journey 8 fields stay excepted to sprint-05, not in this story). Parallel: all of it beside stories 2 and 3 backend; shares `AppShell` Me host with story 1 only lightly; separate visitor files from story 3.

## Story 5. The 22 gate rows
Acceptance criteria
- Each row below turns green in the next gate run, or stays only as an exception with a decision and a Sprint 05 expiry; **above-the-fold rows cannot be excepted**, so the 9 fold rows must be fixed.
- The five new journeys (Today quick actions, send a reply, Jobs row status/delete, return prompt, Me > People) and a redirect smoke are added; the suite stays green; helper module extended, not duplicated.
- Remove each exception from `ux-budgets.json` the moment its row passes; update the 04 gate decision's list; post the gate preview.
Owner: tester after each story, frontend-dev for the Playwright updates in each story. Risk: rows pass on screens that moved; DB over Tailscale makes runs slow (one heavy suite at a time).

### Gate rows to stories (all 22 mapped; none uncovered)

| # | OVER row | Fixed by |
|---|---|---|
| 1 | Journey 1 fields 8 (budget 7) | 4 (visitor) |
| 2 | Journey 5 clicks 9 (budget 8) | 4 (People) |
| 3 | Journey 6 Profile fill clicks 5 (4) | 4 |
| 4 | Journey 7 add experience clicks 6 (5) | 4 |
| 5 | Journey 10 clicks 4 (3) | 3 (list and sheet) |
| 6 | Jobs found words 130 | 3 (search sheet); also visitor copy in 4 |
| 7 | Listing opened (preview) fold | 4 (visitor) |
| 8 | Tailor form (pre-filled) fold | 4 (visitor) |
| 9 | Tailoring review fold | 4 (visitor) |
| 10 | Tailored resume made words 145 | 4 (visitor) |
| 11 | Find jobs results card words 121 | 3 (sheet) |
| 12 | Find jobs results card fold | 3 (sheet) |
| 13 | Find jobs results words 121 | 3 (sheet) |
| 14 | Find jobs results fold | 3 (sheet) |
| 15 | My jobs Tailor panel open fold | 3 (one list; panel gone) |
| 16 | Note tab words 133 | 3 (email one-action and tab copy) |
| 17 | Recruiter results words 136 | 4 (People) |
| 18 | Message written fold | 4 (People) |
| 19 | Profile (view) fold | 4 (Me in full) |
| 20 | Job page Reply view fold | 2 (preview and Send placement) with 3 |
| 21 | Listing page words 124 | 3 |
| 22 | Settings > Email: Automatic words 176 | 4 (Email words cut) |

Assumption: the preview rows 6 to 10 are the visitor flow (decision text says "visitor flow" and "Tailoring review (visitor, phone)"); confirm against `ux-gate.txt` journey names.

## How

| Story | Role | Order | Parallel with | Shared files |
|---|---|---|---|---|
| Layout pick | owner | gate, before 1 | everything else | none |
| 2 backend | backend-dev | 1 | 3 backend, 5 helper, 4 | none |
| 3 backend | backend-dev | 1 | 2 backend | job queries (different module) |
| 5 helper | frontend-dev | 1 | backends | e2e only |
| 1 | frontend-dev B | 2 (after pick) | 4 | Today |
| 3 FE list and sheet | frontend-dev A | 2 | 1, 4 | Jobs host, FindJobs |
| 3 FE return prompt, one-action | frontend-dev B | 3 (after 1) | 4 | Reply tab, job page |
| 2 FE | frontend-dev A | 3 (after 2 backend and 3 list) | 4 | Reply tab (merge with 3 one-action) |
| 4 | frontend-dev C | 2 | 1, 3 | Me host, visitor files |
| 5 | tester | after each story | sequential | ux-budgets.json |

## Size and what moves to Sprint 05
Five stories, two of them L. Capacity is tight because stories 2 and 3 both rewrite the Reply tab and the test suite is slow. Proposal, in order, if the mid-sprint check says it will not fit: (1) return prompt and email one-action leave story 3 for Sprint 05 (they clear only row 16 and row 20; row 20 is still fixed by story 2, row 16 needs a 04b re-exception with an expiry that is not allowed on fold rows but is allowed on words rows); (2) the visitor free-try screens move last in story 4 but cannot slip because five are fold rows that cannot be excepted. Do not move story 2: it carries a release-day privacy-page dependency and the owner's second priority.

## Risks
- Google verification: changed use of a restricted scope; answer before release (decision card).
- Real email sent from tests or the owner's mailbox: fake sender, one manual check.
- 319 tests plus new, DB relay slowness: heavy runs one at a time.
- Layout gate delays story 1; the other stories do not wait.
- Exceptions expire at sprint-05: rows not green by end of 04b must be re-excepted with an explicit decision (not for fold rows).
