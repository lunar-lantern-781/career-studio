> **DO NOT SUBMIT YET** (2026-12-23): submit only when sending is about to be switched on, after the architect confirms this text matches the app. Sending is off in production until then.

# Google verification: updated wording for the gmail.compose scope (draft for the owner)

Where: Google Cloud console > Google Auth Platform > Data access > the justification for
`https://www.googleapis.com/auth/gmail.compose`. Update it before sending a reply from the app goes live.
No new scope is added; `gmail.compose` already covers sending.

## Scope justification (replace the current "drafts only" text)

Career Studio helps a job seeker answer job emails that recruiters and employers sent them.
The app prepares a reply to such an email, with the user's resume attached (tailored for that job
where possible), when the user asks for it, or automatically if the user has turned on "Prepare a reply automatically".
Preparing a reply never sends it. We use gmail.compose for three things only:

1. To save that prepared reply as a draft in the user's own Gmail, in the same thread as the
   original email when that email was found in Gmail.
2. To send that one reply, only after the user has previewed it in Career Studio, pressed Send,
   and confirmed the recipient address with a second press. The recipient is always the original
   email's Reply-To or From address, shown to the user before sending, with a warning when the two
   differ; the user cannot enter another address. A sent reply always carries the tailored resume.
3. To save a message the user wrote or generated for one of their own saved contacts as a draft in
   their Gmail, when they press "Put in Gmail as a draft". The app has no way to send these messages.

The app never sends email on its own, on a schedule, or in bulk, never sends anything other than
a reply to a job email that the user previewed, and never applies for jobs on the user's behalf. Sending
is limited to 5 replies per hour and 20 per day per user. We do not change or delete any existing mail.
The message text is not stored in our logs; the reply is saved with the job in the user's account
until they delete it. Narrower scopes are not sufficient: gmail.readonly
cannot create drafts, and gmail.send cannot save the reply as a draft for the user to finish in Gmail.

## Demo video (if Google asks for a new one)

Show: open a job email in Career Studio > Reply tab > preview with To, subject, message and the
attached resume > press Send > the confirm line "Send to <address>?" > Send > "Sent from your Gmail
at <time>" > the same message in Gmail's Sent folder. Also show "Leave it as a draft" sending nothing.

## Privacy page

The live privacy page must say the same thing before the feature ships (story 2 updates it:
"Career Studio sends email from your account only when you preview one reply and press Send on it").
