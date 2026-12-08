# ADR 0025 — Email confirmation and password reset

Status: accepted · 2026-12-02 · completes two of the "not yet" items of ADR 0023

## Context
Anyone may create an account, and the AI features are paid for by the owner. An address nobody has confirmed
costs nothing to make, and a person who forgets their password had no way back in.

## Decision
- **Sending**: `IEmailSender`, implemented with ZeptoMail's email API (`ZeptoMail:ApiKey`, a secret kept in
  user-secrets or a vault; `Email:FromAddress`, `Email:FromName`, `Email:PublicUrl`). Tracking of opens and
  clicks is off. No automatic retries: every email can be asked for again. Logs hold the subject and the
  provider's status only, never the recipient or the text. Without a key nothing is sent and nothing waits
  on email. The owner's existing ZeptoMail Mail Agent and sending domain are used for now; the sender is a
  setting, so a domain of the app's own is a configuration change.
- **One-time links** (`AccountTokens`): 32 random bytes in the link, only their SHA-256 hash in the database.
  A confirmation link lasts 3 days, a reset link 60 minutes; each works once; asking for a new one removes
  the earlier ones; at most one email of a kind per account per minute. The secret travels after `#`, which
  browsers do not send to servers, and the page removes it from the address bar as soon as it has read it.
- **Confirmation**: registering sends the link. Until it is opened the account works, but AI runs are
  refused with a sentence saying why (the built-in rules are used), and every page shows a reminder with
  "Send the link again". Required only when people sign in and email can be sent.
- **Forgotten password**: the answer is the same whether or not the address has an account. Setting the new
  password replaces the security stamp (every session ends), clears a lock, and counts as confirming the
  address, since the link reached its inbox.
- All of these routes share the sign-in rate limit.

## Consequences
An account whose owner mistyped their address can never confirm it; they register again with the right one.
Changing an account's email address is not offered yet. Browser tests stand in for the API's answers on the
link pages because the test API sends no email; the links themselves are tested against the API with a
sender that keeps the emails.
