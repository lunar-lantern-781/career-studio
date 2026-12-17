# Sprint 03, story 1: backend contracts and the flaky test

No migration and no new column. `ChangesJson` is a JSON column; the one new field (`BeforeOrder`, below) lives inside it.
`ef migrations has-pending-model-changes`: "No changes".

## 1. Adjust applied tailoring points
`PUT /api/v1/positions/{id}/tailoring/{tailoringId}/decisions`, body `{ "accepted": ["chg_1", ...] }` (the full set that should be in use; empty is allowed).

Response `AdjustTailoringDto`:
| Field | Meaning |
|---|---|
| `tailoring` | the whole tailoring (as `apply` returns), with the new decisions |
| `changed` | ids whose decision flipped |
| `kept` | `[{ id, reason }]`, asked to flip but left alone. `edited_by_you` (text is no longer what was applied) or `not_found` (point or position gone). Their decision is unchanged |
| `reconciled` | ids recorded `rejected` because their new point or wording was taken out of the resume since (the preview's Remove) |
| `revisionId` | the one new resume revision for the call; null when the text did not change |

Behaviour
- Only when `Status = applied`, else 409 `invalid_state`. Tailored resume deleted: 409 `invalid_state`. Not the owner, or unknown tailoring: 404.
- Missing `accepted` or an unknown id: 422 `validation_failed` (the same as `apply`; the backlog said 400, kept consistent with `apply`).
- Per flipped change the inverse (or the change again) is applied to the CURRENT tailored resume from the stored before/after (`TailoringRules.Reverse` / `Forward`). Nothing is rebuilt from the base resume.
  - rewrite bullet / summary: only if the text is exactly the applied one (or the original one, going forward).
  - reorder skills: the moved items take back their earlier places; skills added since stay put. A new `BeforeOrder` (ids) is stored on new proposals; older ones are read from the stored "a, b, c" text.
  - new point / added skill: the bullet equal to `after` is removed (or added back before a closing "Environment:" line).
  - removal: the point is put back at the end of its position, before a closing "Environment:" line (its original place is not recorded).
- One resume revision per call, not per change (so Undo is one version back). Decision and `DecidedAt` are updated in `ChangesJson`.
- **Stale base:** no change type needs the base resume (each is undone from its own before/after), so `proposal_stale` is never returned here; a changed base does not block adjusting. Tested.
- **Two quick calls:** the tailoring row is read with `UPDLOCK, ROWLOCK` in a transaction, so calls run one after the other and each reads what the last left. Tested with four concurrent calls: the record always matches the resume, change by change.
- No AI: asserted by the fake model's call count.
- Keyword match (`KeywordMatchJson`) is not recomputed by an adjust. `OriginalFormat` is not recomputed: a download that keeps the Word file's formatting may fall back to the standard layout after an adjust (not verified).
- Limit: a new point that was edited by hand cannot be told from one removed; `reconciled` treats a missing added point as taken out (its text is never touched).

## 2. Reply prefill (additive)
- `GET /positions/{id}/reply` gains `sourceEmail`; `GET /positions/{id}` gains `sourceEmail`.
- `sourceEmail`: `{ leadId, fromName, fromAddress, replyTo, subject, receivedAt, body, hasDraft, preparedAt }`; null for a job not made from email. Looked up through the owner (`UserId`), 404 for anyone else (position check as before).
- `ICareerStudioDb` gained `Set<TEntity>()` (the context already had it). A `DbSet` property for `JobLead` would have renamed its table, so none was added.

## 3. Prepare reply and open the job
No server change. `POST /mail/leads/{id}/prepare` already adds the job, analyses, tailors, writes the reply with the ReplyAgent, makes the Gmail draft (never sends) and returns the lead with `positionId` only once all that is done. The email row waits on that call, then goes to `/jobs/{positionId}` Reply. Asserted in the new prefill test.

## 4. Find jobs one-step tailor
Two existing calls (create, then propose) would do, but they cannot give "same listing twice is one job". The list DTO does not carry `applyUrl`. So one new call:
`POST /api/v1/positions/from-listing`, body as `POST /positions` (`title, clientName, description, applyUrl, source, pageTarget`...). Same rate limit as tailoring.
Returns `{ positionId, created, position, tailoring, tailoringError }`.
- Same `applyUrl` for the same owner: that job is reused (`created: false`) and a proposal still waiting is returned, not a new one.
- If the proposal fails (for example `base_resume_missing`), `tailoring` is null, `tailoringError` is `{ code, message }`, and the job stays. AI off or over allowance: the proposal is made with the built-in tailor, as ever (warnings in `tailoring.warnings`).
- Validation (title, description, web address) is the create call's: 422.

## 5. The flaky test
`JobAcquisitionTests.Discovery_checks_the_directory_against_each_system_...` (`pending` expected 0, was 1).
**Cause (a real race in the server, not the test):** `JobInventoryManager.DiscoveryStateAsync` counted candidate statuses from the database first and read the run's `running` flag afterwards. The background run saves its last candidate and then clears `running`. If the counts were read just before that save and `running` just after the clear, the answer said "finished" while one candidate was still counted as waiting. The same ordering existed in `GetAsync` for the board reading.
**Fix:** read the run's progress first, then count (both places). If `running` is false, everything was already saved when the counts are read. No longer wait, no change to the test.
**Proof:** 50 runs of the test against the fixed build, 6 at a time (each with its own database over the Tailscale relay): 50 passed, 0 failed. The failure was not reproduced before the fix (not measured), so the evidence for the cause is the code order above, not a before/after count.

## 6. Checks after the last edits
- `ef migrations has-pending-model-changes`: "No changes". The API started from the current tree on a fresh database of my own with migrate-on-start ("Database migrations applied", listening on 5284), then I stopped it and dropped that database. The launch profile binds 5280 (the owner's app): start with `--no-launch-profile` and `ASPNETCORE_URLS`. A `PendingModelChangesWarning` on someone else's run most likely came from a moment when my first attempt added a `DbSet<JobLead>` (it renames the table); that was removed before the notes were written.
- `e2e/find-jobs.spec.ts:102` (second Prepare creates a new job): not from the server. `FindJobs.prepareFor` looks the kept job up with `savedJobFor(job, saved)` on the page's own list and otherwise calls `POST /positions`; nothing I changed is on that path (`PositionListingManager` is only reached by the new `POST /positions/from-listing`, which no screen calls yet; `GET /positions` and `POST /positions` are untouched).

## Files
- `Jobs/BusinessObjects/TailoringRules.cs` (Reverse, Forward, WasTakenOut, `BeforeOrder`, `AdjustResult`)
- `Jobs/Managers/TailoringManager.cs` (`AdjustAsync`), `Jobs/DataObjects/Tailoring.cs` (DTOs)
- `Jobs/Managers/PositionListingManager.cs`, `PositionSourceEmail.cs`; `PositionManager`, `ReplyManager`, `PositionDtos.cs`
- `Api/Endpoints/PositionEndpoints.cs`, `Shared/Persistence/ICareerStudioDb.cs`, `Shared/ModuleRegistration.cs`
- `Jobs/Managers/JobInventoryManager.cs` (race)
- `apps/web/src/lib/jobs.ts`, `reply.ts`, `api.ts`: `adjustTailoring`, `tailorFromListing`, `SourceEmail`, `ListingTailor`, `TailoringAdjust`; `PositionReply.sourceEmail`
- Tests: `UnitTests/Jobs/TailoringAdjustRulesTests.cs`, `IntegrationTests/TailoringAdjustTests.cs`, `PositionListingTests.cs`, the prefill test in `MailTests.cs`

## 7. Review fixes and story 7 (2026-12-16)
- **Adjust M1:** a change found taken out of the resume in this call is never flipped forward in it. It is stored with `TakenOut`; a later call only puts it back when its id is also in the new optional `readd` list (a tick made after seeing it marked not used). Otherwise it is reported in `kept` as `taken_out_by_you` and stays out, so a stale full list or an Undo cannot bring it back. Request: `{ accepted: [...], readd?: [...] }`.
- **Adjust m2:** after a call that changes the text, the keyword match is measured again and the copy of the Word file is made again (marked not kept when the base resume has changed). **n2:** a removal stores `BeforeIndex` and goes back where it stood.
- **From-listing m3/m4/I1:** finding or making the job holds `sp_getapplock` on person + address (released before any AI call), and one proposal at a time per job in this single instance; a job with a proposal waiting or applied gets it back and no AI run starts. The address is made plain first (`https://Host/x` and `https://host/x` are one job).
- **Security L1:** apply addresses go through `WebAddresses.Normalize` (http/https typed in full, no user-info, no IP), in create and from-listing; listing URLs read from the service or boards drop user-info.
- **Story 7:** `Profiles.JobType` (nullable `nvarchar(12)`, migration `AddJobTypePreference`, add-only). `ProfileDto.jobType` (`all` when unset); `PUT /profile` `jobType` (omitted leaves it; unknown: 422 on `jobType`). `GET /job-search?type=all|fulltime|contract|parttime|internship`: left out, the profile's choice is used; `all` asks for every kind; unknown: 422 `type`. Sent to the listings service as `employment_types` (FULLTIME, CONTRACTOR, PARTTIME, INTERN); employer-board jobs are filtered by their stated type (unstated or other types show under all only). The kept-search key includes the kind only when there is one, so no-type searches use the same keys as before. Response adds `type` and `typeCounts` (this page's listings per kind). `/job-search/defaults` adds `jobType`; `/job-search/latest` follows the profile's choice.
