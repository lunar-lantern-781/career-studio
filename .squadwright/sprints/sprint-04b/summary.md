# Sprint 04b summary

**Shipped (sending off):** quick actions on Today, one Jobs list with quick delete and Undo, Me in full (side index, account menu), a calmer Find jobs and visitor try, the reply page with preview, and the server side of "send one reply on the person's click".

**Built but not live:** Send. `Mail:SendEnabled=false` in production. Everything in `before-switching-sending-on.md` comes first, then a separate yes from the owner.

**Checks on the sprint code, before it was combined with main**
- Browser suite 537 passed; Vitest 461 passed, 116 need a database and were skipped; server 706 unit and 352 integration passed.
- UX gate: 309 checks, 3 over, accepted by the owner until Sprint 05 (`decisions.md`, 2026-12-26).
- Code review and security review: release yes, with sending off.

**Checks on the version combined with main (2026-12-26):** browser 537 passed; Vitest 461 passed, 116 skipped as before; server 728 unit and 352 integration passed; types clean.

**Data:** two add-only migrations, `AddReplySends` and `AddReplySendReview`.

**Open**
- One real free try on the live site (the test server has no real AI).
- Lawyer review of the legal pages; Google verification wording (`google-verification-wording.md`).
- To Sprint 05: Back resets the sort, contrast of the selected tab in dark mode, two filled buttons beside the employers' own sites notice, a phone test for the return prompt.
