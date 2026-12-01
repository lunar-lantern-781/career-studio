# ADR 0008 — Scope change: skills profile and AI tailoring pulled forward

Status: accepted · 2026-11-30 · decided by the product owner; changes the "no AI in Release 1.0" rule
of the kickoff and of ADR 0006 (its seams still apply and are what this builds on).

## Decision
The product owner asked for the system to know their skills first, then tailor resumes to a position.
Agreed on 2026-11-30:

1. **Profile and base resume.** A per-user profile holds skills (level, years, top strengths) and later
   work history. It is filled from three sources: a role-based picker, a LinkedIn data export, and an
   uploaded previous resume. Every import ends in a review step; nothing is stored unconfirmed.
2. **Editor and export** (the original Milestones 2 and 3) come next, because a tailored resume that
   cannot be corrected or downloaded is of no use.
3. **Position tailoring.** The user enters a job description, title and optional client name. An AI
   agent analyses them against the profile and proposes changes, each approved or rejected by the user.

Rules fixed with these decisions:
- The base resume is never overwritten; each position gets its own copy made from it.
- The agent may not invent facts: employers, titles, dates and education are locked, and only skills
  present in the profile may be used. Missing requirements are reported as gaps.
- AI provider: OpenAI, behind an `ExternalServices` interface. Resume text and job descriptions are
  sent to the provider; this must be stated in the UI where it happens. No key or SDK is added until
  the first slice that needs one (resume upload).
- LinkedIn is read from the user's own export file. There is no API access for this kind of app and
  scraping breaks LinkedIn's terms.

## Slices of step 1 (each reviewed before the next)
- [x] 1a — Profile module, role-based skill picker, manual editing, read-only view, related skills (ADR 0010)
- [ ] 1b — LinkedIn data export import
- [ ] 1c — Previous-resume upload (first use of the AI provider), base resume

## Consequences
The Release 1.0 checklist order changes: the profile track runs before Milestone 2. `Profiles` is a new
module with the same folder layout as the others (ADR 0007).
