# ADR 0048 — Jobs read from employers' own boards

Status: accepted (first increment) · 2026-12-12

## Context
The owner's brief (`Career_Studio_Job_Discovery_Implementation_Brief.docx`) asks for many more jobs, from
several permitted sources, with a way to apply. The audit (`docs/job-discovery/capability-matrix.md`) found
that Career Studio kept no jobs at all: it asked one paid service on request, about 63 searches a month for
everyone, 30 jobs a search. The owner's budget for job sources is $10 a month in all, to begin with.

## Decision
- **Read the boards employers publish.** Greenhouse, Lever and Ashby each publish an employer's open jobs at
  a public address meant to be read by programs, with no key. `JobBoardReader` reads all three. The addresses
  are fixed in code; only the board's name varies and it must be a plain name, so the registry cannot be
  used to send a request anywhere else. An answer is read up to a size ceiling.
- **A registry, and nothing read until the owner says.** `Employers` lists the boards. Each is added switched
  off. Switching one on is the owner's say that it is the employer's real board and may be read. Eighty-one
  boards are proposed (`JobBoardSeeds`), each of which answered when checked on 2026-12-11.
- **Jobs are kept, shared, and hold nothing about anyone.** `InventoryJobs` has the job as the board gives it,
  as plain text, with when it was first seen, last seen, and whether the board still lists it. Who looked,
  saved or applied stays with that person's own jobs.
- **Kept in step with the board.** A reading adds new jobs, updates changed ones and closes those the board
  no longer lists. A board that cannot be read, or that suddenly lists nothing, closes nothing.
- **Reading is asked for by the owner, not scheduled** (the owner's choice for now). It is done behind the
  request by a hosted service, one board after another with a pause between.
- **Shown first in Find jobs, behind a switch.** With `JobInventory:Enabled`, a search shows the employers'
  own jobs whose titles have the telling words of the title searched, marked "Direct from the employer" and
  under a tab of their own, then the listings service's as before. They are shown when that service is not
  set up, has no searches left or does not answer, and they cost no search. The switch is off by default.
- **Apply.** A listing's link is "Apply" and opens the employer's own page in a new tab. Back on the page the
  person is asked whether they applied; a yes keeps the job under My jobs as applied for. Career Studio
  never applies for anyone.
- **Country.** The pilot is the United States. A job known to be elsewhere is left out. Most boards give no
  country, so it is guessed from the place (a state's two letters, a country's name, a large city) and left
  unknown, and shown, when the place says neither.

## Measured (2026-12-11, one reading of the 81 proposed boards)
14,953 open jobs in 36 seconds, none failed; 1,258 posted in the past week; average description 6,577
characters. Titles matching a search: "Software Engineer" 2,098, "Account Executive" 1,294, "Product
Manager" 648, "Backend Engineer" 226, "Data Engineer" 171, "Project Manager" 28, "Senior .NET Developer" 0.

## Not built yet
A schedule; more systems (SmartRecruiters, Workday, USAJobs); related titles (which is why a ".NET
Developer" finds nothing among these employers); folding one job found by two sources beyond title and
employer; a digest of new matches; these jobs on the start page and in the visitor's preview; cost in money.

## Consequences
- **Rights are the owner's to settle.** These addresses are public and meant for programs, but each system's
  terms have not been read for republishing its listings. That is why nothing is read by default.
- The proposed employers are technology companies, so other lines of work find little until more are added.
- About 200 MB for 15,000 jobs. SQL Server Express allows 10 GB a database: room for the pilot, not for the
  brief's 150,000.
- The guessed country is wrong for places that share a name ("Dublin, CA").
