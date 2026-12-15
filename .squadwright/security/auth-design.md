# Authentication and authorization: as built (baseline, 2026-12-14)

Documented from code on disk (including the uncommitted Network module) and checked against a local copy
(API on 127.0.0.1:5310, database `CareerStudio_Security`, all external keys blanked). ADRs: 0003, 0023, 0028, 0044, 0048, 0051.

## 1. Modes
| `Auth:Mode` | Where | Behaviour |
|---|---|---|
| `Accounts` | Production (`appsettings.Production.json`), E2E | Cookie sessions, sign-up, guests. |
| `LocalSingleUser` | Development only | Every request is the seeded local user, no credential. Startup refuses it outside Development unless `Auth:AllowLocalSingleUserOutsideDevelopment=true` (`Program.cs:67-79`). |
| unset | | Startup fails (except the `Testing` environment). |

## 2. Sign-in methods
| Method | Endpoint | Notes |
|---|---|---|
| Sign-up by emailed link (default when email is configured) | `POST /auth/sign-up` (form: name, email, optional resume) → `POST /auth/sign-up/check` → `POST /auth/sign-up/complete` (token + password) | Same answer whether the address exists; an existing owner is notified by email at most hourly. Pending signups expire after 3 days. |
| Email + password registration | `POST /auth/register` | Only when email cannot be sent (`Auth:PasswordRegistration ?? !SignupByEmail`). Returns `409 email_taken` for an existing address. |
| Sign-in | `POST /auth/sign-in` | ASP.NET Core Identity `PasswordHasher` (PBKDF2), decoy hash for unknown addresses, one generic message. |
| Password reset | `POST /auth/forgot-password`, `POST /auth/reset-password` | 32-byte random token, SHA-256 hashed at rest, single use, 60 min; earlier unused tokens are deleted; resend throttled to 1/min per account. Reset rotates the security stamp (ends every session). |
| Email verification | `POST /auth/verify-email`, `/verify-email/resend` | 3-day token. Unverified accounts get no AI budget; owner status requires a verified address when email is configured. |
| Free try (guest) | `POST /auth/guest` | No credential; one per hashed (IP, day), `Guests:PerAddressPerDay` (default 1); kept 24 h. |
| Gmail (data connection, not sign-in) | `GET /mail/gmail/connect` → `/mail/gmail/callback` | `state` is Data Protection–sealed `userId|expiry` and checked against the signed-in user. |

Password policy (`AccountRules.cs:59-70`): 8–128 chars, needs an uppercase letter and a digit, small common-password list,
not equal to the email or its local part. No breached-password (k-anonymity) check.

## 3. Sessions
| Property | Value | Where |
|---|---|---|
| Cookie | `cs_session`, HttpOnly, SameSite=Lax, Secure=Always outside Development | `Auth/Accounts.cs:31-41` |
| Lifetime | 14 days sliding, 30 days absolute (`cs:since` claim) | `Accounts.cs:26,38-39,52-54` |
| Validation each request | Security stamp, per-session id not in the "ended" list, age | `Accounts.cs:45-60`, `AccountManager.IsCurrentAsync` |
| Sign-out | Records the session id as ended for 31 days, so a copied cookie stops working (verified) | `AuthEndpoints.cs:160-172` |
| Password change | New stamp; this session re-issued, all others end (verified) | `AuthEndpoints.cs:199-205` |
| Fixation | New cookie and new session id at every sign-in (verified: a planted cookie value is replaced) | `Accounts.StartSessionAsync` |
| Keys | Data Protection keys in the database when `DataProtection:Database=true` (production) | `Program.cs:48-53` |

## 4. Request guards (apply to every route)
| Guard | Detail |
|---|---|
| Deny by default | `SetFallbackPolicy(RequireAuthenticatedUser)` (`Program.cs:93-94`). Anonymous only where `.AllowAnonymous()`: `/health/*`, `/auth/session`, `/auth/guest`, sign-up/verify/forgot/reset/register/sign-in/sign-out, `/public/portfolios/{slug}`, `/hooks/mail/*` (shared secret). Verified: 40+ protected routes answer 401 without a cookie. |
| CSRF | Every non-GET/HEAD/OPTIONS under `/api` must carry `X-CareerStudio-Client` (`Http/Middleware.cs:44-55`); CORS allowlist empty; SameSite=Lax. Verified: 400 without it, including form posts and `/API` case variants. |
| Rate limits | Global 600/min per user id or IP; `auth` policy 10/min per IP; `import` policy 10/min per IP (uploads, AI, searches, code runs, discovery). Partition key is `RemoteIpAddress`, which comes from `X-Forwarded-For` in production (see baseline finding M1). |
| Body size | 1 MB default; 5 MB + 64 KB on the four upload routes. Verified 413 above 1 MB. |
| Headers (API) | `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, CSP `default-src 'none'; frame-ancestors 'none'`, `Cache-Control: no-store`. |
| Headers (web) | CSP `default-src 'self'` with `'unsafe-inline' 'unsafe-eval'` for scripts, `frame-ancestors 'none'`, HSTS when hosted (`apps/web/next.config.ts`). |
| Errors | RFC 7807 problem details with a trace id; parser and stack details not returned (verified on malformed JSON and wrong types). |

## 5. Roles
| Role | How it is decided |
|---|---|
| Visitor | No session. |
| Free try (guest) | Session whose user has `AuthProviderId` starting `guest:`; claim `cs:guest=1`. |
| Account | Password account (verified or not). Unverified accounts may use everything except AI budget (built-in rules instead) and Gmail. |
| Owner | An account whose normalised email equals `Auth:OwnerEmail` **and** is verified (or email is not configured on this copy) (`AccountManager.cs:164-169`). Checked on the server per request; answered as 404 to anyone else. In `LocalSingleUser` the one user is the owner. |

## 6. Roles × permissions
✔ allowed · ✖ refused (status) · own = only the caller's own records

| Action | Visitor | Free try | Account | Owner |
|---|---|---|---|---|
| Session info, sign-up, sign-in, reset | ✔ | ✔ | ✔ | ✔ |
| Read a published portfolio `/public/portfolios/{slug}` | ✔ | ✔ | ✔ | ✔ |
| Create jobs (positions) | ✖ 401 | ✔ up to 2 (`Guests:JobsPerGuest`) | ✔ own, up to the position cap | ✔ own |
| Manage jobs (delete etc.), analysis, tailoring, prep, reply | ✖ 401 | partial: tailoring/prep with guest AI allowance; delete ✖ 403 | ✔ own | ✔ own |
| Resumes, profile, uploads, downloads | ✖ 401 | ✔ own | ✔ own | ✔ own |
| Job search (paid listings) | ✖ 401 | preview only (small limit); full search ✖ 403 | ✔ (daily cap) | ✔ |
| Network: contacts, messages, reminders, recruiter search | ✖ 401 | ✖ 403 | ✔ own (published contacts shared read-only) | ✔ own |
| Portfolio edit / publish | ✖ 401 | ✖ 403 | ✔ own | ✔ own |
| Job emails, Gmail connect, drafts | ✖ 401 | ✖ 403 | ✔ own, verified address required | ✔ own |
| Learning progress, code runs | ✖ 401 | ✖ 403 | ✔ own (daily caps) | ✔ |
| Read published AI lessons | ✖ 401 | ✖ 403 | ✔ | ✔ plus drafts |
| Write / publish / delete AI lessons | ✖ 401 | ✖ 404 | ✖ 404 | ✔ |
| Job inventory: registry, seed, add/enable employers, discover, run, metrics | ✖ 401 | ✖ 404 | ✖ 404 | ✔ |
| App-wide AI usage `/ai-usage` | ✖ 401 | ✖ 404 | ✖ 404 | ✔ |
| Own AI budget `/ai-budget` | ✖ 401 | ✔ | ✔ | ✔ |
| Delete account | ✖ 401 | ✖ 409 | ✔ with password | ✔ with password |
| Mail hooks `/hooks/mail/inbound`, `/hooks/mail/run` | secret only (404 without, or when no secret ≥16 chars is configured) | | | |

Every ✖ and owner row above for Account/Free try was exercised against the local copy and answered as listed.

## 7. Object-level checks
- `ICurrentUser.UserId` comes only from the authenticated principal and throws if absent (fail closed).
- Managers scope every query to it: `Owned` query sets in `ResumeManager`/`PositionManager`, `MineAsync` and `UserId == Me` in `NetworkManager`, `ResumeManager.GetAsync` called first by `SourceFileManager`, `DownloadManager`, tailoring and job-resume managers. Request DTOs carry no `UserId`/`Id` (no mass assignment).
- Shared, non-personal tables: `RecruiterContact` (published contacts), `InventoryJob`, `Employer`, `GeneratedLesson` (published), `RoleCatalog`, templates.
- Verified with two fictional accounts: B against A's position, resume (incl. revisions, download, source file), Network contact, outreach message, reminder, portfolio: 37 read/write/delete calls, all 404 (or validation/412 that is identical for random ids); A's data unchanged; B's lists empty.

## 8. Tenant isolation
Single shared database, row-level by `UserId` in application code (no database row-level security). No organisations or
shared workspaces. Public data leaving an account: only a portfolio its owner publishes (email withheld unless
`showEmail`), and nothing else.

## 9. Gaps against a target design (detail in `.squadwright/baseline/security.md`)
- Forwarded-header trust in production is hop-count based; confirm it matches the real proxy chain (M1).
- No MFA for the owner account, which controls app-wide spend (job sources, AI). Recommend TOTP or passkey for the owner when SaaS distribution starts.
- No breached-password check; composition rules (uppercase + digit) are stricter than NIST 800-63B suggests.
- Per-account lockout lets a stranger lock a known address out for 15 min, repeatably.
