# Before sending is switched on (Mail:SendEnabled)

Production ships with sending OFF. Every item below must be done first; the owner approves the switch as its own step.

1. **Lock order** (code review, needs check): "Delete everything" deletes the job emails, then takes the send lock; a send takes the lock first. Take the lock first in `MailManager.DeleteAllAsync`, with a concurrency test.
2. **Old text after an off/on switch:** if sending goes off and on again during an open try, the person can edit but the next confirm sends the earlier frozen text (`ReplySend.tsx:191, 272`). End the try when the person edits, with a test.
3. **Wording:** remove `SENDING_NOT_ON_YET` and its uses (`lib/legal.ts`, `/privacy`, Me > Email), and re-check the sentences that say "once sending is switched on".
4. **Google:** the owner updates the permission text (`google-verification-wording.md`), after the architect confirms it against the code.
5. **One supervised real send** to the owner's own address, with the owner present.
6. **Security re-check** of items 1 and 2.
7. **From the last frontend review:** confirm that the "unknown" job card text and the double-tap guard are in, with their tests passing (code-review.md, last section, items 2 and 3).
8. **Message before Send** (attention analyst): Send now sits above the message, and the message is below the first screen at both sizes, so a reply can be sent unseen. This goes against the owner's rule and the approved privacy sentence ("only when you preview one reply"). Put the message first, or show it in the confirm step.
9. **Gaps in the text:** the confirm offers a filled Send while a gap such as "[your expected rate]" is still in the reply. Block it, or make the person deal with the gap first.
10. **"Not known" must cover every open attempt** (last code review, Major once sending is on): `JobReply.tsx:243` says "unknown" only for `unresolved` or `hold`. After a 500, no answer (`ReplySend.tsx:334-337`) or "still sending" (`:303-306`) the job card still invites a second send. Report "unknown" while an attempt is open, and test both cases.
