# API contract — `/api/v1` (Release 1.0)

JSON over HTTP. Errors are RFC 7807 `application/problem+json` with extra members
`code` (stable machine code), `traceId`, and, where relevant, `errors` / `issues`.

Conventions
- **Auth**: every route requires an authenticated user (V1: `LocalSingleUser` scheme). Unknown or
  not-owned IDs → `404`.
- **CSRF guard**: `POST`/`PUT`/`PATCH`/`DELETE` must send header `X-CareerStudio-Client: web`,
  otherwise `400 csrf_header_missing`.
- **Concurrency**: resume representations carry `ETag: "<token>"`. Mutations of an existing resume
  require `If-Match`; missing → `428`, stale → `412`.
- **Correlation**: `X-Correlation-Id` is echoed or generated on every response.
- Routes marked ➕ are additions to the spec's route table (see requirements-analysis §3 #6).

| Method / route | Behaviour | Success |
|----------------|-----------|---------|
| `GET /resumes?search=&sort=updated\|name&status=active\|archived&page=1&pageSize=20` | Paginated owned resumes; search matches name and target role | `200 { items, page, pageSize, total }` |
| `POST /resumes` | Create draft. Header `Idempotency-Key` (optional, ≤100 chars): a repeat returns the original resume | `201` (or `200` on replay) + `ETag`, body = Resume |
| `GET /resumes/{id}` | Current revision, content, design, issues | `200` + `ETag`, body = Resume |
| `PUT /resumes/{id}` | Save snapshot (`If-Match` required) | `200` + new `ETag`, body = SaveResult |
| ➕ `PATCH /resumes/{id}` | Rename / change target role without touching content (`If-Match` required) | `200` + `ETag`, body = ResumeSummary |
| `POST /resumes/{id}/duplicate` | Copy `revisionId` (default: current) to a new resume | `201` + `ETag`, body = Resume |
| `POST /resumes/{id}/archive` | Archive (idempotent) | `200` ResumeSummary |
| ➕ `POST /resumes/{id}/restore` | Un-archive (idempotent) | `200` ResumeSummary |
| `GET /resumes/{id}/revisions` | Immutable versions, newest first | `200 { items: [{ id, revisionNo, createdAt, createdBy }] }` |
| `GET /resumes/{id}/revisions/{revisionId}` | One version in full, to look at or bring back (bringing back is an ordinary save of its content) | `200 { id, revisionNo, createdAt, content, design }`; `404` if not this resume's or not the caller's |
| `DELETE /resumes/{id}` | Permanent delete; resume must be archived (`409 not_archived` otherwise) | `204` |
| `GET /templates` | Active template versions and defaults | `200 { items: [Template] }` |
| `POST /resumes/{id}/exports` | Freeze and render a revision | `202` + `Location`, body = ExportJob |
| `GET /exports/{id}` | Status, warnings, artifacts | `200` ExportJob |
| ➕ `POST /exports/{id}/cancel` | Cancel a queued job (`409` if already running/finished) | `200` ExportJob |
| ➕ `POST /exports/{id}/retry` | Re-queue a failed job; an existing DOCX is reused so only conversion reruns | `202` ExportJob |
| ➕ `POST /exports/{id}/accept-overflow` | Explicitly accept a page-target overflow | `200` ExportJob |
| `GET /artifacts/{id}/download` | Authorized file stream (`Content-Disposition: attachment`; `?inline=1` for page images) | `200` |

Health (unversioned, unauthenticated): `GET /health/live`, `GET /health/ready`.

## Shapes

```jsonc
// Resume
{ "id": "…", "name": "Senior Developer", "targetRole": null, "status": "draft",
  "revisionId": "…", "revisionNo": 4, "updatedAt": "2026-11-30T10:00:00Z",
  "content": { /* ContentJson */ }, "design": { /* DesignJson */ },
  "issues": [ Issue ] }

// ResumeSummary (list item)
{ "id": "…", "name": "…", "targetRole": null, "status": "draft", "revisionNo": 4,
  "updatedAt": "…", "etag": "…",
  "latestExport": { "jobId": "…", "revisionNo": 3, "pageCount": 2,
                    "artifacts": [ { "id": "…", "format": "pdf" } ] } | null }

// POST /resumes
{ "name": "Untitled resume", "targetRole": null, "templateKey": "compact-ats",
  "content": null, "design": null }   // content/design optional ("save as copy")

// PUT /resumes/{id}
{ "name": "Senior Developer", "content": { … }, "design": { … } }

// SaveResult
{ "revisionId": "…", "revisionNo": 5, "updatedAt": "…", "design": { … }, "issues": [ Issue ] }

// Issue
{ "code": "contact.name_required", "severity": "error|warning", "message": "…",
  "sectionId": null, "entryId": null, "field": "fullName" }

// POST /resumes/{id}/exports
{ "revisionId": null, "formats": ["docx","pdf"], "overflowPolicy": "block|accept" }

// ExportJob
{ "id": "…", "resumeId": "…", "revisionId": "…", "revisionNo": 5, "isCurrentRevision": true,
  "status": "queued|running|ready|failed|cancelled", "errorCode": null,
  "pageCount": 2, "pageTarget": 2, "overflow": false, "overflowAccepted": false,
  "warnings": [ { "code": "…", "message": "…" } ],
  "artifacts": [ { "id": "…", "format": "docx|pdf|png", "pageNo": null, "fileName": "…",
                   "bytes": 12345, "downloadUrl": "/api/v1/artifacts/…/download" } ] }

// Template
{ "key": "compact-ats", "version": 1, "name": "Compact ATS", "defaults": { /* DesignJson */ } }
```

## Error catalogue

| Status | `code` | When |
|--------|--------|------|
| 400 | `malformed_request`, `csrf_header_missing` | Unparseable JSON, wrong types, missing guard header |
| 401 | `unauthenticated` | No authenticated user |
| 404 | `not_found` | Missing **or not owned** |
| 409 | `not_archived`, `invalid_state`, `overflow_not_accepted` | State conflict |
| 412 | `stale_etag` | `If-Match` does not match — client keeps local edits, offers reload / save as copy |
| 422 | `validation_failed` (`errors: { path: [msg] }`), `export_blocked` (`issues`) | Structural validation failure; export blocked by content errors |
| 428 | `if_match_required` | Missing `If-Match` |
| 429 | `rate_limited` | Rate limit exceeded |
| 503 | `renderer_unavailable` | Renderer cannot be reached (export job error code / health) |

## Profile (added 2026-11-30, ADR 0008)

| Method | Path | Notes |
|--------|------|-------|
| GET | `/profile` | The caller's profile; created empty on first read. Returns `ETag`. |
| PUT | `/profile` | Replaces the profile. `If-Match` required (428 missing, 412 stale). 422 with `errors` keyed by path, e.g. `skills[2].name`. |
| POST / PUT / DELETE | `/profile/experience`, `/profile/projects`, `/profile/education`, `/profile/certifications` (PUT and DELETE on `/{id}`) | One record per call (ADR 0054). `If-Match` required (428, 412); returns the whole profile with a new `ETag`. Someone else's id: 404. 422 `errors` keyed by field (`end`, `repositoryUrl`, `bullets[0]`). Skills are sent by name. |
| PUT | `/profile/{section}/order` | `{ "ids": [...] }`, every id of the section exactly once (else 422). |
| PUT | `/profile` (links) | Optional `links` `{ linkedin, github, portfolio, website }`: http(s) only, LinkedIn and GitHub on their own sites; empty is unset; leaving `links` out keeps them. `skills[].source` may also be `experience` or `project`. The profile also returns `experience`, `projects`, `education`, `certifications`, `links`, and per skill `usedMonths`, `undatedUses`, `usedIn`. |
| GET | `/profile/import/base-resume` | "Fill from my base resume": a proposal (`records`, items marked `new`/`same`/`changed`) from the stored resume. No AI; stores nothing. 404 without a base resume. |
| POST | `/profile/import/apply` | `If-Match` required. Adds the reviewed items, or merges them into an existing record (`replaceId`), in one save; never deletes or removes a skill link. Item: `{ replaceId?, key?, item, experienceKey?, fields? }`; on a merge a value already there is kept unless its camelCase field name is in `fields`, blanks are filled, skills are only added. Guests: 403 `account_required` on every record and import endpoint. Returns the profile. |
| GET | `/roles?search=` | Up to 10 roles whose job titles contain every query word. Fewer than 2 characters returns no items. |
| GET | `/roles/{code}/skills` | Suggested skills for a role, in-demand technologies first. 404 for an unknown code. |
| GET | `/institutions?search=` | Universities and colleges (ROR, ADR 0057) for the Education box. `{ "items": [{ "name": "Massachusetts Institute of Technology", "detail": "United States" }] }`: at most 10, best first (exact short name such as "MIT", starts with, every word starts a word, contains; case, accents, dots and hyphens ignored; secondary schools after universities). Fewer than 2 characters returns no items; the query is cut at 100 characters. Signed in only (401). |
| GET | `/degrees?search=` | The same shape for degrees; `detail` is the short form (`{ "name": "Bachelor of Technology", "detail": "B.Tech." }`). "btech", "b.tech", "b tech" and "bachelor of tech" all find it. |
| GET | `/fields-of-study?search=` | The same shape for fields of study (`detail` is null): "cs", "comp sci" find Computer Science. |

```jsonc
// Profile
{ "targetRole": "Software Engineer", "roleCode": "15-1252.00", "roleTitle": "Software Developers",
  "seniority": "senior",            // entry | mid | senior | lead | principal | executive | null
  "skills": [{ "id": "…", "name": "C#",
               "kind": "technology", // technology | professional | knowledge
               "group": "Development environment software", // optional catalogue category
               "level": "expert",    // beginner | intermediate | advanced | expert
               "years": 12,          // 0–60 or null
               "topStrength": true,  // at most 10 per profile
               "source": "role" }],  // manual | role | linkedin | resume
  "updatedAt": "…" }
// PUT body: targetRole, roleCode, seniority, skills[]. A skill sent with its id keeps that id;
// one without (or with an id that is not the caller's) is created; skills left out are removed.
// Limits: 200 skills, names 1–80 characters and unique ignoring case.

// GET /roles?search=senior software engineer →
//   { "items": [{ "code": "15-1252.00", "title": "Software Developers",
//                 "matchedTitle": "Senior Software Engineer", "seniority": "senior" }] }
// Level words (senior, sr, junior, jr, lead, principal, staff, entry, mid) are set aside when the
// catalogue has no title containing them; "seniority" is then the level they imply, otherwise null.
// GET /roles/{code}/skills → { "code", "title", "source": "O*NET 31.0",
//   "skills": [{ "name", "kind", "group", "hot", "inDemand" }] }
```

### Related skills (ADR 0010)
`POST /skills/related` with `{ "names": ["ASP.NET", "C#"] }` (at most 200 names; 422 beyond that) →
`{ "items": [{ "name": "Entity Framework", "kind": "technology", "because": ["ASP.NET"] }] }`.
Reads only; nothing is stored. Up to 18 items, most-supported first. `source` on a profile skill may now also be `related`.

### Seniority in role search
See the `GET /roles` example above: `seniority` is non-null only when a level word was set aside.

### Profile details and resume import (ADR 0011)
Profile bodies (GET and PUT) also carry `fullName`, `currentTitle` and `currentClient` (each up to 200
characters, null when empty). Omitting them on PUT clears them, like every other field.

| Method | Path | Notes |
|--------|------|-------|
| GET | `/profile/import` | `{ "aiEnabled": false, "maxBytes": 5242880, "accepted": [".docx", ".pdf"] }` |
| POST | `/profile/import/resume` | `multipart/form-data` with one part named `file`. Returns a proposal; stores nothing. Own rate limit (429). |

```jsonc
// 200
{ "fullName": "Avery Example", "currentTitle": "Senior Software Engineer", "currentClient": "Contoso Bank",
  "skills": [{ "name": "ASP.NET Core", "kind": "technology" }],   // at most 60
  "method": "basic",                                              // or "ai"
  "warnings": ["Some details could not be found. Fill in the empty fields yourself."] }
```
Errors: 422 `validation_failed` (no file, empty file), 413 `payload_too_large` (over 5 MB),
415 `unsupported_file` (content is neither a PDF nor a Word document), 422 `file_unreadable`
(damaged, password-protected, or no text).

## Positions and analysis (ADR 0012)

| Method | Path | Notes |
|--------|------|-------|
| GET | `/positions` | `{ "items": [PositionSummary], "aiEnabled": bool }`, newest first (at most 200). |
| POST | `/positions` | `{ title, clientName?, description }` → 201. Title 1–200, client ≤ 200, description 50–20,000 characters. 409 `limit_reached` at 200 positions. |
| GET | `/positions/{id}` | Position with its latest analysis (or `analysis: null`). |
| DELETE | `/positions/{id}` | 204; analyses go with it. |
| POST | `/positions/{id}/analysis` | Compares with the caller's current profile, stores and returns a new analysis. 409 `profile_empty` when the profile has no skills. Own rate limit (429). May take tens of seconds with AI. |

```jsonc
// Analysis
{ "id": "…", "matchScore": 63,            // 0–100, calculated by the application
  "summary": "…",
  "requirements": [{ "skill": "SQL Server", "importance": "must",   // must | nice
                     "status": "have",                              // have | missing — decided by the application
                     "profileSkill": "Microsoft SQL Server",       // the person's own skill that covers it, or null
                     "evidence": "Requirements: C#, ASP.NET Core and SQL Server." }],
  "strengthsToLead": ["C#"], "keywords": ["banking"],
  "method": "ai",                         // ai | basic
  "model": "gpt-6.2-astra",               // null for basic
  "createdAt": "…", "warnings": [] }
```
Positions are owner-scoped: another user's id is a 404.

## Base resume and client research (ADR 0013)

| Method | Path | Notes |
|--------|------|-------|
| POST | `/profile/base-resume` | `{ "content": ResumeContent }` → saves it as a new resume and returns the profile with a **new ETag**. 422 for missing or invalid content. |
| POST | `/positions/{id}/client-research` | Web research on the position's client. Returns a `ClientBrief`. 409 `client_missing`; 503 `ai_unavailable` when no provider is configured or it fails. Own rate limit. |

- Profile bodies carry `baseResume: { id, name, updatedAt } | null` (read-only; set only through the call above).
- `POST /profile/import/resume` responses carry `resume: ResumeContent | null` (non-null only when the AI reader found work history).
- Position bodies carry `clientBrief: { summary, sources: [{ title, url }], model, createdAt } | null`.
  `summary` is plain text; every `url` is http(s).

## Tailoring (ADR 0014)

| Method | Path | Notes |
|--------|------|-------|
| GET | `/positions/{id}/tailoring` | `{ "tailoring": Tailoring | null, "aiEnabled": bool }`: the latest proposal that was not replaced. |
| POST | `/positions/{id}/client-research` (addition) | Without `?fresh=true`, a brief found for this client in the last 30 days (for this or another of the caller's positions) is returned and the web is not searched. |
| POST | `/positions/{id}/analysis` (addition) | Asked for again with nothing it depends on changed, the stored AI analysis is returned with a warning saying so. |
| POST | `/positions/{id}/tailoring` | Proposes changes to the base resume. Without `?fresh=true`, wording the AI agent already proposed for this position and this exact resume is used again (no AI call; a warning says so); `?fresh=true` asks the agent again. 409 `base_resume_missing`. Own rate limit. Replaces a proposal still waiting. |
| POST | `/positions/{id}/tailoring/{tailoringId}/apply` | `{ "accepted": ["chg_1", …] }` → creates a new resume. 422 if none or unknown ids; 409 `invalid_state` if already used or replaced; 409 `proposal_stale` if the base resume changed. |

```jsonc
// Tailoring
{ "id": "…", "status": "proposed",          // proposed | applied
  "method": "ai", "model": "gpt-6.2-astra", "createdAt": "…",
  "changes": [{ "id": "chg_1",
                "type": "rewrite_bullet",    // rewrite_bullet | rewrite_summary | reorder_skills | add_skill | suggest_skill | add_bullet | remove_bullet
                "where": "Lead Engineer · Northwind",
                "before": "…", "after": "…", "reason": "…",
                "decision": null }],         // accepted | rejected once applied
  "droppedCount": 1,                         // proposals refused by the truthfulness checks
  "tailoredResume": null,                    // { id, name } once applied
  "warnings": [] }
```

## Confirming gaps (ADR 0015, addition)

| Method | Path | Notes |
|--------|------|-------|
| POST | `/positions/{id}/analysis/confirm` | `{ "have": ["ASP.NET Core", …] }`: gaps from the latest analysis the person says they have. Each is saved to the profile as a skill (version lists dropped) and a new analysis is stored with them counted. Returns the JobAnalysis. 409 `not_analysed`; 422 if empty or not one of the gaps; 409 `limit_reached` at the profile's skill limit. No AI is used. |

## A resume for one job (ADR 0018)

| Method | Path | Notes |
|--------|------|-------|
| POST | `/positions/{id}/base-resume` | Multipart `file` (.docx or .pdf, ≤ 5 MB). Reads it with the AI reader, saves it as a new resume, keeps the file with it and makes it the resume this position is tailored from. Returns the Position. 503 `ai_unavailable` without the AI reader; 409 `resume_unreadable` if no work history could be read; 413/415 as for other uploads. Own rate limit. Discards a proposal still waiting. |
| PUT | `/positions/{id}/stage` | `{ "stage": "saved" | "applied" | "interviewing" | "offer" | "closed" }`: where the person's application stands (ADR 0037). Their own record; nothing is sent anywhere. Returns the Position (which carries `stage`). `422` for anything else. The list of positions carries `stage`, `hasReply` and `hasPrep` for each. |
| PUT | `/positions/{id}/page-target` | `{ "pages": 1 | 2 | 3 | null }`: how many pages the tailored resume should be; null means as many as the resume it is tailored from. Returns the Position. 422 for another number. Discards a proposal still waiting. |
| PUT | `/positions/{id}/experiences` | `{ "experiences": [{ title, employer, client?, location?, start: "2022-03", end?: "2024-06", current: bool, notes? }] }` (at most 3; replaces the list): positions the person adds for this job only. Returns the Position, which carries `experiences`. 422 with field errors. Discards a proposal still waiting. |
| DELETE | `/positions/{id}/base-resume` | Back to the profile's base resume. Returns the Position. The uploaded resume stays in the library. |

`POST /positions` also accepts `pageTarget` (1 to 3). Position bodies carry `pageTarget` and
`baseResume.pages` (the length of that resume). A change of type `remove_bullet` takes one bullet point out
to keep to the page count (`before` is the point, `after` is empty).

Position bodies carry `baseResume: { id, name, forThisJob, pages } | null`: the resume tailoring starts from
(`forThisJob` false means the profile's base resume; null means there is none yet).

## Download, job details and keyword match (ADR 0015)

| Method | Path | Notes |
|--------|------|-------|
| GET | `/resumes/{id}/download` | The resume as a file. `?format=docx` (default) or `pdf`. `Content-Disposition: attachment` with a safe file name from the resume name; `Cache-Control: no-store`. 422 for another format; 404 if not the caller's. |

- `POST /positions` also accepts `keywords: string[]` (≤ 25, each ≤ 60 characters; trimmed, repeats dropped)
  and `notes: string` (≤ 1,000 characters). Position bodies return `keywords: string[]` and `notes: string | null`.
- A change of type `suggest_skill` adds a skill the job asks for that is in neither the resume nor the profile
  (`before` empty, `after` the skill). The web app leaves it unticked; it is applied only if its id is accepted.
- A change of type `remove_bullet` may carry `forNewPoints: true`: it is only needed to make room for the
  suggested new points. The web app ticks it to begin with and keeps it in step with them: unticked as they are unticked.
- A change of type `add_bullet` is a new bullet point suggested for one position (`before` is empty, `after` is
  the point, `where` names the position). See ADR 0017.
- Tailoring bodies carry `keywordMatch` and may contain changes of type `add_skill` (`before` is empty,
  `after` is the skill):

```jsonc
"keywordMatch": { "before": 58, "after": 75,          // percent of terms covered; null on proposals made before this existed
  "terms": [{ "term": "Azure",
              "status": "added",                       // covered | added | missing
              "inProfile": true }] }
```
While `proposed`, `after` assumes every change is accepted; once `applied` it reflects the accepted ones.

## Keeping the uploaded format (ADR 0016)

| Method | Path | Notes |
|--------|------|-------|
| GET | `/resumes/{id}/source-file` | `{ "sourceFile": { fileName, current, createdAt } | null }`. `current` is false once the resume has changed since the file was attached. |
| POST | `/resumes/{id}/source-file` | Multipart `file` (.docx or .pdf, ≤ 5 MB; `sourceFile.kind` is `docx` or `pdf`). Keeps it, replacing any earlier one; the response also carries `found` and `total` (parts of the resume recognised in the file). 415 `unsupported_file` for any other type; 422 `file_unreadable`; 422 `validation_failed` (`errors.file`) when nothing of the resume is found in it. Own rate limit. |
| DELETE | `/resumes/{id}/source-file` | 204. |
| GET | `/resumes/{id}/source-file/content` | The kept file itself, `Content-Disposition: inline`, `Cache-Control: no-store`. 404 when none is kept or the resume is not the caller's. |

- `GET /resumes/{id}/download` returns the kept file when it is `current` and of the format asked for; otherwise the standard layout.
- Tailoring bodies carry `originalFormat: true | false | null` once applied (kept / could not be kept / nothing uploaded).

## Resume links

`GET /resume-links` → `{ baseResumeId: string | null, links: [{ resumeId, positionId, title, clientName, kind, at }] }`.
Read-only, for arranging the resume library. `kind` is `tailored` (created by tailoring for that position) or
`source` (uploaded to be tailored from, for that position only). `at` is a UTC time ending in `Z`. Only the
current user's positions are looked at; a link goes when its position is deleted.


## Deleting a position with its resumes

`DELETE /positions/{id}?resumes=true` deletes the position and the resumes that belong to it alone: the ones
tailored for it and one uploaded for it. They are deleted whether or not they were archived, with their saved
versions, kept Word file and exported files. The profile's base resume is never deleted this way. Without the
flag only the position (with its analyses and proposals) is deleted, as before.

Position summaries (`GET /positions`) also carry `tailoredCount`, `lastTailoredAt` and `resumeCount`;
`createdAt` and `lastTailoredAt` are UTC times ending in `Z`.

`DELETE /resumes/{id}?active=true` deletes a resume that is not archived; without the flag a resume must be
archived first (409 `not_archived`). The web app sends the flag only after the person confirms the deletion.


## Replies to recruiters

- `GET /job-search/preview?keywords=&location=` (ADR 0036): for a free try session. Returns
  `{ configured, items: [{ title, company, location, remote, postedAt, source, applyUrl, employmentType, salary }],
  total, fromKept }`: the newest few listings of the past week, without descriptions or matching. 422 for a
  query under two characters; 429 `search_limit_reached` past a visitor's daily or all visitors' monthly number.
- `POST /interview-prep/preview` with `{ description?, topic? }` (ADR 0036): for a free try session. One of the
  two is needed: a job description (50 to 20,000 characters) or a role, skill or topic (2 to 120). Returns
  `{ roleFocus, expectations[≤3], topics[≤4: { topic, priority, whatToKnow[] }], questions[≤3: { question, kind,
  goodAnswer[] }], fromDescription, method }`. Nothing is kept. 429 `preview_limit_reached` after two for a
  visitor, 429 `ai_limit_reached`, 503 for a topic when AI is unavailable.
- `GET /reply-details`, `PUT /reply-details` → `{ workAuthorization, availability, location }`, each a string of
  at most 200 characters or null. The person's standing answers, kept with their profile.
- `GET /positions/{id}/prep` → `{ prep: InterviewPrep | null }`; `POST /positions/{id}/prep` (no body) makes one
  from the profile as it is now, keeps it in place of any earlier one and returns it (ADR 0033). `InterviewPrep` is
  `{ roleFocus, expectations: [{ area, why, evidence }], topics: [{ topic, priority: high|medium|low,
  status: learn|refresh|strong, profileSkill, whatToKnow[], evidence }], questions: [{ question, kind, topic,
  goodAnswer[] }], stories: [{ about, fromWork, prompt }], method: ai|basic, model, createdAt, warnings[] }`.
  409 `profile_empty` when the profile has no skills. One use of the AI allowance when AI is used.
- `POST /positions/{id}/prep/explain` with `{ topic }` (the name of one of the preparation's topics) writes a
  detailed explanation of it, keeps it, and returns the whole `InterviewPrep`, in which that topic now has
  `detail: { overview, points: [{ point, explanation, example, sayIt }], mistakes[], model, createdAt }`.
  409 `no_preparation`, 422 for a topic that is not there, 429 `ai_limit_reached`, 503 `ai_unavailable`.
- `POST /positions/{id}/prep/more` with `{ what: "questions" | "topics", kind?: string }` adds further questions
  (all of `kind`, when given) or topics to the preparation and returns the whole `InterviewPrep`. `POST
  .../prep/explain` with `more: true` adds further points to a topic already explained. At most 30 topics, 40
  questions and 14 explained points for a topic (422 beyond that). Same refusals as above.
- `POST /positions/{id}/prep/answer` with `{ question }` (the text of one of the preparation's questions) writes
  a full answer, keeps it, and returns the whole `InterviewPrep`, in which that question now has
  `answer: { answer, example, followUps[], fromResume, toFill[], model, createdAt }`. Same refusals as above.
- `GET /positions/{id}/reply` → `{ recruiterEmail: string | null, reply: Reply | null }`.
- `POST /positions/{id}/reply` with `{ recruiterEmail?: string }` (at most 8,000 characters) writes a reply and
  keeps it in place of any earlier one. Returns `Reply`:
  `{ subject, body, to, toFill: string[], warnings: string[], method: "ai" | "basic", model, createdAt, resumeId, resumeName }`.
  `to` is the recruiter's address found in their email; `toFill` lists gaps left in square brackets; `resumeId`
  is the resume to attach. Nothing is sent to anyone. Rate-limited with the other AI operations.

## Job search (ADR 0029)
Accounts only (`403 account_required` for a free try).
- `GET /job-search/latest` → `{ configured, canSearch, items, fetchedAt, searchesLeftToday, total }`: the five newest listings from what the person's opening search (role, leading skills, place, the past day) kept in the last 24 hours, for the start page (ADR 0037). It never asks the listings service and costs nothing; `items` is empty when nothing is kept, and `canSearch` is false when the profile has no role or skills. Accounts only.
- `GET /job-search/defaults` → `{ configured, keywords, skillWords, location, searchesLeftToday, skills }` from the profile:
  `keywords` is the job title: the target role (or current title). `skillWords` is the three leading skills (top strengths first), comma-separated; `skills` is how many skills the profile has.
- `GET /job-search?keywords=&skills=&location=&remote=&posted=&page=` → `{ configured, items, fromKept, fetchedAt,
  searchesLeftToday, page, hasMore, skillsCompared }`. Items are ordered by how many of the caller's profile skills each
  names (`matchedSkills` on each item, with `matchedTopStrengths`; a top strength counts twice); ties keep the service's order. One page here is up to 30 listings
  (`JobSearch:PagesPerSearch` × 10). `posted` is `all` \| `today` \| `3days` \| `week` \| `month`; `page` 1–5, and a
  page after the first can only follow the one before it (the service pages by cursor). Each
  item: `id, title, company, location, remote, postedAt, source, applyUrl, description, employmentType, salary, sources, categories`
  (`categories`: any of `linkedin`, `indeed`, `dice`, `monster`, and at most one of `vendor`, `government`, `direct`)
  (plain text; `applyUrl` is http(s) or null). `keywords` (job title) and `skills` are sent to the service as one search and either alone will do. `422` with `errors.keywords` / `skills` / `location` / `posted` / `page`;
  `429 search_limit_reached`; `503 ai_unavailable` when the service cannot be reached and nothing was kept.
  Also on the answer: `employerJobsOpen` (how many open jobs on employers' own sites fit the search whenever they were posted, words and
  meaning together, without jobs marked "Not for me"; at most what a page can show), and on an item `foundByMeaning` (true: not found by
  the words of the title but close in meaning; ADR 0056). Items found by the words come first in every order, `foundByMeaning` ones
  follow as a group, closest first (never on page 2 and later; at most 4 where the words found 1 to 9, fewer where they found more, none for 30 or more;
  the closest 3 where the words found nothing). Jobs marked "Not for me" are left out of both.
  `note?: { code: "search_limit_reached" | "email_unconfirmed" | "ai_unavailable", text: string } | null` (additive; absent or null for old clients to ignore):
  present when the listings service refused or could not answer and the items are only `foundByMeaning` ones, so the person can be told why there are few
  (with any exact match the refusal stays unsaid, as before). Never an error status.
- `GET /job-search/listings/{id}/similar` and `GET /positions/{id}/similar` (ADR 0056) → `{ state, items }`, signed-in accounts only
  (`403 account_required` for a visitor; listings rate limit, 60 a minute). `state` is `found` (1 to 6 items), `none` (nothing close
  enough) or `unavailable` (feature off, no key, the month's allowance used, slow or failed; `items` empty). An item:
  `id` (`cs-...`, opens with the listing page), `title, company, location, remote, postedAt, employmentType, salary`. `{id}` is an employer's
  job (`cs-...`, answered from stored numbers, no call) or a listing from elsewhere the person opened; or, for positions, one of the person's own
  (someone else's or unknown: `404 not_found`). A kept job from an email or typed never has its text sent: its title only, or the stored numbers of an
  employer's job with the same title and employer. One job for each employer and title; never the job itself, one marked "Not for me", a disabled
  employer's, a closed job or one outside the country.

## AI allowance (ADR 0024)
`GET /ai-budget` → `{ limit, used, remaining, resetsAt }` for the caller today (UTC); `limit` and `remaining`
are null when no limit is set. Over the limit, analysis, tailoring, replies and resume reading answer as
usual with `method: "basic"` and a warning; client research answers `429 ai_limit_reached`.

## Accounts and sign-in (ADR 0023)
With `Auth:Mode=Accounts` every route except these and `/health/*` needs a session and answers
`401 unauthenticated` without one. The session is the `cs_session` cookie (HttpOnly, SameSite=Lax, Secure
outside development). Unsafe methods need the `X-CareerStudio-Client` header as everywhere else.

| Method | Path | Body | Answer |
|--------|------|------|--------|
| GET | `/auth/session` | – | `200 { mode: "accounts" \| "local", signedIn, email, registrationOpen }`. Never an error for a signed-out visitor. |
| POST | `/auth/register` | `{ email, password }` | `200` session, and the cookie. `422 validation_failed` with `errors.email` / `errors.password`; `409 email_taken`; `403 registration_closed`; `403 signup_by_email` wherever email can be sent (an account is then made with `/auth/sign-up`, ADR 0040). |
| POST | `/auth/delete-account` | `{ password }` | `204`; the account and everything kept for it is removed and the session ends. `422 validation_failed` with `errors.password` for a wrong or missing password (wrong ones lock as at sign-in); `409 no_password` for a free try. |
| POST | `/auth/sign-in` | `{ email, password }` | `200` session, and the cookie. `401 invalid_credentials` (same message for an unknown address and a wrong password). A locked account answers the same `401` as a wrong password, right password or not (ADR 0040). |
| POST | `/auth/sign-out` | – | `204`; the cookie is cleared and that session is ended on the server (a copy of its cookie is refused from then on). Other sessions of the account carry on. |
| POST | `/auth/password` | `{ currentPassword, newPassword }` | `204`; every other session of the account ends. `422` with `errors.currentPassword` / `errors.newPassword`. |

| POST | `/auth/verify-email` | `{ token }` | `204`; `400 invalid_token` when expired, used or unknown. Signed in or not. |
| POST | `/auth/verify-email/resend` | – | `204` (signed in). `429 email_recently_sent` within a minute of the last; `503 email_unavailable`. |
| POST | `/auth/forgot-password` | `{ email }` | `204` whether or not the address has an account. `422` for a malformed address; `503 email_unavailable` when no email service is set up. |
| POST | `/auth/reset-password` | `{ token, password }` | `204`; every session of the account ends. `400 invalid_token`; `422` with `errors.password`. |

| POST | `/auth/sign-up` | form: `firstName`, `lastName`, `email`, `location`?, `resume`? (file) | `204`; a link is emailed (ADR 0027). `422` with `errors.firstName` / `lastName` / `email` / `location` / `resume`; `413`; `503 email_unavailable`. The answer is the same for an address that already has an account (its owner is emailed instead) and for one already started (its link is sent again; what was first entered is kept). |
| POST | `/auth/sign-up/resend` | `{ email }` | `204` whether or not an account was started. |
| POST | `/auth/sign-up/check` | `{ token }` | `200 { firstName, email }`; `400 invalid_token`. |
| POST | `/auth/sign-up/complete` | `{ token, password }` | `200` session, and the cookie. `400 invalid_token`; `422` with `errors.password`. |
| GET, DELETE | `/auth/sign-up/resume` | – | The resume uploaded at sign-up, for its owner: the file (or `404`); `204` on delete. |

| POST | `/auth/guest` | – | `204` and the cookie: a free try (ADR 0028). `403 account_required` when one has been used from this network today or free tries are off. A free try's second job, and deleting its job, answer `403 account_required`. |

The session also carries `guest`, `guestUsed` (its one job is made) and `guestsAllowed`.

The session also carries `signupByEmail` (accounts are started this way) and `signupResume` (the waiting
file's name, or null).

The session also carries `confirmEmail`: true while the account has yet to open its confirmation link
(ADR 0025). Until then AI work answers with `method: "basic"` and a warning.

All of these except session and sign-out share the `auth` rate limit (`RateLimit:AuthPerMinute`, default 10 a
minute per address): `429 rate_limited`. In `LocalSingleUser` mode the session reports `mode: "local"` and
the other routes answer `409 accounts_off`.

## Learning progress (ADR 0030)
Accounts only (`403 account_required` for a free try).
- `GET /learning/progress` → `{ items: [{ lesson, step, done, updatedAt }] }`, the caller's own.
- `PUT /learning/progress/{lesson}` with `{ step, done }` → the stored `{ lesson, step, done, updatedAt }`. Progress
  only moves forward: the stored step is the larger of the two, and `done` once true stays true. `lesson` is
  lower-case words joined by hyphens (at most 80 characters); `step` 1–50. `422` with `errors.lesson` / `step`.
- `DELETE /learning/progress` → `204`. Forgets all of the caller's progress.

## Lessons written by AI (ADR 0030)
- `GET /learning/lessons` → `{ items: [{ id, slug, course, module, title, status, model, createdAt, lesson }] }`. Every
  account gets the published ones; the owner also gets drafts. `lesson` is the lesson in the web application's shape.
- Owner only (`404 not_found` for anyone else):
  - `POST /learning/lessons` with `{ course, courseTitle, module, moduleTitle, kind: "code" | "system", topic, existing: [{ slug, title }] }`
    → the new draft. One AI run. `422` for what was asked; `409 lesson_unfit` when the answer failed the checks
    twice; `409 too_many_drafts`; `429 ai_limit_reached`; `503 ai_unavailable`.
  - `POST /learning/lessons/{id}/publish`, `POST /learning/lessons/{id}/unpublish` → the lesson.
  - `DELETE /learning/lessons/{id}` → `204`.

## Job requirements from email (ADR 0039)
Accounts only (`403 account_required` for a free try).

| Method | Path | What it does |
|---|---|---|
| GET | `/mail` | `{ forwardAddress, forwardConfirm, gmail: { available, connected, address, checkedAt, problem, canDraft }, digest: { on, hour, timeZone }, auto: { on, minTopStrengths }, canEmail, newCount, readByAi }`. `forwardAddress` is null when this copy cannot receive mail. The Gmail permission itself is never returned. |
| PUT | `/mail/digest` | `{ on, hour (0 to 23), timeZone (IANA name) }`. `422` when any is missing or unknown; `409 email_unavailable` when switched on where no email can be sent. Returns the status. |
| GET | `/mail/gmail/connect` | `{ url }`: where on Google's site to send the person. `409 gmail_unavailable` when not set up. |
| GET | `/mail/gmail/callback` | Where Google sends the person back. Redirects to `/job-emails?gmail=connected|declined|expired|failed`. |
| DELETE | `/mail/gmail` | Forgets the connection and gives the permission up at Google. Returns the status. |
| POST | `/mail/check` | Looks at the connected inbox now: `{ checked, found }`. `409 gmail_not_connected`, `429 check_limit_reached`, `502 gmail_failed`. |
| GET | `/mail/leads` | `{ items }`: requirements found, new ones first, without the email's text. |
| GET | `/mail/leads/{id}` | One requirement, with `description` (the email's text). |
| POST | `/mail/leads/{id}/add` | Makes it one of the person's jobs; returns the requirement with `positionId`. Asking again gives the same job. |
| POST | `/mail/leads/{id}/prepare` | Prepares a reply: makes it a job, tailors the resume with the changes that need no answer, writes the reply, and leaves it in the person's Gmail as a draft with the resume attached. Nothing is sent. Returns the requirement with `preparedAt`, `hasDraft` and `prepNotes` (what to look at before sending). `409 base_resume_missing` when there is no resume to attach. |
| PUT | `/mail/auto-prepare` | `{ on, minTopStrengths (1 to 5) }`: prepare a reply without being asked for a new requirement that names that many top strengths. `POST /mail/check` then returns `toPrepare`, the ids to prepare (five at most). |
| POST | `/mail/leads/{id}/dismiss`, `/restore` | Sets it aside, or brings it back. |
| DELETE | `/mail` | Deletes every requirement, the Gmail connection and the morning email, and replaces the forwarding address. `204`. |

Not under `/api`, and not for people; each needs its secret in `X-CareerStudio-Hook` (or `?key=`), and answers `404` without it:
- `POST /hooks/mail/inbound` with `{ to, from, subject, text, html, messageId, date }`: an email handed over by the receiving service. Always `202`.
- `POST /hooks/mail/run`: the morning run. `{ ran, sent }`.

## Portfolio (ADR 0042)
Accounts only (`403 account_required` for a free try), except the last, which anyone may call.
- `GET /portfolio` → `{ exists, fromResume, slug, design, published, searchable, content, url, updatedAt, publishedAt, designs }`.
  With none saved, `exists` is false and `content` is a suggestion made from the resume and profile.
- `GET /portfolio/from-resume` → the `content` the resume and profile would make now. Saves nothing.
- `PUT /portfolio` `{ slug, design, searchable?, content }` → the portfolio. `422` with `errors.slug` / `design` /
  `content.name` / `content.email` / `content.links[i].url` / `content.projects[i].url`.
- `POST /portfolio/publish` `{ published }` → the portfolio. `409 portfolio_missing` before the first save;
  `403 email_unconfirmed` to publish with an unconfirmed address.
- `DELETE /portfolio` → `204`.
- `GET /public/portfolios/{slug}` (no sign-in) → `{ slug, design, searchable, content, updatedAt }` for a published
  portfolio, with hidden items left out and `content.email` empty unless shown. `404` otherwise, the same for
  one that is not published as for one that does not exist.

`content`: `name, headline, location, about, email, showEmail, links[{ label, url }], skills[], projects[{ name,
description, url, technologies[], shown }], experience[{ title, organisation, period, summary, points[], shown }],
education[{ qualification, institution, period, shown }]`. Plain text throughout; `url` is http(s) or empty.

