# ADR 0044 — Opening a job before signing up

Status: accepted · 2026-12-10

## Context
A visitor's preview of jobs (ADR 0036) listed a few real openings, but none of them could be clicked: the rows
were plain text, and nothing said why. The owner found this by trying it, and asked that a visitor be able to
do everything with a job, limited to any two. The owner also pointed out that the preview of interview
preparation sat under the jobs on Find jobs, where a visitor would not scroll to it.

## Decision
- **Any two listings open in full.** A row in the preview is a control. Opening it fetches the listing's
  description and the address of the original posting (`GET /job-search/preview/listing`), and offers three
  things: tailor a resume to it, prepare for its interview, see the original posting. A free try opens
  `JobSearch:VisitorOpens` (2) different listings in all; opening the same one again does not count. Past
  that, the other rows stop being controls and say "Create an account to open this one".
- **The limit is the server's.** The list no longer carries the description or the posting's address, so there
  is nothing to read around the limit. What was opened is marked per visitor in the small counters table
  (`JobSearchUse`, period `o:` and eight characters of a hash of the listing's id); only listings the preview
  showed can be opened, read from what the search kept, so opening never costs a search.
- **Two jobs for a free try, not one.** This amends ADR 0028: `Guests:JobsPerGuest` (2) jobs, so that both
  opened listings can become tailored resumes, and `Guests:AiRunsPerGuest` goes from 6 to 12 to cover them.
  `Guests:DailyAiRuns` (30, all free tries together) is unchanged. The pages take the number from the
  session (`guestJobs`) and word themselves for one or for several.
- **Tailoring goes through the form that exists.** "Tailor my resume to this job" leaves the listing for
  My jobs, exactly as the full search does for an account, where the visitor uploads a resume.
- **Find jobs for a visitor has two tabs**, "Look at jobs" and "Prepare for an interview", under one box for
  the job title or skill that both use. "Prepare me for this interview" on an opened listing switches to the
  second tab with the description filled in. `/find-jobs#prepare` opens on the second tab.

## Consequences
A free try can now cost up to twice the AI runs it did. With the daily total unchanged, the allowance for all
free tries is used up by fewer visitors (after which the built-in rules are used and the page says so); raise
`Guests:DailyAiRuns` if that happens often. Two sentences on the pages say "two" for opened listings without
reading the setting, so changing `JobSearch:VisitorOpens` means changing those words. Marks for opened
listings are two small rows per visitor and are not cleared with the free try.
