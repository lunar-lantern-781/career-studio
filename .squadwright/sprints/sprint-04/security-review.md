# Sprint 04 security review: flow v2 (stage dates, listing snapshots, Today, reply sent, point edits, 308 redirects)

Scope: the uncommitted working tree on top of `9745821`. Contracts are from `build-notes-backend.md`.

Server code reviewed:
- `PositionEndpoints`, `JobSearchManager` (open, dismiss, dismissed, snapshots), `TodayManager`
- `PositionManager` (stage dates, `listingId`), `ReplyManager.SetSentAsync`
- `TailoringRules.ApplyEdits` / `TailoringManager`, the migration `AddStageDatesAndListingSnapshots`, `MailEndpoints` (callback path)

Web code reviewed:
- `next.config.ts` redirects, `components/job/*`, `lib/needs.ts`, `lib/pointEdit.ts`, `ProfileEditor` links.

Active tests ran on my own copy: API 127.0.0.1:5295, web 127.0.0.1:4115 (`next build` + `next start`), database `CareerStudio_Security5`
over the 14350 relay. All keys were blank and `JobInventory__Enabled=false`. Job search is off, so I seeded one fictional cached search
row (208 listings, 4.4 MB, including an XSS listing, a 200,000-character description and an id with `%_[`) into my own database with a
throw-away script in the scratchpad. Accounts were fictional (`avery.s5@`, `blake.s5@example.test`) plus a guest.

**Verdict: Pass.** 0 Critical, 0 High, 1 Medium, 0 Low, 4 Info.

## Findings

| # | Sev | Category | Where | Evidence | Impact | Fix |
|---|---|---|---|---|---|---|
| M1 | Medium | DoS / performance | `Jobs/Managers/JobSearchManager.cs` `FindLiveAsync`: `db.Set<JobSearchResult>().Where(r => r.ResultsJson.Contains("\"" + id + "\"")).OrderByDescending(r => r.FetchedAt).Take(20)`. Reached from `POST /job-search/listings/{id}/open` and `/dismiss` (when nothing is stored yet). No route-level rate limit. | Every open runs a `LIKE '%"id"%'` over the `nvarchar(max)` JSON of every cached search of every user. With one 4.4 MB cache row, a single open took about 1.5 s. 200 opens by one account took 1,912 s (about 9.5 s each) and were never throttled. Any id that is not stored scans the whole table, e.g. `"s"` → 404 after the full scan. | One signed-in account can loop cheap requests that each scan the whole search cache, putting load on the database for everyone. Cost grows with the cache (every search kept for the cache period). | Look the listing up by key instead of by text search: when results are kept, also write `(ListingId, QueryKey)` rows (or the listing JSON) to an indexed table, and read that. Put `open` and `dismiss` under the per-user `imports` limit (10/min) or a dedicated one. Until then, check the person's own snapshot first and skip the scan for ids that are not well formed. |
| I1 | Info | AuthZ (by design) | `FindLiveAsync` | The search cache is shared across accounts (keyed by query, not user). Blake could open a listing that only Avery's search fetched. | Public job-board data only; no personal data or query text is returned. | None. Keep the cache free of user data. |
| I2 | Info | Data integrity | `Resumes/BusinessObjects/TextSanitizer.cs:20-45` (used for edited wording) | Control characters are removed, but Unicode format characters (e.g. U+202E right-to-left override, U+200B) are kept. | Only the person's own resume text; it could scramble how a line reads in the file sent to an employer. | Optional: drop bidi controls (U+202A-202E, U+2066-2069) in `Clean`. |
| I3 | Info | Redirects | `apps/web/next.config.ts:66-82` | The query string is forwarded as is (e.g. `/job-emails?gmail=ok&next=https://evil.example` → `/me/email?gmail=ok&next=…`). Nothing on `/me/email` reads `next` (`MailSettings.tsx:36-40` maps `gmail` to fixed messages). Sign-in uses `safeNext`. | No open redirect today. | Keep any future `next` reader behind `safeNext`. |
| I4 | Info | Coverage | `TailoringRules.ApplyEdits` | With AI off, the rule-based proposal has only `suggest_skill` changes, so a successful edit (sanitising, length, XSS in edited wording on the page) was checked by code and `TailoringEditRulesTests` only, not live. | Not verified with my tools. | Re-run the edit cases on a copy with AI on, or seed a proposal with a `rewrite_bullet`. |

## Tests that held up

| Area | Test | Result |
|---|---|---|
| Stage | Blake `PUT /positions/{Avery's}/stage`. Avery: `tailored`, unknown and 1,000-character stage, missing stage; `on` in 2099, 1990, `not-a-date` | 404. 422 for tailored, unknown and missing stage and both out-of-range dates; 400 for the unreadable date. A future interview date is accepted, by design |
| Reply sent | Blake on Avery's job (true and false); Avery with no reply | 404, 404; 409 `no_reply` |
| Open / dismiss | Blake's dismissed list after Avery dismissed; Blake opening the same listing; anonymous; guest | `[]` (owner-scoped); Blake sees no dismissal and no `positionId`; 401 ×4; 403 ×4 (open, dismiss, dismissed, today) |
| Listing id input | Empty, space, 121 characters, `"`, `\`, `%`, `%_[`, `../../positions` | 404/422. The `%_[` id opens only its own exact listing: the match is exact after the scan, so no wrong listing is returned |
| `listingId` on create | Avery links `sec5-xss` to her job; Blake creates from-listing with the same `listingId` | Avery's snapshot points to her job and clears her dismissal. Blake's link goes only to Blake's snapshot. Avery's other listing shows no `positionId` from Blake's job. A kept listing cannot be dismissed (409) |
| Snapshot size | Opened a listing with a 200,000-character description | Stored as 29,800 characters (cap 30,000). The live response is full size, by design |
| Snapshot count | 208 opens by one account, including 5 linked to jobs that were then deleted | 200 stored (4.0 MB in total). Rows cascade on account delete (FK to `Users`) |
| Point edits | Unknown change id; id not ticked; non-editable type; non-object `edits`; a 20,000-key map; Avery applying Blake's proposal (under Blake's job and under her own) | 422, 422, 422, 400, 422; 404, 404. Edits apply only to that proposal's own changes (`FindIndex` on its `ChangesJson`) |
| Today | Guest; anonymous; `endOfDay` = 9999, 0001, `abc`; Blake's counts | 403; 401; out-of-range values fall back to the end of today; 400; only Blake's own jobs counted |
| Redirects (308) | `/home?x=1#h`, `/find-jobs/%2F%2Fevil.example`, `/find-jobs//evil.example`, `/learn//evil.example/x`, `/learn/%5C%5Cevil.example`, `/resumes/%2F%2Fevil.example`, `//evil.example/home`, `/job-emails?gmail=//evil.example`, CRLF in the path | Every `Location` is on 127.0.0.1:4115 under a fixed prefix (`/today`, `/jobs/search/`, `/prepare/learn/`, `/me/…`). Encoded slashes stay encoded. CRLF and traversal → 404 |
| XSS | XSS payloads in the listing's title, company, location, salary, source and description, and in the job title and company; viewed `/jobs/search/sec5-xss` (opens the job page once kept), `/jobs/{id}`, `/jobs`, `/today` | 0 injected elements, 0 dialogs, payload shown as text, every `href` http(s)/relative/`mailto`. Profile link facts now use only the saved value through `safeHref` (Sprint 02 L3 fixed) |
| Dependencies | `dotnet list src/CareerStudio.Api package --vulnerable --include-transitive` | No vulnerable packages. My throw-away script's own package choice did warn about `System.Security.Cryptography.Pkcs` 9.0.11; the project resolves differently and is clean |
| Outbound | All browser requests | 0 to non-local hosts |

## Onboarding M1 (X-Forwarded-For)
Not affected. No proxy or limiter change here. Note that this review's M1 fix should use a per-user key (like `imports`), not the IP, so it does not depend on onboarding M1.

## Cleanup
- My processes were stopped by PID (web 13804/13865, API 11987/12373) and the PID files removed. Ports 4115 and 5295 are free.
- Database `CareerStudio_Security5` was dropped with `dotnet ef database drop`. Build output `apps/web/.next/security5` was deleted.
- `apps/web/tsconfig.json`: my build's `.next/security5` lines are not in it (0 matches). The file now has `.next-back` lines from another run, which I left alone, as they are not mine.
- I did not touch ports 4100/4101/5280/5281.
