# Flow audit re-check (Sprint 03 build against Sprint 02's `flow-audit.md`)

Walked again with `apps/web/e2e/journeys/flows.journey.ts`, `recheck.journey.ts` and `sizes.journey.ts` at 1440x900 and 390x844. Screenshots: `shots/ux/audit/`. Labels: **seen** (browser), **not re-walked** (script step lost to the slow database relay or a moved link; no new evidence), **not verified** (needs Gmail, the AI or a real preparation).

## Back-arrow map: before and after

| Page and entry | Sprint 02 | Sprint 03 (seen) |
|---|---|---|
| Job opened from the email tab | Back to My jobs (`/jobs`) | Back to My jobs, **`/jobs#email`** (the tab) |
| Job opened from Home "Needs you" | My jobs | **Back to Home** |
| Job opened after Tailor from a listing | My jobs | **Back to the listing** (`/find-jobs/f1`, labelled with its title) |
| Resume opened from a job | My resumes | **Back to the job** (labelled with the job title) |
| Network contact opened from a job | Home | **Back to the job** (desktop; phone not re-walked: the People tab step needed a script change) |
| Network contact from Home "Needs you" | Home | Home (correct) |
| Listing opened from Home "New for you" | Find jobs | **Back to Home** (phone; desktop not re-walked) |
| Listing from Find jobs | Find jobs, results kept | Same, results kept |
| `/resumes/new` | Back to Profile | **Back to Resumes** |
| Resumes list | Profile | Profile (fixed parent, as planned) |
| Interview prep hub | Home | Home |
| Profile record form | two arrows plus Cancel | **no arrows while the form is open; Cancel is the one exit** |
| My jobs Tailor panel | Back to Home, two "Back to history" | Back to Home plus one "Back to history" (the ✕); one less control, still two |
| Interview prep from a Find jobs listing | My jobs | **not re-walked** |
| Profile edit mode | Back to your profile | Same |

The arrows now follow where you came from in every path I could walk; where they do not, the cause is a script step, not an arrow.

## Flow table: before and after

| Flow | Sprint 02 | Sprint 03 (seen) |
|---|---|---|
| Find jobs card to tailored resume | nav, card, Tailor, Tailor again, Create, Download: 6 clicks, 4 pages | nav, Tailor on the card, Create and preview: **3 clicks**; the proposal is on the job page after 2 clicks (**2 pages**) |
| Same via the listing page | 7 clicks | nav, card, Tailor, Create: 4 clicks, 3 pages |
| Email job to reply with resume download | Home, My jobs, From your email, Add, Show folded, Open the job, Reply tab, paste, Write: 8 clicks, 3 pages | My jobs, From your email, **Prepare reply & open the job**: **3 clicks**, lands on `#reply` with the email's sender, the stored reply, the draft state, "Before you send" and the resume download, no scroll on desktop or phone. The wait on the email row (about a minute with the real AI) and Gmail are **not verified** here: stood in |
| Pasted job | 5 clicks, wrong Back | 5 clicks (nav, Tailor a resume, Tailor my resume, Create, open the resume); the resume's arrow now returns to the job (seen in the Find jobs path); the paste path's own "Open the full editor" step was **not re-walked** |
| Home items | arrows to My jobs | arrows to Home (seen) |
| Network from a job | works, wrong Back | works; Back returns to the job |
| Reply tab pasting | asked for an email it already held | an email job brings its email and stored reply, no paste box (seen on the email landing); a job not from email still shows its own reply form |
| Adjust accepted points | no path | **not verified by me**: needs the real server's decisions call on an applied tailoring; covered by `adjust.spec.ts` per the build notes |

## Sizes (Job emails), measured again

| Element | Sprint 02 desktop / phone | Sprint 03 desktop / phone |
|---|---|---|
| Check email button | 180 x 65 / 180 x 44 (filled) | **133 x 32 / 141 x 44** (outline, on the tab) |
| Promotions | 300 x 65 / 304 x 85 on the page header | moved to Settings > Email: 300 x 24 / 320 x 44 |
| Page header | 109 px / 296 px | **61 px / 184 px** |
| First email row starts at | y 316 / y 482 | **y 281 / y 390** (phone is under the 400 target, by 10 px) |

## New things seen

- The email tab shows two filled buttons (My jobs' header "Tailor a resume" and the row's "Prepare reply & open the job"). Fix: outline the header button on that tab.
- Add to My jobs / Not for me are now quiet links under the one filled button, as planned.
- On the job page the Reply block sits first for an email job and the Resume block beside it; the download link is in the first screen.
