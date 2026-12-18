# Sprint 04 summary: flow v2 (four places, Today, one job page)

**Shipped**
- Four places, the same on phone and desktop: Today | Jobs | Prepare | Me. Network is Me > People. Every old URL has a permanent (308) redirect to a fixed path on this site.
- Today: one count of what needs you (bar badge, header and list agree, from `GET /today`), "New for you" (email jobs, then listings) with Not for me and Undo, a stage strip, and one main button that moves.
- One job page for every job, saved or not: a next-step card with one filled button per stage, a stage track (Saved, Tailored, Applied, Interview, Offer; Not going ahead in the menu with Undo), the tabs Job, Resume, Reply/Note, People and Prep, and a side column on wide screens. The Tailor set-up is folded.
- Edit a suggested point in place (owner request): Edit, Save, "Edited", Use the suggestion. The person's wording goes into the resume and is kept by Adjust.
- Phone cuts: the search form folds to one line after a search, Kind of job is a select, and the People pages are reordered.
- Owner fixes during the sprint: the job page spacing (undefined tokens; there is now a guard test), a round "…" button, and a smaller next-step card.
- Also released on 2026-12-17, separately (PR #16): the privacy, terms and about pages, live; Gmail reconnected after the Google app was published.

**Quality**
- Playwright: 3 clean full runs on the final code (381/381), plus the profile, trust, back and emails sets (381/381 each) and legal-on 5/5. Vitest 422. Server: unit 690 and integration 287.
- Code review: 0 blockers, 2 majors (stage dates on moves and Undo), both fixed, along with 8 of 9 minors. The ninth (the listing lookup) was fixed with an indexed table.
- Security review: passed, 0 Critical, 0 High. The 1 Medium (listing lookup scan, no rate limit) was fixed with an index table and a 60-per-minute per-person limit.
- Check guard: 5 items, all reviewed (check-guard.md). There are 2 deliberate signal effects, 3 test changes come from the new design, and nothing was weakened.
- UX gate: 219 checks, 22 over. The owner accepted them until 04b (decisions.md, 2026-12-17). The rows this sprint targeted (the Reply, People and Prep tabs, the tailoring review, proposed changes and Resume made) now pass on a phone.

**Slipped or carried to 04b**
- The visitor free-try screens, Find jobs results on a phone, one Jobs list (status select and Delete on rows), Me in full (one more click to People and Profile), and the word counts on the Note tab, recruiter results, listing page and Automatic email.
- Owner requests for 04b: quick actions on Today (layout first), and sending a reply on the person's click with the tailored resume attached (privacy page updated in the same release).

**Agents and time**
- Backend: stories, review fixes and the security fix.
- Frontend A: shell, job page and edit-a-point; it stalled once after finishing, and the architect verified its work.
- Frontend B: Today and phone cuts.
- Also used: code review, security review, the UX tester (3 passes) and the attention analyst.
- The longest stage was the test runs, because the database relay and parallel runs slowed them. Run heavy suites one at a time.
