# Implementation checklist — Release 1.0

Each milestone is built, tested and gated before the next begins. `[x]` = done and verified.

## Milestone 0 — Before coding
- [x] Requirements and screen analysis (`requirements-analysis.md`)
- [x] Conflicts / gaps identified with resolutions (`requirements-analysis.md` §3)
- [x] Database schema (`contracts/database-schema.md`)
- [x] API contract (`contracts/api-v1.md`)
- [x] Architecture decisions (`adr/0001`–`0006`)
- [x] Development environment (SDK pin, solution, Docker Compose, README)

## Milestone 1 — Foundation, resume CRUD, dashboard (Sprint 1)
- [x] Solution scaffold, central package versions, `global.json`
- [x] Domain: content + design model, normalisation, structural validation, content issues (unit-tested first)
- [x] EF Core model + initial migration + template/user seed (fictional data only)
- [x] Auth (`LocalSingleUser`, fail-closed), `ICurrentUser`, owner scoping
- [x] API: resumes list/create/get/patch/duplicate/archive/restore/delete, templates, health
- [x] Cross-cutting: problem details, correlation IDs, CSRF header guard, rate limiting, security headers, structured logs
- [x] Web: `/resumes` library (search, sort, archived view, loading/empty/error/retry), create dialog, rename, duplicate, archive/restore, delete with confirmation
- [x] Tests: domain unit, API integration (CRUD, idempotency, ownership), web unit
- [x] Review change: backend restructured into monolith modules (ADR 0007); all tests re-run green
- **Gate**: dashboard works end to end against SQL Server; all tests green. **Passed 2026-11-30** (82 domain unit, 37 API integration, 14 web unit, 4 browser incl. axe). Awaiting review before Milestone 2.

## Profile track — step 1 of the revised plan (ADR 0008; runs before Milestone 2)
- [x] 1a: `Profiles` module (rules, entities, manager), migration `AddProfiles`
- [x] 1a: Role catalogue from O*NET 31.0 with build script and attribution (ADR 0009)
- [x] 1a: API `GET/PUT /profile`, `GET /roles`, `GET /roles/{code}/skills`
- [x] 1a: Web `/profile`: role search, suggested skills, manual add/rename/remove, level, years, top strengths, explicit save, conflict and failure states
- [x] 1a: Tests: 55 unit, 16 integration, 20 web unit, 12 browser (incl. axe in light, dark and narrow)
- [x] 1a review changes: role search understands level words ("Senior …"); role list is a dropdown; saved profile shows as labels with Edit / Cancel; related-skill suggestions (ADR 0010)
- [x] 1c (part): name, current position and current client on the profile; resume upload (.docx/PDF) with basic reader, OpenAI adapter, review step (ADR 0011). OpenAI not yet run against the real service (no key).
- [x] 1c (rest): work history read by the AI reader and saved as the base resume; read-only resume page (ADR 0013)
- [x] 3a: Positions (title, client, description) and the job-analysis agent on the Responses API, with basic fallback and enforced guardrails (ADR 0012). Verified against the live service with fictional data.
- [x] 3a+: client research by web search, offered to the agent (ADR 0013). Verified live.
- [x] 3b: tailoring agent: proposals against the base resume, truthfulness checks, accept/reject per change, new resume created, past decisions fed back (ADR 0014). Verified live.
- [x] 3c: Word/PDF download made on request, Word by default, format asked when a tailored resume is created; keywords and notes on a position; one-step "Generate tailored resume"; keyword match with profile skills offered as additions (ADR 0015). Verified live.
- [x] 3d: the uploaded Word file is kept with the base resume, and tailored copies are made inside a copy of it so the formatting is the person's own; standard layout otherwise (ADR 0016)
- [x] 3h: a position added for one job (ADR 0020); justified text and points of at most two lines; gap closed in a person's own Word file
- [x] 3g: page count per job with points taken out to fit, gaps asked about and saved to the profile, skills outside the profile suggested, fewer AI calls (ADR 0019)
- [x] 3f: a job can be tailored from a resume uploaded for it instead of the base resume (ADR 0018); tailoring may suggest new points to fill the page; hand-typed bullets are lined up in tailored copies
- [x] 3e: standard-layout downloads fill whole pages (one to three), checked against Word's own layout (ADR 0017); file preview opens as a popup
- [x] Resume editor on the resume page: contact, summary, entries and points, saved on request (ADR 0021). Not included: adding or removing sections, autosave, undo.
- [ ] 1b: LinkedIn data export import with review step

**Slice 1a gate:** passed 2026-11-30. Awaiting review before slice 1b.

## Milestone 2 — Section editor, validation, autosave (Sprint 2)
_Built in slices on the resume editor that already existed (ADR 0021). The pure logic is in `apps/web/src/lib/editor` (unit-tested)._
- [x] `PUT /resumes/{id}` with If-Match (from Milestone 1 work)
- [x] Section forms: contact, summary, experience, education, skills, projects, certifications, custom
- [x] Slice 2a (2026-12-03): add / remove / reorder / hide sections; reorder entries and points with buttons (keyboard); delete confirmation for populated sections and entries
- [x] Slice 2a: undo / redo (buttons, Ctrl or Cmd+Z, Shift+Z, Y); Ctrl or Cmd+S saves
- [x] Slice 2b (2026-12-03): changes saved as they are made (1.5 s after typing stops), offline retry with "Try again now", conflict never overwrites and offers the latest version, unsaved changes kept on the device and offered back; a resume that keeps its own Word file is still saved only on request
- [x] Slice 2c (2026-12-03): earlier versions listed, looked at and brought back (`GET /resumes/{id}/revisions/{revisionId}`); what the server says about a save shown at the field, entry or section it is about
- [x] Slice 2c: live preview beside the form on a wide window, Edit / Preview tabs on a narrow one; reordering points, entries and sections by dragging (buttons remain for keyboard and touch)
- [ ] Not built: a section navigation pane, and bold or italic inside text
- [x] Tests: network failure (no false "Saved"), reload round-trip of a recovered draft, stale ETag while typing
- **Gate**: reload tests pass; concurrent edit never overwrites silently. **Passed 2026-12-03** (browser tests for recovery after reload, offline, and a change made elsewhere). Awaiting review before Milestone 3.

## Milestone 3 — Templates, preview, export (Sprint 3)
_Download was built differently and more simply: see ADR 0015. The design panel, live preview, page-count checks and queued export below are not built._
- [ ] Design panel with server-validated ranges, reset to template defaults
- [ ] Approximate live preview (debounced, zoom, page markers)
- [ ] DOCX generator (real paragraphs, keep-with-next, no tables/text boxes)
- [ ] Worker: queue claim/lease, LibreOffice conversion, PDF inspection, page images, artifact store
- [ ] Export API: create / status / cancel / retry / accept-overflow / download
- [ ] Final preview screen: pages, thumbnails, validation summary, downloads, overflow flow
- [ ] Tests: DOCX structure, one/two-page fixtures with real PDF page counts, text-extraction order, failure paths
- **Gate**: export fixtures pass against the real renderer.

## Milestone 4 — Hardening and release (Sprint 4)
- [x] Accessibility pass (2026-12-09, ADR 0041): every screen audited in light, dark, wide and phone, and while loading; keyboard-only checks on the main screens; eleven loading placeholders given a role
- [ ] A walkthrough by hand with a screen reader and at 200% zoom
- [x] Error states (ADR 0041): own pages for an unknown address, a page that fails and a total failure; every screen tested with the server unreachable
- [x] Security review, first pass (2026-12-09, ADR 0040): three reviews by reading the code; ownership, secrets and logs found sound; ten fixes (Word preview script, Word file limits, content security policy, registration by emailed link only, confirmed address for paid services, allowances taken atomically, mail readings under the AI ceiling, charged AI failures counted, storage ceilings, linear HTML reading)
- [x] Security review, second pass (2026-12-09, ADR 0040 decisions 11 to 19): sign-out ends the session on the server, sessions end after 30 days, a locked account and a known address answer like any other, a started sign-up cannot be overwritten, free-try AI runs taken atomically, a time limit on reading PDFs, Gmail not connectable on a server without its sealing key, the run door's secret in a header only
- [ ] Security, still open: the items listed as not done in ADR 0040 (mostly in the mail feature, and the database's firewall and sign-in)
- [x] Backup / restore and deletion procedures (`docs/operations.md`, 2026-12-09): what holds data and what backs it up, point-in-time restore steps, secret recovery, deleting a person's data; "Delete my account" built (Settings, by password, every row checked by test); backup and restore rehearsed on the local database
- [ ] Rehearse the hosted point-in-time restore (creates a second database: needs the owner's say); add delete locks on the database server and the vault
- [ ] Full-stack Docker Compose profile; README reproducible from clean checkout
- **Gate**: V1 definition of done (spec p.16).

## Learning Studio (specification: Career_Studio_Learning_and_System_Design.pdf; ADR 0030)
- [x] Slice L1 (2026-12-03): Learn page with the ten course areas; the ten-part lesson page; lesson data shape and its checks
- [x] Slice L1: simulations as pure tested engines with components: load balancing playground, API gateway (200/401/429), AWS highly available web application
- [x] Slice L1: three hand-written lessons with hands-on exercises (cleanup steps for the cloud one), failure scenarios, quiz and interview practice
- [x] Slice L1b (2026-12-03): lessons rebuilt as small step-by-step lessons with a picture that changes at each step (owner's direction); step player with timeline, arrow keys, pause and replay; playgrounds as "try" steps; long material under "Go deeper"
- [x] Slice L1b: course of eight modules; six lessons (open a page, one server is not enough, load balancing, caching, API gateway, surviving a failure on AWS); progress kept in the browser
- [x] L2 (2026-12-03): lesson progress saved with the account (`LessonProgress`, forward-only, merged with a browser copy that covers offline), "Start again" to clear it
- [x] L1c (2026-12-03): Learn lists courses; a course page lists its lessons by module; System design open, JavaScript / TypeScript / C# / Angular listed as coming
- [ ] L2: quiz results saved per account
- [x] L9a (2026-12-03): coding lessons: program with running line, variables, objects, call stack, queues and console; predictions; exercises run in a sandboxed frame and worker with a time limit
- [x] L9a: JavaScript course, three lessons (copies that are not copies, closures, the event loop)
- [x] L9e (2026-12-06): TypeScript course, three lessons; compiler errors and inferred types shown per step; exercises judged by the real compiler (TypeScript 6) in the browser; every claim in the lessons tested against that compiler
- [x] L9f (2026-12-07): C# course, three lessons (value and reference types, LINQ, async and await); compiler warnings shown; every program checked against the .NET SDK by an opt-in test
- [x] L9g (2026-12-07): five more C# lessons (nullable reference types, records, dictionaries, GroupBy, exceptions in async code): eight in the course; all 70 claims pass the .NET check
- [x] L9h (2026-12-07): four more C# lessons (pattern matching, joins, cancellation, dependency injection lifetimes): twelve in the course; 102 claims pass the .NET check
- [ ] L9b: more lessons in each course; Angular as step-through lessons; AI writing of TypeScript and C# lessons; runnable C# exercises
- [x] L9c (2026-12-03): AI lesson writer: owner's lesson studio, drafts and publishing, server and web checks, one correction round, code verified by running it; tried once for real
- [ ] L9d: AI hint on a failed exercise; editing a written lesson by hand before publishing
- [ ] L2b: more small lessons, in the order the modules list them as coming
- [ ] L3: simulations for caching, database replication, message queues and retries
- [ ] L4: lessons in the database, written by AI into the lesson shape and validated; token use recorded
- [ ] L5: a learning path from a job's missing skills
- [ ] L6: architecture design playground and AI evaluation
- [ ] L7: coding labs (sandboxed), AI tutor
- [ ] L8: Azure modules, the twelve system design levels, case studies

## Portfolio (ADR 0042)
- [x] P1 (2026-12-09): one portfolio an account at `/p/{name}`; filled in from the resume and profile; edited with show / hide per item; three designs; saved privately, published on request (confirmed email), taken down, deleted; the public page drawn on the server; nothing typed treated as markup; search engines asked not to list unless allowed
- [ ] P2: AI writing on request (introduction, project descriptions)
- [ ] P3: a photo; downloading the page as a file; reporting a page

## Open issues
- Encryption at rest for artifacts and local drafts before any hosted deployment.
- Accounts with email and password are in (ADR 0023). So are the daily AI allowance (ADR 0024) and
  email confirmation with password reset (ADR 0025). Before any non-local deployment: https hosting with
  persisted data-protection keys; then Google and Apple sign-in.
- Inline bold/italic deferred.
- [x] Code runner (ADR 0031): Judge0 behind `ICodeRunner` (own server or RapidAPI), daily limits, C# exercises in four lessons. Not yet connected to a real server of the owner's.
- [x] DSA course (ADR 0032): algorithms traced for real, animated player with own input, JavaScript and C# listings, four lessons with exercises.
- [x] Interview preparation for a job (ADR 0033): what the role expects, topics to learn/refresh against the profile with links to lessons, likely questions, own work to have ready. Not yet run against the real AI provider.
- [x] A more finished look, round one (ADR 0034): links in three kinds, lesson cards clickable as a whole, lifted buttons, focus rings, softer cards.
- [x] Following the profile (ADR 0035): Learn and Home choose by the profile's line of work; a five-lesson project management course; interview preparation adapts to jobs that do not write software.
- [x] Using the app before signing up (ADR 0036): lessons open to everyone, a lesson search on the visitor's page, and a capped preview of real job listings.
