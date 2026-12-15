# 0054: The full profile (experience, projects, education, links, skills where used)

- Status: Accepted (built in Sprint 02; owner decisions of 2026-12-15 applied)
- Date: 2026-12-15
- Design: `.squadwright/architecture/profile-v2.md`

## Context

The owner approved Sprint 02, "the full profile": the profile becomes the person's full record, like LinkedIn.
Today experience, education, certifications and projects exist only inside the base resume's content; the profile
holds name, titles, target role, seniority and skills (level, manual years). The owner approved new tables and APIs
for this goal.

## Decision

1. **The profile is the master record of facts.** Resumes stay documents with their own wording; the portfolio stays
   its own public copy (ADR 0042). Nothing is synced silently. Facts move only by reviewed actions: resume upload,
   "Fill from my base resume" (no AI), and later "Make a resume from my profile". The base resume is never
   overwritten (ADR 0008).
2. **New tables in the Profiles module**, add-only migration `AddFullProfile`: `ProfileExperiences`, `ProfileProjects`
   (kind: freelance, personal, academic, open source, work), `ProfileEducation`, `ProfileCertifications`, and two
   skill-usage joins (`ProfileExperienceSkills`, `ProfileProjectSkills`); four link columns on `Profiles`. All cascade
   from the profile; the skill side of each join and a project's job link are NoAction (SQL Server allows one cascade
   path) and are cleared by the manager and, on account delete, explicitly. Months are `YYYY-MM`, as in resumes.
3. **Years per skill are computed on the server on read**, from dated jobs and projects linked to the skill, as a
   union of intervals so overlapping periods count once. Undated uses are counted, never guessed. The manual
   `Years` stays and is shown only when there is no dated use.
4. **Granular API per section** (`/profile/experience`, `/projects`, `/education`, `/certifications`: create, replace,
   delete, order), plus links on `PUT /profile` (null = unchanged). Every write needs the single profile ETag
   (`If-Match`) and returns the full profile with its new ETag, so a stale whole-profile save cannot drop skills a
   section write added. Foreign ids answer 404. All DTO changes are additive.
5. **Import fills everything for review, stores nothing until applied.** The AI reader's schema gains projects,
   GitHub and website; the basic reader still reads no work history. Skills are linked to a job or project only if
   named in that record's own text, found by the existing vocabulary scanner, not by AI. Re-import marks items new,
   same or changed; applying never deletes.
6. **Links are web addresses only** (http or https, one shared rule with the portfolio); everything else is refused.
7. **Tailoring and matching are unchanged in this sprint.** They start using this evidence in a later ADR.

## Consequences

- Profile and base resume can differ; the profile is the one to trust. A "make a resume from my profile" step is
  the follow-up.
- Existing users see empty sections until they import or fill from their base resume; no data is moved by the
  migration.
- `AccountManager`'s delete and guest clean-up gain explicit deletes of the two join tables, covered by tests.
- There is still no account-wide data export; `GET /profile` returns the whole profile.

## Decided by the owner (2026-12-15) and as built
- The profile is the master record. Existing users move over only through "Fill from my base resume" (`GET /profile/import/base-resume`, then `POST /profile/import/apply`): no AI, reviewed, never deletes.
- Each entry saves on its own, with the profile's ETag (428 missing, 412 stale); every write returns the whole profile with its new ETag.
- Skill years: dated evidence first (computed on read, overlaps counted once, ongoing counts to today); the typed number stays beside it.
- A skill first named on a job or project is added at `intermediate`, source `experience` or `project`. It goes when its last use goes; one the person entered by hand never does.
- Project kinds are freelance, personal, academic and open source (no `work`). A project also keeps a `client` as typed (added to the design for freelance work).
- The duplicate review marks items `new`, `same` or `changed`; the screen shows new and changed by default.
- No account data export this sprint.
- The AI reader's schema gained `github`, `website` and `projects`, within the same single call and allowances (ADR 0008, 0011). A skill is linked to a job or project only when the existing word scanner finds it in that record's own text. The built-in reader finds LinkedIn and GitHub links by pattern and says in words that it cannot read work history or projects (`records.notes`).
- Built: explicit deletes of the join tables and projects in account delete and guest clean-up. The integration tests prove nothing is left behind; on SQL Server they also pass without the explicit deletes, which are kept as a guard against the two cascade paths.

## Not decided here
An account data export (Sprint 03).
