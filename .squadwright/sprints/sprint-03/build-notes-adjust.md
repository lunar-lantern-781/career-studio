# Sprint 03, story 4: adjust tailored points (build notes)

## What the person sees
- **Entry:** the Resume block's "Adjust >" (`JobResumeBlock onAdjust`) or the Tailor tab's **Adjust changes** button. Both open the same list on the Tailor tab (the block raises `adjustSignal`, which `TailoringPanel` reads once the tailoring is loaded).
- **The list:** the Tailor tab's review (`TailoringReview`, new prop `adjusting`), editable after the resume is made. Ticked = in use. Untick takes a point out, tick puts it back. Wording says so ("Untick a point to take it out of the resume ... A point you changed yourself stays as you wrote it."); the "needs your answer" counters are off. The bar shows "N of M used"; **Save** is the one filled button and stays off until something changed; **Cancel** leaves nothing changed.
- **Save:** `PUT /positions/{id}/tailoring/{tailoringId}/decisions { accepted }` (`api.adjustTailoring`), the whole set in use. The page then:
  - updates the Tailor tab, the preview (remounted) and the Resume block ("N of M changes used", via `onTailoring`);
  - says plainly: "Saved. 1 of 3 changes used.";
  - `kept` -> "Kept as you edited it: “text” (where) ..."; `reconciled` -> "Marked not used, because you took it out of the resume yourself: ...";
  - a refused save (409 and others) shows the server's reason and keeps the list open.
- **Undo:** "Undo this change" appears after a save that changed something; a confirmation ("Put the resume back?", Cancel first) then sends the previous set back through the same call. It goes away once used. It is the inverse adjust, not a Versions restore: that keeps the record of which points were used true (a restored text would leave the record stale) and still writes one revision, so the earlier text is in Versions as well. Undo is for the current visit to the page (kept in memory, not stored).
- **Home "New for you" -> "Tailor my resume":** now the one-step flow (`tailorFromListing`), landing on `/jobs/{id}#tailor`; a failure stays on Home with the reason and "Open the job" / "Go to your profile". (`HomeNewJobs.tsx`.)

## Files
`TailoringPanel.tsx` (adjust mode, results, undo), `TailoringReview.tsx` (`adjusting`), `PositionDetail.tsx` (signal), `HomeNewJobs.tsx`; tests `e2e/adjust.spec.ts`. `playwright.back.config.ts`: the web build wait is now 540 s (slow machine).

## Tests (`e2e/adjust.spec.ts`, 10; the server's adjust call is stood in for, the rules are tested in the backend suite)
untick then tick back (request carries the whole set, count follows in the block); Tailor tab entry and Cancel; hand edit kept + hand removal marked not used; Undo (confirm, cancel sends nothing, goes away, count back); refused save; axe light/dark x desktop/phone, in the list and after the result.

Changed on purpose: `home.spec.ts` two "Tailor my resume" tests now expect the one-step call (stubbed) and `/jobs/{id}#tailor` instead of the My jobs form.

## Results
tsc clean; Vitest 403 passed; adjust.spec 10/10 (last run 8, then the two fixed assertions re-run: passed); home.spec tests touched passed on rerun (two failures in one earlier run were "socket hang up" from the API/relay; passed alone). Full suite not run, as asked.

## Limits
- Kept points are named by their text and where; a skills reorder has no text, so it appears as "a point".
- Undo is not offered after a reload (memory only), or after a save that changed nothing.
- Not verified: the real server's `kept`/`reconciled` through the page (stood in); backend tests cover them.
Shots: not taken (set LOOK_SHOTS when running adjust.spec to write `adjust-result-*` into the shots folder).

## Review fixes (2026-12-16)
- **Adjust save:** the page sends the server's own latest set (fetched when Adjust opens and again before every save) with only the person's explicit ticks applied (`touched`), plus `readd` for points they ticked on that the server shows as not used. Never a stale copy; the list refreshes after every save.
- **Undo:** flips back exactly the ids the last save changed (`changed`), sends no `readd`, so a hand-removed point is never brought back by it.
- **`taken_out_by_you`:** shown as "Left out, because you took it out of the resume yourself: ... Tick it again to put it back."
- **Real-API test** (`adjust.spec.ts` "real server"): proposes and makes a resume on the real server, unticks the reordering (order goes back), Undo (order forward again), then adds a skill by hand and adjusts again (the added skill stays). Not done on the real server: removing a new point by hand (needs an AI-made new point; the AI is off in tests). The stubbed tests cover the notices.
- **Buttons:** Tailor on Find jobs, the listing page and Home is guarded by a ref, so a double click cannot start two calls.
- **One filled button:** Job emails tab: only the first new lead's "Prepare reply & open the job" is filled (was one per lead); Settings > Email: "Morning email" Save is outline (Connect or "Automatic" Save stays the one filled button).
- **m5:** the wait for "Prepare reply & open the job" no longer navigates if the person has left the Job emails tab; it says "Your reply is ready" on the tab instead.
- **m7:** the account menu's "Job emails" on `/jobs` sets the hash, so the tab follows. **n1:** `/job-emails` label and origin rule removed. **m8:** the Find jobs tailor test asserts the from-listing request (title, company, apply address, description). **m9:** `BACK_API_ROOT` removed from `playwright.back.config.ts` and `playwright.emails.config.ts`; `playwright.emails.env.ts` comment fixed. **n3** (`useEffectEvent`) left as is (the disable is one line, commented).
- Changed assertions: `job-emails.spec.ts` filled-button count 2 to 1; `whole-rows.spec.ts` Home tailor expects the one-step call and the job page (stubbed).
- Home failures the full run reported (`home.spec:20`, `whole-rows:21`): `whole-rows` was the one-step change (fixed above); `home.spec:20` passed on every solo rerun here and was twice lost to "socket hang up" in busy runs.

# Story 7: kind of job (build notes)
- **Find jobs:** a "Kind of job" switch (All, Full time, Contract, Part time, Internship; `Segmented`, buttons with `aria-pressed`) above the listings, in every results state, with counts from `typeCounts` (counts are hidden when the server does not send them). Choosing one runs the search with `type=`; the profile's own choice is not sent (the server uses it), a different one is. Remembered for the browser session (`sessionStorage`). Listings with no stated kind are under All only (server).
- **Profile > Target role:** "Looking for" select (same five), saved via `PUT /profile` `jobType`, sent only once changed; the labels view shows it.
- **Home "New for you":** the subtitle leads with the kind when it is not All ("Full time · Backend engineer"); the search already follows the profile.
- Files: `FindJobs.tsx`, `ProfileEditor.tsx`, `lib/profile.ts`, `HomePage.tsx`, `HomeNewJobs.tsx`, `d-jobpage.css` (`.find-kinds`).
- Tests: `e2e/job-type.spec.ts` (9 incl. setup): counts and switching (parameter sent, keyboard, empty kind, remembered), preference default (not sent; different sent), profile save and read back on the real API, Home subtitle, axe light/dark x desktop/phone (before and after switching). No existing assertion changed for this story.
