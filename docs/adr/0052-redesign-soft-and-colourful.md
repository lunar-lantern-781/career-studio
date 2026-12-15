# 0052: Redesign to "Soft and colourful" (direction D), denser lists, a new signed-in Home and whole-row links

- Status: accepted (Sprint 01 of the Squadwright onboarding)
- Date: 2026-12-14

## Context

The goal set at kickoff was to improve the experience and the conversion from visitor to tailored resume. The
baseline measured screens that asked for a lot of attention: several filled buttons competing, long pages, a
signed-in Home that repeated the navigation, and job lists where only about one and a half jobs fitted on a
screen. The owner rejected a first round of redesign directions as not aesthetic enough, chose **D, Soft and
colourful** from a second round, and said the look may change freely as long as every feature keeps working.

## Decision

### Look
- **Tokens:** a cream page, warm ink, one persimmon colour for the single main action on a screen, and five
  pastels (peach, mint, sky, butter, rose) that each keep one meaning: mint for matched skills and done,
  butter for pay and things waiting for a yes, sky for information, rose for danger, peach for the current
  place and highlights. Plus Jakarta Sans, loaded through `next/font` (self-hosted, no request to a font service).
- **Themes:** four accents (persimmon, ocean, forest, graphite). The older saved theme ids map onto them, and
  the separate background-strength control is gone.
- **Files:** `src/styles/d-shell.css` (frame, shared components, Home, Learn) and `src/styles/d-screens.css`
  (Find jobs, My jobs, job page, Network, Profile, Resumes), loaded after `globals.css`. Old names stay as
  aliases, and dead rules were removed from `globals.css`.
- **Shared components:** `Tabs` and `Segmented` (one keyboard model for every tab strip), `Avatar`,
  `MatchRing`, a hand-drawn icon set, and `HeroProof` (the visitor hero, replacing the 3D scene).

### Layout
- **Denser lists:** Find jobs, My jobs, the job page and Network use up to 1360px. Job cards are about half
  as tall (three or four on a screen instead of one and a half), and the filter column is slimmer. Touch
  targets stay at least 44px on a phone, and body text stays at least 14px.
- **No back row:** "Back to Home" is gone (the logo and the top bar lead there). The links one level up
  (a job to My jobs, Resumes to Profile, a lesson to its course) are a small round arrow beside the title.
- **Whole rows are links:** a row or card that opens one thing is clickable all over (`.is-row` on the row,
  `.row-main` on its one link, whose `::after` covers the row). Buttons inside keep their own action, and
  keyboard and screen-reader users still meet one link per row. Found recruiters who are not saved are
  deliberately not row links, because a stray click must not save someone.
- **Signed-in Home:** two states. *Setting up* shows a greeting and only the next unfinished step as the
  main button. *Today* shows applications by stage, then "Needs you" (interviews and their preparation,
  follow-ups due, saved jobs not yet tailored) beside "New for you" (new listings for the role, each opening
  in Find jobs through `/find-jobs?job=<id>` without spending a search). It uses only data the app already
  stores: there is no interview date or time, so none is shown.
- **Visitor Home:** the lower sections stay stacked. This is the owner's exception to the
  tabs-or-side-by-side rule (ADR 0049).

## Consequences

- No server, data or API change, and no new package or paid service.
- Tests were updated where the owner removed something on purpose: the Home tiles and "Welcome" hero, the
  background-strength control, and "Back to Home". Each change is listed in the sprint's build notes and
  in `.squadwright/decisions.md`. Two tests now wait for a page to settle before checking it.
- Known, not caused by this work: `signup.spec.ts:155/:170` fail once the shared test account has a saved
  profile, and several browser tests are timing-sensitive when the whole suite runs together (a different
  test each run; each passes alone).
- Not yet done for this sprint: the code and security review, and the UX test and gate. The owner asked to
  ship before them.
