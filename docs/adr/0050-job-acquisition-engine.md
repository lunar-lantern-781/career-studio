# 0050: A job acquisition engine on employers' own boards

- Status: accepted (steps 1 to 4 of the job acquisition assignment)
- Date: 2026-12-14
- Extends: ADR 0048 (jobs read from employers' own boards)

## Context

The assessment of 2026-12-14 found that job acquisition rested on 81 hand-picked technology employers read
once, by hand, on three systems; that nothing re-read them; that a board with more jobs than the limit had the
rest closed; that a request that failed was not tried again; and that nothing measured duplicates, freshness or
cost. The owner set the budget at **$10 a month in total** for job sources for now, and approved four steps:
connectors and a canonical job, a schedule, employer discovery to 100 validated employers, and an
owner-only Acquisition Control Center.

## Decision

### 1. Connectors and the canonical job
- One interface, `IJobSource`, per hiring system: **Greenhouse** (Job Board API), **Lever** (Postings API),
  **Ashby** (Job Posting API), **SmartRecruiters** (public Posting API) and **USAJobs** (official Search API).
  Each uses only the system's documented public interface, at fixed addresses with only the board's name
  varying. `JobBoardReader` dispatches to them; the parsers turn every answer into one shape, `BoardJob`.
- **USAJobs** needs a free key and the email it was registered with (`UsaJobs:ApiKey`, `UsaJobs:Email`, kept in
  secrets). Without them it says so and reads nothing. Its User-Agent is exactly that email, as USAJobs asks.
  It is written to USAJobs' documented answer and has not been run against the live service, for want of a key.
- **SmartRecruiters** lists postings without descriptions; each description is its own request. Descriptions are
  asked for only for postings not already kept with one, at most `DetailsPerReading` (150) per reading; the
  rest follow in later readings. An unknown company is answered with an empty list, not "not found".
- One careful way of asking (`BoardHttp`): up to three more tries when a service is busy (429) or failing (5xx,
  timeouts), waiting 0.5 s, 1 s, 2 s (with a little chance in it) or what the service asks for, up to 30 s; a
  board that does not exist (404) or a refusal (401/403) is not asked again; at least 250 ms between two
  requests to the same service; answers read up to a ceiling.
- The canonical job (`InventoryJobs`) gains: **status** (`active`, `unverified`, `closed`), a **canonical key**,
  industry, pay as numbers (minimum, maximum, currency, period) beside the board's own words, workplace type
  (remote, hybrid, on site), and the closing date. The source-specific identifier stays the system's own id
  with the board's. First seen, last seen (last verified) and the employer's publication date were already kept.
- **Canonical key**: the employer, the title and the town, each written plainly ("Contoso, Inc." is "contoso";
  "Sr." is "senior"; what is in brackets is left out of a title; any remote job is in "remote"), hashed. Two
  listings with one key are counted once and shown once. A paid service's listing is matched to an employer's
  by employer and title written the same way. A rule, not a guess: listings that differ in any part stay apart.

### 2. Incremental, safe synchronisation on a schedule
- A reading writes only what changed (by a hash of what is shown).
- **A job is closed only when a reading that worked saw the whole board and did not list it.** A reading cut
  short (more jobs than `MaxJobsPerBoard`, or a page that failed) closes nothing. A board that suddenly lists
  nothing closes nothing. A board that cannot be read changes nothing; after `UnverifiedAfterFailures` (3)
  failures in a row its jobs are marked **unverified**, are still shown, and are active again at the next
  reading that works. Nothing is ever closed because a request failed.
- `JobSyncScheduler` reads each switched-on board every `SyncHours` (6). It looks every 10 minutes for boards
  that are due and reads up to 25 at a time through the existing queue. A board that failed is tried again in
  1, 2, 4… hours, at least daily. `JobInventory:Schedule` turns it off; tests turn it off.

### 3. Employer discovery
- A directory of well-known employers across 20 industries (`EmployerDirectory`, 225 names written by hand,
  with board names to try). Discovery asks each system's own public interface whether a board by that name
  exists and has jobs. Greenhouse and SmartRecruiters say whose board it is; a board that **names another
  employer is never taken** (the board "archer" is a veterinary clinic, not Archer Aviation). Lever and Ashby do
  not say, so a board found there is marked "check the name".
- Each check is kept (`EmployerCandidates`: status pending, validated, not found or error; what was found; why),
  so a name is not checked again and progress can be shown. A board found is **added switched off**: reading it
  stays the owner's decision (ADR 0048). "Switch on the confirmed ones" leaves the unconfirmed for the owner.
- No paid search API and no general web search are used. Public datasets that ask for a contact address
  (SEC EDGAR, Wikidata) are not used yet: sending one needs the owner's approval.
- Checked on 2026-12-14: 119 of the 225 had a board with jobs. Of these, 88 are not among the 81 boards of
  ADR 0048, giving **168 validated employers** (one wrong board rejected by its name). Growth to 500 and
  1,000 waits for measured ingestion and cost at this size.

### 4. Acquisition Control Center
- An owner-only tab in Settings, **Acquisition**, and `GET /api/v1/job-inventory/metrics` (404 to anyone
  else). It shows unique open jobs and the duplicate rate; jobs in the searched country; new and closed in the
  past day and week; unverified jobs; freshness (posted in 7, 30, over 90 days); jobs with pay and workplace
  type; each system's boards, failures, jobs, unique jobs, last success and the past day's readings, requests,
  retries and readings cut short; jobs by industry; discovery's progress toward 100, 500 and 1,000; recent
  errors; and this month's cost.
- **Cost** is counted, not estimated: the boards' requests ($0), and the paid listings service's requests at
  the price the owner enters (`JobSearch:MonthlyFeeUsd`, `JobSearch:CostPerRequestUsd`). Until a price is
  entered, money spent and cost per unique relevant job are shown as **not known**. The budget
  (`JobInventory:MonthlyBudgetUsd`, $10) is shown beside them.

## Consequences
- More employers means more stored jobs: about 15,000 open jobs for 81 boards now; at 1,000 boards perhaps
  150,000, which the home server's database must hold. To be measured before growing.
- Unverified jobs stay in search; they could be labelled or hidden after a time. Not done yet.
- Find jobs' search itself (related titles, paging, salary and industry filters) is step 5, not part of this.
