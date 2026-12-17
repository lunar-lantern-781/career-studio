# Career Studio — P0 copy pack (ready to paste)

Drafted Dec 15, 2026 from the guest + signed-in review and the actual tailoring run.
Bracketed items [like this] are facts only you can confirm — do not publish until each
one matches how the site actually behaves. This is product copy, not legal advice;
have the privacy/terms text reviewed before you rely on it.

---

## 1. Free-for-now block (homepage + FAQ + tailor panel)

Decision Dec 15, 2026: keep Career Studio free for now; publish privacy/terms/footer
only. That means every "credits you buy here" line must come out, or the site promises
a purchase that does not exist.

> **Free while we're in early access.**
> Your first 2 tailored resumes are free — no account needed.
> With a free account you can keep your resumes and jobs, use the full lessons,
> and tailor more, within a daily fair-use limit.
> No subscription, no card, nothing to cancel.

Find-and-replace: delete/rewrite every FAQ or panel line mentioning credits or buying.
Rename the 50/day "AI runs" allowance the **daily fair-use limit**:
"To keep Career Studio free, AI features are limited to 50 runs a day per account.
When you reach it, built-in rules take over and the page tells you."
Add one honest line so early users are not surprised later:
"Pricing may be introduced later; anything you create now stays yours to download."

## 2. Footer (every page)

> Career Studio — a resume written for each job, using only what your resume
> already says. Every change is shown; nothing is added that your resume doesn't say.
> Privacy · Terms · Contact · About
> Questions? [support@scoutzo.app]
> © 2026 [legal entity name]. Made in [city, state].

## 3. Privacy page draft

> **What we collect.** Your email address and password (stored hashed) when you
> create an account; the resume and job descriptions you provide; and basic usage
> data needed to run the service.
>
> **How AI is used.** To read your resume and tailor it, the text of your resume
> and the job description are sent to OpenAI for processing. [Confirm and state:
> whether name/contact details are stripped before sending — the current site says
> both "your name is not sent" and "your resume is sent," which contradict each
> other. Pick the true one and use it everywhere.]
>
> **What we keep.** [State exactly: is the uploaded file kept, or only the parsed
> profile? The upload screen says the file is kept only if saved as base resume —
> say the same here.] Tailored resumes you create are kept in your account until
> you delete them. Download links expire after [X days].
>
> **Email features.** [Until job-email tracking actually works, delete this section
> and hide the feature. When it ships, state what mailbox data is read, what is
> stored, and how to disconnect.]
>
> **Your choices.** You can delete your account and its data at any time from
> Settings, or by emailing [support@scoutzo.app]. Deletion removes your resume,
> profile, and tailored files within [X days].
>
> **What we never do.** We do not sell your data. We do not add experience,
> skills, or metrics to your resume that you have not confirmed.
>
> **Contact.** [support@scoutzo.app] · Last updated [date].

## 4. Terms page draft (short version)

> Career Studio helps you tailor your own resume to a job description. You are
> responsible for the truth of everything in your resume, including any suggested
> point you confirm. We show every change before you download; review the result
> before sending it to an employer.
>
> Career Studio is currently free during early access; if paid plans are introduced,
> we will say so clearly before anything is charged. The service is provided "as is"; we do not guarantee interviews or job offers.
> [Governing law / entity / contact placeholders.]

## 5. Exact copy replacements (find-and-replace ready)

- "Client" / "Current client" → **"Company" / "Current company"** everywhere
  (tailor form, profile). US job seekers read "client" as consulting.
- Word-format promise → replace "Word keeps the formatting of your own file" with:
  **"Word (.docx) — best for job applications. Tailored resumes use a clean,
  ATS-friendly layout; your original file's formatting is not preserved."**
  (Or preserve formatting and keep the original claim — but not both.)
- New-points confirmation header → **"These points are not in your resume.
  Only say yes if you can discuss this in an interview."**
  Show where each point will appear before they answer.
- Hero/FAQ claim, one version everywhere: **"Every change is shown.
  Nothing is added that your resume doesn't say."**
  (Drop the FAQ's "judge for yourself" hedge.)
- Allowance card (Settings): **"Your allowances — Job searches: X of 15 today ·
  AI runs: X of 50 today · Network messages: X of 30 this month.
  Limits reset at midnight UTC."** Show remaining counts before actions, not after.
- British → US spelling pass: colour→color, emphasise→emphasize, analysing→analyzing.

## 6. Hide-until-ready list

Until each works end-to-end, remove it from homepage/nav rather than showing
a broken state: job-email forwarding/Gmail connect (needs forwarding domain +
Google OAuth verification — start that process now, it takes weeks),
"Coming:" lessons (count only available lessons in the "38 lessons" claim).

---

### Decision made Dec 15, 2026
Keep it free for now; publish privacy/terms/footer and remove all credits/buying copy.
Pricing options ($3 / 10-for-$19 or $5 / 10-for-$35) parked for later. Everything above
is paste-ready once the bracketed facts are confirmed.
