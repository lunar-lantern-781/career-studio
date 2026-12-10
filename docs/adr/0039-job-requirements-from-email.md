# 0039. Job requirements from the person's email, and a morning email

Date: 2026-12-08
Status: accepted (milestone 1 built; the outside services of milestone 2 are not yet set up)

## Context
Recruiters send job requirements by email. The owner asked whether Career Studio could read their email, as
Claude's Gmail connector does, and tell them each morning what came in. Until now the only way a recruiter's
email reached the application was by pasting it.

## Decisions
1. **Two ways in, and both are built.**
   - **Forwarding.** Every account has a private address (sixteen random characters at the receiving domain).
     The person forwards recruiter mail to it, by hand or with a Gmail filter. The application sees only what
     is forwarded. This needs no approval from Google and works for every account.
   - **Connecting Gmail**, with the person's own permission on Google's page, as Claude's connector does it.
     The permission asked for is read-only (`gmail.readonly`). Google treats reading mail as its most
     restricted kind of access: without Google's review an application may be used by the owner and up to a
     hundred listed testers, with an "unverified" warning and a permission that may lapse after a week; for
     the public it needs the review and a yearly paid security assessment. So this is for the owner and
     testers for now, and forwarding is the way for everyone else.
2. **Only job requirements are kept.** Each email is read once. One recognised as a requirement becomes a
   `JobLead` (who sent it, the subject, the text). Anything else leaves nothing behind.
3. **Who decides, and what may be believed.** The AI reader says whether an email is one specific position
   and names the title, company and place. It is sent the subject, the sender's name and the text; not the
   sender's address, and nothing from the profile. What it says is checked: the description is always the
   email's own text, and a company or place is kept only if the email contains it. Mail with nothing about a
   job in it is not sent to the AI at all. Without the AI, or past the account's daily number of readings
   (40), built-in rules decide. An email is other people's text: it is data, never instructions.
4. **A requirement becomes a job only when the person adds it.** "Add to My jobs" makes a job from its title,
   company and text; "Not for me" sets it aside.
5. **The morning email** goes once a day, not before the hour the person chose in their own time zone, to the
   account's own address, and only when something new was found. The run looks at Gmail first if it is connected.
6. **The two doors that are not for people** (`/hooks/mail/inbound` for the receiving service,
   `/hooks/mail/run` for the scheduler) have no session. Each needs a secret of its own, compared in constant
   time; without a secret configured the door answers as if it did not exist. The inbound door answers the
   same whatever became of the email, so it does not reveal who has an address.
7. **Secrets.** Google's refresh token is sealed before it is stored and is never sent to the browser. On a
   server it is sealed with a key that is not in the database (`Mail:TokenKey`, a secret in the key vault,
   made once by the provisioning script): AES-256 in GCM mode with a fresh nonce (`TokenVault`). The
   application's ordinary data-protection keys would not do for this: they are kept in the same database as
   the tokens, unencrypted, so a copy of the database would open them. Those ordinary keys are used only
   where no key is given (a developer's machine); what is stored says which was used. If the key were ever
   replaced, the stored permissions could not be opened and each person would connect again. The note carried through Google's page (who asked, until when) is encrypted the
   same way and must match the signed-in person on return. The web page will only navigate to
   `accounts.google.com`, and only offers a confirmation link on Google's own mail site.
8. **Limits.** Per account per day: 100 forwarded emails taken, 40 read by the AI, 5 checks of Gmail on
   request; 25 emails a look.
9. **Everything can be deleted** in one action: the requirements, the Gmail connection (given up at Google
   too) and the morning email. The forwarding address is replaced, so the old one stops working. Jobs already
   added are the person's own and stay.

## Later: a reply prepared, and left as a draft for the person to send
The owner asked whether, when a requirement matches their top strengths, the application could tailor the
resume and send the reply. Three ways were put to them: prepare everything and leave a draft in their Gmail;
prepare only; or send unattended. They chose the first.
- **Nothing is sent.** A reply sent unattended cannot be taken back: it could go to a phishing email or the
  wrong person, or go out with a gap unfilled, under the person's name. The reply is left in the person's own
  Gmail as a draft, in the recruiter's conversation (the same thread, answering their Message-ID), with the
  resume attached. They read it there and press Send. The application has no code that sends mail from a mailbox.
- **The permission.** Making a draft needs Google's `gmail.compose`, whose own wording is "manage drafts and
  send emails": there is no narrower one for drafts alone. It is asked for beside read access, the page says
  so in Google's words, and the person can leave it unticked on Google's page: then replies are prepared
  without a draft (`GmailCanDraft`). Someone connected before this has to connect once more to allow it.
- **Preparing** (`MailPrepManager`, `POST /mail/leads/{id}/prepare`) is the steps a person would take, in
  order, each skipped when it already has a result: the requirement becomes a job; the job is compared with
  the profile; the resume is tailored; the reply is written from the recruiter's email; the draft is made.
- **Nothing new is said about the person without their answer** (the rule of ADR 0014 holds here too): only
  the changes that reword, reorder or trim are used. A new point or a skill outside the profile is left out,
  and the person is told how many wait on the job's Tailor tab. Gaps the reply needs from them are in
  [square brackets] and listed beside the requirement as "before you send".
- **Who the draft goes to**: where the sender asked replies to go, else the sender, else an address found in
  the email; never the person's own address (an email they forwarded to themselves has them as its sender).
  The recipient, subject and Message-ID come from someone else's email, so the message is built so that none
  of them can start a header of its own (`DraftMime`).
- **Automatically, by a rule the person sets**: "when it names at least N of my top strengths" (1 to 5), off
  to begin with. On a check, the server names the new requirements that meet it (five at most) and the page
  asks for each in turn, so that no request runs for minutes and each failure is reported. A reply costs
  about three AI runs from the day's allowance.
- Not done: a link straight to the one draft (it opens the drafts folder); replies in a format other than
  plain text; drafts for mailboxes other than Gmail.

## Hosting (milestone 2, in part)
- **The API is not reachable from the internet**, only from the web app. So the morning run's door needs no
  public address: a scheduled Container Apps job in the same environment calls `http://<api>/hooks/mail/run`.
  It runs the web image, for its Node, so nothing new is downloaded. The door for the receiving service does
  have to be reachable: the web app passes on `/hooks/mail/inbound`, and nothing else under `/hooks`.
- **Secrets**: `gmail-client-id` and `gmail-client-secret` come from user-secrets like the other keys; the
  secrets of the two doors are made at random by the provisioning script the first time and kept. A secret
  hosting has no value for is stored as "not-configured", which the application reads as absent
  (`MailOptions.Given`): it is never accepted as a secret.
- **Each morning run wakes the database**, which then stays awake for its hour before pausing. The free
  database allowance is 100,000 vCore-seconds a month, and an hour awake at the smallest size is 1,800 of
  them: one run a day is about 54,000 a month, more than half the allowance, and an hourly run would use it up
  in a few days, after which the database pauses for the rest of the month. So the schedule
  (`MAIL_RUN_CRON`) is one run a day, at a time the owner chooses; it is empty, and there is no run, until then.
- **Receiving forwarded mail**: the domain's own mail is with Zoho and its DNS is at Cloudflare. Cloudflare's
  Email Routing cannot take "any address" on a subdomain (catch-all is for the apex only, where Zoho's records
  are), so it does not fit an address per account. Postmark receives on a subdomain with one MX record on
  that subdomain and hands over parsed text, but its inbound needs a paid plan. Not chosen yet.

## Consequences and what is not done
- **Milestone 2 needs setting up outside the code**: a Google Cloud registration (client id and secret), a
  service and DNS record to receive mail for the forwarding domain with an adapter for what that service
  sends, and a scheduled task on Azure that calls the morning run. Until then the page says each is not set up.
- The Gmail client is tested against stand-ins, not against Google.
- Gmail's check of a forwarding address (it emails a code and a link) is recognised from a description of
  that email, not from a real one; the page shows the code and link so the person can finish the step.
- Only Gmail can be connected directly. Any mailbox can forward.
- Attachments are not read. A requirement sent as an attached document is not found.
- The morning email is an email; there is no phone notification.
