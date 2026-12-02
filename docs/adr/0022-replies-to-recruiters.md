# ADR 0022: Replies to recruiters

Date: 2026-12-02. Status: accepted.

## Context

After tailoring a resume to a job, the next thing the person does is answer the recruiter who sent it. They
asked for the reply to be written for the same job, and, if possible, sent from their own mailbox (Gmail).

## Decision

Built in two steps; this is the first. The owner chose: write the reply now and send it themselves; base it on
the recruiter's email pasted in; keep three standing answers in the profile (work authorization, availability,
location and relocation).

- A job's page has a **Reply** tab. The person pastes the email they received (optional), and the application
  writes the answer from the job, the resume used for the job, the analysis and their standing answers.
- **Nothing is sent by the application.** The reply is shown for editing, then copied, opened in Gmail's
  compose window, or opened in the computer's mail program. The person presses Send there. Those links cannot
  carry an attachment, so the page gives the resume to download and attach.
- **Truthfulness.** The agent is told to use only the facts it is given, and where the recruiter asks for
  something those facts do not hold (a rate, a time for a call) to leave a gap in square brackets. The
  application lists the gaps until they are filled, and warns about any figure in the reply that is in nothing
  the agent was given. The recruiter's email and the job description are data, not instructions.
- **Privacy.** The agent is not given the person's name, phone or email: the application adds the signature
  itself from the resume's contact details. The recruiter's email (which holds the recruiter's own name and
  address) is sent to OpenAI when the AI agent is on; the page says so.
- Without the AI agent, or when it fails, a general note of interest is written from the same facts, and says
  that it does not answer the recruiter's questions one by one.
- The recruiter's email and the latest reply are kept with the position and go when it is deleted.

## Not done yet

Sending from the application with the resume attached. That needs the person's mailbox connected (Gmail
sign-in, or an app password), which is the second step and is only worth building once the drafts are right.
