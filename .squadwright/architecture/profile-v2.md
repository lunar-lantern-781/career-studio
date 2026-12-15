# Profile v2: the full profile (Sprint 02 design proposal)

Status: Proposed, 2026-12-15. Draft ADR: `docs/adr/0054-full-profile.md`. Design only; no code or migration is written.
Behaviour and screens are in `.squadwright/sprints/sprint-02/backlog.md` (PM). This file covers tables, API, import and risks.

What the code has today (read for this doc):
- `Profile` (one per user, `RowVersion` → ETag) + `ProfileSkill` (name, kind, group, level, manual `Years`, source, position).
- `PUT /profile` (`SaveProfileRequest`) replaces the profile **and the whole skill list**; skills left out are deleted.
- Experience, education, certifications and projects exist only as JSON inside `Resume` content (`SectionTypes`):
  dates are `YYYY-MM` strings (`YearMonth`), projects already have `employmentEntryId`, `technologies`.
- `ImportedResume` (AI reader only) already carries experience, education, certifications, LinkedIn and portfolio
  links. It has **no projects, no GitHub/website, no per-job skills**. The basic reader cannot read work history (ADR 0013).
- Portfolio (ADR 0042) keeps its own `ContentJson` copy, filled once from resume + profile; it never follows them.
- Agents (`JobAnalysisAgent`, `InterviewPrepAgent`, `TailoringAgent`) project explicit profile fields
  (`Name, Level, Years, TopStrength`), so new DTO fields do not leak into prompts by accident.
- There is no account data export today; account delete cascades from `User` (plus explicit deletes in `AccountManager`).

---

## 1. Source of truth

| | A. Profile is the master record (Recommended) | B. Resume is the master | C. Two-way sync |
|---|---|---|---|
| What it means | Profile tables hold the facts (jobs, projects, schooling, skills used). Resumes stay documents with their own wording; they are made *from* the profile or imported *into* it, never silently synced | Profile reads experience etc. out of the base resume's JSON; editing means editing the resume | Edits in either place are copied to the other |
| Double entry | None for new users (import fills both). Existing users: one confirmed "Fill from my base resume" | None | None in theory |
| Tailoring impact | None now: tailoring still reads the base resume (ADR 0014 unchanged). Later the profile becomes the evidence store | Skill usage and project kinds have no place in resume JSON; years-per-skill would parse JSON on every read | Every tailored copy and edit risks writing back; breaks "base resume is never overwritten" (ADR 0008) |
| Migration of existing users | No data moved by the migration; empty tables plus an opt-in, reviewed fill from the base resume | None | Must reconcile existing resumes with nothing to compare against |
| Portfolio | Stays a separate public copy (ADR 0042: it does not follow anything). Later its "fill" reads the profile | Same as today | Would make the public page change without the person publishing it |
| Risk | Profile and base resume can drift apart (shown, not hidden: "your base resume differs from your profile" is a later nicety) | Cannot hold the goal's data (project kind, links, skills used); one bad resume edit loses the record | Conflict rules, loops, surprise changes to documents; highest risk |
| Cost | New tables + endpoints (owner approved) | Smallest, but does not meet the goal | Largest |

**Recommendation: A.** The profile is the person's private fact record (like LinkedIn). Resumes are presentations of
it. Portfolio is a public, opt-in copy. Links between them are explicit, reviewed actions:
1. Upload a resume → proposal for profile records **and** (as today) a base resume. Both reviewed.
2. Existing user with a base resume and an empty Experience tab → "Fill from my base resume" builds the same
   proposal from the stored content, deterministically (no AI), and goes through the same review.
3. Later (not Sprint 02): "Make a resume from my profile"; portfolio "Fill from my profile"; tailoring reads profile evidence.

`Profile.CurrentTitle` / `CurrentClient` stay as they are (agents and Learning read them). Sprint 02 does not derive
them from the current experience; the review step may offer to fill them when they are empty.

---

## 2. Data model

All new tables belong to the Profiles module (`Profiles/DataObjects`), one configuration class each, ids
`Guid.CreateVersion7()` set in code (`ValueGeneratedNever`). Months are stored as `nvarchar(7)` `YYYY-MM`, the
same format and validator (`YearMonth`) as resume content, so they sort as text and convert 1:1 to/from resumes.
Each list has a `Position int` for the person's order, like `ProfileSkill`.

### Tables

**`Profiles`** (existing): add four nullable columns, `nvarchar(400)` each: `LinkedinUrl`, `GithubUrl`, `PortfolioUrl`, `WebsiteUrl`.

**`ProfileExperiences`**
| Column | Type | Notes |
|---|---|---|
| Id | uniqueidentifier PK | |
| ProfileId | FK → Profiles, **cascade** | |
| Employer | nvarchar(200) required | |
| Client | nvarchar(200) null | the client served through the employer |
| Title | nvarchar(200) required | |
| Location | nvarchar(200) null | |
| Start | nvarchar(7) null | `YYYY-MM`; null = unknown (never guessed) |
| End | nvarchar(7) null | must be ≥ Start; null when `IsCurrent` |
| IsCurrent | bit | |
| Bullets | nvarchar(max) | EF primitive collection `List<string>` (JSON); ≤ 40 × 1000 chars |
| Source | nvarchar(20) | `manual` / `resume` / `base-resume` |
| Position | int | |
| CreatedAt, UpdatedAt | datetime2 | |

**`ProfileProjects`**
| Column | Type | Notes |
|---|---|---|
| Id, ProfileId (cascade), Position, Source, CreatedAt, UpdatedAt | | as above |
| Kind | nvarchar(20) required | `freelance` / `personal` / `academic` / `open-source` / `work` (string constants class `ProjectKinds`) |
| Title | nvarchar(200) required | |
| Role | nvarchar(200) null | |
| Description | nvarchar(4000) null | multi-line (`TextSanitizer.MultiLine`) |
| Start, End, IsCurrent | nvarchar(7), nvarchar(7), bit | as experience |
| RepositoryUrl, LiveUrl | nvarchar(400) null | http/https only (§6) |
| ExperienceId | FK → ProfileExperiences, **NoAction**, null | project done in a job (mirrors `employmentEntryId`). NoAction because SQL Server rejects a second cascade path from Profiles; the manager clears it when the job is deleted |

**`ProfileEducation`**: Id, ProfileId (cascade), Institution nvarchar(200) required, Degree (200), Field (200),
Start (7), Graduation (7), Honors (300), Position, Source, CreatedAt, UpdatedAt.

**`ProfileCertifications`**: Id, ProfileId (cascade), Name nvarchar(200) required, Issuer (200), Earned (7),
Expires (7), CredentialUrl (400), Position, Source, CreatedAt, UpdatedAt.

**Skill usage, two join tables** (`ProfileExperienceSkills`, `ProfileProjectSkills`):
| Column | Notes |
|---|---|
| ExperienceId / ProjectId | FK, **cascade** (deleting the job removes its links) |
| ProfileSkillId | FK → ProfileSkills, **NoAction** (second cascade path from Profiles is not allowed by SQL Server) |
| PK | (ExperienceId, ProfileSkillId) / (ProjectId, ProfileSkillId) |
| Index | `ProfileSkillId` (skill → where used) |

Why two tables and not one with nullable `ExperienceId`/`ProjectId`: one table would need two cascading FKs that
both descend from `Profiles` (rejected by SQL Server), and a check constraint. Two narrow tables are plain.

Because the skill side is NoAction, the manager deletes usage rows before it deletes a skill (`PUT /profile`
dropping a skill, or a section write). `AccountManager.DeleteAccountAsync` and `RemoveOldGuestsAsync` get an explicit
`ExecuteDelete` of both join tables for the user's profile before deleting the user (both delete users with
`ExecuteDelete`, which relies on DB cascades). An integration test proves account delete and guest clean-up still work.

### Indexes
- `(ProfileId, Position)` on each of the four record tables (the read path: one profile, ordered).
- `ProfileSkillId` on both join tables; `ExperienceId` on `ProfileProjects`.
- No unique indexes on employer/title etc.: duplicates are a review concern (§4), not a DB error.

### Caps (enforced in `ProfileRules`, 422 on breach)
Experience 60, projects 60, education 30, certifications 60 (matches `ContentLimits.MaxEntriesPerSection`);
bullets 40 per job, 1000 chars each; skills used 40 per record; skills on the profile stay ≤ 200.

### Years per skill: computed on the server, on read
`SkillYears.Compute(IEnumerable<(YearMonth Start, YearMonth End)>, YearMonth today)` in `Profiles/BusinessObjects`
(pure, unit-tested):
1. For each skill, take the records it is linked to that have a `Start`. End = `today` if `IsCurrent`, else `End`,
   else `Start` (a single month). Undated records are counted separately, not guessed.
2. Sort by start; merge intervals that overlap **or touch** (next.Start ≤ current.End + 1 month).
3. Sum inclusive months (`2020-01..2020-12` = 12). Experience and projects are merged together, so a side project
   during a job does not double-count.

Not stored: at most 200 skills × 120 records per profile, computed in memory in `ToResultAsync`. Stored `Years`
(manual) stays and is shown when the skill has no dated use. `today` comes from `TimeProvider`.

### EF migration shape (one migration, `AddFullProfile`, add-only)
```
AddColumn Profiles.LinkedinUrl/GithubUrl/PortfolioUrl/WebsiteUrl  nvarchar(400) NULL
CreateTable ProfileExperiences      (FK ProfileId -> Profiles CASCADE)
CreateTable ProfileProjects         (FK ProfileId CASCADE; FK ExperienceId -> ProfileExperiences NO ACTION)
CreateTable ProfileEducation        (FK ProfileId CASCADE)
CreateTable ProfileCertifications   (FK ProfileId CASCADE)
CreateTable ProfileExperienceSkills (PK ExperienceId+ProfileSkillId; FK ExperienceId CASCADE; FK ProfileSkillId NO ACTION)
CreateTable ProfileProjectSkills    (PK ProjectId+ProfileSkillId;    FK ProjectId CASCADE;    FK ProfileSkillId NO ACTION)
CreateIndex (ProfileId, Position) x4; IX ProfileSkillId x2; IX ProfileProjects.ExperienceId
```
No data is moved; existing profiles read with empty lists and null links. `Down` drops the tables and columns.
It runs at startup like the others (`Database:MigrateOnStartup`). Back up before deploying (as for any migration).

---

## 3. API

### Granular section CRUD vs one bigger whole-profile save

| | Granular per section (Recommended) | Extend `PUT /profile` |
|---|---|---|
| Payload | One record per call | Whole profile incl. up to 60 jobs × 40 bullets on every save; can pass the 1 MB body limit |
| Old clients | Untouched | An old client that omits the new lists must not wipe them: needs "null = keep" for every list, fragile |
| UI (tabs, ADR 0049) | Each tab saves its own records | One giant form state across tabs; ProfileEditor is already 1140 lines (G13) |
| Validation errors | `experience.title`, local to the open dialog | Deep paths `experience[12].bullets[3]` |
| Concurrency | Same single profile ETag (below) | Same |

**Recommendation: granular CRUD per section**, with `PUT /profile` extended only for links.

### Conventions carried over (all routes under `/api/v1`, authenticated by the fallback policy)
- Unsafe methods need the `X-CareerStudio-Client` header (global guard); no antiforgery tokens (as everywhere).
- **One concurrency token for the whole profile.** Every write requires `If-Match` with the profile ETag
  (428 `if_match_required` if missing, 412 if stale), touches `Profile.UpdatedAt` so the row version changes,
  and returns the **full `ProfileDto` with the new `ETag` header**, like `PUT /profile` and `POST /profile/base-resume`.
  Reason: a section write can add skills to the profile; a stale `PUT /profile` from another tab would otherwise
  delete them, because `PUT /profile` replaces the skill list. Returning the full DTO also refreshes computed years.
- Validation → 422 `ValidationFailedException` (field → messages), paths relative to the request body.
- Ownership: every record is loaded with `ProfileId == <current user's profile>`; a foreign or unknown id → 404
  `NotFoundException` (never 403, so ids cannot be probed). Skill ids and `experienceId` in a body must belong
  to the same profile, else 422.
- Rate limit: the global policy (600/min) for CRUD; the upload keeps `imports` (10/min). Body limit 1 MB default.
- Lists inside `ProfileDto` are arrays (the DTO is not a list endpoint; `{ items }` applies to list endpoints only).

### Endpoints (new rows for `docs/contracts/api-v1.md`)
| Method + route | Body | Returns |
|---|---|---|
| `GET /profile` | | `ProfileDto` (extended, additive) |
| `PUT /profile` | `SaveProfileRequest` + optional `Links` | `ProfileDto` |
| `POST /profile/experience` | `SaveExperienceRequest` | `ProfileDto` |
| `PUT /profile/experience/{id:guid}` | `SaveExperienceRequest` | `ProfileDto` |
| `DELETE /profile/experience/{id:guid}` | | `ProfileDto` (projects linked to it keep existing, `experienceId` cleared) |
| `PUT /profile/experience/order` | `{ ids: Guid[] }` (must be exactly the current set) | `ProfileDto` |
| same four for `/profile/projects`, `/profile/education`, `/profile/certifications` | | |
| `POST /profile/import/resume` | file (unchanged route) | `ResumeImportDto` + new `Records` proposal |
| `GET /profile/import/base-resume` | | `ResumeImportDto` built from the stored base resume (no AI, no upload; 404 if none) |
| `POST /profile/import/apply` | `ApplyProfileImportRequest` | `ProfileDto` |

### DTOs (additive only)
```csharp
// Existing positional records gain trailing optional members; JSON gains fields; nothing renamed or removed.
public sealed record ProfileDto(..., DateTime UpdatedAt,
    ProfileLinksDto? Links = null,
    IReadOnlyList<ExperienceDto>? Experience = null, IReadOnlyList<ProjectDto>? Projects = null,
    IReadOnlyList<EducationDto>? Education = null, IReadOnlyList<CertificationDto>? Certifications = null);

public sealed record ProfileSkillDto(..., string Source,
    int? UsedMonths = null,                       // computed (interval union); null = no dated use
    int UndatedUses = 0,
    IReadOnlyList<SkillUseDto>? UsedIn = null);   // [{ kind: "experience"|"project", id, label }]

public sealed record ProfileLinksDto(string? Linkedin, string? Github, string? Portfolio, string? Website);

public sealed record ExperienceDto(Guid Id, string Employer, string? Client, string Title, string? Location,
    string? Start, string? End, bool Current, IReadOnlyList<string> Bullets, IReadOnlyList<SkillRefDto> Skills, string Source);
public sealed record ProjectDto(Guid Id, string Kind, string Title, string? Role, string? Description,
    string? Start, string? End, bool Current, string? RepositoryUrl, string? LiveUrl, Guid? ExperienceId,
    IReadOnlyList<SkillRefDto> Skills, string Source);
public sealed record EducationDto(Guid Id, string Institution, string? Degree, string? Field, string? Start, string? Graduation, string? Honors, string Source);
public sealed record CertificationDto(Guid Id, string Name, string? Issuer, string? Earned, string? Expires, string? CredentialUrl, string Source);
public sealed record SkillRefDto(Guid Id, string Name);

// Inputs. Skills are sent by NAME: an existing profile skill is matched by canonical name (RelatedSkills.Canonical);
// a new one is added to the profile with Source "experience"/"project", level "intermediate" (the existing default).
public sealed record SaveExperienceRequest(string? Employer, string? Client, string? Title, string? Location,
    string? Start, string? End, bool Current, List<string?>? Bullets, List<string?>? Skills);
public sealed record SaveProjectRequest(string? Kind, string? Title, string? Role, string? Description,
    string? Start, string? End, bool Current, string? RepositoryUrl, string? LiveUrl, Guid? ExperienceId, List<string?>? Skills);
// SaveEducationRequest, SaveCertificationRequest: same pattern.

// SaveProfileRequest gains: public ProfileLinksDto? Links { get; init; }  — null = leave links unchanged,
// so today's web client (which never sends it) cannot erase links.
```
`ResumeImportDto` gains `ImportedRecordsDto? Records = null` (see §4). `SkillSources` gains `experience`, `project`.
The web client (`apps/web/src/lib/api.ts` types) adds the fields as optional first, then uses them.

---

## 4. Import

### Mapping `ImportedResume` → profile records
| Imported | Goes to | Notes |
|---|---|---|
| `Linkedin`, `Portfolio` | `Links.Linkedin`, `Links.Portfolio` | through the URL rule (§6); bad values dropped with a warning |
| new `Github`, `Website` (schema addition) | `Links.Github`, `Links.Website` | |
| `Experience[]` (`ImportedJob`) | Experience | same cleaning as `ImportedResumeBuilder` (`Line`, `Month`: no guessed months) |
| new `Projects[]` (`ImportedProject(Title, Role, Kind, Description, Start, End, Current, Url, Technologies)`) | Projects | `Kind` must be one of `ProjectKinds`, else `personal`; a github.com URL goes to `RepositoryUrl`, other to `LiveUrl` |
| `Education[]`, `Certifications[]` | Education, Certifications | |
| Skills used per job/project | links to skills | see below |

**Skills used per record, deterministic:** for each imported job/project, scan its own text (title, bullets,
description, technologies) with the existing vocabulary scanner (`RuleBasedResumeExtractor`'s `SkillMention`
logic, extracted to a reusable method). A skill is linked only if its name **appears in that record's text**.
The AI is not asked to assign skills to jobs, so it cannot invent usage (ADR 0008: "only skills present").

**AI vs rule-based (within ADR 0008/0011/0024):**
- AI reader: the strict JSON schema gains `github`, `website`, `projects`. Same single call, same `AiBudget`
  charge, same disclosure. No new AI call per record.
- Basic reader: still reads no work history (ADR 0013). It returns links found by pattern (`linkedin.com/in/…`,
  `github.com/…`) and skills; the review says "Work history needs the AI reader or the base resume, or type it in."
- Base resume path (`GET /profile/import/base-resume`): maps the stored `ResumeContent` sections
  (experience, education, certifications, projects incl. `technologies`, `employmentEntryId` → `ExperienceId`)
  straight to the same proposal. No AI, no cost. This is how existing users move over.
- All output is untrusted and cleaned server-side twice: when proposed, and again when applied.

### Review and confirm (stateless, nothing stored until apply)
1. Proposal `ImportedRecordsDto { Links, Experience[], Projects[], Education[], Certifications[] }`; each item
   carries `match: { status: "new" | "same" | "changed", existingId? }` computed against the current profile.
2. The browser shows it per tab; the person ticks, edits or drops items (behaviour: PM backlog).
3. `POST /profile/import/apply` with `If-Match`: `{ links?, experience: [{ replaceId?, ...SaveExperienceRequest }], ... }`.
   One transaction: `replaceId` (must belong to the profile) updates that record; otherwise insert. **Import never
   deletes.** Links: only non-empty values sent are written. Re-validated exactly like the CRUD endpoints.
   Size: a proposal comes from ≤ 60,000 characters of resume text, so a genuine apply body is far below 1 MB.

### Dedupe on re-import
Match key = normalised text (lower-case, accents folded, punctuation and spaces collapsed, company suffixes
`inc|ltd|llc|gmbh|pvt|corp` removed):
| Record | Key | `same` when | `changed` when |
|---|---|---|---|
| Experience | employer + title (+ start month when both have it) | all imported fields equal | key equal, other fields differ |
| Project | title (+ repository host/path when present) | | |
| Education | institution + degree | | |
| Certification | name + issuer | | |
No key column is stored; it is computed on the fly (≤ 60 records). Suggested defaults (PM decides): `new` ticked,
`same` hidden or unticked, `changed` unticked with a side-by-side view.

---

## 5. Impact on tailoring and matching

| | Sprint 02 | Later |
|---|---|---|
| Tailoring (ADR 0014) | **No change.** Still reads the base resume; `get_profile` keeps its current fields | `get_profile` adds experience/projects as evidence; `TailoringRules` may accept a skill in a reworded bullet when that skill is linked to the matching profile job (needs a resume-entry ↔ profile-experience link) |
| Job analysis / gaps | No change | Requirements met by a project ("used in X, 2 yrs") shown as evidence |
| Matching (Find jobs, `KeywordMatch`) | No change (skill names only) | Weight by computed months; project kinds for career changers |
| Interview prep | No change | Questions grounded in a named project or job |
| Portfolio | No change (keeps its copy) | "Fill from my profile" as the suggestion source |
| Resumes | No change | "Make a resume from my profile" (new resume, never overwrites the base) |
Keeping Sprint 02 read-free for agents avoids changing AI output and cost while the data settles.

---

## 6. Security and privacy

| Concern | Control |
|---|---|
| IDOR | Records always fetched by `(Id, ProfileId)` where `ProfileId` comes from `ICurrentUser`; foreign ids → 404. Skill ids, `experienceId`, `replaceId` checked against the same profile. Integration test: user B cannot read, change, delete, reorder or link user A's records |
| Links | One shared rule (move `PortfolioRules`' URL check to `Shared/WebAddresses.Normalize`): absolute `http`/`https` only, host contains a dot, no user-info (`user:pass@`), ≤ 400 chars; a scheme-less `github.com/x` becomes `https://`. `javascript:`, `data:`, `file:`, `mailto:` → 422. The web renders a link only after re-checking the scheme, with `rel="noopener noreferrer nofollow"` and `target="_blank"` (as ADR 0042) |
| Text | `TextSanitizer.SingleLine`/`MultiLine` + `ProfileRules.CleanLine` on every field; always rendered as text, never markup; length caps in §2 at both DB and rules level |
| Untrusted import | File limits of ADR 0011 unchanged; AI output cleaned like typed input; proposal only, so a planted instruction cannot store anything |
| Logging | Record contents, bullets and URLs are never logged (existing rule: bodies never logged) |
| Privacy | Profile records are private. Nothing reaches the public portfolio unless the person fills and publishes it there (ADR 0042) |
| Delete | Account delete and guest clean-up remove everything: DB cascade from `User`→`Profiles`→records, plus explicit deletes of the two join tables (NoAction side). Tested |
| Export | No account export exists today. `GET /profile` returns the complete profile as JSON; a "Download my data" (account-wide) is a separate story to flag for the security review, not Sprint 02 scope unless the owner asks |
| Abuse | Caps per section; global rate limit; uploads keep `imports` (10/min) and the AI allowance |

---

## 7. Risks

| # | Risk | Impact | Mitigation |
|---|---|---|---|
| R1 | Stale `PUT /profile` from another tab removes skills (and their usage links) added by a section write | Lost data | One profile ETag for all writes; every write bumps it (§3) |
| R2 | NoAction FKs on the skill side break account delete or guest clean-up | Delete fails with FK error | Explicit join-table deletes in both paths; integration test before merge |
| R3 | Profile and base resume drift apart | Confusion: "which is right?" | Copy states the profile is the record and resumes are documents; "make a resume from profile" later |
| R4 | Years look wrong (undated jobs, manual `Years` vs computed) | Trust | Show "from dated jobs and projects" and the undated count; manual value shown only when nothing is dated |
| R5 | Re-import duplicates jobs whose names were written differently | Clutter | Normalised keys + `changed` status; import never deletes; person can merge by deleting |
| R6 | Basic reader (no AI key) gives no work history | Empty tabs after upload | Base-resume path and manual entry; message says so |
| R7 | AI schema change alters existing base-resume extraction | Regression in import | Additive schema fields only; existing extractor tests plus one fixture with projects and GitHub |
| R8 | `ProfileEditor.tsx` (1140 lines) grows further | Slow change, bugs | One component per tab in `components/profile/` (gap G13) |
| R9 | Migration on the live home server | Downtime if it fails | Add-only migration, backup first, runs at startup as before |

Decisions for the owner/PM: default skill level for skills created from a job (`intermediate` proposed); whether
`work` is a project kind; dedupe defaults in review; whether an account data export is in Sprint 02.
