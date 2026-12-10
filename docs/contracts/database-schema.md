# Database schema — Release 1.0

SQL Server, managed by EF Core migrations (`src/CareerStudio.Modules/Shared/Persistence/Migrations`).
All timestamps are UTC `datetime2`. Primary keys are `uniqueidentifier` (UUID v7, generated in the app).
V1.1+ entities (Profile, Employment, Evidence, Job, Match …) are intentionally **not** created yet.

## Tables

### Users
| Column | Type | Notes |
|--------|------|-------|
| Id | uniqueidentifier PK | |
| Email | nvarchar(320) | unique |
| AuthProviderId | nvarchar(200) | unique; `local:default` for the local single user, `password:{id}` for an account with a password |
| CreatedAt | datetime2 | |
| PasswordHash | nvarchar(300) null | salted PBKDF2 hash (ADR 0023); null when the account has no password |
| SecurityStamp | nvarchar(64) | random; replaced when the password changes, which ends older sessions |
| FailedSignIns | int | wrong passwords since the last success or lock |
| LockedUntil | datetime2 null | sign-in refused until then |
| LastSignInAt | datetime2 null | |
| EmailVerifiedAt | datetime2 null | when the confirmation (or a reset) link was opened |

### JobSearchResults, JobSearchUses (ADR 0029)
| Table | Column | Type | Notes |
|-------|--------|------|-------|
| JobSearchResults | QueryKey | nvarchar(64) PK | SHA-256 of the normalised search; no record of who searched |
| | ResultsJson | nvarchar(max) | the cleaned listings |
| | FetchedAt | datetime2 | rows older than two days are deleted |
| JobSearchUses | Scope | nvarchar(40) | an account id, or `all`; PK with Period |
| | Period | nvarchar(10) | a day for an account, a month for `all` |
| | Count | int | new searches made |

### GuestVisits (ADR 0028)
| Column | Type | Notes |
|--------|------|-------|
| AddressKey | nvarchar(64) | SHA-256 of the day and the visitor's network address; PK with Day. The address itself is never stored |
| Day | date | UTC day |
| Count | int | free tries started |

A free try is a row in `Users` with `AuthProviderId` `guest:{id}` and a placeholder email address.

### Signups (ADR 0027)
| Column | Type | Notes |
|--------|------|-------|
| UserId | uniqueidentifier PK, FK → Users | cascade delete |
| FirstName, LastName | nvarchar(100) | as entered |
| Location | nvarchar(200) null | |
| ResumeFile | varbinary(max) null | the uploaded file; cleared once read into the profile or declined |
| ResumeFileName | nvarchar(200) null | shown back only; never used as a path |
| CreatedAt | datetime2 | |

### AccountTokens (ADR 0025)
| Column | Type | Notes |
|--------|------|-------|
| Id | uniqueidentifier PK | |
| UserId | uniqueidentifier FK → Users | cascade delete |
| Purpose | nvarchar(20) | `verify` \| `reset` \| `signup` |
| TokenHash | nvarchar(64) | unique; SHA-256 of the link's secret, which is never stored |
| CreatedAt, ExpiresAt | datetime2 | |
| UsedAt | datetime2 null | set when the link is used |

### AiDailyUse (ADR 0024)
| Column | Type | Notes |
|--------|------|-------|
| UserId | uniqueidentifier FK → Users | cascade delete; PK with Day |
| Day | date | UTC day |
| Runs | int | AI runs counted that day; no content is kept |

### Resumes
| Column | Type | Notes |
|--------|------|-------|
| Id | uniqueidentifier PK | |
| UserId | uniqueidentifier FK → Users | cascade delete |
| Name | nvarchar(200) | required, trimmed |
| TargetRole | nvarchar(200) null | |
| Status | nvarchar(20) | `draft` \| `archived` |
| CurrentRevisionId | uniqueidentifier null FK → ResumeRevisions | no action; set in the create transaction |
| IdempotencyKey | nvarchar(100) null | unique per user (filtered index) |
| CreatedAt, UpdatedAt | datetime2 | |
| RowVersion | rowversion | optimistic concurrency; surfaced as the ETag |

Indexes: `IX_Resumes_UserId_UpdatedAt`; unique `(UserId, IdempotencyKey)` where key is not null.

### ResumeRevisions (immutable — insert only)
| Column | Type | Notes |
|--------|------|-------|
| Id | uniqueidentifier PK | |
| ResumeId | uniqueidentifier FK → Resumes | cascade delete |
| RevisionNo | int | unique with ResumeId, starts at 1 |
| SchemaVersion | int | content schema version (currently 1) |
| ContentJson | nvarchar(max) | see "Content schema" |
| DesignJson | nvarchar(max) | see "Design schema" |
| CreatedAt | datetime2 | |
| CreatedBy | nvarchar(100) | `user:{id}` today; future `ai-change:{id}` etc. |

### Templates
| Column | Type | Notes |
|--------|------|-------|
| Id | uniqueidentifier PK | |
| Key | nvarchar(50) | `compact-ats`, `classic-ats` |
| Version | int | unique with Key |
| Name | nvarchar(100) | display name |
| DefaultsJson | nvarchar(max) | a design document |
| IsActive | bit | |

### ExportJobs
| Column | Type | Notes |
|--------|------|-------|
| Id | uniqueidentifier PK | |
| UserId | uniqueidentifier FK → Users | no action |
| ResumeId | uniqueidentifier FK → Resumes | no action; jobs are deleted explicitly when a resume is permanently deleted |
| RevisionId | uniqueidentifier FK → ResumeRevisions | no action (frozen revision) |
| Status | nvarchar(20) | `queued` \| `running` \| `ready` \| `failed` \| `cancelled` |
| Formats | nvarchar(50) | comma list: `docx,pdf` |
| OverflowPolicy | nvarchar(10) | `block` \| `accept` |
| OverflowAccepted | bit | |
| Attempts | int | |
| ErrorCode | nvarchar(50) null | e.g. `pdf_conversion_failed`, `renderer_unavailable` |
| PageCount | int null | from the generated PDF |
| PageTarget | int null | snapshot of design.pageTarget |
| WarningsJson | nvarchar(max) null | |
| LockedUntil | datetime2 null | worker lease; expired leases are re-queued |
| CreatedAt, StartedAt, CompletedAt | datetime2 | |

Index: `IX_ExportJobs_Status_CreatedAt`.

### Artifacts
| Column | Type | Notes |
|--------|------|-------|
| Id | uniqueidentifier PK | |
| ExportJobId | uniqueidentifier FK → ExportJobs | cascade delete |
| Format | nvarchar(10) | `docx` \| `pdf` \| `png` |
| PageNo | int null | for `png` page images |
| StorageKey | nvarchar(300) | opaque key in `IArtifactStore`; never a user-supplied path |
| FileName | nvarchar(200) | sanitized download name |
| Hash | char(64) | SHA-256 |
| Bytes | bigint | |
| PageCount | int null | for `pdf` |
| CreatedAt, ExpiresAt | datetime2 | |

Index: `IX_Artifacts_ExportJobId`.

## Ownership
Every read/write is filtered by `UserId` resolved from `ICurrentUser`; child rows are reached only
through an owned parent. A foreign or unknown ID yields **404** (no existence disclosure).

## Content schema (ContentJson, schemaVersion 1)

```jsonc
{
  "schemaVersion": 1,
  "contact": { "fullName": "", "email": "", "phone": "", "location": "", "linkedin": "", "portfolio": "" },
  "sections": [
    {
      "id": "sec_…",              // stable, client-generated, ^[A-Za-z0-9_-]{1,64}$
      "type": "summary|experience|education|skills|projects|certifications|custom",
      "title": "Experience",
      "visible": true,
      "entries": [
        { "id": "ent_…", "fields": { "employer": "…" }, "bullets": [ { "id": "b_…", "text": "…" } ] }
      ]
    }
  ]
}
```

Fields per section type (all strings; months are `YYYY-MM`):

| Type | `fields` | `bullets` |
|------|----------|-----------|
| summary | `text` (single entry) | — |
| experience | `employer`, `client`, `title`, `location`, `start`, `end`, `current` (`"true"`/`""`) | responsibilities |
| education | `institution`, `degree`, `field`, `graduation`, `honors` | — |
| skills | `name` (group name) | ordered skill tags |
| projects | `name`, `employmentEntryId`, `start`, `end`, `description`, `technologies` | bullets |
| certifications | `name`, `issuer`, `earned`, `expires`, `status`, `credentialUrl` | — |
| custom | `text` | bullets |

Rules: current role ⇒ `end` empty; start ≤ end; overlapping roles are flagged, not rejected.
Older schema versions are upgraded **on read**; stored revisions are never rewritten.

## Design schema (DesignJson)

```jsonc
{
  "templateId": "compact-ats", "templateVersion": 1,
  "paperSize": "letter|a4",
  "fontFamily": "Arial|Calibri",
  "bodyPt": 9,            // 9–12, step 0.5
  "headingPt": 10,        // 10–14, step 0.5
  "marginsIn": 0.6,       // 0.5–1.0
  "lineSpacing": 1.0,     // 1.0–1.3
  "paragraphSpacingPt": 2,// 0–12
  "sectionOrder": ["sec_…"],
  "accentColor": "#000000",
  "pageTarget": 2         // 1 | 2 | null (flexible)
}
```

## Profile tables (added 2026-11-30, migration `AddProfiles`, ADR 0008)

### Profiles (one per user)
| Column | Type | Notes |
|--------|------|-------|
| Id | uniqueidentifier PK | |
| UserId | uniqueidentifier FK → Users, cascade | unique |
| FullName, CurrentTitle, CurrentClient | nvarchar(200) null | added by migration `AddProfileIdentity` |
| BaseResumeId | uniqueidentifier null | the base resume; deliberately not a foreign key (migration `AddBaseResumeAndClientBrief`) |
| TargetRole | nvarchar(200) null | free text |
| RoleCode | nvarchar(10) null | role catalogue code (ADR 0009) |
| Seniority | nvarchar(20) null | |
| CreatedAt, UpdatedAt | datetime2 | `UpdatedAt` is written on every save so the row version always changes |
| RowVersion | rowversion | ETag |

### ProfileSkills
| Column | Type | Notes |
|--------|------|-------|
| Id | uniqueidentifier PK | |
| ProfileId | uniqueidentifier FK → Profiles, cascade | indexed with Position |
| Name | nvarchar(80) | unique per profile ignoring case (enforced in validation) |
| Kind | nvarchar(20) | technology, professional, knowledge |
| Group | nvarchar(100) null | |
| Level | nvarchar(20) | |
| Years | int null | |
| IsTopStrength | bit | |
| Source | nvarchar(20) | manual, role, linkedin, resume |
| Position | int | display order |

Ownership: a profile is always looked up by the caller's `UserId`; there is no route that takes a profile id.

## Position tables (migration `AddPositions`, ADR 0012)

### Positions
| Column | Type | Notes |
|--------|------|-------|
| Id | uniqueidentifier PK | |
| UserId | uniqueidentifier FK → Users, cascade | indexed with CreatedAt |
| Title | nvarchar(200) | |
| ClientName | nvarchar(200) null | |
| Description | nvarchar(max) | 50–20,000 characters |
| ClientBriefJson, ClientBriefModel, ClientBriefAt | nvarchar(max) / nvarchar(100) / datetime2, null | checked web research about the client |
| CreatedAt, UpdatedAt | datetime2 | |
| RowVersion | rowversion | |

### PositionAnalyses (insert only; the latest is the current one)
| Column | Type | Notes |
|--------|------|-------|
| Id | uniqueidentifier PK | |
| PositionId | uniqueidentifier FK → Positions, cascade | indexed with CreatedAt |
| Method | nvarchar(20) | ai, basic |
| Model | nvarchar(100) null | provenance for AI results |
| MatchScore | int | |
| ResultJson | nvarchar(max) | the checked analysis |
| CreatedAt | datetime2 | |

### PositionTailorings (migration `AddPositionTailorings`, ADR 0014)
| Column | Type | Notes |
|--------|------|-------|
| Id | uniqueidentifier PK | |
| PositionId | uniqueidentifier FK → Positions, cascade | indexed with CreatedAt |
| BaseResumeId, BaseRevisionId | uniqueidentifier | what the proposal was made against (not foreign keys) |
| Status | nvarchar(20) | proposed, applied, discarded |
| Method / Model | nvarchar(20) / nvarchar(100) null | provenance |
| ChangesJson | nvarchar(max) | the checked changes, with the decision on each once applied |
| DroppedCount | int | proposals refused by the checks |
| ResultResumeId | uniqueidentifier null | the resume created from it |
| CreatedAt, DecidedAt | datetime2 | |

### Migration `AddPositionFocus` (ADR 0015)
| Table | Column | Type | Notes |
|-------|--------|------|-------|
| Positions | KeywordsJson | nvarchar(max) null | the person's keywords, a JSON array of strings |
| Positions | Notes | nvarchar(1000) null | the person's notes on what to emphasise |
| Positions | PageTarget | int null | pages wanted for the tailored resume (1 to 3); null = as many as the resume it is tailored from |
| PositionTailorings | PageTarget | int null | the page count the changes were proposed for; the tailored resume's standard layout is fitted to it |
| Positions | ExtraExperienceJson | nvarchar(max) null | positions the person added for this job only, a JSON array (ADR 0020) |
| Positions | ExperienceChangedAt | datetime2 null | when that list last changed; earlier agent wording is not reused |
| Positions | RecruiterEmail | nvarchar(max) null | the recruiter's email as the person pasted it (at most 8,000 characters) |
| Positions | ReplyJson | nvarchar(max) null | the latest reply written for the position |
| Positions | PrepJson | nvarchar(max) null | the latest interview preparation made for the position (ADR 0033) |
| Positions | Stage | nvarchar(20) not null, default 'saved' | where the person's application stands: saved, applied, interviewing, offer, closed (ADR 0037) |
| Positions | StageChangedAt | datetime2 null | when they last changed it |
| Profiles | WorkAuthorization, Availability, LocationPreference | nvarchar(200) null | standing answers used in replies to recruiters |
| Positions | BaseResumeId | uniqueidentifier null | a resume uploaded for this position, tailored from instead of the profile's base resume; not a foreign key (ADR 0018) |
| PositionTailorings | KeywordMatchJson | nvarchar(max) null | keyword coverage before and after, with each term's status |

Downloads add no tables: files are made on request and not stored.

### ResumeSourceFiles (migration `AddResumeSourceFiles`, ADR 0016)
| Column | Type | Notes |
|--------|------|-------|
| ResumeId | uniqueidentifier PK, FK → Resumes, cascade | one file per resume |
| RevisionId | uniqueidentifier | the revision whose wording the file contains; ignored when it is not the current one |
| FileName | nvarchar(200) | cleaned name, always `.docx` |
| Content | varbinary(max) | the Word file |
| CreatedAt | datetime2 | |

`PositionTailorings.OriginalFormat` (bit null): whether the tailored resume kept the uploaded file's formatting.

## LessonProgress (ADR 0030)
How far one account has got in one Learning Studio lesson.

| Column | Type | Notes |
|---|---|---|
| `UserId` | uniqueidentifier | Part of the key. Foreign key to `Users`, deleted with the account. |
| `LessonSlug` | nvarchar(80) | Part of the key. The lesson's address name; lessons themselves are in the web application. |
| `Step` | int | The furthest step reached, from 1. Only goes up. |
| `Done` | bit | The last step was reached. |
| `UpdatedAt` | datetime2 | UTC. |

## GeneratedLessons (ADR 0030)
A lesson written by AI. Not personal data: it belongs to the application, not to an account.

| Column | Type | Notes |
|---|---|---|
| `Id` | uniqueidentifier | Key. |
| `Slug` | nvarchar(80) | Unique. The lesson's address name. |
| `CourseKey`, `ModuleKey` | nvarchar(40) | Where it belongs; courses and modules are defined in the web application. |
| `Title` | nvarchar(120) | |
| `LessonJson` | nvarchar(max) | The lesson in the web application's shape, checked before it is stored. |
| `Status` | nvarchar(20) | `draft` (owner only) or `published`. |
| `Model` | nvarchar(80) | Which model wrote it. |
| `CreatedByUserId` | uniqueidentifier | The owner's account. |
| `CreatedAt`, `PublishedAt` | datetime2 | UTC. |

## Job requirements from email (ADR 0039)
| Table | Column | Type | Notes |
|---|---|---|---|
| MailSettings | UserId | uniqueidentifier, key | one row per account; deleted with it |
| MailSettings | ForwardKey | nvarchar(32), unique | the private part of the forwarding address |
| MailSettings | ForwardConfirmCode, ForwardConfirmLink, ForwardConfirmAt | nvarchar / datetime2 null | what Gmail sent to confirm the forwarding address |
| MailSettings | GmailAddress, GmailToken, GmailConnectedAt, GmailCheckedAt, GmailProblem | null | the Gmail connection; `GmailToken` is Google's refresh token, encrypted |
| MailSettings | DigestOn, DigestHour, TimeZone, DigestRanOn | bit, int, nvarchar(64), date null | the morning email, and the person's own date it last ran |
| MailSettings | CountDay, ReadsToday, ReceivedToday, ChecksToday | date null, int | the day's counts for the limits |
| JobLeads | Id, UserId | uniqueidentifier | deleted with the account |
| JobLeads | Source | nvarchar(10) | `forward` or `gmail` |
| JobLeads | MessageKey | nvarchar(64), unique with UserId | a hash naming the email, so it is not kept twice |
| JobLeads | FromName, FromAddress, Subject, ReceivedAt | | the email, as received |
| JobLeads | Title, Company, Location, Terms, Description, Method | | what was read from it; `Description` is the email's own text |
| JobLeads | Status, PositionId, DigestedAt | nvarchar(12), uniqueidentifier null, datetime2 null | `new`, `added` or `dismissed`; the job it became; when it was emailed |
| JobLeads | GmailThreadId, MessageIdHeader, ReplyTo | nvarchar null | for mail read from Gmail: its conversation, its Message-ID and where replies were asked to go |
| JobLeads | PreparedAt, DraftId, PrepNotesJson | datetime2 null, nvarchar(64) null, nvarchar(max) null | when a reply was prepared, the Gmail draft holding it, and what to look at before sending |
| MailSettings | GmailCanDraft, AutoPrepare, AutoPrepareMin | bit, bit, int default 1 | whether drafts are allowed; the rule for preparing replies without being asked |

## Portfolios (ADR 0042)
| Column | Type | Notes |
|---|---|---|
| UserId | uniqueidentifier, PK, FK → Users (cascade) | One portfolio an account. |
| Slug | nvarchar(40), unique | The name in the public address. |
| ContentJson | nvarchar(max) | What the page shows, cleaned and cut to size when saved. |
| Design | nvarchar(20) | `modern`, `classic` or `minimal`. |
| Published | bit | Only a published portfolio can be read by anyone else. |
| Searchable | bit | Whether search engines may list the page. |
| CreatedAt, UpdatedAt | datetime2 | |
| PublishedAt | datetime2, null | |

