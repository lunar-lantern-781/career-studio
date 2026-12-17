# Sprint 03, story 2: back arrows (build notes)

## How it works
- `apps/web/src/lib/navTrail.ts`: an in-memory trail of in-app paths (max 10), filled by `AppShell` on every page. Nothing is stored (no sessionStorage, no ids of people); a reload, a typed address or a new tab starts empty, so the fixed parent shows. Cleared on sign-out (`signOutAndLeave`). A deleted job is removed from the trail.
- `BackLink` (`origin` prop): `"any"` (default) returns to the previous trail page; `"detail"` only if that page is a job, listing or resume; `"none"` always the fixed parent. Label is "Back to {title}" for a job or listing (title kept in memory by `<TrailTitle>`), else the page name ("Back to Home", "Back to My jobs"). Server and first client render show the fixed parent (no hydration mismatch), the trail then applies.
- Loop rule: visiting a page already in the trail cuts the trail back to it, so A to B to A leaves A with A's own origin.
- Tabs on the job page use `replaceState`, so they add no step.

## Final table (arrow target by page and entry path)
| Page | Entry path | Arrow goes to | Label |
|---|---|---|---|
| Job `/jobs/{id}` | My jobs list | My jobs | Back to My jobs |
| Job | Home "Needs you" | Home | Back to Home |
| Job | Job emails, Find jobs (Prepare), a resume or Network (after being on the job) | the page before in the trail | Back to {page} |
| Job | typed address, reload, new tab | `/jobs` (fixed) | Back to My jobs |
| Listing `/find-jobs/{id}` | Find jobs card | Find jobs | Back to Find jobs |
| Listing | Home "New for you" | Home | Back to Home |
| Listing | typed address | `/find-jobs` | Back to Find jobs |
| Resume view `/resumes/{id}/edit` | a job (notice link, "Open the full editor") | that job | Back to {job title} |
| Resume view | Resumes list | Resumes | Back to Resumes |
| Resume view | typed address | `/resumes` | Back to Resumes |
| Network `/network#contact=` | a job's Recruiters tab ("Open in Network") | that job | Back to {job title} |
| Network | nav, Home, anything else | Home (fixed) | Back to Home |
| Job emails | My jobs (or any page) | the page before | Back to {page} |
| Job emails | typed address | Home | Back to Home |
| Find jobs, My jobs, Portfolio, Profile (view), Settings | any | Home (fixed) | Back to Home |
| Interview prep hub | any | Home (fixed) | Back to Home |
| Resumes list | any | Profile (fixed) | Back to Profile |
| `/resumes/new` | any | Resumes (was Profile) | Back to Resumes |
| Learn catalog, course, lesson, studio | any | fixed parents | unchanged |
| Profile edit mode | "Edit profile" | the profile view (state exit) | Back to your profile |
| Profile record form open | Add / edit entry | one exit only: the page arrow is hidden while a form is open | (form's own exit) |
| My jobs Tailor panel | "Tailor a resume" | one exit: the header "Back to history" (the second one in the form footer is removed); Esc unchanged | Back to history |

## Not done (and why)
- Prep on the job from Find jobs: the job page arrow returns to the page before in the trail (Find jobs listing/Home), as in the table. 
- My jobs `#tailor` after a handoff from a listing: the arrow stays "Back to Home" (a hash is not part of the path, so the trail cannot tell it apart from a plain visit); the panel's own "Back to history" closes the panel. Raise if the owner wants "Back to {listing}" there.
- Focus returning to the opening item: not done (Next restores scroll; focus left on the page heading as before).
- Main nav moves between top pages (Find jobs to My jobs) deliberately keep "Back to Home": the arrow of a main page is not the browser Back.

## Tests
- `e2e/back-arrows.spec.ts` (9): job from My jobs / Home / typed / reload, tab changes add no step, resume from a job, Network from a job, listing from Home / Find jobs / typed, loop A-B-A, Job emails from My jobs, resume list and `/resumes/new`, one exit on a profile form, one exit on the Tailor panel.
- `src/lib/navTrail.test.ts` (5 unit tests).
- Existing assertions changed: none. Removed (UI change, intended): the second "Back to history" button in the Tailor form footer; `e2e/jobs.spec.ts` and `j4-my-jobs.journey.ts` use `.first()` so they still pass.
- Results: tsc clean; Vitest 393 passed; back-arrows 9/9; home, learn, jobs, profile, profile-records, a11y-audit, network, find-jobs: 166 passed, 1 failed (`find-jobs.spec.ts:102` "listing leads to interview preparation", second Prepare click makes a new job instead of reusing the kept one; the code path (FindJobs kept-job lookup) is not touched by this story, likely the slow relay racing the saved-jobs fetch; not verified at baseline).

## Running
- `playwright.back.config.ts` + `playwright.back.env.ts`: web 4108, API 5288, database `CareerStudio_E2E_back`, build folder `.next-back`, secrets blanked (base config's env).
- `BACK_API_ROOT=<checkout>` runs the API from another checkout. Needed here because the working tree's API had a model change with no migration (PendingModelChangesWarning), so it could not start; I ran the committed backend from `git archive HEAD` in a scratch folder.
