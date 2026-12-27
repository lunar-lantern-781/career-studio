# Attention check: Sprint 04b (2026-12-24)

**Verdict: nothing on these screens stops the release with sending off.** The two Reply tab findings are items 8 and 9 in `before-switching-sending-on.md`.

## How this was measured
- **Sources:** the final pictures in `shots/` and `ux-metrics.json` of 11:57. I did not run the app.
- **Second pass:** I opened the new pictures of People, desktop search results, the visitor's last screen, phone Profile, the Reply tab and a few others. For the rest I compared the numbers, which did not change, and kept the score from the first pass (pictures of the 02:51 run).
- **Numbers:** words and filled buttons are the tester's on every row. **No overrides are left.** The one on desktop search results is withdrawn: Search is now outlined.
- **Not looked at:** Portfolio, Appearance, most dark pictures (13 were opened), and desktop pictures of Find recruiters, Contact open, Fill done, the Recruiters tab, and the profile add forms and lists, so those scores rest on the phone.
- **Not done:** no competitor comparison; it was not in the brief.

## Changed since the first pass
| Screen | Before | Now |
| --- | --- | --- |
| People, empty list (both rows) | 1 main action, 80 words, 8 fields | 0 main actions, 65 words, 0 fields. Still Fine: calm, but nothing marks the next step |
| Search results on desktop (three rows) | 2 main actions | 1. Still Fine: many filters |
| Phone Profile | Tabs could lose a row when the height changed | Two rows (`check-phone-tabs-360-profile.png`); the tester saw no change across heights |
| Add job and Add project, filled in | Not scored | Fine |

No score label changed.

## The visitor's last screen
The picture still shows "The preview could not be shown" (`new-visitor-mobile-8-tailored-resume-made.png`) because that journey uses a made-up resume id. The tester repeated it with matching ids and reports that the preview shows. I have no picture of that run. A resume made by the real AI for a visitor has not been tested, so one real free try after release is worth doing.

## The journeys over budget
| Journey | Answer | Why |
| --- | --- | --- |
| 10. Listing to tailored (4 clicks) | **Accept** | Opening the listing to read it is the person's choice; tailoring from the result card takes 3 |
| 14. Send a reply (4 clicks) | **Accept** | The fourth click is the confirm step, which must stay. Not live yet |
| 14b. Copy the reply (3 clicks, 6 fields) | **Accept** | All are filled in already or optional, and the tester counts 4 as visible (I said 3 before; 4 is right) |
| 16. Did you apply (4 clicks) | **Accept** | The person leaves the app, and only they know the answer |

Journey 17 (People) now passes with 0 fields.

## Per screen (main actions / words on a phone / decisions)

| Screen | Now | Score | Sprint 04 | Reason |
| --- | --- | --- | --- | --- |
| Start page | 2 / 92 / 2 | Effortless | not scored | One filled button in the first screen; the second sits further down |
| Find jobs (preview) | 1 / 113 / 2 | Effortless | not scored |  |
| Jobs found (preview) | 0 / 105 / 2 | Effortless | not scored |  |
| Listing opened (preview) | 1 / 113 / 3 | Fine | 4 / 164, Demanding | Filled buttons went from 4 to 1. "Sign in" sticks out of the blue account box |
| Tailor form (pre-filled) | 1 / 106 / 2 | Fine | 2 / 189, Demanding | 189 words became 106. The one thing to do (choose a file) is the plainest control; "Back to history" means nothing to a visitor |
| Tailor form with the resume chosen | 1 / 106 / 1 | Fine | not scored |  |
| Tailoring review | 1 / 110 / 3 | Fine | 1 / 128, Demanding | "Review changes" and "Create and preview" are two controls for one step; the bar covers the list |
| Tailored resume made | 1 / 112 / 2 | Fine | not scored | Download is in view. The error box comes from the test, not the app |
| Home (signed in) | 1 / 119 / 2 | Effortless | 1 / 117, Effortless |  |
| Today with its tool row | 1 / 87 / 2 | Effortless | not scored | Three outlined tools and one filled button; they do not compete |
| Today, mail checked in place | 1 / 96 / 2 | Effortless | not scored |  |
| Today (the top item to its job page) | 1 / 74 / 1 | Effortless | 1 / 71, Effortless |  |
| Today (start) | 1 / 86 / 2 | Effortless | not scored |  |
| Tailor start (from Today) | 1 / 79 / 3 | Fine | not scored |  |
| My jobs with the Tailor panel open (observed, not counted) | 1 / 79 / 3 | Fine | not scored |  |
| Find jobs results | 1 / 118 / 4 | Fine | 2 / 121, Demanding | Tailor is the only filled button at both sizes. Desktop still shows nine sources, five kinds and a sort |
| Find jobs results (listing card with its buttons) | 1 / 118 / 4 | Fine | 2 / 121, Demanding |  |
| Search jobs (from Today) | 1 / 118 / 4 | Fine | not scored |  |
| My jobs (history) | 1 / 111 / 4 | Fine | 1 / 118, Fine | On a phone the first job starts at about 515 px, under 3 buttons, 3 tabs, 5 filters and a 22-word note |
| Jobs list, a row | 1 / 112 / 4 | Fine | not scored |  |
| Jobs list, row marked Applied | 1 / 112 / 4 | Fine | not scored |  |
| Jobs list, row deleted (Undo offered) | 1 / 102 / 1 | Fine | not scored |  |
| Job emails (one new lead) | 1 / 104 / 4 | Fine | 1 / 104, Fine | "Add to My jobs" and "Show the email" still sit beside the main action |
| Listing page | 1 / 111 / 3 | Fine | 1 / 124, Fine | Four plain actions plus five tabs under one clear button |
| Job page (stage track and next step) | 1 / 104 / 2 | Effortless | 1 / 107, Effortless |  |
| Job page: Next steps row | 1 / 93 / 2 | Effortless | 1 / 110, Effortless |  |
| Job page, marked Applied | 1 / 109 / 2 | Fine | 1 / 112, Fine | Next step says interview prep, the page below still says "Propose changes" |
| Job page with the proposed changes | 1 / 108 / 3 | Fine | 1 / 129, Fine | Two controls for one step, as in Sprint 04 |
| Job page, tailored resume made | 1 / 110 / 3 | Effortless | 1 / 114, Effortless |  |
| Recruiters tab | 1 / 97 / 2 | Effortless | 1 / 100, Effortless |  |
| Note tab | 1 / 115 / 2 | Fine | 1 / 133, Fine | 133 words became 115; two paragraphs of explanation around one box |
| Job page: Interview prep tab | 1 / 98 / 1 | Effortless | 1 / 102, Effortless |  |
| Your preparation | 1 / 98 / 1 | Effortless | not scored |  |
| Job page, Reply view (reply, draft, resume to download) | 1 / 100 / 4 | Fine | 1 / 118, Fine |  |
| Reply tab | 1 / 100 / 4 | Fine | 1 / 118, Effortless | Three ways to Gmail, two resume downloads, and the reply itself is below the first screen |
| Reply tab, sending off | 1 / 98 / 4 | Fine | not scored |  |
| Reply copied, sending off | 1 / 102 / 3 | Fine | not scored | Says "Copied" and nothing about the gap still in the text |
| Reply tab, sending on | 1 / 103 / 5 | Demanding | not scored | Eight ways out, and Send comes before the text it sends |
| Send confirm | 1 / 102 / 1 | Demanding | not scored | Names the address, not the message. Filled Send although a gap is not filled in |
| Reply sent | 1 / 90 / 1 | Effortless | not scored | Shows exactly what went, and one next step |
| Job page, Apply on | 1 / 112 / 2 | Effortless | not scored |  |
| Did you apply? (return prompt) | 1 / 89 / 1 | Effortless | not scored | One short question, one likely answer |
| Account menu open | 1 / 0 / 1 | Fine | not scored | Ten items; "Job emails" and "All of Me" repeat places in the bar and index |
| Me (the list) | 0 / 22 / 1 | Effortless | not scored | 22 words, one choice |
| People (Me > People) | 0 / 65 / 2 | Fine | not scored | Form gone. "0" is still said three ways, and no button leads to Find recruiters |
| Network (Contacts) | 0 / 65 / 2 | Fine | not scored |  |
| Find recruiters | 1 / 64 / 1 | Effortless | not scored |  |
| Recruiter results | 1 / 112 / 2 | Fine | 1 / 136, Fine |  |
| Contact open | 1 / 99 / 2 | Fine | not scored | Was 80 words, now 99, but Write it is in view |
| Message written | 1 / 96 / 3 | Fine | not scored |  |
| Profile (view) | 1 / 58 / 2 | Effortless | 1 / 56, Effortless | Main action in view; seven tabs on two rows |
| Fill review (what the resume holds) | 1 / 125 / 2 | Fine | 1 / 92, Fine | 92 words became 125: over budget, hidden by an old exception of 167 |
| Fill done | 1 / 113 / 1 | Effortless | 1 / 85, Effortless |  |
| Add job form | 1 / 55 / 1 | Fine | not scored |  |
| Add project form | 1 / 45 / 1 | Fine | not scored |  |
| Experience list with the new job | 1 / 44 / 1 | Effortless | not scored |  |
| Projects list with the new project | 1 / 40 / 1 | Effortless | not scored |  |
| Settings > Email: Connect | 0 / 114 / 2 | Fine | 0 / 124, Fine |  |
| Settings > Email: Automatic & morning email | 1 / 120 / 4 | Fine | 1 / 176, Demanding | 176 words became 120, exactly at the limit |
| Add job form, filled | 1 / 55 / 1 | Fine | not scored | Long form, but Save stays in view |
| Add project form, filled | 1 / 45 / 1 | Fine | not scored | Long form, but Save stays in view |

Interruptions: 0 everywhere. Of the 26 rows scored in Sprint 04, 6 are better, 19 are the same and 1 is worse (Reply tab, Effortless to Fine: fewer words, but I now count its competing links). All six Demanding rows from Sprint 04 are now Fine.

## Top cuts, by attention saved
| # | Cut | Saves | Size |
| --- | --- | --- | --- |
| 1 | **Reply tab:** one Gmail link and one resume download; Copy, Gmail and mail app under "Other ways to send". After Copy, name any gap still in the text | About 5 competing controls | S-M |
| 2 | **My jobs on a phone:** drop the "Search jobs" button (the tab does it), the 22-word analysis note, and filters that show 0 | First job moves up about 130 px (estimate) | S |
| 3 | **Proposed changes:** one control, "Create and preview"; drop "Review changes" from the card | 1 control on every tailoring | S |
| 4 | **People, empty list:** a filled "Find recruiters" button; drop the "0 contacts, 0 reminders due" pill and the empty message box | About 20 words, and a clear next step | XS |

Also small: the account box on the visitor's opened listing overflows on a phone (`new-visitor-mobile-4-listing-opened-preview-.png`, first pass); "Back to history" for a visitor should be "Back to jobs"; Fill review needs 5 words fewer before its exception can go.

## Later ideas
- Open the People or Prep tab when a job is marked Applied from the page.
- "Where it stands" still says "Apply on their site" for an email job whose reply was sent.
- Stronger selected tab in dark (the tester's finding; seen in `send-reply-on-mobile-dark-2-reply-tab-sending-on.png`).
- One thing rivals make people work for: from a job email, a finished reply with the tailored resume, ready to read on one screen.

## Gate output
```
UX gate [sprint gate]: 309 checks, 3 over budget, 0 missing, stale or untrusted
  OVER     14. Account holder: send a reply from the job page (sending on): clicks = 4 (budget 3)
  OVER     14b. Account holder: reply with sending off, as shipped (copy the reply): max_fields_in_step = 6 (budget 5)
  OVER     16. Account holder: the return prompt, Did you apply, Yes: clicks = 4 (budget 3)
exit 1
```
