# Tech debt and risks (ranked by impact on "improve UX and conversion")

Evidence is from the working tree on 2026-12-14. Fixes are the smallest move; none needs a rewrite. Schema changes
listed are additive (brief: migrations only add). Items marked **Decision** need the owner.

## High

| # | Risk | Evidence | Smallest fix |
|---|---|---|---|
| T1 | **Conversion cannot be measured.** No product events or funnel data anywhere (no analytics code in `apps/web/src` or the API); only AI usage and JSearch use are counted. The sprint goal has no baseline beyond manual runs. | grep for analytics/track/funnel finds nothing outside migrations | **Decision.** First-party, free: one `ProductEvent` table (additive migration), `POST /api/v1/events` (anonymous-allowed, rate-limited, no personal data), a `track()` helper in `lib/api.ts`, and an owner-only funnel count next to the Control Center. ~8 events: visit, guest start, search, open job, resume uploaded, tailoring done, download, sign-up. No third-party tool, no cost. |
| T2 | **Uncommitted product work on a feature branch.** Network module, ADR 0051, migration `20261214184456_AddRecruiterNetwork`, model snapshot and the My jobs panel exist only in the working tree of `tailoring` (31 modified + untracked files). A lost laptop or a stray `git checkout` loses them; a later migration made on `main` would conflict with the snapshot. | `git status` (untracked `src/CareerStudio.Modules/Network/`, migration, `docs/adr/0051-*`) | **Decision.** Commit on the branch when the owner says, before any sprint story adds a migration. |
| T3 | **Browser tests (with axe) do not gate deploys.** CI runs .NET tests, typecheck and Vitest only; the 207 Playwright tests run only by hand. UX work is exactly what they guard. | `.github/workflows/ci-and-deploy.yml:59-77` (web job has no Playwright step) | Add a CI job that starts SQL as a service and runs `npx playwright test` with the blanked keys from `playwright.config.ts`. Uses GitHub minutes (private repo: free allowance; check it covers ~15 min per push) |

## Medium

| # | Risk | Evidence | Smallest fix |
|---|---|---|---|
| T4 | **Background work is single-process and in memory.** Scheduler, ingestion and discovery run as hosted services in the API; queues are `Channel` capacity 1; progress counters live in memory; every deploy restarts them mid-run. Board reading shares CPU, memory and DB with user requests on one laptop. A second API instance would run a second scheduler. | `JobInventoryManager.cs:496-628`; `ModuleRegistration.cs:80-86`; Worker is a stub `Worker/Program.cs:1-4` | Today: keep, and write down "one API instance" in ADR 0050. When it hurts (slow pages during a sync, or a second instance): move the three hosted services to `CareerStudio.Worker` (same `AddCareerStudioCore`, a third compose service) and guard the schedule with a DB lease row. |
| T5 | **Job inventory grows without bound and its search does not scale.** Closed jobs are kept forever (only `IngestionRun` is pruned); descriptions are `nvarchar(max)`. Search runs one `LIKE '%word%'` per title word, each taking up to 5,000 rows, then scores in memory; no index can serve it. SQL Server Express caps the database at 10 GB and uses about 1.4 GB of buffer (compose sets 1536 MB). With up to 3,000 jobs per board and discovery adding boards, both search latency (Find jobs = first-minute task) and the 10 GB cap are real. | `JobInventoryManager.cs:336-338` (closed marked inactive), `:366` (only runs pruned), `:445-479` (search); `JobInventory.cs:207,220`; `infra/home/docker-compose.yml:15-17` | 1) Purge inactive jobs older than 30 days in `ReadBoardAsync` (no schema change). 2) Add a `TitleNormalized` column + index, or a small `InventoryJobWord` table (additive) for word lookups. 3) Measure: log search time and row counts in the Control Center metrics. Full-text search needs the FTS package, not in the stock Express image: a decision for later. |
| T6 | **Shared 10/minute limit on every costly call.** Upload, search, analysis, client research, tailoring, prep, outreach and code runs share one `imports` bucket per user. A new person's first minutes (upload, search a few times, analyse, research, tailor) can hit 429 exactly in the conversion path. | `Program.cs:124-127`; `PositionEndpoints.cs` (16 routes), `NetworkEndpoints.cs:28,40` | Split into `ai` and `search` policies (config values, no schema change), and check the baseline flow against them. Cost is already capped by `AiBudget` and JSearch caps. |
| T7 | **All data is fetched in the browser after load.** Every page is a client "Entry" that loads the session and then data, so first paint is a loading state; the guest home and Find jobs carry the first-minute value. | `app/*/page.tsx` -> `*Entry.tsx`; no server data fetching | Measure first-value time in the baseline first. If slow, prefetch the session and the latest jobs on the server for `/home` and `/find-jobs` only. |
| T8 | **Morning email is not running at home.** The run is started by POST `/hooks/mail/run`; on Azure a scheduled job did it; at home nothing calls it, the API is not reachable from outside, and `MAIL_MORNING_RUN` defaults to false. A re-engagement channel is off. | `MailEndpoints.cs:58-64`; `infra/main.bicep:343`; `infra/home/docker-compose.yml:63`; `next.config.ts` does not forward it | **Decision** whether to turn it on. Smallest: a Windows scheduled task that runs `docker compose exec web` to POST to `http://api:8080/hooks/mail/run` with the header, or an in-process daily timer like `JobSyncScheduler`. |
| T9 | **One laptop, one disk.** Backups go to a folder on the same machine; no uptime alert. Power, disk or ISP loss takes the site and possibly data. | `infra/home/docker-compose.yml:21-22`; `docs/hosting-at-home.md:83` | Copy the nightly backup to an off-machine folder the owner already has (free); add a free uptime check on `/health/ready` via the tunnel (**Decision**: which free service). |
| T10 | **No API contract for the newest endpoints.** `/network/*`, `/job-inventory/*`, `/positions/{id}/recruiters` are not in the contract, so "no breaking changes to `/api/v1`" cannot be checked for them. | `docs/contracts/api-v1.md` | Add rows with T2's commit. |
| T11 | **Styling and big components slow UX change.** One 10,377-line `globals.css`; `ProfileEditor.tsx` 1140, `ResumeEditor.tsx` 862, `JobsList.tsx` 759 lines. Every layout story touches them; regressions in the look (3D hero, themes) are easy. | `apps/web/src/app/globals.css`; component line counts | Split per area as stories touch them (standards G12, G13); keep class names, so no visual change. |

## Low

| # | Risk | Evidence | Smallest fix |
|---|---|---|---|
| T12 | Module boundary leaks (Jobs writes Network tables; Network uses Inbox's Gmail client; OpenAI options in Profiles). Makes Network harder to change alone. | standards.md G4-G6 | Fix with the next story in each area. |
| T13 | `PositionEndpoints.cs` is a grab bag; upload validation copied 4 times. | standards.md G1-G2 | Split when touched. |
| T14 | Solution lists `tests/CareerStudio.E2E`, which is not in git; `dotnet build CareerStudio.slnx` fails on a fresh clone. | `CareerStudio.slnx:8`; CI comment `ci-and-deploy.yml:48-49` | Remove the entry or commit the project. |
| T15 | Azure leftovers: `infra/main.bicep`, `scripts/azure`, ADR 0026 still "accepted"; `docs/hosting-at-home.md:74` still says the name points at Azure. | files listed | Mark ADR 0026 superseded by 0043; delete Azure files when the owner confirms the Azure resources are gone. |
| T16 | AI usage log is a file under `/app/artifacts` in the container, not on the volume: lost at each deploy. Marked temporary and single-user. | `AiUsageLog.cs:14-36` | Set `CAREERSTUDIO_AI_USAGE_FILE=/data/ai-usage.jsonl` in compose, or retire it once `AiDailyUse` covers the need. |
| T17 | No lint/format gate (no ESLint; no `dotnet format` in CI). | `apps/web/package.json`; workflow | `dotnet format --verify-no-changes` in CI; ESLint is a decision. |
| T18 | Board seed list hard-coded in a manager file. | `JobInventoryManager.cs:634-659` | Move to `BusinessObjects` (with T4 or G7). |

## Scale path (what breaks first, in order)

1. **Inventory size / search** (T5): first, as discovery enables more boards.
2. **API process doing background reads** (T4): when syncs make pages slow, move to the Worker.
3. **SQL Express limits** (10 GB, ~1.4 GB buffer, 4 cores): purge (T5) buys a lot; beyond it, Standard edition is paid (decision) or move inventory to its own database.
4. **One machine** (T9): SaaS later needs a second host or a cloud move; the compose files and fail-closed config keep that open.
