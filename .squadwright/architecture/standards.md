# Engineering standards: Career Studio

Written from the code in the Onboard sprint (2026-12-14). Existing project: the code's own conventions win; this file
maps the Squadwright rules onto them. New code follows it; old code moves only when a story touches it.
Changing a rule here is a decision gate.

## 1. Architecture style
- Modular monolith (ADR 0001, 0007): one API deployable, one web deployable, one SQL Server database.
- No new deployables or message bus without an ADR showing the need. The empty `CareerStudio.Worker` is the place
  background work would go if it ever has to leave the API process (see tech-debt.md).

## 2. Folder layout (mapping of the template roles to this repo)

| Template role | Here |
|---|---|
| `app/` composition root | `src/CareerStudio.Api/Program.cs` + `Modules/Shared/ModuleRegistration.cs` |
| `platform/` | `Api/Http` (middleware, problems), `Api/Auth`, `Modules/Shared` (errors, ETag, persistence) |
| `modules/<capability>/domain` | `Modules/<Module>/BusinessObjects` |
| `application` | `Modules/<Module>/Managers` |
| `infrastructure` (own tables) | `Modules/<Module>/DataObjects` (entity + `IEntityTypeConfiguration`) |
| `ports` + `integrations/` | `Modules/<Module>/ExternalServices` (interface + adapter + options in one folder) |
| `api` | `Api/Endpoints/<Area>Endpoints.cs` |
| web features | `apps/web/src/components/<area>/`, `apps/web/src/lib/<area>.ts` |
| tests | `tests/CareerStudio.UnitTests/<Module>/`, `tests/CareerStudio.IntegrationTests/<Feature>Tests.cs`, `apps/web/src/lib/*.test.ts`, `apps/web/e2e/<area>.spec.ts` |

## 3. Dependency rules
- BusinessObjects: no EF, no HttpClient, no DbContext (holds today).
- Endpoints call Managers only; never the DbContext (holds today).
- A module may use another module's BusinessObjects, DataObjects and Managers (ADR 0007), but **writes another
  module's tables only through that module's Manager** (new; broken once, gap G4).
- A module does not use another module's ExternalServices, **except the shared AI port** `Ai.ExternalServices.IAgentModel`
  (recognised here; the code already depends on it from five modules).
- Vendor HTTP is only inside `ExternalServices/` adapters behind an interface (holds).
- Boundary lint: none. Proposal (decision gate): a NetArchTest unit test for the three rules above; no new runtime dependency.

## 4. Global vs individual (what the code already does once)

| Concern | Global, done once | Individual |
|---|---|---|
| Config | Options bound in `ModuleRegistration`; startup fails closed on unsafe auth modes and missing connection string | Each module's `*Options` class and section |
| Errors | `AppException` family (`Shared/Errors.cs`) -> RFC 7807 with `code` and `traceId` (`Program.cs:56-63`, `Api/Http/Problems.cs`) | Module-specific `code` strings |
| Logging | JSON console outside Development, scopes, correlation id; bodies never logged | `ILogger<T>` at business events |
| AuthN/AuthZ | Fallback policy = authenticated; cookie accounts; guests are sessions | `AllowAnonymous` per route; ownership by `UserId` filter in managers; owner-only = 404 |
| Validation | `ValidationFailedException` (422, field -> messages), `ThrowOnBadRequest` | Rules in managers/BusinessObjects (e.g. `ContentValidator`, `ContactRules`) |
| Security | Headers, CORS allowlist (empty), client-header guard, 1 MB body limit, CSP in `next.config.ts` | Larger limit on upload routes; tighter `imports`/`auth` rate limits |
| Concurrency | ETag/If-Match (412/428) for resumes and profile; `RowVersion` on Position; Idempotency-Key on resume create | per entity |
| External calls | `AddHttpClient<>` typed clients; `BoardHttp` retries/backoff/per-host gap | adapter error mapping (`AiUnavailableException` 503) |
| Cost | `AiBudget` daily allowance; JSearch daily/monthly caps; empty key = feature off | per feature limits |
| UI | `AppShell`, themes, `globals.css` variables, `error.tsx`, tabs/columns (ADR 0049) | screens |

## 5. SOLID, applied
Thin endpoint lambdas (one manager call); strategies by adding classes (`IJobSource` x5); small ports
(`IClientResearcher`, `ICodeRunner`); no interfaces for pure rules with one implementation. Keep it so.

## 6. External services
- Port per capability behind an interface; options from configuration only; every integration has a fake in tests
  (`FakeAgentModel`, `FakeJobSearch`, `FakeBoards`, `FakeGmail`, `FakeEmailSender`, `FakeCodeRunner`, ...).
- Local and test runs work with every key blank (feature shows as off). Keep that for every new integration.
- Inbound hooks check a shared secret with constant-time compare (`MailEndpoints.cs:67-75`).
- Email goes out only through `IMailSender`, and only for the one reply a person previewed and pressed Send on (decision of 2026-12-17;
  `ReplySendManager`). Never send on a schedule, in bulk or without that click, and never apply for jobs on a person's behalf. The
  recipient comes from the stored job email, never from a request; the person's own word ("it was sent") is the only way to settle an
  unconfirmed send; the app never deletes a Gmail draft. `Mail:SendEnabled` is off unless a deployment sets it. No scraping restricted platforms.
- A record of sending (`ReplySends`, `ReplySendAudit`) holds no message text, is kept 12 months, and is deleted with the account and with
  "Delete everything kept about my email" (except a blanked 24-hour record the limits need). Details: `sprints/sprint-04b/build-notes-backend.md`.
- Any paid service goes through the $10/month budget and a decision gate.

## 7. Conventions (observed)
- **C# naming:** PascalCase types; managers `<Thing>Manager`; rules `<Thing>Rules`; AI agents `<Thing>Agent`;
  DTOs are records `<Thing>Dto`, inputs `<Verb><Thing>Request`; options `<Thing>Options` with a `Section` const;
  async methods end `Async` and take `CancellationToken ct` last; ids `Guid.CreateVersion7()`; time from injected
  `TimeProvider` (`private DateTime Now => clock.GetUtcNow().UtcDateTime`); string constants in static classes
  (`JobStatuses`, `CandidateStatuses`) instead of enums in the DB.
- **Routes:** `/api/v1/<plural-noun>/{id:guid}/<sub-resource>`, kebab-case (`/job-search`, `/reply-details`);
  actions as POST sub-paths (`/archive`, `/publish`, `/leads/{id}/dismiss`). Lists return `{ items: [...] }`.
- **Database:** EF Core code-first, migrations only add (brief), max lengths on every string except long text;
  unique and composite indexes declared in the configuration class; migration names `Add<Thing>`.
- **Comments:** plain English, written for the owner, explaining *why* and what a person sees ("Someone who is not the
  owner is answered as if there were nothing here."); `/// <summary>` on public types; ADR numbers cited in comments.
- **Web:** components PascalCase `.tsx`, client components; helpers camelCase `.ts` in `lib/` with `*.test.ts` beside;
  all HTTP through `lib/api.ts` (`ApiError`, `NetworkError`); plain CSS classes in `globals.css`; no UI library.
- **Accessibility:** every e2e spec runs axe; ADR 0041 error and empty states on each screen; dialogs via `Dialog.tsx`.
- **Tests:** xUnit, method names are sentences with underscores
  (`A_job_kept_from_a_listing_shows_the_contacts_named_on_it_apart_from_others_at_the_employer`); integration tests
  use `ApiFactory` with a throwaway SQL database; Playwright on its own ports/database with keys blanked.
- **Formatting/lint:** none configured for web (no ESLint) or server (`dotnet format` not run in CI). TypeScript strict typecheck is the gate.
- **Commits:** a plain sentence of what changed, with ADR numbers (e.g. `Job acquisition engine: ... (ADR 0050)`).

## Gap list (code that departs from the above)

| # | Gap | Where | Smallest fix (when a story touches it) |
|---|---|---|---|
| G1 | Endpoint file mixes unrelated areas | `Api/Endpoints/PositionEndpoints.cs:14-108` (job search, job inventory, learning, portfolio, AI usage) | Move each block to `JobSearchEndpoints`, `JobInventoryEndpoints`, `LearningEndpoints`, `PortfolioEndpoints`; routes unchanged |
| G2 | Logic in an endpoint lambda | owner check `PositionEndpoints.cs:53-55`; upload checks repeated `AuthEndpoints.cs:72`, `ProfileEndpoints.cs:45`, `ResumeEndpoints.cs:98`, `PositionEndpoints.cs:181-185` | Owner check into a manager; one `UploadedFile.ReadAsync(IFormFile?)` helper in `Api/Http` |
| G3 | Shared rate-limit policy owned by one feature | `ProfileEndpoints.cs:11`, used by 20+ routes | Move the const to `Api/Http/RateLimits.cs` as `Costly`; same policy name "imports" |
| G4 | Jobs writes Network's tables | `Jobs/Managers/JobInventoryManager.cs:383-411`, reads at `:478` | `NetworkManager.RecordPostingContactsAsync(...)` and a count query; Jobs calls it |
| G5 | Options in the wrong module | `OpenAiOptions` in Profiles, used by `Ai/ExternalServices/OpenAiResponsesModel.cs:6`; `JobInventoryOptions` in `Jobs/ExternalServices/JobBoardReader.cs:45` | Move `OpenAiOptions` to `Ai/ExternalServices` (namespace change only); `JobInventoryOptions` to `Jobs/DataObjects` or Managers |
| G6 | Gmail client used outside Inbox | `Network/Managers/NetworkManager.cs:8,41` | Add `MailManager.CreateDraftAsync(...)`; Network calls the manager |
| G7 | Hosted services, queues and seed data inside a manager file | `JobInventoryManager.cs:495-660` | Move to `Jobs/Managers/JobIngestion.cs` and `Jobs/BusinessObjects/JobBoardSeeds.cs`; no behaviour change |
| G8 | Wall clock instead of `TimeProvider` | `Inbox/ExternalServices/GmailClient.cs:168` | Inject `TimeProvider` |
| G9 | API contract doc out of date | `docs/contracts/api-v1.md` lacks `/network/*`, `/job-inventory/*`, `/positions/{id}/recruiters` | Add the rows when Network is committed |
| G10 | No lint/format gate | `apps/web/package.json` (no ESLint); CI runs no `dotnet format --verify-no-changes` | Add `dotnet format --verify-no-changes` to CI (no dependency); ESLint is a decision gate |
| G11 | Web helpers without unit tests | `apps/web/src/lib/network.ts`, `lib/portfolio.ts` | Add `*.test.ts` with the next story there |
| G12 | One 10,377-line stylesheet | `apps/web/src/app/globals.css` | Split per area into imported files (no visual change) when an area is restyled |
| G13 | Very large components | `ProfileEditor.tsx` 1140, `ResumeEditor.tsx` 862, `JobsList.tsx` 759 lines | Extract tab panels into files when a story changes them |
| G14 | Concurrency not on newer editable records | ETag only on resumes/profile; Network contacts, portfolio saved last-write-wins | Accept for single-person records; revisit if sharing arrives |
