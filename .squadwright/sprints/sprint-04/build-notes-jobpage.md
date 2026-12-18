# Sprint 04, story 2: one job page for every job (build notes)

## What the page is now
| Part | What | Where |
|---|---|---|
| Header | Title, menu "..." (Not going ahead, Delete this job), meta line ("Came from email (Dana Lee, today)" or "Added today"), tags (source, "N% match" only after Analyze) | `PositionDetail.tsx` |
| Next-step card | One filled button for each stage, copy that says nothing is sent and nothing is applied for you | `job/NextStepCard.tsx`, rules in `lib/jobPage.ts nextCard` (unit tested) |
| Stage track | Saved, Tailored, Applied, Interview, Offer. The only manual status control. Tailored cannot be tapped (it follows from the resume: `track.pipeline`). Interview asks the date (optional). Closed is in the menu, with Undo | `job/StageTrack.tsx`, `PUT /positions/{id}/stage` (`api.setStage`) |
| Tabs | **Job** (the posting, Analyze, "What you have / gaps", company research), **Resume** (set-up folded, the proposed changes, the tailored resume with Adjust and Undo, as Sprint 03), **Reply** (**Note** for a job not from an email), **People**, **Prep**. `role=tablist`, arrow keys, a tab change adds no back-arrow step | `PositionDetail.tsx` |
| Side column (wide) | "Where it stands" from dates the person gave, and a way to the people. None on a phone | `job/JobSide.tsx` |

## Next step by stage (the one filled button)
| Stage | Filled | Quiet |
|---|---|---|
| Saved | Tailor my resume (proposes at once) / Review changes when some wait / Write the reply (a job from an email with none yet) | |
| Tailored | Apply on {site} (their site, new tab) or Open the draft in Gmail (an email job with a draft) | Download resume, I applied another way |
| Applied | Write a follow-up (7 days after "applied"), else Start interview prep / Open your interview prep | the other, Download resume |
| Interview | Practise the next question (Start interview prep when none) | Download resume |
| Offer | Write a reply (a draft) | Download resume |
| Closed | none | Undo |
When the tab on show has a filled button of its own (Create and preview, Save while adjusting, Prepare), the card's button is drawn plain, so a page never has two. Default tab follows the stage: Saved Job (Reply for an email job), Tailored Resume (Reply), Applied People, Interview Prep, Offer Reply; changes waiting open Resume; an address naming a part wins (`#tailor`, `#reply`, `#prepare`, `#recruiters` and the older names still work).

## Cut 3: the Tailor set-up is folded
"Set-up for this job" (which resume, length, extra positions, upload) is a closed `<details>` in the Resume tab, open only when there is no resume to start from or an upload failed. The proposed changes and the one filled button show first.

## An unsaved listing is the same page (`FindJobListing.tsx`, `/jobs/search/{id}`)
Same header, card, track ("Not in your list yet") and five tabs (empty states until it is kept). Opening a listing calls `POST /job-search/listings/{id}/open`: the server keeps a copy, so the page opens after the listing expires ("This listing may be closed"); a listing that became a job leads to that job's page. Tailor my resume keeps the job and proposes in one call (with `listingId`); Save for later keeps it; Not for me hides it from what is new with Undo; Prepare and Apply stay as quiet actions. Nothing is made until the person acts.

## Other
- Removed: Sprint 03's blocks and Overview tab, the Status select, "Yes, I applied", the Email tab (the email is in the Reply tab), `JobNextSteps`, `JobBlocks`.
- `TailoringPanel`: `proposeSignal` (the card proposes), `onFilled`, and a "N of M changes used" line; `JobReply`: `writeSignal`; `InterviewPrep`: `onPrep`.
- Interim and not done: the return prompt after Apply is 04b (hence "I applied another way" is always visible); the match/pay chips show only what is held (match after Analyze; pay only on a listing).
- CSS: `styles/d-job2.css`, in `@layer screens`.

## Tests
- `lib/jobPage.test.ts` (13): the card per stage, default tab, derived "tailored", hashes, Note.
- `e2e/job-page.spec.ts` (rewritten, 19 incl. setup): tabs, track and side column; email job landing; email with no reply (the card writes it); unreadable email; pasted Note; Saved to proposed in one click with the set-up folded and one filled button; Tailored (Apply link target and rel, download, applied another way); Applied a week ago, Interview with its date, Offer; Not going ahead and Undo; People and Prep; phone (no side column, card above the fold, one filled button, no sideways scroll); axe light and dark, desktop and phone, over four tabs each; the unsaved listing (track note, Tailor, Save for later, may-be-closed, Not for me with Undo, a listing that became a job).

## Assertions changed on purpose
| File | Change |
|---|---|
| `jobs.spec` | tab list is Job, Resume, Note, People, Prep (Job first, posting visible at once); the keyboard walk follows; Status select replaced by the stage track (503 says "The stage was not changed."); Delete is in the ... menu; the set-up is opened before its checks (and after a reload); the tabs named Tailor, Match, Job description, Interview prep, Reply, Recruiters became Resume, Job, Prep, Reply, People |
| `adjust.spec` | Adjust is opened from the Resume tab's button (the Resume block is gone); "N of M changes used" is the line under "Tailored resume created" |
| `find-jobs.spec` | the kept job: Apply is the card's step once tailored (resume stood in), stage on the track, "I applied another way", reply in the Note tab; posting address checked through the API; salary appears twice (tag and fact) |
| `network.spec`, `back-arrows.spec` | the people are the People tab (`#people`) |
| `job-page.spec` | rewritten for the new page (Sprint 03's block tests are replaced by the tests above) |
| `routes.ts` | `jobTab`, `jobPanel`, `openSetup`; specs use them |

## Gate rows this targets (not measured here)
Listing opened fold, Tailoring review fold and words, Job page with proposed changes, Tailored resume made, Reply tab, Recruiters tab, Job page Interview prep, Tailor form rows: the filled button is in the first screen on a phone (asserted at 390x844); word counts are for the UX run.

## Results
tsc clean; Vitest 407 passed; full Playwright suite (own config, ports 4108/5288) 362 passed, 0 failed.

## Edit a suggested point in place (owner request, 2026-12-17)
- **What:** in the proposal review (Resume tab), every reworded point, new point and the reworded summary has a quiet **Edit** button (accessible name "Edit this point at {where}"). It opens a text box in the row, filled with the current wording; **Save** and **Cancel**; Esc cancels. Focus goes to the box, and back to the Edit button when it closes. Save keeps the text in the page (nothing is sent), shows it, tags the row **Edited**, and ticks the change if it was unticked; **Use the suggestion** goes back. Limits 1000 (point) and 4000 (summary) with a counter from 90%; an empty or too-long text is refused with the reason. Wording is cleaned like the server (a point is one line).
- **Create** sends `edits` only for ticked, editable changes whose text differs from the suggestion (`lib/pointEdit.ts editsToSend`, 5 unit tests). A 422 on `edits` is shown on the edited rows ("Error:" with the server's words) and the proposal stays. After the resume is made, **Edited** shows in the "used" list and in Adjust (where editing is not offered). "Open the full editor" is unchanged.
- **Buttons:** Save, Cancel, Edit and Use the suggestion are plain; Create and preview stays the one filled button. Phone: 44 px targets, no sideways scroll (tested).
- **Files:** `TailoringReview.tsx` (`PointEditor`, `edits`, `onEdit`, `editErrors`), `TailoringPanel.tsx` (state, apply), `lib/pointEdit.ts`, `lib/jobs.ts` (`edited`, `suggested`), `lib/api.ts` (`applyTailoring(..., edits)`), `d-job2.css`.
- **Tests (`e2e/point-edit.spec.ts`, 11 with setup):** only wording has Edit; edit, save (ticks the change), create (body checked: accepted and `edits` only for the edited change), Edited tag after creation and in Adjust, the made resume's preview shows the wording; Cancel and Esc; Use the suggestion (Create then sends no `edits`); empty and too-long refused, counter at 901; a server 422 shown on the row; axe light and dark, desktop and phone, with the editor open and after Save.
- **Honest limit:** the test server has no AI key, so its own proposals only reorder skills (nothing editable). The proposal and the apply call are stood in for, and the "made" resume is a real resume that already holds the wording. That the server writes the edit into the resume is covered by the backend suite, not here.

### Addendum to "Edit a suggested point" (same day, second brief)
The same feature was asked for twice; the first build covered it. This pass added what the second brief named: "Edited" and "Back to the suggestion" are announced through the page's live region; saving an edit of a new point also answers it (an edit says yes); and a test that edits a new point, cancels another edit, creates, and checks the page sends only the new point's wording (`point-edit.spec`, now 12 with setup). Targeted specs (point-edit, adjust, job-page) 40/40; Vitest 422.

## Review fixes (frontend), Sprint 04 code review
| Item | Fix | Test |
|---|---|---|
| M2 | Undo of "Not going ahead" (menu and card) sends `PUT /stage {stage:"reopen"}`; nothing is remembered in the page (`closedFrom` is gone), so it works after a reload; the track shows the restored stage and keeps its dates | `job-page.spec` "Undo ... also after a reload" (interview job closed, reloaded, reopened; request body checked; the dates equal what they were) |
| m3 | A 422 is read per change (`errors["edits.<id>"]`), each message on its own row; the plain `edits` key still maps to all edited rows | `point-edit.spec` "each refused wording is said on its own row only" |
| m5 | `invalidateNeeds()` in `lib/needs.ts` (forgets the cached count and makes the bar ask again at once); called after a stage change, a tailored resume, a reply written, a listing kept or dismissed, and a job kept from a listing | `job-page.spec` "the bar's count is asked for again at once after a stage change" (counts the calls to `/today`) |
| m6 a-d | Reached stages carry hidden "(reached)"; the Interview date box takes the focus and Cancel gives it back to Interview; moving back to Saved from a stage with dates asks first ("This clears the dates you gave for applied, interview and offer. The job and its resume stay."), which is what the server does (moving back to an earlier stage clears the later stages' dates; re-entering a stage keeps its own); a step that cannot be pressed says why in a status line | `job-page.spec` "the stage track: ..." (the aria-disabled step is pressed with `force`, because the tool will not press aria-disabled by itself; a person can) |
| m7 | The edit error has an id and joins the textarea's `aria-describedby` while it shows | `point-edit.spec` (empty wording) |
| m8 | `d-jobpage.css`: the dead Sprint 03 rules (`job-blocks`, `job-block`, `block-*`, `is-email`, `job-block-line`, `job-email-meta`, `job-quick*`) are removed; what is used stays (People tab buttons, Reply tab parts, kind-of-job switch) | `tokens.test.ts` and the build |
| m9 | Email is not a tab of account settings. `/me/email` shows the Email settings directly; `/me/account#email` (and the old `/settings#email`) go on to `/me/email` with the query; a non-owner's account settings have no tabs | `redirects.spec` (new test, and the `/settings#email` case now ends at `/me/email`) |

Assertions changed by design: `job-sources.spec` (the owner's settings tabs no longer include Email), `job-emails.spec` (Email is a page with a heading, not a selected tab; two places), `redirects.spec` (`/settings#email` ends at `/me/email`).

### Rate limit on listing open and dismiss (429 `rate_limited`)
`isRateLimited` and the words "Too many at once. Try again in a minute." are in `lib/api.ts`. A listing page that cannot be opened because of the limit shows that, with Try again, not "This listing is not here any more"; a listing the page already has is shown with a calm note; Not for me on the listing page and on Today's New for you says it too, and the row on Today is put back. Tests: three in `job-page.spec` ("Asked too often"), each standing in a 429 with `Retry-After`.
