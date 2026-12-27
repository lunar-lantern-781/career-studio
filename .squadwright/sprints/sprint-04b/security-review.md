# Sprint 04b security review (stories 2 to 4)

Date: 2026-12-23. Working tree on `tailoring` against `d960038`, untracked files included. Local instance only.

**Re-checked later on 2026-12-23: see "Re-check" at the end for the current state.**

**First verdict: FAIL. 1 High blocks the release; 0 Critical, 5 Medium, 9 Low.**
The send path itself held: no way was found to send automatically, to a client-chosen address, twice, or as someone else. The failures are about data deletion, privacy wording, and what the person is told.

## Findings

| # | Severity | Category | Where | How to reproduce | Impact | Fix |
|---|---|---|---|---|---|---|
| H1 | **High** | Data | `Inbox/DataObjects/ReplySend.cs:79` (no foreign key), `Identity/Managers/AccountManager.cs:315-328`, promise at `app/privacy/page.tsx:123` | Send one reply, then run account deletion. **Reproduced:** user gone, `ReplySends` 0 rows, `ReplySendAudit` still 2 rows with recipient address, subject, user id. Nothing ever removes them (no cleanup job). | Personal data, including a third party's address, stays indefinitely after "deletes your account and its data ... at once" and past the published 30 days. | In `DeleteAccountAsync`, inside the transaction, delete `ReplySendAudit` where `UserId == id`. If a record must survive, blank address, subject, user id, client key and Gmail id, and say so on `/privacy`. Add a test that sends, deletes the account and expects 0 rows in both tables. |
| M1 | Medium | Data | `Inbox/Managers/MailManager.cs` `DeleteAllAsync` (lead delete at :249); `MailSettings.tsx:434` | Send a reply, then "Delete everything kept about my email". **Reproduced:** 204, leads 0, but `ReplySends` 1 and `ReplySendAudit` 2 remain, and the job page still shows the recipient. | The page says "Everything kept about your email was deleted." That is false. | Delete both tables' rows for the user there too, or name the exception in the dialog, the success line and `/privacy`. If rows are deleted, keep a count or time-only record so deletion does not reset the 5/20 limits. |
| M2 | Medium | Data (disclosure) | `app/privacy/page.tsx:86-116, 132`; `MailSettings.tsx:297`; `lib/legal.ts:13`; `ReplySend.cs:43` | Read the pages against the code. | (a) Neither page says a send is recorded: recipient, subject, attachment, Gmail message id, outcome, time. (b) No retention is stated; `RetentionMonths = 12` is a constant nothing uses, so retention is really forever. (c) Line 132 "never ... emails a recruiter for you" contradicts the new Send text. (d) Line 108 says Gmail data is used "only to find job emails and leave reply drafts", which omits sending. (e) "Last updated" is still December 17. | Add to "What we keep" and Me > Email: "When you send a reply from here we keep who it went to, the subject, which resume was attached, when, and whether it was sent. Not the message text in that record." State the period only once the cleanup job exists; build it (daily, both tables) before publishing "12 months". Correct lines 108 and 132 and the date. |
| M3 | Medium | Data / phishing | `ReplySendManager.cs:46-52, 193`; `ReplySend.tsx` (To and confirm lines); `lib/jobPage.ts:149` | Email with From `dana@fabrikam-staffing.example` and Reply-To `evil@attacker.example`. **Reproduced:** preview `to=evil@attacker.example`, `warnings=[]`; same for an `xn--` lookalike. When there is a sender name, no screen shows the From address, and `sourceEmailText` prints the sender's name beside the Reply-To address. | The person does see the real destination twice (To, "Send to ...?"), but not that it differs from the sender. A resume, phone and work authorization go to an impersonator. | Return `from` in the preview. When the Reply-To domain differs from the From domain, warn: "Replies go to X, not to Y who wrote to you. Check it before you send", and repeat it in the confirm line. Also warn on `xn--`. Show both addresses in the source email. |
| M4 | Medium | Integrity | `ReplySendManager.cs:128, 243-247, 56`; `ReplySend.tsx:129, 202-205`; `replySend.ts:92` | Three routes, API side **reproduced**: (1) delete the job while Gmail is answering: the message is sent, the API answers 500, the audit stays at `sending`; the page's default branch then says "The reply was not sent." (2) A `sending` row 3 hours old (crash) with a new key, which is what a reload produces: 409 "being sent. Wait a moment", forever. (3) `send-preview` for a stale or unconfirmed reply returns `canSend=true` with no warning. | The person is told a sent email was not sent and may send it again by hand. Breaks the criterion "ambiguous state shows check Sent in Gmail". The audit lacks the outcome. The app itself never resends. | Record the outcome and audit row first, in their own save, then update the position if it still exists. Treat `sending` older than 2 minutes as unconfirmed in `SameVersion` and in the preview (new blocker `send_unconfirmed`). In the page, a network error, 500 or unknown code on send means unconfirmed, not "not sent". |
| M5 | Medium | Integrity | `ReplySendManager.cs:197` (`TailoredAsync` runs again at send); request contract | Open the preview ("Resume One.docx"), tailor again in another tab, press Send. **Reproduced:** "Different Resume.docx" was sent. | Breaks the binding rule "only the one reply the person previewed" for the attachment. It is still the person's own resume for that job. | Preview returns an opaque `previewToken` (or hash) over recipient, attachment id and its revision, and reply version. Send requires it and answers 409 `preview_changed` on a mismatch. Make the attachment name a link that opens the file. |
| L1 | Low | Consent | `MailSettings.tsx:231-241` | Read. | See "Consent" below: the unverified-app warning is only inside the closed disclosure. | One visible line above the button. |
| L2 | Low | Consent | `MailSettings.tsx:342` | Read. | The automatic setting no longer says that the job is added to My jobs and a **draft is put in Gmail** with the resume, without asking each time. | Restore: "The job is added to My jobs and the reply is left as a draft in your Gmail." |
| L3 | Low | Compliance | `google-verification-wording.md` | Read against code. | Not accurate: "When the user opens one of those emails ... prepares a reply" (automatic preparation drafts for unopened emails, up to 5 per check) and "on a second screen" (it is a line on the same page). | Correct both **before the owner submits it to Google**. |
| L4 | Low | Integrity | `ReplySend.tsx:121` | Send, get a network error, edit the text, press again with the same key. API side **reproduced**: the first result comes back. | The page then shows the edited text as what was sent. | Reset the key when the text changes after a definite refusal; otherwise do not show the local text as sent. |
| L5 | Low | Input | `DraftMime.cs:44, 82` | Reply-To `"<dana@...>" <evil@...>` picks the address in the display name; `<a>, <b>` silently picks the first. **Reproduced.** | Wrong recipient, but the one shown is always the one used. | Parse with a mail-address parser; for several addresses use From and warn. |
| L6 | Low | DoS | `PrepareRunner.cs:43-49` | Read. "One per person" is check-then-add, and there is no cap across people. 12 parallel starts gave 1 run, 11 refusals: the race was **not** reproduced. | Bounded by 10 requests a minute per IP and the AI allowance. | Lock per user, plus a global semaphore (for example 4). |
| L7 | Low | Audit | `ReplySend.cs:36-60` | Read. | Insert-only is a convention; the app's database login can update or delete. | Accept for now, or deny UPDATE on the table to the app login. |
| L8 | Low | Config | `MailSender.cs:44`, `ModuleRegistration.cs:105` | Read. | The guard covers only `Testing`. Playwright's API runs as `Development` with the **real** sender registered; it is unreachable only because the Gmail keys are blanked and the send route is mocked. The backlog asked for a fake there. | Add `Mail:SendEnabled` (false unless set in production) and check it in the constructor. |
| L9 | Low | Integrity | `ReplySend.tsx` | Read. | Send does not check for unfilled `[gaps]`, so "[your expected rate]" can go to a recruiter. | Warn beside Send when the text still has a `[...]` gap. |

## Consent: is the folded text adequate?
Mostly. Before Connect Gmail the page still says, unfolded, that the app reads the inbox, can leave a draft, and sends only the previewed reply. Google's own screen then states the permission's wording before anything is granted. So folding that wording is acceptable. The **unverified-app warning is not adequate folded**: it is a security warning the person is about to be asked to click past, and should be told first. Suggested visible line: "Google will ask to let Career Studio 'manage drafts and send emails', and will warn that the app is not verified yet."
People who connected earlier did so under "It never sends". Their permission already covers sending, and Send needs two presses, so no re-consent is needed technically; whether Google expects notice of the changed use is **needs check** (owner).

## Account deletion and data export
| Data | Account deletion | "Delete everything about my email" | Delete the job |
|---|---|---|---|
| `ReplySends` | removed (cascade) | **stays** (M1) | stays |
| `ReplySendAudit` | **stays** (H1) | **stays** (M1) | stays |

No account data export was found in the code, and the privacy page does not promise one. If a copy is requested by email, both tables must be included by hand.

## What held
| Area | Result | How |
|---|---|---|
| Access to all 5 new routes | no session 401, guest 403, other user 404 | live |
| CSRF | send and prepare-start without the header 400; cross-origin preflight gets no allow header | live |
| Recipient | `to`, `TO`, `replyTo`, `attachmentId`, `__proto__`: 400, nothing sent | test host |
| Header injection | CR/LF, NUL, U+2028, U+0085 and bidi characters in the subject stay inside one encoded Subject; Reply-To with CRLF + Bcc, or a Cyrillic lookalike, is rejected and From is used | test host |
| Malformed input | null, empty, broken, wrong types 400/422; `text/plain` 415; over 1 MB 413 | both |
| Idempotency, concurrency, 5/hour, 20/day, unconfirmed, audit without text | the build's own tests pass | test host |
| Logs | no recipient, subject, body or token in the captured logs | both |
| Gmail refresh or send failure | token-step errors are clean failures; a lost send answer is unconfirmed; no automatic retry handler | read |
| Jobs list | own rows only; bad filter 422; extreme page numbers safe | both |
| Prepare runner | keyed by user and email, ownership checked first; 429 with Retry-After after 10 a minute | live |
| Untrusted email | script and HTML in name, subject and body come back as JSON text with `nosniff`; React escapes it, no raw HTML sink added | live + read |
| Prompt injection | email is marked as data; the AI's output cannot set the recipient or trigger a send; the person edits and confirms | read (no AI key used) |
| Unverified accounts | connecting Gmail requires a confirmed address, and sending requires that connection | read |
| Sessions | a copied cookie is refused after sign-out; HttpOnly, SameSite=Lax | live |
| Visitor free try | no backend change; second try from the same address 403; no new browser storage of resume text; 24 h guest cleanup unchanged | live + read |
| Secrets, dependencies | no key patterns in the diff or untracked files; no new packages; npm (production) and NuGet audits report 0 | run |

## How it was tested
- **Test host with the fake sender** (dev SQL, throwaway databases): 5 probe tests of mine, kept outside the repo, plus `ReplySendTests`, `JobListTests` and `SecurityTests`: 36 passed. These are the integration tests the build notes list as not yet run.
- **Live API on 5292**, own database `CareerStudio_E2E_sec`, keys blanked, outbound proxy pointed at a dead port. Stopped afterwards; database dropped.
- H1 called `AccountManager.DeleteAccountAsync` directly. Live `POST /auth/delete-account` was also run and works, on an account that had not sent anything.
- **Not tested:** the screens in a browser (UI findings are from reading the code), a real Gmail send, real AI output.
- No project code was changed and no email was sent.

## Re-check (2026-12-23, after the fixes)

**Verdict: PASS with sending off** (0 Critical, 0 High open). **Not ready to switch sending on:** 2 Medium are open (M5 in part, N1). **The privacy text is not ready for the owner's approval** until W1 to W5 below are corrected.

### Earlier findings
| # | State | Evidence |
|---|---|---|
| H1 account deletion | **Closed** | Both tables 0 rows after deletion, also when the account is deleted during a send (test host). Guest cleanup: a seeded old guest with rows in both tables left 0 and 0. |
| M1 "Delete everything" | **Closed**, except a narrow race (N2) | Audit rows deleted; rows of the last 24 h blanked, older ones deleted. The hourly limit and an unconfirmed hold survive it. |
| M2 disclosure | **Partly open** | The record, 12 months and the cleanup job now exist and are described. Wording still to correct: W1 to W10. |
| M3 Reply-To | **Closed** | Different domain, same organisation, several addresses, a group, an address inside the display name, `xn--`: all warn or fall back to From with a warning. Both addresses are named in the confirm line (read). |
| M4 sent shown as not sent | **Closed** | Job deleted during a send, a stale `sending` row, an unexpected error: recorded and shown as sent or unconfirmed. |
| M5 attachment differs from the preview | **Open in part (Medium)** | Tailoring again: 409 `preview_changed`. But **editing the same resume** after the preview keeps the token valid: my edited name was inside the file that was sent, 200. The token and `ContentHash` bind the resume id, not its revision (`ReplySendManager.cs`, `Token`, `HashOf`). **Fix:** add the resume's `revisionId` and name to both. |
| L1 L2 L4 L5 L8 L9 | **Closed** | L1, L2, L4, L9 read; L5 and L8 run. |
| L3 Google text | **Open** | See "Google text". |
| L6 prepare runner | **Closed** | Read: one lock, 4 at most across everyone. |
| L7 audit insert-only by convention | **Accepted** | Exceptions are now documented. |

### New findings
| # | Severity | Where | How to reproduce | Impact | Fix |
|---|---|---|---|---|---|
| N1 | **Medium** | `ReplySendManager.ResolveAsync` (`s.PositionId == positionId`) against `UnresolvedAsync` (by job email) | Unconfirmed send, delete the job, add the same email again. **Reproduced:** the preview shows the hold with its `sendId`, but `send-resolve` is 404 on the new job and on the old one. | The person cannot answer. The hold lasts until the 12-month cleanup, or until they delete all their email data. Nothing is sent twice. | Look the send up by user and job email (`LeadId`) instead of the job id. Add a test. |
| N2 | Low | `ReplySendManager.SendAsync` (saving the outcome) against `MailManager.ForgetSendsAsync` | "Delete everything" while Gmail is answering. **Reproduced:** a new audit row is written afterwards with the recipient and subject, and the Gmail id is put back on the blanked row. | That row stays up to 12 months although the page said it was deleted. The window is a few seconds, 45 at most. | When saving the outcome, reload the row under the same user lock; if it is anonymised, save only the status and write no audit row. Take that lock in `ForgetSendsAsync` too. |
| N3 | Low | `ReplySend.tsx` unresolved block; `ResolveAsync` | Unconfirmed send, "Delete everything", connect again. **Reproduced:** the page offers "It was sent / It was not sent" and both answer 404. | Dead end for up to 24 hours, on every job email. | Return `sendId: null` and a `holdUntil` for a blanked hold, and show "You can send again after {time}" without buttons. |

### `send-resolve` and the preview token
- Resolve: no session 401, guest 403, no CSRF header 400, other user 404 on either job, wrong id 404, bad values 422, extra field 400. A send Gmail confirmed cannot be reopened (409), nor can one the person said was sent.
- "Not sent" cannot get past the limits: the 6th try in the hour was 429. It does let someone send the same reply again by answering untruthfully; that is inherent in asking them, is audited, and only affects their own mail.
- Token: another user's, another job's, forged, or with a wrong hash gives 409; missing gives 422; nothing was sent. It is an unkeyed hash, so its owner could compute one, but it must still match the server's current state, so that gains nothing.
- Sending off: the server answers 409 `sending_off` whatever the client sends. The real sender, configured from `appsettings.json` and from `appsettings.Production.json`, refuses before any network call (0 calls).

### Wording checked against the code
| # | Where | Sentence | Problem | Suggested text |
|---|---|---|---|---|
| W1 | `/privacy` email section; `MailSettings.tsx:424, 434` | "deleted within about a day"; "removed within a day" | **Untrue.** Rows become deletable 24 h after the send, and the job runs once a day, so it can be about two days. | "deleted within two days" (or run the cleanup hourly and keep the text). |
| W2 | `/privacy`, same paragraph | "we keep them that long only to hold the limits on sending" | **Untrue.** They also hold back an unconfirmed send, and it does not say what stays. | "Until then we keep only your account, the time and the result, to hold the limits on sending and to avoid sending a reply twice." |
| W3 | `/privacy` and Me > Email, all Send sentences | "It sends one reply at a time, with your tailored resume attached"; "It sends only the one reply you preview and press Send on" | **Misleading while sending is off**: it reads as available today. | Add on both: "Sending from Career Studio is not switched on yet. Until it is, a reply is only left as a draft and you send it from Gmail." Remove it when sending goes on. |
| W4 | `/privacy`, "What we never do" | "the only email it sends is the one reply you preview" | **Untrue** as written: the app also emails you (sign-up, password reset, morning email). | "the only email it ever sends from your account is ..." |
| W5 | `/privacy`, "Writing a reply" (older text) | "the recruiter's email if you pasted it" | **Untrue** for job emails: the email's text is sent to OpenAI without pasting, also when replies are prepared automatically. | "and the recruiter's email, whether you pasted it or the job came from it" |
| W6 | `/privacy` and `MailSettings.tsx`, send record | list of what is kept | Leaves out Gmail's message id, the link to the job and job email, failed or unconfirmed tries, and that deleting the job or disconnecting Gmail does not remove the record. | Add: "Gmail's id for the message and which job it was for. Tries that failed are recorded too. Deleting the job or disconnecting Gmail does not remove the record." |
| W7 | `/privacy`; `MailSettings.tsx` success line | "Everything kept about your email was deleted" | Jobs already added stay, **including the text of the recruiter's email and the reply**. The dialog says jobs stay, not that the email text does; `/privacy` does not mention it. | "Jobs you already added stay, with the email text and reply saved in them. Delete the job to remove those." |
| W8 | `/privacy` | "open Job emails and choose Disconnect"; "from Settings" | Out of date: these are now in Me > Email and Me > Account. | Use the current names. |
| W9 | `/privacy`; `MailSettings.tsx:239` | "up to 25 each time" | With Promotions on it is up to 25 more. | "up to 25 each time, and up to 25 more from Promotions if you switch it on" |
| W10 | `/privacy`, "Records are kept for 12 months and then deleted" | true to within a day | Backups keep copies for 14 days; this is said only under account deletion. | Add "Backups age out after 14 days" here too. |

True as written: `AccountSettings.tsx` (deletion includes the records of replies sent); "The message text is not in that record" (only a hash is kept); deletion at once with the account; the visible unverified-app line; the automatic-draft sentence.

### Google text (`google-verification-wording.md`): keep "do not submit yet"
| Sentence | Check |
|---|---|
| "prepares a reply ..., with the resume tailored for that job attached" | **Not always true.** If nothing could be reworded, or tailoring fails, the draft carries the uploaded resume. Say "with the user's resume attached, tailored for that job where possible". A *sent* reply always carries the tailored one. |
| "as a draft ... in the same thread as the original email" | True only for emails found in Gmail; forwarded ones start a new thread. Add "when the email was found in Gmail". |
| "The recipient is always the person who sent the original job email (its Reply-To or From address)" | A Reply-To can be someone else. Say "always the original email's Reply-To or From address, shown to the user before sending". |
| "The message text is not stored in our logs" | True, but the reply is stored with the job in the database. Add "It is saved with the job in the user's account until they delete it." |
| Automatic preparation, second press, limits, no scheduled or bulk sending, no changes to existing mail, scope reasons | Match the code. |
| The whole text | Describes sending, which is off in production. Submit when it is about to be switched on. |

### How it was re-checked
- 8 probe tests of mine with the fake sender, and `ReplySendTests` plus `JobListTests`: 51 passed. Throwaway databases; recipient addresses and tokens did not appear in the captured logs.
- **The live API on 5292 did not start this time** (two tries, no output, machine heavily loaded by the parallel run), so the guards on `send-resolve` were tested in the test host with real sessions instead. `CareerStudio_E2E_sec` was dropped and no process was left running.
- **Not tested:** the screens in a browser, a real Gmail send, real AI output.

## Final re-check (2026-12-23, evening)

**Ship with sending off: PASS** (0 Critical, 0 High; N4 cannot happen while the server refuses sends). **Switch sending on: NOT YET**: N4 below is open (small fix). **Wording:** W1 to W10 are corrected except one phrase of W2 and one of W3; older sentences to correct are listed below.

### Code
| # | State | Evidence (test host, fake sender) |
|---|---|---|
| M5 | **Closed** | Same resume edited, renamed, or only its accent colour changed after the preview: old token 409 `preview_changed`, 0 messages reached the sender; a new preview sends the new version. Racing: 16 sends each with an edit at the same time: 2 sent (the previewed text), 13 refused before the file was made, 1 refused after it, 0 with unpreviewed text. |
| N1 | **Closed** | Job deleted, email added again: the owner settles it from the new job (200) and can send again. Another user: 404 on that job and on their own; the owner on the old job: 404; the status did not change. |
| N2 | **Closed as reported** | "Delete everything" while Gmail is answering: one blanked row with its status, no address, subject or Gmail id, no audit row. Account deleted mid-send: 0 rows in both tables. An earlier moment is still open: N4. |
| N3 | **Closed** | Blanked hold: `send_held`, `canSend` false, `unresolved` null, `hold.until` = send + 24 h; a send gives 409 and reaches nothing. Read in `ReplySend.tsx`: no Send and no "It was sent / not sent" buttons; "Leave it as a draft" stays and sends nothing. |

| # | Severity | Where | How to reproduce | Impact | Fix |
|---|---|---|---|---|---|
| N4 | **Medium** (blocks switching on) | `ReplySendManager.SendAsync`, after `LockAsync` (line 116) | Press Send, and "Delete everything" finishes while the Word file is being made, before the send record is written. **Reproduced** by holding the user's lock, queueing the deletion, then the send: deletion 204, then send 200. | The message was handed to the sender after the deletion was confirmed, and a send row and two audit rows with address and subject were written, to stay up to 12 months. The window is short. With real Gmail the permission is already given up, so the send would probably fail (not tested), but the rows would remain. | Inside the locked transaction, before the insert, read again (no tracking) that the job email and the Gmail connection still exist for this user; otherwise 409 and nothing written. Add this case as a test. |

### W1 to W10
| # | State |
|---|---|
| W1 | True: at most about 25 h after the send, while the app is running. |
| W2 | True and complete on `/privacy`. **Dialog, `MailSettings.tsx:427`:** replace "to hold the limits on sending" with "to hold the limits on sending and to hold sending back if one was not confirmed". |
| W3 | Present everywhere needed. **`legal.ts`, `SENDING_NOT_ON_YET`:** there is not always a draft (no Gmail connection, or drafts not allowed). Replace with "Sending from Career Studio is not switched on yet. Until it is, you send replies yourself: from the draft left in your Gmail, or by copying the reply." |
| W4 W5 W7 W8 W9 | True and complete. |
| W6 | True and complete on `/privacy`; true in Me > Email (the one-way code is only on `/privacy`, which is enough). |
| W10 | True. The 14 days come from `docs/hosting-at-home.md`; the backups themselves were not checked. |

### Other sentences to correct (older ones included)
| # | Where | Sentence | Problem | Replacement |
|---|---|---|---|---|
| X1 | `MailSettings.tsx:346` | "Your resume is only reworded." | **Untrue.** Automatic preparation also applies reordering, removed points and skills from the profile (`MailPrepManager.SafeChanges`). | "Your resume can be reworded, reordered or trimmed, and skills already on your profile can be added." |
| X2 | `/privacy`, line 20 | A free try is "deleted after a day" | **Not guaranteed.** Old tries are removed only when someone later starts a free try or signs up (`AccountManager.cs:113, 426`). | Best: call that cleanup from the hourly job and keep the text. Otherwise: "are deleted after a day, the next time someone starts a free try or creates an account." |
| X3 | `/privacy`, line 93; `MailSettings.tsx:300` | kept "until you delete it / them" | **Misleading.** One job email cannot be deleted; only everything, or the account. | "until you choose “Delete everything kept about my email” or delete your account" |
| X4 | `/privacy`, line 109 | "Gmail data is used only to find job emails, leave reply drafts for you, and ..." | **Incomplete**, in the Limited Use paragraph: it is also used to tailor the resume and write the reply, and goes to OpenAI for that. | "Gmail data is used only to find job emails, to prepare your resume and reply for them (with OpenAI, as described above), to leave drafts of replies, and of network messages when you ask, in your Gmail, and, where sending is switched on, to send the one reply you preview and press Send on." |
| X11 | `/privacy`, line 99 | compose permission used "to leave a prepared reply in your Gmail as a draft and ..." | **Incomplete.** "Put in Gmail as a draft" on a network message uses the same permission (`NetworkManager.DraftAsync`, line 487). | "to leave a prepared reply, or a network message when you ask for it, in your Gmail as a draft and, once sending is switched on, ..." |
| X5 | `/privacy`, "How AI is used" | names only OpenAI | **Incomplete.** The code also sends job search words and location to a job search service (JSearch, through RapidAPI), code run in lessons to Judge0 (through RapidAPI), and account emails through ZeptoMail. Which are switched on live was not checked. | Add, for those in use: "Searching for jobs sends your search words, location and filters to JSearch through RapidAPI. Running code in a lesson sends that code to Judge0 through RapidAPI. Emails from Career Studio to you are delivered by ZeptoMail, which receives your address and the message." |
| X6 | `/privacy`, line 15 and 134 | what is collected and deleted | **Incomplete:** leaves out network contacts and messages, the portfolio, standing answers, job emails and the Gmail connection. | Collected: add "your network contacts and messages, portfolio and standing answers; and, if you use the email features, job emails and your Gmail connection". Deleted: add "network contacts and messages, portfolio, Gmail connection". |
| X7 | `/privacy`, line 80 | "Files made for download ... links expire after 30 days" | **Out of date.** No code creates stored export files any more; downloads are made on request. | "Files you download are made when you ask for them and are not kept." |
| X8 | `MailSettings.tsx:303` | the AI "is not sent the sender's address" | **Not always true:** the email's text can contain it (signature, forwarded header). `/privacy` says so. | "The sender's address is not added, but the text can contain addresses and phone numbers. Nothing from your profile is sent." |
| X9 | `MailSettings.tsx:302`; `/privacy`, line 93 | every other email is "dropped" | One exception: the code and link of Gmail's forwarding confirmation are kept. | Add "except the code and link from Gmail's forwarding confirmation" |
| X10 | `AccountSettings.tsx:221` | deletion list in the dialog | Leaves out the records of replies sent; the text above the button has them. | "... anything found in your email, and the records of replies sent from here." |

No other untrue sentence was found on these pages. The per-feature AI lists were checked in the first review and not traced field by field again. The password hint matches `AccountRules.cs`.

### Google text
The four corrections are right, and the sentences about sending match the code. **One statement is untrue:** "We use gmail.compose for two things only". There is a third: a network message to a saved contact can be put in Gmail as a draft, with a resume attached when there is one (`NetworkManager.cs:487`). My earlier checks missed it. Replace "two things only" with "three things only" and add:

> 3. To save a message the user wrote or generated for one of their own saved contacts as a draft in their Gmail, when they press "Put in Gmail as a draft". The app has no way to send these messages.

Keep "DO NOT SUBMIT YET" until N4 is fixed and sending is about to be switched on. The privacy page it refers to should have X4 and X11 first.

### How
6 probe tests of mine against the current server code, on throwaway databases; no server was started. The full suites were not run by me (the coordinator reports 706 unit and 346 integration, 0 failed). **Not tested:** the screens in a browser, a real Gmail send, the live site.
