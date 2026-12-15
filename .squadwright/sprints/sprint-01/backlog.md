# Sprint 01 backlog (re-planned): Redesign to D, "Soft and colourful"

Base commit `826a222` plus the uncommitted partial tidy. Two frontend developers (dev 1, dev 2) work in parallel after story 1. No backend, API or data change (brief: must not change).
Source of truth: `.squadwright/design/redesign-2/d/` (`tokens.json`, `notes.md`) and `shots/d-*.png`. Decisions: `.squadwright/decisions.md`.
Rules for every story: new sections go in a tab or a column, never a long page. Each pastel keeps one meaning (peach where you are, mint have it, sky info, butter waits for you, rose delete only); persimmon is the main action only. Tilt and doodles stay hero-only.

## How two developers avoid clashes

- **`globals.css` is edited only in story 1 (dev 1) and story 6.** Between them it is frozen.
- Story 1 creates two empty files and imports them once in `layout.tsx`, after `globals.css` (so they win on equal specificity; no `!important`): `apps/web/src/styles/d-shell.css` (dev 1) and `apps/web/src/styles/d-screens.css` (dev 2).
- Each developer writes new D styles only in their own file and edits only the components listed under their stories. No file belongs to both (table below). Shared base (tokens, buttons, inputs, cards, notices, badges, chips) lands in story 1 so dev 2 is not blocked by dev 1's shell work.
- A needed change in the other developer's file is a note in the PR, not an edit.
- Old rules overridden by the new files are deleted in story 6, not before.

| Owner | Files (exclusive) |
|---|---|
| dev 1 | `globals.css` (story 1 and 6 only), `layout.tsx`, `lib/theme.ts` + test, Settings theme control; `src/styles/d-shell.css`; `AppShell.tsx` and nav components; new `components/icons/*`; `HomePage` and hero components; `Settings*`, `Learn*`, `PortfolioEditor`, `InterviewPrep`, `JobEmails` components; `components/Tabs.tsx` (+ test) |
| dev 2 | `src/styles/d-screens.css`; `FindJobs`, `JobsList`, `PositionDetail.tsx`, Tailor panel/preview components; new `components/MatchRing.tsx` and `Avatar.tsx` (dev 1 does not use them); `network/*`, `Profile`, `ResumeLibrary`, `ResumeEditor` |
| Story 6 (dev 1, alone, last) | Everything: tab adoption in dev 2's components, dead CSS in `globals.css`, both `d-*.css` |

## Definition of done (every story)

- No Playwright, axe or TypeScript check weakened (no skip, loosened selector, raised threshold, removed assertion). A selector changes only if role and visible name are unchanged; say so in the commit message.
- Vitest (344 at baseline), Playwright with axe (207, run by hand; browser tests stay out of CI), `tsc` and `next build` pass, counts reported. Each developer runs the full suites before handing over; story 6 runs them after the merge.
- Every existing behaviour, control, label and route intact (e2e by role and name).
- Touched screens: before/after screenshots in `.squadwright/sprints/sprint-01/shots/<story>/`, light, dark (1440x900) and phone (390x844); "before" taken once on `826a222`. If Playwright MCP is unavailable, a Playwright script in `apps/web` (not verified with my tools).
- AA contrast light and dark: axe 0 critical/serious on touched screens (baseline 0 on 24 screens); `prefers-reduced-motion` stops every animation and tilt touched.
- `.squadwright/ux-budgets.json` does not get worse; the two phone exceptions are the only planned change, and only if approved.
- Stop at the milestone for the owner's review. No commit, push or deploy unless asked. Parallel work on one working tree: each developer on their own branch or worktree, merged one at a time (note: not verified how the Architect runs branches).

## Carried over from the old backlog

| Old story | State | Now |
|---|---|---|
| 1 Base definition + scale tokens | Mostly built, uncommitted | Kept as the base; restyled to D in story 1 |
| 2 Calmer primary button, wordmark | Started | Replaced by D buttons (story 1) and wordmark (story 2). Still owed: "Analyse against my profile" quiet except on Match (story 3) |
| 3 Stage follows theme | Mostly built | Superseded by D's peach stage (story 2); `--stage-*` tokens reused or deleted |
| 4 Type scale and font | Not started | Folded into story 1 (Plus Jakarta Sans replaces Inter; decision D1 void) |
| 5 One Tabs and Segmented | `Tabs.tsx` written, unused | Story 6 adopts it; until then screens restyle their current tab CSS |
| 6 Split pattern | Not started | Dropped; each screen keeps its split and fallback |

## Decisions the owner must answer before building

**Card T: 8 themes (Aurora, Ocean, Sunset, Forest, Midnight, Sand, Graphite, Plain) + 3 washes vs D** (blocks story 1).

| Option | What | Effect |
|---|---|---|
| A (recommended) | Keep light/dark. 4 accents recolour the persimmon main action only: Persimmon (default), Ocean, Forest, Graphite. Old ids map: aurora, sunset, sand to Persimmon; ocean to Ocean; forest to Forest; midnight, graphite, plain to Graphite. Washes removed (Settings control hidden) | Pastel meanings stay locked; 4 x 2 = 8 combinations to check. Designers' advice |
| B | Keep all 8 ids; each swaps accent and cream tint; pastels fixed | Nothing disappears from Settings; 16 combinations; looks generic sooner |
| C | One D theme plus light/dark; theme and wash controls removed | Smallest build; removes a Settings feature |

**Card P1: phone, Find jobs.** Mockup puts the search form first; the listing's Tailor button falls below the fold at 390x844 (baseline: above). (a, recommended) record an exception in `ux-budgets.json` (screen, metric `primary_action_above_fold`, decision ref, expiry Sprint 02) with a Sprint 02 story to collapse the search on the phone; (b) keep baseline order, compact form above the listing.

**Card P2: phone, Network.** Mockup puts the contact strip and "Where it stands" first, "Write it" below. (a, recommended) exception with expiry Sprint 02, tied to the open Network cut "open saved person, pre-fill"; (b) keep baseline order. Unanswered means (b). An exception is valid only if approved here with an expiry sprint and a story to remove it.

## Order and parallelism

| # | Story | Dev | Size | Needs | Runs with |
|---|---|---|---|---|---|
| 1 | D tokens, font, theme, base components | dev 1 | L | card T | alone, first |
| 2 | Shell, nav, icons, visitor home hero | dev 1 | L | 1 | 3, then 4 |
| 3 | Find jobs, My jobs, job page | dev 2 | L | 1 | 2 |
| 4 | Network, Profile, Resumes | dev 2 | M | 1 (3 for Avatar/MatchRing) | 2, then 5 |
| 5 | Settings, Learn, Portfolio, Interview prep, Job emails | dev 1 | L | 1, 2 (icons) | 3, 4 |
| 6 | Tabs everywhere, dead CSS cleanup | dev 1 | M | 2, 3, 4, 5 merged | alone, last |

Dev 1: 1, 2, 5, 6. Dev 2: 3, 4. Milestones for the owner's review: after 1 (tokens), after 2 (shell and hero), after 3, after 4+5, after 6.

---

## Story 1 (dev 1): D tokens, Plus Jakarta Sans, theme mapping, base components

As the owner, I want colours, type, corners, shadows and the everyday controls to come from D's token set, so that every screen is a restyle of shared parts.

**Outcome:** the whole app takes D's cream ground (light) and warm dark; buttons (persimmon primary, ink Search, white pill secondary, rose delete), inputs, radio pills, cards, notices, badges and chips are D. Screens may look half-finished until stories 2-5; a milestone, not a release.

**Acceptance criteria**
- Given `layout.tsx`, then Plus Jakarta Sans is served by the app through `next/font` (self-hosted, latin subset, `font-display: swap`, weights 450, 650, 750, 800), Inter is removed, and the browser makes no third-party request. Font bytes reported (mockup estimate ~60 KB woff2; not verified).
- Given D's `tokens.json`, then variables exist once for light and dark (bg, surfaces, lines, text 1-3, primary/hover/onPrimary, ink, focus, five pastels bg/ink/line, shadows 1-3, radii, type scale incl. hero 56 and phone 40, spacing, motion); dark works via `prefers-color-scheme` and `[data-mode=dark]` in the same blocks.
- Given card T, then `theme.ts`, the boot script, Settings and stored prefs follow it; every old stored theme id and wash resolves to a valid value without error (unit test per id).
- Given `src/styles/d-shell.css` and `d-screens.css`, then both exist (empty with a header comment), are imported once in `layout.tsx` after `globals.css`, and `next build` passes.
- Given the base components, then hover lifts 1px, press sinks, focus uses the `focus` token and is visible on cream and white, disabled exists, reduced-motion removes movement; Delete stays rose and in place.
- Given `color-mix()` or `:has()`, then a plain fallback is declared first; browser floor to be confirmed (not verified with my tools).
- Given pastel and primary pairs, then contrast is at least 4.5:1 light and dark (axe 0 on Home, Find jobs, My jobs, Network, Settings).
- Given empty and error states (`.field-msg`, `.notice` errors, empty lists), then legible in both modes. Given a blocked font, the fallback stack is readable and Home CLS is at most 0.05 (measured by hand).
- Definition of done.

**UX budget:** no change; 40px phone heading must not push a primary action below the fold.
**Files:** dev 1 list (`globals.css`, `layout.tsx`, `theme.ts`, Settings theme control, the two new CSS files).
**Risks:** one-off hard-coded indigo/hex look wrong until later stories (list them in the PR); theme blocks are duplicated by design, edit every copy.
**Out of scope:** shell, icons, hero, screen layouts.

## Story 2 (dev 1): Shell, navigation, icon set, visitor home hero

As a visitor and a signed-in user, I want the bars and the first screen in D, so that "start here" is clear.

**Outcome:** top bar with solid wordmark and peach logo tile; floating rounded phone bar (4 + More); inline-SVG hand-drawn icons (find, myjobs, prep, network, learn, portfolio, more, paste, upload, download, arrow; 24px grid, 1.75 stroke, round caps, `aria-hidden`, no package, no image request); the hero as `d-home-visitor.png`: heading with "for each job" in persimmon on a butter underline, lede, Tailor a resume, Sign in, Create an account, free-tailoring note, "no job yet" search card; peach stage with the peeking original, pencil, squiggle, the tailored sheet tilted 1deg (struck words rose, new words mint, "Reworded" sky, "Moved up" mint, Kafka note butter, four tally stickers); below the fold the five tabs as a centred pill track and a mint closing band.

**Acceptance criteria**
- Given the nav, then items, order, routes, `aria-current` and the More menu behave as before; icon-only controls keep their accessible names; the phone bar never covers the last form control.
- Given the home page, then every control, link, label and text it has today exists and works (Tailor, Sign in, Create an account, role search and "Show me jobs", the five tabs, closing call); the 3D scene and its unused CSS/JS are removed; signed-in Home keeps its structure (restyled by story 1 only).
- Given a pointer on desktop, then the sheet leans slightly and settles straight on hover, with one slow idle loop (D3). Given reduced motion, then no tilt, loop or transition.
- Given 390x844, then the Tailor button is above the fold, the heading is 40px, the stage is hidden or reduced to the sheet (decide on the shot), no sideways scroll.
- Given the illustration, then it is decorative (`aria-hidden`) with its text read once for screen readers at most; the hero adds no image request and LCP is no worse than baseline (by hand).
- Given the glass/blur bar, then scrolling stays smooth on a 4x-throttled Chrome trace (attached); if it janks, use a solid translucent colour without `backdrop-filter`.
- Given light and dark, then AA and axe 0.
- Definition of done.

**UX budget:** one filled button in the hero; words above the fold must not rise (trim illustration text, not real copy, if it breaks).
**Files:** dev 1 list: `d-shell.css`, `AppShell.tsx`, nav components, `components/icons/*`, `HomePage` and hero components.
**Risks:** glass/blur performance; illustration words count against the words budget; tilt and doodles must stay in the hero.
**Out of scope:** copy changes, a role field in the hero, nav structure, Portfolio hidden under 1200px (stays).

## Story 3 (dev 2): Find jobs, My jobs (history + Tailor panel), job page

As a job seeker, I want the three core screens in D, so that the tailoring journey matches the hero's promise.

**Outcome:** Find jobs with source rail and listing cards (initials tiles, butter pay, mint matched); My jobs with history first and the Tailor panel as a sheet; the job page with its tabs, flat two-colour match ring, gaps in butter, Reworded/Moved up/waits-for-you markers.

**Acceptance criteria**
- Every control, tab, filter, status, link and message exists and works (e2e by role and name unchanged); no content or order change except phone cases below.
- Given a gap, then it is butter, never red; rose only on delete and danger.
- Given My jobs with the Tailor panel at 390x844, then it is a full-screen sheet with a back control and a footer that stays visible while content scrolls (`overflow: clip`, not hidden; checked in Chrome, Safari, Firefox where available, else report which were not).
- Given the job page, then "Analyse against my profile" is quiet on every tab except Match; only the tab's own action is persimmon.
- Given Find jobs at 390x844, then the order follows card P1.
- Given empty, loading and error states (no jobs, source failed, no profile, nothing tailored yet), then styled and legible in both modes.
- Given `Avatar.tsx` and `MatchRing.tsx`, then both are new, small, accessible (decorative or labelled once), and story 4 may use them after this story lands.
- axe 0 critical/serious on all three screens and the job page's six tabs, both modes. Definition of done.

**UX budget:** no change except P1 if approved.
**Files:** dev 2 list: `d-screens.css`, `FindJobs`, `JobsList`, `PositionDetail.tsx`, Tailor panel/preview components, `Avatar.tsx`, `MatchRing.tsx`.
**Risks:** largest e2e surface; sticky footer depends on `overflow: clip`; Find jobs phone exception.
**Out of scope:** conversion cuts (confirmation from a listing, Tailor on each preview row, collapse search), board bugs.

## Story 4 (dev 2): Network, Profile, Resumes

As a person managing contacts and my profile, I want these screens in D.

**Outcome:** Network contact columns, status pills, Where it stands, Write it; Profile; Resume library and editor.

**Acceptance criteria**
- Every behaviour and control intact (e2e by role and name); visual pass light, dark, phone.
- Given Network at 390x844, then the contact-strip-first order follows card P2.
- Given contacts and companies, then initials avatars use pastel tiles by meaning (not random hue) with no extra accessible name.
- Given statuses with one-off hexes, then they use the five pastel tokens with locked meanings; nothing red except delete and danger.
- axe 0 on every touched screen, both modes. Definition of done.

**UX budget:** no change except P2 if approved.
**Files:** `d-screens.css`, `network/*`, `Profile`, `ResumeLibrary`, `ResumeEditor` (no file shared with story 3 except `Avatar.tsx` read-only).
**Risks:** Network has the most phone layout; scope creep into Network fixes.
**Out of scope:** Network fixes (per-message queries, caps), new Network cuts.

## Story 5 (dev 1): Settings, Learn, Portfolio editor, Interview prep, Job emails

As a person on any other screen, I want the same D look.

**Outcome:** these five screens in D through story 1's base components and `d-shell.css` additions (a screen-specific block per screen, clearly commented).

**Acceptance criteria**
- Every behaviour and control intact; visual pass light, dark, phone.
- Given Settings, then the theme control matches card T and works with saved prefs.
- Given Learn, then the old indigo scene is restyled so no dark stage remains unless the owner approves on the screenshots.
- Given Learn, Interview prep and Job emails one-off hexes (Tailwind classes included), then they become the five pastel tokens with locked meanings.
- axe 0 on every touched screen, both modes. Definition of done.

**UX budget:** no change.
**Files:** `d-shell.css`, `Settings*`, `Learn*`, `PortfolioEditor`, `InterviewPrep`, `JobEmails`.
**Risks:** many screens with little shared structure; Learn's own scenes.
**Out of scope:** new features, Portfolio nav under 1200px.

## Story 6 (dev 1, last, alone): One Tabs and Segmented, dead CSS removed

As a keyboard or screen-reader user, I want every tab strip to behave the same; as the owner, I want tabs to be D's soft pill track everywhere.

**Acceptance criteria**
- The 8 tablists (Find jobs, Interview prep, Job emails, Position detail, Profile, Settings, Network, Portfolio editor) use `Tabs`; no own `onTabKey`, `onKey` or `onPartKey` remains; roving tabindex, roles, `aria-selected`, `aria-controls`, wrap and Home/End unchanged; Vitest covers `nextTabId` and the component (wrap, disabled skipped, Home/End).
- A strip wider than the phone scrolls sideways with a fade cue and the active tab in view (fixes clipped "Interv..." and "Reminders"); `.tab-note` counts show.
- Resume library "Show", Find jobs "Show jobs from" and the Edit/Preview toggles use `Segmented` (`role="group"`, `aria-pressed`) in D's pill-in-pill look.
- No `getByRole('tab', ...)` e2e selector edited (or the commit states why, same visible name).
- Given dead CSS, then selectors unused by any TSX are removed from `globals.css` and both `d-*.css` (list reported) and no later rule redeclares `.btn`, `.card`, `.notice` radius/shadow; computed styles of those three are unchanged.
- Full Vitest, Playwright + axe, `tsc`, `next build` pass after both developers' branches are merged; screenshots of 8 strips and 2 filters, light, dark, phone. Definition of done.

**UX budget:** none; no tab added, removed or reordered.
**Risks:** highest e2e risk (one component per commit, suite after each); deleting a class a rare screen still uses (grep plus screenshot sweep).
**Out of scope:** `.split` layout primitive, bottom-bar items, new tabs.

---

## Risks across the sprint

| Risk | Mitigation |
|---|---|
| `color-mix()` and `:has()` in older browsers | Plain fallback first; confirm browser floor |
| Glass/blur performance on phones | Solid translucent colour unless the trace is clean |
| Two phone screens with the main action below the fold | Cards P1, P2 |
| Pastel meanings spread to decoration; tilt and doodles outside the hero | Meanings written to `.squadwright/design/components.md` in story 1; review rejects |
| Cascade clashes: two new CSS files layered over `globals.css` | Load order fixed in story 1; no `!important`; story 6 deletes overridden rules; each developer checks computed styles of shared controls |
| Merge conflicts on shared tests | Neither developer edits e2e files; changes needed go in the PR notes |
| Partial-tidy files uncommitted | Commit the foundation before dev 2 branches, when the owner allows |

## Still open (not this sprint)

Network fixes and cuts, board bugs, discovery off switch, funnel events (first story of a later sprint), conversion cuts, CI browser tests, `.split` primitive, Tailwind or a component library (ADR 0005). Attention scoring of the D mockups was skipped at the owner's request; run it after story 2 if conversion evidence is wanted. The UX gate stays over budget for most baseline rows (accepted breach for Sprint 01).
