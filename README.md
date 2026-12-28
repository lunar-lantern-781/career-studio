# Career Studio

**Live at [careerstudio.scoutzo.app](https://careerstudio.scoutzo.app)** — a job-search workspace for US job seekers, built and run by Chandrasekhar Peddineni, a senior software engineer with 8+ years in .NET full-stack development.

The core idea is honest resume tailoring: Career Studio tailors your resume to a specific job, shows every change it made, and never adds anything your resume doesn't already say. Skills suggested from a job description are gated behind a Yes/No truth confirmation before they can appear on your resume. The first tailored resumes are free, with no account needed.

## What it does

- **Resume tailoring per job** — changes shown side by side, nothing fabricated
- **Skills profile** — role-based skill suggestions built from a role catalogue derived from O*NET
- **Job analysis** — a job description is analysed against your skills profile; built-in rules run locally, with optional OpenAI analysis when a key is set
- **Interview prep, lessons and network** alongside the resume tools

## Skills demonstrated

- **Backend:** ASP.NET Core on .NET 10, modular architecture (ADR 0007), Entity Framework Core with SQL Server, background worker host for exports
- **Frontend:** Next.js web app (`apps/web`)
- **Auth & email:** account sign-in, email confirmation and password reset (ADRs 0023, 0025)
- **Testing:** unit tests (no I/O), integration tests against SQL Server, Playwright end-to-end tests, web unit tests and typechecking
- **DevOps:** Docker for the local stack, GitHub Actions workflows, Azure hosting via a repeatable provisioning script (ADR 0026)
- **Process:** requirements analysis, contracts and architecture decision records in `docs/`

## Status

Live and in active development. Foundation, resume CRUD, dashboard, skills profile and AI-assisted tailoring are in production; see `docs/implementation-checklist.md` for what's next.

## Prerequisites
- .NET SDK 10.0.404+ (pinned in `global.json`). `scripts/dotnet` uses `~/.dotnet` if the SDK is installed there.
- Node.js 20.9+ (developed on 24)
- Docker (SQL Server runs in a container)

## Run locally
```bash
docker compose -f infra/docker-compose.yml up -d sql     # SQL Server on 127.0.0.1:14350
scripts/dotnet run --project src/CareerStudio.Api        # API on http://localhost:5280 (migrates + seeds on start)
cd apps/web && npm install && npm run dev                # Web on http://127.0.0.1:4100
```
Open http://127.0.0.1:4100/resumes.

The app asks you to **sign in** (ADR 0023). The first account created on a development copy
takes over anything saved before sign-in existed. Email confirmation and password reset
(ADR 0025) need a ZeptoMail token in user-secrets (`ZeptoMail:ApiKey`); without it no
email is sent and nothing waits on email.

## AI features (optional)
Without a key, resumes are read and positions analysed by built-in rules, and nothing
leaves the machine. To use OpenAI, set the key in user-secrets — stored outside the
repository — and restart it (ADR 0008):

```bash
scripts/dotnet user-secrets set "OpenAI:ApiKey" "sk-..." --project src/CareerStudio.Api   # stored in your user profile, not the repo
scripts/dotnet user-secrets set "OpenAI:Model" "gpt-6.2-astra" --project src/CareerStudio.Api   # optional; this is the default
```

With a key set, the text of an uploaded resume, and job descriptions with your skills
(not your name or contact details), are sent to OpenAI; the screens say so. Automated
tests never use the key. See ADRs 0011 and 0012.

## Tests
```bash
scripts/dotnet test tests/CareerStudio.UnitTests            # domain rules, no I/O
scripts/dotnet test tests/CareerStudio.IntegrationTests     # API against SQL Server (ADR 0012)
cd apps/web
npm test                                                    # web unit tests
npm run typecheck
npx playwright install chromium                             # first time only
npm run test:e2e                                            # browser tests (ADR 0015)
```

Integration tests create and drop a throwaway database; browser tests use `CareerStudio_E2E`.
Neither touches development data.

## Database migrations
```bash
scripts/dotnet ef migrations add <Name> \
  --project src/CareerStudio.Modules/<Module> \
  --startup-project src/CareerStudio.Api
```

## Layout
```
apps/web                            Next.js UI
src/CareerStudio.Api                HTTP host: endpoints, auth, middleware
src/CareerStudio.Worker             background host: export PDFs
src/CareerStudio.Modules/           feature modules, one project each
  Identity/  Skills/  Resumes/  Jobs/
    Resumes/    BusinessObjects/  DataObjects/  Managers/  Exports/
src/CareerStudio.SharedKernel       Result, Error, ids, clock
tests/                              unit + integration
```

Modules are separate projects so boundaries hold at compile time (ADR 0007).

## Known gaps
See "Open issues" in `docs/implementation-checklist.md`.

## Hosting on Azure
`scripts/azure/provision.sh` creates everything in the resource group `careerstudio-rg`
(Central India) and deploys the current code; run it again to deploy a new version. It
needs `az login` and Docker, and reads the OpenAI and ZeptoMail keys from this machine's
user-secrets. See ADR 0026.
