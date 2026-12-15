# Build notes, developer 1, story 1 (D tokens, font, theme, base components)

## What changed
| File | Change |
|---|---|
| `apps/web/src/app/globals.css` | Token block rewritten to D (light, dark twice by design: system dark + `[data-mode=dark]`), 4 accent blocks, old names kept as aliases (`--accent`, `--border`, `--text-muted`, `--danger*`, `--warning*`, `--success*`, `--shadow`). Colour wash (tokens, html gradient, `.swatch-wash`) and the Midnight/Sand/Graphite-tint blocks deleted. Base `.btn` (pill, 44px, lift 1px, press sink, disabled, reduced motion), `.btn-primary`, new `.btn-ink`, `.btn-quiet`, `.btn-lg`, `.btn-danger` (rose), inputs (14px radius, 1.5px line, focus token), `.notice` (sky/rose/butter/mint), `.badge`, `.card`, `.chip`, `.radio-card` (peach when chosen), headings (750, tight tracking), body 450 / 15.5px. |
| `apps/web/src/app/layout.tsx` | Inter replaced by `Plus_Jakarta_Sans` (next/font/google, latin, swap, variable font covers 450/650/750/800, `--font-jakarta`). Imports `globals.css`, then `@/styles/d-shell.css`, then `@/styles/d-screens.css`. |
| `apps/web/src/styles/d-shell.css`, `d-screens.css` | New, header comment only. |
| `apps/web/src/lib/theme.ts` | 4 themes (persimmon default, ocean, forest, graphite); `LEGACY_THEME_MAP`, `resolveTheme`; `wash` removed from `ThemePrefs`; boot script maps old ids (own-property check, so `__proto__` is safe). |
| `apps/web/src/components/ThemeSettings.tsx` | "Colour theme" shows the 4; "Background colour" control removed. |
| Tests | `lib/theme.test.ts`, `e2e/theme.spec.ts` (see below). |

## Theme mapping (stored value to accent)
| Old id | Now | Old id | Now |
|---|---|---|---|
| aurora | persimmon | midnight | graphite |
| sunset | persimmon | graphite | graphite |
| sand | persimmon | plain | graphite |
| ocean | ocean | forest | forest |
Unknown or missing: persimmon. Stored `wash` is ignored (and not re-saved).

## Tests changed, and why (same behaviour kept)
- `theme.test.ts`: expectations drop `wash`; added one test per old id (8) for the mapping, plus `__proto__`/`constructor` fall back to the default; boot-script test now also checks old ids map (midnight and plain to graphite, sunset to default).
- `e2e/theme.spec.ts`: Aurora label is now Persimmon; the Wash (Subtle/Medium/Rich, Plain-disables-wash) and Midnight `--bg` checks are replaced by "wash control is gone" and a Graphite choice that persists across reload (feature removed by card T). The axe loop over themes x modes now covers the 4 new ids plus the 5 old ids that are mapped (9 x 2), so stored old values are tested end to end. No assertion on mode, persistence, Escape, reset removed.
- Nothing skipped, deleted or loosened.

## Contrast and layout fixes found by axe (not by weakening)
- Persimmon as link/text on its soft tint was 4.4:1. Added `--accent-l-text` (#b03d24) as `--accent` in light; the button stays D's #C4472D (`--primary`).
- Portfolio headline gradient: kept `--brand-gradient` (accent to accent mix) until story 5 restyles it.
- Sticky editor bar covered section buttons at the scroll position Playwright chose (axe target-size). The same kind of accident showed on the Jobs tailor form (rows under the top bar); 160px cleared it. These are scroll-position effects of taller controls, not hidden content. Added `html { scroll-padding-bottom: 160px }` and `.edit-bar .btn { min-height: 36px }`.

## Results (apps/web)
- tsc: clean. Vitest: 354 passed, 116 skipped (baseline 344; +10 new). Playwright full suite (4101/5281): 209 passed, 0 failed (incl. theme 19 and a11y-audit). `next build` ran as part of the Playwright web server.
- Font: variable woff2 size is reported in the handoff if measured (not verified with my tools if blank).

## Known, for later
- Hero stage, Learn banner and scenes still use the old dark `--stage-*` palette (derived from the accent) until story 2/5.
- `color-mix()` and `:has()` have no plain fallback in some old rules; the new base rules declare plain values first where they matter. Browser floor not verified.
- Input borders use D's `--line-strong` (#D6C7B6), below 3:1 against cream; this is D's spec (axe does not test it). Flag for the owner.
- Hex values left in old rules (indigo, etc.) were not hunted; story 6.
- `signup.spec.ts:155/:170` failed in two full runs and passed in the third with no change to them; treat as order/timing flaky (not investigated).

# Stories 2 and 5 (developer 1)

## Story 2: shell, icons, visitor hero
| File | Change |
|---|---|
| `components/icons/index.tsx` (new) | Hand-drawn inline-SVG set: find, myjobs, prep, network, learn, portfolio, profile, more, paste, upload, download, arrow, cog, contrast; `LogoMark`. All `aria-hidden`, no package, no request. |
| `AppShell.tsx`, `SettingsMenu.tsx`, `AccountMenu.tsx` | New icons; logo mark is the D sheet-and-tick on a peach tile. Items, order, routes, `aria-current`, names unchanged. Wordmark text stays "CAREER STUDIO" (e2e asserts it); D's mixed-case wordmark not adopted. |
| `HeroProof.tsx` (new), `HomeEntry.tsx` | Visitor hero as D: heading with "for each job" in persimmon on a butter scribble, peach stage, tailored sheet tilted 1.2deg, struck/new/Reworded/Moved up/butter Kafka note, four tallies. Decorative (`aria-hidden`), pointer lean (max 3deg) settles straight on hover, one slow 9s drift; none of it under reduced motion. Step cards get icons; the closing is a mint band. |
| `HomeScene.tsx` | Deleted (3D scene). Signed-in Home hero is now a text-only peach panel (structure unchanged). The scene's CSS in `globals.css` is now dead: left for story 6. |
| `styles/d-shell.css` | Solid bar (no blur), peach active pill, round icon buttons, tighter tablet bar (761-1180) so name and seven places still fit, floating rounded phone bar, hero, tiles, look cards, closing, signed-in hero. |

Decisions/deviations to confirm:
- The landing sections stay stacked (steps, tiles, look, promises, comparison, FAQ, close), not D's five tabs: `guest.spec.ts` asserts the exact heading list and visible content, so tabs would need that test rewritten. Decision card for the owner: adopt tabs and update that test, or keep stacked.
- No "no job yet" role search on the hero: the app deliberately removed it (e2e asserts it is gone); Find jobs has it.
- Phone: hero picture hidden below 760px; Tailor button above the fold at 390x844 (shot). Phone bar keeps today's items (no "4 + More": nav structure is out of scope).
- Not measured with my tools: 4x-throttled scroll trace (the bar has no `backdrop-filter`, so there is nothing to jank), LCP.

## Story 5: Settings, Learn, Portfolio editor, Interview prep, Job emails
- Settings, Interview prep, Job emails, Portfolio editor: already D through story 1's base; checked light, dark, phone. Their underline tabs become D's pill track in story 6.
- Learn: banner is a peach panel with white stat tiles (no dark stage). Course cards and icons use pastels via `--course`, `--course-bg`, `--course-line` (`learn/courseLook.tsx`: the 8 one-off hexes are gone; rose is not used for courses). Lesson scenes sit on a light stage; part kinds map to sky/peach/mint/butter, risk/down to rose (danger). "Problem" steps are butter, not red.
- Overrides live in `d-shell.css` ("Learn" and "Lesson scenes" blocks). The `--stage-*` tokens are redefined light at `:root`.

## Results (apps/web, standard config 4101/5281)
- tsc clean. Vitest 354 passed, 116 skipped.
- Playwright full run 207 passed, 2 failed: `signup.spec.ts:155` and `:170` (flaky in my earlier runs too; they need the profile import notice, Profile is developer 2's story 4). Earlier runs in this stage also showed target-size/contrast hits in `.resume-row` and `.find-note` (developer 2's in-flight files); not present in the last run.
- Test changes this stage: none.
- Screenshots: `shots/after/` (home-visitor, home-signed-in, settings, learn, lesson, lesson-caching, interview-prep, job-emails, portfolio-editor; desktop and phone, light and dark; the old `theme-*` files in that folder are not mine). Taken with reduced motion, from a temporary Playwright script (deleted).


# Story 6 (developer 1): one Tabs and Segmented, dead CSS removed

## Tabs
- All 8 tablists now use `components/Tabs.tsx`: Find jobs (visitor), Interview prep, Job emails, Position detail, Profile, Settings, Network, Portfolio editor (`wrap`, 7 parts). No `onTabKey`, `onKey`, `onPartKey` or `onSectionKey` remains; keyboard (arrows with wrap, Home, End, roving tabindex) lives in `nextTabId`/`useTabKeys`. Tab and panel ids, `aria-controls`, hash behaviour, counts (`.tab-note`, including "N new" and "0") unchanged; callers that focus a tab after a jump still do, via `tabRef`. No `getByRole('tab')` e2e selector was edited.
- Look: D's pill track in `d-shell.css` (replaces the underline tabs in `globals.css` and `.d-tabs` in `d-screens.css`). A strip wider than its space slides sideways, with a fade at the edge that has more and the chosen tab kept in view.
- Segmented (`role="group"`, `aria-pressed`, pill in pill, class `tabs segmented`): Resume library "Show", Find jobs "Show jobs from", Edit/Preview in the resume editor and the portfolio editor, Preview/Change something in the tailored preview. The tailored preview's two buttons lost their `btn btn-sm` look (now the shared Segmented look).
- Vitest: new `components/Tabs.test.ts` (7 tests: wrap, Home/End, disabled skipped, other keys; markup of tablist, roving tabindex, zero note; Segmented). The environment is node, so the component is checked as server-rendered markup, not clicked.

## Dead CSS removed from `globals.css` (57 rules, none used by any TSX/TS/e2e file)
Families: change-* (3), home-* (27), landing-* (3), learn-* (10), sidebar-* (4). Includes the glass home scene (`home-scene`, `home-orb`, `home-pane`, `home-line`, `home-chips`, `home-ring`, `home-bars`), the old sidebar account pill (`sidebar-account`, `-avatar`, `-who`, `-signout`), `learn-steps-nav`, `learn-areas`, `learn-planned`, `change-*`, `landing-results`, `landing-column`. Kept on purpose: `docx-wrapper` rules (class written by the docx preview library at run time), all `is-*` and `tone-*` state classes and `pf-*` design classes (built from template strings). Full list in the commit diff.
Also removed: the underline-tab rules (`.job-tabs*`, old `.tabs`, `.tab-note`, `.pf-tabs`, `.toolbar .tabs` in `d-screens.css`), the two old `.btn-lg` and one old `.btn-quiet` blocks that overrode the base `.btn-lg`/`.btn-quiet` later in the file, and the old `.tp-panes` accent rule. `.btn`, `.card` and `.notice` base rules have no later radius/shadow redeclaration left (variants like `.card.home-start` remain, they are different components). Computed styles of those three were not diffed by script (not verified beyond the suite and screenshots).
`display: none` rules for the Edit/Preview groups now read `.tabs.edit-panes` etc. so the shared `.tabs` look does not un-hide them on wide screens (caught by e2e).

## Results (apps/web, standard config 4101/5281)
- tsc clean. Vitest: 361 passed, 116 skipped.
- Playwright full run: 208 passed, 1 failed, 0 skipped by me: `signup.spec.ts:170`. Run on its own, `signup.spec.ts:155` and `:170` both fail. They do not fail on tabs: both need the "resume waiting" notice, which is in the profile editor's Resume tab, but an account that already has a saved profile opens the read-only view (`Edit profile` button) instead. They passed in some earlier runs, when the shared e2e account had no saved profile yet, so they depend on database state left by other specs. Not verified on the baseline commit. No test that failed once then passed on rerun in this stage.
- Screenshots refreshed in `shots/after/`: interview-prep, job-emails, portfolio-editor, network, profile, resumes, find-jobs-visitor (desktop and phone, light and dark). Not captured: the job page's strip and the Find jobs "Show jobs from" filter (need seeded data).

# signup.spec.ts:155 and :170: cause

- Checked out `826a222` in a temporary worktree (removed since), standard config 4101/5281, same E2E database: `signup.spec.ts` gives 6 passed, 2 failed, the same two (`:155`, `:170`). So they already failed before this sprint; the redesign did not cause them.
- Cause: both tests open `/profile` as the shared signed-in e2e account and expect the "resume waiting" notice, which lives in the profile editor's Resume tab. `ProfileEditor` opens in the read-only view whenever the saved profile is not empty (`setMode(isEmptyProfile(next) ? "edit" : "view")`), and other specs (profile.spec) save a profile for that account. After one such run in the persistent E2E database the two tests fail every time; on a fresh database they pass. That is why they passed in some earlier runs and failed in others.
- Left as is, per the instruction. A fix would be a test-setup change (each test creating a fresh account with an empty profile, or clicking Edit profile first); not done.

# Story 8 (developer 1): the new signed-in Home

Files: `components/HomePage.tsx` (rewritten), `HomeNewJobs.tsx` (now a column/row component), `HomeJobEmails.tsx` (link no longer filled), `icons/index.tsx` (+check), `styles/d-shell.css` (`hm-*`), `e2e/home.spec.ts`. Dead Home rules removed from `globals.css` (48) and `d-shell.css` (5).

## Behaviour
- Two states from what the person has done (role or 3+ skills, base resume, a first job): **Setting up** (greeting, one peach card whose only filled button is the next step, the three steps beside it with a 3-segment bar, "Later, if you like" lesson line, the new jobs as cards) and **Today** (greeting line with counts, applications strip Saved > Applied > Interviewing > Offer, "Needs you" beside "New for you", tabs on a phone). One filled button per state.
- Needs you uses only data the app has: interview-stage jobs ("Prep ready" or "Prep not started", from `hasPrep`; no date or time shown), reminders due today or overdue (`api.reminders`), saved jobs with no tailored resume. Order: interviews, reminders, untailored saves. First item carries the filled button. Links: job items to `/jobs/<id>#prepare` or `/jobs/<id>`; reminders to `/network#contact=<id>`.
- Nothing waits: "Nothing waits for you today", and the filled button moves to the first "Tailor my resume" in New for you (or to "Tailor a resume" in the column when there are no new jobs).
- The page always renders its h1 (greeting) while loading and when loading fails; the loading skeleton and the unreachable-server notice are as before. The job-emails notice and the "Learn next" region are kept (their specs unchanged).

## Assertions changed in `home.spec.ts`, and why (each from an owner-approved design change)
| Before | Now |
|---|---|
| h1 "Welcome back, Avery" | h1 "Good morning/afternoon/evening, Avery" (greeting with the first name) |
| "Where to go" nav with four tiles | asserted gone (tiles repeated the top navigation) |
| "Your base resume" card | removed (the resume is on Profile and Resumes) |
| Stage counts 2,1,2,1,1 incl. Closed, and the open-applications list with a "Next for ..." link per job | strip of four links with counts and small lines (2 Saved, 1 not tailored yet; 1 Applied; 2 Interviewing, 1 with prep ready; 1 Offer); per-job next steps now appear as Needs you items (interview, follow-up, untailored save) and are asserted with their links |
| Region "New jobs for you", button "Tailor to this job: X at Y" | region "New for you", button "Tailor my resume for X at Y" (list label "New jobs for you" kept); Check today's jobs, "See all 9 in Find jobs", search made once with the same query: unchanged |
| Final click on "Tailor a resume" | replaced by a new test: when nothing waits, the one filled button is the first new job's "Tailor my resume" and it opens the form with the title field focused |
| "Welcome", "Upload your resume" hero, Get started with 4 steps | greeting, "Step 1 of 3" card with "Open your profile" filled, "Getting set up" with three steps (Say what you do, Add your resume, Add your first job), "(next)" / "(to do)" / "(done)" for screen readers |
New assertions: exactly one `.btn-primary` in main in each state; next step is the main action; Needs you items link to the right job or contact; phone tabs show one column at a time, with wrap-round arrow keys; no a11y violations in each state. Nothing skipped or deleted. `a11y-audit`, `error-states` and `guest` specs are untouched.

## Left out for lack of data (proposals)
- Interview date and time ("Tomorrow, 10:00", "Next: tomorrow"), video-call details: no such field exists.
- "Recruiter wrote on Friday" with the message quote and "Write a reply": only the job-emails count exists (kept as its own notice); a per-recruiter reply item needs a message-level "unanswered" signal from the Network API.
- "Latest on 11 Dec" under Applied: positions carry no applied date.
- "8 of 10 of your skills": listings carry matched skill names, not a count against the profile; shown as "Names your skills: ...".
- "Save for later" on job cards (setup step 3 completing on save): no such action; cards offer "Tailor my resume". "Paste it as text instead": no such flow.
- Stage links all go to My jobs (no stage filter in the address).
- Leftover `home-*` rules still used elsewhere were kept.

## Results
See the hand-off (full suite on the standard config).

# Story 9 (developer 1): whole rows are clickable

Pattern from `d-shell.css` ("Whole-row links"): `.is-row` on the row, `.row-main` on its one main link; its `::after` covers the row, other controls sit above and keep their own action.

| Screen | Row | Main link |
|---|---|---|
| Home, Needs you | each item | the title link (`n.href`) |
| Home, New for you (column and setup cards) | each listing | title, now a link to `/find-jobs?job=<id>` (the deep link is developer 2's) |
| Resume library | active rows (archived rows have no open action, so no row link) | the name link |
| Interview prep, My preparations | each row | the name link to `/jobs/<id>#prepare` |
| Job emails | each lead card | "Show the email", which is that row's one open action (see below) |
| Learn | course cards with lessons (coming-soon cards have no link) | the course title; lesson rows were already whole-row |

Findings while building:
- A `.btn` cannot be the row's main control: globals make `.btn` lift on hover (`translate`), and a translated element becomes the containing block of its `::after`, so the row-wide area shrank to the button as soon as the pointer was on it (a click on the row's empty space then hit nothing). Job emails therefore uses a plain `.lead-toggle` button (same look as a small button, no lift) as `.row-main`. `.is-row .row-main` is also forced `position: static`, because a zero-weight rule in globals sets `.btn` to `relative`.
- Text of an opened email or a prepared reply sits above the row link, so it can be selected without toggling.
- Not changed: the applications strip; Find jobs, My jobs and Network rows (developer 2).

Tests: new `e2e/whole-rows.spec.ts` (Home Needs you and New for you; Resumes; Interview prep; Learn) clicks the row's own empty top edge and expects the item to open, and checks that a control inside does only its own action (Tailor my resume, the resume's More actions button, Start/Continue). `job-emails.spec.ts`: one new test (row click opens the email; "Not for me" only dismisses). No existing assertion changed.

# Story 11 (developer 1): code review and security fixes

## Test stability
| Item | Done |
|---|---|
| M4 | `e2e/fixtures.ts`: a worker-scoped fixture registers `browser.tests+w<workerIndex>-<runId>@example.test` (runId from `E2E_RUN_ID`, set in `playwright.config.ts`), saves its signed-in state for the worker, overrides `storageState` for every test, and deletes the account when the worker ends. All specs import `test`/`expect` from `./fixtures` **except `find-jobs.spec.ts` and `network.spec.ts`** (developer 2's files in progress): they still use the old shared account from `auth.setup.ts`, which now only they read. `freshAccount(page, label)` registers a brand-new empty account for a spec that needs one. |
| M5 | `signup.spec.ts` "The resume uploaded when signing up": each test starts as a fresh account (empty profile, so the editor opens in edit mode), and deletes it afterwards. Assertions unchanged. |
| M3 | Row clicks in `whole-rows.spec.ts` and `job-emails.spec.ts` are `row.click({ position: { x: 40, y: 3 } })` after `pageReady(page)`. The test found a real defect: the row-wide `::after` had `border-radius: inherit`, which took the pill radius of a button main control and left the row's top corners unclickable; removed. |
| m11 | The axe helper emulates reduced motion and moves the mouse to 0,0 before measuring. |
| m13 | `a11y-audit` no longer uses `networkidle`: `pageReady` waits for no `[aria-busy=true]` and no "Loading" status. No `data-ready` attribute was needed. |
| m12 | `theme.spec` asserts `--primary` per accent and mode (Ocean dark, Graphite dark in the settings test; the expected accent for every stored id, old ones included, in the axe loop); `wash` removed from the init script. |

## Product
- m1: the phone tabs on Home exist only when the New for you section renders; on a phone both sections are `role="tabpanel"` labelled by their tab. (Small prop `panel` added to `HomeNewJobs.tsx`, developer 2's file: please keep it when merging.)
- m2: reminders have three states. While unknown or failed the page says "Checking what needs you" / "Follow-ups could not be checked" (with a Try again notice) and never "Nothing waits"; the filled "Tailor a resume" waits for a settled "nothing".
- m3: leftover Needs-you items link per place: "N more in My jobs" and "N more in Network" (`/network#reminders`).
- m4: each Needs-you row has one link, its title; the action is drawn as a button that is not a link. The assertion in `home.spec.ts` that the row has a second "Tailor my resume" link became "each row has exactly one link"; the title link's href was already asserted.
- m6: a second click on a job email while it loads does nothing.
- m7: `Tabs` gives the tab stop to the first enabled tab when `value` is not an enabled tab (`focusableTabId`; 3 new Vitest cases).
- m10: whole-row cards (resume and prep rows, Learn course cards) no longer move on hover; shadow only.
- m5: `.lead-what` and `.hm-d` are selectable (above the row link, sized to their text so the rest of the row still opens it).
- n3: `Tabs` re-measures its edge fade with a `ResizeObserver`. n5: plain `background-color` before the `color-mix` hover tint.
- New tests in `home.spec.ts`: follow-ups failing (no "nothing waits", no tabs without a New section) and the per-place overflow links.
- S1-L1: `src/fonts/PlusJakartaSans-latin.woff2` (the latin variable file, 27 KB, from the previous build) and `src/fonts/OFL.txt`; `layout.tsx` uses `next/font/local`. The build no longer contacts Google. Latin only, as before.
- Left for Sprint 02: m9 (`@layer`).

## Results
Vitest 364 passed, 116 skipped. Full Playwright runs on 4101/5281: see the hand-off.

## Back arrow restored (owner, during story 11)
- `AppShell` renders `<BackLink href="/home" to="Home" />` again for `/jobs`, `/find-jobs`, `/interview-prep`, `/network`, `/portfolio`, `/profile`, `/settings`, `/job-emails` (`TOP_PAGES`); `LearnCatalog` has it beside "Learn" inside the banner's title line. Home has none.
- Checked on all nine pages at 1440 and 390 wide, including My jobs and Network (buttons or a count line at the right of the head): the round arrow sits on the title's line (arrow centre within 4px of the title's centre on desktop; on a phone the 44px arrow is 8px lower than the title's centre) and the heading text stays beside it.
- `home.spec.ts` and `learn.spec.ts` click "Back to Home" again (the original journey); the logo check stays as an extra in `home.spec.ts`.

## Further fixes found by the per-worker accounts
- Each worker account is seeded with a base resume (the old shared account had one after the first profile spec); `jobs.spec` 709/926/1050 depended on it. Specs that need an empty account use `freshAccount`.
- `editor.spec` "server cannot be reached": the axe check now runs from the top of the page, because the bar at the foot of the editor covered a button lower down (the same sticky-bar effect as before). No assertion changed.

## Profile edit mode: back arrow (owner bug, during story 11)
- `AppShell` takes `back={false}`; `ProfileEditor` passes it while a saved profile is being edited and draws its own round arrow beside the title, "Back to your profile". It uses the Cancel path (confirm "Discard changes?" when there are unsaved edits, otherwise back to the view). View mode keeps "Back to Home"; a new empty profile, which opens in edit mode with no view behind it, also keeps "Back to Home". Edit mode is not tied to the URL, so no routing was added.
- Two new tests in `profile.spec.ts` (view/edit/dirty path, and the empty-profile path with a fresh account). **Not run**: see below.

## Test runs (standard config 4101/5281) and what is not verified
| Run | Tree | Result |
|---|---|---|
| 1 | with back arrows restored | 226 passed, 0 failed |
| 2 | same, plus the coordinator's account-menu change | 225 passed, 1 failed: `dashboard.spec:163`, axe `target-size` on `#search` |
| 3 | same as 2 | 226 passed, 0 failed |
- Not three clean runs. `dashboard.spec:163` failed once in the full run and 4 of 10 times when repeated alone; a second repeat of 6 and an instrumented one passed, and I could not find the cause (the search box is not covered by the new back arrow: measured 46px below it). It is a new flake or an old one made visible by the helper change (mouse to 0,0, reduced motion); not investigated further.
- After run 3 Docker stopped answering (`docker ps` hangs), so the API could not start ("Timed out waiting 180000ms from config.webServer"). The profile back-arrow change and its two tests, and a fourth full run, are therefore **not verified with my tools**. `tsc` is clean and Vitest is 364 passed, 116 skipped (the new profile tests were written, not executed).
- The first attempt at runs 2 and 3 failed to start because a backend change in the working tree (a new EF migration) was half-made; unrelated to the web code.

### Update after Docker came back
- `profile.spec.ts` + `dashboard.spec.ts` on the standard config: 20 passed, 1 failed. The two new profile back-arrow tests were among the passes. The one failure (`profile.spec:497`) came with `ENOENT` errors on Playwright's `test-results` folder, meaning another process was using or clearing the same folder and ports at that time (a repeat then got `ECONNREFUSED` on 5281). Treat it as environment contention, not a product failure; not re-verified.
- Still outstanding: three clean full runs in a row, and the cause of the one `dashboard.spec:163` `#search` flake.
