# Feature inventory (reconstructed 2026-12-14)

Status basis: ADRs, checklist, code on disk, and the Onboard Step 0 result (591 unit, 214 integration, 344 web unit,
207 Playwright all pass). "done" = built and tested; it does not mean the UX is good. Nothing was run by me.
"AI features" were verified live with fictional data per the checklist, except where noted.

| Area | Feature | Status | Evidence | Notes |
|---|---|---|---|---|
| Accounts and free try | Email+password sign-up by emailed link, sign-in, reset, confirm email | done | `AuthEndpoints.cs`, `signup`/`signin`/`verify-email` pages, `account*.spec.ts` | ADR 0023-0027 |
| | Free try (temporary user, 2 jobs, 12 AI runs, 24 h, 1/address/day) | done | ADR 0028/0044, `guest.spec.ts` | Account starts empty after (owner's choice); conversion loss |
| | Delete my account, sign-out ends session | done | ADR 0040, `docs/operations.md` | |
| | Google/Apple sign-in | missing | checklist "Open issues" | |
| | Security, items still open (mail feature, DB firewall) | partial | ADR 0040 | |
| Home | Visitor introduction with "Tailor a resume", 3D scene | done | `HomePage.tsx`, `HomeScene.tsx`, `home.spec.ts` | Has uncommitted changes |
| | Signed-in home: new jobs, job emails, next steps | done | `HomeNewJobs.tsx`, `HomeJobEmails.tsx`, `JobNextSteps.tsx` | ADR 0037; `JobNextSteps` modified, uncommitted |
| Find jobs | Listings service search (paid provider, capped for visitors) | done | `FindJobs.tsx`, `JobSearchManager.cs`, ADR 0029/0036 | Provider key needed; blank in tests |
| | Visitor preview: open any 2 listings; tabs Look at jobs / Prepare | done | ADR 0044, `FindJobsEntry.tsx` | |
| | Employers' own boards: Greenhouse, Lever, Ashby, SmartRecruiters | done | ADR 0048/0050, `JobBoardReader.cs` | Scheduled sync every 6 h |
| | USAJobs connector | partial | ADR 0050 | Never run live (no key) |
| | Employer discovery to 100 validated employers | partial | ADR 0050, `AcquisitionCenter.tsx` | New boards added switched off; Lever/Ashby "check the name" |
| | Duplicates merged by canonical key; closed/unverified status | done | ADR 0050 | |
| | Listing shows a named recruiter | done | ADR 0051 | Uncommitted |
| My jobs | History list + tailor panel (side by side) | done | `JobsList.tsx`, `TailoringPanel.tsx`, `jobs.spec.ts` | Uncommitted changes; panel is the newest work |
| | Resume needed before tailoring | done | ADR 0047 | |
| Job page | Tabs: Match, Tailor, Reply, Recruiters, Interview prep, Job description | done | `PositionDetail.tsx`, `jobs/[id]/page.tsx` | |
| | Match: keywords vs. profile, add skills | done | ADR 0015 | |
| | Tailor: proposals, truthfulness checks, accept/reject, page fit, Word format kept, preview before download | done | ADR 0014-0020, 0046; `TailoringReview.tsx`, `TailoredPreview.tsx` | Page count enforced to 1-3 pages |
| | Reply to recruiter (draft only) | done | ADR 0022, `JobReply.tsx`, `ReplyManager.cs` | `ReplyManager` modified |
| | Recruiters tab, "Find recruiters" control | done | ADR 0051, `JobRecruiters.tsx` | Uncommitted; not for free tries |
| | Apply / Status in one row | done | ADR 0049 | Apply is a link out; status is manual. No reminders tied to status (unclear) |
| Interview prep | Hub: New preparation / My preparations | done | `InterviewPrepHub.tsx`, ADR 0033 | Never run against the real AI provider per ADR 0033 (later "verified live" claims unclear) |
| | Prep from a listing (no saved job) | done | ADR 0047, `PrepareNew.tsx` | |
| Network | Contacts (CRM), Find recruiters, Messages, Reminders | done | `NetworkPage.tsx`, `NetworkEndpoints.cs`, `network.spec.ts`, `NetworkTests.cs` | Uncommitted; few postings name a recruiter, so results will be sparse |
| | Outreach drafts: note, message, referral, follow-up (30 AI/month) | done | ADR 0051, `Outreach.tsx` | Never sends |
| | Paid contact providers | missing | ADR 0051 phase 4 | Needs separate approval and budget |
| | Contacts outside the US | missing | ADR 0051 | Deliberately excluded |
| Learn | Course catalogue, step-by-step lessons, progress saved | done | `learn/` pages, ADR 0030/0038 | |
| | System design (6 lessons + sims), JS (3), TS (3), C# (12), DSA (4), project mgmt (5) | done | checklist L1-L9h | |
| | Angular course | missing | checklist L9b | Listed as coming |
| | Quiz results saved; learning path from missing skills; AI hints; coding labs | missing | checklist L2, L5, L9d, L7 | |
| | Lesson studio (AI-written lessons, owner) | done | `LessonStudio.tsx`, ADR 0030 | Tried once for real |
| | Code runner (Judge0) | partial | ADR 0031 | Not connected to a real server |
| Resumes (under Profile) | Library, create, rename, duplicate, archive, delete | done | `ResumeLibrary.tsx`, `resumes` pages | Moved off main bar by ADR 0051 |
| | Editor: sections, autosave, undo, versions, live preview | done | `ResumeEditor.tsx`, checklist M2 | No bold/italic; no section nav pane |
| | Design panel, final export preview, queued PDF export | missing | checklist M3 | Download built simpler (ADR 0015) |
| | Upload .docx/PDF, AI read, base resume | done | ADR 0011/0013 | |
| | LinkedIn export import | missing | checklist 1b | |
| Profile | Resume, About you, Target role, Suggestions, Skills tabs | done | `ProfileEditor.tsx`, `profile.spec.ts` | Role catalogue O*NET 31.0 |
| Portfolio | One site per account at `/p/{name}`; edit, 3 designs, publish, interactive | done | ADR 0042/0045, `portfolio/` | Pointer-following design |
| | AI writing, photo, download, report page | missing | checklist P2, P3 | |
| Job emails | Gmail connect, find job requirements, automatic checking, what is kept | done | `JobEmails.tsx`, `MailEndpoints.cs`, ADR 0039 | Gmail needs sealing key |
| Settings | Account (delete, password) | done | `AccountSettings.tsx` | |
| | Job sources (owner) | done | `JobSources.tsx` | |
| | Acquisition control center (owner) | done | `AcquisitionCenter.tsx`, ADR 0050 | Includes contact counts |
| | AI usage and allowance | done | `AiUsage.tsx`, `AiAllowance.tsx`, ADR 0024 | |
| Owner tools | Lesson studio, discovery, source switches, usage | done | see above | Gated by owner check |
| Cross-cutting | Accessibility (axe on screens, light/dark/narrow) | done | ADR 0041 | Manual screen-reader and 200% zoom walkthrough not done |
| | Error pages and unreachable-server states | done | ADR 0041 | |
| | Analytics / funnel events | missing | none found | Needed for "conversion" goal |
| | Hosted point-in-time restore rehearsal, delete locks | missing | checklist M4 | Needs owner OK |
| | Encryption at rest for artifacts and local drafts | missing | checklist open issues | Before any hosted SaaS |
| | Full-stack Docker Compose profile, reproducible README | missing | checklist M4 | |

## Broken
Nothing broken found from the test results and checklist. Not verified with my tools: real-service behaviour for
USAJobs, Judge0, and Network on live data; the live site.
