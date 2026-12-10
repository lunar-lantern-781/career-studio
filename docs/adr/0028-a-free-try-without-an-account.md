# ADR 0028 — A free try without an account

Status: accepted · 2026-12-02

Amended by ADR 0044: a free try now makes two jobs (not one) and has twelve AI runs (not six).

## Context
The owner wants a visitor to be able to make and download one tailored resume without signing in or
creating an account, and to be asked for an account the next time. Owner's choices: the free resume uses
the AI, within tight limits; an account made afterwards starts empty; the site opens on a start page with
"Tailor a resume", which leads to the Jobs page; Profile asks to sign in or create an account.

## Decision
- **A free try is a temporary user.** `POST /auth/guest` makes a user with no email address and no password
  and starts an ordinary session carrying a `guest` mark. Every existing rule about who owns what then
  applies unchanged: a free try sees only its own job and resume.
- **One job.** A free try may create one job (so one tailored resume, in as many downloads as it likes) and
  cannot delete it to make room for another. A second is refused with `403 account_required`.
- **AI, within limits.** A free try may use `Guests:AiRunsPerGuest` AI runs in all (6: read the resume,
  analyse, research, tailor, and a retry or two), all free tries together `Guests:DailyAiRuns` a day (30),
  inside the app's overall daily total (ADR 0024). Over a limit the built-in rules are used and the page
  says so. A free try does not need a confirmed email address, having none.
- **One per network address per 24 hours** (`Guests:PerAddressPerDay`), so clearing cookies does not give
  another. The owner confirmed that a visitor may have another free resume once 24 hours have passed, and that
  the pages must not say so: they speak only of the first free resume and of creating an account.
  The address is not stored: a SHA-256 of the day and the address is, which changes daily and is deleted
  after two days. People behind one address (an office, a household) share the one try; the answer points
  them to a free account.
- **Not kept.** A free try lasts `Guests:KeepHours` (24; the owner asked for a day or less). When the time
  is up its session stops working at once, so its work is out of reach, and the work itself is deleted the
  next time a free try starts or an account is begun (there is no background job: the API sleeps when idle). Creating an
  account does not carry its work over (the owner's choice): the account starts empty.
- **Pages.** `/home` is open to anyone and, for a visitor or a free try, is an introduction with the
  "Tailor a resume" button. On the Jobs page a free try is asked to upload a resume (there is no base resume
  to choose) and, once its job is made, is shown "create an account" in place of the form. Profile, Resumes
  and Settings show what an account adds, with "Create an account" and "Sign in". Every other page still
  sends a signed-out visitor to sign in. The session is now asked for once, in the root layout.

## Consequences
The free resume costs the owner AI runs with no account behind them; the three limits bound it (at most 30
runs a day by default). The address limit depends on the API seeing each visitor's own address behind the
platform's proxies (`Proxy:ForwardLimit`); the start of the address key is logged so this can be checked.
The job's own page is not yet reworded for a free try and still mentions the base resume in places.
