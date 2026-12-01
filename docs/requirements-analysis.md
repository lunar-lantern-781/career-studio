# Release 1.0 — Requirements analysis

Source of truth: *Career Studio — Product requirements & system design, v1.0 (30 Nov 2026)*.
Scope of this analysis: **Release 1.0 — manual resume builder** (spec pages 2–10, 15–16).
Releases 1.1+ (import, profile, AI, application materials, tracking, SaaS) are out of scope and
are only considered where they constrain the V1 architecture (see ADR 0006).

> **Scope change, 2026-11-30:** the product owner pulled the skills profile, imports and AI tailoring
> forward. See ADR 0008 for the revised order; the analysis below still describes the manual builder.

## 1. What Release 1.0 must do

Journey: dashboard → create resume → contact → experience/education/skills → template →
preview → resolve validation → export DOCX/PDF → reopen and edit.

| ID  | Requirement | Acceptance criterion | Milestone |
|-----|-------------|----------------------|-----------|
| M01 | Create, rename, duplicate, archive resume | Duplicate has new ID; source unchanged | 1 |
| M02 | Edit all standard sections | Add/edit/remove/reorder entries; survives reload | 2 |
| M03 | Custom sections | Projects, Certifications or a named section | 2 |
| M04 | Formatting controls | Font, size, margins, spacing, section order persist | 3 |
| M05 | Live preview | Reflects content; final preview uses the renderer | 3 |
| M06 | Export DOCX and PDF | Files open, text selectable, page count checked | 3 |
| M07 | Validation | Missing fields, invalid dates, overflow surfaced | 2 (content), 3 (overflow) |
| M08 | Autosave and recovery | No silent overwrite; failed save retains draft | 2 |

Definition of done for V1 (spec p.16): create, edit, duplicate, reopen and export in both
formats; revisions survive restart; access protected; overflow and export failures visible;
tests and setup reproducible; no OpenAI key needed.

## 2. Screen analysis

| Screen | Route | Key behaviour derived from the spec |
|--------|-------|-------------------------------------|
| A — Resume library | `/resumes` | Search (name + target role), sort (updated / name), per-row Edit / Duplicate / More (rename, archive, download latest export). Archived view with restore and permanent delete (confirmed). Loading, empty, error + retry states. |
| B — New resume | `/resumes/new` | Dialog: name (default "Untitled resume", non-empty), optional target role, start-from (blank; "existing" disabled until V1.1), template. Transactional create, idempotent against double-click, navigates to the editor. |
| C — Editor | `/resumes/{id}/edit` | 220 px section nav, form pane, preview ≈45 % of the remainder; Edit/Preview tabs when narrow. Autosave 800 ms idle with Saving / Saved / Offline / Conflict status, Ctrl/Cmd+S flush, undo/redo, stable IDs, drag handles + keyboard move controls, delete confirmation for populated entries, debounced approximate preview with zoom. |
| D — Design panel | `/resumes/{id}/edit?tab=design` | Template, paper, font, body/heading size, margins, line spacing, page target, reset to template defaults. Ranges validated server-side; font allowlist. |
| E — Final review | `/resumes/{id}/preview` | Renderer-produced pages with thumbnails and page navigation, validation summary (actual pages vs target, blocking errors, warnings), Download DOCX / PDF, back to editor. |

## 3. Conflicting, ambiguous or missing requirements

Each item lists the resolution adopted so work is not blocked. Items marked **Confirm** are
product decisions worth a second look; everything else is a low-risk default.

| # | Issue | Resolution adopted |
|---|-------|--------------------|
| 1 | Spec p.16 says "start with Sprint 1 only"; the kickoff request asks for all of Release 1.0. | Deliver Release 1.0 as four milestones matching Sprints 1–4. Each is built, tested and gated before the next starts. |
| 2 | Spec requires .NET 10; machine `PATH` has only .NET 9. SDK 10.0.404 exists in `~/.dotnet`. | Pin SDK in `global.json`; README documents `DOTNET_ROOT`/`PATH`. |
| 3 | Section order is defined twice: `DesignJson.SectionOrder` (template contract) and the order of `ContentJson.sections`. | `design.sectionOrder` (list of section IDs) is authoritative for presentation; the server normalises it on every save (unknown IDs dropped, missing appended). Array order in content is storage order only. |
| 4 | Default template: p.2 describes the compact 9 pt preset as the default; Screen B lists "Classic ATS" first. **Confirm** | Two templates: `compact-ats` (9/10 pt, 0.6 in — the default) and `classic-ats` (11/13 pt, 0.75 in — the "more readable" preset). |
| 5 | Screen C shows a `[Save entry]` button, but autosave (800 ms) is mandated. | No per-entry save button; autosave + Ctrl/Cmd+S + visible save status. |
| 6 | API table has no route for: rename from the dashboard, restore, export cancel / retry-conversion / accept-overflow, final-preview page images. | Added `PATCH /resumes/{id}`, `POST /resumes/{id}/restore`, `POST /exports/{id}/cancel`, `/retry`, `/accept-overflow`; page PNGs are artifacts. All documented in `contracts/api-v1.md`. |
| 7 | "Immutable revisions" + autosave every 800 ms ⇒ unbounded revision growth; no retention policy is specified. **Confirm** | V1 keeps every revision; a save whose content and design are unchanged does not create one. Compaction policy deferred (tracked in checklist "Open issues"). |
| 8 | PUT returns 422 on "validation failure", yet incomplete drafts must be savable (M08) and "name required for final export" only. | Two tiers. *Structural* violations (unknown section type, malformed date, size caps, bad IDs) → 422, nothing saved. *Content* issues (missing name, start after end, overlap, duplicate skill, bad email/URL) are saved and returned as `issues` with `severity: error|warning`; `error` blocks export only. |
| 9 | Fonts Arial/Calibri are proprietary and absent from a Linux renderer. | DOCX names the selected font; the PDF renderer substitutes metric-compatible Liberation Sans / Carlito. Disclosed on the final-preview screen with the Word pagination caveat required by p.7. |
| 10 | "Limited bold/italic only where supported by both renderers" — optional wording, no UI in wireframes. | V1 is plain text only (line breaks and Unicode preserved). Inline emphasis deferred. |
| 11 | Journey starts with "Sign in", but V1 permits local single-user auth. | No sign-in screen. `LocalSingleUser` auth scheme behind `ICurrentUser`; the API refuses to start with it outside `Development` unless explicitly allowed. Every query is still owner-scoped so real auth can be dropped in. |
| 12 | "Failed save retains draft" / "recovery" — mechanism unspecified. | Unsaved editor state is mirrored to `localStorage` per resume and offered for restore on reopen. Note: this stores contact data unencrypted in the browser profile (acceptable for local-first personal use; revisit before any hosted deployment). |
| 13 | "Encrypt stored sensitive files." | Local dev relies on OS disk encryption; artifact storage is behind `IArtifactStore` so an encrypted/private store can be substituted in production. Open issue. |
| 14 | Unspecified ranges: paragraph spacing, accent colour, "safety cap". | Paragraph spacing 0–12 pt; accent colour `#RRGGBB`; caps: summary 4 000 chars, bullet 1 000, field 300, 30 sections, 60 entries/section, 40 bullets/entry, 512 KB content. |
| 15 | Project "associated employment". | Optional reference to an experience entry ID in the same resume; validated (warning if dangling). |
| 16 | "Explicit permanent deletion workflow" and retention policy undefined. | Only an archived resume can be deleted; UI requires confirmation; `DELETE` removes revisions, export jobs and artifact files. |
| 17 | `Artifact.ExpiresAt` has no stated lifetime. | 30 days (configurable); the worker purges expired files. |
| 18 | "Preview reflects saved content" vs. live typing. | Editor preview follows local edits (debounced, labelled *approximate*); the final preview always renders the saved, frozen revision. |
| 19 | Hangfire vs database-backed jobs. | Database-backed queue (no extra dependency, same durability) — ADR 0004. |
| 20 | Export of a resume with blocking issues. | `POST /exports` returns 422 with the issue list; no job is created. |
| 21 | Page-target overflow handling contract. | Job finishes `ready` with `pageCount`/`overflow`. With `overflowPolicy: "block"` downloads return 409 until `POST /exports/{id}/accept-overflow`; `"accept"` allows immediately. |
| 22 | SQL Server image is x86-64; this machine is arm64. | Runs under emulation (already in use on this machine). Dev/test only, as the spec states. |

## 4. Non-functional requirements carried into every milestone

- **Validation**: server-authoritative; client shows server issues inline next to fields.
- **Errors**: RFC 7807 problem responses with stable `code`; UI has loading / empty / error / retry states.
- **Accessibility**: WCAG 2.2 AA target — labelled inputs, visible focus, keyboard reordering, `aria-live` save status, native `<dialog>`, no colour-only signalling; axe checks in E2E.
- **Security**: owner-scoped queries (404 for foreign IDs), strict CORS, anti-CSRF header on unsafe methods, rate limiting, security headers, no resume content in logs, isolated renderer without network egress.
- **Tests**: domain unit tests first, API integration tests against SQL Server, export fixture tests against the real renderer, browser E2E.
