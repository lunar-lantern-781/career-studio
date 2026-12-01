# ADR 0001 — Solution structure: modular monolith

Status: accepted · 2026-11-30 · **backend project layout superseded by ADR 0007** (module folders in one project). The stack, hosts, test projects and tooling choices below still apply.

## Context
The spec (p.8) prescribes Next.js + TypeScript, ASP.NET Core on .NET 10, EF Core and SQL Server,
as a modular monolith with explicit service interfaces and a separate worker.

## Decision
```
apps/web                         Next.js (App Router) UI
src/CareerStudio.Domain          Resume content/design model, normalisation, validation — no dependencies
src/CareerStudio.Application     Use cases (resume, template, export services), ports, DTOs
src/CareerStudio.Infrastructure  EF Core + SQL Server, file artifact store, DOCX/PDF rendering
src/CareerStudio.Api             HTTP endpoints, auth, problem details, rate limiting
src/CareerStudio.Worker          Hosted service that drains the export queue
tests/CareerStudio.UnitTests     Domain + renderer tests (no I/O)
tests/CareerStudio.IntegrationTests  API tests against a real SQL Server
tests/CareerStudio.E2E           Export fixture tests against the running stack (real renderer)
apps/web/e2e                     Playwright browser tests (incl. axe accessibility checks)
infra/docker-compose.yml         sql, worker (+ api, web under the `full` profile)
docs/adr, docs/contracts         Decisions and contracts
```
Dependency direction: `Api`/`Worker` → `Infrastructure` → `Application` → `Domain`.

- The Application layer uses EF Core's `DbContext` abstraction directly through `ICareerStudioDb`
  (DbSets + `SaveChangesAsync`) instead of hand-written repositories. It references only the
  provider-neutral `Microsoft.EntityFrameworkCore` package; SQL Server specifics stay in Infrastructure.
  Reason: repositories over EF add a layer without adding testability here — integration tests run
  against real SQL Server anyway.
- Minimal APIs (no MVC controllers); application errors are typed exceptions mapped to RFC 7807 in one place.
- Central package management (`Directory.Packages.props`) pins every NuGet version; `global.json` pins the SDK.

## Consequences
One deployable API + one worker. Future modules (profile, AI) add Application services and
Infrastructure adapters without changing the layering.
