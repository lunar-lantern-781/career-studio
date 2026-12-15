# Onboard sprint: shared context for every agent

Read this first. Then `.squadwright/brief.md`. Mode: **existing**. The code's conventions win: follow its structure,
naming, libraries and styling; recommend incremental change, never a rewrite.

## The project
- API: ASP.NET Core minimal APIs, .NET 10, EF Core + SQL Server. `src/CareerStudio.Api` (endpoints in `Endpoints/`),
  `src/CareerStudio.Modules` (modules: Ai, Exports, Identity, Inbox, Jobs, Learning, Network, Portfolios, Profiles,
  Resumes, Shared, Templates; each has BusinessObjects / DataObjects / Managers / ExternalServices).
  Run .NET through `scripts/dotnet` (not a global `dotnet`).
- Web: Next.js 16 App Router, React 19, TypeScript, plain CSS in `apps/web/src/app/globals.css`. Components in
  `apps/web/src/components`, helpers in `apps/web/src/lib`.
- Decisions so far: `docs/adr/0001…0051` (51 records). Read only the ones your task needs.
- The working tree has **uncommitted work** (the Network module, ADR 0051, and the My jobs panel). It is part of
  the product: audit it as it is on disk. Compare with git (`git diff`, `git status`) only to tell what is new.

## Step 0 results (run by the Senior Architect on 2026-12-14, all on this Mac)
- Install: dependencies installed; nothing to change in lockfiles.
- Server tests: 591 unit (`tests/CareerStudio.UnitTests`) and 214 integration (`tests/CareerStudio.IntegrationTests`), all pass.
- Web: 344 Vitest unit tests pass (116 skipped); TypeScript `node node_modules/typescript/bin/tsc --noEmit` clean.
- Browser: 207 Playwright tests (with axe accessibility checks) pass after two test-only fixes today.
- The owner's own app is running: web http://localhost:4100, API http://localhost:5280, SQL Server container
  `careerstudio-sql-1` on port 14350, database `CareerStudio`. **Do not stop or restart these, and do not use that database.**
- How tests start their own copy: `apps/web/playwright.config.ts` starts the API on 5281 and the web app on 4101 against
  database `CareerStudio_E2E`, with every external key blanked (OpenAI, JobSearch, CodeRunner, ZeptoMail, Gmail, Mail)
  and `JobInventory__Enabled=false`. `apps/web/e2e/auth.setup.ts` signs in the shared test account. Copy that pattern.

## If you run the app
- Use **your own ports and your own database** (given in your brief). Start the API with the same blanked keys as
  `playwright.config.ts`, so no real AI call, email or paid search is ever made.
- Write the PIDs you start to `.squadwright/tmp/pids/<your-role>.txt` and **stop only those PIDs** when done.
- Never touch other projects: containers `scoutzo-sql`, `marketplace-sql`; ports 1433, 14333, 3000, 3100, 5000, 5080, 5180.

## Rules that bind everyone
- **Read only.** In this sprint nobody edits project files. Write only inside `.squadwright/` (your files are named in your brief).
- No commits, pushes or deploys. No paid services. No real keys: never read, print or copy secrets
  (`dotnet user-secrets`, `.env` files, Key Vault). Use fictional data only (Avery Example, Contoso, Fabrikam, example.com/.test).
- Do not send any user or project data to outside services. Do not sign in to the live site; it is not part of this audit.
- New dependencies, schema changes or paid items you would recommend go in your report as proposals, not changes.
- Keep reports plain and specific: file paths with line numbers, what is wrong, why it matters, the smallest fix.

## Standing product rules (from the owner)
- New sections go in a tab or a column, never stacked at the bottom of a long page.
- The theme and look may change (owner, 2026-12-14); every feature and behaviour must keep working.
- Never apply for jobs or send email on a person's behalf (drafts only). No scraping restricted platforms.
- Budget: $10 a month in total for job sources (recruiter data within it); nothing paid without approval.
