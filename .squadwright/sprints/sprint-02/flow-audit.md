# Flow audit: back arrows, flows per job type, tailoring edits, Job emails

Sprint 02, owner-requested audit. Walked in a real browser (Playwright, scripted in `apps/web/e2e/journeys/flows.journey.ts`) at 1440x900 and 390x844, signed in as a fictional account (profile, base resume, 3 saved jobs). Listings, AI answers and Gmail were stand-ins; every secret was blanked. Screenshots: `shots/audit/` (desktop-* and mobile-*). Raw marks per step: `.squadwright/tmp/ux2/audit-*.json`.

Evidence labels: **seen** = observed in the browser run; **code** = read from source, not seen in the browser; **not verified** = could not be tested with my tools.

## 1. Top findings, ranked by effort cost to the person

| # | Finding | Evidence | Fix | Effort |
|---|---|---|---|---|
| 1 | After **Add to My jobs** (and after **Prepare a reply**) on Job emails nothing takes you to the job. The row leaves the "New" list and is folded under "Show the 1 already dealt with"; "Open the job" / "See the reply" are only inside that fold. The tailored resume, the reply and the download all live on the job page. | seen (desktop + phone, `f2-job-emails-06..08`) | After Add or Prepare, keep the row where it is, show "Added" with a primary **Open the job**; after Prepare, go straight to the job's Reply view (section 5) | S |
| 2 | Back arrows always go to a fixed parent, not to where you came from. Job page: always My jobs (even from Home "Needs you", Job emails, Find jobs). Resume: always My resumes (even from a job; this is the owner's complaint). Network: always Home (even from a job's "Open in Network"). Listing: always Find jobs (even from Home "New for you"). The browser's own Back goes to the right place, so the arrow and the browser disagree. | seen (section 2) | One `BackLink` that returns to the previous in-app page, with the fixed parent only as fallback (section 2) | S-M |
| 3 | **Broken link:** the Resume card on the job's Tailor tab links to `/resumes/{id}`, which has no page (only `/resumes/{id}/edit`), so it shows "This page does not exist". | seen (`f1-find-jobs-07`), `JobResume.tsx:99` | Link to `/resumes/{id}/edit` | XS |
| 4 | Accepted tailoring points cannot be undone. After "Create and preview" the review list is read-only ("2 of 2 used") and the server refuses to apply a proposal twice. The only controls are per-bullet **Remove** / **Add a point** in the preview, which edit text but do not touch the record, and "Propose again", which starts over. | seen + code (`TailoringReview.tsx` `editable`, `TailoringManager.ApplyAsync` "already used or replaced") | Proposal in section 6 | M |
| 5 | The Reply tab asks to paste the recruiter's email even when the job came from that email. Add creates the job with the email as its *description* only; the Reply tab stays empty ("The recruiter's email (optional)"). Only **Prepare a reply** writes and stores a reply. | seen (`f2-...-12`), code (`MailManager.AddAsync`, `MailPrepManager`) | Prefill the Reply tab with the email the job came from; show the stored reply first | S |
| 6 | Job emails header is oversized: **Check my email now** is a filled pill and the Promotions switch has its own two-line hint; together they take 488x65 px on desktop and 35% of the phone screen height. | seen, measured (section 7) | Compact versions (section 7) | S |
| 7 | One job's work is spread over four places: job page (tabs Match, Tailor, Reply, Recruiters, Interview prep), Job emails, My resumes (resume view), Network. | seen | One job page that shows resume, reply, people and prep side by side (section 5) | M |
| 8 | Profile edit shows two back arrows at once ("Back to your profile" at the top, "Back to jobs" / "Back to projects" in the card) plus a Cancel button; the My jobs Tailor panel shows "Back to Home", "Back to history" and a second "Back to history". | seen (`f6-profile-03`, `f1-...-04`) | One exit per level | S |
| 9 | Home "Needs you" rows for a saved, untailored job say **Tailor my resume** but link to `/jobs/{id}`, which opens the Match tab, not Tailor. | code (`HomePage.tsx` `needsFrom`; `PositionDetail.tsx` default tab). My browser check of this row did not complete: **not verified in the browser** | Link to `/jobs/{id}#tailor` | XS |

## 2. Back-arrow map

"Today" is what the arrow did when clicked in the run. "Browser Back" is what the browser's own Back did from the same page (seen only where noted).

| Page or state | Arrow says | Today (fixed target) | Entry paths seen | Recommended |
|---|---|---|---|---|
| Find jobs, My jobs, Interview prep, Network, Portfolio, Profile, Settings, Job emails | Back to Home | `/home` | Primary nav or menu (any page); Job emails also from My jobs "From your email" | Top-level pages: keep "Home" as fallback, but **where you came from** first (Job emails opened from My jobs should return to My jobs) |
| Listing `/find-jobs/{id}` | Back to Find jobs | `/find-jobs`; the search and results are still there after returning (seen) | Find jobs card; Home "New for you" | **Where you came from** (Home for "New for you"); fallback Find jobs |
| Job page `/jobs/{id}` | Back to My jobs | `/jobs` from every entry | My jobs list; Home Needs you (interview, follow-up, saved); Job emails (Open the job, See the reply); Find jobs (Tailor, Prepare creates the job then lands here); Network | **Where you came from**; fallback My jobs |
| Resume view `/resumes/{id}/edit` | Back to Resumes | `/resumes` from every entry. Opened from a job's notice link, the arrow goes to My resumes, not the job. Browser Back goes to the job (seen). | My resumes list; job page "Tailored resume" link / "Open the full editor" | **Where you came from**; fallback Resumes |
| Resumes list | Back to Profile | `/profile` | Profile "Your resumes" | Fixed parent (Profile): correct |
| New resume `/resumes/new` | Back to Profile | `/profile` (AppShell `PROFILE_PAGES`) | Resumes list "+ New resume" | Fixed parent should be **Resumes**, the page it came from |
| Network contact opened from a job ("Open in Network") | Back to Home | `/home` (seen: from a job's Recruiters tab, desktop and phone) | Job page Recruiters tab; Home follow-up | **Where you came from** (the job) |
| Interview prep hub | Back to Home | `/home` | Nav | Fixed parent: correct |
| Prep on the job (Interview prep tab) | Back to My jobs | `/jobs` | Find jobs "Prepare for the interview" (creates the job, lands on the prep tab); Home "Needs you: Prepare for it"; job tabs | **Where you came from** (Find jobs listing / Home) |
| Profile edit mode | Back to your profile | Leaves edit mode (asks if unsaved) | "Edit profile" | Fixed (state exit): correct |
| Profile record form (Add job / Add project) | Back to jobs / projects | Returns to the list, still in edit mode (seen). Two arrows are visible at once. | Add / edit an entry | Keep the form's arrow; hide the page-level arrow while a form is open, or drop Cancel |
| My jobs Tailor panel | Back to Home, Back to history (twice) | Panel closes / Home | "Tailor a resume"; Find jobs and Home "Tailor my resume" (hash `#tailor`) | After a handoff from a listing or Home: **where you came from**; else history |
| Learn lesson / course / catalog | Back to the course / Learn / Home | Fixed parents | not walked | **code** only: fixed parents are right for a curriculum |

Notes:
- Tabs on the job page use `replaceState`, so browser Back skips tab changes (good); the arrow ignores history altogether.
- Where "where you came from" is hard (a direct URL or a reload), use the fixed parent as the fallback. Implementation sketch: pass `from` in a short-lived `sessionStorage` entry or a `?from=` query on in-app links, read in `BackLink`; `BackLink` renders the label from that ("Back to Home", "Back to Job emails").

## 3. Flows today, per job type

Clicks count what the person does; "pages" counts full page changes. All from Home unless stated.

### 3.1 A job from Find jobs (card, listing, Tailor / Prepare / Apply)

| Step | Where | Click | Page change |
|---|---|---|---|
| 1 | Home, Find jobs (nav) | 1 | Find jobs |
| 2 | Card title opens the listing (optional: the card already has Tailor / Prepare / Apply) | 2 | Listing |
| 3 | **Tailor my resume** (listing or card) | 3 | My jobs with the Tailor panel open |
| 4 | **Tailor my resume** again on the pre-filled form | 4 | Job page, "Proposed changes" |
| 5 | **Create and preview** | 5 | same page, "Tailored resume created" |
| 6 | **Download Word** (same page) | 6 | none |

- 6 clicks, 4 page changes (5 clicks, 3 changes by skipping the listing). **Detour:** "Tailor my resume" goes to My jobs and asks to tailor *again* on a form that is already pre-filled; the job is only created on that second click.
- Back from the listing returns to Find jobs with the results kept (seen), the one arrow that works well.
- Resume from the job: the Resume card link is a 404 (finding 3); the notice link and "Open the full editor" open the resume, whose arrow goes to My resumes, not the job.
- **Prepare** (card or listing): one click creates the job and lands on its Interview prep tab (2 clicks from Find jobs results; seen in journey 3). Arrow: My jobs.
- **Apply** opens the posting in a new tab (not followed). The job page's "Apply on ..." and "Yes, I applied" are the follow-up.
- A kept job shows "Kept under My jobs" and its Prepare button becomes "See my interview preparation" (seen).

### 3.2 A job from Job emails

| Step | Where | Click | Page change |
|---|---|---|---|
| 1 | My jobs | 1 | My jobs |
| 2 | **From your email** (or account menu, Job emails: also 2 clicks) | 2 | Job emails |
| 3a | **Add to My jobs**: row leaves the New list | 3 | none |
| 4a | **Show the 1 already dealt with** | 4 | none |
| 5a | **Open the job** | 5 | Job page (Tailor tab) |
| 6a | **Reply to the recruiter** (a tab switch) | 6 | none; Reply tab is empty and asks to paste the email |

or

| 3b | **Prepare a reply** (about a minute of AI work: tailors the resume, writes the reply, drafts it in Gmail with the resume attached; Gmail path **not verified**: Gmail/AI are blanked, mocked in my run) | 3 | none; stays on Job emails with "A draft is waiting" |
| 4b | **See the reply** | 4 | Job page, Reply tab |
| 5b | Tailor tab, **Download Word** | 5, 6 | none |

- Detours: the row disappears after Add (finding 1); to see the tailored resume or the reply you leave Job emails; the job page's arrow then goes to My jobs, so Job emails (where the next new email waits) is two pages away.
- Job emails is reachable from My jobs ("From your email"), the account menu, and a Home banner when new items exist. It is not in the primary nav.
- Two arrows to remember: from the job opened here, Back goes to My jobs (seen), not Job emails.

### 3.3 A pasted job in My jobs

| Step | Click / keys | Page change |
|---|---|---|
| My jobs | 1 | My jobs |
| **Tailor a resume** (panel opens) | 2 | none |
| Title + description pasted | 2 fields (204 characters typed in the test) | none |
| **Tailor my resume** | 3 | Job page with proposed changes |
| **Create and preview** | 4 | none |
| Open the resume (notice link) | 5 | Resume view |
| Back arrow | | **My resumes** (not the job); browser Back goes to the job |

- 5 clicks, 3 page changes, then the person is on the wrong page. Download is available on the job page without leaving it.

### 3.4 Home "New for you" and "Needs you"

| Item | Goes to | Arrow returns to |
|---|---|---|
| New for you listing | Listing `/find-jobs/{id}` (seen) | Find jobs (not Home) |
| New for you "Tailor my resume" | My jobs Tailor panel (code) | Home or history |
| Needs you: Interviewing | Job page, Interview prep tab (seen) | My jobs (not Home) |
| Needs you: Follow up with X | Network contact (seen) | Home (correct) |
| Needs you: saved job, "Tailor my resume" | Job page, Match tab (code, **not verified in the browser**) | My jobs (not Home) |

- Each item is a whole-row link (good) but the person is dropped in a page whose arrow leads somewhere else than where they were.

### 3.5 Network: a recruiter from a job, a message, back

- On the job's Recruiters tab: **Add someone you found** (click), type name (9 characters), **Save** (click). The saved person appears under "Your contacts for this job" with **Write to X** and an in-page composer: a message can be written without leaving the job (seen).
- **Open in Network** leaves the job; Back from Network goes to Home, not the job (seen, desktop and phone).
- Detour: none required; the "Open in Network" link is optional but its Back is wrong.

### 3.6 Profile and Resumes

- Profile view: tabs About you, Target role, Experience, Projects, Education & certifications, Skills, Resume. **Edit profile** is a mode with its own arrow. Opening a record form inside edit mode shows two arrows (finding 8).
- Resumes: Profile, "Your resumes", Open resume: the arrow goes Resumes, then Profile. Correct parents. "+ New resume" goes back to Profile, not Resumes.

### 3.7 Interview prep: from a job and from the hub

- From a job: Interview prep tab; **Prepare** generates it on the page (journey 3: 2 clicks from Find jobs). Arrow: My jobs.
- Hub: `/interview-prep`, tabs New preparation / My preparations; Back goes to Home (seen). Opening a saved preparation from the hub **not verified** (no persisted preparation in this run: the AI is blanked and prep answers were stand-ins).

## 4. Simpler flows (proposed)

Principle: **one job, one page.** Everything a person does *for a job* happens on the job page; other pages only list or find jobs.

| Job type | Today | Proposed |
|---|---|---|
| From Find jobs | nav > card > Tailor > Tailor again > Create > Download (6 clicks, 4 pages) | card **Tailor my resume** creates the job and the proposal in one click (no second form), lands on the job page, Create, Download: 3 clicks, 2 pages |
| From Job emails | nav > My jobs > From your email > Add > Show folded > Open the job > Reply tab > paste email > Write (8 clicks, 3 pages, paste) | New row: **Prepare reply & open the job** (one primary). Lands on the job page, Reply view, with the reply, "Resume attached", **Download resume** and **Open Gmail draft**. 3 clicks from Home |
| Pasted | My jobs > Tailor a resume > fill > Tailor > Create > open resume (5 clicks, 3 pages) then wrong Back | same, minus the detour: Download and Edit on the job page; arrow returns to where you came from |
| Home items | arrow lands in a list | arrow returns to Home |
| Network from a job | works; Back goes to Home | Back returns to the job |

What should live on the job page: reply (with the recruiter's email shown), tailored resume (download, preview, edit, "Review changes"), people (recruiters, messages), interview prep, apply and status. See the sketch in section 5.

What should happen after **Reply** (Prepare a reply): the person lands on the job page's Reply view with the finished reply, the draft state ("A draft is waiting in your Gmail"), the "Before you send" notes, and the tailored resume to download, all in one view. Job emails keeps only the triage.

Where Job emails should live: it is a **source of jobs** (like Find jobs), not a place for jobs. Today it is two clicks deep, under My jobs, and the Connect / Automatic / What is kept parts are settings. Recommendation: (a) show the inbox as a **"From your email" tab on My jobs** (with the new count, the same triage rows), so the new job and the history are one click apart; (b) move Connect, Automatic and What is kept to **Settings > Email**; (c) keep the Home banner when new items exist. This also removes the page whose back arrow goes nowhere useful.

## 5. Sketch: proposed job page (desktop; the phone shows the same blocks as tabs)

```
[<-]  Platform Engineer, Fabrikam Robotics                     [Analyze]  [...]
      Came from email (Dana Lee, today)           Status [ Interviewing v ]  [Apply on Indeed]
+------------------------------------+  +-------------------------------------+
| RESUME                             |  | REPLY to Dana Lee                   |
| Tailored resume.docx   [Download]  |  | Draft ready in your Gmail           |
| 2 of 3 changes used  [Adjust >]    |  | [Copy] [Open Gmail draft]  [Edit]   |
| [Preview] [Edit in full editor]    |  | Resume attached: Tailored.docx      |
|                                    |  | Before you send: fill in your rate  |
+------------------------------------+  +-------------------------------------+
+------------------------------------+  +-------------------------------------+
| PEOPLE                             |  | INTERVIEW PREP                      |
| Dana Lee, recruiter  [Write]       |  | Ready: 12 questions     [Open]      |
| + Add someone   Find recruiters    |  | (none yet: [Prepare])               |
+------------------------------------+  +-------------------------------------+
Tabs for the deep views:  Match | Tailor (full review) | Job description | Email
```

- Blocks are columns, not a long page (the Tailor tab today is one tall stack with the preview, "Experience added", review and apply bar).
- **Adjust** opens the tailoring points (section 6) in the Tailor tab.
- The recruiter's email is one tab/block ("Email") so Reply can show it without pasting.

## 6. Proposal: edit accepted tailoring points after the resume is made

**What exists (code, `Jobs/DataObjects/Tailoring.cs`, `TailoringManager`):**
- `PositionTailoring` keeps `ChangesJson` (each change: id, type, where, before, after, reason, **Decision** `accepted` / `rejected`), `Status` (`proposed`, `applied`, `discarded`), `BaseRevisionId`, `ResultResumeId`, `DecidedAt`.
- `ApplyAsync` builds the new resume with `TailoringRules.Apply(baseContent, acceptedChanges)` from the base revision, creates a resume, sets `Status = applied`. It refuses a second apply (`invalid_state`) and a changed base (`proposal_stale`).
- UI after apply: `TailoringReview` without `onToggle`, so it is a read-only record ("N of M used"). The preview offers Remove and Add a point on bullet text, not tied to a change.

**Proposed (no AI, no new columns):**
1. **UI.** On the Tailored resume block, a button **Adjust changes** (or each row in the "used" record becomes a toggle). Unticking a used point = take it out; ticking a rejected one = add it back. A summary line "2 of 3 changes used" is the entry point. Phone: the same list in the Tailor tab.
2. **Endpoint.** `PUT /positions/{id}/tailoring/{tailoringId}/decisions { accepted: [ids] }`, allowed when `Status = applied`.
3. **Effect, per change, not a rebuild.** For each change whose decision flips, apply its inverse to the **current** tailored resume using the stored `before` / `after`:
   - rewrite: replace `after` with `before` (and back);
   - new point: delete the bullet equal to `after` (and re-insert at `where`);
   - skills order: restore the `before` order;
   - removal: re-insert the removed point.
   If the text no longer equals `after` because the person edited it by hand, **leave it and say so** ("You changed this point yourself; edit it in the editor") instead of overwriting. This keeps manual edits.
4. **Record.** Update `Decision` in `ChangesJson` and `DecidedAt`, so the learning record stays true. Keep each update as a new resume revision (Versions already exist), so "Undo" is one click.
5. **Sync with the preview's Remove.** If a removed bullet equals an accepted change's `after`, mark that change `rejected`.
6. **Guards.** If the base resume changed (`proposal_stale`), allow decisions that need only the current resume; otherwise say "Propose again".
7. **Tests.** Inverse of each change type; manual edit preserved; base changed; two quick toggles.

Effort: backend M (endpoint, inverse ops in `TailoringRules`, tests), frontend S-M. Saves: today there is no path (a person who wants to drop "one wording change" must edit text by hand and the record still says it was used).

## 7. Sizes: "Check my email now" and the Promotions switch

Measured on the Job emails page with Gmail connected (stand-in), Playwright bounding boxes.

| Element | Desktop 1440x900 | Phone 390x844 |
|---|---|---|
| Check my email now (filled pill, 14 px text) | 180 x 65 px (stretched to the height of the Promotions block), 11,678 px2 | 180 x 44 px, 7,936 px2 |
| Also check Promotions (switch + label + 2-line hint) | 300 x 65 px, 19,425 px2 | 304 x 85 px, 25,764 px2 |
| Together (`head-actions`) | 488 x 65 px, 31,621 px2 | 304 x 137 px, 41,572 px2 |
| Page header (title, sentence, actions) | 109 px tall | **296 px tall (35% of the screen)** |
| First email row starts at | y = 316 of 900 | **y = 482 of 844** (57% down) |

**Compact proposal**
- **Check my email now:** an outline icon button (circular arrow) with a label "Check now" and "Checked 2 h ago", 32 px high, about 110 x 32 px, placed on the tabs row at the right (desktop) or beside the tabs title (phone). Not filled: the primary action on this page is the email rows' own button.
- **Include Promotions:** a small checkbox in the **Connect** part with the Gmail settings (it changes rarely), and the hint as a tooltip or one short line. If it must stay on top, a single-line control "Promotions: off" (a chip, 24 px high) beside the Check button.
- Shorten the intro sentence to one line ("Job requirements recruiters email you, found for you."), move the rest under "What is this?".
- Result: desktop actions 31,621 px2 to about 3,500 px2 (about 89% less); phone header from 296 px to about 120-150 px, so the first row starts near y = 300 instead of y = 482 (estimates, not measured).

## 8. Per-flow dead ends and detours (summary)

| Flow | Dead end or detour |
|---|---|
| Find jobs > Tailor | Second "Tailor my resume" on an already filled form; job created only then |
| Find jobs > resume | 404 on the Resume card link; arrow from the resume goes to My resumes |
| Job emails > Add | Row vanishes into a fold; "Open the job" hidden there |
| Job emails > Prepare | Ends on Job emails; resume download and the reply are on the job page |
| Job emails > Reply tab | Asks to paste an email the app already holds |
| Pasted > resume | Arrow to My resumes, not the job |
| Home > any job | Arrow to My jobs, not Home |
| Network from a job | Arrow to Home, not the job |
| Tailoring after apply | No way to un-use a point |
| Profile edit > Add job | Two arrows plus Cancel |

## Not verified with my tools

- Real Gmail drafts, the real AI reply, and the AI proposal (blanked; stand-ins used). The reply text and "A draft is waiting" box are from the stand-in's data shapes.
- Opening a saved preparation from the Interview prep hub (none persisted in my run).
- Home "Needs you" saved-job row target in the browser (code only).
- The first listing click is sometimes lost while the results settle in my script (first attempt did not navigate, then did); I could not tell if a real person would meet it, so it is not reported as a defect.
