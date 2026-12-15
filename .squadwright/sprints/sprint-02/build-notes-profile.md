# Build notes: profile screens (Sprint 02, stories 1-5, frontend)

## What was built
- Seven tabs on the shared `Tabs` (scrolling strip on a phone): About you (with LinkedIn, GitHub, portfolio, website) | Target role | Experience | Projects | Education & certifications | Skills | Resume. The strip is on the labels view and the edit form alike. Suggestions moved inside Skills, beside "Your skills" (a switch).
- Experience, Projects, Education and Certifications: dense list newest first, each row `.is-row` opening its form in place (an in-page card). "+ Add" is not persimmon; the form's Save is the one persimmon action (the page's Edit profile / Save profile is demoted while a form or the fill review is open). Enter submits; leaving with typing asks first; focus goes to the form heading, then back to the row or Add.
- Forms: first step is the required fields plus dates; location, points, company, skills sit behind a "Details" disclosure that opens by itself on an error. Month = month select + year box (works in every browser). Skills picker per job and project: choose from the profile's skills or type a new one (starts at intermediate, also on Skills tab). Projects: freelance, personal, academic, open source; Company, repository and live links, optional "done while working at".
- Education & certifications: two columns from 1000px, a switch below. Expired certifications say "Expired Jan 2023" in words.
- Skills tab: "6 yrs from your jobs and projects (you said 8)", "3 yrs as you entered", "Not yet tied to a job or project" with "Add where used" (goes to Experience), "Used in" first two then "+N more", and a filter "Only skills not tied to a job or project".
- Delete (job or project): the confirm names the skills that go with it (skills with source experience/project named only by this record, matching the server rule), then after the delete the list shows "Add Kafka back as a skill" per removed skill (found by comparing skills before and after; adds it back as the person's own, same level and years).
- Fill from my resume: Resume tab card (shown when a base resume exists) and a button in each empty record tab and a notice when the base resume is newer than the profile. Review in tabs (Jobs, Projects, Education, Certifications, Links); new and changed ticked, same hidden behind "Show N already in your profile"; confirm applies with `If-Match`; never deletes. The upload flow (`ResumeImportCard`) shows the same review inside its existing review and applies records first, then the base resume, then merges details and skills into the form.
- States: empty per tab; 412 (banner, "Reload and keep my typing", form and ticks kept, Save disabled until reloaded); 422 on the field with focus; offline ("Not saved. Could not reach the server. Your entry is still here"); 404 (record gone).
- Record writes return the whole profile: the page keeps its own copy, merges the returned skills into any unsaved About/Skills edits (`mergeRecordChange`) and carries the new ETag.
- Links on `PUT /profile` (always sent; empty = not set), checked in the browser with the server's rules and mapped back from `links.*` errors.
- Copy: About you says "Current company". Experience follows the resume: the row shows "Client: X" only when set, and the form hides the client behind "+ Add client" (open when it has a value) with the hint "The company you were placed at, if you worked through an agency or consultancy". Projects keep "Client". The fill/import review shows "Client: X" the same way. US spelling ("Recognized", see below).

## Files
- New: `src/lib/profileRecords.ts` (+ `.test.ts`), `src/components/profile/{RecordSection,RecordTabs,fields,FillFromResume,SkillWhere}.tsx`, `src/styles/d-profile.css` (imported in `layout.tsx` after `d-legal.css`), `e2e/profile-records.spec.ts`, `playwright.profile.config.ts` (web 4106, API 5286, DB `CareerStudio_E2E_profile`, build `.next-profile`).
- Changed: `ProfileEditor.tsx` (tabs, view/edit panels, record plumbing), `ResumeImportCard.tsx`, `lib/profile.ts` (links in the draft and body, link errors, `notes` on records, "Current company"), `lib/profile.test.ts`, `e2e/profile.spec.ts`, `e2e/fixtures.ts`, `Resumes/ResumeImportManager.cs` (one string).
- Not touched: `globals.css`, `d-*.css`.

## Changes to existing tests (each intended)
| File | Change | Why |
|---|---|---|
| `lib/profile.test.ts` | draft helper gets `links`; round-trip expects `links` (all null) | links are always sent |
| `profile.spec` helpers | `go()` reaches Suggestions through Skills then the "Suggestions" switch; `open()` no longer treats the tab strip as proof of edit mode (strip is on both); `expectSavedView` checks Save profile is gone instead of the strip | seven tabs, Suggestions inside Skills, strip in view mode |
| `profile.spec` first test | tab list is the seven tabs; End key replaced by Home then Skills | Resume is now last |
| `profile.spec` | "See the suggested skills" now expects the "Suggested skills" heading focused | no Suggestions tab |
| `profile.spec` | view-mode checks first open the tab that holds them (Skills, Target role, About you for recruiter details, Resume for the base-resume formatting); skill rows match `^Name Level` (row now also shows years and where used) | labels view is tabbed too |
| `profile.spec` | `resetProfile` also deletes jobs, projects, education, certifications and links | records are part of the profile now |
| `profile.spec:752`, `ResumeImportManager.cs:56` | "recognised" to "recognized" | US spelling (trust developer's request) |
| `fixtures.ts` | `freshAccount` email gets a random suffix | two parallel tests with one label in the same millisecond got a 409 |
| `profile-records.spec` (new file) | project label "Company" to "Client" and row text "Client: Adventure Works"; job test now adds a client through "+ Add client" and expects "Client: Contoso Bank" | owner change: client wording and reveal |
No assertion was loosened or removed. `signup.spec` needed no change.

## Checks run (own config)
- `tsc --noEmit`: no errors.
- Vitest: 25 files passed, 1 skipped; 380 passed, 116 skipped (the skipped are existing).
- `profile-records.spec` (16 tests incl. axe on all seven tabs, labels and edit views, form open and fill review, light/dark x desktop/phone), `profile.spec`, `signup.spec`, `a11y-audit`: pass.
- Full suite: 253 passed, 5 failed. Not mine: 4 in `legal-on.spec.ts` (need the trust config's switch-on build; they fail under any config that builds with legal pages off) and `find-jobs.spec:102` ("a listing leads to interview preparation"; fails alone too; a second job is kept on the second press; Find jobs is another developer's area; not checked against the baseline).
- Test-environment overrides: none of security limits; the config only reuses the standard blanked secrets and raised rate limits of `playwright.config.ts`.

## Not done / decisions
- Reordering (optional): not built; lists are newest first by date.
- Editing items inside the review (backlog story 5): not built; add, then edit in the tab. Ticks only.
- Portfolio "start from profile" reading the new records: not done (backend of `/portfolio/from-resume` not in this task); listed for Sprint 03 or a small follow-up.
- Education graduation needs a month and a year (the API stores `YYYY-MM`); year-only is not accepted.
- "Choose which years to keep" (backlog open question 3): not built; dated first, typed beside, per the owner's decision.
- Stale detection compares the base resume's `updatedAt` with the profile's; the profile's updatedAt moves on any save, so the notice is a hint, not exact.
- Server canonicalizes skill names ("Kafka" becomes "Apache Kafka"); the picker shows what was typed until saved.
- Shots: `.squadwright/sprints/sprint-02/shots/after/` (each tab, the experience form and the fill review; light and dark; desktop and phone).

## Code-review fixes (frontend and e2e)
- **M2:** only new items are ticked to begin with (changed ones and changed links wait for a tick; same ones stay hidden). A changed item shows each differing field, "Now in your profile" and "From your resume"; tick a whole item or single fields (the item box is partly ticked when some are). Apply sends `fields` per changed item as `{ replaceId, key, item, experienceKey, fields }`; absent means blanks only. Skills are never offered as a field (the server only adds them). Copy says saved entries are kept and changed ones are replaced only for ticked fields (n5).
- **M3:** `mergeRecordChange(draft, server, before)` takes every field (links and the person fields) from the server unless the form changed it from the saved version.
- **M4:** `playwright.profile.config.ts` has `outputDir: ./test-results-profile`, its own sign-in file (`playwright.profile.env.ts` sets `E2E_SIGNED_IN`; `playwright.config.ts` reads it, default unchanged) and its own run id; the API server is found by its health URL, not its index (m6, config part).
- **m5:** the three stray rules are inside `@layer screens`.
- **L3:** links are rendered only from the saved profile and only when http(s) (`safeHref`); an unsaved draft is never an `href`.
- **n1:** years show one decimal under five years ("1.9 yrs"); the "(you said N)" comparison rounds.
- **m10:** one skills row is asserted in full in `profile.spec`.
- Not done (not frontend): m1-m3, m4, m7-m9, m11, n2, n3 (backend and tooling).
- Tests added: unit for diff, fields sent, merge, months, `safeHref`; e2e for M2 (unticked, diff shown, only ticked fields sent), M3 (links survive a record save over unsaved edits), L3 (draft never a link).
