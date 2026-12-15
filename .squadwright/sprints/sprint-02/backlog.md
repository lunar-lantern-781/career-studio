# Sprint 02 backlog: the full profile

Goal: `goal.md`. Data model and API: `.squadwright/architecture/profile-v2.md` (system designer, in parallel). Criteria are in behaviour terms; the designer's contract decides shapes.

## What exists today (checked in code)
- Profile holds name, title, client, target role, skills (level, years, source). Tabs: Resume, About you, Target role, Suggestions, Skills. One Save for the whole profile (`SaveProfileRequest` replaces it).
- Resume import (ADR 0011) already reads experience (employer, client, title, location, dates, current, bullets), education, certifications, LinkedIn and portfolio links, skill groups. It does NOT read projects, a GitHub link, or the skills used in each job. Both readers (rules, AI) pass through `ResumeExtractionRules.Clean`.
- Portfolio (ADR 0042) keeps its own copy of projects, positions, education and links, started once from the resume and profile, with a per-item "Show on the page". So today the same facts can be typed in two places.

## Decisions taken in this plan (change only if the owner objects)
| Topic | Plan |
|---|---|
| Profile vs base resume | The profile holds the facts (evidence). The base resume stays a document that tailoring never changes (ADR 0013). No two-way sync. Resume upload fills the profile; "build a base resume from my profile" is Later. |
| Profile vs Portfolio | Profile is the one place to type a project, job, qualification or link. Portfolio "start from my profile" reads the new records (Story 5). Portfolio keeps its own show/hide choices and wording, and is never changed behind the person's back. |
| Save model | **Owner decision 2026-12-15: each entry saves on its own.** Adding or editing one job, project, degree or certificate has its own form whose Save is that form's one persimmon action; the profile's About you / Target role keep their Save. Leaving a form with unsaved changes asks first. API per profile-v2.md (per-section calls with the profile ETag). |
| Privacy | Everything per person, private, deleted with the account, text only (never markup), links must be http(s), GitHub and LinkedIn links must be on their own sites, length limits on every field. No new third party. |
| AI | Only the existing resume reader and its allowances (ADR 0008). No AI call to write, tidy or score profile entries this sprint. |

## Priority scores
| # | Story | Value | Reach | Confidence | Effort |
|---|---|---|---|---|---|
| 1 | Experience and links | 5 | 5 | 4 | L |
| 2 | Projects | 4 | 4 | 4 | M |
| 3 | Education and certifications | 3 | 5 | 5 | S |
| 4 | Skills show where they were used | 5 | 5 | 3 | M |
| 5 | Resume upload fills all of it | 5 | 4 | 3 | L |
| 6 | Carried over: CSS layers, UX and attention check, browser smoke check | 4 | 5 | 4 | M |

Order: backend first (1 sets the pattern, 2 and 3 reuse it), then screens, then 4, then 5. Stories 1-3 can ship as screen tabs one after another; the sprint demo is Story 5 on a real resume.

## Story 1: Experience and links
As a job seeker, I want to record each job I held, what I did and which skills I used, and add my LinkedIn, GitHub, portfolio and website links, so that my profile is my full record.

Acceptance criteria
- Given I open the profile, when I look at the tabs, then I see About you, Target role, Experience, Projects, Education & certifications, Skills, Resume (Suggestions stays reachable as today, inside Target role or Skills, not a new stacked block).
- Given no jobs yet, when I open Experience, then I see a short empty state and one "Add experience" action (not persimmon).
- Given I add a job, when I fill employer, title, start month, and end month or "I work here now", then it is added to the list, newest first. Client, location, bullets and skills used are optional.
- Given I add skills used in a job, when I type a skill, then I can pick one of my existing skills or add a new one; a new one also appears on my Skills tab.
- Given a job whose end is before its start, or a start in the future, when I save, then I see an error on that field and focus moves to it, on whichever tab it is.
- Given two jobs with overlapping dates, when I save, then both are kept (people hold two roles).
- Given I edit or delete a job, when I save, then my skills' "where used" and years update (Story 4); deleting a job never deletes a skill I also entered by hand.
- Given About you, when I enter LinkedIn, GitHub, portfolio and website links, then each is checked: https/http only, LinkedIn on linkedin.com, GitHub on github.com; a wrong one shows a plain error and nothing is saved.
- Given an empty link, when I save, then it is simply not set.
- Given another person, when they request my jobs or links, then they get nothing (not found); given I delete my account, then all of it is gone.
- Given text with HTML or script, when saved and shown, then it is shown as plain text.
- Given a keyboard or screen reader, when I use the tab strip and the list, then focus order, names and errors meet WCAG 2.2 AA.

UX budget: add one job with required fields <= 4 clicks and <= 60 keystrokes beyond the text; <= 5 fields per step (employer, title, start, end/current, client; bullets and skills on a "Details" step or disclosure inside the same entry, not a separate page); <= 120 words above the fold at 390x844; Add experience visible above the fold; Save is the only persimmon button.
Out of scope: drag to reorder, rich text, "recommendations", job-description import from a URL, anything AI-written.

## Story 2: Projects
As a freelancer, student or open-source contributor, I want to record projects (freelance, personal, academic, open source) with links and the skills used, so that work outside jobs counts.

Acceptance criteria
- Given no projects, when I open Projects, then I see an empty state and "Add project".
- Given I add a project, when I enter name and type (freelance / personal / academic / open source), then it is added; description, start and end (or ongoing), link (for example GitHub) and skills used are optional.
- Given a link that is not http(s), or a GitHub project link that is not on github.com, when I save, then I see an error on the field.
- Given skills used in a project, when saved, then they feed the Skills tab exactly as job skills do (Story 4).
- Given a freelance project with a client name, when shown, then the client appears as typed; nothing is looked up.
- Given I delete a project, then its links and skill evidence go; skills I added by hand stay.
- Given more than the length limits, when I type, then I am told the limit before saving.
- Given a different account, when it asks for my projects, then not found; deleting my account deletes them.
- Projects does not duplicate the Portfolio editor's list: Portfolio start-from-profile is Story 5.

UX budget: add a project <= 4 clicks; <= 5 fields per step (name, type, link, start, end); <= 120 words above the fold; one persimmon action.
Out of scope: GitHub API lookups (no fetching of repositories or stars), screenshots, project ordering by hand.

## Story 3: Education and certifications
As a job seeker, I want to record my education and certifications, so that my profile is complete.

Acceptance criteria
- Given no entries, when I open Education & certifications, then I see two columns on wide screens (Education | Certifications) and two tabs-in-a-tab or a switch on 390 px, each with its own empty state. Not stacked on one long page.
- Given I add education, when I enter institution and degree, then it is added; field of study, graduation (year or month), honors optional.
- Given I add a certification, when I enter name, then it is added; issuer, earned date, expiry and a credential link optional.
- Given an expiry date in the past, then the certification is marked "expired" in text, not colour alone, and kept.
- Given invalid dates or links, then field errors as in Story 1.
- Given I delete an entry, then it is gone after Save; account deletion removes all.

UX budget: add one entry <= 3 clicks, 3 required fields at most; <= 120 words above the fold; one persimmon action.
Out of scope: verifying certificates, badges, credential lookups.

## Story 4: Skills show where they were used
As a job seeker, I want each skill to show the jobs and projects where I used it and the years that follow from their dates, so that my experience level is honest and I do not type it twice.

Acceptance criteria
- Given a skill used in jobs or projects, when I open Skills, then each skill row shows "Used in" with the job or project names (collapsed to the first 2 plus "+N more", expandable) and the years.
- Given dated uses, when years are worked out, then overlapping time is counted once, ongoing work counts to today, and the figure is whole years with months under a year ("8 months"). It is computed from the dates; not stored as typed.
- Given a skill with no dated use, when shown, then it keeps the years I typed (as today) and is labelled "as you entered", and shows "Not yet tied to a job or project" with an "Add where used" link to Experience.
- Given both a typed number and dated evidence, when shown, then the dated figure is shown with the typed one beside it ("you entered 6"); I can choose which to keep (see open question 3).
- Given a skill that appears on a job but I never listed it, when I save the job, then it is added to my skills with source "from experience". No skill is ever added from anything but my entries or my resume.
- Given I remove the last job using a skill and the skill was only from experience, when saved, then it is removed too, with a visible note; hand-entered skills never are.
- Given Skills tab already holds many skills, when I filter by "Not tied to anything", then I see which ones lack evidence.
- Existing profiles: skills, levels and top strengths are unchanged after the change ships.

UX budget: reading where a skill was used = 1 click (expand); no new persimmon action; <= 120 words above the fold; row still one link/control per row (ADR 0052).
Out of scope: using this evidence in tailoring and matching (Later, named in the goal), per-skill proficiency tests.

## Story 5: Resume upload fills all of it, for review
As a new or returning user, I want to upload my resume and have my profile filled in so that I only check and fix it.

Acceptance criteria
- Given an uploaded resume, when it is read, then I get a review screen with counts and editable items: jobs (with bullets and skills used), projects, education, certifications, links (LinkedIn, GitHub, portfolio, website), skills. Nothing is stored until I choose "Add to my profile" (the only persimmon button there).
- Given the AI reader is off or over its allowance, when I upload, then the built-in reader fills what it can (jobs, education, certifications, links, skills) and says in words what it could not read (for example projects); no error dead end.
- Given the AI reader is on, when I upload, then the disclosure that text goes to the provider is shown before upload (as now), and the same daily/monthly allowance (ADR 0008) applies; no extra calls beyond the one read.
- Given a skill used in a job, when the reader proposes it, then it is only proposed if the resume text names it in that job or its skill list; unclear ones are left out, never guessed.
- Given I already have jobs, projects or qualifications, when I add the import, then it merges: items matching an existing one (same employer and title and start; same project name; same institution and degree) are shown as "already in your profile" and not duplicated; nothing I typed is overwritten without my choice per item.
- Given I untick an item, then it is not added; given I edit an item in the review, then the edited text is what is saved.
- Given a bad file, an image-only PDF, an oversize file or a file with no readable text, when I upload, then a plain message, my profile is untouched, and I can retry or type by hand.
- Given prompt-like text inside the resume, then it is treated as data; output goes through the existing clean-up rules and link checks (http(s), length limits).
- Given the file, then it is not kept beyond what ADR 0011 already says; I never see another person's data; account deletion removes everything imported.
- Given Portfolio "start from my profile" (existing button, ADR 0042 item 4), when I use it, then it reads the profile's jobs, projects, education and links (never the phone number); my saved Portfolio is not changed until I choose to refresh and save.
- Given the base resume, then it is unchanged by any of this.
- Existing journeys unaffected: free try and tailoring still work with no profile records.

UX budget: upload to review <= 2 clicks (choose file, upload); review to saved <= 2 clicks without edits ("Add to my profile", Save if not already merged); first value (items listed) <= 30 s on a typical one-page resume with the built-in reader; <= 5 fields per visible step; <= 120 words above the fold on 390x844; review lists grouped in tabs or columns (Jobs | Projects | Education | Links | Skills), not one long scroll.
Out of scope: LinkedIn export import (Later), scanned-image OCR, URL import, auto-applying anything.

## Story 6 (carried over, at the end): CSS layers, UX test, attention check, browser smoke check
As the owner, I want Sprint 01's screens and the new tabs checked and the style order made safe, so that the redesign and the profile hold up.

Acceptance criteria
- m9: given the style files, when the app is built, then the order is explicit with `@layer` (legacy, base, shell, screens); duplicate declarations inside `d-screens.css` are folded; screens look the same before and after (computed-style or screenshot comparison, light and dark, 1440 and 390). Do this first, in parallel with backend work, before new tabs are styled.
- UX test (ux-budgets.json) on Sprint 01's screens: Home (signed-in), Find jobs and listing page, My jobs, Network, Resumes, plus the visitor first-minute path; and on the new profile tabs. Report clicks, fields, scrolls, words above the fold, primary actions per screen, dead ends, a11y criticals. Budgets: <= 3 clicks, <= 60 s to first value, 0 a11y criticals, 0 dead ends, 1 primary action, primary action above the fold at both sizes.
- Known breaches from Sprint 01 (Find jobs search first on phone; Network contacts strip first on phone): fix, or record as exceptions in `ux-budgets.json` with decision reference and expiry sprint-02 (only the owner's gate can approve).
- Attention check on the same screens (what draws the eye first, whether it is the one persimmon action). Cuts it recommends become Sprint 03 candidates, or are fixed here if under S.
- Safari (WebKit) and Firefox smoke: sign in, Home, Find jobs, open a listing, My jobs, Resumes, Profile tabs, and the Story 5 import; no layout break, no console errors. Chrome-family stays the main target. Note what could not be run (for example real Safari on a Mac).
- Existing Playwright and axe suites still pass with the new tabs.

Out of scope: moving browser tests into CI (owner said not now).

## How
| Story | Who | Order | Risks |
|---|---|---|---|
| 1 | backend-dev: contract, validation, ownership, delete with account, migrations add only. frontend-dev: tabs, Experience tab, links | Backend first; screens after the contract is agreed with the designer | Tab count (7) on 390 px: scrolling tab strip must stay keyboard reachable; saving one big profile payload |
| 2 | backend-dev then frontend-dev | After 1 (reuses its pattern) | Overlap with Portfolio's own project list; kept separate by decision above |
| 3 | backend-dev then frontend-dev | After 1, parallel with 2 | Two columns on phone: must be a switch or tabs, not stacking |
| 4 | backend-dev: derived years and source "from experience". frontend-dev: Skills tab | After 1 and 2 | Years maths (overlaps, ongoing, month precision); changing meaning of the existing Years field for existing users |
| 5 | backend-dev: extend both readers (projects, GitHub link, skills per job) and merge rules. frontend-dev: review screen | Last; needs 1-4 in place | Prompt/schema change for AI reader affects cost and the ADR 0011 safety rules; built-in reader will find projects poorly; duplicate detection |
| 6 | frontend-dev (m9) now; UX tester and attention reviewer at the end | m9 first, rest at the sprint end | m9 can change the look silently; needs the comparison before and after |

## Left out on purpose
Using profile evidence in tailoring and matching (named "Later" in the goal; needs this data first); LinkedIn export import; GitHub API lookups; AI-written descriptions; endorsements and recommendations; profile photo; public profile page beyond Portfolio; "build base resume from profile".

## Open questions for the owner (recommended answers)
1. Single source of truth: should the profile be the one place to type jobs, projects, education and links, with Portfolio and the base resume starting from it (no two-way sync)? Recommended: yes; Portfolio keeps its own show/hide and a manual "refresh from profile".
2. People who already have a saved base resume or Portfolio: should the profile fill itself from them once? Recommended: no automatic fill; offer "Read my saved resume" on the Resume tab, going through the same review as an upload (Story 5).
3. Skill years: when dated evidence disagrees with the number the person typed, which wins? Recommended: dated evidence shown first, typed number kept beside it and used when there are no dates; the person can pick.
4. Projects from a resume: the built-in reader will find them poorly. Accept that the AI reader (within its existing allowance) finds projects and the built-in reader says "add projects by hand"? Recommended: yes; no new paid use.
