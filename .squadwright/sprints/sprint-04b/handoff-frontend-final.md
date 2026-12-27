# Frontend final round: handoff

All changes are in `apps/web` only. Nothing is committed. tsc is clean (`tsconfig.json` restored). Vitest: 455 passed, 116 skipped (database-gated). Last full quick Playwright run (run 6): 484 passed, 0 failed (7.2 min).

## Playwright runs this round
| Run | Result | Note |
|---|---|---|
| Failing-first, targeted | 10 failed, 2 passed | 10 new tests failed on the old code. The N1 page-side test passed on old code. |
| Targeted after the code | 115 passed, 6 failed | 4 were my text/test mismatches. 2 were real: the old `send-reply:186` test (the automatic read after a "running" answer was ending the try; now only the person's "Check again" can end it) and the Me > Email phone budget (128 words against 120; visible line shortened). All fixed. |
| Full run 4 | 483 passed, 1 failed | `adjust.spec:57` timed out at 6.0 min. |
| Full run 5 | 484 passed, 0 failed (6.8 min) | tsc and Vitest first. |
| Full run 6 | 484 passed, 0 failed (7.2 min) | Final. |

- `adjust.spec:57`: passes alone, 30 of 30 under heavy CPU load, and in 61 whole-file repeats. In the failing run the second click on "Adjust changes" did not open the list. Not reproduced, not explained, code not changed (trace was overwritten by my repeats). It also failed once earlier this round inside a run with about 50 failures.
- Runs 4 to 6 started with no `dotnet test` or `testhost` process for this repo. The earlier targeted runs overlapped a ReplySendTests run. Other projects on the Mac were not measured.

## Items 1-8 (tests in `e2e/send-reply.spec.ts` unless noted; all failed on the old code first except item 7)
1. CR2 N2: every "Check again" (running notice, "still sending" notice, no-answer notice, block notice) only re-reads the preview. Only the confirm press posts to `/reply/send`. One read at a time (buttons disabled while reading). A try with unknown result ends only when a read the person asked for shows nothing recorded; then "No send is recorded for that try. You can send again." Tests: running then clean (posts stay 1); "sending" then preview shows sent (no post); one read at a time. Seen fail first: yes.
2. CR2 N3: a failed read keeps the last preview and the send area, says "Could not check. Try again." with a Try again button; fields stay locked. Test: "CR2 N3: a failed read keeps the last preview...". Seen fail first: yes.
3. n1: after a lost answer, a repeat that gets 404 or 429 keeps the attempt open (same key) and says "The first try is still not known." A 401 still goes to sign-in as everywhere (covered by Vitest only). Tests: 404 and 429 in Playwright; Vitest `attemptEndsAfter` in `src/lib/replySend.test.ts`. Seen fail first: yes.
4. `hold` / `send_held`: "You can send again after {time}", no answer buttons, no Send. A 409 `send_held` on the press reads the preview and shows the same. 2 tests. Seen fail first: yes.
5. n3 (text) is covered by item 1's test. n4: Send then Cancel on an open attempt keeps the lock and the notice. Test "n4: Send then Cancel...". Seen fail first: yes.
6. n6 `JobsAll.tsx`: Load more and the re-read after a stage change run one after the other. Test in `e2e/jobs-list.spec.ts`: "a stage change while Load more is running waits for it..." (request order 1, then 1,2,1,2; 100 rows in order; Load more reaches 120). Seen fail first: yes (old behaviour forced for that run).
7. CR2 N1, page side: no change needed. The page sends the `sendId` from the preview of whichever job is open. Test deletes the first job, sets up a new one, runs both answers on the new job. Passed on old code too (not seen failing).
8. `visitor-try.spec.ts:88`: see below.

## visitor-try.spec.ts:88: finding
Typed text is never lost. The "deep equality" error was axe's `document-title` rule ("Documents must have <title> element"): the page has no `<title>` for a moment while one page replaces another. Reproduced twice in 25 repeats under 12 CPU-burning processes; both showed exactly that violation. A real user would not notice it.

## Changed assertions and helpers
- `e2e/helpers.ts` `expectNoA11yViolations`: added `await expect(page).toHaveTitle(/\S/)` before axe runs. Reason: the transient empty title above. A page that never gets a title still fails (timeout), and axe still checks the rule. Axe itself is unchanged.
- `e2e/job-emails.spec.ts` delete dialog: "Jobs you already added to My jobs stay." became "...stay, with the email text and reply saved in them." (dialog text changed on purpose, W7; stricter).
- `e2e/job-emails.spec.ts` and `e2e/me-full.spec.ts` (Gmail not connected view): the visible line is now the sending-not-on-yet sentence; the approved sentence "It sends only the one reply you preview and press Send on, and never applies for jobs." is kept word for word and asserted visible after opening "What this means" (moved there to stay inside the 120-word phone budget). The Automatic test is unchanged (sentence still inside that panel).
- `e2e/jobs-list.spec.ts`: my new test first expected `["1","2"]` for the held request; corrected to `["1"]` (the request is recorded only after the gate opens).
- `e2e/send-reply.spec.ts`: my new hold test checked "2026"; page prints "Mar 3, 9:45 AM", so it now matches `/Mar 3/`. The `setup` helper gained `live`, `onPost`, `previewDelayMs` options.
- `e2e/legal-on.spec.ts`: "Last updated" December 23, 2026 (earlier round).

## Wording, old (commit d960038) and new
`SENDING_NOT_ON_YET` is in `apps/web/src/lib/legal.ts` (delete it and its uses when sending goes on): "Sending from Career Studio is not switched on yet. Until it is, a reply is only left as a draft and you send it from Gmail." The mail status from the server has no "sending on" flag, so both pages use the constant. The owner's approved sentence is word for word on /privacy; the other new sentences are mine and need owner approval. Checked against the storage table (ReplySends and ReplySendAudit 12 months; deleted at once with the account; after "Delete everything" older rows deleted, last-24h rows blanked with account, time and result kept; hourly cleanup, gone at most 25 hours after the send; an unconfirmed one holds sending until then).

### /privacy (`apps/web/src/app/privacy/page.tsx`)
Email features, intro
- Old: "You can use job emails in two ways. Neither can send email from your account."
- New: "You can use job emails in two ways. Career Studio sends email from your account only when you preview one reply and press Send on it. It never sends anything else, never sends on its own, and never applies for jobs for you." Then new paragraph: "Sending from Career Studio is not switched on yet. Until it is, a reply is only left as a draft and you send it from Gmail."

Connecting Gmail bullet (W9, W3)
- Old: "...at new inbox emails: up to 25 each time, leaving out Promotions and social mail unless you switch Promotions on. The other is Google's compose permission (gmail.compose), which Google words as "manage drafts and send emails". Career Studio uses it only to leave a prepared reply in your Gmail as a draft. It has no way to send, change or delete mail: you send from Gmail yourself."
- New: "...at new inbox emails: up to 25 each time, leaving out Promotions and social mail, and up to 25 more from Promotions if you switch it on. The other is Google's compose permission (gmail.compose), which Google words as "manage drafts and send emails". Career Studio uses it to leave a prepared reply in your Gmail as a draft and, once sending is switched on, to send that one reply when you preview it and press Send (and confirm the address). It then sends one reply at a time, with your tailored resume attached, and has no way to change or delete mail."

Limited Use paragraph
- Old: "...Gmail data is used only to find job emails and leave reply drafts for you. It is not used for advertising..."
- New: "...Gmail data is used only to find job emails, leave reply drafts for you, and, where sending is switched on, send the one reply you preview and press Send on. It is not used for advertising..."

Send record (new paragraph; W6, W10)
- New: "When you send a reply from here, we keep a record of it: who it went to, the subject, the name of the resume that was attached, when it was sent, whether it was sent, Gmail's id for the message, and which job and job email it was for. Tries that failed are recorded too. Deleting the job or disconnecting Gmail does not remove the record. The message text is not in the record; only a one-way code made from the text is kept, so that a repeated press is recognised. Records are kept for 12 months and then deleted, and they are deleted at once if you delete your account. Backups age out after 14 days."

Disconnect and "Delete everything" paragraph (W1, W2, W7, W8)
- Old: "To disconnect, open Job emails and choose Disconnect: the permission is given up with Google. Choosing "Delete everything kept about my email" also deletes every requirement found, switches off the morning email and replaces your forwarding address, so the old one stops working. You can also remove access in your Google account's security settings."
- New: "To disconnect, open Me, then Email, and choose Disconnect: the permission is given up with Google. Choosing "Delete everything kept about my email" also deletes every requirement found and every record of a reply sent from here, switches off the morning email and replaces your forwarding address, so the old one stops working. Of the send records, any from the last day are blanked at once (the address, subject, resume name, Gmail id and job are removed) and deleted within about a day. Until then we keep only your account, the time and the result, to hold the limits on sending and to hold sending back if one was not confirmed. Jobs you already added stay, with the email text and reply saved in them; delete a job to remove those. You can also remove access in your Google account's security settings."

Writing a reply bullet (W5)
- Old: "...and the recruiter's email if you pasted it. Your own name and contact details are not sent."
- New: "...and the recruiter's email, whether you pasted it or the job came from it. Your own name and contact details are not sent."

Your choices (W8)
- Old: "You can delete your account and its data at any time from Settings (it asks for your password), or by emailing [support]. Deleting from Settings removes your profile, resumes with their files, jobs, analyses, tailoring, replies, lesson progress, job emails and daily counts from the live service at once. Copies in database backups age out after 14 days. Requests by email are done within 30 days."
- New: "You can delete your account and its data at any time from Me, then Account (it asks for your password), or by emailing [support]. Deleting from Account removes your profile, resumes with their files, jobs, analyses, tailoring, replies, records of replies sent, lesson progress, job emails and daily counts from the live service at once. Copies in database backups age out after 14 days. Requests by email are done within 30 days."

What we never do (W4)
- Old: "We do not sell your data. Career Studio never applies for a job or emails a recruiter for you. It does not add experience, skills or points to your resume that you have not confirmed."
- New: "We do not sell your data. Career Studio never applies for a job for you, and never emails a recruiter on its own: the only email it ever sends from your account is the one reply you preview and press Send on. It does not add experience, skills or points to your resume that you have not confirmed."

Last updated: December 17, 2026 became December 23, 2026 (`lib/legal.ts`).

### Me > Email (`apps/web/src/components/MailSettings.tsx`)
Gmail line, connected view
- Old: "It never sends, changes or deletes anything."
- New: "It never changes or deletes anything. Sending from Career Studio is not switched on yet. Until it is, a reply is only left as a draft and you send it from Gmail."

Not connected, visible line
- Old: "Career Studio reads your inbox and can leave a reply as a draft. It never sends, changes or deletes anything: you send from Gmail yourself."
- New: "Sending from Career Studio is not switched on yet. Until it is, a reply is only left as a draft and you send it from Gmail."

Not connected, under "What this means"
- Old: "It never sends, changes or deletes anything" line as above, and Google's wording "...Career Studio uses it only to leave drafts" (the d960038 text did not offer sending).
- New: "It never changes or deletes anything in your mailbox." / "It sends only the one reply you preview and press Send on, and never applies for jobs. (Sending is not switched on yet; see above.)" / Google's wording: "...Career Studio uses it to leave drafts and, where sending is switched on, to send a reply only when you press Send on it." / "Promotions and social mail are left out unless you switch Promotions on after connecting. Up to 25 new emails are looked at each time, and up to 25 more from Promotions if you switch it on."

"What is kept" card
- Old: "Nothing is ever sent from your mailbox. A prepared reply is a draft in your own Gmail until you send it."
- New: "Where sending is switched on, nothing is sent from your mailbox unless you preview a reply and press Send on it. Sending from Career Studio is not switched on yet. Until it is, a reply is only left as a draft and you send it from Gmail."
- New line (W6): "If you send a reply from here, a record is kept for 12 months: who it went to, the subject, the name of the resume attached, when, whether it was sent, Gmail's id for the message, and which job it was for. Tries that failed are recorded too. Deleting the job or disconnecting Gmail does not remove the record. The message text is not in it."

Automatic tab
- Old: "When you check your email, a new requirement that names enough of your top strengths is added to My jobs, your resume is tailored to it, a reply is written, and the reply is left in your Gmail as a draft with the resume attached. You read it and send it yourself: Career Studio never sends."
- New: "A job email naming enough of your top strengths is added to My jobs, and its reply is left as a draft in your Gmail. Your resume is only reworded. Gaps are marked [like this]." Visible hint: the sending-not-on-yet sentence. Under "What this means": "Career Studio sends only a reply you press Send on, and never applies for jobs."

Delete dialog
- Old: "Every job requirement found in your email is deleted, Gmail is disconnected, and the morning email is switched off." and "Your forwarding address is replaced, so the old one stops working. Jobs you already added to My jobs stay."
- New: "Every job requirement found in your email and every record of a reply sent from here is deleted, Gmail is disconnected, and the morning email is switched off. Records from the last day are blanked now (only your account, the time and the result stay, to hold the limits on sending) and removed within about a day." and "Your forwarding address is replaced, so the old one stops working. Jobs you already added to My jobs stay, with the email text and reply saved in them. Delete a job to remove those."

Success line
- Old: "Everything kept about your email was deleted."
- New: "Everything kept about your email was deleted. (Records of replies sent in the last day are blanked now and removed within about a day. Jobs you added stay.)"

### Account settings (`apps/web/src/components/AccountSettings.tsx`, "Delete this account")
- Old: "...your lesson progress and anything found in your email, for good. It cannot be undone."
- New: "...your lesson progress and anything found in your email, and the records of replies sent from here, for good. It cannot be undone."

## Files (all under apps/web)
Send area: `src/components/ReplySend.tsx`, `src/components/JobReply.tsx`, `src/lib/replySend.ts`, `src/lib/replySend.test.ts`. Jobs list: `src/components/JobsAll.tsx`. Wording: `src/lib/legal.ts`, `src/app/privacy/page.tsx`, `src/components/MailSettings.tsx`, `src/components/AccountSettings.tsx`. Tests: `e2e/send-reply.spec.ts`, `e2e/jobs-list.spec.ts`, `e2e/job-emails.spec.ts`, `e2e/me-full.spec.ts`, `e2e/helpers.ts`.
