# ADR 0004 — Export pipeline and rendering

Status: accepted · 2026-11-30

## Decision
Lifecycle (spec p.7): flush save → freeze revision → validate → enqueue → create DOCX → convert the
**same** DOCX to PDF → inspect PDF (page count, text) → store artifacts → download links.

| Concern | Choice | Reasoning |
|---------|--------|-----------|
| Job queue | `ExportJobs` table polled by `CareerStudio.Worker` (atomic claim + lease, capped attempts) | Spec allows "database-backed jobs or Hangfire". A table queue is durable, has no extra dependency, and the same pattern can carry future AI jobs. |
| DOCX | `DocumentFormat.OpenXml` (Microsoft, MIT) | Real paragraphs, headings, lists, keep-with-next; no tables or text boxes for content. |
| PDF | LibreOffice headless (`soffice --convert-to pdf`) run as a subprocess inside the worker container | Only practical way to convert the *same* DOCX. Fresh profile dir per run, hard timeout, no network egress, memory/CPU limits. |
| PDF inspection | `UglyToad.PdfPig` (Apache-2.0) | In-process page count + text extraction; verifiable in tests without the container. |
| Page images | `pdftoppm` (poppler-utils) in the worker container → PNG artifacts | Final preview shows true rendered pages without adding a PDF viewer dependency to the web app. Optional: if unavailable the UI embeds the PDF. |
| Storage | `IArtifactStore` → local filesystem (`Storage:RootPath`), opaque server-generated keys | Shared by API and worker through a bind mount; swappable for private object storage. |

Failure handling
- PDF conversion fails → job `failed` with `pdf_conversion_failed` (or `renderer_unavailable` when
  `soffice` is absent); the DOCX artifact stays downloadable; `POST /exports/{id}/retry` reruns
  conversion only.
- Content changes during export → the job keeps its frozen revision; the API reports
  `isCurrentRevision: false` and the UI labels the result.
- Page target exceeded → actual count shown; download requires explicit acceptance (`overflowPolicy`).

Fonts: the DOCX names Arial/Calibri. The Linux renderer has neither, so LibreOffice substitutes the
metric-compatible Liberation Sans / Carlito. Word may still paginate differently; the UI discloses this.

## Consequences
PDF export needs the worker container (Docker). Without it, DOCX export still works and the
failure is visible and retryable — matching the spec's degraded mode.
