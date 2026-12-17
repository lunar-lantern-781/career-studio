# Sprint 03 summary: one job, one page

## Built
1. **Server contracts:**
   - Adjust tailored points after apply: `PUT …/tailoring/{id}/decisions {accepted, readd?}`, inverse per change, hand edits kept, one revision per call, no AI.
   - `sourceEmail` prefill.
   - `POST /positions/from-listing`: idempotent, reuses an existing tailoring, uses an applock.
   - The race in job discovery fixed (50/50 runs).
2. **Back arrows return to where you came from** (`lib/navTrail.ts`, with the fixed parent as fallback). One exit per level.
3. **One job, one page:**
   - Resume | Reply | People | Interview prep blocks, as columns on desktop and tabs on phone.
   - The reply is prefilled from the email.
   - Email jobs land on `#reply` after the reply is written ("wait, then go").
   - Tailor from Find jobs, the listing page or Home is one step.
4. **"Adjust changes"** on a tailored resume: untick or tick, one Save, Undo of the last save. Points taken out by hand are never put back without an explicit re-tick.
5. **Job emails** is a "From your email" tab in My jobs, with a compact Check. Settings > Email has two sub-tabs (Connect; Automatic & morning email), one Save each. `/job-emails` redirects.
6. **The five profile cuts** (Personal default, the review hides "not set", one exit and a sticky Save, a one-line header, one Fill card).
7. **Job type** (added by the owner): All · Full time · Contract · Part time · Internship on Find jobs, with counts. There is a "Looking for" preference in the profile, and the search asks the listings service for that type. Migration `AddJobTypePreference` (add-only).

Before shipping (owner): Home trimmed under 120 words; the Interview prep explainer hidden once a preparation exists.

## Checks
- Server: 674 unit and 260 integration.
- Web: Vitest 403; tsc clean.
- Playwright: 318/318 in two of three full runs; the two remaining test flakes were fixed (Home logo styles read mid-navigation; a job-emails test that depended on leftover jobs).
- Code review: 2 Majors, both fixed.
- Security: Pass (1 Low fixed).
- UX:
  - Find jobs to a tailored job page: 6 clicks and 4 pages before, 2–3 clicks and 2 pages now.
  - Email job to reply and download: 3 clicks.
  - 11 of the 29 targeted rows now pass.
  - Gate (pending a re-measure after the last cuts): 17 over budget, plus 16 rows exposed when the Sprint 02 exceptions expire.
  - Tailor-tab set-up fold and the phone Find jobs search go to Sprint 04.

## Environment
The dev and E2E databases now run on the owner's Windows machine, reached through a socat relay over Tailscale (`localhost:14350`, about 30 ms per query).

## Next
- The UX re-measure, the gate (remaining rows recorded as exceptions to sprint-05), then push and merge.
- Sprint 04: the learning synopsis preview, plus cuts 3 and 4.
