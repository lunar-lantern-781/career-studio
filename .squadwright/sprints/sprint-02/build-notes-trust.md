# Build notes: Trust and copy pack (P0)

Source: `Career Studio P0 copy pack.md`. Rule used: wording from the pack where it is accurate; where the code disagrees, the code wins (listed under "Where the pack and the code disagree").

## 1. Legal pages and footer (off by default)
- Switch: `NEXT_PUBLIC_LEGAL_PAGES` = `on` / `true` / `1`, read at web build time (`src/lib/legal.ts`). Default off: `/privacy`, `/terms`, `/about` return 404 and the footer is not rendered. Pages carry `robots: noindex, nofollow`.
- Files: `app/privacy|terms|about/page.tsx`, `components/LegalPage.tsx`, `SiteFooter.tsx`, `Placeholder.tsx`, `lib/legal.ts`, `lib/copy.ts`, `styles/d-legal.css` (imported in `layout.tsx`; developer 2 to slot into a layer). `/privacy`, `/terms`, `/about` added to `isPublicPage` in `lib/account.ts` so a signed-out visitor can read them.
- Visible placeholders: `[legal entity name]`, `[city, state]`, `[link expiry days]`, `[deletion days]`, `[backup retention days]`, `[date]`, `[governing law]`.
- Footer: pack section 2 wording; Privacy, Terms, Contact (mailto support@scoutzo.app), About.

### Facts checked for the privacy page (all in code)
| Statement | Source |
|---|---|
| Resume reading sends the full text, name and contact included | `OpenAiResumeExtractor.ExtractAsync(resumeText)` sends `resumeText` as the user message |
| Job analysis sends title, **the job's company name**, description (truncated), and via a tool: current title, target role, seniority, skills; not the person's name or own current company | `JobAnalysisAgent.UserInput` ("Client: ..."), `AgentProfile` |
| Company research sends company name and job title only | `OpenAiClientResearcher` input |
| Tailoring sends job as above, keywords, notes, research, earlier decisions, resume without contact block; the rest (summary, positions with employer/client, dates, points, skills) is sent | `TailoringAgent.ResumeForAgent`, `UserInput` |
| Reply / interview prep send job, current title, summary, positions, employers, dates, skills, work points, standing answers; reply also sends the recruiter email | `ReplyFacts`, `ReplyDetails`, `PrepFacts` |
| Network message sends the contact's name, title, company and the job | `OutreachAgent.Input` |
| Job email reading sends subject, sender name, body; not address/profile | `RequirementReader.UserInput` |
| AI usage log keeps time and tokens, not content | `AiUsage` card copy, `AiUsageLog` |
| Gmail scopes: `gmail.readonly` and `gmail.compose` (Google words it "manage drafts and send emails"); the app only creates drafts | `GmailClient.Scope`, `CreateDraftAsync`, JobEmails copy |
| Up to 25 emails per check; Promotions/social excluded unless switched on; token stored encrypted; Disconnect revokes at Google (best effort); "Delete everything kept" deletes found requirements, disconnects, stops the morning email, replaces forwarding address | JobEmails.tsx, `MailManager.GmailDisconnectAsync` |
| Deleting an account is immediate, password-confirmed, from Settings; backups keep it until they age out (code comment: a week) | `AccountManager.DeleteAccountAsync` |
| Cookie `cs_session`; no analytics/ad scripts in the web app (grep found none) | `Auth/Accounts.cs`, grep |
| Free try deleted after 24 h by default (`Guests:KeepHours`) | `GuestOptions` |
| Resume data is stored unencrypted in the database (stated on the page) | ADR 0016 limits |
| Download links: export files expire after `Storage:ArtifactRetentionDays` = 30 by default; left as `[link expiry days]` for the owner | `appsettings.json`, `ExportJob.ExpiresAt` |

## 2. Free-for-now copy
- No credits, buying or purchase lines exist in `apps/web/src` or in any server string (grep of `credit|purchase|upgrade|subscri|premium|billing|buy` in `.cs` string literals and web sources: none). Nothing to delete; the pack's block was added.
- Added to the home page (card above the comparison table, replacing "An account is free. No card is asked for.") and the FAQ "Is it free?": "Free while we're in early access...", fair-use limit, "Pricing may be introduced later; anything you create now stays yours to download."
- Real limits (`appsettings.json`): `Ai:DailyRunsPerAccount` 50, `JobSearch:DailySearchesPerAccount` 15, network `MonthlyAiMessages` 30 (code default in `NetworkManager`, not in appsettings). The guest count ("first 2 tailored resumes") stays dynamic from the session (`GuestOptions.JobsPerGuest` = 2). The FAQ's "50 runs a day" is `DAILY_AI_RUNS` in `lib/copy.ts`: update it if the config changes.
- Tailor panel: has no allowance or buying wording; I added the live "N of 50 AI runs left today" line above its buttons (account users only).

## 3. Copy replacements
- **Client -> Company** (labels and text; API fields unchanged): job form label, prepare-new label, added-experience label, job page company research text/announcements, tailoring panel text, upload hint, AI usage step name, validation message and research messages on the server (`PositionManager`), `lib/jobs.ts` error and progress step. **Not done, see decisions:** profile ("Current client" in `lib/profile.ts` and the hint in `ProfileEditor.tsx`; both off limits), resume-content "Client" label in the resume editor and the "Client: X" line printed in the resume itself.
- **New-points confirmation:** `TailoringReview` note now begins "These points are not in your resume. Only say yes if you can discuss this in an interview." Each group already reads "New points for <position>" before the answer.
- **One claim:** `CLAIM` in `lib/copy.ts`: "Every change is shown. Nothing is added that your resume doesn't say, unless you confirm it." Used in hero, FAQ, hero caption, footer, About. The "judge for yourself" hedge is not in the code (grep): nothing to drop.
- **US spelling (visible text):** colour, analyse/analysing/analysed, organisation (display only), recognised/recognises, behavioural/behaviour, neighbours, centre, optimisation, favourite, programme, catalogue (display), cancelled (C# lesson display), modelling; server: "Accent colour", "in favour of", "recognised" in analysis/prep warnings. Slugs, ids, CSS, field names (`organisation` in portfolio data, `theme-colour` input name, `neighbours()` function) unchanged. `lessonIndex.ts` regenerated.
- Left: pound signs in the project-management lessons; British words in AI prompts (`emphasise` in agent instructions); "recognised" from `ResumeImportManager` in `Profiles/**` (off limits; `profile.spec.ts:752` still asserts it).

## 4. Word-format findings (ADR 0016 + `SourceFileManager`, `TailoringManager`)
| Path | Formatting kept? |
|---|---|
| Word upload saved as base resume (or attached later), tailored, Word download | Yes, but all-or-nothing: if any accepted change cannot be placed in the file, the standard layout is used and the page says so (`originalFormat` false) |
| Word upload for one job (job form) | Same as above (the file is kept with that resume) |
| PDF upload | No for tailored copies (standard layout); the base resume's PDF download is the original file |
| Any PDF download of a tailored resume | No: standard layout |
| Tailored resume edited and saved in the editor/preview | No for the Word download afterwards (file no longer matches); the panel already says so |
| No file kept | No: standard layout |
| Reader corrected a line when reading the upload | Change to that line cannot be placed: standard layout |

Copy made true per path: home FAQ and step 2, job form hints, upload hint use `WORD_NOTE` / the shorter forms ("Word is best ... keeps its own look ... when every change can be placed in it, otherwise a clean, ATS-friendly layout"). Left as they were because they are already per-path and true: `lib/download.ts` (`sourceFileStatus`, `layoutNote`, `originalFormatNote`) and `TailoredPreview`. The pack's "your original file's formatting is not preserved" is false for a Word upload, so it is not used as a general claim.

## 5. Allowances card (Settings)
"Your allowances": Job searches (`/job-search/defaults`, left today), AI runs (`/ai-budget`, X of N used today), Network messages (`/network`, AI-written, left this month). "Limits reset at midnight UTC (the monthly one at midnight UTC on the 1st)." Each line is hidden when its service is not set up or fails.
- **Gaps (no API change made):** job searches and network messages report only what is left, not the limit, so they read "N left" and not "X of 15" / "X of 30". Network "messages" means AI-written messages (the monthly 30 counts `method = ai`). To show "X of N", `/job-search/defaults` and `/network` need a `limit` field.
- Before an action: "N of 50 AI runs left today" above the tailor buttons. Find jobs already shows searches left; the code runner already shows runs left.

## 6. Hide until ready
- `CourseView`: "Coming:" lines removed, and modules with no lesson are no longer listed; lesson and module counts already count available lessons only. The Learn page still has a "Coming courses" section (Angular); left, as it is a course, not a lesson (owner to decide). Gmail left visible (owner decision).

## 7. Tests
- Changed on purpose: `learn.spec.ts` (Coming line now absent), `account.spec.ts` (region "Your allowances", text "AI runs: 0 of N used today"), `jobs.spec.ts` (Client label -> Company, "Only the company name...", "Company research needs...", Analyze/Analyzed/Not analyzed, Behavioral, organization), `profile.spec.ts` (Analyze against my profile), `find-jobs.spec.ts` (Company label), `theme.spec.ts` (test title); `.NET`: `JobAnalysisRulesTests` ("recognized"), `TailoringTests` ("in favor of"); `jobs.test.ts` ("Analyzed by the AI agent").
- Added: `legal-off.spec.ts`, `legal-on.spec.ts` (run with `LEGAL=on`), `allowances.spec.ts`.
- Config: `playwright.trust.config.ts` (web 4104, API 5285, database `CareerStudio_E2E_trust`, build folder `.next-trust`; blanks every secret as the base config does).

## 8. Where the pack and the code disagree
- "Nothing is added that your resume doesn't say": new points and outside skills are added after a yes (and via a tick box), so the claim carries "unless you confirm it".
- "Your name is not sent" for job analysis: the job's company name is sent; only the person's own name and current company are not. The job-form hint said "your name and client are not" and was corrected.
- "Your name stays out of the AI" (home page): false for resume reading; reworded.
- "Network messages X of 30": the 30 is AI-written messages only.
- "Limits reset at midnight UTC": true for daily limits; the monthly one resets on the 1st.
- "Original file's formatting is not preserved": false for Word uploads (see section 4).

## 9. Owner decisions applied (second round)
- Client stays in the resume editor and printed resumes (no change). The profile developer changed the profile label to "Current company".
- Project-management lessons: pound signs replaced by `$` with the same numbers (`tripleConstraint.ts`, `criticalPath.ts`); no lesson maths depends on the currency.
- Learn: the "Coming courses" section (Angular) is removed; a course appears by itself in the course list as soon as it has lessons. `learn.spec.ts` now expects no "Coming courses" list.
- Limits added (additive, defaulted fields): `limit` on `/job-search/defaults` (`JobSearchDefaultsDto.Limit`, = `DailySearchesPerAccount`) and `aiMessagesLimit` on the Network overview (`NetworkOverviewDto.AiMessagesLimit`, = `MonthlyAiMessages`). Integration tests assert both (`JobSearchTests`, `NetworkTests`). The card reads "Job searches: X of N used today · AI runs: X of N used today · Network messages: X of N used this month", and falls back to "N left" when a server does not send the limit (`allowances.spec.ts` covers both).
- `legal-on.spec.ts` is excluded in the default `playwright.config.ts` (`testIgnore`) and runs only from `playwright.trust.config.ts` with `LEGAL=on`; a test never skips itself. `legal-off.spec.ts` runs in the default suite.
- `find-jobs.spec:102` passes on my tree (with the copy changes), so its failure came from the profile developer's work in progress, not from Client→Company or spelling.
- Checks: tsc clean; Vitest 380 passed (116 skipped); unit tests 635 passed; integration tests passed (JobSearch, Network, Position: 16; whole project exit 0); my specs, account, learn, a11y-audit and `find-jobs:102`: 79 passed. Full Playwright suite not run, as asked.

## 10. Security review M1: privacy "How AI is used" corrected from the code
Per feature (code: `TailoringAgent.Tools`/`ResumeForAgent`, `ReplyAgent`/`ReplyFacts`, `InterviewPrepAgent.CandidateJson`, `RequirementReader.UserInput`, `LessonWriterAgent.UserInput`):
- **Tailoring**: job title, company, description, keywords, notes, notes on added positions; base resume summary, skill groups and positions (title, employer, client, dates, bullets); current title, target role, seniority, skills with level/years/top strength; requirements and coverage; company research; earlier accepted/rejected changes. Not sent: name, email, phone, location, links, education, projects, certifications.
- **Reply** (and network message): job, current title, resume summary, positions, top skills, latest points, covered requirements, standing answers, recruiter email if pasted; a network message adds the contact's name, title and company.
- **Interview prep**: job (title, company, description), current title, target role, seniority, skills with level/years/top strength, and the points under latest positions. Not the summary or standing answers.
- **Job email**: subject, sender's name and the text (6,000 characters at most), which can hold names, addresses and phone numbers from signatures and quoted replies.
- **Lesson writing** bullet added (owner only, no personal data).
- **store:false**: the page says "OpenAI is asked not to store any of these requests". In the code today `OpenAiResponsesModel` and `OpenAiClientResearcher` set `store=false`; `OpenAiResumeExtractor` does not yet. **Do not publish the page until the extractor sets it** (the pages are still off).
- `legal-on.spec.ts`: assertions added for the new wording; the existing ones still hold. Run result: see handoff.
