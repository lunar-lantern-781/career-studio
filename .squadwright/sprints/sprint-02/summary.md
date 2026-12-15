# Sprint 02 summary: the full profile, the trust and copy pack, CSS layers

## Shipped
- **Full profile (ADR 0054)**, with the profile as the master record. It adds:
  - Experience, with an optional Client;
  - Projects: freelance, personal, academic, open source, each with a client and links;
  - Education & certifications;
  - links: LinkedIn, GitHub, portfolio, website;
  - Skills that show where they were used, with years taken from the dates (typed years shown beside).

  Each entry saves on its own, with the profile ETag. "Fill from my resume" reviews first: new items are ticked, changed items are unticked and shown field by field, and nothing is ever deleted. A resume upload uses the same review, and the reader now finds projects and links. Deleting a job names the skills that would go with it.
- **Trust and copy pack:**
  - Privacy, Terms and About pages and a footer, all behind `NEXT_PUBLIC_LEGAL_PAGES` (off, noindex, placeholders), with the privacy text matched to the code feature by feature;
  - "free in early access" copy with the real limits;
  - Client → Company in forms; US spelling; true claims (Word formatting per path, "nothing added unless you confirm");
  - the allowances card ("X of N"), with additive `limit` fields;
  - "Coming:" lessons hidden; $ in lessons.
- **CSS @layer reorganisation** (legacy, shell, screens): no visible change in 212 views, proved by `design/tools/css-diff.mjs`.
- **Security:**
  - all OpenAI clients send `store:false`;
  - guests get 403 on profile record writes;
  - IP-literal and dot-less hosts are refused; IDN hosts are stored as punycode;
  - links come only from saved values.
- **Bug fixes from the flow audit:** the job Tailor tab's resume link was a 404; Home's "Tailor my resume" now opens the Tailor tab; required selects are marked.

## Checks
- Server: 644 unit and 234 integration.
- Web: tsc clean; Vitest 385.
- Playwright: 261/261 in three runs in a row.
- The check guard found no weakened test; 4 new per-developer configs were reviewed and accepted.
- Code review: 4 Majors, all fixed.
- Security: Pass. The Medium (privacy text) and the Lows are fixed.
- UX gate: 58 of 196 over (baseline 52). The owner accepted these until Sprint 03: 47 exceptions, plus 11 "above the fold" rows the gate cannot except.

## Decisions
See `decisions.md`, 2026-12-15:
- source of truth, fill button, per-entry save, years display;
- import as merge;
- legal pages drafted, not published;
- Gmail visible;
- assisted apply deferred, with the rule kept until its sprint;
- flows go to Sprint 03 and the synopsis to Sprint 04.

## Open
- Legal facts from the owner (entity, city/state, link expiry days, deletion days), then a lawyer review before switching the pages on.
- Sprint 03 (approved): one job, one page; back arrows return to where you came from; adjust tailored points; the Job emails tab; profile cuts.
- Portfolio "start from profile"; account data export (Sprint 03+).
- `profile-records.spec.ts` was reflowed to 80 columns by a formatter (architect's slip; content unchanged).
