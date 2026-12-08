# Career Studio

A personal resume builder that keeps a profile of your skills. See `docs/` for the requirements
analysis, contracts, decision records and the implementation checklist. AI tailoring is planned (ADR 0008)
and not built yet.

**Status:** Milestone 1 (foundation, resume CRUD, dashboard) and profile slice 1a (skills profile with
role-based suggestions) are complete. Next: LinkedIn import (slice 1b).

## Prerequisites
- .NET SDK 10.0.404+ (pinned in `global.json`). `scripts/dotnet` uses `~/.dotnet` if the SDK is installed there.
- Node.js 20.9+ (developed on 24)
- Docker (SQL Server runs in a container)

## Run locally
```bash
docker compose -f infra/docker-compose.yml up -d sql          # SQL Server on 127.0.0.1:14350
scripts/dotnet run --project src/CareerStudio.Api             # API on http://localhost:5280 (migrates + seeds on start)
cd apps/web && npm install && npm run dev                     # Web on http://127.0.0.1:4100
```
Open http://127.0.0.1:4100/resumes.

The app asks you to **sign in** (ADR 0023). The first account created on a development copy takes over
anything saved before sign-in existed. Email confirmation and password reset (ADR 0025) need a ZeptoMail
token in user-secrets (`ZeptoMail:ApiKey`); without it no email is sent and nothing waits on email. Not yet
ready for the internet: https hosting comes first.

## AI features (optional)
Without a key, resumes are read and positions analysed by built-in rules, and nothing leaves the machine.
To use OpenAI instead, give the API a key **outside the repository** and restart it:
```bash
scripts/dotnet user-secrets set "OpenAI:ApiKey" "sk-..." --project src/CareerStudio.Api   # stored in your user profile, not the repo
scripts/dotnet user-secrets set "OpenAI:Model" "gpt-6.2-astra" --project src/CareerStudio.Api   # optional; this is the default
```
With a key set, the text of an uploaded resume, and job descriptions with your skills (not your name or
client), are sent to OpenAI; the screens say so. Automated tests never use the key. See ADRs 0011 and 0012.

## Tests
```bash
scripts/dotnet test tests/CareerStudio.UnitTests              # domain rules, no I/O
scripts/dotnet test tests/CareerStudio.IntegrationTests       # API against SQL Server (needs the sql container)
cd apps/web
npm test                                                      # web unit tests
npm run typecheck
npx playwright install chromium                               # once
npm run test:e2e                                              # browser tests; starts its own API (5281) + web (4101)
```
Integration tests create and drop a throwaway database; browser tests use `CareerStudio_E2E`.
Neither touches development data.

## Database migrations
```bash
scripts/dotnet tool restore
scripts/dotnet ef migrations add <Name> --project src/CareerStudio.Modules \
  --startup-project src/CareerStudio.Api --output-dir Shared/Persistence/Migrations
```

## Layout
```
apps/web                         Next.js UI
src/CareerStudio.Api             HTTP host: endpoints, auth, middleware
src/CareerStudio.Worker          export worker host (Milestone 3)
src/CareerStudio.Modules         all business code, one folder per module (ADR 0007)
  Resumes/    BusinessObjects/  DataObjects/  Managers/
  Templates/  BusinessObjects/  DataObjects/  Managers/
  Exports/    DataObjects/  ExternalServices/
  Identity/   DataObjects/  Managers/
  Profiles/   BusinessObjects/ (rules, role catalogue + Data/)  DataObjects/  Managers/
  Shared/     errors, ETag, Persistence/ (DbContext, migrations)
tests/                           unit, integration, E2E
infra/docker-compose.yml         local stack
tools/role-catalog               builds the embedded role catalogue from O*NET (ADR 0009, NOTICE.md)
docs/                            analysis, contracts, ADRs, checklist
```

## Known gaps
See "Open issues" in `docs/implementation-checklist.md`.

## Hosting on Azure
`scripts/azure/provision.sh` creates everything in the resource group `careerstudio-rg` (Central India) and
deploys the current code; run it again to deploy a new version. It needs `az login` and Docker, and reads
the OpenAI and ZeptoMail keys from this machine's user-secrets. See ADR 0026.

