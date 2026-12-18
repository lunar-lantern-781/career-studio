# Sprint 04, stories 3 and 4: Today, and the phone cuts (build notes)

## Story 3: Today (`/today`)
- **Page** (`HomePage.tsx`, the setting-up state is unchanged): greeting line, stage strip, Needs you | New for you (tabs on a phone, columns wide), the Learn line.
- **Count:** `GET /today?endOfDay=` (end of the person's own day). `needsYou.total` is the bar badge (`needs.ts` `useNeedsCount` now asks the server) and the page's "N things need you", tab note and column count: one number. The rows are listed from the same definitions (interview, due follow-up, **reply to write** (new: a job made from an email, resume made, no reply), saved job to tailor). If `/today` fails the page counts its own rows.
- **One filled button:** the top need's action; when nothing needs the person, the first new row's (email: "Open the job"; listing: "Tailor my resume"); when there is nothing at all, **Find jobs** (`/jobs/search`) is the one action of the empty state.
- **New for you** = new email jobs (new `New job emails` list, "Email · sender" tag) then listings. Each row has "Not for me" (x): a listing uses `POST /job-search/listings/{id}/dismiss`, an email lead `POST /mail/leads/{id}/dismiss`; a status line says "X is set aside. Undo" (`DELETE` the dismissal / `restore`). "Open the job" on an email row adds the lead (it is saved the moment it is acted on) and opens `/jobs/{id}`; the tailor-and-draft one tap is 04b.
- **Stage strip:** Saved | Tailored | Applied | Interviewing | Offer, counted from the person's real jobs (a saved job with a resume made is Tailored). No invented counts; the "N of M skills", practise progress and day-rate lines of the mockup are not shown (owner decision: no source).
- The email banner is no longer on Today (the emails are in New for you); it stays on the set-up state.
- New style file `styles/d-today.css` (`@layer screens`).

## Story 4: phone cuts
- **Jobs > Search (<= 760 px):** after a search answers, the filled search is one line ("Backend Engineer · Chicago, IL · 24 hours", Change). Change opens every field (focus on Job title); Skills or keywords sits behind a "Skills and keywords (value)" link; Kind of job is one select with counts (the Segmented control stays wide). The daily count stays in the results head, in the first screen. The first listing's Tailor button is in the first screen (390x844).
- **People (<= 760 px), CSS order only, nothing hidden:** recruiter results come before the search form, with a "Change the search" link (phone only) back to it; a chosen contact comes before the contact strip, and inside it the message to write (Write it) comes before the notes; once a message is written it leads. Intro line shortened ("Find recruiters, keep them, and write to them. You send every message yourself.").

## Tests (`e2e/today.spec.ts`, 12, new; own config 4109/5289, db `CareerStudio_E2E_emails`)
Bar count equals the server's and the page; strip counts; new emails and listings, Not for me with Undo for both; email job opens its job page in one click; empty state with Find jobs as the one filled button; axe light/dark x desktop/phone on Today (also the New tab on a phone) with the one filled button inside the first screen; Search folds and Change reveals every field; recruiter results and contact pages have their action in the first screen (axe each).
Assertions changed on purpose: `home.spec` (the test's stand-in jobs get a matching stand-in `/today`; stage strip is now five steps, and "1 not tailored yet" is the Tailored count), `job-type.spec` phone axe (the Kind of job is a select on a phone).
