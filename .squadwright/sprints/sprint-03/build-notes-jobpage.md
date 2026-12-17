# Sprint 03, story 3: one job, one page (build notes)

## What the job page is now
| Part | Wide (>= 960px) | Phone |
|---|---|---|
| Resume, Reply, People | blocks under one **Overview** tab, two columns (Resume, People, Interview prep stacked left; Reply right, tallest). A job that came from an email puts Reply first, on the left | one tab each |
| Interview prep | a small block in Overview (ready count + **Open**, or **Prepare**); the preparation itself is the "Interview prep" tab | the "Interview prep" tab (the full view) |
| Deep tabs | Match, Tailor, Interview prep, Job description, Email (only for an email job) | same, after the blocks |

- **Header:** title, `Came from email (Dana Lee, today)` (else `Added today`), then one slim row: the **one filled button** (`next-step`), "Apply on X" (quiet unless it is the next step), Status, and "Yes, I applied". **Analyze** and **Delete** are quiet buttons. The filled button is hidden on the deep tabs, which have their own.
- **Next step (`lib/jobPage.ts nextAction`, unit tested):** email job with no reply: "Write reply" (inside the Reply block); no tailored resume: "Tailor my resume"; changes proposed: "Review changes"; resume made and stage Saved with a posting: "Apply on ..."; otherwise "Prepare for the interview" while there is none; offer or closed: none. Apply and Prepare are never filled together.
- **Opens on:** Overview; Reply for an email job; Tailor when the address says so (`#tailor`, `?generate=1`) or when changes are waiting for a yes (a job not from email). Hash names kept (`#reply`, `#prepare`, `#match`, `#description`; `#recruiters` now means People).
- **Resume block:** tailored resume name, **Download Word**, **Preview**, **Edit in full editor**, "2 of 3 changes used" and **Adjust >**. Story 4's hook: `JobResumeBlock` prop `onAdjust` (today it opens the Tailor tab; `data-testid="resume-adjust"`). `TailoringPanel` has a new `onTailoring` callback that feeds the block; `TailoringReview.tsx` is not touched.
- **Reply block** (`JobReply.tsx`): an email job brings its email (collapsible, open until a reply exists), the reply is written from it with its sender and subject (nothing to paste); stored reply with To/Subject/Message, **Copy reply**, Open in Gmail, mail app; "A draft is waiting in your Gmail" + **Open Gmail draft** (Gmail's drafts folder); "Resume attached: name" + **Download resume**; **Before you send** lists the gaps. Unreadable email: a notice and the paste box. Other jobs: the paste box as before. "Your details for replies" is a closed disclosure.
- **People block:** `JobRecruiters compact`: the contacts for this job with Write and Open in Network, **Find recruiters** (opens the search) and **Add someone**.
- **Find jobs / listing "Tailor my resume":** one call (`POST /positions/from-listing`) through `lib/tailorListing.ts`, lands on `/jobs/{id}#tailor`; a job already tailored just opens; if no changes could be proposed the person stays on the listing with the reason, "Open the job" and (no base resume) "Go to your profile". The second form is gone for this path. Home's "New for you" Tailor button still uses the My jobs panel (not in this story's files).
- **Prepare reply & open the job (story 5):** its row calls `POST /mail/leads/{id}/prepare`, waits, then goes to `/jobs/{id}#reply`; the job page opens on the Reply block (tested with the landing, not the click, which is story 5's).
- **Race fixed on the way (find-jobs "Prepare" test):** Prepare and Tailor on a listing now read the person's jobs fresh (`freshSaved`) before deciding whether a job is already kept, so a click before the page's own list arrived no longer makes a second job. No AI call was added to Prepare (going through `from-listing` would have started a proposal).

## Existing assertions changed on purpose
| File | Test | Change |
|---|---|---|
| `jobs.spec.ts` | position validated/saved: tab list | `Overview, Match, Tailor, Interview prep, Job description`; Overview selected first (was Match first); keyboard walk adjusted; Reply and People are blocks, found on Overview |
| `jobs.spec.ts` | reply from the pasted email | opens the "Your details for replies" disclosure before filling Work authorization (also after reload) |
| `jobs.spec.ts` | generate runs every step (phone axe) | scrolls to the top before the phone axe check (the status select sat half under the sticky brand strip; target-size counts that as obscured) |
| `profile.spec.ts` | tailored end to end | after reopening the job, clicks the Tailor tab (a job with its resume made opens on Overview, whose Resume block has the download) |
| `find-jobs.spec.ts` | listing straight into tailoring (2 places) | one step: lands on `/jobs/{id}#tailor` with the proposal (was the My jobs form); seeds a base resume; deletes the job |
| `find-jobs.spec.ts` | next steps | "Reply to the recruiter" button replaced by the Reply block being visible on Overview |
| `network.spec.ts` | job page Recruiters (2 tests) | People block: Find recruiters inside the block (no Next steps button, no Recruiters tab) |
| `back-arrows.spec.ts` | 2 tests | a tab click on the job uses Match; People needs no click |
| `e2e/journeys/flows.journey.ts` | F1, F2, F5 | F1 tailor is one step; F2 uses the email tab and "Prepare reply & open the job"; F5 uses the People block. `j2`, `j4` journeys still describe the old two-form and tab flows: for the UX tester to re-record |
| `helpers.ts` | new `seedBaseResume` | helper only |

## Tests
- `e2e/job-page.spec.ts` (16): blocks side by side and the deep tabs; email job landing (header, reply, draft, resume to download, in the first screen, no paste box, Email tab); email with no reply yet (prefilled, one filled "Write reply", request carries sender, subject, body); unreadable email; pasted job; Resume block (download, edit, "2 of 3", Adjust, Preview); Resume block empty and waiting; People block; Prep block (Open, Prepare); one filled button by state; phone tabs; axe light and dark x desktop and phone (email job, then a second tab each).
- `src/lib/jobPage.test.ts` (9).
- Not covered in e2e: the Find jobs one-step with the real API is covered by the two changed `find-jobs` tests (real `from-listing`); the failure path was seen live (no base resume: job kept, message, links) but has no assertion of its own.

## Gate rows (targeted) I can measure
Not measured by the UX tester run (needs its journeys, which still use the old flows). Measured here: Find jobs to the tailored job page = 2 clicks (Tailor on the card, then Create and preview), 1 page change after the results (was 6 clicks, 4 pages); primary buttons on the Overview = 1 (asserted); job page words and fields to be measured by the UX run after `j2` and `j4` are re-recorded.
Home first row (120 words) and the My jobs Tailor panel rows were not touched here.

## Risks and notes
- Floating ordering in `find-jobs.spec` "next steps": two listings with equal posted times can swap card order (one failure in 5 runs, passes on rerun); pre-existing.
- On a wide screen the Interview prep summary and its tab both exist; the tab is the full view.
- Jobs opened with changes waiting go to Tailor, others to Overview.
- Shots: `shots/after/job-page-overview-desktop.png`, `job-page-email-{desktop,phone}-{light,dark}.png`.
