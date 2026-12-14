# ADR 0047 — A resume before tailoring, and interview preparation from a listing

Status: accepted · 2026-12-11

## Context
Two things the owner found by using the application. An account that had never given a resume was offered
"My base resume" on the new-job form; the job was saved and tailoring then failed on the next page. And a
signed-in person could not find interview preparation: it existed only inside a saved job, under a tab.

## Decision
- **No resume, no "base resume" choice.** The new-job form asks whether the account has a base resume. If it
  has none, the choice is hidden, the form says why a resume is needed, and "Tailor my resume" is stopped on
  the page, before anything is saved, until a file is chosen. "Save only" needs no resume: a job can be kept
  for later. If the form cannot find out, it offers the usual choice, and the server refuses to tailor from
  nothing as it always has.
- **"Prepare for the interview" on every listing in Find jobs.** Preparation belongs to a kept job, so the
  listing is kept first (its title, employer and description), its page opens on Interview prep, and the
  preparation is made on arrival without another press.
- **Made once.** A listing that is already one of the person's jobs (same title and employer) goes to that
  job and is not kept twice. If that job has a preparation the button reads "See my interview preparation"
  and only shows it. Arriving never makes a preparation where one exists; "Prepare again" on the job's page
  remains for someone who asks for it.

## Consequences
A kept job does not record which listing it came from, so two different openings with the same title at the
same employer are taken for one job. A listing with under 50 characters of description cannot be prepared
from, and says so.

## Amendment: Interview prep as a place of its own (2026-12-11)

Interview preparation is now one of the places in the main bar (`/interview-prep`), between My jobs and Learn,
with two tabs: **New preparation** (paste any job description; the job is saved and its preparation starts on
the job's page, with no resume needed) and **My preparations** (every kept job that has a preparation, each
opening it). A preparation still belongs to its job, so there is one copy, reachable from both places. My jobs
links to it instead of carrying a third tab. It is shown to account holders only: a visitor or a free try is
sent to the preview on Find jobs, which is where interview preparation without an account already lives.
With seven places, the bar's spacing is tightened between 761 and 960 pixels so that it still fits in one row.

## Amendment: a job's next steps, and the posting kept with it (2026-12-14)

A job kept from a listing (by "Prepare for the interview", "Yes, I applied" or "Tailor my resume to this job")
now keeps the posting's address and where it was found (`Positions.ApplyUrl`, `Positions.Source`). Only an
ordinary http or https address is kept: the server refuses anything else, and the browser checks again what it
hands from Find jobs to My jobs. Under every job's title is one slim row of small controls: **Apply on …**
(the posting, opened in a new tab; the app then asks "Applied?" and records Applied only on a yes: it never
applies for the person), **Reply to the recruiter** (opens the Reply tab), and the **Status** (moved here from
the page head). A job typed in by hand, or kept before this change, has no posting, so no Apply button.
