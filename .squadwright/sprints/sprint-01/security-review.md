# Sprint 01 security review: redesign "Soft and colourful" (ADR 0052)

Scope: `git diff 826a222..6fc15c6` (the brief's `44be188` does not exist in this repo; `6fc15c6` is HEAD of `tailoring` and
is the ADR 0052 commit). 0 changes under `src/`, `infra/`, `.github/`, `apps/web/next.config.ts`, `package.json` or the lockfile:
frontend only. Also re-checked the Network frontend from ADR 0051 (826a222).

Active tests ran on a private copy: API 127.0.0.1:5283, web 127.0.0.1:4103 (`next build` + `next start`), database
`CareerStudio_Security2` on `careerstudio-sql-1`. OpenAI, JobSearch, CodeRunner, ZeptoMail, Gmail and Mail keys were blank and
`JobInventory__Enabled=false`. Discovery was never called. Accounts were fictional (`avery.s2@`, `blake.s2@example.test`) and a guest.
The Playwright MCP server failed to connect, so I drove Chromium from a Node script that uses the project's own `@playwright/test`.

**Verdict: Pass.** 0 Critical, 0 High, 0 Medium, 1 Low, 3 Info.

## Findings

| # | Sev | Category | Where | How to reproduce / evidence | Impact | Fix |
|---|---|---|---|---|---|---|
| S1-L1 | Low | Dependency / supply chain | `apps/web/src/app/layout.tsx:2,12` (`next/font/google`, Plus Jakarta Sans) | Every `next build` downloads the font from `fonts.googleapis.com` / `fonts.gstatic.com`. My build did this (no user data is sent). The built output has 0 references to Google hosts, the fonts are served from `/_next/static/media/*.woff2`, and the runtime CSP (`font-src 'self' data:`) is unchanged. | This is a build-time network dependency on a third party, with no integrity pin. If Google is unreachable or changes the file, CI and Docker builds break or ship a different binary. Runtime privacy is not affected. Licence: SIL OFL 1.1, fine for this use. | Download the woff2 files once, commit them under `apps/web/src/fonts/` with `OFL.txt`, and switch to `next/font/local`. Builds are then offline and reproducible. |
| S1-I1 | Info | AuthZ / UI safety (whole-row links) | `apps/web/src/styles/d-shell.css:1789-1804`; `.row-main` in 9 components | Every `.row-main` is either a navigation `Link` (Home, My jobs, Resumes, Interview prep, Learn, JobRecruiters) or a read-only toggle (`FindJobs.tsx:459` opens the description; `JobEmails.tsx:221` "Show the email" does a GET). No row's main action deletes, saves, sends or spends AI. The hit tests below confirm that every other control sits above the overlay. | Today, none. A future `.row-main` on a mutating button would make any click on empty space in the row run that action. | Add a check to `e2e/whole-rows.spec.ts`: every `.is-row .row-main` is an `<a>` or has `aria-expanded`. State the rule in the CSS comment. |
| S1-I2 | Info | Config (carried L1) | `apps/web/src/app/layout.tsx:26`, `apps/web/src/lib/theme.ts:84` | The redesign rewrote the only inline script (theme boot). It reads `localStorage` but sets `data-theme` only through a fixed lookup (`hasOwnProperty` on `LEGACY_THEME_MAP`), so stored values cannot inject anything. The CSP still allows `'unsafe-inline' 'unsafe-eval'`. | No new exposure. Baseline L1 stays open. | As baseline L1. The boot script is a constant, so a `sha256-` hash in `script-src` would cover it once Next's own inline scripts get a nonce. |
| S1-I3 | Info | Data | `lib/theme.ts`, `lib/jobSearch.ts:233-245` | After sign-in, `localStorage` held only `careerstudio:learn:*` and the theme prefs (`mode`, `theme`). The job handoff in `sessionStorage` (unchanged this sprint) holds public listing text, stays in the tab only and is removed when read. | No personal data is kept in browser storage by the new code. | None. |

## Tests that held up

| Area | Test | Result |
|---|---|---|
| Stored XSS, new components | `<img src=x onerror=alert(1)>"><svg onload=alert(2)>` in job title, client name, contact name/company/notes, reminder note, base-resume name and target role. Then opened `/home` (Needs you: interviewing job, reminder due today, saved job), `/jobs`, `/jobs/{id}`, `/network`, `/network#contact={id}`, `/resumes`, `/interview-prep`, `/learn`, `/find-jobs`, desktop and 390 px | 0 injected `img`/`svg` elements, 0 dialogs, payload shown as text. `Avatar` gives "IS" (text node, `aria-hidden`). No new `dangerouslySetInnerHTML` (only the theme boot constant). The job description is a `<p>` text node (`FindJobs.tsx:523`). `HeroProof` has static content only. |
| `/find-jobs?job=` deep link | `"]<img src=x onerror=alert(3)>`, `//evil.example`, `javascript:alert(4)`, `../../api/v1/auth/sign-out`, a 5,000-character id | Stayed on `/find-jobs` with no redirect, no injection and the session kept. The id only selects a listing when it equals an id in the user's own kept latest result (`FindJobs.tsx:124`). Lookup uses `getElementById` (no selector parsing). Home builds the link with `encodeURIComponent` (`HomeNewJobs.tsx:95`). |
| Whole-row overlay | Hit test at the centre of every non-main control in every `.is-row` on Home, My jobs, Resumes, Learn and Find jobs (desktop and mobile), plus the items of the open row menu on Resumes | All on top, 0 covered. Clicking Delete on a My jobs row opens the confirmation dialog without navigating, Escape leaves 2 jobs. A click on empty space in the row opens `/jobs/{id}`. A click on empty space in a Home "Needs you" row navigates to `/jobs/{id}#prepare` and takes no action. |
| Cross-user links | As Blake, opened Avery's three Home links (`/jobs/{id}#prepare`, `/network#contact={id}`, `/jobs/{id}`) | None of Avery's data shown. The API scoping from the baseline holds, and the Network hash only accepts `^#contact=([0-9a-f-]{36})$`. |
| Guest and anonymous | Guest and anonymous `/home`; guest `/network` and `/find-jobs?job=<Avery's contact id>` | Landing page only (`HomeEntry.tsx:40` shows `HomePage` only with `hasAccount` or local mode). 0 Needs-you rows. Network shows "Create an account to use this page". |
| Outbound and CSP | All requests from every page visit recorded | 0 requests to hosts other than 127.0.0.1. Headers unchanged: CSP as baseline, `X-Frame-Options: DENY`, `frame-ancestors 'none'`, `nosniff`, `Referrer-Policy: no-referrer`. |
| Network frontend (ADR 0051) | Links in `Contacts.tsx`, `Outreach.tsx`, `FindRecruiters.tsx`, `JobRecruiters.tsx` | External links use `noopener noreferrer`. Profile URLs are https-only on the server. `mailto:` addresses pass the server's `[A-Z0-9._%+-]@…` pattern (no `?`/`&`), so no header injection in mailto. Outreach's mailto encodes subject and body. |
| Dependencies | `npm audit --omit=dev` (apps/web) | 0 vulnerabilities. No dependency added this sprint (`next/font` ships with Next). |

## Onboarding M1 (X-Forwarded-For trust)
Not affected. This sprint changed no server code, proxy settings or `next.config.ts` rewrites. M1 is still open as written in
`.squadwright/baseline/security.md` and still needs the owner's live check.

## Cleanup and disclosure
- My API (PID 54144 and children) and web (PID 54267 and children) were stopped by PID. The PID files were removed and ports 4103/5283 are free.
- Database `CareerStudio_Security2` was dropped. The build output `apps/web/.next/security2` was deleted.
- `next build` added two `include` lines for my build folder to `apps/web/tsconfig.json`. I reverted them with `git checkout`, and the working tree is clean.
- The only outbound call was the build-time Google Fonts download in S1-L1. No job boards or other services were contacted.
