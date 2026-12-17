# Sprint 03 code review

- Scope: the working tree compared with `af5230b`. Nothing is committed since.
- Reviewer ran:
  - `tsc --noEmit`: clean.
  - Vitest: 27 files passed, 1 skipped; 403 tests passed, 116 skipped.
  - `scripts/dotnet test tests/CareerStudio.UnitTests`: 656 passed.
- Not run (per brief): Playwright, integration tests (shared database), servers.
- Check guard (`check_guard.py af5230b`):
  ```
  apps/web/src/components/TailoringPanel.tsx:246  lint or type rule disabled inline: // eslint-disable-next-line react-hooks/exhaustive-deps
  apps/web/e2e/find-jobs.spec.ts:-  net 4 assertion line(s) removed (12 removed, 8 added)
  apps/web/e2e/home.spec.ts:-  net 1 assertion line(s) removed (4 removed, 3 added)
  apps/web/e2e/journeys/flows.journey.ts:-  net 3 assertion line(s) removed (4 removed, 1 added)
  apps/web/e2e/network.spec.ts:-  net 1 assertion line(s) removed (1 removed, 0 added)
  apps/web/playwright.back.config.ts / playwright.back.env.ts / playwright.emails.config.ts / playwright.emails.env.ts: new untracked test config
  ```
  My view of each item is under "Guard items" below.

## Summary
| Severity | Count |
|---|---|
| Blocker | 0 |
| Major | 2 |
| Minor | 9 |
| Nit | 4 |

**Verdict: Ship after the 2 Majors are fixed.** Both are in Adjust. They break the promise that a hand edit is never overwritten, through the normal page flow. The server's own tests do not catch them, because those tests send hand-built request bodies, and the page tests stand in for the server.

What is solid:
- Adjust works from the current resume, from each change's stored before and after; nothing is rebuilt from the base resume.
- Reverse and Forward only touch text that is exactly what was applied, and the edited-by-you cases are reported.
- One revision per call. The `UPDLOCK, ROWLOCK` row read in a transaction serialises calls, and a resume edit saved during the call fails the ETag save, which rolls the whole call back.
- The SQL is parameterised (`FromSqlInterpolated`), and positions and tailorings are always looked up by owner.
- `sourceEmail` is loaded through `UserId`.
- The inventory race fix reads `Progress` before the counts, in both places. That is correct.
- Nav trail: memory only, in-app paths only, cut back on loops. Sign-out and a 401 both do a full page load, so nothing carries across accounts.
- The `/job-emails` redirect only builds fixed paths, so it cannot be used as an open redirect.

## Findings

| # | Sev | Area | File:line | Problem | Concrete failure | Fix |
|---|---|---|---|---|---|---|
| M1 | Major | backend | `Jobs/Managers/TailoringManager.cs` `AdjustAsync` (reconcile loop, then flip loop); `TailoringRules.cs` `Forward` default branch (about line 555) | In one call, the server first reconciles an added point that is missing (`WasTakenOut` sets it to rejected). The flip loop then sees it in `accepted` and calls `Forward`, which **adds the original AI text back**. The page always sends the whole ticked set built from the decisions it loaded (`TailoringPanel` `acceptedIds(tailoring)`), so a point the person removed or reworded by hand is still in that set. `WasTakenOut` uses `Same`, so a hand-reworded added point counts as taken out. The only reconcile test (`TailoringAdjustTests.cs:127`) uses a **rewrite**, where `Forward` returns NotFound. Add-bullet and add-skill are not tested. | 1. The person removes "Led the migration." in the preview, or rewords it. 2. Later they open Adjust and untick a different point, then Save. 3. The response says the point was "marked not used, because you took it out". But `Forward` has put "Led the migration." back: next to their reworded line, or where they deleted it. Their edit is overwritten. | On the server, ids reconciled in this call must never be flipped forward in the same call: leave them out of the flip loop and report them. Better, also change the request to the flips only (`{ use: [...], drop: [...] }`) or add `basedOn: decidedAt`, returning 409 when stale, so a stale page cannot ask for changes it never saw. Add integration tests for `add_bullet` and `add_skill`: (a) removed by hand, then a full set is sent; (b) reworded by hand, then a full set is sent. Both must leave the resume untouched. |
| M2 | Major | frontend | `components/TailoringPanel.tsx` `saveAdjust` (`undoSet` = `before`) | Undo sends back the set as it was **before** the save. That set includes ids the server reconciled, or kept as edited by the person, in that save. Undo then takes the M1 path. Even with M1 fixed on the server, Undo would ask to put back points the person removed. | Save reports "Marked not used: Led the migration." The person presses Undo, and the removed point comes back. | Make the undo set `before` minus `reconciled`, minus `kept` ids. Better, build it from the response: `undo = flip back exactly r.data.changed`. |
| m1 | Minor | tests | `e2e/adjust.spec.ts` (every test) | The `PUT …/decisions` call is stood in for, so the page never meets the real server. The page's request (the full stale set) and the server's reconcile-then-forward were never exercised together, which is how M1 and M2 got through. The `kept`/`reconciled` wording (`describePoint`, which shows "a point" for skills) is tested only against invented answers. | A server change to the shape of `AdjustTailoringDto` passes both suites and breaks the page. | Add one adjust e2e on the real API: apply a proposal with an `add_bullet`, remove the point through the preview, then Adjust and untick another point. Assert the removed text is absent and the notice says "Marked not used". Keep the stand-ins for the error states. |
| m2 | Minor | backend | `TailoringManager.AdjustAsync` | `KeywordMatchJson` and the keep-the-Word-file flag (`OriginalFormat`) are not recomputed (the build notes say so). | After unticking a keyword rewrite, the job page still shows the old keyword match. If the page still says the Word download keeps the file's own formatting, that may be false after an adjust (needs check). | Recompute the keyword match from the new content in the same call. Set the formatting flag to "unknown" (or re-check it) whenever `edited` is true. |
| m3 | Minor | backend | `Jobs/Managers/PositionListingManager.cs:19-25` | Duplicates are found only by `ApplyUrl`. There is no lock and no unique index, so two quick calls both see no job and both create one. A listing without an address is never found as a duplicate on the server. The client match (`savedJobFor` by title and company) and the server match (by URL) do not agree. | A double click on "Tailor my resume", or Home and Find jobs open in two tabs, makes two jobs and two proposals, each charged to the AI allowance. | Take an application lock (`sp_getapplock` on user + URL) or add a filtered unique index on `(UserId, ApplyUrl)`, and catch the duplicate. Disable the button while the call runs (check that both callers do). |
| m4 | Minor | backend | `PositionListingManager.cs:30-31` | When the job exists and its latest tailoring is **applied**, the server makes a **new proposal**, spending an AI run. Only the client (`tailorFromListing`: `tailoredCount > 0`) prevents this, and it relies on a list that can be stale (`freshSaved` falls back to the page's own list when the fetch fails). | If the person deleted the tailored resume (`tailoredCount` is 0 while the tailoring is still `applied`), or the client check is skipped, a click spends an AI run and leaves the existing tailoring out of date. | When the latest tailoring is `applied`, return it (or `created: false` with no new proposal) and let the page open the Tailor tab. |
| m5 | Minor | frontend | `components/JobEmails.tsx:60-72` | "Prepare reply & open the job" waits up to about a minute, then calls `router.push` with no check that the person is still on the page. | The person presses it, moves to Learn, and a minute later is sent to the job page in the middle of what they are doing. | Keep a mounted or abort flag: if the tab was left, announce "Your reply is ready: Open the job" instead of navigating. |
| m6 | Minor | design | `components/JobEmails.tsx:163`; `components/MailSettings.tsx:221`, `310`, `358` | Every **new** lead row has its own persimmon "Prepare reply & open the job", so 5 new leads give 5 filled buttons on the tab. In Settings > Email, once Gmail is connected, the "Automatic" Save and the "Morning email" Save are both persimmon on the same screen. ADR 0052 says one persimmon action per screen. | The tab with three new leads has three equal main actions, and the person's eye cannot tell which comes first. | Make only the first new lead's button persimmon and the rest outline (as Home's "Needs you" does). In Settings, make the two Save buttons outline, or keep one form open at a time. |
| m7 | Minor | frontend | `components/JobsList.tsx:152-163`; account menu "Job emails" link | The `#email` tab follows the address only on `hashchange`. Next's `Link` uses `pushState`, which does not fire `hashchange`. (The build notes list this.) | On `/jobs` (History), choosing "Job emails" in the account menu changes the address but leaves the History tab showing. | Read the hash in an effect keyed on `useSearchParams()`/pathname plus a `popstate` listener, or have the menu link call the tab switch directly when already on `/jobs`. |
| m8 | Minor | tests | `e2e/find-jobs.spec.ts` (one-step tailor tests) | The old checks that the listing's company and description reached the job were replaced by URL, h1 and Tailor tab checks. Nothing now proves the description and company made it into the created job. | A bug that drops `description` or `clientName` in `tailorFromListing` passes, as long as the title survives. | Capture the `from-listing` request body and assert its title, company and description, or open the Job description tab and assert its text. |
| m9 | Minor | tests | `playwright.back.config.ts`, `playwright.emails.config.ts`, `*.env.ts` | There are now four copies of one config. Drift has already started: `playwright.emails.config.ts` reads **`BACK_API_ROOT`**, and `playwright.emails.env.ts` says "Loaded first by playwright.back.config.ts". `BACK_API_ROOT` runs the API from **another checkout**: the back-arrow e2e results came from the committed backend, not this sprint's. The API server is now found by URL, not by index, which is an improvement on Sprint 02 m6. | Setting `BACK_API_ROOT` for one run silently switches the other run's API source. Results reported for the sprint can come from a different backend. | Export one `e2eConfig({ name, web, api })` from `playwright.config.ts` that sets `outputDir`, the sign-in file, the run id, the database and the build folder from `name`, with an `API_ROOT` read per name. In build notes, say which backend a run used whenever it was not the working tree. |
| n1 | Nit | frontend | `lib/navTrail.ts` `labelFor` `"/job-emails"`; `AppShell` origin for `/job-emails` | `/job-emails` is now only a redirect, so its label and origin rule are dead. The redirect page also enters the trail for a moment. | None visible. | Remove the label, and skip `visitPath` for the redirect page. |
| n2 | Nit | backend | `TailoringRules.Reverse` (RemoveBullet) | A removed point that is put back goes at the end of its job, not where it stood. The build notes accept this. | The order of points changes after untick and tick. | Store the point's original index (`BeforeIndex`) on new proposals, as was done with `BeforeOrder`. |
| n3 | Nit | tests | `TailoringPanel.tsx:246` | The `exhaustive-deps` rule is turned off so the effect runs only on the signal. Acceptable. | None. | Use `useEffectEvent` (React 19) for `startAdjust` and remove the disable. |
| n4 | Nit | tests | `e2e/journeys/flows.journey.ts` | It lost 3 assertions because the flows changed (one-step tailor, email tab). `j2` and `j4` still describe the old flows. | The UX gate numbers for those journeys are stale. | The UX tester re-records `j2` and `j4` before the gate. |

## Guard items, judged
- **find-jobs.spec (-4):** these were the second-form checks; the form was removed on purpose. They should be partly replaced (m8).
- **home.spec (-1):** "Job title focused" applied to the removed form. Fine.
- **network.spec (-1):** "Recruiters tab selected" no longer applies, because People is a block. Fine.
- **flows.journey (-3):** n4.
- **New configs:** m9. No security limit is switched off, and the base config's blanked secrets are reused.
- **eslint-disable:** n3.

## Focus questions answered
| Question | Answer |
|---|---|
| Hand edits never overwritten | True for rewrites, summary, reorder, removals, and for an added point still present. **False** for an added point removed or reworded by hand, through the page (M1, M2) |
| Decisions record stays true | Yes within one call (reconcile then save). It drifts after M1, where the record says rejected but the text is back in the resume |
| Concurrency | Sound. Calls are serialised by `UPDLOCK`, and an editor save in between fails the ETag and rolls back. Integration test with 4 calls at once |
| Nav trail: open redirect, loops, leaks | None found. The trail holds only in-app paths, A to B to A cuts back, and sign-out and 401 do a full page load |
| One persimmon action per state | The job page holds (header next step, hidden on deep tabs). Job emails and Settings > Email break it (m6) |
| Redirect and old links | `/job-emails` → `/jobs#email`, `?gmail=` → `/settings?gmail=…#email`. Old job hashes are mapped (`#recruiters` → People). Same-page hash case: m7 |
| `adjust.spec` stubbed | Yes: real page-plus-server behaviour is untested, and that is where M1 and M2 sit (m1) |
