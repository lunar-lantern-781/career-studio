# Sprint 02 code review: full profile, trust and copy pack, CSS layers

- Scope: the working tree compared with `0599522`. HEAD `ef7070f` has the same tree, and nothing is committed yet.
- Reviewer ran:
  - `tsc --noEmit`: exit 0.
  - Vitest: 25 files passed, 1 skipped; 380 tests passed, 116 skipped.
  - `scripts/dotnet test tests/CareerStudio.UnitTests`: 635 passed, 0 failed.
- Not run (per brief): Playwright, integration tests (they use the shared database), servers.
- Check guard (`check_guard.py 0599522`):
  ```
  apps/web/playwright.profile.config.ts:-  new untracked test/lint config: review its rules
  apps/web/playwright.trust.config.ts:-  new untracked test/lint config: review its rules
  ```
  I reviewed both configs below (M4, m6). Neither switches off a security limit. Both reuse the base config's blanked secrets and raised rate limits.

## Summary
| Severity | Count |
|---|---|
| Blocker | 0 |
| Major | 4 |
| Minor | 11 |
| Nit | 5 |

**Verdict: Ship after the Majors are fixed.** M1 to M3 can lose a person's data in the profile, which is now the master record. M4 makes the extra Playwright config unsafe to run beside another run, which is the reason that config exists.

What is solid:
- The ETag is checked and also enforced by `IsRowVersion` in the UPDATE, and the orphan clean-up runs in the same transaction.
- IDOR: every lookup is `(Id, ProfileId)`. Skills are resolved by name inside the caller's own profile. `experienceId` and `replaceId` are checked, and there is an integration test.
- The migration only adds: 4 nullable columns and 6 new tables. No data is moved, `Down` drops them, and the cascade layout is legal.
- The years maths (`SkillYears`) is correct. It merges overlapping or touching ranges, counts both end months, counts ongoing work to today and never counts an undated use. It is covered by 7 unit tests.
- `WebAddresses` is sound. It refuses other schemes and user-info, and matches the host exactly or as a subdomain.
- Account delete and guest clean-up remove the join rows first.

## Findings

| # | Sev | Area | File:line | Problem | Concrete failure | Fix |
|---|---|---|---|---|---|---|
| M1 | Major | backend | `Profiles/Managers/ProfileImportRecordsManager.cs:60-71` → `ProfileRecordsManager.cs:145-148`, `240-252` | An import item with `replaceId` goes through `StageExperienceAsync`/`StageProjectAsync`, which **replace** the record's skill links with the imported ones. Every link the person added by hand is removed and added to `pruned`. Any of those skills with source `experience`/`project` and no other use is then **deleted**. The same call also writes `null` over Client, Location and Role when the resume lacks them. ADR 0054 §5 and the class comment say "applying never deletes". The integration test (`ProfileRecordsTests.cs:280-322`) checks only the record count. | 1. A person ties "Kafka" and "Terraform" to their Contoso job. 2. They run "Fill from my resume"; the resume's version of that job names only Kafka. 3. The job is marked "changed" and applied. Result: the Terraform link is gone, Terraform is deleted from Skills, and the job's typed Location becomes empty. | When `replaceId` is set: **union** the existing links with the imported ones and never add to `pruned`; keep existing values where the import has `null` (`clean.Location ?? existing.Location`, and so on). Add an integration test that a replace keeps manual links, keeps the skill, and keeps non-null fields. |
| M2 | Major | profile UI | `apps/web/src/lib/profileRecords.ts:477`, `484`; `components/profile/FillFromResume.tsx:101-103` | `defaultChecked` ticks **changed** items, and `buildApply` sends them as `replaceId`. The review shows only the imported version: no side by side and no list of fields that will change. profile-v2 §4 proposed `changed` unticked with a side-by-side view. The owner decision says "shows new and changed by default", which is about showing them, not ticking them. | The profile is now the master. The person edits their job's bullets in the profile, then presses "Fill from my resume" to pick up a new certification. The job is "changed" and ticked by default, and "Add to my profile" puts the older resume bullets over the edited ones without showing them first. | Leave `changed` unticked by default (`r.status === "new"`). Under each changed row, list the fields that would change, as "Now: … / From resume: …". Until that exists, label the row "Replaces your saved version". |
| M3 | Major | profile UI | `lib/profileRecords.ts:419-427` (`mergeRecordChange`); `lib/profile.ts:343-347` | When a record write returns while the About/Skills draft has unsaved changes, `mergeRecordChange` keeps `...draft`, which includes the **old `links`**. Save profile always sends links, and an empty value means "unset". | 1. The person types a new current title (the draft is now dirty). 2. On the Resume tab, Fill from my resume adds their LinkedIn and GitHub. 3. They press Save profile. The PUT sends the old, empty links, and both links are erased without any message. The upload flow (`ResumeImportCard`, which applies records first) does the same when the form was dirty. | In `mergeRecordChange`, take `links` from `server` unless the person edited links in the draft: compare the draft's links with the saved snapshot field by field. Add a Vitest case for "dirty draft plus record change keeps the server links", and an e2e step. |
| M4 | Major | tests | `apps/web/playwright.profile.config.ts:31-35`; `e2e/fixtures.ts:41` | The profile config has no `outputDir`, so it shares `test-results/` with the standard run. Playwright empties `outputDir` when a run starts. The worker storage state is written to `outputDir/.auth-worker-<n>.json`, and cookies are not separated by port (all runs use `127.0.0.1`). | The profile config runs while the standard suite runs, which is its purpose. It deletes the other run's traces and `.auth-worker-0.json`. Each run then sends a `cs_session` cookie from the other API and database, so tests fail as signed-out or 401 for reasons unrelated to the code. | Set `outputDir: "./test-results-profile"`, as the trust config already does. Better still, put the derived settings in one helper (m6) that always sets `outputDir` from the port. |
| m1 | Minor | backend | `ProfileRecordsManager.cs:267-268` | `NextPositionAsync` reads `MAX(Position)` from the database, not from rows added but not yet saved. Every new row in one apply gets the **same** Position, and `ToResultAsync` orders only by Position. | Import 5 jobs at once: all get Position N, and their order in the DTO can change between reads. The reorder endpoint and any "my order" view become unpredictable. | Count `set.Local` rows added for the profile, or keep a running counter per apply. Add `ThenBy(x => x.CreatedAt).ThenBy(x => x.Id)` as a tie-break. |
| m2 | Minor | backend | `Profiles/BusinessObjects/ProfileImportRecords.cs` `Mark` (experience, projects, education, certifications) | Matching is `FirstOrDefault` against existing rows. Two imported items can match the same existing record, so both get the same `ExistingId`. | A resume with two roles at the same employer with the same title (a promotion back, say) and no start month marks both "changed" against one record. Applying both overwrites it twice, and the second role is lost. | Let each existing record be claimed at most once, by best match: prefer an exact start month. Items left over become "new". |
| m3 | Minor | backend | `Profiles/Managers/ProfileManager.cs` `ToResultAsync` (years block) | The years are worked out per skill with `expLinks.Any(...)` and `projLinks.Any(...)` nested over every record. At the caps (200 skills, 60 jobs and 60 projects, up to 2,400 links each) that is about 58M comparisons, on every GET and every write's response. | A large profile makes each save and each read noticeably slow, and the cost grows with the square of the profile's size. Not measured. | Build `ILookup<Guid, Guid>` skill→experience and skill→project once, then compute in O(links). |
| m4 | Minor | backend and UI | `ProfileRecordsManager.cs:240-246`; `lib/profileRecords.ts:372` | A skill first named on a job keeps source `experience` even after the person edits its level, years or top strength on Skills. It is still deleted when its last job goes. "Add back" restores it, but only if the person notices. Needs check: with the upload flow the records are applied before the form merge, so a skill that also appears in the resume's own skills list may keep source `experience`. | Someone marks "Kafka" Expert with 6 years and makes it a top strength, then deletes an old job. Kafka is gone from the profile, and the analysis and prep agents no longer see it. | In `PUT /profile`, when level, years or top strength of an `experience`/`project` skill changes, store it as `manual`. In the upload flow, apply the form's skills before the records, or set the source to `resume` when the resume's skills list names it. |
| m5 | Minor | CSS | `apps/web/src/styles/d-profile.css:469-480` | Three rules sit **outside** `@layer screens`: `.skill-labels > .skill-label:has(.skill-used)`, `.prof-status`, `.prof-add-client`. Unlayered rules beat every layer, whatever the specificity. This breaks dev 2's own rule: "wrap every new CSS file". | `.prof-add-client { min-height: 32px }` wins over any layered phone rule that sets 44px on `.link-btn`, so "+ Add client" can fall below the 44px target on a phone (needs check). Future changes to the shared `.skill-label` silently lose to this block. | Move the three rules inside the `@layer screens { … }` block. Add a check to `css-diff.mjs`, or a small lint, that every `d-*.css` file has exactly one top-level block. |
| m6 | Minor | tests | `playwright.trust.config.ts`, `playwright.profile.config.ts` | Both copy the base `webServer` **by index** (`i === 0` is the API) and repeat the web command by hand. Both API servers run `dotnet run --project …` against the same `bin/obj` as the standard run. | If the base config gains a server, changes order or changes its build command, the derived configs drift without any error. Two `dotnet run` builds at once can collide on locked files in `obj/` (needs check). | Export `e2eConfig({ web, api, db, dist, env })` from `playwright.config.ts` and build all three from it, with `outputDir`, storage path and `Storage__RootPath` keyed by port. Pass `--no-build` (or a separate `-p:BaseIntermediateOutputPath`) after one shared build. |
| m7 | Minor | tooling | `.squadwright/design/tools/css-diff.mjs:27` | Imports `playwright-core/lib/utilsBundle`, an internal path that is not public API. The tool registers and seeds an account at whatever `--base` it is given. | A Playwright upgrade breaks the proof tool. Pointing it at the live site creates `css.diff@example.test` there with seeded data. | Use `pngjs` if it is already installed (otherwise keep it, with a version check). Refuse any `--base` whose host is not `127.0.0.1` or `localhost`. |
| m8 | Minor | backend | `ProfileImportRecords.cs` `FromResume` (projects) | Base-resume projects always get `Current: false`, kind `personal`. A project with a start date and no end counts as **one month** in years. | A side project "2021-03 to present" in the resume adds 1 month of Rust instead of years, and the Skills tab shows "1 month from your projects (you said 4)". | Map the resume's current or "present" field, if the content model has one (needs check). Otherwise treat start-with-no-end as undated for years, not as one month. |
| m9 | Minor | backend | `ProfileImportRecords.cs` `Mark` (skills subset), `ProfileRecordsManager.ResolveSkills` | The `same`/`changed` check compares scanned skill names with `Norm`, while stored skills carry the canonical display name (`RelatedSkills.Display`, for example "Kafka" → "Apache Kafka"). Needs check whether the scanner returns canonical names. | If it does not, every re-import marks unchanged jobs "changed". Combined with M2's default ticks, that makes M1 happen on every fill. | Compare `related.Canonical(name)` on both sides. |
| m10 | Minor | tests | `e2e/profile.spec.ts` (`viewSkills` checks) | Exact row texts (`"SparkIntermediate"`) became prefix regexes (`/^SparkIntermediate/`). The reason is valid (rows now show years and "used in"), but the checks no longer fail on wrong text after the level. | A wrong years or "used in" text on these rows would pass. | Assert the full text in one representative row, for example `/^PythonExpert · 8 yrs as you entered$/`. Or confirm `profile-records.spec` asserts the years text exactly. |
| m11 | Minor | backend | `ProfileRecordRules.cs` `Bullets`: `errors.Add($"bullets[{clean.Count}]"…)` | The error path uses the index in the cleaned list, not the index sent. | Send `["", "<1001 chars>"]` and the 422 names `bullets[0]`, so the UI highlights the wrong point. | Use the original loop index. |
| n1 | Nit | UI | `lib/profileRecords.ts:381-385` | `formatMonths` rounds down: 23 months shows "1 yr", next to "(you said 2)". | It looks like a contradiction. | Show one decimal under 5 years ("1.9 yrs"), or round to the nearest year. |
| n2 | Nit | backend | `ProfileRecordRules.Range` | The future-month check uses the UTC month. | On the 1st of a month, someone east of UTC cannot enter "this month" as a start for a few hours. | Allow `today + 1 month`. |
| n3 | Nit | backend | `Shared/WebAddresses.cs` | IP hosts pass (`http://127.0.0.1/x`, because it has a dot). This is harmless today: links are only shown, never fetched by the server. | None now. It matters only if a link is ever fetched by the server (link preview). | Leave a comment saying the server must never fetch these links. |
| n4 | Nit | tests | `e2e/profile.spec.ts` first test | The End-key check on the profile tab strip was replaced by Home plus click. `Tabs.test.ts` still covers End. | None. | None. |
| n5 | Nit | copy | `FillFromResume.tsx:240` | "nothing is deleted or changed until you confirm" is true. After M1/M2 are fixed, "your saved entries are kept; changed ones are replaced only if you tick them" says more. | None. | Optional copy change. |

## Copy against code (trust pack)
I spot-checked these against the code, and all match:
- The privacy page's AI section (resume reading sends the full text; job analysis does not send the person's own name or company).
- Daily limits reset at midnight UTC (`AiBudget.Today` and the month start in `NetworkManager` are UTC).
- The allowances `limit` fields are additive.
- The legal routes call `notFound()` when the switch is off (`LegalPage.tsx:8`), and the footer returns null.
- `CLAIM` carries "unless you confirm it".
- No claim was found that the code contradicts, apart from ADR 0054's "applying never deletes" (M1).

## Data integrity checklist
| Check | Result |
|---|---|
| ETag race: a stale tab after a section write | Safe: 412, and `IsRowVersion` is in the UPDATE |
| Section write followed by a stale whole-profile save | Safe at the server. In the browser, links are lost (M3) |
| Never deletes (import) | **Fails** for skill links and for skills that came from jobs (M1) |
| Skill removed when its last use is deleted | Works as decided. The UI warns and offers "Add back". m4 for edited skills |
| Years maths | Correct and unit-tested. Mapping gaps in m8 |
| IDOR | Safe, with an integration test |
| Migration on existing data | Safe: additive. Existing profiles read with empty lists (tested) |
| Account and guest delete | Join rows are deleted first. Tested on the integration DB (not run by me) |
| Playwright configs vs standard | Secrets and limits as in the standard config. Shared output and auth files (M4); copied by index (m6) |
