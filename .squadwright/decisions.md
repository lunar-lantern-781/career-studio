# Decisions log

Every decision gate the developer resolved. Newest at the bottom.

| Date | Sprint | Topic | Recommended | Chosen | Note |
|---|---|---|---|---|---|
| 2026-12-14 | Kickoff | Mode | Existing project | Existing project | Onboard sprint first: document as-is, measure a baseline |
| 2026-12-14 | Kickoff | Goal | Improve UX and conversion | Improve UX and conversion | |
| 2026-12-14 | Kickoff | Must not change | — | Stack; hosting and deploy; data and APIs | Look and standing rules carried over from earlier sessions |
| 2026-12-14 | Kickoff | Budget and distribution | $10/month, SaaS | $10/month, SaaS | JSearch price still to be entered |
| 2026-12-14 | Onboard | Sprint 01 plan | A: fix, measure, top 2 cuts | D: Design tidy | Hero follows the theme, one radius/type scale, font decision, one Tabs component and split layout. Network fixes, board bugs, discovery off switch and funnel events stay open (see baseline/code-health.md, baseline/security.md) |
| 2026-12-14 | Onboard | What counts as conversion | Visitor to tailored resume | Visitor to tailored resume | Then account creation |
| 2026-12-14 | Onboard | Browser tests in CI | Yes, before deploy | Not now | Run by hand; revisit if a UX break reaches the live site |
| 2026-12-14 | Onboard | Commit gate | Both, as two commits | Both, as two commits | 45bab00 (onboard), 826a222 (Network, Resumes under Profile, My jobs history first). Not pushed |
| 2026-12-14 | Sprint 01 | Backlog | Confirm; accept gate breach | Confirm; accept gate breach | 6 stories as planned. UX gate over budget is an accepted breach for Sprint 01 only; Sprint 02 takes the attention cuts |
| 2026-12-14 | Sprint 01 | D1 Font | Load Inter, self-hosted | Load Inter, self-hosted | Via next/font (built into Next: fetched at build time, served by the app; no new package, no request from visitors' browsers to Google) |
| 2026-12-14 | Sprint 01 | D2 Flat primary button, solid wordmark | Yes, judged on screenshots | Yes, judged on screenshots | Owner sees before/after (light and dark) before the sprint closes; reverted if not liked |
| 2026-12-14 | Sprint 01 | D3 Hero idle motion | Pointer lean + one slow loop | Pointer lean + one slow loop | |
| 2026-12-14 | Sprint 01 | Look rule | — | Theme and look may change; functionality must stay intact | Owner's words: change the theme and look as well, keep the functionality intact. Replaces 'keep the 3D hero, themes, gradients' as a constraint |
| 2026-12-14 | Sprint 01 | Redesign exploration | — | Explore a redesign (3 directions as mockups) before finishing the tidy | Owner asked to check the redesigning option; Sprint 01 build paused with stories 1 and 3 mostly done, uncommitted |
| 2026-12-14 | Sprint 2 design | Round 1 directions (A Proof, B Marked listings, C Workbench) | A | None: owner wants it more aesthetic | Owner picked styles for round 2: soft and colourful; elegant and minimal; polished modern SaaS. One designer per style, in parallel |
| 2026-12-14 | Sprint 2 design | Redesign direction (round 2: D soft and colourful, E elegant and minimal, F polished modern SaaS) | — (owner choosing by eye) | D: Soft and colourful | Cream, pastels with one meaning each, persimmon for the main action only, rounded heavy headings, hand-drawn line icons. Font Plus Jakarta Sans self-hosted (replaces D1's Inter). Files: design/redesign-2/d/. Attention scoring of the mockups skipped at the owner's request for speed |
| 2026-12-14 | Sprint 01 | Partial design tidy | — | Becomes the foundation for D | Its base styles, scales and Tabs component are kept and restyled to D; Sprint 01 is re-planned as "Redesign to D" |
| 2026-12-14 | Sprint 01 | Redesign plan (6 stories, 2 developers) | Confirm | Confirm | backlog.md re-planned |
| 2026-12-14 | Sprint 01 | Card T: themes | 4 accent colours | 4 accent colours | Persimmon default; recolours the main button and highlights; old theme ids map to the nearest; washes removed; light/dark stays |
| 2026-12-14 | Sprint 01 | Cards P1/P2: phone main action below the fold (Find jobs search first; Network contacts strip first) | Accept until Sprint 02 | Accept until Sprint 02 | Log as ux-budgets exceptions expiring sprint-02 at the UX gate |
| 2026-12-14 | Sprint 01 | Visitor home lower sections in tabs | Tabs, update the test | Keep stacked | Owner's choice; an exception to the tabs-not-long-pages rule for the visitor home only |
| 2026-12-14 | Sprint 01 | Story 7 (added): density pass on Find jobs and My jobs | Find jobs + My jobs first | Owner asked for less space and more content; scope beyond these two not answered yet | Wider page (~1360), slimmer filter column, job cards ~half height, slimmer search bar |
| 2026-12-14 | Sprint 01 | Story 7 scope | — | Add the job page and Network | Owner's request; same density rules |
| 2026-12-14 | Sprint 01 | Story 8 (added): new signed-in Home (setup and Today states) | Build in this sprint or Sprint 02 | Build in this sprint | Developer 1, after the signup.spec task; frontend only, from data the app already has; no invented data (no interview time is stored) |
| 2026-12-14 | Sprint 01 | Back links above page titles | Remove Home, inline the rest | Drop the row but keep another way back | 'Back to Home' removed (logo and bar lead Home); other back links are a small round arrow on the title's line (same accessible name). home.spec and learn.spec now go Home by the logo; a11y-audit keyboard walk waits for loading to finish |
| 2026-12-14 | Sprint 01 | Test changes with the back-row removal | — | — | home.spec/learn.spec go Home by the logo; a11y-audit keyboard walk waits for loading and network idle; jobs.spec:912 scrolls to top before its axe check (tool scroll ignores scroll-padding); Find jobs 'not set up' notice now links to My jobs (was a dead end). For the reviewer and check guard. |
| 2026-12-14 | Sprint 01 | Story 9 (added): whole-row links app-wide | — | Owner's request | Shared .is-row/.row-main pattern in d-shell.css (one link per row, overlay); Home New for you rows open /find-jobs?job=<id> with the description open; dev1 Home/Resumes/Prep/Emails/Learn, dev2 Find jobs/My jobs/Network |
| 2026-12-14 | Sprint 01 | Check guard: theme.spec.ts net -5 assertions | Revert or accept | Accepted | The removed checks covered the background-wash control, removed by the owner's '4 accent colours' choice; replaced by checks that the control is gone and old saved theme ids still resolve and pass axe |
