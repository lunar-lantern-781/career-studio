# ADR 0027 — Creating an account from an emailed link

Status: accepted · 2026-12-02 · changes how accounts are made where email can be sent (ADR 0023, 0025)

## Context
The owner wants creating an account to ask for basic details (first name, last name, email address,
location, and the person's resume) and to make the account only once the person has opened a link sent to
that address, where they choose their password.

## Decision
- **Step 1, details.** `POST /auth/sign-up` (a form, so the resume can travel with it) takes first name, last
  name and email (required), location and a resume file (optional; .docx or PDF, checked by content, 5 MB).
  It keeps them in `Signups` beside a user row that has **no password**, so nothing can sign in to it, and
  emails a one-time link (3 days). Asking again for the same address replaces what was entered.
- **Step 2, password.** The link opens a page that greets the person and takes a password
  (`/auth/sign-up/check`, `/auth/sign-up/complete`). Completing sets the password, marks the address
  confirmed (the link reached it), puts the name and location into the profile, and signs the person in.
- **The resume** is not read during sign-up: reading it can use the AI allowance and the person should see
  what was found. It waits (`GET/DELETE /auth/sign-up/resume`, the owner only) and the profile page offers
  "Read my resume" or "Delete it"; it is deleted once its contents are added to the profile.
- **Unfinished accounts are removed**, with their details and file, a day after their link expires.
- An address that already has a finished account is refused (`409 email_taken`), as before. "Send the link
  again" says the same whether or not an account was started.
- **Where no email can be sent** (a local copy without a key, the test API) the earlier single page with a
  password remains, since no link could arrive. `GET /auth/session` says which applies (`signupByEmail`).
  `POST /auth/register` remains for that case; an account made through it where email exists is unconfirmed
  and so cannot use AI until it confirms (ADR 0025).

## Consequences
An unauthenticated visitor can upload a file of up to 5 MB. It is bounded by the sign-in rate limit, checked
to be a Word or PDF file, stored as bytes only, never opened until its owner asks, and deleted with an
unfinished account. First and last names are free text without markup; the email greets by first name with
the value HTML-encoded.
