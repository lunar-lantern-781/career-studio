# Security baseline: Career Studio (Onboard sprint, 2026-12-14)

Scope: code on disk on branch `tailoring` (including the uncommitted Network module and ADR 0051), plus active tests on
a private copy (API 127.0.0.1:5310, database `CareerStudio_Security`, external keys blanked, fictional accounts
`avery.a@`, `blake.b@`, `carol.c@`, `owner@example.test`). The web app was not started (not needed for API tests).
Auth as built: `.squadwright/security/auth-design.md`.

**Verdict: Pass.** No Critical or High findings. One Medium needs a check against the live proxy chain.

## Findings

| # | Sev | Category | Where | How to reproduce | Impact | Smallest fix |
|---|---|---|---|---|---|---|
| M1 | Medium (needs check) | AuthN / Config | `src/CareerStudio.Api/Program.cs:39-44`, `appsettings.Production.json` (`Proxy:TrustForwardedHeaders=true`, `ForwardLimit=2`) | Production clears `KnownProxies`/`KnownIPNetworks`, so `X-Forwarded-For` is trusted from any sender for the last 2 hops. The chain is Cloudflare → cloudflared (host) → Next.js (`127.0.0.1:4100`) → API. If Next's rewrite proxy does not append the cloudflared address, or Cloudflare passes a client-sent XFF through, the second-from-right entry is attacker-controlled. Check by sending `X-Forwarded-For: 203.0.113.9` to the live site 11 times to `/api/v1/auth/sign-in` from one machine and seeing whether the 11th is still not 429 (owner to run; not run by me, live site out of scope). | Bypass of the per-IP `auth` limit (10/min) → online password guessing limited only by per-account lockout; bypass of the free-try limit (1 per address per day) → unlimited guest AI allowance within the global guest cap. | Key the partition on Cloudflare's `CF-Connecting-IP` header (set by Cloudflare, overwrites client values) when hosted, or set `ForwardLimit` to the verified hop count and `KnownNetworks` to the Docker bridge subnet. Add a test that a spoofed leftmost XFF entry does not change `RemoteIpAddress`. |
| L1 | Low | Config / XSS defence | `apps/web/next.config.ts:15-28` | Web CSP allows `script-src 'unsafe-inline' 'unsafe-eval'` on the same origin that serves user-authored public pages (`/p/{slug}`) and the signed-in app. | No XSS was found (React escapes all user text; URLs are http(s)-only on the server), but the CSP would not stop one. | Move to a nonce-based `script-src` (Next supports it with dynamic rendering) or at least drop `'unsafe-eval'` outside `/learn`; the lessons' sandboxed iframe already isolates learner code. |
| L2 | Low | AuthN / DoS | `src/CareerStudio.Modules/Identity/Managers/AccountManager.cs:273-285` | 5 wrong passwords for `carol.c@example.test` → the correct password is then refused for 15 min (verified). Anyone knowing an address can repeat this. | Targeted lock-out of a user (incl. the owner). | Lock per (account, IP) or use exponential backoff instead of a hard lock; keep the global per-IP limit. |
| L3 | Low | AuthN | `AccountManager.cs:218,243`, `/auth/register` | Register an existing address → `409 email_taken` (verified). | Account enumeration, but only on copies that cannot send email (password registration is off when email is configured). | Confirm `Auth:PasswordRegistration` is never `true` in production; otherwise answer as `/sign-up` does. |
| L4 | Low | DoS | `AccountManager.cs:381,390-466`, `AuthEndpoints.cs:61-79` | Anonymous `POST /auth/sign-up` with a 5 MB resume for many addresses. | Up to 200 × 5 MB (1 GB) of unverified files in the database; sign-up emails to third-party addresses (1/min per address, 10/min per IP). | Lower the ceiling (e.g. 50) or keep the file only after the link is opened; add a CAPTCHA/Turnstile on sign-up if abuse appears. |
| L5 | Low | Business logic | `src/CareerStudio.Modules/Jobs/Managers/PositionManager.cs:126` | Free-try job cap is check-then-insert; parallel `POST /positions` from one guest can exceed 2. Not exercised (only one guest per IP per day). | A few extra guest jobs; AI spend stays capped (atomic counter in `AiBudget`). | Count inside a serialisable transaction or a filtered unique constraint. |
| L6 | Low | Secrets | `src/CareerStudio.Api/Endpoints/MailEndpoints.cs:73` | Inbound mail hook accepts its secret as `?key=` in the URL. | Secret may be written to proxy/tunnel access logs. | Prefer the header; if the mail service needs the URL form, rotate the secret periodically. |
| L7 | Low | Config | `infra/home/docker-compose.yml:36` | The API connects to SQL Server as `sa`. | Any SQL injection or app compromise has full server rights. (No injection found: EF Core parameterised; `WAITFOR` / `' OR 1=1` payloads had no effect.) | Create a `careerstudio_app` login with `db_datareader`/`db_datawriter` plus DDL only for migrations. |
| L8 | Low | Config | `src/CareerStudio.Modules/Jobs/Managers/JobInventoryManager.cs:112-121` | With `JobInventory:Enabled=false`, an owner `POST /job-inventory/discover` still made 39 outbound GETs to public ATS APIs (Greenhouse, Lever, Ashby, SmartRecruiters) on my test copy. | The "off" switch does not cover discovery; a test or E2E copy can call third parties. | Check `Enabled` in `DiscoverAsync` (and the background discovery worker), as `RunAsync` does. |
| I1 | Info | AuthN | `PasswordRules` `AccountRules.cs:59-70` | — | Composition rules (uppercase + digit) with no breached-password check. | Drop composition rules; add a Have I Been Pwned range check (free, k-anonymity) — a proposal, needs owner approval as an outbound service. |
| I2 | Info | AuthN | owner role | — | Owner account (controls job-source spend and AI lessons) has no MFA. | TOTP or passkey for the owner before SaaS launch. |
| I3 | Info | Data | `/api/v1/portfolio` PUT | Saving any slug already used (published or not) answers "taken". | Reveals that an unpublished portfolio exists under a slug; no content. | Acceptable; note only. |
| I4 | Info | Secrets | `apps/web/playwright.config.ts:11`, `appsettings.Development.json:3`, `tests/.../ApiFactory.cs:41`, `.github/workflows/ci-and-deploy.yml:42` | — | Development/CI SQL passwords in the repo (local containers only; production uses `${SA_PASSWORD}`). | Fine for dev; never reuse them in production. |

Disclosure: finding L8 was found by my own test, which sent 39 anonymous GET requests (no user data) to public job-board
APIs before I stopped the API. Nothing paid or personal was involved; I restarted with `DiscoveryBatch=1` and did not
call discovery again.

## What was tested and held up

| Area | Test | Result |
|---|---|---|
| Deny by default | 40+ routes without a session (incl. `/job-inventory`, `/ai-usage`, `/network/*`, `/mail/*`, downloads, `/openapi`, `/swagger`) | 401 everywhere except the documented anonymous routes |
| IDOR, Jobs | B on A's position: get, delete, stage, tailoring, analysis, reply, prep, recruiters, page-target, base-resume, confirm, client research | all 404 |
| IDOR, Resumes | B on A's resume: get, revisions, revision, download, source file + content, delete, archive, duplicate, PATCH/PUT (random etag → 412 same as a random id; A's real etag → 404), set as B's base resume | refused; no existence oracle |
| IDOR, Network (new) | B on A's contact (update, delete, link job, write message, add reminder), message (update, delete, Gmail draft), reminder (complete, delete), `save` with A's position, listing with A's `contactId` | all 404/422, lists empty |
| IDOR, Portfolio | Unpublished portfolio via public route | 404 |
| Owner-only | Non-owner and guest on 13 owner routes (inventory, discover, run, metrics, ai-usage, lessons write/publish/unpublish/delete) | 404; owner gets 200/202/422 |
| Guest limits | 2 jobs then 403; second guest from same IP 403; Network, portfolio, mail, learning, full job search 403; delete-account / password 409 | held |
| CSRF | Signed-in POST/PUT/DELETE without `X-CareerStudio-Client`, form-encoded POST to `/auth/delete-account`, `/API/...` casing, method override | 400 every time |
| Sessions | Copied cookie after sign-out; other sessions after password change; planted cookie before sign-in; cookie flags | 401; 401; replaced; HttpOnly + SameSite=Lax (Secure=Always in prod per code) |
| Login | Wrong password vs unknown address: same message, similar timing (≈45 ms both, decoy hash); auth limit 10/min per IP | held |
| Injection | SQL payloads in Network search and resume search; JSON type confusion; malformed JSON | parameterised; 400 without internals |
| Size | 100 KB title → 422; 1.1 MB body → 413 | held |
| Stored XSS inputs | `<script>`/`<img onerror>` stored in job title, description, contact notes, portfolio about; `javascript:` in contact profileUrl and portfolio links | text stored as text and rendered by React with no `dangerouslySetInnerHTML` (only the theme boot script); `javascript:` refused (http/https only, contacts https only) |
| Uploads | Code review: magic-byte type detection, 5 MB cap, zip entry/size/depth limits before OpenXML, DTD prohibited, PDF time limit; served file type from bytes not name | sound |
| Outbound | Board reader uses fixed ATS hosts, capped response reading, retries with backoff; no user-supplied URL is fetched server-side; Gmail MIME strips line breaks in headers | no SSRF path found |
| OAuth | Gmail `state` sealed with Data Protection, bound to user id, 10-min expiry | sound |
| Open redirect | `safeNext` in `apps/web/src/lib/account.ts:115` | rejects `//`, `\`, control chars |
| Dependencies | `npm audit --omit=dev` (apps/web); `dotnet list package --vulnerable --include-transitive` (Api, Modules) | 0 known vulnerabilities |
| Secrets | Tracked `.env*`, key patterns (OpenAI, AWS, Google, GitHub, private keys) in tree and full git history | none; only `infra/home/.env.example` and the dev passwords in I4 |
| Logging | User ids logged, not emails; guest IP logged as 8 hex chars of a salted-by-day hash | acceptable |

Not verified with my tools: production proxy hop behaviour (M1), live cookie `Secure` flag and HSTS (live site out of scope),
the web app's own headers at runtime (read from config only).

## Recommended acceptance criteria for the product manager
1. Rate-limit and free-try counts use the real visitor address; a spoofed `X-Forwarded-For` does not change them (M1).
2. `JobInventory:Enabled=false` stops every outbound job-board call, discovery included (L8).
3. Any new endpoint keeps: fallback auth, `UserId`-scoped queries, guest refusal where the feature is account-only, and an IDOR integration test with two accounts (pattern: `tests/CareerStudio.IntegrationTests/NetworkTests.cs`).

Cleanup: my API processes were stopped by PID and the PID file removed. The test database `CareerStudio_Security`
was left in the dev SQL container (port 14350) for the Architect to drop if wanted.
