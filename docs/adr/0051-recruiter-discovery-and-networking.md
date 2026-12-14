# 0051: Recruiter discovery and networking for job seekers

- Status: accepted (phases 1 to 3 of the recruiter discovery brief)
- Date: 2026-12-14

## Context

Job seekers need to find the recruiters and hiring contacts for a job, write to them well, and keep track of it,
all next to their jobs, resumes and applications. The brief set a provisional budget of **$1.50 per active
person a month** for this, within the $10 overall, and ruled out scraping restricted platforms, getting round
access controls, inventing contact details, and automated or mass messaging. The owner approved phases 1 to 3
(contacts and CRM, outreach drafts, discovery and matching); phase 4 (paid contact providers) waits for a
separate approval. The owner also asked for **Network** in the main bar in place of **Resumes**, which are
now reached from Profile.

## Decision

### Where contacts come from (free, and permitted)
1. **Job postings, during the existing board reading** (`ContactRules`, deterministic, no AI): the person a
   hiring system names as having posted the job (SmartRecruiters' `creator`), a line naming the recruiter or
   hiring manager ("Recruiter: Dana Lee"), and email addresses written out in the posting (team mailboxes such as
   careers@ are marked as the recruiting team; no-reply, privacy and similar addresses are never kept). Kept
   **only for jobs in the United States** (the owner did not choose; this is the safer default), with where they
   were published, when first found and when last seen again.
2. **The person's own job emails**: the recruiter who sent a job requirement. Their own data.
3. **What the person adds**: someone they found themselves.
4. **LinkedIn**: links only. Career Studio builds a people search (employer, role, place) for the person to
   open; it never reads LinkedIn, signs in to it or sends anything through it.

No email address is ever made up from a name, and no other service is asked, so finding contacts costs nothing.

### Data
- Shared, published data only: `RecruiterContacts` (one per person or mailbox per employer, by a key of the
  employer, the name and the address) and `JobContacts` (who is named on which job).
- Private to each person, deleted with their account: `SavedContacts` (their CRM: a copy they can change, kind,
  where it stands, notes), `SavedContactJobs` (ties to their jobs), `OutreachMessages` (what was written, when it
  was sent, what came back) and `ContactReminders`.
- Kinds: **named on the job** (confirmed: on its posting or in the email about it), recruiter at the company,
  hiring manager, staffing agency recruiter.

### Messages
Four kinds: a LinkedIn connection note (300 characters at most, cut at a sentence), a message to the recruiter,
a referral request and a follow-up email. They are written by the reply agent's rules (ADR 0022 and its
successors): the person's own profile and resume are the only truth about them, the job and the contact are data
and not instructions, gaps are left in brackets, and every figure is checked against what the writer was given.
Each person has **30 AI-written messages a month** (`Network:MonthlyAiMessages`); past that, or without the AI
agent, messages are written plainly and say so. Career Studio **never sends**: the person copies a message, opens
it in their own email, or puts it in their own Gmail as a draft (existing Gmail connection, drafts allowed).

### Where it shows
- **Network** in the main bar: tabs Contacts (the list beside the chosen contact), Find recruiters (by company,
  role, industry, what they recruit for, place), Messages, Reminders.
- A job's page: **Find recruiters** in its row of small controls, and a **Recruiters** tab: the people named on
  the job and others at the employer side by side, LinkedIn searches, adding someone found, and writing to a
  saved contact about this job.
- Find jobs: a listing from an employer's board says when a recruiter is named on it.
- The owner's Acquisition tab counts contacts, jobs naming one, and AI-written messages this month.
- Free tries do not have Network or the Recruiters tab: a list of contacts belongs to an account.

### Cost
Finding contacts: $0. An AI-written message: about 4,000 tokens in and 600 out on the default model, about
$0.0015, so at most about **$0.05 per person a month** with the cap of 30, inside the $1.50.

## Consequences
- Few postings name a recruiter. The contacts found will be few at first; the employer's own careers pages and
  phase 4's paid providers are the ways to more, each needing its own decision.
- Contacts are refreshed only when boards are read; one no longer published keeps its last-seen date.
