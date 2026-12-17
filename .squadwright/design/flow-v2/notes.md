# Flow v2: four places and one job pipeline (direction D)

Mockups: `today`, `jobs`, `jobs-search`, `job-new-email`, `job-tailored`, `job-applied`, `job-interviewing`, `prepare`, `me`, `bars`, plus `compare.html` (today beside the proposal). Shared `flow.css` (D tokens, unchanged) and `nav.js` (icons, bars, `?dark`). Phone (390×844) is the primary size; every file also works at 1440×900. Dark: `today.html?dark`, `job-tailored.html?dark`. Shots: `shots/` (`<screen>-phone-light`, `-phone-full`, `-desktop-light`, plus dark for the two above). The script is `.squadwright/tmp/shoot-flow-v2.mjs`.

## 1. Information architecture

**Four places, the same on the phone and the desktop:** Today | Jobs | Prepare | Me.

| Place | What it is | Inside it |
|---|---|---|
| Today | What needs you now, and what is new | One "next" card with the only filled button; Needs you / New for you (tabs on the phone, columns on desktop); a stage strip (Saved, Tailored, Applied, Interview, Offer) |
| Jobs | Every job in one list: from search, from email, pasted, and the ones you work on | Search line (opens a sheet: Search \| Paste a job); filters All · Search · Email · Saved; kind of job; New group, then Saved by "needs you first". Every row opens **the job page** |
| Prepare | Interviews and learning | Tabs Interviews \| Learn (side by side on desktop); "Practise for any role" keeps the hub's no-job prep |
| Me | You, your things and your settings | Index: Profile, Resumes, People, Portfolio; Settings: Email, Appearance, Account, Sign out. Desktop: index left, content right |

Why Network is not a fifth item: its daily uses already have a home (follow-ups due show on Today; finding and keeping recruiters happens on each job's People tab). The full contact list is a low-traffic list, so it sits in Me › People. If the owner uses it daily, the fallback is a People filter on Jobs, not a fifth bar item.

Bar rules: four places, never more; the current place is peach; Today carries the only count (butter). On a phone there is no top brand strip; the page title is first. The bar hides while a sheet or the keyboard is open. Desktop: Today, Jobs, Prepare in the bar, Me as the person's pill at the right; the theme switch moves to Me › Appearance.

## 2. Feature map: nothing is lost

| Today | New home | Note |
|---|---|---|
| Home (`/home`) | **Today** | Same data as the Sprint 02 signed-in Home |
| Find jobs (`/find-jobs`) | **Jobs** › search sheet, Search tab | All fields kept: title, keywords (behind "Skills, keywords and sort"), location, remote, posted, kind of job, sort, daily search count |
| Job type switch (All · Full time · Contract · Part time · Internship) | Search sheet chips (multi-select, counts) and the Jobs rail on desktop | Defaults from the profile "Looking for" |
| Listing page (`/find-jobs/{id}`) | **The job page**, unsaved state | Same page as a saved job; "Not in your list yet" under the stage track |
| My jobs › History (`/jobs`) | **Jobs**, Saved filter | Stage tag on each row |
| My jobs › From your email, `/job-emails` | **Jobs**, Email filter; new ones also in Today | Source tag "Email · sender"; "Not for me" is the row's × |
| Add to My jobs | **Removed as a step** | A job is saved the moment you act on it (tailor, reply, apply, prep, "Save for later") |
| Check email now | Jobs rail ("Email checked 20 min ago") and pull to refresh on the phone list | |
| Pasted job (Tailor panel) | Search sheet › **Paste a job** tab | Opens as a job page |
| Job page blocks Resume \| Reply \| People \| Prep | Job page tabs **Job \| Resume \| Reply (Note for non-email jobs) \| People \| Prep**; desktop adds a side column (Where it stands, People) | Default tab follows the stage |
| Status select, "Yes, I applied" | **Stage track** on the job page (the only manual status control) + the next-step card | "Not going ahead" and Delete in the ⋯ menu |
| Adjust changes, Undo | Resume tab, "Adjust changes" | Unchanged |
| Analyze against my profile | Job tab: "What they ask for" (green have / yellow ask) | Runs on open |
| Network (`/network`): contacts | **Me › People** | |
| Network: find recruiters | Job page › People tab ("Find recruiters"), and Me › People | |
| Network: messages, write | Job page › People tab (thread + draft); Me › People › contact | Drafts only, never sent |
| Reminders / follow-ups | Today (Needs you) and the job's next-step card when due | |
| Interview prep hub (`/interview-prep`) | **Prepare › Interviews** | "Practise for any role" keeps the paste-a-description entry |
| Prep for one job | Job page › Prep tab | |
| Learn, courses, lessons, studio | **Prepare › Learn** | Lesson pages keep their own back arrows |
| Portfolio (`/portfolio`), public page `/p/{slug}` | **Me › Portfolio** | Public page unchanged |
| Profile (`/profile`) and its tabs | **Me › Profile** (About, Experience, Education, Skills, Projects, Looking for) | |
| Resumes, new, edit | **Me › Resumes**; a tailored resume also from its job's Resume tab | |
| Settings › Email (Connect; Automatic & morning email) | **Me › Email**, same two sub-tabs | |
| Settings › Appearance, theme toggle in the bar | **Me › Appearance** | |
| Account menu: name, Profile, Settings, Sign out | **Me** (pill on desktop, bar item on phone): header with name; Sign out last in the Settings list | |
| About, privacy, terms, sign-in pages | Unchanged (outside the shell) | |

## 3. One job pipeline

Discover (Today's New, Jobs from search, Jobs from email, Paste) → **the job page, always** → one filled button per stage.

| Stage | How it gets there | Filled button (the only one) | Quiet actions | Default tab |
|---|---|---|---|---|
| New (not saved) | Found by search, email or paste | Email job: **Tailor & draft reply**. Search/paste job: **Tailor my resume** | Save for later · Not for me | Job |
| Saved | "Save for later" | **Tailor my resume** (or Tailor & draft reply) | Not for me | Job |
| Tailored | Tailoring finished (safe changes applied, questions left as yellow asks) | Search job: **Apply on {site} ↗**. Email job: **Open the draft in Gmail ↗** | Download resume · I applied another way | Resume (search) / Reply (email) |
| Applied | "Yes, I applied" / "Yes, I sent it" on return, or "I applied another way" | **Write a follow-up** when due (7 days by default), otherwise **Start interview prep** | Move the follow-up | People |
| Interview | Stage track › Interview (asks the date) | **Practise the next question** | Add to calendar · Change the date | Prep |
| Offer | Stage track › Offer | **Write a reply** (existing reply writer, draft only) | | Reply |
| Not going ahead | ⋯ menu | none; the job leaves Saved into a "Closed" filter | Undo | |

Rules:
- **Status changes live in one place:** the stage track under the title (tap a stage; Interview asks for the date). Actions move it on their own (tailor → Tailored, "Yes, I applied" → Applied). Nothing else changes a status.
- **Return prompt:** after an external Apply or Gmail link, the next time the page is in view it shows "Did you apply? Yes, I applied · Not yet" in place of the next-step text (not mocked as its own screen).
- **Never sends, never applies:** every outward action is a link to their site or a Gmail draft. The copy says so on the button's card.
- **One list:** search and email jobs sit together with a source tag (Search, Email · sender, Pasted) and a red dot plus peach tint while new. Opening a job marks it seen; × dismisses an unsaved one.

## 4. Click counts, from opening the app

| Flow | Sprint 02 | Sprint 03 (ux-report, recheck) | Flow v2 |
|---|---|---|---|
| New email job → tailored resume (and reply draft) | 8 | 3 clicks, 2 pages (My jobs › From your email › Prepare reply & open the job) | **1** when it is Today's top item (Tailor & draft reply); **2** otherwise (tap the row › the button) |
| Search job → tailored resume | 6 clicks, 4 pages | 3 clicks, 2 pages, 6 fields (Find jobs › Tailor › Create and preview) | **3** clicks, 2 pages, **0 fields** (Jobs › listing › Tailor my resume); 2 on desktop from Today's New column |
| Mark applied | 4 + a status select (journey 4) | 4 + select | **3** (Today "Apply" row › Apply ↗ › Yes, I applied); **2** if applied elsewhere |
| Pasted job → tailored resume | 5 | 5 | **4** + the paste (Jobs › Paste a job › paste › Open the job › Tailor my resume) |

The search flow keeps its count; the gain is fewer decisions (one filled button per screen, no Create step, no form) and one path for every source.

## 5. Checks (Playwright, measured)

All 11 screens at 390×844 and 1440×900 light, Today and the tailored job also dark: no sideways overflow, 0 AA text-contrast failures, exactly one visible filled button where there is one, and it sits above the phone bar on the first screen everywhere (Jobs and Me have none by design: the action is choosing a row). One refinement pass after the first shots: grid rows no longer stretch, Jobs search line no longer overflows, phone tab ticks hidden so five tabs fit, Me's current-row highlight only on desktop.

## 6. Risks

- **One-tap tailoring drops "Create and preview".** It changes the trust promise from "approve each change" to "review and adjust". Mitigation: tally (reworded, moved up, waits for you, 0 made up), yellow asks never applied without a yes, Adjust changes with Undo. Needs the owner's yes; fallback: keep Create only on the first tailoring.
- **Routes change** (`/find-jobs`, `/job-emails`, `/interview-prep`, `/network`, `/learn`, `/portfolio`, `/profile`, `/resumes`, `/settings`): redirects for all, navTrail labels updated, and most of the 318 Playwright tests touch nav labels.
- **Unsaved listings need a job page:** the listing snapshot must be stored when opened (listings expire), without creating a position until an action.
- **"Saved" is both a filter and a stage name.** If testing shows confusion, rename the filter "Mine".
- **Network demoted:** heavy Network users get one more tap. Watch Me › People visits.
- **AI wait** (about a minute for an email reply) needs a progress state on the job page and in Today's card.
- **Return prompt** relies on the page regaining focus; it can misfire. "I applied another way" is always there as the fallback.

## 7. Build plan

| # | Story | Size |
|---|---|---|
| 1 | Four-place shell: phone bar of 4 with Today's count, desktop bar with the Me pill, phone brand strip removed, theme switch moved | S |
| 2 | Routes and redirects to `/today`, `/jobs`, `/jobs/{id}`, `/prepare`, `/me/...`; navTrail labels | M |
| 3 | One Jobs list: listings, email leads, pasted and saved jobs in one query with source, seen and dismissed state; filters All/Search/Email/Saved and kind of job | L |
| 4 | Search sheet with Search \| Paste tabs (Find jobs form and paste panel moved in) | M |
| 5 | One job page for every job: unsaved state, saved on first action (`from-listing` exists), stage track as the only status control, next-step card by stage, tabs + desktop side column | L |
| 6 | One-tap tailoring (apply safe changes, keep asks), return prompt after Apply / Gmail | M |
| 7 | Email jobs: "Tailor & draft reply" as one action, lands on Reply; "Yes, I sent it" → Applied | M |
| 8 | Today: next card + Needs you / New for you (Sprint 02 Home data) | S |
| 9 | Prepare: Interviews \| Learn; prep hub and Learn pages under it | M |
| 10 | Me: index + side-by-side content; People (Network contacts, messages, reminders), Email, Appearance, Account, Sign out | M |
| 11 | Journeys, UX budgets and tests for the new routes | M–L |

Order: 1 → 2 → 5 → 3/4 → 6/7 → 8 → 9/10 → 11. Stories 1, 2, 5 alone already fix the bar and give every job one page.
