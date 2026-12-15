# Brief: Career Studio

- Mode: existing
- Date: 2026-12-14

## Detection (existing projects)
ASP.NET Core (.NET 10) minimal API + EF Core + SQL Server (`src/`), Next.js 16 / React 19 web app (`apps/web`).
About 500 source files (253 C#, 245 TypeScript/TSX), 49 commits from 2026-11-30 to 2026-12-14, 51 ADRs in `docs/adr`.
Tests: xUnit unit and integration (`tests/`), Vitest and Playwright with axe (`apps/web`). CI and deploy: GitHub Actions
(`.github/workflows/ci-and-deploy.yml`): tests on every push; merge to `main` deploys to the home server (self-hosted runner).
Live at https://careerstudio.scoutzo.app.

## Product
- What it is and who it is for: a career workspace for job seekers: find jobs (employers' own boards and a listings
  service), tailor a resume to each job, prepare for interviews, reach recruiters (Network), learn, and publish a portfolio.
- Main job in the user's first minute: find a relevant job and get a resume tailored to it.
- State today (existing projects): live, MVP features in place and growing fast; many recent changes to layout
  (tabs and side by side instead of long pages); Network module and the My jobs panel are built but not yet committed.
- Goal now (existing projects): improve UX and conversion.

## Constraints
- Must not change: the stack (ASP.NET Core .NET 10 + SQL Server API, Next.js 16 / React 19 web app); hosting and deploy
  (home laptop via Docker Compose, self-hosted runner, merge to `main` deploys); data and APIs (existing database and
  `/api/v1` endpoints: no breaking changes, migrations only add).
- Monthly budget cap (paid services and licenses): $10 a month in total for job sources (recruiter data within it,
  provisionally $1.50 per active person); nothing paid without the owner's approval.
- Runs now: locally (web on http://localhost:4100, API on 5280) and live on the home server.
- Distributed later: SaaS.
- Deadline: none set.
- Team skills: the owner directs and reviews; the work is done by Claude.

## Scope limits
- Max stories in the MVP: not set (existing product).
- Max stories per sprint: 6.

## Interview answers (verbatim)
- Mode: Existing project.
- Goal: Improve UX and conversion.
- Must not change: Stack, Hosting and deploy, Data and APIs.
- Budget and distribution: $10/month, SaaS.

## Standing rules from the owner (carried over)
- Commit, push and deploy only when the owner asks; stop for review at each milestone.
- New sections go in a tab or a column, never stacked at the bottom of a long page.
- The theme and look may change (owner, 2026-12-14); every feature must keep working.
- Never apply for jobs or send email on a person's behalf; no scraping restricted platforms; no paid service without approval.

## UX budgets
Defaults (core task ≤ 3 clicks, first value < 60 s); the Onboard sprint's baseline will show how far off the product is.
Full values in ux-budgets.json.
