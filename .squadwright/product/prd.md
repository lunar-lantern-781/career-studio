# Career Studio: product requirements

**Reconstructed from the code, 2026-12-14.** Sources: brief, ADRs 0001-0051, `docs/implementation-checklist.md`,
web pages and components, API endpoint files. No app run, no user data. Intent marked "unclear" is a guess to confirm.

## What it is
A career workspace for job seekers: find a job, get a resume tailored to it, prepare for the interview, reach the
recruiters, then apply and track. Learn (coding and system design) and a public portfolio sit beside that.
Live at careerstudio.scoutzo.app on the owner's home server; goal is SaaS later.

## Who it is for
| Persona | What they want | Evidence |
|---|---|---|
| Job seeker with an account | One place for profile, resumes, jobs, prep, recruiter contacts | Main bar: Find jobs, My jobs, Interview prep, Network, Learn, Portfolio, Profile (`AppShell.tsx`) |
| Free-try visitor (no account) | See value fast: tailor one resume without signing up | ADR 0028, 0036, 0044: temporary user, 2 jobs, 12 AI runs, 24 h, one per network address per day |
| The owner | Run the product cheaply, see job-source health and AI cost | Settings tabs Job sources, Acquisition, AI usage (owner-gated); Lesson studio |

Unclear: whether the target seeker is mainly software roles (O*NET catalogue, coding lessons and employer
directory lean technical, though ADR 0035 adapts Learn and prep to other lines of work).

## Problems it solves
1. Finding relevant, current jobs without visiting many boards (employers' own boards + a listings service).
2. Tailoring a resume to each job honestly (truthfulness checks, per-change accept/reject, own Word format kept).
3. Preparing for the interview from the job and the person's profile gaps.
4. Finding and writing to the right recruiter without scraping or auto-sending.
5. Keeping track of jobs, replies, contacts and status in one place.

## Core journey (as built)
Find jobs -> open a job (My jobs / job page) -> Match -> Tailor (review proposals, download Word/PDF) ->
Interview prep -> Recruiters (Network) -> Reply drafts -> Apply (outside the app) and set Status.
Visitor path: Home "Tailor a resume" -> Find jobs preview (open any 2) -> My jobs, upload resume -> tailored resume
-> "create an account".
Unclear: the first-minute path for a new signed-in user. Brief says "find a relevant job and get a tailored resume";
code needs a profile/resume first (ADR 0047 adds a "resume before tailoring" step). The click count is not measured here.

## Principles and constraints (binding)
- Never apply or send email for a person (drafts only; Gmail drafts allowed). No scraping restricted platforms
  (LinkedIn is links only). Nothing paid without approval; $10/month for job sources, about $1.50 per active person
  for recruiter data. Sections go in tabs or columns. Keep the look. Stack, hosting, existing APIs unchanged;
  migrations only add.

## What success looks like (goal: improve UX and conversion)
No usage data exists in the repo, so targets are proposals for the developer to confirm.
| Measure | Why | How it could be measured (not built) |
|---|---|---|
| Visitor to free try started | Top of funnel | Count guest sessions vs. home visits |
| Free try to first tailored resume downloaded | The "first value" moment (< 60 s budget) | Event on download |
| Free try to account created | Conversion | Guest session -> signup link |
| Account to second tailored resume / job tracked | Activation and return | Counts per account |
| Journey length: find job -> tailored resume (<= 3 clicks budget) | UX | Playwright journey timing |
Gap: no analytics or funnel events found in the code (not verified exhaustively).

## Open questions for the developer
1. Who is the main seeker: software roles only, or any profession?
2. What counts as "conversion": signing up, a downloaded resume, or paying later? Is there a planned price?
3. Should creating an account carry over the free try's work? ADR 0028 chose "starts empty"; this loses the
   visitor's best moment. Revisit?
4. Is "apply and track" meant to stay manual (status set by hand), given the no-apply rule?
5. Network is US-postings-only by default: confirm for launch markets.
6. Priority between Milestone 3 leftovers (design panel, live export preview) and new growth work.
