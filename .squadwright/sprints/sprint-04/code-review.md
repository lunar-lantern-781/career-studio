# Sprint 04 code review: flow v2 (four places, Today, the one job page, stage track, editing a suggested point)

- Scope: the working tree on top of `9745821` (uncommitted, including the renamed and new files).
- Reviewer ran:
  - `tsc --noEmit`: clean.
  - Vitest: 29 files passed, 1 skipped; 422 tests passed, 116 skipped. This includes the new `styles/tokens.test.ts`.
  - `scripts/dotnet test tests/CareerStudio.UnitTests`: 688 passed.
- Not run (read-only brief): Playwright, integration tests, servers.
- Check guard (`check_guard.py 9745821`):
  ```
  apps/web/src/components/JobReply.tsx:130  lint or type rule disabled inline: // eslint-disable-next-line react-hooks/exhaustive-deps
  apps/web/src/components/TailoringPanel.tsx:296  lint or type rule disabled inline: // eslint-disable-next-line react-hooks/exhaustive-deps
  apps/web/e2e/jobs.spec.ts:-  net 2 assertion line(s) removed (39 removed, 37 added)
  apps/web/e2e/profile.spec.ts:-  net 1 assertion line(s) removed (11 removed, 10 added)
  apps/web/e2e/theme.spec.ts:-  net 4 assertion line(s) removed (5 removed, 1 added)
  ```
  Judged under "Test changes" below: all justified, nothing weakened.

## Summary
| Severity | Count |
|---|---|
| Blocker | 0 |
| Major | 2 |
| Minor | 9 |
| Nit | 5 |

**Verdict: Ship after the 2 Majors are fixed.** Both are in the stage track: dates the person gave are lost on ordinary use. Everything else can go to 04b.

What I checked and found sound:
- **Redirects:** every 308 goes to a fixed path on this site, and `:path*` always sits behind a fixed prefix, so no destination comes from the request. `redirects.spec` checks the status, the absence of a host, `//example.com/home`, and `?next=`/`?redirect=` attempts.
- **Derived "tailored" stage:** `PositionStages.Pipeline` is never stored. "tailored" is refused by `PUT /stage` (422). It is computed the same way in the list, the job and Today: a tailoring whose result resume still exists and belongs to the owner.
- **Opening a listing is idempotent:**
  - a unique index on (UserId, ListingId);
  - a duplicate save from two opens at once is caught and the stored row read back;
  - opening refreshes the copy only while the listing is unkept;
  - no job is made until the person acts.
- **Edits validation** (`TailoringRules.ApplyEdits`):
  - only the three wording kinds can be edited, and each edited id must be ticked;
  - text is cleaned like the resume save path, with the same limits, and an empty text is refused;
  - text equal to the suggestion is not marked edited;
  - the agent learns `accepted_with_own_wording` with the AI's own wording, never the person's text as if it were the AI's.
- **Adjust keeps edited text:** Adjust works from the stored `After`, which is now the person's wording. The Sprint 03 M1 fix (reconciled ids are not flipped again) is in place (`TailoringManager.cs:288`).
- **Migration** `AddStageDatesAndListingSnapshots` only adds: 5 nullable columns and 1 table, with cascade from the user and `Down` present.
- **Tokens:** `d-flow.css`, `d-job2.css` and `d-today.css` use only defined custom properties and contain no hex or rgb values. All are inside `@layer screens`. `tokens.test.ts` now enforces defined tokens for every stylesheet.

## Findings

| # | Sev | Area | File:line | Problem | Concrete failure | Fix |
|---|---|---|---|---|---|---|
| M1 | Major | backend | `Jobs/Managers/PositionManager.cs:119-136` (stage switch) | Moving to a stage with no `on` **overwrites that stage's own date**: `Applied` sets `AppliedAt = on ?? now`, `Interviewing` sets `InterviewAt = on` (that is, null), `Offer` sets `OfferAt = now`. Moving back to an earlier stage therefore loses the date the person gave. The build notes say "an unchanged call writes nothing", but a call that re-enters a stage still rewrites its date. | 1. Applied on 1 Dec, then Interview on 20 Dec. 2. The person taps Applied to step back. Result: `AppliedAt` becomes today, and the "Write a follow-up, 7 days after applied" step (`jobPage.ts nextCard`) starts again from zero. 3. If they then tap Interview again and leave the optional date empty, the 20 Dec interview date is erased. | When the stage is re-entered and no `on` is sent, keep the stored date: `AppliedAt = on ?? position.AppliedAt ?? now`; `InterviewAt = on ?? position.InterviewAt`; `OfferAt = on ?? position.OfferAt ?? now`. Clear only the dates of the stages **after** the target, as documented. Add an integration test: Applied with a date, then Interview, then back to Applied keeps the date. |
| M2 | Major | frontend and backend | `components/PositionDetail.tsx:163`, `323`, `402` (`closedFrom`) with the same switch | Undo of "Not going ahead" re-sends the earlier stage with no date, so M1 applies to it: an Applied job gets a new `AppliedAt`, an Interview job loses its interview date. `closedFrom` lives in memory only. After a reload, the menu's "Undo: bring it back" sends **`saved`**, which clears every date and drops the job back to Saved. | 1. An Interview job with a date is closed. 2. The page is reloaded. 3. "Undo: bring it back" is pressed. Result: the job is Saved, all dates are gone, and it shows up again in Today's "to tailor" count. | On the server, add a reopen that restores the stage from the stored dates: the furthest stage that has a date, or a `StageBeforeClose` column. Have the client call that instead of guessing. At minimum, send the stored dates back with the Undo call. |
| m1 | Minor | backend | `Jobs/Managers/JobSearchManager.cs:504-519` `FindLiveAsync` | Every listing open runs `ResultsJson.Contains("\"id\"")` (LIKE '%…%' on `nvarchar(max)`) across **all** cached search results (the cache is shared and has no owner column), then deserialises up to 20 of them. | As the result cache grows, each listing open becomes a full table scan of large JSON, and it runs on every view of a listing page (as well as Today/Tailor flows). | Store an index of listing id → query key when results are cached (a small `JobSearchListing(ListingId, QueryKey)` table). Or search only the person's own latest query keys first, and fall back to the scan only when that misses. |
| m2 | Minor | backend | `JobSearchManager.cs:532-536` (snapshot cap) | When the 200 cap is passed, the unkept snapshots opened longest ago are removed, **including dismissed ones**. That is where the "Not for me" mark is kept. | Someone who opens many listings loses their oldest dismissals, and those listings come back in "New for you". | Leave dismissed snapshots out of eviction (`DismissedAt == null`), or keep dismissals in their own small table without the listing JSON. |
| m3 | Minor | frontend and backend | `components/TailoringPanel.tsx:238`; `TailoringRules.ApplyEdits` | The server returns only the **first** problem, under the field `edits`. The page shows that one message on **every** edited row. | Two edited points, only the second too long: both rows say "Keep this to 1,000 characters or fewer." | Return one path per change (`edits.chg_3`) from `ApplyEdits` (collect every error), and map each to its own row. |
| m4 | Minor | backend | `Jobs/Managers/TodayManager.cs:15`, `23` | `endOfDay` without an offset binds as `Unspecified` and `ToUniversalTime()` treats it as server-local time. The manager also takes `CareerStudioDbContext` directly instead of `ICareerStudioDb` (standards §3: managers depend on the interface). | A client or test sending `2026-12-17T23:59:59` counts follow-ups against the server's own time zone. This works by chance on a UTC server only. Mocks and tests cannot replace the context. | `SpecifyKind(Utc)` for an Unspecified value, as `SetStage` already does. Inject `ICareerStudioDb`, adding `Set<T>()` usage as needed. |
| m5 | Minor | frontend | `lib/needs.ts:77-105` | The bar's count is cached for 60 seconds per tab, and only Today refreshes it. A stage change, a tailoring or a dismissal elsewhere does not clear it. | The person tailors the only saved job, opens Jobs, and the bar still says "Today, 1 needs you" for up to a minute. Today itself would say 0. | Export `invalidateNeeds()` (set `cached = null` and notify) and call it after stage, tailor, reply and dismiss calls succeed. |
| m6 | Minor | a11y | `components/job/StageTrack.tsx:43-87` | (a) Stages already reached are shown only by the `done` class: a screen reader hears five buttons and one "current step". (b) Choosing Interview opens the date form without moving focus to it. (c) Tapping Saved from a later stage clears every date with no confirmation (made worse by M1). (d) `aria-disabled` buttons (Tailored, unsaved listing) still take a click and do nothing silently. | A keyboard user presses Interview, and focus stays on the track while the form appears below. A stray tap on Saved wipes the dates. | (a) Add hidden text "(done)" or "(reached)" to reached stages. (b) Focus the date input when the form opens, and return focus to the Interview button on Cancel. (c) Confirm before moving back to Saved: "This clears the dates you gave". (d) On click, announce the `title` text through the live region. |
| m7 | Minor | a11y | `components/TailoringReview.tsx:84-106` (`PointEditor`) | The error paragraph is `role="alert"` but is not in the textarea's `aria-describedby`, which lists only the help text. | After the alert has been read, moving back to the box reads "Your wording … invalid" with no reason. | Give the error an id and add it to `aria-describedby` while it is shown. |
| m8 | Minor | CSS | `src/styles/d-jobpage.css` (imported in `app/layout.tsx:12`) | Sprint 03's block styles remain after `JobBlocks.tsx` was deleted. 7 classes are used nowhere (`job-blocks`, `block-resume`, `block-reply`, `block-people`, `block-prep`, `job-block-line`, `job-email-meta`). | 176 lines of dead CSS that load on every page, and a later edit could bring them back by accident. | Delete the unused rules (or the file), with a `css-diff` run as proof. |
| m9 | Minor | IA | `components/SettingsTabs.tsx:15` and `app/me/email` | The Email settings are reachable at both `/me/email` and the Email tab of `/me/account`, so there are two homes for one feature. | Help text and tests point to different places, and the two screens can drift apart. | Drop the Email tab from `SettingsTabs`. Keep the `/me/account#email` old link working by sending that hash on to `/me/email`. |
| n1 | Nit | a11y | `components/AppShell.tsx:39`, `87` | On Today, both the logo and the Today link carry `aria-current="page"`. | Two "current page" links read out. | Leave it off the logo. |
| n2 | Nit | routes | `next.config.ts` redirects | `permanent: true` (308) is cached by browsers with no expiry. If 04b renames a place again (for example `/me/people`), stale cached hops remain. | Old bookmarks could take two hops or end at a renamed path. | Fine if the four places are final. Otherwise use 307 for a sprint or two before making them 308. |
| n3 | Nit | data | migration `AddStageDatesAndListingSnapshots` | The table is named `JobListingSnapshot` (singular, from having no `DbSet`). Other tables are plural. | Inconsistent naming. | `ToTable("JobListingSnapshots")` before the migration first ships. |
| n4 | Nit | frontend | `lib/pointEdit.ts` `cleanWording` | The client keeps tabs inside a point. The server's `SingleLine` may not. | The page can mark a text as edited when the server does not (a cosmetic flag only). | Make the client match `TextSanitizer.SingleLine` exactly, with a shared test vector. |
| n5 | Nit | lint | `JobReply.tsx:130`, `TailoringPanel.tsx:296` | `exhaustive-deps` is turned off to make an effect fire once on a signal. Acceptable. | None. | Use `useEffectEvent` (React 19). |

## Test changes (build notes against the diff)
| File | Change | Justified? |
|---|---|---|
| `theme.spec` (-4) | The dropdown open, close, Escape and click-outside checks were removed with the dropdown. The theme now lives on Me > Appearance and its checks run there. | Yes, the design removed the dropdown |
| `profile.spec` (-1) | The Settings icon size and position checks became "no Settings button". The account menu is checked against Prepare instead of Resumes. | Yes |
| `jobs.spec` (-2 net) | Old tab names and the Status select were replaced by the stage track and the new tabs. I checked that the moved checks still exist ("Named on this job", the LinkedIn recruiters link, "Not analyzed yet", the description text, "The stage was not changed"). | Yes. Nothing is checked less |
| `job-page.spec` | Rewritten for the new page, plus 19 tests | Yes (the design changed). It covers one filled button per state, the phone fold, and axe |
| `redirects.spec` (new) | 308, fixed path, query kept, hash kept, attempts to reach another site | Good |
| `point-edit.spec` | The proposal and apply calls are stood in for (the test server has no AI). The backend suite (`TailoringEditTests`, `TailoringEditRulesTests`) covers writing the text into the resume. | Acceptable as stated. Same limit as Sprint 03's adjust stand-in: no test runs the page against the real server for edits |
| Specs moved onto `routes.ts` | Addresses go through `PATH`/`AT`; values unchanged before the move | Good. It makes the next rename cheap |
| No test covers | Re-entering a stage keeps its date, and Undo after a reload (M1, M2) | Add both |
