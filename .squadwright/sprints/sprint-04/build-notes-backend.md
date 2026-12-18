# Sprint 04, story 2 backend: stage track, opened listings, Today's counts

One add-only migration, `AddStageDatesAndListingSnapshots`: 5 nullable date columns on `Positions` and one new table. "Tailored" needs none (derived).

## 1. Stage change with a date
`PUT /api/v1/positions/{id}/stage` (existing route, additive body): `{ stage, on? }`
- `stage`: `saved | applied | interviewing | offer | closed`. `tailored` is refused (422): it follows from having a tailored resume and cannot be set by hand.
- `on`: when it happened, ISO time. Within two years either way (422). For applied, offer and closed it cannot be later than tomorrow (422). Left out: now for applied/offer/closed; an interview then has no date (never invented).
- Stored on the position: `AppliedAt`, `InterviewAt`, `OfferAt`, `ClosedAt` (+ the existing `Stage`, `StageChangedAt`). Moving to a stage clears the dates of the stages after it (back to Saved clears all; Applied clears interview/offer/closed). Closing keeps the earlier dates. Moving a closed job to any stage opens it again (ClosedAt cleared), so Undo of "Not going ahead" is one call. An unchanged call writes nothing.
- Response: the job (`PositionDto`) with new `track`: `{ stage, pipeline, changedAt, appliedAt, interviewAt, offerAt, closedAt, replySentAt }`.
- **Tailored (confirmed, no migration):** `pipeline = "tailored"` when the stored stage is `saved` and a tailored resume exists (a tailoring with a result resume that still exists, owner's). The list (`GET /positions`) carries `pipeline` and the dates too. Existing jobs already at Applied have no `appliedAt` (not invented; `changedAt` holds when it was set).
- Owner only (404 otherwise).

**"You said you sent it":** `PUT /positions/{id}/reply/sent` `{ sent: bool, on? }`. Needs a stored reply (409 `no_reply`); `on` not later than tomorrow and within two years (422); `sent: false` clears. Returns the reply (`PositionReplyDto`) with `sentAt`; `GET /positions/{id}/reply` carries `sentAt`; the job's `track.replySentAt` too. Only the person's word is stored; nothing is sent.

## 2. Unsaved listing snapshot
Chosen: **stored when the listing is opened** (first open), server-side from the kept search results or the employer's board, never from client-sent JSON. A job is made only when the person acts.
- `POST /job-search/listings/{id}/open` → `{ listing (JobListingDto, with matched skills), capturedAt, mayBeClosed, positionId, dismissedAt }`. Found now: stored (and refreshed while unkept) and `mayBeClosed=false`. Not found now but stored: the stored copy with `mayBeClosed=true` ("This listing may be closed"). Neither: 404. Invalid id: 422. Accounts only (guests are refused as for search).
- Kept: `POST /positions` and `POST /positions/from-listing` accept `listingId`; the snapshot then holds the job's id, so opening the listing returns `positionId` (the page is the job page). If that job is deleted it stops resolving.
- Dismiss ("Not for me"): `POST /job-search/listings/{id}/dismiss`, undo `DELETE` the same. A kept job gives 409 `listing_kept` (close or delete it instead). `GET /job-search/dismissed` → `{ items: [ids] }`; `/job-search/latest` (New for you) leaves dismissed ones out.
- Table `JobListingSnapshot` (UserId, ListingId, ListingJson, CapturedAt, LastOpenedAt, DismissedAt, PositionId). Unique on (UserId, ListingId). Owner-scoped, never shared. Size: JSON cut to 30,000 characters (the description is shortened). Count: 200 per person; opening one more drops the unkept one opened longest ago. Deleted with the account (cascade from the user; the account-delete test counts it). Not pruned by age.
- Email jobs need no snapshot: the lead is stored and the job page already reads it (`sourceEmail`).

## 3. Today's counts
`GET /api/v1/today?endOfDay=<ISO>` (accounts only; guests 403). `endOfDay` is where the person's day ends (default: end of the UTC day; ignored if more than a day off).
```
{ needsYou: { total, interviews, followUps, toTailor, repliesToWrite },
  newJobs:  { total, listings, emails } }
```
- `interviews`: jobs at the interview stage. `followUps`: reminders not done and due by `endOfDay`. `toTailor`: saved jobs with no tailored resume. These three are the start page's own "Needs you" definitions. `repliesToWrite` (new): jobs made from an email, with a tailored resume, saved or applied, whose reply is not written (a job waiting for its resume is counted once, under `toTailor`).
- **The bar counts `needsYou.total` only** (owner decision). `newJobs` is shown on Today, not counted: `listings` = the newest kept listings for the opening search (at most 5, dismissed ones left out, never a paid search), `emails` = new job emails.

## 4. No invented data
- "N of M skills": there is no match number until an analysis exists (`analysis` is null before Analyze; the list's `analysis` too). Nothing in these endpoints fills it.
- "Asks your day rate": no endpoint says it. The page may use a stored reply's notes (`reply.warnings`, `toFill`) only.

## 5. Tests
- Integration `FlowV2BackendTests` (9): stage dates and clearing, refusals (tailored, unknown, range, future, other owner), tailored derived and not stored, you-said-you-sent-it, snapshot open/expire/404/other user/invalid, kept with job and dismiss/undo/409, size and 200 cap, Today counts with all four kinds, Today per person. Account-delete test also holds a snapshot per account.
- Unit: `PositionStages.Pipeline`.

## 6. Notes
- Existing: `from-listing` still creates on the first action and stays idempotent (Sprint 03 tests unchanged and green).
- `listingId` on create links the snapshot in the same save as the job.
- Not verified with my tools: the page behaviour; the migration's Down.

## Edit a suggested point (backend)

`POST /api/v1/positions/{id}/tailoring/{tailoringId}/apply` now takes an optional `edits` map. No migration (kept in ChangesJson).

```ts
type ApplyTailoringRequest = { accepted: string[]; edits?: Record<string /*changeId*/, string /*person's wording*/> };

type TailoringChange = {
  id: string; type: string; where: string; before: string;
  after: string;            // the wording in use: the person's text when edited
  reason: string; decision: 'accepted' | 'rejected' | null;
  forNewPoints: boolean; unstated?: string[] | null;
  suggested: string | null; // what the AI proposed; null when not edited
  edited: boolean;
};
```

- Only `rewrite_bullet`, `add_bullet`, `rewrite_summary` can be edited; each edited id must also be in `accepted`.
- Text is cleaned like the resume save path (control characters stripped, bullets one line, summary keeps line breaks), trimmed, must not be empty. Limits: 1000 chars for a point, 4000 for the summary (ContentLimits).
- Refused as 422 ValidationFailed (the project's status for it; the brief said 400), field `edits`, with plain-language message (unknown id, not ticked, wrong type, empty, too long). The proposal stays usable.
- Text equal to the suggestion is not marked edited. Without `edits` behaviour is unchanged.
- Response and `GET .../tailoring` show `after` (the person's text), `suggested`, `edited`.
- `PUT .../decisions` (adjust) works from stored `after`, so unticking/re-ticking uses the person's wording (tested).
- Agent learning: an edited change is sent to the agent with `after` = the AI's suggestion and decision `accepted_with_own_wording`; the person's text is never shown as the AI's wording.

## Review fixes (backend): M1, M2, m2, m3, m4

**M1 – re-entering a stage keeps its date.** `PUT /positions/{id}/stage` with no `on` keeps the stored date for that stage: Applied keeps `appliedAt`, Interviewing keeps `interviewAt`, Offer keeps `offerAt` (each falls back to now only for Applied and Offer when none is stored; Interviewing never invents one). An explicit `on` still sets it. Dates of stages after the target are still cleared.

**M2 – reopen (server half).** Same endpoint: `PUT /api/v1/positions/{id}/stage` with body `{ "stage": "reopen" }` (no `on`). Chosen because it fits the existing contract and needs no new route. Returns the same `PositionDto` as any stage call.
- A closed job goes to the furthest stage its stored dates show: `offerAt` then offer, `interviewAt` then interviewing, `appliedAt` then applied, else saved.
- Every date is kept; only `closedAt` is cleared; `track.changedAt` updates.
- A job that is not closed is returned unchanged. Not the owner's job: 404 `not_found`.
- Frontend: Undo of "Not going ahead" should send `{stage:"reopen"}` instead of guessing the earlier stage (works after a reload).

**m2 – "Not for me" marks.** The 200-listing cap now evicts only snapshots that are neither kept as a job nor dismissed. Dismissed marks are never dropped (the count can pass 200 if a person dismisses more than that; the marks are small).

**m3 – edit errors per change.** A 422 `validation_failed` from `apply` now lists every bad edit, one key per change: `errors["edits.<changeId>"] = ["message"]` (unknown id, not ticked, wrong type, empty, too long). The key `edits` alone is no longer returned. The frontend shows each message on the row whose id is in the key.
```ts
type ApplyTailoringErrors = { errors: Record<`edits.${string}`, string[]> };
```

**m4 – Today.** An `endOfDay` without an offset is read as UTC (as SetStage does); `TodayManager` now depends on `ICareerStudioDb`.

**Not done (m1 of the review, listing open cost).** `FindLiveAsync` still scans the shared `JobSearchResult` JSON with LIKE per listing open. A fix needs a new `JobSearchListing(ListingId, QueryKey)` table, a migration and a backfill, so it goes to Sprint 05. Cheaper stop-gap noted: search the person's own latest query keys first.

## Security review M1 and bidi (backend)

**Chosen: the indexed table (option 3), with the scan kept only as a fallback.** This replaces the "Sprint 05" note above.
- New table `JobSearchListing(QueryKey, ListingId)`, primary key both, index on `ListingId`, cascade delete from `JobSearchResult` (so the 2-day cleanup of old results removes its index rows). Migration `20261217175345_AddJobSearchListingIndex`: add-only, `Down` drops the table.
- Filled whenever results are cached (search and preview), replacing what was noted for that key.
- `FindLiveAsync` order: employer board id (`cs-…`) as before; then the indexed lookup; then, only if the person has no stored copy of the listing, the old LIKE scan (for results kept before the index existed). A listing the person has opened before is never scanned for: if the index does not hold it, it is shown from their stored copy with `mayBeClosed: true`.
- I did not add a "person's own recent query keys" step: results carry no owner and the keys are hashes, so there is nothing per-person to read.

**Rate limit.** `POST /job-search/listings/{id}/open`, `POST` and `DELETE …/dismiss` use a new per-person policy `listings` (`ProfileEndpoints.ListingRateLimitPolicy`), `RateLimit:ListingsPerMinute`, default 60 a minute (the imports policy's 10 a minute is too tight for normal browsing, so I made a sibling policy with the same shape and partition by user id). Past it: 429 `rate_limited` with `Retry-After: 60`. Test config sets it to 4. The frontend should treat 429 on these calls as "slow down" and not as a failure of the listing.

**Bidi.** `TextSanitizer` (shared by the resume save path and the edited wording) now also strips U+202A–U+202E and U+2066–U+2069. Side effect: resume text saved from now on loses these characters too (they are explicit directional overrides; U+200E/200F marks are kept).

Tests: `ListingLookupTests` (429 per person, index used, second open does not scan, fallback for old results, index goes with the result) and a bidi case in `TailoringEditRulesTests`.
