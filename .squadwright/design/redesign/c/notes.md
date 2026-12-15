C, The workbench: a calm three-pane workspace (places on the left, your list in the middle, the job open beside it) so the hunt feels like working through an inbox, not flipping between pages.

## The idea
- **A left rail replaces the top bar.** All eight places stay (Find jobs, My jobs, Interview prep, Network, Learn, Portfolio; Profile and Settings at the foot of the rail), and each carries its live count: "My jobs 4", "Network 2 due".
- **List pane + detail pane on every working screen.** Find jobs: the search beside the results. My jobs: the history beside the Tailor panel. A job page: your other jobs in a narrow list beside the job, so you can switch jobs without going back. Network: contacts beside the open contact.
- **White panes on a cool grey canvas**, one sans (Instrument Sans) set in weights, one green accent that means "moving forward" (the one primary action per view, match figures, the current place). Gaps are amber-brown. Tabs are a segmented strip, not underlines.
- Clearly different from A (paper, serif, vermilion, tracked changes) and B (newsprint, condensed type, yellow highlighter): no print metaphor, no display face, no top bar.

## Why it fits this product
- The core work is comparing one job against a list (which listing, which saved job, which recruiter). Mail clients and trackers solved that with panes; job seekers already know them.
- The brief's main leak is the hand-off from a listing to the Tailor form. With the panes, the Tailor panel opens beside the list and the job you picked stays in view.
- Counts in the rail (reminders due, jobs) put the "what is waiting for me" question everywhere, without a dashboard.

## What changes most for users
- **One filled button per view.** Today's job page has 2 to 4. Here: Apply (green), then Reply / Find recruiters as outlined buttons, Analyse again and Delete as quiet links. Delete turns red only on hover.
- **Job page:** the match score is the largest thing in the header; Match shows have / gaps / notes as three columns, with nothing below the fold to scroll for.
- **Network:** the person list comes first, with due reminders marked; "Add someone" is a button that opens the form in the detail pane instead of a form that fills the page.
- **Phone:** the rail becomes a slim top bar; a floating bottom bar of 4 + More. Find jobs folds the search into a one-line summary with "Change search", so the first listing shows above the fold.
- Moved, not removed: header stats ("0 contacts · 0 reminders due") became small labelled chips; the "Not analysed" badge is a pill; "Back to Home" became a breadcrumb.

## Risks
- A 232px rail costs width at 1280 and below: needs a collapsed icon-less rail (labels only, 64px) between 900 and 1280. Not mocked.
- The job page's list pane needs My jobs data on the job route (one extra fetch, already available from the jobs API).
- Instrument Sans must be self-hosted (no CDN); until then the fallback is Avenir Next / Segoe UI, which shift widths slightly.
- Green as the only accent reads as "good": an error or a destructive confirm must never use it (use the danger red, shown on hover/confirm only).
- Field borders reach 3:1 on panes but 2.9:1 directly on the grey canvas: fields must always sit inside a pane (they do in every mockup).

## Build size against the current code: **M**
- Shell: `AppShell.tsx` top bar becomes a rail (same links, plus counts) and the phone bar restyles: S.
- Tokens: replace colours, type, radii in `globals.css`; most components restyle through classes: M (the CSS is large).
- Layout: list/detail grids already exist for My jobs and Network; adding the jobs list pane to `PositionDetail.tsx` and the phone search summary in `FindJobs.tsx` is new markup: S each.
- No new dependencies; no route or flow changes.

## Files
`c/home.html`, `c/find-jobs.html`, `c/my-jobs.html`, `c/job-match.html`, `c/network.html`, shared `c/c.css`; add `?dark` to any URL for dark mode (or use the Light / dark control). Screens: `shots/c-<screen>.png` (1440 light, full page), `-dark.png` (1440 dark), `-phone.png` (390 light, first viewport).
