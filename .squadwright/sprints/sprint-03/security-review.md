# Sprint 03 security review: adjust, create-from-listing, source email, back trail, email redirects

Scope: the working tree vs HEAD `018f388`. The brief's base `af5230b` does not exist in this repo, and the Sprint 03 work is
uncommitted on top of `018f388`. Server changes reviewed:
- `PositionListingManager` (new), `PositionSourceEmail` (new), `TailoringManager.AdjustAsync`, `ReplyManager`, `PositionManager.GetAsync`, `PositionEndpoints`.

Web changes reviewed:
- `lib/navTrail.ts`, `JobEmailsRedirect`, `MailSettings`, `JobReply`, `JobBlocks`, `JobEmails`, `FindJobListing`.

Active tests ran on my own copy: API 127.0.0.1:5283 (`--no-launch-profile`, `ASPNETCORE_URLS`) and web 127.0.0.1:4103
(`next build` + `next start`), with database `CareerStudio_Security4` reached through the 14350 relay. OpenAI, JobSearch, CodeRunner,
ZeptoMail, Gmail and token keys were blank and `JobInventory__Enabled=false`. To create a job email I set
`Mail__InboundSecret` and `Mail__InboundDomain=inbound.example.test` to made-up local values. A fictional email was posted to my own
`/hooks/mail/inbound`, and no mail left the machine. Accounts were fictional (`avery.s4@`, `blake.s4@example.test`) plus a guest.

**Verdict: Pass.** 0 Critical, 0 High, 0 Medium, 1 Low, 3 Info.

## Findings

| # | Sev | Category | Where | Evidence | Impact | Fix |
|---|---|---|---|---|---|---|
| L1 | Low | Input validation | `Jobs/Managers/PositionManager.cs:425` (`IsHttp`), also listing URLs in `JobSearchProvider.cs:216` and `JobBoardReader.cs:415` | `POST /positions/from-listing` with `applyUrl: "https://u:p@evil.example/"` → 200 and stored as is. `javascript:`, `data:`, `//host` and >2,000 characters → 422. | The job's "Apply" button can point to a deceptive address (`https://jobs.trusted.com@evil.example/…`). It is the person's own job or a board's listing, so there is no cross-account effect. Sprint 02's `WebAddresses` already refuses this. | Validate `applyUrl` (and listing URLs) with `WebAddresses.Normalize`, which refuses user info, or add `uri.UserInfo.Length == 0` to `IsHttp`. |
| I1 | Info | Business logic / AI spend | `PositionListingManager.cs:20-22` | Reuse matches the trimmed `applyUrl` text exactly, so case or trailing-slash variants of one posting make separate jobs. Each new job starts a proposal. Verified bounds: proposals go through `aiBudget.AllowAsync`; the call is limited per user by `imports` (8 OK then 429 in one minute, after 2 earlier calls in the same window); 200 jobs per account; guests are stopped after 2 jobs (2×200, then 403); a second call for the same posting returns the same job and the waiting proposal (`created=false`). | Duplicate jobs and spend only within the person's own daily allowance. | Optional: compare on `Uri.AbsoluteUri` with the host lower-cased and the trailing slash trimmed. |
| I2 | Info | Data exposure (as designed) | `PositionSourceEmail.cs:10-16`; `PositionDtos.cs` | `sourceEmail` gives the job's owner the sender name and address, reply-to, subject and cleaned body. Blake on Avery's job: `GET /positions/{id}` 404 and `/reply` 404. Blake's own job: `sourceEmail: null`. The query filters on both `UserId` and `PositionId`. The stored body had no `<script>`/HTML (the HTML part is not kept). | Owner only. | None. |
| I3 | Info | Session | `lib/navTrail.ts`, `Session.tsx:40-55` | The trail lives only in module memory (nothing in `localStorage`/`sessionStorage`; verified). Sign-out and session expiry both do a full page load (`location.assign` / `location.replace`), which clears it, and `signOutAndLeave` also calls `clearTrail()`. In the browser, Blake signing in after Avery on the same tab saw only his own back links (`/home`, `/jobs`), with no Avery job ids or titles. | No leak between accounts. | Keep the full-page load on sign-out; a test already covers the back arrows. |

## Tests that held up

| Area | Test | Result |
|---|---|---|
| Adjust IDOR | Blake `PUT /positions/{Avery's job}/tailoring/{Avery's tailoring}/decisions`; Blake's job + Avery's tailoring id | 404, 404. The lock query is parameterised (`FromSqlInterpolated`) and filtered by the owned position |
| Adjust input | Unknown change id; missing `accepted`; 5 MB list | 422; 422; connection reset by the body limit |
| Adjust concurrency | 10 parallel, then 3 rounds of 12 parallel adjusts with mixed sets, then "all" → "none" → "all" | All 200. The tailored resume ends byte-identical to the applied version: 10 bullets, 0 duplicates. "None" differs. Status stays `applied` (UPDLOCK serialises the calls) |
| from-listing IDOR / collision | Blake posts Avery's exact `applyUrl` | New job for Blake (`created=true`, different id); reuse is scoped to `UserId` |
| Mass assignment | `id`/`positionId` (Avery's), `userId`, `stage: offer`, `createdAt: 2000`, `baseResumeId`, `tailoring` in the body | Ignored: new id, stage `saved`, server time |
| Auth | Anonymous from-listing; Blake on Avery's lead (get, add, prepare, dismiss) | 401; 404 ×4 |
| Stored XSS | `<img onerror>`/`<svg onload>` in listing title, company and source, and in the email subject, from-name and body (plus `<a href="javascript:">` text and an HTML part with `<script>`); viewed the job page, `#reply`, the Reply tab, `#tailor`, `/jobs#email`, `/jobs`, `/home` | 0 injected elements, 0 dialogs, payload shown as text. Every `href` is http(s), relative or `mailto:`. `mailto`/Gmail compose links encode the address, subject and body (`lib/reply.ts:43-55`) |
| Redirects | `/job-emails`, `?gmail=//evil.example`, `?gmail=connected&next=https://evil.example`, `?gmail=%0d%0aLocation:…`, `?x=1` | Always same-origin: `/jobs#email` or `/settings#email`. The query only ever follows `/settings` |
| Forward confirmation link (moved into Settings > Email) | Code | Still guarded twice: the server accepts it only from `@google.com` with a `https://mail(-settings).google.com/mail/…` link (`RequirementReader.cs:246-266`), and the client checks `isGoogleMailLink` (`MailSettings.tsx:254`) |
| Outbound | All browser requests | 0 to non-local hosts |

Not run: `POST /mail/leads/{id}/prepare` as the owner returned 429 (rate limit from my earlier burst in the same minute). With AI off
it cannot draft anyway, and nothing on its server side changed this sprint; IDOR on it was verified (404).

## Onboarding M1 (X-Forwarded-For)
Not affected. The new limits key on the user id (`imports:` + NameIdentifier, `Program.cs:125-127`), not the IP. M1 is still open for
the auth and guest limits.

## Cleanup
- My processes were stopped by PID (web 4453/4489, API 4163/4263; an earlier API start, PID 3920, was stopped before restart) and
  the PID files removed. Ports 4103 and 5283 are free.
- Database `CareerStudio_Security4` was dropped with `dotnet ef database drop`. The SQL container is no longer on this Mac, so `sqlcmd` was not available.
- Build output `apps/web/.next/security4` was deleted.
- `next build` had added two `.next/security4` lines to `apps/web/tsconfig.json`. They were the file's only changes, so I restored it.
- I did not touch ports 4100/4101/5280/5281.
