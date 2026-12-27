# Frontend last round: handoff

All in `apps/web`. Nothing committed. tsc clean (`tsconfig.json` restored after each run). Vitest: 456 passed, 116 skipped (database-gated).

## Items (tests written first and run on the old code; "failed first" = seen failing)
| Item | Test | Failed first |
|---|---|---|
| A1 | `e2e/session-wait.spec.ts` (new, 6 tests): failed session call (Jobs, Prepare; Me on a phone), session 12 s slow, Jobs then Today, Jobs then logo, Jobs then Back (the last three wait 6.5 s to see nobody is pulled). Race kept: `visitor-try` "Jobs before the server has said who is there" and `guest.spec.ts` pass. | yes, all 6 |
| A2 | `send-reply.spec.ts` "A2: the announcement for ..." (6 outcomes) and Vitest `outcomeAnnouncement` | yes, 6 of 6 |
| B1 | "B1: holding or repeating Enter ..." (8 key repeats with Playwright `keyboard.down`): no post, confirm still open, focus on the question "Send to ...?", one Tab then Enter sends once. Reproduced in Chromium: the repeat sent the reply. Fix: focus goes to the question (not the confirm Send); the confirm Send ignores a repeating keydown. | yes (the reply was sent) |
| B2 | "B2: sending switched off while a try is open ..." | yes (text stayed locked) |
| B3 | "B3: another tab said 'not sent' ..." | yes |
| B4 | "B4: while 'Still sending' shows there is no Send" and "Send then Cancel after 'already being sent' keeps the notice" | first yes; second passed on old code too (not seen failing) |
| B5 | `jobs-list.spec.ts` "B5: a read queued behind Load more with the old filter ..." | yes (50 old rows joined the new list) |
| B6 | "B6: the first read of the preview fails ..." | yes |
| B8 | the hand-typed sentence is gone; the sentence comes from `SENDING_NOT_ON_YET` (both its places on Me > Email) | covered by the wording tests |
| Consent text | `me-full.spec.ts` (Connect Gmail, phone): the three parts and the sending sentence are above the button; unverified line above the button; 120-word budget | n/a |
| `expectTargets44` | now `r.height < 43.5 || r.width < 43.5`; it is used by `me-full.spec.ts` (Me list, People tabs); both still pass, so no real control failed. Controls in other specs are not checked by it. | n/a |

Decisions: A1 uses a 3 s limit (`WAIT_MS` in `AppShell.tsx`), the session call's failure (`useSessionFailed`), a capture click handler that drops a waiting press when any other link is pressed, a path check, `popstate`, and a drop when the last shell unmounts (a swap of one shell for another is not leaving). B2: while the preview says `sending_off` and a try is open, the text is unlocked and a notice says "It is not known whether the first try was sent", with the link to Sent in Gmail; a `sending_off` preview never ends a try. B3: a clean preview clears an "unconfirmed" outcome and the lock, except the one read the press itself asked for. B4: no Send while "Still sending" shows.

## Runs
| Run | Result |
|---|---|
| 1 Failing-first, 4 files | 18 failed, 93 passed (all new tests failed except the second B4) |
| 2 Targeted after fixes, 8 files | 4 failed (3 my text and test mismatches; 1 words above the fold 122 > 120), 138 passed |
| 3 Full | 3 failed (Automatic tab 127 words; B2 text; `me-full:17`), 500 passed |
| 4 Targeted me-full, send-reply, job-emails | 92 passed |
| 5 Full | 2 failed (`me-full:17` again; `visitor-try:88` axe `document-title`), 501 passed |
| 6 Full (final, after tsc and Vitest 456 passed) | **503 passed, 0 failed (4.9 min)** |
`adjust.spec:57` did not fail in any run this round. The API server code was quiet (no .cs file changed in the 5 minutes before runs 3, 5 and 6).

## Changed assertions (each with its reason)
- `helpers.ts expectTargets44`: width checked too (asked).
- `helpers.ts expectNoA11yViolations`: if axe's only complaint is `document-title`, wait for a title and scan again (the `visitor-try:88` failure is a title missing while one page replaces another; a page that never gets one still fails; every rule is still checked). My last-round `toHaveTitle` line stays; this is a second look for when the title goes missing after it.
- `me-full.spec.ts:33`: the "index beside the page" box check is now polled (a box read while the profile heading is drawn again was null; failed in 2 full runs and 1 of 12 loaded repeats). Same inequality.
- `me-full.spec.ts` and `job-emails.spec.ts`: the sending sentence is the new W3 text; me-full gained the consent text assertions.
- `job-emails.spec.ts`: "Not kept: every other email, except the code and link from Gmail's forwarding confirmation." (X9) and the AI line (X8).
- `legal-on.spec.ts`: "links expire after 30 days" became "Files you download are made when you ask for them and are not kept" (X7: checked in code, no export file is created any more; `LINK_EXPIRY_DAYS` is now unused in `lib/legal.ts`).

## Wording (coordinator's final-check round)
Applied word for word: W2 (dialog), W3 (`SENDING_NOT_ON_YET`), X1, X3 (both places), X4, X6, X7, X8, X9 (both places), X10, X11; X5 as you changed it (new section "Other services", heading and intro of "How AI is used" do not say OpenAI is the only one); X2 kept ("deleted after a day"). Checked in code: X7 (nothing creates `ExportJob`), X9 (`RequirementReader` keeps the forwarding confirmation). Not checked in code: X1, X4, X6, X8, X10, X11 and X5's "where they are switched on" (taken from the review). **Not done:** the Google OAuth text "two things only" / third use (network drafts): it is not in `apps/web`; it needs the same edit where it lives. `LAST_UPDATED` is unchanged (December 23, 2026).

Not asked, my choices: I moved "You can take this back at any time." and "Replies and the morning email are saved together." under "What this means" (Me > Email, not connected; Automatic) to stay inside 120 words; and removed "Gaps are marked [like this]." from the Automatic intro (the same is said under "What this means").

### Text above Connect Gmail (Me > Email, not connected), in order
1. "Career Studio reads your inbox to find job emails, and can leave a reply as a draft in your Gmail."
2. "Sending from Career Studio is not switched on yet. Until it is, you send replies yourself: from the draft left in your Gmail, or by copying the reply."
3. "Google will show an unverified-app warning. That is expected for now."
Then the button Connect Gmail, then "What this means" (closed).

### Every changed paragraph: /privacy (OLD = d960038, NEW = now). Unchanged paragraphs are not listed.

OLD: Your email address and password (the password is stored hashed, never as typed) when you create an account; the resumes, job descriptions, profile, notes and lesson progress you provide; and the counts needed to run the service, such as how many AI runs and job searches an account has used today. One cookie keeps you signed in. We use no advertising or analytics trackers. 

OLD: Writing a reply: the job as above; your current title, resume summary, positions (title, employer, dates), top skills, the points under your latest positions, which job requirements your profile covers, and the standing answers you entered (work authorization, availability, location); and the recruiter's email if you pasted it. Your own name and contact details are not sent. 

OLD: A resume file you upload on your profile is kept only if you save it as your base resume. A file you upload for one job is saved with your resumes. A kept Word or PDF file is used to show it back to you, to download it unchanged, and (for Word) to keep its formatting in tailored copies where every change can be placed in it. Tailored resumes you create are kept in your account until you delete them. Files made for download are available for a limited time: links expire after {LINK_EXPIRY_DAYS}. 

OLD: You can use job emails in two ways. Neither can send email from your account. 

OLD: Forwarding: you get a private address. Career Studio sees only the emails you forward to it, never the rest of your mailbox. An email that is a job requirement is kept (who sent it, the subject and the text) until you delete it. Any other forwarded email is read once to decide and dropped. 

OLD: Connecting Gmail: Google asks you to allow two permissions. One is read-only access to your Gmail (gmail.readonly), used to look at new inbox emails: up to 25 each time, leaving out Promotions and social mail unless you switch Promotions on. The other is Google's compose permission (gmail.compose), which Google words as “manage drafts and send emails”. Career Studio uses it only to leave a prepared reply in your Gmail as a draft. It has no way to send, change or delete mail: you send from Gmail yourself. 

OLD: Career Studio's use and transfer of information received from Google APIs adheres to the Google API Services User Data Policy , including the Limited Use requirements. Gmail data is used only to find job emails and leave reply drafts for you. It is not used for advertising, not sold, not used to train AI models, and not read by people unless you ask us for help with it, it is needed for security, or the law requires it. 

OLD: To disconnect, open Job emails and choose Disconnect: the permission is given up with Google. Choosing “Delete everything kept about my email” also deletes every requirement found, switches off the morning email and replaces your forwarding address, so the old one stops working. You can also remove access in your Google account's security settings. 

OLD: You can delete your account and its data at any time from Settings (it asks for your password), or by emailing {SUPPORT_EMAIL}. Deleting from Settings removes your profile, resumes with their files, jobs, analyses, tailoring, replies, lesson progress, job emails and daily counts from the live service at once. Copies in database backups age out after {BACKUP_DAYS}. Requests by email are done within {DELETION_DAYS}. 

OLD: We do not sell your data. Career Studio never applies for a job or emails a recruiter for you. It does not add experience, skills or points to your resume that you have not confirmed. 

NEW: Your email address and password (the password is stored hashed, never as typed) when you create an account; the resumes, job descriptions, profile, notes and lesson progress you provide; your network contacts and messages, portfolio and standing answers; and, if you use the email features, job emails and your Gmail connection; and the counts needed to run the service, such as how many AI runs and job searches an account has used today. One cookie keeps you signed in. We use no advertising or analytics trackers. 

NEW: Writing a reply: the job as above; your current title, resume summary, positions (title, employer, dates), top skills, the points under your latest positions, which job requirements your profile covers, and the standing answers you entered (work authorization, availability, location); and the recruiter's email, whether you pasted it or the job came from it. Your own name and contact details are not sent. 

NEW: Some features use other services, where they are switched on: searching for jobs sends your search words, location and filters to JSearch through RapidAPI; running code in a lesson sends that code to Judge0 through RapidAPI. Emails from Career Studio to you are delivered by ZeptoMail, which receives your address and the message. 

NEW: A resume file you upload on your profile is kept only if you save it as your base resume. A file you upload for one job is saved with your resumes. A kept Word or PDF file is used to show it back to you, to download it unchanged, and (for Word) to keep its formatting in tailored copies where every change can be placed in it. Tailored resumes you create are kept in your account until you delete them. Files you download are made when you ask for them and are not kept. 

NEW: You can use job emails in two ways. Career Studio sends email from your account only when you preview one reply and press Send on it. It never sends anything else, never sends on its own, and never applies for jobs for you. 

NEW: {SENDING_NOT_ON_YET} 

NEW: Forwarding: you get a private address. Career Studio sees only the emails you forward to it, never the rest of your mailbox. An email that is a job requirement is kept (who sent it, the subject and the text) until you choose “Delete everything kept about my email” or delete your account. Any other forwarded email, except the code and link from Gmail's forwarding confirmation, is read once to decide and dropped. 

NEW: Connecting Gmail: Google asks you to allow two permissions. One is read-only access to your Gmail (gmail.readonly), used to look at new inbox emails: up to 25 each time, leaving out Promotions and social mail, and up to 25 more from Promotions if you switch it on. The other is Google's compose permission (gmail.compose), which Google words as “manage drafts and send emails”. Career Studio uses it to leave a prepared reply, or a network message when you ask for it, in your Gmail as a draft and, once sending is switched on, to send that one reply when you preview it and press Send (and confirm the address). It then sends one reply at a time, with your tailored resume attached, and has no way to change or delete mail. 

NEW: Career Studio's use and transfer of information received from Google APIs adheres to the Google API Services User Data Policy , including the Limited Use requirements. Gmail data is used only to find job emails, to prepare your resume and reply for them (with OpenAI, as described above), to leave drafts of replies, and of network messages when you ask, in your Gmail, and, where sending is switched on, to send the one reply you preview and press Send on. It is not used for advertising, not sold, not used to train AI models, and not read by people unless you ask us for help with it, it is needed for security, or the law requires it. 

NEW: When you send a reply from here, we keep a record of it: who it went to, the subject, the name of the resume that was attached, when it was sent, whether it was sent, Gmail's id for the message, and which job and job email it was for. Tries that failed are recorded too. Deleting the job or disconnecting Gmail does not remove the record. The message text is not in the record; only a one-way code made from the text is kept, so that a repeated press is recognised. Records are kept for 12 months and then deleted, and they are deleted at once if you delete your account. Backups age out after {BACKUP_DAYS}. 

NEW: To disconnect, open Me, then Email, and choose Disconnect: the permission is given up with Google. Choosing “Delete everything kept about my email” also deletes every requirement found and every record of a reply sent from here, switches off the morning email and replaces your forwarding address, so the old one stops working. Of the send records, any from the last day are blanked at once (the address, subject, resume name, Gmail id and job are removed) and deleted within about a day. Until then we keep only your account, the time and the result, to hold the limits on sending and to hold sending back if one was not confirmed. Jobs you already added stay, with the email text and reply saved in them; delete a job to remove those. You can also remove access in your Google account's security settings. 

NEW: You can delete your account and its data at any time from Me, then Account (it asks for your password), or by emailing {SUPPORT_EMAIL}. Deleting from Account removes your profile, resumes with their files, jobs, analyses, tailoring, replies, records of replies sent, network contacts and messages, portfolio, Gmail connection, lesson progress, job emails and daily counts from the live service at once. Copies in database backups age out after {BACKUP_DAYS}. Requests by email are done within {DELETION_DAYS}. 

NEW: We do not sell your data. Career Studio never applies for a job for you, and never emails a recruiter on its own: the only email it ever sends from your account is the one reply you preview and press Send on. It does not add experience, skills or points to your resume that you have not confirmed. 


### Me > Email and Account (same method; text inside JSX braces is shown as written, `{SENDING_NOT_ON_YET}` is the W3 sentence above)
### src/components/MailSettings.tsx

OLD: Job requirements that recruiters email you are found for you and listed in My jobs, From your email. Only emails that are job requirements are kept; everything else is read once and dropped. 

OLD: {ready.status.gmail.checkedAt ? `Last checked ${relativeDay(ready.status.gmail.checkedAt)}.` : "Not checked yet."} Career Studio reads your inbox{ready.status.gmail.canDraft ? " and leaves drafts" : ""}. It never sends, changes or deletes anything. 

OLD: Let Career Studio look in your inbox for job requirements. You allow it on Google's own page, and can take it back at any time. 

OLD: Career Studio reads your inbox and can leave a reply as a draft. It never sends, changes or deletes anything: you send from Gmail yourself. 

OLD: Google's own wording for the drafts permission is "manage drafts and send emails". There is no narrower one. Career Studio has no way to send built into it. 

OLD: Promotions and social mail are left out unless you switch Promotions on after connecting. Up to 25 new emails are looked at each time. 

OLD: An email that is not a job requirement is not kept. 

OLD: Your private address. Career Studio sees only what you forward to it, and never the rest of your mailbox. 

OLD: Kept: emails recognized as job requirements (who sent them, the subject and the text), until you delete them. 

OLD: Not kept: every other email. It is read once to decide, and dropped. 

OLD: {ready.status.readByAi ? "The AI reads an email's subject, the sender's name and its text to decide. It is not sent the sender's address, or anything from your profile." : "Emails are read by built-in rules on this copy; nothing is sent to an AI."} 

OLD: Nothing is ever sent from your mailbox. A prepared reply is a draft in your own Gmail until you send it. 

OLD: When you check your email, a new requirement that names enough of your top strengths is added to My jobs, your resume is tailored to it, a reply is written, and the reply is left in your Gmail as a draft with the resume attached. You read it and send it yourself: Career Studio never sends. 

OLD: Your resume is only reworded, reordered and trimmed. Anything that would say something new about you is left out and waits for your answer on the job's Tailor tab. 

OLD: Gaps the reply needs from you (your rate, your availability) are marked in [square brackets] and listed beside the requirement. 

OLD: One email on mornings when new job requirements were found. No email when there is nothing new. 

OLD: Every job requirement found in your email is deleted, Gmail is disconnected, and the morning email is switched off. 

OLD: Your forwarding address is replaced, so the old one stops working. Jobs you already added to My jobs stay. 

NEW: Job emails are listed in My jobs, From your email. 

NEW: {ready.status.gmail.checkedAt ? `Last checked ${relativeDay(ready.status.gmail.checkedAt)}.` : "Not checked yet."} Career Studio reads your inbox{ready.status.gmail.canDraft ? " and leaves drafts" : ""}. It never changes or deletes anything. {SENDING_NOT_ON_YET} 

NEW: Career Studio reads your inbox to find job emails, and can leave a reply as a draft in your Gmail. 

NEW: {SENDING_NOT_ON_YET} 

NEW: Google will show an unverified-app warning. That is expected for now. 

NEW: You can take this back at any time. 

NEW: It never changes or deletes anything in your mailbox. 

NEW: It sends only the one reply you preview and press Send on, and never applies for jobs. 

NEW: Google's own wording for this permission is "manage drafts and send emails". There is no narrower one. Career Studio uses it to leave drafts and, where sending is switched on, to send a reply only when you press Send on it. 

NEW: Promotions and social mail are left out unless you switch Promotions on after connecting. Up to 25 new emails are looked at each time, and up to 25 more from Promotions if you switch it on. 

NEW: Or forward job emails to your private address. Career Studio sees only what you forward. 

NEW: Kept: emails recognized as job requirements (who sent them, the subject and the text), until you choose “Delete everything kept about my email” or delete your account. 

NEW: If you send a reply from here, a record is kept for 12 months: who it went to, the subject, the name of the resume attached, when, whether it was sent, Gmail's id for the message, and which job it was for. Tries that failed are recorded too. Deleting the job or disconnecting Gmail does not remove the record. The message text is not in it. 

NEW: Not kept: every other email, except the code and link from Gmail's forwarding confirmation. It is read once to decide, and dropped. 

NEW: {ready.status.readByAi ? "The AI reads an email's subject, the sender's name and its text to decide. The sender's address is not added, but the text can contain addresses and phone numbers. Nothing from your profile is sent." : "Emails are read by built-in rules on this copy; nothing is sent to an AI."} 

NEW: Where sending is switched on, nothing is sent from your mailbox unless you preview a reply and press Send on it. {SENDING_NOT_ON_YET} 

NEW: A job email naming enough of your top strengths is added to My jobs, and its reply is left as a draft in your Gmail. Your resume can be reworded, reordered or trimmed, and skills already on your profile can be added. 

NEW: {SENDING_NOT_ON_YET} 

NEW: Career Studio sends only a reply you press Send on, and never applies for jobs. 

NEW: Each reply uses about three of your daily AI runs; at most five are prepared per check. 

NEW: Anything that would say something new about you waits for your answer on the job's Tailor tab. Gaps the reply needs from you are marked in [square brackets] and listed beside the job email. 

NEW: One email on mornings with new jobs. None when there is nothing new. 

NEW: Every job requirement found in your email and every record of a reply sent from here is deleted, Gmail is disconnected, and the morning email is switched off. Records from the last day are blanked now (only your account, the time and the result stay, to hold the limits on sending and to hold sending back if one was not confirmed) and removed within about a day. 

NEW: Your forwarding address is replaced, so the old one stops working. Jobs you already added to My jobs stay, with the email text and reply saved in them. Delete a job to remove those. 

### src/components/AccountSettings.tsx

OLD: Removes your profile, every resume and its versions, your jobs with their tailoring and replies, your lesson progress and anything found in your email, for good. It cannot be undone. 

OLD: Everything kept for {session.email} will be removed for good: your profile, resumes, jobs, lesson progress and anything found in your email. This cannot be undone. Download any resume you want to keep first. 

NEW: Removes your profile, every resume and its versions, your jobs with their tailoring and replies, your lesson progress and anything found in your email, and the records of replies sent from here, for good. It cannot be undone. 

NEW: Everything kept for {session.email} will be removed for good: your profile, resumes, jobs, lesson progress and anything found in your email, and the records of replies sent from here. This cannot be undone. Download any resume you want to keep first. 


## Files
`src/components/AppShell.tsx`, `Session.tsx`, `ReplySend.tsx`, `JobReply.tsx`, `JobsAll.tsx`, `MailSettings.tsx`, `AccountSettings.tsx`, `src/app/privacy/page.tsx`, `src/lib/legal.ts`, `src/lib/replySend.ts`, `src/lib/replySend.test.ts`; `e2e/session-wait.spec.ts` (new), `e2e/send-reply.spec.ts`, `e2e/jobs-list.spec.ts`, `e2e/me-full.spec.ts`, `e2e/job-emails.spec.ts`, `e2e/legal-on.spec.ts`, `e2e/helpers.ts`.
