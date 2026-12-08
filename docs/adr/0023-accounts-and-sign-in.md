# ADR 0023 — Accounts and sign-in

Status: accepted · 2026-12-02 · replaces the "no sign-in" part of ADR 0003

## Context
The app was built for one person on one computer (ADR 0003): every request was the same seeded user. The
owner now wants other people to use it, each with their own profile, jobs and resumes, and to reach it over
the internet. The owner chose: sign-in by email and password, Google and Apple; anyone may create an
account; the AI features run on the owner's key with a limit per account.

Every query was already scoped to `ICurrentUser`, so nothing about the data model changes: what changes is
how the caller is identified.

## Decision
**This step: accounts with an email address and a password.** Google, Apple, the AI limit and hosting follow
as separate steps (see "Not yet").

- `Auth:Mode=Accounts` turns it on. `LocalSingleUser` remains for a copy that is deliberately single-person.
- **Session**: an ASP.NET Core authentication cookie (`cs_session`), `HttpOnly`, `SameSite=Lax`, `Secure`
  outside development, 14 days sliding. The browser reaches the API through the web app's same-origin
  rewrite, so the cookie is first-party. No token is kept in script-readable storage.
- **Passwords** are hashed with ASP.NET Core's `PasswordHasher` (PBKDF2, salted, versioned so the cost can
  be raised later). Rules (the owner's choice, 2026-12-02): 8–128 characters with an uppercase
  letter, a number and a special character; not on a list of first-guess passwords that meet those rules
  (such as `Password123!`); not the email address.
- **Guessing** is slowed three ways: five wrong passwords lock the account for 15 minutes; sign-in and
  registration share a tight per-address rate limit (`RateLimit:AuthPerMinute`, 10); an unknown address is
  refused after the same hashing work, with the same message, as a wrong password.
- **Security stamp**: each account has a random stamp carried in the cookie and compared with the database
  on every request. Changing the password replaces it, which ends every other session at once.
- **CSRF**: unchanged. Unsafe requests need the custom client header, which another site cannot send
  without a CORS preflight that the empty allowlist refuses; `SameSite=Lax` is a second barrier.
- **The owner's existing work**: with `Auth:FirstAccountTakesLocalData=true` the first account created
  takes over the old local user's row, so everything saved before keeps its owner. The API refuses to start
  with this setting outside Development, because on a server the first visitor would receive that data.
- **Web**: `/signin` and `/signup`; every other page asks `GET /auth/session` and sends a signed-out
  visitor to sign in, remembering the page. Any API answer of 401 does the same. The page to return to is
  accepted only when it is a path inside the app. The server, not these redirects, protects the data.
- Forwarded headers are honoured from the local web app only, so rate limits see the visitor's address.

## Not yet (and what each needs)
- **Email verification and "forgot password"** need a service that sends email. Until then an account's
  address is unverified and a forgotten password cannot be reset from the app. Both must be in place before
  the app is opened to the internet.
- **Google and Apple sign-in** need credentials only the owner can create (a Google Cloud OAuth client; an
  Apple Developer membership) and, for Apple, a public https address.
- **AI limit per account** and a total daily cap, since open registration plus a shared key is otherwise an
  open bill. The temporary `/ai-usage` figures are still for all accounts together.
- **Hosting**: https, a managed database, persisted data-protection keys (so sessions survive a restart),
  stored files off the local disk, and `Auth:FirstAccountTakesLocalData` off.

## Consequences
The development copy now asks for sign-in. Browser tests register one fictional account and start signed
in; tests of sign-in itself start signed out. Integration tests keep their header shortcut, except the
account tests, which run without it and prove it is not available there.
