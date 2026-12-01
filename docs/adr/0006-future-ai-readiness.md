# ADR 0006 — Keeping the V1 architecture ready for AI features (V2+)

Status: accepted · 2026-11-30 · the "no AI in Release 1.0" scope was changed by ADR 0008; the seams below still apply

No AI code, SDK, key or stub ships in Release 1.0. These V1 choices exist so V2 can be added
without a redesign:

| V2 need (spec pp.11–13) | V1 seam that supports it |
|-------------------------|--------------------------|
| Change objects that target a specific bullet | Stable IDs on sections, entries and bullets, validated server-side. |
| "Apply approved changes to new revision" | Immutable snapshot revisions with `CreatedBy` provenance; saving is already "write a new revision if ETag matches". |
| Locked fields (employer, title, dates) | Content is structured `fields` per entry, not free-form rich text, so deterministic diffs on locked keys are trivial. |
| Durable AI jobs with stage status and retries | Database-backed job pattern (claim, lease, attempts, error code) in `ExportJobs`; an `AiJobs` table can reuse the worker host. |
| "No external AI calls inside DB transactions" | Use cases live in module managers; long-running work already runs out-of-request in the worker. |
| OpenAI behind an adapter | Each module keeps integrations behind interfaces in its `ExternalServices/` folder (`IArtifactStore` today; `IPdfConverter` in Milestone 3; `IAiClient` later). |
| Manual editing must work when AI is down | The whole V1 product has no AI dependency; AI will be additive routes/screens. |
| Master profile separate from wording/layout (V1.1) | Content (wording) and design (layout) are already separate documents; profile facts become a third, normalised store. |
| Schema evolution | `schemaVersion` on every revision with upgrade-on-read. |
