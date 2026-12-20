# Job discovery: capability matrix (Phase 0 audit)

Audit of the repository against `Career_Studio_Job_Discovery_Implementation_Brief.docx` (v1.0), made on
2026-12-11 by reading the code. Nothing was built for this audit. No provider was called and no price or
licence was checked: every statement about an outside service below is marked "to verify".

Status words: **Have** (works and is tested), **Partial** (some of it exists), **Missing**, **Out of date**
(the brief assumes something that is no longer true).

## Two things the brief assumes that have changed
- **Hosting.** The brief says "use the existing Azure Container Apps deployment". The application now runs on
  the owner's Windows laptop under Docker Compose (ADR 0043), with deploys on merge to `main`. Azure still
  exists but receives no visitors. A laptop that is always on makes scheduled ingestion free of hosting cost.
- **The worker.** `src/CareerStudio.Worker/Program.cs` is an empty host (three lines) and is not part of the
  home hosting (`infra/home/docker-compose.yml` runs `sql`, `api`, `web` only). There is no background work
  of any kind today.

## 1. Acquisition

| Requirement | Status | Evidence | What it would take |
|---|---|---|---|
| A provider adapter | Partial | `IJobSearchProvider` in `Jobs/ExternalServices/JobSearchProvider.cs`: one method, search by keywords | Widen to a connector interface (discover, fetch, page, normalise, health) |
| Authorised aggregator | Have (one) | `JSearchProvider` (RapidAPI JSearch), reads title, company, place, apply link, sources | Keep as one source among several |
| Direct ATS: Greenhouse, Lever, Ashby | Missing | none | New connectors. All three publish job-board APIs meant for public reading (to verify: terms and rate limits) |
| SmartRecruiters, Workday | Missing | none | Later; Workday has no single public interface |
| USAJobs, universities, healthcare | Missing | `JobCategories.cs` only *labels* a listing as government from its words | USAJobs has an official API with a free key (to verify) |
| Hacker News "Who is hiring?" | Have | `HackerNewsSource` (`hackernews`, board `whoishiring`) reads the newest monthly thread through the public Algolia HN API: two calls a reading, one job per top-level comment (ADR 0055) | Free-text posts: fields left empty unless clearly stated; no visa filter yet |
| Adzuna, Careerjet, SerpApi | Missing | none | Benchmark first; no paid plan without approval |
| ScraperAPI, GetMattered | Missing | owner said "leave that for now" on 2026-12-09 | Evaluate terms before anything |
| Employer registry | Missing | no employer table; an employer is a text field on a listing | New table: company, domain, careers address, ATS type, board id, permission, polling policy, last success, health |
| Scheduled ingestion | Missing | no scheduler; every search is made on a person's request | A background service in the API or the worker |
| Rate limits, backoff, checkpoints, dead letters | Missing | JSearch has a timeout and one error type only | Part of the connector base |
| Provider benchmark | Missing | none | A script run on request, results written to this folder |

## 2. Data and search

| Requirement | Status | Evidence | What it would take |
|---|---|---|---|
| Canonical Job / JobSource | Missing | Listings are not rows. `JobSearchResult` (`Jobs/DataObjects/JobSearch.cs`) keeps the JSON of one search under a hash of the query, for 180 minutes | New tables. This is the largest single piece |
| Shared job data kept apart from private records | Have (by accident) | kept search results hold nothing about who searched | Keep it that way in the new tables |
| Deduplication | Partial | JSearch folds one job on several boards into `Sources` | Dedupe across providers: provider id, requisition, then company + title + place |
| First seen / last checked / status | Missing | only the posting date the provider gives | Columns on Job |
| Structured requirements per job | Partial | `JobAnalysisAgent` / `BasicJobAnalyzer` extract requirements for a *saved* job, per person | Extract once per job content hash, shared |
| Search expansion (aliases, related roles) | Partial | `RelatedSkills` relates skills; the opening search adds the profile's three leading skills | A role-alias table (Senior .NET Developer → Backend Engineer …) |
| Full-text search over an inventory | Missing | nothing to search: results come from the provider each time | SQL Server full-text index on the new table |
| Ranking by profile fit | Partial | `JobSearchManager.Rank`: counts profile skills a listing names, top strengths first | Hard filters first, then required / preferred / seniority |
| Fit explained | Partial | matched skills shown per listing; full analysis with score on a saved job (`PositionManager`) | Show direct / transferable / missing / unknown on the listing |
| Sponsorship evidence | Missing | none | Extract only what the posting says; otherwise "unknown" |

## 3. Budget and AI controls

| Requirement | Status | Evidence | What it would take |
|---|---|---|---|
| Per-person and overall AI limits | Have | `Ai/Managers/AiBudget.cs` (ADR 0024): daily runs per account and in total, taken atomically, rules-based fallback | Reuse |
| Job-search request limits | Have | `JobSearchManager.ReserveAsync`: per account per day, all accounts per month (190), visitors apart | Reuse; add one counter per provider |
| Cost in money, per person | Missing | limits are counts of runs and requests, not dollars; `AiUsageLog` records tokens for comparison only, not per person | Price table per provider and model, cost recorded per call |
| 50 / 75 / 90% warnings, hard stop at a dollar cap | Missing | hard stop exists on counts | Follows from cost recording |
| Secrets server-side, resumes not logged | Have | ADR 0040; keys in settings on the server only | Keep |
| Deterministic work first, AI on a shortlist | Have (pattern) | matching is rule-based; AI analysis only on a saved job, on request | Keep the pattern for the inventory |

## 4. Dashboard and retention

| Requirement | Status | Evidence | What it would take |
|---|---|---|---|
| New jobs on the start page | Partial | `HomeNewJobs.tsx`, `GET /job-search/latest`: five newest from the last kept search, never a paid search | Feed it from the inventory; "new since last visit" |
| Source provenance | Have | every site a listing is on is shown; tabs by board and employer kind (`JobCategories`) | Add "direct from employer" for ATS sources |
| Direct apply link | Partial | "Open listing" opens the provider's apply link in a new tab; visitors get "See the original posting" | Prefer the employer's own address; call it Apply; record that it was used |
| Filters: posted, work mode | Partial | posted (today … month), remote | Add direct employer, salary, related roles, sponsorship evidence |
| Save / applied / status | Have | `Position.Stage`: saved, applied, interviewing, offer, closed (ADR 0037); counts on Home | Reuse as "Application" |
| Dismiss and feedback on a listing | Missing | none | Small table |
| Alerts / daily digest | Partial | `Inbox/BusinessObjects/MailDigest.cs` builds a morning email for job *emails*; `Mail:MorningRun` is off by the owner's choice | A digest of new matches, once ingestion exists |
| Tailor, analyse, reply, prepare from a job | Have | `TailoringManager`, `PositionManager`, `ReplyManager`, `InterviewPrepManager`; from a listing: Tailor and Prepare (ADR 0047) | Reuse |
| Lessons from skill gaps | Partial | interview preparation links topics to lessons | Aggregate gaps across matches |
| Market intelligence (skill frequency) | Missing | none | Query over the inventory |
| Application outcomes by source and resume version | Partial | stage per job; resume versions per job | Record the source on the job |

## 5. What this adds up to
The parts of the brief about a *person's* jobs (tailor, match, reply, prepare, track) exist and are tested.
The part the brief is really about does not: Career Studio has **no inventory of jobs**. It asks one paid
service on request, keeps the answer for three hours, and is limited to about 63 searches a month across
everyone (190 requests, three a search). Everything in sections 1 and 2 follows from building that inventory.

## 6. Proposed first increment (smallest end-to-end step, no new cost)
1. **Three tables**: Employer (the registry), Job, JobSource. Shared, holding nothing about any person.
2. **A connector interface and two connectors**: Greenhouse and Lever, read through their public job-board
   interfaces. No key, no payment (terms to verify before enabling).
3. **A seed registry of about 25 employers**, each checked by hand to be the employer's real board.
4. **Ingestion started by the owner** (a button on the owner's page, and a command), not yet on a schedule:
   fetch, normalise, upsert by provider id, mark first seen and last checked, record counts and errors per run.
5. **Find jobs searches the inventory first** and shows those listings with "Direct from employer", then the
   JSearch results as today. Same matching to the profile.
6. **Apply**: a button that opens the employer's own application page and offers to mark the job as applied.

Measured at the end: employers, active jobs, duplicates folded, share with a working apply link. Flag:
`JobInventory:Enabled`, off by default, so the live site is unchanged until it is switched on.

Not in this increment: scheduling, more connectors, role aliases, digest, dollar accounting, benchmark.

## 7. Risks and costs
- **Rights.** Reading a public job board is not the same as being allowed to republish it. Each source's terms
  are to be read before it is enabled, and the registry records the permission.
- **Migration.** New tables only; nothing existing changes. Rollback is turning the flag off.
- **Recurring cost of increment one**: none beyond the laptop already running.
- **Scale.** The brief's 150,000 jobs in three months is far past what a laptop with SQL Server Express
  (10 GB a database) should be asked to hold with descriptions and full-text. Fine for the pilot; a decision
  point before month two.

## 8. Decisions needed from the owner
1. ~~Is $10 a month the cap per active user, or the total for the prototype?~~ **Decided 2026-12-11: $10 a
   month in all, for job sources, for the prototype to begin with.** JSearch is already paid for out of this
   (its price is to verify), so what is left for a second source is small: free and public sources come first,
   and nothing paid is added without the owner's say.
2. May ingestion run on a schedule on the laptop (after increment one proves itself)?
3. Pilot scope: US technology roles, as the brief suggests?
4. Which employers to seed, or leave the first 25 to be proposed?

## 9. After the first increment (2026-12-12, ADR 0048)
Built: the registry (`Employers`), kept jobs (`InventoryJobs`), readings (`IngestionRuns`), readers for
Greenhouse, Lever and Ashby, reading on the owner's request, Find jobs showing these first, and Apply.
Measured on one reading of the 81 proposed boards: 14,953 open jobs, none failed, 36 seconds, no cost.

| Requirement | Was | Now |
|---|---|---|
| Direct ATS: Greenhouse, Lever, Ashby | Missing | Have |
| Employer registry | Missing | Have (name, system, board, on/off, last success, last error, open jobs) |
| Canonical job, first seen / last checked / status | Missing | Have (one source a job; several sources a job is still to do) |
| Connector limits | Missing | Partial (size ceiling, timeout, pause between boards; no backoff or retry yet) |
| Search over an inventory | Missing | Partial (by title words; no full-text, no related titles) |
| Direct apply link | Partial | Have ("Apply", the employer's own page, kept as applied for on a yes) |
| Source provenance | Have | Have, with "Direct from the employer" and a tab of its own |
| Scheduled ingestion | Missing | Missing (by the owner's choice: started by hand) |

Next recommended step: related titles, so that a title these employers do not use still finds its jobs; then
a schedule, once the owner has read a few days of results.

