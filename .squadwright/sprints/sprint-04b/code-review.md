# Sprint 04b code review (working tree against d960038), 2026-12-23
Written up by the architect from the code reviewer's report. Findings come from reading the code; none was reproduced in a browser.
Reviewer's checks: build 0 warnings, tsc clean, Vitest 444 passed / 116 skipped. No path was found that sends without the second confirm press.

## Blocker
- **B1 No recorded database run of the send tests.** ARCHITECT: the runs exist, the notes were out of date. 2026-12-20: ReplySendTests 17/17, then the full server suite 692 unit + 304 integration, 0 failed; after JobListTests, the backend developer reported 311 integration, 0 failed. To be re-run after the fixes below. The one manual send with the owner is still to do.

## Major: sending
- **M1** `ReplySend.tsx:113-121`, `replySend.ts:98-101`, `ReplySendManager.cs:72-73`: after a lost answer, edited text can be shown as sent when the original went. Freeze text with the key, lock fields until resolved; content hash on the server, 409 on same key with different text.
- **M2** `ReplySendManager.cs:94-95`, `PreviewAsync:57-61`: unconfirmed state lost on reload and bypassed by a rewrite (two replies possible). Return it in the preview; hold every version until the person resolves it.
- **M3** `ReplySendManager.cs:124-140`, `SameVersion:243-247`: a crash or failed save after Gmail accepts leaves "being sent" for good; a job deleted mid-send loses the record. Save outcome and audit first, position separately; stale sending = unknown; catch everything after the commit.
- **M4** `JobReply.tsx:117-119,153,348`, `PositionSourceEmail.SentAsync`: after one send, a newly written reply cannot be seen or sent. Make replySent per version; earlier sends are history.
- **M5** `JobReply.tsx:109-125`, `PositionDetail.tsx:788-799`: preview stale after tailoring; the attachment named can differ from the one sent. Refresh; send the previewed attachment id, 409 if changed.
- **M6** `ReplySend.tsx:64-67`, `JobReply.tsx:333`: confirm line stays live while the text is replaced. Reset on version change or edit; disable Send while writing.
- **M7** `ReplySendManager.cs:124-140`, `JobReply.tsx:249-256`: the Gmail draft survives a send and the page still points to it (person may send twice).

## Major: Jobs list and Profile
- **M8** `JobsAll.tsx:102-113`: switching browser tabs commits a delete at once. Flush only on pagehide and unmount.
- **M9** `JobListManager.cs:86`, `PositionManager.DeleteAsync:222-235`: a deleted search job comes back as "Opened".
- **M10** `RecordSection.tsx:138-145`, `ProfileEditor.tsx:665`: "Add an experience" discards a form in progress.
- **M11** `JobListManager.cs:54-98`: every list read loads everything (300 full listing JSONs) into memory; dismissed snapshots crowd out live ones.

## Minor
m1 `JobsAll.tsx:88-99` Load more skips a job after a delete. m2 same: old-filter rows can join a new list. m3 `JobsAll.tsx:73,260-264` stage change drops back to the first 50; counts wrong during a pending delete. m4 `JobsAll.tsx:147-151` "Delete the resumes too" during the DELETE claims a deletion that did not happen. m5 `JobReply.tsx:412-424` unfilled `[gaps]` can be sent. m6 `JobReply.tsx:388` server subject ignored; threading (needs check). m7 `MailSender.cs:87` every 403 means "reconnect" (needs check). m8 `PrepareRunner.cs:43-46` one-run check not atomic. m9 `PrepareRunner.cs:46` ignores PreparedAt after a restart. m10 `PrepareRunner.cs:49,87` not tied to shutdown; thin error log. m11 `usePrepareLead.ts:40` navigates away over typed text. m12 `MeFrame.tsx:49-55` width checked once. m13 `MailPrepManager.cs:18-28` misplaced comment. m14 `standards.md` section 6 still says drafts only. m15 `google-verification-wording.md` says "second screen"; it is an inline line.

## Tests
- One loosened: `j1-new-visitor.journey.ts` "Tailored resume made" accepts any of three controls as the main action; it required Download.
- Missing cases: M1-M6, M8-M10, m1.
- UX gate not re-run yet.

## Re-check, 2026-12-23
Ship with sending OFF. M1-M11, m1-m15 and the j1 test are closed, except the leftover of M2 (N1). New, to fix now:
- **N1** Major: an unconfirmed send cannot be answered after its job is deleted and the email prepared again (`ReplySendManager.cs:216,379`).
- **N2** Major: "Check again" after `send_in_progress` POSTs a send without a fresh confirm (`ReplySend.tsx:389`).
- **N3** Major: a failed preview read hides the whole send area while an attempt is open (`JobReply.tsx:140-141`, `ReplySend.tsx:171`).
- n1 repeat 401/404/429 after a lost answer says "not sent" and unlocks (`replySend.ts`). n2 blanked hold offers buttons that 404. n3 "did not reach the server" can be false (`ReplySend.tsx:122-126`). n4 Send then Cancel loses the unlock (`ReplySend.tsx:122,451-456,491`). n5 stale `PreparedAt` (`PrepareRunner.cs:56-58`). n6 stage refresh overlaps Load more (`JobsAll.tsx:139-158`). n7 malformed `ListingJson`. n8 wrong comment in `MailIntake.cs`.

## Final re-check, 2026-12-23 evening
Ship with sending OFF once **A1** is fixed. Only the confirm press can POST a send. Open, being fixed: A1 (menu links dead after a failed session call, `AppShell.tsx`), A2 (spoken "not sent" when unknown, `ReplySend.tsx:276`), B1-B6, B8 (frontend).
**B7 fixed by the architect** (`PrepareRunner.ForgetFinished`, `MailEndpoints.cs`): `JobListTests.A_finished_background_run_is_not_done_any_more_once_its_job_is_deleted`, seen failing first.
Before sending is switched on: A2, B1-B5, security N4, remove the "not switched on yet" text, one supervised real send.

## Last check, 2026-12-23 night
**Ship with sending OFF.** A1, A2, B1-B8 and N4 closed; no new Blocker or Major. X2: the reviewer's concern (the API sleeping with `minReplicas: 0`) is about the old Azure setup in `infra/main.bicep`. Production is the always-on home server (`infra/home/docker-compose.yml`), so the hourly cleanup runs there; it would matter again if hosting moved back to Azure. Two items to do before sending is switched on are in `before-switching-sending-on.md`.

## Review of the last two frontend rounds, 2026-12-23 night
No Blocker. Three Major, all sent back before the UX re-measure:
1. Phone Reply tab: `d-last.css:57-60` hid the live progress note, the failure note and the "Did you apply?" question along with the card's sentence. Affects what ships now.
2. Job card text after an unconfirmed send invited a second email (only once sending is on).
3. A double tap after a failed send may reach the confirm Send (only once sending is on; needs a measured test).
Tests looser than `d960038`, for the owner's gate: `profile-records` cut 4 (panel start under 330, was 300: all seven tabs now show on two rows); "searches left" is no longer required in the first screen, and `job-type` opens "Sort and filter" first (both follow the new control). The 43.5 px target checks match the shared helper.
