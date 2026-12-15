# 0053: An "Also check Promotions" switch for the Gmail check

- Status: accepted (owner-approved, story 13)
- Date: 2026-12-14

## Context

The Gmail check reads the inbox but leaves out Gmail's Promotions and Social tabs (ADR 0039). Gmail often files
job alerts and agency mail under Promotions, so some real requirements were never seen. Reading Promotions for
everyone would bring in a lot of marketing mail.

## Decision

- A per-account setting, `MailSettings.GmailIncludePromotions`, **off by default** (migration `AddGmailPromotionsSwitch`, a non-null `bit` defaulting to false).
- `PUT /api/v1/mail/gmail/promotions` with `{ "on": true|false }` returns the mail status. Same rules as the sibling settings endpoints (account required, guests refused with `account_required`). The status carries it as `gmail.includePromotions`.
- When on, a check makes a **second, separate** Gmail search, `in:inbox category:promotions after:{t} -from:me`, with its own cap (`GmailPromotionsPerCheck`, default 25), so Promotions can never crowd out the main inbox's messages. The results are merged, de-duplicated by message id and sent through the **existing** intake: the same rules and AI filter keep only real job requirements.
- When off, the single query is exactly the one used before. Social is never included.

## Consequences

- More mail is read from the person's mailbox, only when they ask, and still read-only.
- AI use stays under the existing per-account daily cap (`DailyReadsPerAccount`); past it the built-in rules decide, as before.
- Up to 25 more messages are fetched per check for accounts that switch it on.
- The switch itself in the page is added separately.
