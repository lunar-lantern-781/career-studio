# Sprint 04, steps 1 and 2: the Playwright route helper and the four-place shell (build notes)

## Step 1 (story 5a): `e2e/routes.ts`
One module for where things are. Specs open places with `PATH.*` (`page.goto(PATH.today)`), assert addresses with `AT.*` (`toHaveURL(AT.jobs)`; `AT.anyJob("#tailor$")`, `AT.signinNext(path)`), reach places by intent (`openPlace(page, "findJobs")`), and read the bar through `bar`, `barLink`, `placeLink`. Back arrow words are `BACK.*` / `backLink`. 37 spec and journey files were moved onto it by script first, with the values unchanged (the old routes), and the suite was green on them before any route moved. Old addresses are written out only in `redirects.spec.ts` and in the tests of the old Google-return address. When a route changes, `PATH`/`AT`/`openPlace` change in one place.

## Step 2 (story 1): the four places
### Shell (`AppShell.tsx`, `d-flow.css`, `PlaceNav.tsx`, `MeIndex.tsx`)
- Bar: **Today | Jobs | Prepare | Me**, the same four on a phone and wide. On a wide screen Me is the person's own round menu at the right (`AccountMenu`: My profile, My resumes, People, Portfolio, Appearance, Job emails, All of Me, Sign out); on a phone Me is the fourth item.
- Today carries the only count: the number of things that need the person (never new jobs), shown as a butter badge (9+ above 9) drawn from `data-count`, so it is not in the link's text; the accessible name is "Today, 3 need you" (`aria-label`; axe's label-in-name rule needs the visible word to start the name). The count is `needsFrom` (moved to `lib/needs.ts`) over the person's jobs and reminders, asked at most once a minute, and Today tells the bar its own number as soon as it knows, so the two agree. (Story 3 can swap it for `GET /today` `needsYou.total`.)
- No brand strip on a phone (`.phone-brand` element removed); the logo stays in the wide bar. Phone targets are 56 px.
- The theme switch left the bar: Me > Appearance (`/me/appearance`). Someone without an account keeps the light-or-dark button.
- Visitors and free tries: Today, Jobs (the search preview), Prepare (the lessons); no Me.
- Places have no back arrow. Pages one step under Me carry "Back to Me" (Network, opened from a job, still goes back to that job; `/me/resumes/new` goes back to Resumes). Learn lessons keep their own arrows.
- `PlaceNav`: Jobs (Mine, From your email, Search) and Prepare (Interviews, Learn) are linked parts of one place. On `/jobs` the tab strip has a third tab, Search, that opens `/jobs/search`.

### Routes
| New | Was |
|---|---|
| `/today` | `/home` (and `/`) |
| `/jobs`, `/jobs#email` | `/jobs`, `/job-emails` |
| `/jobs/search`, `/jobs/search/{id}` | `/find-jobs`, `/find-jobs/{id}` (a listing's page) |
| `/jobs/{id}` | same |
| `/prepare`, `/prepare/learn/...` (courses, lessons, studio) | `/interview-prep`, `/learn/...` |
| `/me` (index), `/me/profile`, `/me/resumes`, `/me/resumes/new`, `/me/resumes/{id}/edit`, `/me/people`, `/me/portfolio`, `/me/email`, `/me/appearance`, `/me/account` | `/profile`, `/resumes...`, `/network`, `/portfolio`, Settings (Email tab, Account and the rest) |
Public pages are unchanged: `/p/{slug}`, About, privacy, terms, sign-in and the rest. `isPublicPage`/`needsAccount` follow the new tree (Today, Jobs > Search, Prepare and its lessons are open; `/me` is an account's).

### Redirects (permanent, 308, `next.config.ts`)
`/home`, `/find-jobs`, `/find-jobs/:id`, `/job-emails` (to `/jobs#email`; with `?gmail=` to `/me/email`), `/interview-prep`, `/learn`, `/learn/:path*`, `/network`, `/portfolio`, `/profile`, `/resumes`, `/resumes/:path*`, `/settings`. Every destination is a fixed path on this site: nothing takes a target from the request, so none can leave the site (tested). The query string travels; the browser carries the `#part` on unless the destination names its own (`/job-emails` names `#email`). A signed-out visitor to an old signed-in address is sent on to the new one and then to sign in with `next=` the new address. `lib/navTrail.ts` labels use the new names (Today, Jobs, Find jobs, People, Prepare, Me, ...). Server links: the morning email goes to `/jobs#email`, Google's return to `/me/email?gmail=...` (backend strings and their tests updated; the old addresses redirect anyway for links already sent).

### Feature map (N§2): where each row group is tested
| Rows | Reachable at | Test |
|---|---|---|
| Home | Today | `home.spec` |
| Find jobs, kind switch, listing page | Jobs > Search | `find-jobs.spec`, `job-type.spec`, `guest.spec` (visitor preview) |
| My jobs, From your email, pasted job | Jobs | `jobs.spec`, `job-emails.spec` |
| Job page, adjust | `/jobs/{id}` | `job-page.spec`, `adjust.spec`, `back-arrows.spec` |
| Network, reminders, recruiters | Me > People; each job's People | `network.spec`, `back-arrows.spec` |
| Interview prep hub, Learn | Prepare | `jobs.spec` (prep), `learn.spec`, `guest.spec` |
| Portfolio | Me > Portfolio | `portfolio.spec` |
| Profile, resumes | Me > Profile / Resumes | `profile*.spec`, `dashboard.spec`, `editor.spec` |
| Settings: Email, Account, sources, usage | Me > Email / Account | `job-emails.spec`, `job-sources.spec`, `account.spec` |
| Theme | Me > Appearance | `theme.spec` |
| Account menu, sign-out | Me menu, Me page | `home.spec`, `account.spec` |
| Old addresses | permanent redirects | `redirects.spec` (30 tests) |

## Test changes, and what each means (nothing weakened)
| File | Change |
|---|---|
| all specs | addresses and nav through `routes.ts`; `/learn` regexes to `/prepare/learn`; "Back to Home" to "Back to Today", "Back to My jobs" to "Back to Jobs" (names only) |
| `home.spec` | bar lists Today, Jobs, Prepare (Me on a phone), with the count and its name; places have no arrow and pages under Me lead back to Me (was: each main page led to Home); no Settings button (the theme moved); phone has no brand strip, 4 targets of 44 px or more; Me page has Sign out; account menu gains People and All of Me |
| `theme.spec` | the same checks on the Appearance page; the dropdown open/close/Escape/click-outside steps are gone with the dropdown |
| `profile.spec` | the bar test: the person's menu at the right, no Settings icon |
| `account.spec`, `guest.spec` | visitor and free-try bar: Today, Jobs, Prepare; on a phone no strip for the name |
| `back-arrows.spec` | resumes and People lead to Me; Jobs and its email tab have no arrow |
| `job-emails.spec` | Settings > Email addresses (`/me/email`) |
| `redirects.spec` | new |
| vitest | `account.test` (public and account pages), `navTrail.test`, learn tests (paths) |

## Not done in these steps (by design)
Thin hosts only: Jobs/Prepare/Me hold the existing screens. The one Jobs list, the search sheet, the Today redesign and the phone fold cuts are 04b and stories 3 and 4. Journeys (`e2e/journeys/*`) were moved onto the helper and compile, but their click counts (Find jobs is now Jobs, then Search; People is the menu, then People) are for the UX tester's 5b re-record.
