# Sprint 02 security review: full profile (ADR 0054), legal pages, limits, CSS layers

Scope: the working tree vs HEAD `ef7070f`. The brief's base `0599522` does not exist in this repo; the uncommitted Sprint 02 work sits
on top of `ef7070f`. Covered: the new `Profiles` records (tables, managers, rules, endpoints), `Shared/WebAddresses`, the import
`records`, the `AccountManager` deletes, the legal pages behind `NEXT_PUBLIC_LEGAL_PAGES`, the `limit` fields, and the profile UI.

Active tests ran on my own copy: API 127.0.0.1:5283, web 127.0.0.1:4103 (`next build` with `NEXT_PUBLIC_LEGAL_PAGES` unset, then
`next start`), database `CareerStudio_Security3`. All secrets were blank and `JobInventory__Enabled=false`. Accounts were fictional
(`avery.s3@`, `blake.s3@example.test`) plus a guest. The privacy-draft check was code reading: a helper traced every OpenAI request
builder, and I re-read the two key mismatches (M1 a, b) and the extractor's missing `store` myself.

**Verdict: Pass.** 0 Critical, 0 High, 1 Medium, 3 Low, 3 Info.

## Findings

| # | Sev | Category | Where | Evidence | Impact | Fix |
|---|---|---|---|---|---|---|
| M1 | Medium | Data / privacy statement | `apps/web/src/app/privacy/page.tsx` ("How AI is used") | (a) The draft says interview prep sends the resume summary and standing answers. It sends neither. It does send target role, seniority and skill level/years/top strength, which the draft does not list (`Jobs/BusinessObjects/InterviewPrepAgent.cs:104-110`). (b) The draft says tailoring sends the resume "without the name and contact details at the top; the rest of the resume is sent". The code copies only summary, skill groups and experience (`TailoringAgent.cs:230-252`), so education, projects, certifications, links and location never go. The profile's skills, target role and seniority do go but are not listed. (c) Lesson writing (owner only, no personal data, `Learning/BusinessObjects/LessonWriterAgent.cs:143-166`) has no bullet. (d) "Not the sender's address" is true for the header, but the job-email body keeps signatures and quoted lines, so addresses and phone numbers in the text are sent (`Inbox/BusinessObjects/RequirementReader.cs:157-176`). (e) Resume reading calls `chat/completions` without `store:false` (`Profiles/ExternalServices/OpenAiResumeExtractor.cs:199-212`). The other two clients set it. | The pages are off (404, verified), so nothing false is live yet. If published as written, users would get an inaccurate account of what is shared with a processor (GDPR Art. 13 / CCPA notice accuracy). | Before turning the flag on: give interview prep its own bullet, rewrite the tailoring bullet to list the sections actually sent, add a lesson-writing line, and say that email text can include contact details found in it. Add `"store": false` to the resume extractor request. |
| L1 | Low | AuthZ (deny by default) | `ProfileRecordsManager.cs:226-231`, `ProfileImportRecordsManager.cs:28` | A guest session can `POST /profile/experience` (40 bullets × 1,000 characters) and `POST /profile/import/apply`: both return 200. The UI hides Profile from guests, and other account-only features answer 403 `account_required`. | A guest can store about 3 MB of records, then gets deleted with the guest a day later. Bounded by the per-IP guest limit and the global guest cap. Inconsistent with the guest model. | Refuse guests in `WriteAsync` and `PreviewBaseResumeAsync` with `AccountException(403, "account_required", …)`, as `MailManager.RequireAccount` does. Add a guest case to `ProfileRecordsTests`. |
| L2 | Low | Input validation (links) | `Shared/WebAddresses.cs:21-24` | Project, portfolio, website and credential links accept internal and IDN hosts. `http://127.0.0.1/x` and `http://169.254.169.254/latest` were stored. A Cyrillic `exаmple.test` was stored and is shown in Unicode, so it looks like `example.test`. GitHub/LinkedIn fields refuse the look-alike (`gіthub.com` → 422). | Today no server code fetches these links (verified: only the profile UI reads them), so there is no SSRF. The homograph risk is to the person themself, or to visitors once records reach the public portfolio. | Refuse IP-literal and single-label hosts. Store and display `uri.IdnHost` (punycode) for non-ASCII hosts, or show it next to the Unicode form. If any feature later fetches these URLs server-side, add a resolved-IP block for private ranges first. |
| L3 | Low | XSS defence in depth | `apps/web/src/components/ProfileEditor.tsx:595` | Link facts use `profile.links?.[f] ?? draft.links[f]`, so an unsaved draft value (not checked by the server) can become an `href`. React 19 blocks `javascript:` hrefs, and only the person's own typing reaches it (self only). | No cross-user path. Defence in depth. | Render only the server value (`profile.links?.[f]`), or pass the draft through the same http(s) check the client uses for validation. |
| I1 | Info | Business logic | `ProfileRecordsManager.cs:230-238` | The ETag check is atomic: 8 parallel creates with one ETag gave 1×200 and 7×412. `W/"…"` is accepted, and `*` gives 412. | Race-safe; counts cannot exceed the caps. | None. |
| I2 | Info | Data | `ProfileRecordLimits`, `ProfileLimits.MaxSkills` | Caps per profile hold: 60 experience, 60 projects, 30 education, 60 certifications, 40 bullets × 1,000 characters, 40 skills per record, 200 profile skills, 4,000-character description, 1 MB body (413). Worst case is about 3 MB per profile. | Acceptable. | None. |
| I3 | Info | Config | `apps/web/src/lib/legal.ts` | The flag is read at build time (`NEXT_PUBLIC_`). Built off: `/privacy`, `/terms`, `/about` gave 404 and no footer. | Turning it on needs a rebuild, not just an env change at run time. | Note in the deploy runbook. |

## Tests that held up

| Area | Test | Result |
|---|---|---|
| IDOR | As Blake, on Avery's experience, project, education and certification ids: PUT, DELETE, reorder; import apply with `replaceId` = each of Avery's ids; a project with `experienceId` = Avery's job; Blake's write with Avery's ETag | PUT/DELETE/apply 404; reorder 422; `experienceId` 422 "Choose one of your own jobs"; foreign ETag 412. Avery's records unchanged |
| ETag | No `If-Match`; stale; `*`; weak; 8-way race | 428; 412; 412; 200; 1 winner |
| Mass assignment | `profileId`, `id` (another record's), `userId`, `source`, `position`, `createdAt` in the body; reorder with a foreign id | Ignored (new id, source `manual`); reorder 422 |
| URLs | `javascript:` (case, tab), `data:`, `file:`, `vbscript:`, user-info, `github.com@evil`, `//evil`, backslash, 401+ characters, `localhost` | 422. Bare `example.test/x` becomes https. A newline is percent-encoded. GitHub: suffix, path, IDN, trailing dot and user-info tricks give 422. The base-resume proposal drops `javascript:`/`data:` contact links (`links: null`) |
| Stored XSS | `<img onerror>`, `<svg onload>`, `{{7*7}}` in every new text field, bullet, skill, link, and in the base resume used for "Fill from my resume" | Profile tabs (About you, Target role, Experience, Projects, Education & certifications, Skills, Resume) and the import review: 0 injected elements, 0 dialogs, payload shown as text, every `href` http(s) or relative. Records are not used by Portfolio, tailoring or AI yet (grep) |
| Validation | Type confusion, future dates, over-long fields, caps, 61-item import | 400 without internals / 422 |
| Auth / CSRF | Anonymous on all 7 new routes; signed-in write without `X-CareerStudio-Client` | 401; 400 |
| Account delete | Avery (6 experience, 4 education, 60 certifications, 202 skill links, 203 skills) deleted via `/auth/delete-account` | Only the guest's rows remain. 0 orphans in all 6 tables and Profiles. The guest clean-up path calls the same `RemoveProfileRecordsAsync` (`AccountManager.cs:143`); not exercised at run time (time-based) |
| Legal pages off | `/privacy`, `/terms`, `/about`, footer | 404, 404, 404, absent |
| `limit` fields | `JobSearchDefaultsDto.Limit`, `NetworkOverviewDto.AiMessagesLimit` | Additive counts on already-protected routes; no sensitive data |
| Outbound | All browser requests | 0 to non-local hosts |

## Onboarding M1 (X-Forwarded-For)
Not affected. No proxy or rate-limit change in this scope. Still open.

## Cleanup
- My processes were stopped by PID (web 22528/22554, API 19487/19982) and the PID files removed. Ports 4103 and 5283 are free.
- Database `CareerStudio_Security3` was dropped. Build output `apps/web/.next/security3` was deleted.
- `next build` had added two `.next/security3` lines to `apps/web/tsconfig.json`. That file had no other changes, so I restored it.
- I did not touch ports 4100/4101/5280/5281.
