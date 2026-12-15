# Attention baseline: Career Studio (Onboard sprint, 2026-12-14)

Judged from the UX tester's screenshots (`baseline/shots/`, 1440x900 and 390x844) and `baseline/ux-metrics.json`;
the app was not run. Primary actions and words above the fold were re-checked against the screenshots and the
counting rules: I keep the tester's values (no disagreement in the gate). Decisions and interruptions are mine.
Competitor time to value comes only from `product/competitors.md` and is marked (est.) there; competitors'
words and primary actions were **not measured** (no research this sprint).

## In one paragraph
The product is fast (every core journey under 31 s of human time, excluding AI time, against a 60 s budget) but it
is **noisy**: 17 of 24 screens push 2 to 4 filled buttons at once, 17 of 24 are over 120 words on the phone, and
the user crosses a **confirmation form they did not need** on the way to the main value. The biggest leak is
structural, not cosmetic: the brief's first-minute job is "find a job, get a resume tailored to it", yet the
guest start page sells a different path (paste a job) and every listing hands over to a 7 to 9 field form
built for pasting. Fix the hand-off and the header buttons and most of the over-budget rows disappear together.

## Five-second test (first viewport only)

| Screen | What a new person would say | Verdict |
| --- | --- | --- |
| Start page, phone | "Tailors my resume to a job, free for two. I press Tailor a resume." Nothing says it finds jobs; Find jobs is only in the bottom bar. The 3D scene is not shown on the phone. | What: yes. Main job (find jobs): no |
| Start page, desktop | Same, plus three equal-weight buttons (Tailor / Sign in / Create an account) in one row. | Next step: mostly clear |
| Home, signed in | "Welcome. Tailor a resume? Or Open your profile (step 1 of 4)? Or Add a job?" Two filled buttons ask for different first steps. | Next step: unclear |
| Job page (any tab) | Title, then Analyse (filled), Delete (red), Apply on LinkedIn (filled), Reply, Find recruiters, Status, then 5+ clipped tabs. The tab's content starts at about y=360 of 844. | Next step: unclear |
| Network, 0 contacts | "A form to type someone in." The useful path (Find recruiters) is the second tab. | Wrong first thing |

## Per screen (worst of the two sizes; words at 390x844)

| Screen | Primary | Words | Decisions | Score | Reason |
| --- | --- | --- | --- | --- | --- |
| Start page | 2 | 124 | 3 | Fine | Clear promise; 3 equal buttons; the hero offers paste, not find |
| Find jobs (preview) | 2 | 144 | 3 | Fine | Two-line intro, hint, tabs and an upsell card before any job |
| Jobs found (preview) | 3 | 129 | 2 | Fine | First listing just enters the fold; rows have only "Open" |
| Listing opened (preview) | 4 | 174 | 3 | Demanding | 4 filled buttons; the one that matters is below the fold on the phone |
| Tailor form (pre-filled) | 2 | 217 | 3 | Demanding | Asks to re-check 3 filled fields; the only missing input (file) is last; empty history card fills half the desktop |
| Tailor form with the resume chosen | 2 | 217 | 2 | Demanding | Submit below the fold at both sizes; a 3-line explainer sits above it |
| Tailoring review | 3 | 152 | 4 | Demanding | Guest sees "Tailor from: My base resume" (selected; a guest has none), length, experience, then the changes below the fold |
| Tailored resume made | 3 | 148 | 2 | Fine | Value reached; a Word/PDF radio stands before a download that could default to Word |
| Home (signed in) | 3 | 136 | 4 | Demanding | Hero "Tailor a resume" and Get started "Open your profile" compete; 4 tiles repeat the nav |
| Find jobs results (card) | 3 | 123 | 3 | Fine | Desktop good; on the phone the filled search form fills the first screen |
| Tailor form (pre-filled, account) | 2 | 246 | 3 | Demanding | The most words of any screen, to confirm a job the user just chose |
| Find jobs results | 3 | 123 | 3 | Fine | As above |
| Your preparation | 2 | 152 | 1 | Fine | Result shows on arrival; header buttons push it down |
| My jobs (history) | 1 | 116 | 1 | Effortless | One list, one action |
| My jobs, Tailor panel open | 2 | 235 | 4 | Demanding | 9 controls beside the history |
| Job page: Next steps row | 2 | 78 | 5 | Fine | Few words, but 6 actions and a select in two rows before content |
| Recruiters tab | 2 | 151 | 2 | Fine | Header buttons compete with the tab's action |
| Reply tab | 3 | 160 | 2 | Demanding | "Write reply" below the fold on the phone (an error line "The status was not saved" also showed in the run; likely the stand-in, not verified) |
| Network (Contacts) | 1 | 113 | 2 | Fine | Opens on an empty Add someone form |
| Find recruiters | 1 | 97 | 2 | Effortless | Two fields, one button; nothing pre-filled |
| Recruiter results | 1 | 100 | 1 | Fine | Save is below the fold on the phone |
| Contacts after saving | 1 | 98 | 2 | Demanding | The saved person is not opened; the Add form is still open |
| Contact open | 1 | 89 | 2 | Effortless | Calm |
| Message written | 1 | 131 | 1 | Demanding | The result is appended below the fold at both sizes |

Interruptions: **0 on every screen** (no modal, cookie banner, tour or sign-up wall before value). The guest
limits ("two searches a day, two jobs opened") are stated, not blocking. This is a real strength versus
competitors that need an account and an extension before anything happens.

Visual noise worth naming: the phone bottom bar has **7 items** for a signed-in user (Find jobs, My jobs,
Interview prep, Network, Learn, Profile, Settings), labels wrap to two lines; the job page tab strip is clipped
("Interv…", "J…"); a red Delete sits next to the main button on every job tab.

## Per journey: attention cost

Sum of words above the fold and decisions over the screens read up to first value (phone).

| Journey | Screens | Words read | Decisions | Filled buttons seen | Clicks | Time (human, excl. AI) | Cost |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1. New visitor to tailored resume | 8 | 1,305 | 22 | 21 | 7 | 28.4 s | **High** |
| 2. Account: Find jobs, tailor to a listing | 4 | 657 | 14 | 11 | 3 | 11.3 s | Medium |
| 3. Account: interview prep from a listing | 3 | 411 | 8 | 8 | 2 | 8.2 s | Low |
| 4. Account: My jobs, next steps | 3 | 330 | 10 | 6 | 2 | 8.3 s | Low |
| 5. Account: Network, save, write | 7 | 764 | 14 | 9 | 8 | 30.3 s | **High** |

Where the eye lands first versus where it should:
- J1 start page: lands on "Tailor a resume" (paste). Should land on a role field: the brief's first-minute job.
- J1/J2 tailor form: lands on the green "The job is filled in" notice and a 270-character textarea. Should land on
  "Your resume" (guest) or on nothing at all (account: base resume known, job known).
- Job page: lands on "Analyse against my profile". Should land on the active tab's one action
  (Create and preview / Write reply / the preparation itself).
- Network after a save: lands on an empty form. Should land on the saved person with "Write a message".

## Competitors: time to first value

| Product | First value | Steps before value | Account / extension needed | Source |
| --- | --- | --- | --- | --- |
| **Career Studio** (J1, measured) | Tailored resume from a real listing, 28.4 s human time + AI time (not measured) | 7 clicks, 16 keystrokes, 8 screens | No / No | ux-metrics.json |
| Career Studio (J2, account) | 11.3 s + AI time | 3 clicks | Yes / No | ux-metrics.json |
| Jobscan | Match-rate report (not a tailored file), ~2 min (est.) | Paste resume + job | Not stated | competitors.md |
| Huntr | Tailored resume, ~5 min (est.) | Sign up, extension, base resume | Yes / Yes | competitors.md |
| Simplify | ~5 min (est.) | Sign up, profile, extension | Yes / Yes | competitors.md |
| Teal | ~5-10 min (est.) | Sign up, extension, import resume, save job | Yes / Yes | competitors.md |
| Rezi, Kickresume | ~5 min (est.) | Sign up, build resume | Yes / No | competitors.md |

Career Studio is already about 10x faster to value than any estimate above, with no account. The gap to protect
is not speed but **calm**: competitors' first screens were not measured, so I make no claim on their word or
button counts. Words and buttons are where our own budget fails.

## Top 10 cuts, ranked by effect on "improve UX and conversion"

Effects are estimates from the screenshots unless a number is from ux-metrics.json.

| # | Screen | Cut (remove / merge / move) | Expected effect on budget numbers | File(s) |
| --- | --- | --- | --- | --- |
| 1 | Listing -> tailor form (J1, J2) | **Remove the confirmation form when tailoring from a listing.** The job is already known: open the job's Tailor tab directly. Account with a base resume: start tailoring at once, "Edit the job" as a link. Guest: show only "Your resume" (file) and the submit. | J2 clicks 3->2, screens 4->3; J1 clicks 7->6; max fields per step 8->0 (account), 7->1 (guest); removes the two 217/246-word screens; phone scrolls -1 in each | `JobsList.tsx` (fromListing, lines 116, 443-470, 716), `FindJobs.tsx:441`, `JobsPreview.tsx:203` |
| 2 | Jobs found (preview) | **Put "Tailor my resume to this job" on every preview row**, as the account view does; "Open" stays for reading. | J1 clicks 6->5, screens -1, phone scrolls -1; removes the 4-primary "Listing opened" screen from the path | `JobsPreview.tsx` (row render; button now only at 203 inside the opened detail) |
| 3 | Start page (guest) | **Make the hero ask for a role**: "Job title or skill" + "Show me jobs" as the one filled button inside the 3D hero; "Or paste a job you already have" as a link; Sign in / Create an account become quiet header links. | Primary 2->1; words 124->~80; J1: the nav click and the Find jobs screen go (clicks -1, screens -1, 144 words not read) | `HomeEntry.tsx:83-140` (hero actions), `FindJobsEntry.tsx` (reuse its search) |
| 4 | Every job tab (review, made, preparation, next steps, recruiters, reply) | **Demote the header**: "Analyse against my profile" becomes quiet (it belongs to the Match tab); Delete moves into a "More" menu; "Apply on LinkedIn" filled only once a tailored resume exists. | Primary -1 on 6 screens (3->2 or 2->1); tab content rises ~60 px on the phone, fixing "Reply tab" and "Tailoring review" above-the-fold misses | `PositionDetail.tsx:288-292`, `JobNextSteps.tsx:39` |
| 5 | Network after save (J5) | **After "Save", open that person**: select the contact, switch to Contacts, close Add someone, scroll the message group into view. With 0 contacts, open on Find recruiters and keep Add someone collapsed. | J5 clicks 8->5, screens 7->5, phone scrolls 3->2; removes the "Contacts after saving" screen | `network/FindRecruiters.tsx:126`, `network/NetworkPage.tsx:24,118-126`, `network/Contacts.tsx:34` |
| 6 | Signed-in home | **One next step**: the hero button becomes the first unfinished Get started step (or "Find jobs for <role>" once profile and resume exist); Get started step buttons become quiet. | Primary 3->1; decisions 4->1; words 136->~110 | `HomePage.tsx:91-130` (steps), `HomePage.tsx:104-118` (hero) |
| 7 | Find jobs results, phone (J2, J3) | **Collapse the pre-filled search** to one line ("Backend Engineer · Chicago · 24 h", Change) on a phone after a search or when pre-filled from the profile. | Phone scrolls J2 2->1, J3 1->0; first listing and its buttons above the fold; words ~123->~90 | `FindJobs.tsx:202-286` |
| 8 | Find recruiters (J5) | **Pre-fill** the role from the profile and the company from the last job kept (or the job it was opened from). | J5 keystrokes 25->0; decisions 2->0 | `network/FindRecruiters.tsx:108-156` |
| 9 | Guest job page (review, made) | **Hide what a guest cannot use**: "Tailor from: My base resume", "Go to your profile", "Analyse against my profile"; default the download to Word with "PDF" as a link. | Tailoring review decisions 4->2, primary 3->1 with cut 4; Tailored resume made decisions 2->1; removes a trust-breaking wrong default | `JobResume.tsx:102` (Tailor from), `PositionDetail.tsx:288`, download block in the tailored-resume component |
| 10 | Copy above forms (Find jobs preview, tailor form, Network) | **Cut explainers to one line each**: drop "Used for both…", the 3-line tailor intro, the "filled in from the listing" notice (moot after cut 1), the Network intro sentence; move "What an account adds" into a tab beside "Look at jobs / Prepare". | Words: Find jobs preview 144->~95, Network 113->~85, Message written 131->~105 | `FindJobsEntry.tsx:62,87-128`, `JobsList.tsx:443-470`, `network/NetworkPage.tsx` |

Also worth doing, smaller: phone bottom bar 7->5 items (Profile and Settings behind one "You" item) in
`AppShell.tsx:33-96`; make the job tab strip scroll visibly; scroll "Message written" into view and focus it.

Projected after cuts 1-5 (estimate): J1 7->4 clicks (type role, Show me jobs, Tailor on row, choose file,
Create and preview = 4 clicks; 3 if tailoring starts when the file is chosen), 8->4 screens, ~1,305->~450 words read;
J2 3->2 clicks; J5 8->5 clicks. Gate rows over budget: ~52 -> ~20 (estimate). J1 stays 1 click over unless the
review step is skipped when nothing needs a yes, which touches ADR 0046's "every change shown": owner decision.

## Conflicts with the owner's rules

| Cut | Rule | Conflict? |
| --- | --- | --- |
| 3 Role field in the hero | Keep the 3D hero / themes | **None if done inside the hero**: the scene stays on desktop (it is already absent on the phone). Do not replace the scene with a form panel. |
| 1 Listing opens the job's Tailor tab | Tabs or side by side | None: removes a side panel, lands in an existing tab. |
| 5 Open the saved contact | Tabs or side by side | None: list and contact are already side by side. |
| 10 "What an account adds" | Never stacked at the bottom of a long page | **Conflict if moved under the results**; put it in a third tab or a side column instead. |
| 6 One next step on home | Keep the look (coloured cards, hover effects) | Partial: keep the 4 coloured tiles; only the Get started buttons go quiet. Hiding the tiles would conflict. |
| Bottom bar 7->5 | ADR 0047 put Interview prep in the bar | **Decision conflict**: needs the owner's yes to fold it under My jobs. |
| J1 to 3 clicks by skipping review | ADR 0046 (every change shown before download) | **Decision conflict**: keep the review unless the owner agrees. |
| 4 Header demotion | ADR 0049 (Apply, Reply, Status in one row) | None: the row stays; only Analyse and Delete move. |

## Unfair advantage
**One drop, zero typing.** Competitors need sign-up, an extension and a base resume before the first tailored
copy (5-10 min, est.). Career Studio already reads an uploaded resume with AI for the guest. Let the guest drop
the resume on the start page hero; read the role and skills from it; show listings for that role with
"Tailor my resume" on each row, the file already attached. Result: 16 keystrokes -> 0, and every later tailoring
is one click. No new paid service (the reader is already in J1); the listings search is within the $10 budget
only if the guest search limit stays as it is (not verified by me).

## Gate output (`--baseline --attention`, informational; exit 1 expected)

```
UX gate [baseline (informational)]: 107 checks, 52 over budget, 0 missing, stale or untrusted
```
Same 52 rows as the tester's run (listed in `baseline/ux-report.md`); no tester/analyst disagreement was reported,
because my primary-action and word counts match the tester's. Full output: `.squadwright/tmp/attention-gate.txt`.
