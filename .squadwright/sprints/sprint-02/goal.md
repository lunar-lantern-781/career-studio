# Sprint 02 goal (owner-approved 2026-12-14): the full profile

The profile becomes the person's full record, like LinkedIn. Today experience, education and projects live only
inside the uploaded base resume; the profile holds name, title, target role and skills (level, years).

- Tabs: About you (+ LinkedIn, GitHub, portfolio, website links) | Target role | Experience | Projects |
  Education & certifications | Skills | Resume.
- Experience: employer, client, title, dates, bullets, skills used there.
- Projects: freelance / personal / academic / open source; description, dates, link (e.g. GitHub), skills used.
- Skills: show where each was used; years worked out from those dates.
- Resume upload fills all of it (ImportedResume already reads experience, education, certifications, links);
  the person reviews it.
- Later: tailoring and matching use this evidence.
- Needs new tables and APIs (owner approved the data/API change for this goal). Plan: backend contract first,
  then screens, then review, security, UX gate.

Also carried into Sprint 02: CSS @layer reorganisation (code review m9), the UX test and attention check for
Sprint 01's screens if not run before, Safari/Firefox smoke test.
