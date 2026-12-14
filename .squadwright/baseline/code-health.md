# Code health baseline (Onboard sprint, 2026-12-14)

Reviewer: senior reviewer, read only. Scope: whole codebase as on disk, including the uncommitted Network module
and My jobs panel. Test numbers are from `.squadwright/sprints/onboard/context.md` (not rerun).

## Summary

| Check | Result |
|---|---|
| Server unit tests | 591 pass |
| Server integration tests | 214 pass (real SQL Server) |
| Web unit tests (Vitest) | 344 pass, 116 skipped (the skips are `describe.runIf(CS_TRUTH)` in `src/lib/learn/algo.cs.test.ts`: opt-in, needs the .NET SDK. Not hidden failures) |
| TypeScript | `tsc --noEmit` clean |
| Browser (Playwright + axe) | 207 pass, **but CI does not run them** (see F4) |
| Lint | No ESLint config in `apps/web`; no analyzers beyond the compiler on the server |

Overall: careful, well-commented code with strong ownership checks (every Network query filters by `UserId`, with
cross-user tests) and atomic quota handling for paid search (`JobSearchManager.ReserveAsync`, lines 386-390).
The risk is in the **new job acquisition and Network code**: data-dependent failures that stop a board syncing,
a country filter that lets foreign jobs through, and storage that only grows. The frontend risk is mostly
maintainability: five components of 500-1,140 lines, each one function with 14-30 `useState`.

Process note: `apps/web/tsconfig.json` was changed during this read-only sprint (adds `.next-ux/**` to `include`;
it is not in the starting git status). Probably another agent's UX run. The Architect should revert it or record it.

## Ranked findings

| # | Sev | File:line | What | Why it matters | Smallest fix |
|---|---|---|---|---|---|
| F1 | Major (near Blocker) | `Jobs/Managers/JobInventoryManager.cs:403` with `Network/DataObjects/Network.cs:170,191` | `contact.Location ??= job.Location`. Job locations are up to 200 chars (`JobInventory.cs:202`) but `RecruiterContacts.Location` is `HasMaxLength(120)`. | SQL Server rejects the save ("string would be truncated"). It is a `DbUpdateException`, not a `JobBoardException`, so `ReadBoardAsync`'s catch (line 347) misses it and **the whole reading is lost** (new jobs, updates and closures are one `SaveChanges`, line 367). `NextRunAt` is never advanced, so `JobSyncScheduler` picks the same board again every 10 minutes. Triggered by any multi-location posting (common on Greenhouse) that also names a recruiter or email. | Clip to `NetworkLimits.Location` (and the other copied fields) in `RecordContactsAsync`. Also, in `ReadBoardAsync`, catch unexpected exceptions too so the board still records `LastError`/`NextRunAt`. Add an integration test with a 200-char location and a recruiter line. |
| F2 | Major | `Jobs/ExternalServices/JobBoardReader.cs:393-394` | `CountryOfPlace` takes any two-letter part after a comma that is a US state code as the US before it checks the city list. "Berlin, DE" (Delaware), "Bengaluru, IN" (Indiana), "Tel Aviv, IL" (Illinois), "Vancouver, CA" and "Munich, DE" all come back `US`. | Greenhouse gives no country, so it relies on this for every job (line 130). Foreign jobs appear in a US search, and their contacts are kept as "US only" (`JobInventoryManager.cs:382`). This hurts the product's first-minute job: finding a relevant job. Tests (`JobBoardReaderTests.cs:96-110`) cover only "City, Country name" forms. | Check the city/country list (lines 395-396) before the state-code loop, or accept a state code only when the part before it is not a known foreign city. Add the five cases above as `InlineData`. |
| F3 | Major | `JobInventoryManager.cs:300` (no purge anywhere: no `ExecuteDelete` on `InventoryJob`) | Every reading loads, with tracking, **every job the board ever had**, closed ones included, each with up to a 20k-char description. Closed jobs are never deleted (only `IngestionRun` is pruned, line 366). | Memory and time per reading grow without limit (3,000 jobs × 20 KB is about 60 MB per board, every 6 h). This holds on the home laptop now and blocks SaaS scale later. The description is used only to keep a known one (line 315). | Load existing rows without `Description` (project `ProviderJobId`, `ContentHash`, `Active`, a `HasDescription` flag) or skip closed rows older than N days. Add a retention delete for jobs closed more than 90 days ago (an additive change). |
| F4 | Major | `.github/workflows/ci-and-deploy.yml:54-77` | CI runs server tests, `tsc` and Vitest only. No Playwright, no `next build`, no lint. A merge to `main` deploys straight to the live server (lines 80-84). | The 207 browser tests (with axe) are the only automated cover for every React component (see Test coverage), and none of them gate a deploy. A build break is first seen on the home server. | Add a `next build` step to the `web` job (cheap). Add a Playwright job (it needs SQL Server; the e2e config already exists) that `deploy` depends on, or at least run the smoke specs. |
| F5 | Major | `Network/Managers/NetworkManager.cs:356-364, 346-349` | `MessagesAsync` loads up to 200 messages and then runs `MessageDtoAsync` for each: 2 queries per message (contact, position title). | Up to 401 round trips for the "Messages" tab (`NetworkPage.tsx:143` loads it with no filter). Slow as people use outreach, and the cost is repeated on each tab open. | Load the contacts and positions for the page in two queries (`ids.Contains`) and map in memory, as `ToDtosAsync` already does. |
| F6 | Major | `NetworkManager.cs:201,211-214` | `SaveAsync` copies unclipped values into `SavedContacts` columns: `lead.Company` (≤200, `Inbox/DataObjects/Mail.cs:135`) into `Company` (120), and `published.Email` (≤254) as `Name` (120). | `DbUpdateException` becomes a 500 when someone saves a recruiter from a job email whose company name is long. | Clip each field to its `NetworkLimits` value on copy (a small helper). |
| F7 | Minor | `NetworkManager.cs:213` | `TextSanitizer.SingleLine(lead.FromName)[..Math.Min(lead.FromName.Trim().Length, 120)]` measures the raw trimmed string but slices the sanitized one. Sanitizing drops control characters and turns CRLF into one space, so the result can be shorter. | `ArgumentOutOfRangeException` (500) for a sender name with a control character or CRLF that `PersonName` rejects. | Sanitize and trim first, then clip that string. |
| F8 | Minor | `NetworkManager.cs:190-226`, `Network.cs:233` | `SaveAsync` skips the 500-contact limit that `AddAsync` (line 107) enforces. `(UserId, ContactId)` is not unique, so a double-click on "Save" can create two copies (find-then-add, no constraint). | The list grows past the limit, and duplicates appear in Contacts. | Apply the same limit check. Make the index unique with a filter (`ContactId IS NOT NULL`) in a new migration, and catch the conflict. |
| F9 | Minor | `NetworkManager.cs:388-391` | The monthly AI-message allowance is count-then-insert, not reserved. | Parallel requests can go past 30 per person. `AiBudget` and the rate limiter cap the spend, so the risk is low. | Accept it, or reserve the slot the way `JobSearchManager.ReserveAsync` does. |
| F10 | Minor | `JobInventoryManager.cs:334, 342` | A partial reading (`Complete=false`) is recorded as a success: `LastSuccessAt=now`, `ConsecutiveFailures=0`, no error. | A board that always times out partway never shows as unhealthy in the Control Center, and its stale jobs never become "unverified". Needs check against ADR 0050's intent. | Record a note such as "read in part" in `run.Error`/`LastError` without counting it as a failure. |
| F11 | Minor | `JobInventoryManager.cs:463-469` | Find jobs runs one `LIKE '%word%'` query per title word (up to 8), each `Take(5000)`, over all active jobs. The scan sits on the search request path. | Fine at today's size. It degrades linearly as boards are switched on, and it runs on every search. | Leave for now. Revisit with a full-text index on `Title` once there are more than ~50k active jobs. |
| F12 | Minor | `NetworkManager.cs:296-299` | Role search uses `Title.Contains(word)` without the whole-word check used in `FindAsync` (line 467). | "Java" matches "JavaScript" contacts: noisy results. | Filter in memory with `KeywordMatch.ContainsPhrase`, as `FindAsync` does. |
| F13 | Minor | `components/network/NetworkPage.tsx:143` | The Messages tab treats a failed load as empty (`catch(() => setItems([]))`). | The user sees "No messages yet" when the API failed. The error state is missing. | Keep an error state and use `describeError`, as the other panels do. |
| F14 | Minor | `NetworkManager.cs:443,449` | Stages `"contacted"`/`"replied"` are literal strings, while `ContactStages.Saved` is a constant. | The constants can drift from these strings. | Use `ContactStages` constants. |

Security (brief, for the security engineer): no new injection or IDOR found. Network queries are scoped by
`UserId`, and published URLs are passed through `WebAddress` (http/https only) and links use `rel="noopener"`.
The only `dangerouslySetInnerHTML` is the static theme boot script (`app/layout.tsx:19`).

## Complexity hot spots

| File | Lines | Shape | Note |
|---|---|---|---|
| `apps/web/src/components/ProfileEditor.tsx` | 1,140 | One component, 30 `useState`, 7 effects | Most at risk of regressions. Split per tab (the tabs already exist visually) into child components. |
| `apps/web/src/components/ResumeEditor.tsx` | 862 | One main component, 22 `useState`, 8 effects | |
| `apps/web/src/components/JobsList.tsx` | 759 | One component, 27 `useState`, 7 effects; 307 lines changed in the working tree; 14 commits | Most-changed component. The My jobs panel is mixed in with list, form, upload and guest logic. |
| `apps/web/src/components/PositionDetail.tsx` | 614 | 14 `useState`; 13 commits | |
| `apps/web/src/components/FindJobs.tsx` | 522 | 14 `useState` | |
| `apps/web/src/lib/api.ts` | 795 | One client object for every module; 25 commits | Each module's calls could live beside its `lib/<module>.ts`. |
| `apps/web/src/app/globals.css` | 10,377 | One stylesheet; 40 commits (the most-changed file) | Merge conflicts and dead selectors are likely. Split per area with `@import` (no new dependency). |
| `Jobs/Managers/JobInventoryManager.cs` | 660 | Registry, discovery, metrics, reading, contact capture, search, 2 queues, 2 background services, scheduler, seed list | 6+ responsibilities in one file. `MetricsAsync` (lines 214-272) is about 30 sequential queries. `ReadBoardAsync` is 77 lines with three outcomes. |
| `Identity/Managers/AccountManager.cs` | 658 | Second-largest manager | Not reviewed line by line. Well covered (35 integration tests). |
| `Network/Managers/NetworkManager.cs` | 545 | 12 constructor dependencies across 5 modules (Ai, Exports, Inbox, Jobs, Identity) | High coupling for a new module. |

Style that hurts maintenance: many 180-250-character lines with tuple assignments of 4-6 fields
(`JobInventoryManager.cs:321-325, 184-185`), and very long positional DTO constructors (`MetricsAsync` passes
about 35 positional arguments, lines 255-265). A swapped argument of the same type compiles silently.

## Duplication

| What | Where | Fix |
|---|---|---|
| Identical queue classes | `JobIngestionQueue` and `EmployerDiscoveryQueue` (`JobInventoryManager.cs:496-515` and `549-568`); the two `BackgroundService` loops (`518-546`, `571-597`) are near copies | One generic `SingleRunQueue` plus one loop. |
| `Utc(DateTime?)` helper | 5 copies across managers | Move to `Shared`. |
| Guest/account guard (`if (currentUser.IsGuest) throw …`) | 10 files | Already a pattern. A shared `RequireAccount()` extension would keep the message and code consistent. |
| "Start of this month" | `NetworkManager.cs:60,387`, `JobInventoryManager.cs:245` | Shared clock helper. |
| Column limits stated twice | `NetworkLimits` vs `JobInventory` config: the mismatch behind F1/F6 | Clip on copy using the target entity's limits. |

Cross-module coupling: Jobs → Network (`JobInventoryManager` writes `RecruiterContact`/`JobContact`, lines
376-413, and counts them in metrics, 267-270) and Network → Jobs (`NetworkManager` reads `InventoryJob`,
`Position`, `ReplyManager`). The modules now depend on each other in both directions. This is acceptable today,
but it should be an explicit ADR note before more is added.

## Test coverage

| Area | Server tests | Web tests | Gap |
|---|---|---|---|
| Accounts / identity | 35 integration + unit | account, account-links, signup e2e | Good |
| Positions / tailoring / resumes | 18 + 10 + 17 + 9 + 9 integration | jobs.spec 25, editor 7 | Good |
| Job search (paid listings) | 10 integration + provider unit | find-jobs 6 | Good |
| **Job acquisition engine** | 4 integration (broad scenarios) + reader/source unit | job-sources 5 | No test for: `JobSyncScheduler` (timer, `Due`, skip while running), a non-`JobBoardException` failure in `ReadBoardAsync` (F1), foreign "City, XX" places (F2), backoff values, field lengths over the column limits |
| **Network (new)** | 3 integration (wide, incl. cross-user) + 7 unit (`ContactRules`) | network.spec 4 | No test for: `SaveAsync` from a job email (F6/F7), the contact limit on save (F8), `DraftAsync` failure paths (Gmail reconnect, crypto), the AI-quota fallback, `MessagesAsync` with many messages. No Vitest for `lib/network.ts` (`dueLabel` and helpers). |
| Portfolio (public site) | 2 integration | portfolio 4 | Thin for a public-facing page |
| Learning | 3 + 3 + 3 integration; large Vitest suites | learn 21 | Fine. C# truth tests are opt-in only |
| React components | — | **No component unit tests** (Vitest is `environment: node`, `*.test.ts` only) | All component behaviour rests on Playwright, which CI does not run (F4) |

Test quality: the integration tests reviewed assert behaviour (status codes, problem codes, cross-user 404s,
counts), not just that code runs. No `.only`, no loosened assertions, and no skips apart from the documented opt-in.

## Top 5 risks (for the first build sprint)

1. **F1**: a long job location plus a named contact makes a board's every reading fail, and it is retried every 10 minutes forever. Clip fields; catch unexpected errors in `ReadBoardAsync`.
2. **F2**: "City, DE/IN/IL/CA" are classed as US, so foreign jobs reach US searches. A two-line reorder plus tests.
3. **F4**: deploys to live without browser tests or a build check, while components have no other tests.
4. **F3**: inventory storage and per-reading memory grow without bound (closed jobs are kept and loaded with full descriptions).
5. **F5/F6**: the Network module's N+1 on Messages and unclipped copies on Save (500s). Fix before committing the module.
