
## Send a reply (backend)
Status: see "Test results" at the end of the review section. (The earlier line saying the integration tests had never run was out of date: they ran on 2026-12-20 and passed; they are re-run after the review fixes below.)

Scope unchanged (`gmail.compose`). Sending goes only through `IMailSender` (`GoogleMailSender` = users.messages.send; test hosts get `FakeMailSender` from `ApiFactory`; the real class throws if built in the "Testing" environment).

### GET /api/v1/positions/{id}/reply/send-preview
```ts
type ReplySendPreview = {
  to: string | null;            // read-only; Reply-To else From of the job email
  subject: string; body: string; // suggested, editable
  attachmentName: string | null; // tailored resume, server named; null when none
  warnings: string[];           // no-reply address, person's own address. Sending still allowed
  canSend: boolean;
  blocker: null | "gmail_not_connected" | "gmail_compose_not_granted" | "no_tailored_resume" | "no_recipient";
  blockerMessage: string | null; // plain words
  replySent: ReplySent | null;   // already sent from the app
};
type ReplySent = { sentAt: string; to: string; attachmentName: string };
```
404 `not_found` (not yours, or no job email); 409 `no_reply` (no stored reply yet).

### POST /api/v1/positions/{id}/reply/send
Body: `{ subject: string; body: string; clientKey: string }` (key: 8 to 64 of `A-Za-z0-9_-`; make one per press of Send and reuse it for a double click/retry of that press). Any other field (to, cc, leadId...) = 400 `unexpected_field`. Subject max 300 (CR/LF turned to spaces), body max 20,000.
```ts
type ReplySendResult = { status: "sent" | "sending"; to: string; subject: string; attachmentName: string; sentAt: string | null; clientKey: string };
```
200 = sent (or `sending`: the same key is still in flight; ask again with the same key or reload the job). On success stage becomes `applied` (only if it was `saved`), `replySentAt` is set. `GET /positions/{id}` and `GET /positions/{id}/reply` now carry `replySent: ReplySent | null`.

### Errors (problem+json, `code`)
| Status | code | Meaning for the page |
|---|---|---|
| 400 | `unexpected_field`, `invalid_body` | bug in the page; never show a recipient field |
| 422 | `validation_failed` (`errors.subject/body/clientKey`) | fix the field |
| 403 | `account_required` | guest |
| 404 | `not_found` | not yours / no job email |
| 409 | `no_reply`, `no_tailored_resume` (action: Tailor), `no_recipient` | |
| 409 | `gmail_not_connected`, `gmail_compose_not_granted`, `gmail_reconnect` | one action: reconnect in Me > Email |
| 409 | `already_sent` | this reply version was sent; write a new reply to send again |
| 409 | `send_in_progress` | another send of this reply is running |
| 409 | `send_unconfirmed` | an earlier try was not confirmed: "check Sent in Gmail" first |
| 429 | `send_limit_reached` + `Retry-After` seconds | 5 per hour, 20 per day per person; message says the wait |
| 502 | `send_failed` | Gmail refused; text is kept; retry with a NEW clientKey, or save as draft |
| 502 | `send_unconfirmed` | Gmail did not answer; may have been sent: tell the person to check Sent in Gmail; never auto-retry |

Same key again returns the first result (sent/sending as 200, failed/unconfirmed as the same error). After `send_failed` the person retries with a new key.

### Data
Migration `AddReplySends` (add-only): table `ReplySends` (unique per user + job email + key; filtered unique per job email + reply version where status is not `failed`; index user + time). Audit fields: user, job email id, position id, recipient, subject, attachment resume id and name, Gmail message id, status, error code, times, client key. No body column. `ReplySends` is the working state (updated from `sending` to `sent|failed|unknown`). The audit is the separate table `ReplySendAudit`: one row at `sending` and one per outcome change (user, job email, position, recipient, subject, attachment id, Gmail message id, outcome, error code, time, client key; no body, no foreign keys). It is insert-only in normal operation; the exceptions and the 12-month cleanup are in the review section below. Refusals before the Gmail call write nothing. Both tables are in the add-only migration `AddReplySends`; the review fixes are the add-only migration `AddReplySendReview` (below).

### Notes
- No tokens, bodies or resume text are logged (send id and code only).
- Limits are exact: the replay check, the version check, the 5/hour and 20/day count and the "sending" insert (plus its audit row) run in one transaction under `sp_getapplock` on the user id (`replysend:{userId}`, 20 s wait, else 409 `send_in_progress`). Parallel sends with any keys take turns.
- The tailored resume is the newest tailoring result (not the base-resume fallback the Reply tab shows).
- No test-environment overrides of any security limit.

## Send a reply: contract after review (2026-12-23)
Replaces the shapes above where they differ. Changes come from `code-review.md` M1-M5, M7 and `security-review.md` H1, M1, M3-M5. Frontend: build against this section.

### GET /api/v1/positions/{id}/reply/send-preview
```ts
type ReplySendPreview = {
  to: string | null;             // Reply-To when it is one plain address, else From. Read-only
  from: string | null;           // who wrote the job email (the address only)
  subject: string; body: string; // suggested, editable
  attachmentName: string | null;
  warnings: string[];            // plain words; includes the Reply-To warning below
  replyToCheck: null | "address" | "domain"; // Reply-To differs from From: "domain" = another domain (the stronger case: say it in the confirm line too)
  canSend: boolean;
  blocker: null | "gmail_not_connected" | "gmail_compose_not_granted" | "no_tailored_resume" | "no_recipient"
         | "send_unconfirmed" | "send_held" | "send_in_progress" | "already_sent" | "sending_off";
  blockerMessage: string | null;
  previewToken: string | null;   // opaque; send it back unchanged. null when nothing can be sent
  unresolved: null | { sendId: string; state: "unconfirmed"; at: string; to: string };  // a real unconfirmed send of this job email: the person can settle it
  hold: null | { state: "cleared_by_deletion"; until: string };  // NOT settleable (no buttons): see the storage table. `until` is when it ends
  replySent: ReplySent | null;   // THIS version of the reply only
  earlierSends: ReplySent[];     // sent for earlier versions of the reply, newest first, at most 5
  draftMayRemain: boolean;       // a Gmail draft left earlier may still be there; the app never deletes it
};
type ReplySent = { sentAt: string; to: string; attachmentName: string; confirmedByPerson: boolean };
```
- `unresolved` is set when an earlier send of ANY version of a reply to this job email was not confirmed (Gmail did not answer, or the app stopped before it knew; a send still "sending" after 2 minutes counts). While it is set `canSend=false`, `blocker="send_unconfirmed"`. The page asks: "Check Sent in Gmail. Was it sent?" and calls the resolve endpoint.
- `blocker` order when several apply: `send_unconfirmed`, `send_held`, `send_in_progress` (a send of this reply is running), `already_sent` (this version was sent: write a new reply to send another; a new version previews and sends normally), then `sending_off` (this copy of the app has `Mail:SendEnabled` off: it is off everywhere, `appsettings.Production.json` included, until the owner switches it on with `Mail__SendEnabled=true` for a manual test with real Gmail, and in production when sending goes live), then the earlier ones.
- Reply-To: when it is a single address that differs from From, `warnings` has "Replies go to X, not to Y, who wrote to you. Check it before you send." (`replyToCheck="address"`) or, for another domain, "Replies go to X, a different domain from Y, who wrote to you. Check it carefully before you send." (`"domain"`). Several Reply-To addresses, or one that cannot be read, are not used: the reply goes to From and a warning says so. A punycode (`xn--`) domain also warns.

### POST /api/v1/positions/{id}/reply/send
Body: `{ subject: string; body: string; clientKey: string; previewToken: string }` (`previewToken` required: 422 `validation_failed` with `errors.previewToken` if missing or malformed). Any other field = 400 `unexpected_field`.
```ts
type ReplySendResult = { status: "sent" | "sending"; to: string; subject: string; attachmentName: string; sentAt: string | null; clientKey: string; draftMayRemain: boolean };
```
New or changed errors (the rest of the table above stands):
| Status | code | Meaning for the page |
|---|---|---|
| 409 | `preview_changed` | the reply, the address or the resume changed after the preview: tailored again in another tab, or the same resume edited or renamed (the token covers the resume's id, revision and name; the attached file is checked to be that revision after it is made, so an edit racing the send also gives this). Load the preview again; nothing was sent. The newest resume is never used instead |
| 409 | `key_reused` | the same `clientKey` came with a different subject, text or attachment than the first time. A bug in the page: use one key per press, a new key per new text |
| 409 | `send_held` | the person deleted their email data while a send was unconfirmed. Nothing to settle: say "You can send again after {hold.until}". `hold` in the preview has the same time |
| 409 | `send_unconfirmed` | an earlier send to this job email (any version) is not confirmed: resolve it first. (502 `send_unconfirmed` is still "this try got no answer") |
| 409 | `sending_off` | sending is not switched on in this copy of the app |
- A replay (same key, same content) returns what was really sent (stored address, subject, attachment), as 200 `sent`/`sending`, or the same refusal. Only a hash of subject, text and attachment is stored for this, never the text.
- After the answer is sent the outcome is saved first and the job is updated afterwards: a job deleted during a send does not turn the answer into a 500, and the send record is kept. Any unexpected failure after Gmail may have the message ends as 502 `send_unconfirmed`, never `send_failed`.

### POST /api/v1/positions/{id}/reply/send-resolve  (new)
The person's own word about an unconfirmed send. Owner only (other person = 404), not for guests (403). Audited. The send is found by the person and the job email, not the job id: if the job was deleted and the same email added again, it can still be settled from the new job.
Body: `{ sendId: string; outcome: "sent" | "not_sent" }` (`sendId` from `preview.unresolved.sendId`). Returns 200 with the new `ReplySendPreview`.
- `sent`: recorded as the person's statement (`replySent.confirmedByPerson = true`), the job moves to applied like a send does. Nothing is sent. The version cannot be sent again.
- `not_sent`: the send is closed as not sent; the person may send again (it still counts toward 5/hour and 20/day).
- 404 `not_found` (not yours, or `sendId` not for this job's email; a `hold` has no `sendId`); 409 `send_in_progress` (the send is less than 2 minutes old and still running: wait); 409 `nothing_to_resolve` (already resolved; the same outcome again is 200); 422 `validation_failed`.

### Other carriers of these fields
`GET /positions/{id}` and `GET /positions/{id}/reply`: `replySent` is the current version only (null for a newly written reply), plus `earlierSends: ReplySent[]`. `sourceEmail.hasDraft` is false once a reply was sent from the app, with `sourceEmail.draftMayRemain: true` when a Gmail draft had been made (say: an old draft may still be in Gmail; you can discard it there). `GET /mail/leads` and `/mail/leads/{id}`: the same for `hasDraft`.
`DELETE /positions/{id}` also forgets the opened search result behind that job, so it does not come back in `GET /jobs`.

### What is stored about a send, and for how long
| Table | What | How long |
|---|---|---|
| `ReplySends` (working state) | person, job email id, job id, the Reply-To or From address it went to, subject, name and id of the attached resume, Gmail message id, outcome, error code, times, the client key, a hash of subject+text+attachment, whether the person confirmed it. **Never the text** | 12 months from the send; deleted at once with the account |
| `ReplySendAudit` (insert-only in normal operation) | the same facts, one row at "sending" and one per outcome change or per statement by the person | 12 months; deleted at once with the account |
| After "Delete everything kept about my email" | both tables' rows are deleted, except that each `ReplySends` row from the last 24 hours (the length of the 5/hour and 20/day windows) is kept with the address, subject, attachment, Gmail id, job email id, job id and key **blanked** (user id, time and outcome remain, flagged anonymised) | removed by the cleanup 24 hours after the send. If one is unconfirmed it holds new sends for the account until then (the preview's `hold`, not something to settle). The cleanup runs hourly, so a blanked record is gone at most 25 hours after the send and therefore at most 25 hours after the deletion (records older than 24 hours are deleted during the deletion itself) |
"Insert-only" is therefore a rule of normal operation: the exceptions are account deletion, "Delete everything kept about my email", and the 12-month cleanup (an hourly background job, also removing anonymised rows after 24 hours and audit rows of users that no longer exist).

### Data (migration `AddReplySendReview`, add-only)
New columns on `ReplySends`: `ContentHash`, `ConfirmedByPerson`, `ResolvedAt`, `Anonymised`; the "one live send per reply version" index now excludes anonymised rows; new index on `CreatedAt` for the cleanup. `AddReplySends` was already applied on the owner's local database, so it is left as it was.

### Round 3 (final re-check)
- **N4:** under the user's lock, before the send record is written, `SendAsync` reads again that the job and its job email exist, that Gmail is still connected with the permission, and that the preview token still matches. If not: 409 `preview_changed` (job or email deleted, or changed), `gmail_not_connected` or `gmail_compose_not_granted`; nothing is written or sent. A deleted account gives 404 or 409. Nothing changes in the API shape.
- **X2:** the hourly cleanup service (`ReplySendCleanupService`) now also runs `AccountManager.RemoveOldGuestsAsync`, the same rule and data as when someone starts a free try (guests with `guest:` ids older than `Guests.KeepHours`, 24, are deleted with everything under them). Controlled by `Mail:CleanupSchedule` (default on; not set in any appsettings, so it runs in production while `Mail:SendEnabled` is off). **Longest a free try is kept: 25 hours** (24 + the next hourly run), plus any time the app is not running; the 2-minute delay after start only matters after a restart.

### Test results
Round 1 (2026-12-23): build 0 warnings; unit 706 passed; full integration 338 passed.
Round 2 (second review fixes): build 0 warnings; unit 706 passed; integration, targeted (ReplySend, JobList, Mail, Account, Position, Security classes): 123 run, 122 passed and the one failure was my own SQL-text assertion (ISJSON), fixed; JobListTests re-run 10/10. **The full integration suite has not been re-run for round 2**: port 4111 was still in use by a browser run for over 30 minutes. No new migration in round 2 (the model is unchanged: only database functions were added to the model, which are not in a migration).

## Jobs list and email one-action (backend)
No schema change for the list. Nothing here can send mail.

### GET /api/v1/jobs
Query: `filter` = `all|search|email|saved|closed` (default all), `kind` = `direct|vendor|government` (optional), `dismissed=true` (only dismissed rows; default hides them), `page` (from 1), `pageSize` (default 50, max 100). Bad filter/kind = 422 `validation_failed`. Guest = 403 `account_required`. Only the caller's own records.
```ts
type JobRow = {
  key: string;                 // "position:{id}" | "lead:{id}" | "listing:{id}" : stable React key
  kind: "position" | "lead" | "listing";
  positionId: string | null; leadId: string | null; listingId: string | null;
  title: string; company: string | null; location: string | null;
  source: "search" | "email" | "pasted"; sourceLabel: string | null; // email: sender name (else address); search: where found
  stage: "saved"|"applied"|"interviewing"|"offer"|"closed" | null;   // null for lead / listing
  pipeline: string | null;     // adds "tailored"; null for lead / listing
  isNew: boolean;              // red dot: a job email not yet added or dismissed
  dismissed: boolean;
  kindOfJob: "direct"|"vendor"|"government" | null; // best guess from employer words; null when unknown
  at: string;                  // created / received / last opened, UTC
  hasTailored: boolean; hasReply: boolean;
};
type JobList = { items: JobRow[]; total: number; page: number; pageSize: number; hasMore: boolean;
  counts: { all: number; search: number; email: number; saved: number; closed: number } }; // before the kind chip
```
- Rows: every job (position), each job email not yet added (`lead`), each opened search result not kept (`listing`). A lead that was added, and a listing that became a job, show once, as the job (its `source` stays email or search, and `leadId` / `listingId` stay set). Order: new first, then newest.
- `saved` = jobs at stage saved; `closed` = jobs at stage closed. Leads and listings count only under All / Search / Email.
- The list is filtered, counted, ordered and paged in SQL (no caps on opened listings any more; dismissed ones no longer crowd out live ones). Only the short columns a row shows are read; the stored listing JSON is used only through `JSON_VALUE` for title, company, location, source, apply URL, employment type and the first four `sources`. With the `kind` chip (direct/vendor/government, which is worked out from the employer's words in code) the short columns of the rows under the chosen filter are read and classified in memory; without it only one page is read. No schema change for this. A search result whose job was deleted is not listed.
- Open a row: position -> job page; lead -> `POST /mail/leads/{id}/add` then the job page; listing -> `POST /job-search/listings/{id}/open` (existing).

### Row actions: existing endpoints, nothing new
| Row | Stage | Delete / dismiss | Undo |
|---|---|---|---|
| position | `PUT /positions/{id}/stage` | `DELETE /positions/{id}` | **none on the server** (hard delete). Decision card: do the delete client-side after the Undo window (about 8 s), or ask for a soft delete (needs a column = a migration). Recommended: client-side deferred delete. |
| lead | none | `POST /mail/leads/{id}/dismiss` | `POST /mail/leads/{id}/restore` |
| listing | none | `POST /job-search/listings/{id}/dismiss` | `DELETE /job-search/listings/{id}/dismiss` |

### Email one-action (background)
- `POST /api/v1/mail/leads/{id}/prepare-start` returns **202** at once (Location: `/mail/leads/{id}/prepare-status`) with the status below. It runs the same preparation as `POST /mail/leads/{id}/prepare` (job, match, tailoring with the changes that need no answer, reply, Gmail **draft**), in the background. It never sends. The suggested additions that say something new about the person are still left for the Tailor tab review (nothing new is applied for them).
- `GET /api/v1/mail/leads/{id}/prepare-status`, poll about every 2 s.
```ts
type PrepareStatus = {
  state: "idle" | "running" | "done" | "failed";
  step: "job" | "match" | "tailoring" | "reply" | "draft" | null; stepNumber: number; steps: 5;
  positionId: string | null;   // set after the first step: the job page can be opened while the rest runs
  errorCode: string | null; message: string | null;  // when failed (e.g. base_resume_missing: upload a resume first)
  startedAt: string | null; finishedAt: string | null;
};
```
- When done, read the lead (`GET /mail/leads/{id}`, `hasDraft`, `prepNotes`) and the reply (`GET /positions/{positionId}/reply`). Starting again while running or done returns the current status (no second run); after `failed` it starts a new run. One run at a time per person, and at most 4 across all people: another email gets 409 `prepare_busy`. The check and the start are one atomic step. An email that already has a prepared reply is `done` after a restart and is not run again. Other person's id = 404 `not_found`; guest 403; rate limit 429 (the same tighter limit as prepare).
- Progress is in memory (one API instance): after a restart a running run is lost and status falls back to `done` (if the email was prepared) or `idle`. A finished run is remembered 30 minutes. A run is cut off after 5 minutes or when the application stops (it then ends `failed`, "restarting").
- After `done`, Send (story 2) is offered on the job's Reply tab as before.
