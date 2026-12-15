# Cost ledger

Monthly cap: $10 in total for job sources (recruiter data within it, provisionally $1.50 per active person)  ·  Last reviewed: 2026-12-14
Statuses below are the budget controller's proposals; nothing is "Approved" here until the owner approves it at a gate.
Prices were not verifiable from this machine (see "Source" column); figures marked (est.) show their working in the notes.

| Item | Vendor / plan | License | Monthly now | Monthly at 10× | Free-tier limit | Renewal | Status | Approved (date) | Source (URL, checked date) |
|---|---|---|---|---|---|---|---|---|---|
| Employers' job boards | Greenhouse, Lever, Ashby, SmartRecruiters public APIs; read every 6 h per employer (`SyncHours=6`, batch 25) | Providers' terms | $0 | $0 | No key; politeness limits only | n/a | In use | 2026-12-11 (ADR 0048, 0050) | ADR 0048, 0050 |
| Recruiter contacts (Network, phases 1-3) | Parsed from postings and the person's own emails; no outside service | n/a | $0 | $0 | n/a | n/a | In use (uncommitted) | 2026-12 (ADR 0051 phases 1-3) | ADR 0051 |
| Paid contact providers (Network phase 4) | None chosen | Commercial | $0 | Unknown | n/a | n/a | Proposed, not approved: needs its own approval | — | ADR 0051 |
| Job listings service | JSearch via RapidAPI (`jsearch.p.rapidapi.com`), key `JobSearch__ApiKey`; code cap 190 requests/month, 3 pages per search, 15 searches/account/day, visitors 10/month | Commercial | Unknown (`JobSearch:MonthlyFeeUsd` empty). If free Basic plan: $0 (est., unconfirmed) | Unknown. Code cap holds at 190 requests, so growth means refused searches, not a bigger bill, unless the cap is raised | Cap of 190 suggests a ~200 request/month plan (inference, not verified) | Unknown | In use, price unconfirmed. Owner to confirm plan and price | Before 2026-12 | RapidAPI JSearch pricing tab (not reachable here, not verified, 2026-12-14). Third party says a free Basic plan exists: https://jobspipe.dev/answers/is-jsearch-api-free.md |
| USAJobs Search API | U.S. government | Public | $0 | $0 | Key required | n/a | Built, no key | — | developer.usajobs.gov (not re-checked) |
| AI (OpenAI Responses API) | Default `gpt-5.6-luna`: $0.20 / $0.02 cached / $1.20 per 1M tokens (in/cached/out), from the project's own list dated 2026-12-01. Caps `Ai:DailyRunsPerAccount=50`, `DailyRunsTotal=500`; Network drafts 30/person/month | Commercial | Not measured (no usage log read). Est. $0.003 per tailoring run; 20 runs/day = ~$2 | Est. ~$20 at 200 runs/day; hard ceiling at 500 runs/day is ~$45 | None (pay as you go) | Monthly invoice | In use; outside the $10 job-sources cap unless the owner counts it. Owner to read OpenAI usage dashboard | Before 2026-12 | Price list in `AiUsageLog.cs` line 26; not verified against openai.com/api/pricing |
| Email (ZeptoMail) | Zoho ZeptoMail, `api.zeptomail.com`, key `ZeptoMail__ApiKey` (sign-in and notification mail only; Gmail path drafts, never sends) | Commercial | Unknown plan. Credits are pre-paid; volume is tiny | Unknown | Unknown | Unknown | In use, price unconfirmed | Before 2026-12 | Not verified |
| Gmail API | Google OAuth client `Gmail__ClientId`; reads each person's own mail, per-person caps (40 reads/day, 5 manual checks/day) | Google API terms | $0 | $0 | Gmail API has no per-call charge (not re-verified). Restricted scopes need a Google security assessment for public SaaS; that review can be paid | n/a | In use | — | Not verified |
| Code runner (Learning) | `CodeRunner:MainUrl`/`ExtraUrl`/`ApiKey`, vendor unknown from config; caps 150/account/day, 1500/day total | Unknown | Unknown | Unknown | Unknown | Unknown | In use if configured; owner to say what it is | — | Not verified |
| Tunnel | Cloudflare Tunnel to `careerstudio.scoutzo.app` | Free | $0 | $0 | Free plan | n/a | In use | — | Not verified |
| Home hosting | Laptop, Docker Compose, SQL Server 2025 **Express** (free edition, 10 GB database cap) | Microsoft EULA | $0 plus electricity | $0 | Express: 10 GB per database, 1.4 GB buffer pool | n/a | In use | ADR 0043 | `infra/home/docker-compose.yml` |
| Old hosting | Azure: Container Apps, Azure SQL serverless (GP_S_Gen5), Container Registry Basic, Key Vault, Log Analytics (`infra/main.bicep`) | Commercial | Not known; ADR 0043 says resources stay until the owner removes them. Azure SQL and Registry Basic bill even when idle (Registry about $5/month: est., not verified) | n/a | Free grants may cover part | Monthly | Proposed: Cancelled (remove) after the owner confirms Azure holds no needed data | — | Check Azure Cost Management; not verifiable from here |

## Working (job sources and recruiter data)
- Employer boards: free public JSON APIs, no key. 6-hour sync is a request-rate matter, not a cost.
- Recruiter data: free (parsing only). The only metered part is the optional AI outreach drafts: 30/person/month x about
  2k tokens (est.) at luna rates = about $0.002 per draft, $0.06 per person per month at the limit. Inside $1.50 per person.
- JSearch: the only job-source line that can cost money. Code spends one "request" per page (3 per search), so 190 requests is
  about 63 searches a month for everyone. At 10x use the cap is hit in the first days; either searches stop (no extra cost) or the owner raises
  `MonthlySearches` and pays overage. Overage unknown. Code field `MonthlyBudgetUsd` (10) exists in `JobInventoryOptions`.
- Known spend inside the job-sources cap: $0 verified. Unknown: JSearch plan.

**Total approved monthly (job sources):** $0 counted + JSearch unknown  ·  **Projected at 10×:** $0 known + JSearch (capped at plan by code)  ·  **% of cap:** 0% known; unknown for JSearch
**Whole-product unknowns (outside the cap):** OpenAI usage, ZeptoMail, Azure leftovers, code runner.
