# Architecture as it is (Onboard audit, 2026-12-14)

Read-only audit of the working tree, including the uncommitted Network module (ADR 0051), migration
`20261214184456_AddRecruiterNetwork` and the My jobs panel. Test counts are from `.squadwright/sprints/onboard/context.md`
(not re-run here).

## Stack and versions

| Layer | What | Where |
|---|---|---|
| API | ASP.NET Core minimal APIs, .NET 10 (pinned in `global.json`, run through `scripts/dotnet`) | `src/CareerStudio.Api` |
| Business code | One class library, module folders (ADR 0007) | `src/CareerStudio.Modules` |
| Worker host | Stub: `Host.CreateApplicationBuilder(args).Build().Run()`, no services | `src/CareerStudio.Worker/Program.cs:1-4` |
| Database | SQL Server via EF Core; one `CareerStudioDbContext`, 67 migration files; Express edition at home | `Modules/Shared/Persistence` |
| Web | Next.js 16.4.6, React 19.3.1, TypeScript 7.0.2, plain CSS; runtime deps only `docx-preview`, `jszip` | `apps/web` |
| Tests | xUnit unit (591) + integration (214, real SQL Server); Vitest (344); Playwright + axe (207) | `tests/`, `apps/web/e2e` |
| CI/CD | GitHub Actions; deploy job on a self-hosted Windows runner | `.github/workflows/ci-and-deploy.yml` |

## Modules (`src/CareerStudio.Modules`)

| Module | Responsibility | Main manager(s) | External services |
|---|---|---|---|
| Identity | Accounts, sessions, guests (free try), owner role, email confirm/reset, sign-up by link | `AccountManager` (658 lines) | ZeptoMail (`IEmailSender`) |
| Profiles | Skills profile, resume import (rule-based + AI), role catalogue (O*NET), related skills | `ProfileManager`, `ResumeImportManager` | OpenAI resume extractor; holds `OpenAiOptions` |
| Resumes | Resume content, revisions, validation, ETag concurrency | `ResumeManager` | uses Exports' `IArtifactStore` |
| Templates | Resume designs | `TemplateManager` | none |
| Exports | Word/PDF writing, keeping the uploaded format, page fit, downloads, file storage | `DownloadManager`, `SourceFileManager` | `FileSystemArtifactStore` (volume `/data`) |
| Ai | Agent runner, `IAgentModel` (OpenAI Responses), daily AI allowance, usage log | `AiBudget` | OpenAI |
| Jobs | Positions (saved jobs), analysis, client research, tailoring, replies, interview prep, job search (JSearch), job inventory from employer boards, discovery, scheduler | `PositionManager`, `TailoringManager`, `JobSearchManager`, `JobInventoryManager` (660), `InterviewPrepManager`, `ReplyManager`, `JobResumeManager` | JSearch, Greenhouse/Lever/Ashby/SmartRecruiters/USAJobs, OpenAI web research |
| Network (new, uncommitted) | Recruiter contacts (from postings), saved contacts, outreach drafts, reminders, recruiters per job | `NetworkManager` (545) | none of its own; uses Inbox's `IGmailClient` for drafts |
| Inbox | Gmail connection, job leads from email, forwarded mail intake, morning digest | `MailIntake`, `MailManager`, `MailPrepManager` | Gmail API, ZeptoMail (via Identity) |
| Learning | Lesson progress, AI-written lessons, running learner code | `LearningManager`, `LessonWriterManager`, `CodeRunManager` | Judge0 (`ICodeRunner`) |
| Portfolios | Portfolio content, publish at `/p/{slug}` | `PortfolioManager` | none |
| Shared | `AppException` family, ETag, validation errors, DI (`ModuleRegistration`), DbContext, migrations, data-protection keys | n/a | n/a |

All DI is in one method, `ModuleRegistration.AddCareerStudioCore` (`Shared/ModuleRegistration.cs:23-103`).
Every external key is optional: empty key = feature off, and the page says so (compose comments, `infra/home/docker-compose.yml:46`).

## API surface

- One group `/api/v1` (`Program.cs:158`) built from six endpoint files: Auth, Resume, Profile, Position, Mail, Network.
  `PositionEndpoints.cs` also hosts job search, job inventory, learning, portfolio, AI usage (see structure.md).
- Outside `/api/v1`: `/health/live`, `/health/ready` (DB check) and two secret-guarded hooks `/hooks/mail/inbound`,
  `/hooks/mail/run` (`MailEndpoints.cs:47-65`).
- Fallback authorization policy requires an authenticated user (`Program.cs:93-94`); anonymous routes opt out
  (`/public/portfolios/{slug}`, auth routes, hooks). Guests get a real cookie session (`/auth/guest`, ADR 0028).
- Owner-only features (job inventory, AI usage, lesson writing) answer 404 to everyone else (`JobInventoryManager.cs:34-37`).
- Contract doc: `docs/contracts/api-v1.md` (456 lines); does not yet list `/network/*` or `/job-inventory/*`.

## Request flow

1. Browser -> `https://careerstudio.scoutzo.app` -> Cloudflare -> Cloudflare Tunnel (cloudflared on the home machine)
   -> `127.0.0.1:4100` -> `web` container (Next.js standalone, port 3000).
2. Page routes are thin server components that render a client "Entry" component (e.g. `app/find-jobs/page.tsx` ->
   `FindJobsEntry`). The client loads the session, picks the guest or account view and fetches data through
   `apps/web/src/lib/api.ts` (single client, `ApiError` / `NetworkError`). No server-side data fetching.
3. Next.js rewrites `/api/:path*` and `/hooks/mail/inbound` to `http://api:8080` (`next.config.ts` rewrites; proxy timeout 330 s for AI calls).
4. API pipeline (`Program.cs:144-153`): forwarded headers -> correlation id -> exception handler (RFC 7807 with `code`,
   `traceId`) -> security headers -> CORS (empty allowlist) -> client-header guard -> authN (cookie accounts) -> authZ -> rate limiter.
5. Endpoint lambda -> Manager (scoped, gets `ICurrentUser`, `CareerStudioDbContext`, `TimeProvider`) -> BusinessObjects
   (rules, agents) -> ExternalServices (HTTP clients) -> `SaveChangesAsync`.
6. Rate limits: global 600/min per user or IP; `imports` policy 10/min per user shared by all costly calls (AI, search,
   uploads, code runs); `auth` 10/min per IP (`Program.cs:106-138`).

## Background work (all inside the API process)

| Component | Kind | Behaviour | Evidence |
|---|---|---|---|
| `JobSyncScheduler` | `BackgroundService` + `PeriodicTimer` | Every 10 min, picks enabled boards due (every 6 h) and hands a batch to the ingestion queue | `JobInventoryManager.cs:604-628`; options `JobBoardReader.cs:45-70` |
| `JobIngestionQueue` / `JobIngestionService` | In-memory `Channel` (capacity 1) + worker | One run at a time; reads boards one by one with 400 ms pause; progress counters in memory | `JobInventoryManager.cs:496-546` |
| `EmployerDiscoveryQueue` / `EmployerDiscoveryService` | Same pattern | Checks directory candidates for a supported board | `JobInventoryManager.cs:549-597` |
| `BoardHttp` | Shared HTTP helper | Retries with backoff, one request per host at a time (static `SemaphoreSlim` per host), 90 s timeout | `JobSources.cs:56-120`, `ModuleRegistration.cs:73` |
| Recruiter extraction | Inline in board reading | Contacts published in postings are written to Network tables | `JobInventoryManager.cs:380-413` |
| Mail morning run | HTTP hook | Runs when something POSTs `/hooks/mail/run` with the secret. On Azure a Container Apps job did (`infra/main.bicep:343`); at home nothing calls it and `MAIL_MORNING_RUN` defaults to false | `MailEndpoints.cs:58-64`, `infra/home/docker-compose.yml:63` |
| DB migration | At startup | `Database:MigrateOnStartup=true` in Production | `appsettings.Production.json`, `Program.cs:161-168` |

`JobInventory:Enabled` (default false) only controls whether Find jobs shows inventory jobs; the scheduler runs whenever
`Schedule` is true (default) and boards are enabled.

## External services

| Service | Used for | Port / class | Cost control |
|---|---|---|---|
| OpenAI | Resume reading, job analysis, client research (web search), tailoring, replies, prep, outreach, lessons | `IAgentModel`/`OpenAiResponsesModel`, `OpenAiResumeExtractor`, `OpenAiClientResearcher` | Daily allowance per account (`AiBudget`, ADR 0024), cached proposals, usage log |
| JSearch (RapidAPI) | Job listings search | `IJobSearchProvider`/`JSearchProvider` | 15 searches/account/day, visitor 2/day 10/month, 190/month total, 180 min cache (`JobSearchProvider.cs:42-69`); price not yet entered |
| Employer boards (Greenhouse, Lever, Ashby, SmartRecruiters, USAJobs) | Free job inventory | `IJobSource` x5, `IJobBoardReader` | Free; polite rate (gap per host, retries) |
| ZeptoMail | Account emails, digest | `IEmailSender`/`ZeptoMailSender` | Off without key |
| Gmail API | Read job emails, create drafts (never send) | `IGmailClient`/`GoogleGmailClient`; tokens sealed by `TokenVault` with `Mail__TokenKey` | Off without client id |
| Judge0 | Running learner code | `ICodeRunner`/`Judge0Runner` | Off without key |

## Hosting and deploy (ADR 0043)

```
 Browser
   |  https
 Cloudflare edge --- Cloudflare Tunnel ---+
                                          |  (home Windows laptop, Docker Desktop, compose project careerstudio-home)
                                          v
                              127.0.0.1:4100 -> [web: Next.js standalone :3000]
                                                   | rewrite /api/*, /hooks/mail/inbound
                                                   v
                                              [api: ASP.NET Core :8080] --- volume appdata:/data (files)
                                                |  hosted services: JobSyncScheduler, JobIngestionService, EmployerDiscoveryService
                                                |  outbound HTTPS: OpenAI, JSearch, ZeptoMail, Gmail, Judge0, employer boards
                                                v
                                              [sql: SQL Server 2025 Express, 1536 MB] --- volume sqldata; ./backups bind mount
 GitHub Actions: push -> server tests + web checks (ubuntu)  --main only-->  self-hosted runner on the laptop
   -> scripts/windows/update.ps1: git ff-only to commit -> backup.ps1 -> docker compose up -d --build
```

- Only the web container is published, on loopback (`infra/home/docker-compose.yml:79-81`); API and SQL are not.
- Secrets live in `infra/home/.env` on the server (not read in this audit). `Mail__TokenKey` must never change.
- Daily backup via Windows scheduled task (`docs/hosting-at-home.md:83`) to a folder on the same machine.
- Azure artefacts remain (`infra/main.bicep`, `scripts/azure`, ADR 0026) but are not the live path.

## Data model (main tables, by module)

- Identity: `User` (+ sessions, email links, guest visits), data-protection keys.
- Profiles: `Profile`, `ProfileSkill`. Resumes: `Resume`, `ResumeRevision`, `ResumeSourceFile`. Templates: `Template`.
- Exports: `ExportJob`, `Artifact`. Ai: `AiDailyUse`.
- Jobs: `Position` (RowVersion), `PositionAnalysis`, `PositionTailoring`, interview prep, `JobSearchUse`; inventory:
  `Employer`, `EmployerCandidate`, `InventoryJob` (description `nvarchar(max)`), `IngestionRun`.
- Network: `RecruiterContact` (shared, from postings), `JobContact` (inventory job <-> contact), `SavedContact`,
  `OutreachMessage`, reminders. Inbox: mail connection, leads, digest settings. Learning: `LessonProgress`,
  `GeneratedLesson`, `CodeRun`. Portfolios: `Portfolio`.
- Per-person rows carry `UserId`; managers filter by `ICurrentUser.UserId`. Inventory and recruiter contacts are global.
