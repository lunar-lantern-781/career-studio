# Structure as it is

## Repository

```
CareerStudio.slnx            solution: Api, Modules, Worker, UnitTests, IntegrationTests, E2E (E2E not in git)
Directory.Build.props        shared build settings; Directory.Packages.props = central package versions
global.json, scripts/dotnet  pinned .NET 10 SDK; always run .NET through scripts/dotnet
src/
  CareerStudio.Api/          host: Program.cs (pipeline, auth, rate limits), Endpoints/, Auth/, Http/, Dockerfile
  CareerStudio.Modules/      all business code, one folder per module (below)
  CareerStudio.Worker/       stub host, unused
apps/web/                    Next.js app (below)
tests/
  CareerStudio.UnitTests/<Module>/...      pure tests per module
  CareerStudio.IntegrationTests/*Tests.cs  one file per feature, WebApplicationFactory (ApiFactory.cs) + throwaway SQL DB
infra/home/docker-compose.yml   live hosting; infra/docker-compose.yml (dev SQL); infra/main.bicep (old Azure)
scripts/windows/             start.ps1, update.ps1 (deploy), backup.ps1; scripts/azure (old)
docs/adr/0001-0051           decisions; docs/contracts/api-v1.md; docs/hosting-at-home.md; docs/operations.md
.github/workflows/ci-and-deploy.yml
```

## Server module layout (ADR 0007)

```
src/CareerStudio.Modules/<Module>/
  BusinessObjects/   rules, agents, pure logic (e.g. TailoringRules, TailoringAgent, ContactRules)
  DataObjects/       EF entities + IEntityTypeConfiguration next to them, DTO records (*Dto, *Request)
  Managers/          use cases: load, apply rules, save; owner/user scoping; the only thing endpoints call
  ExternalServices/  HTTP clients behind interfaces (I*Provider, I*Client, I*Source) + their options
Shared/              Errors.cs, ETag.cs, ValidationErrors.cs, ModuleRegistration.cs, Persistence/ (DbContext, Migrations/)
```

Modules: Ai, Exports, Identity, Inbox, Jobs, Learning, Network, Portfolios, Profiles, Resumes, Templates (+ Shared).
Network, Portfolios, Resumes, Templates have no `ExternalServices/` (nothing outside the process of their own).

Endpoints: `src/CareerStudio.Api/Endpoints/<Area>Endpoints.cs`, each a static `Map<Area>Endpoints(this RouteGroupBuilder)`
chained in `Program.cs:158`. Lambdas take the request DTO, the manager and a `CancellationToken`, and return `Results.*`.

## Dependency rules (as written in ADR 0007) and how they hold

| Rule | Holds? | Evidence |
|---|---|---|
| API calls Managers only; no DbContext in endpoints | Yes | no `db.Set`/DbContext in `Api/Endpoints`, `Api/Auth` |
| BusinessObjects have no DB or HTTP access | Yes | no EF/HttpClient/DbContext in any `*/BusinessObjects/*.cs` |
| A module does not reach into another module's `ExternalServices` | **No** (see below) | 23 files |
| Api and Worker are thin hosts | Partly | API is thin; Worker is empty and background work runs in the API |
| Each module keeps table mapping next to its data objects | Yes | `CareerStudioDbContext.cs:27-28` applies all configurations |

Cross-module `ExternalServices` use found:
- `Ai.ExternalServices` (`IAgentModel`) from Jobs, Inbox, Learning, Network (16 files). This is de facto a shared AI port;
  the rule is wrong for it rather than the code. Treat `Ai.ExternalServices.IAgentModel` as an allowed shared port.
- `Profiles.ExternalServices.OpenAiOptions` used by `Ai/ExternalServices/OpenAiResponsesModel.cs:6` and
  `Jobs/ExternalServices/OpenAiClientResearcher.cs`: options live in the wrong module.
- `Inbox.ExternalServices.IGmailClient` injected into `Network/Managers/NetworkManager.cs:8,41` (Gmail drafts).
- `Identity.ExternalServices.IEmailSender` used by Inbox (`MailDigest.cs`, `MailIntake.cs`, `MailManager.cs`).
- `Exports.ExternalServices.IArtifactStore` used by `Resumes/Managers/ResumeManager.cs:3`.

Cross-module table writes: `Jobs/Managers/JobInventoryManager.cs:383-411` creates `Network.DataObjects.RecruiterContact`
and `JobContact` rows directly; `JobInventoryManager.cs:478` reads `JobContact`. Managers in Identity, Inbox and Network
also use `Jobs.DataObjects` (allowed by ADR 0007: other modules' DataObjects and Managers may be used).

Other placement drift:
- Hosted services, queues and seed data live inside a manager file: `JobInventoryManager.cs:495-660`.
- `JobInventoryOptions` sits in `Jobs/ExternalServices/JobBoardReader.cs:45` though it configures the manager and scheduler.
- `PositionEndpoints.cs` maps job search, job inventory, learning, portfolio and AI usage (`:14-108`) besides positions.
- The shared `imports` rate-limit policy is owned by `ProfileEndpoints.ImportRateLimitPolicy` (`ProfileEndpoints.cs:11`).

## Web app (`apps/web`)

```
src/app/<route>/page.tsx     thin server component: metadata + one client "Entry"/page component
                             routes: home, find-jobs, jobs/[id], resumes/[id], resumes/new, profile, interview-prep,
                             job-emails, network, learn/[course], learn/studio, portfolio, p/[slug], settings,
                             signin, signup, complete-signup, verify-email, forgot-password, reset-password
src/app/globals.css          all styling, 10,377 lines, plain CSS with theme variables
src/app/error.tsx, global-error.tsx, not-found.tsx
src/components/*.tsx         PascalCase client components (58 at top level) + network/, learn/, portfolio/
src/lib/*.ts                 api.ts (only HTTP client), types and pure helpers per area (jobs, profile, mail, network...)
src/lib/*.test.ts            Vitest, next to the helper it tests; lib/editor, lib/learn for larger areas
e2e/*.spec.ts                Playwright per area, auth.setup.ts, helpers.ts, a11y-audit.spec.ts (axe)
playwright.config.ts         starts API :5281 + web :4101 on DB CareerStudio_E2E with external keys blanked
```

Rules the web code follows: components never call `fetch` directly (all through `lib/api.ts`); logic that can be
tested without a browser goes in `lib/` with a co-located test; new page sections go in tabs or columns (ADR 0049).
Missing `lib/network.test.ts` and `lib/portfolio.test.ts` (no unit tests for those helpers).

## Config and secrets

- `appsettings.json` defaults; `appsettings.Production.json` sets Accounts auth, forwarded headers, DB-stored
  data-protection keys, migrate on startup. Home overrides by environment variables in `infra/home/docker-compose.yml`
  from `infra/home/.env` (`SA_PASSWORD`, `MAIL_TOKEN_KEY`, `PUBLIC_URL` required; all API keys optional).
- Development uses `dotnet user-secrets` (not read). Tests blank all keys (`playwright.config.ts`, `ApiFactory.cs`).
- Fail-closed checks at startup: unknown `Auth:Mode`, single-user mode outside Development, `FirstAccountTakesLocalData`
  outside Development (`Program.cs:66-91`), missing connection string (`ModuleRegistration.cs:29-30`).
