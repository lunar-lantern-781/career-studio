# ADR 0002 — Snapshot revisions, optimistic concurrency, two-tier validation

Status: accepted · 2026-11-30

## Decision
- **Storage**: relational metadata + versioned JSON (`ContentJson`, `DesignJson`) per immutable
  `ResumeRevision` (spec p.9). Each successful `PUT` that changes content or design inserts a new
  revision and repoints `Resume.CurrentRevisionId` in one transaction. Unchanged snapshots do not
  create revisions. Revisions are never updated; schema upgrades happen on read.
- **Concurrency**: `Resume.RowVersion` (SQL `rowversion`) is the ETag. `PUT`/`PATCH` require
  `If-Match`; a mismatch returns 412 and nothing is written. The client never retries a 412
  automatically — it keeps local edits and offers *Reload* or *Save as copy*.
- **Validation tiers**
  - *Structural* (server rejects with 422): JSON shape, section types, ID format/uniqueness, month
    format, size caps, design ranges and font allowlist.
  - *Content issues* (saved, returned as `issues`): `error` severity blocks export only (e.g. missing
    name, start after end); `warning` never blocks (overlaps, duplicate skills, bad URL/email, …).
  The server is the single implementation of content rules; the UI renders the returned issues.
- **Normalisation on write**: CRLF → LF, control characters removed (they are illegal in DOCX XML),
  strings trimmed to caps, `design.sectionOrder` reconciled with the sections present.
- **Idempotent create**: `Idempotency-Key` is stored on the resume with a unique `(UserId, key)` index.

## Consequences
Revision count grows with editing sessions (no compaction in V1 — open issue). Exports can freeze
an exact revision, and future AI change-sets can be applied as new revisions with a distinct `CreatedBy`.
