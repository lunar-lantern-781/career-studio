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
_Not started as a milestone. Already present from Milestone 1 work: `PUT /resumes/{id}` with its tests, and the editor's pure logic in `apps/web/src/lib/editor` (unit-tested, no UI)._
- [ ] `PUT /resumes/{id}` with If-Match, revisions list
- [ ] Editor shell (nav / form / preview panes, narrow-width tabs)
- [ ] Section forms: contact, summary, experience, education, skills, projects, certifications, custom
- [ ] Add / remove / reorder / hide sections; add / remove / reorder entries and bullets (drag + keyboard)
- [ ] Autosave state machine, Ctrl/Cmd+S, offline retry, conflict handling, local draft recovery
- [ ] Undo / redo; delete confirmation for populated entries
- [ ] Inline display of server issues
- [ ] Tests: reload round-trip, stale ETag, network failure (no false "Saved"), Unicode/long text
- **Gate**: reload tests pass; concurrent edit never overwrites silently.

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
- [ ] Accessibility pass: axe on every screen, manual keyboard walkthrough
- [ ] Error states reviewed on every screen
- [ ] Security review: ownership on downloads, headers, rate limits, renderer isolation, log hygiene
- [ ] Backup / restore and deletion procedures (`docs/operations.md`)
- [ ] Full-stack Docker Compose profile; README reproducible from clean checkout
- **Gate**: V1 definition of done (spec p.16).

## Open issues
- Revision compaction policy (every changed autosave creates a revision).
- Encryption at rest for artifacts and local drafts before any hosted deployment.
- Accounts with email and password are in (ADR 0023). So are the daily AI allowance (ADR 0024) and
  email confirmation with password reset (ADR 0025). Before any non-local deployment: https hosting with
  persisted data-protection keys; then Google and Apple sign-in.
- Inline bold/italic deferred.
