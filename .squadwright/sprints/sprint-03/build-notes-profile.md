# Build notes: story 6, the five profile cuts (Sprint 03)

## What changed
1. **Project Type defaults to Personal** (`blankProject`, no empty option). Save works with Type untouched.
2. **Fill review**: fields where the resume says nothing are left out. A changed item's field is ticked only when the profile's value is empty (filling a blank loses nothing); a field that would replace a value waits for a tick. An entry with nothing left shows "Nothing changes" with no checkbox and is never applied. New items stay ticked; same items stay hidden. The `fields` list is sent as before.
3. **Forms**: the form's own arrow is gone (Cancel is the one exit; the page arrow is untouched). Save and Cancel sit in a bar that is sticky above the floating bottom bar on a phone. Delete moved into a "More" disclosure at the end of the form, still confirming first and still naming the skills that go with it.
4. **Header**: "Profile", one line ("Resumes start from what is here.", edit and view), the Edit profile button. "Your resumes" and "Your portfolio" are quiet links at the bottom of the Resume tab (labels view). Tab content starts at about y=190 at 390x844.
5. **One card, "Fill from a resume"** (`profile/FillCard.tsx`): the saved base resume first (one-line explainer, "Fill from my resume"), "or upload another resume" as a link (edit mode only; shown straight away when there is no saved resume), "What is kept?" in a disclosure. A resume waiting from sign-up still shows at once. The AI disclosure is kept next to the file box. The result names the tabs it filled as links ("Experience (1)", "Projects", "Education & certifications") and opens them. `ResumeImportCard` and `FillFromResume` render without their own card (`bare`).
- No empty-profile auto-fill (owner: always review).
- Back-arrow lines in `ProfileEditor.tsx` unchanged.

## Files
`lib/profileRecords.ts` (default kind, hidden Not-set diffs, `defaultChecked`, `rowTicked`), `components/profile/{RecordSection,RecordTabs,FillFromResume,FillCard}.tsx` (new `FillCard`), `components/ResumeImportCard.tsx`, `components/ProfileEditor.tsx` (header, Resume tab, `openTab`), `styles/d-profile.css` (inside `@layer screens`), tests below.

## Test changes made on purpose
| File | Change | Why |
|---|---|---|
| `lib/profileRecords.test.ts` | project-type error test sets kind "" first; the apply test ticks a field of a changed item (needs the profile record to compare); new tests for default Personal, hidden Not-set fields, blank-fill ticks, Nothing changes | cuts 1 and 2 |
| `profile-records.spec` | `experience-back` click replaced by Cancel and an assertion that no arrow is in the form | cut 3 |
| `profile-records.spec` | the three delete flows open "More" first (helper `openMore`) | cut 3 |
| `profile-records.spec` | project Type: starts "personal", option list loses "Choose a type" | cut 1 |
| `profile-records.spec` | upload test clicks "or upload another resume" first | cut 5 |
| `profile.spec` | first test expects heading "Fill from a resume" and the upload link instead of "Start from your resume"; upload tests go through helper `resumeFile` (opens the link when it shows); the "not sent anywhere or stored" check runs after the link | cut 5 |
No assertion was loosened. New e2e: one per cut (cut 5 twice: with and without a saved resume), including the axe check on the form with More open (phone) and the merged card; the existing axe loop over all tabs, light and dark, desktop and phone, still runs.

## Checks (own config, web 4106, API 5286, database over the relay)
- tsc: no errors. Vitest: 387 passed, 116 skipped (existing).
- `profile-records.spec` + `profile.spec`: 57 passed, 0 failed. `a11y-audit` + `signup`: 48 passed, 0 failed. Earlier in the session the API would not start for a few minutes (EF pending-model-changes error from the backend developer's work in progress); it started on retry. Not run: the full suite.
- Shots: `.squadwright/sprints/sprint-03/shots/after/` (44: each tab, experience form with More open, project form, fill review; light and dark, desktop and phone).

## Not done
- The Fill done links are in the base-resume flow only; the upload flow's result still names tabs in words.
- Bottom offset of the sticky Save bar (92px) is fixed to the floating bar's height; if that bar changes size the offset needs updating.
