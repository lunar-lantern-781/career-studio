# Attention check: Sprint 02 (2026-12-15, re-checked after the 14:03 re-measure)

**Re-check:** three small fixes, verified in the code:
- `profile/fields.tsx`: `aria-required` on required selects;
- `JobResume.tsx:99`: the resume link now goes to `/resumes/{id}/edit`;
- `HomePage.tsx:70`: the untailored item now goes to `#tailor`.

I re-scored Home (needs you), the job page's Tailor tab and the add-project form. No primary-action, word or score changed: the fixes change link targets and a screen-reader marker, not what is on screen. My jobs words follow the tester's re-measure (128 -> 132). The Tailor tab has no measured row, so I add none; it was Demanding only because of the 404, and is now Fine (judged from the code, not seen in a fresh shot).

Judged from the screenshots (`shots/`, `shots/audit/`, `shots/after/`) and `ux-metrics.json`; I did not run the app.
Method is the same as the baseline: where the tester measured a screen, I keep the tester's primary actions and
words. Where the tester did not, I counted the words I can see in the 390x844 shot (not the text hidden under the
bottom bar). That reads about 25-30% lower than the tester's method (Profile (view): 155 seen vs 169 measured), so
my new rows are a little flattering. Settings is an **estimate**: there is no current shot, so it comes from
`SettingsTabs.tsx` / `AiAllowance.tsx` plus a 09:23 shot that shows the older card. Competitors were not measured
this sprint; the baseline table still stands.

## In one paragraph
Sprint 02 calmed the busy screens. The signed-in Home went from 3 primary actions to 1, the new listing page has 1
(the baseline preview had 4), and every profile tab in view mode is Effortless. The new noise is in the
**profile's editing paths**:
- two back arrows plus Cancel on one form;
- Save below the fold on the phone;
- a project form that refuses Save over a Type field that isn't marked required;
- the Resume tab explaining two ways to import the same resume in 76 words;
- a field-by-field Fill review that asks the person to tick fields where the resume has nothing ("Not set").

None of these needs a redesign. The five cuts below are all S or smaller.

## Five-second test (first viewport, phone)

| Screen | What a person would say | Verdict |
| --- | --- | --- |
| Home, needs you | "4 things need me; tailor a resume for this Contoso job." One filled button. | Clear |
| Home, setting up | "Step 1 of 3: say what I do. Open your profile." ("Say what you do" appears 3 times.) | Clear |
| Profile, any tab | "My profile. Edit it." The tab content starts at y=385 of 844, under a 3-line intro and 3 buttons. | Clear, slow to reach |
| Profile, Resume tab (edit) | "Two cards that both read my resume. Which one?" | Unclear |
| Listing page | "A job, the skills I match, Tailor my resume." | Clear |
| Job page | "Apply on Indeed, or Prepare me for this interview?" Both buttons are filled. | Unclear |
| Job emails | "Check my email now, or Add to My jobs?" The first email starts at y=482. | Unclear |

## Per screen, compared with the baseline

Words are at 390x844. "t" = the tester's count; "a" = my count of the visible words. "-" means the screen is new
this sprint.

| Screen | Primary | Words | Decisions | Score | Baseline | Reason |
| --- | --- | --- | --- | --- | --- | --- |
| Profile tab: About you | 1 | 60 a | 2 | Effortless | - | Read-only facts, one filled Edit button. Tabs past Experience are off-screen. |
| Profile tab: Target role | 1 | 51 a | 2 | Effortless | - | Two facts. "Seniority: Not set" could be a quiet "Add" link. |
| Profile tab: Experience | 1 | 70 a | 2 | Effortless | - | A list, and Add is an outline button |
| Profile tab: Projects | 1 | 68 a | 2 | Effortless | - | Same pattern as Experience |
| Profile tab: Education & certs | 1 | 57 a | 2 | Effortless | - | Sub-tabs with counts are clear. The tab label is the longest in the strip. |
| Profile tab: Skills | 1 | 101 a | 3 | Fine | - | A 15-word "Learn" explainer and a filter come before the first skill. The cards are dense (years twice: "8 yrs" and "10 yrs ... you said 8"). |
| Profile tab: Resume (view) | 1 | 96 a | 3 | Fine | - | A 30-word formatting paragraph sits before Fill from my resume |
| Profile (view) = Resume tab, edit mode | 1 | 169 t | 3 | Demanding | - | "Fill from my resume" (47 words) and "Start from your resume" (29 words) do nearly the same job, one above the other |
| Experience tab, empty | 0 | 82 t | 2 | Fine | - | No filled next step. The tester saw 0 primary actions. |
| Fill review (new entry) | 1 | 167 t | 2 | Fine | - | Pre-ticked, with one button in reach. The 47-word intro repeats on every visit. |
| Fill review, changed entry | 1 | 126 a | 5 | Demanding | - | 4 field checkboxes start unticked. 3 of them compare a value in the profile with "Not set" in the resume, and Add is below the fold. |
| Fill done | 1 | 165 t | 1 | Fine | - | Success says "Check them on the Experience, Projects and Education tabs" but gives no link |
| Add / Edit job form | 1 | 75 t | 4 | Fine | - | 10 fields, 4 of them needed. Three exits: the page arrow, the form arrow and Cancel. Delete sits next to Save. |
| Add job form, filled | 1 | 75 t | 2 | Demanding | - | Save is below the fold on the phone |
| Add project form (+ filled) | 1 | 70 t | 3 | Demanding | - | 13 fields. Type now has `aria-required`, but on screen it still reads "Choose a type" with no marker (only the optional fields are labelled), so the failed first Save can still happen to a sighted user. The re-run shows 0 dead ends and journey 8 still takes 5 clicks. Save is below the fold. |
| Settings: account + allowances | 0 | ~70 a (est.) | 1 | Fine | - | The allowances card sits beside the account card on desktop, but stacks under "Delete my account" on the phone. 3 counters, then about 55 words of explanation. |
| Home (signed in, needs you) | 1 | 121 t | 2 | Effortless | 3 / 136 / 4, Demanding | One filled "Tailor my resume". The 3 rows below repeat it in outline. The row now opens the job's Tailor tab (`#tailor`), so the button keeps its promise. |
| Home (signed in, setting up) | 1 | 89 a | 1 | Effortless | - | One step and one button. The phrase repeats 3 times. |
| Find jobs results | 2 | 115 t | 3 | Fine | 3 / 123 / 3, Fine | One primary action fewer. On the phone the filled search form still fills the first screen, so Tailor is below the fold. |
| Listing page (account) | 1 | 74 a | 3 | Effortless | preview: 4 / 174 / 3, Demanding | One filled Tailor button. The pay chip runs past the card edge on the phone (visual bug). |
| My jobs (history) | 1 | 132 t | 3 | Fine | 1 / 116 / 1, Effortless | The new "From your email" button adds a 3rd header action. A 31-word intro and a 22-word "Analysis uses..." note come before the list. |
| Job page: Next steps row | 2 | 78 t | 5 | Fine | 2 / 78 / 5, Fine | Unchanged |
| Job page: Interview prep tab | 2 | 110 a | 5 | Demanding | - | Apply on Indeed (filled), then Analyze, Delete, Reply, Find recruiters and Status, all above the tab's own filled button |
| Reply tab | 2 | 160 t | 2 | Demanding | 3 / 160 / 2, Demanding | One primary action fewer. Write reply is still below the fold on the phone. |
| Job emails (one new lead) | 2 | 115 a | 5 | Demanding | - | Filled "Check my email now" plus a filled "Add to My jobs". The header is 296 px (35% of the phone screen). After Add, nothing leads to the job. |

Interruptions: **0 on every screen** (same as the baseline).

**What the approved Sprint 03 rework fixes (not redesigned here):**
- **One job, one page:** the job page's competing header (2 filled buttons, Analyze and Delete beside them) and the work split across four places.
- **Back arrows:** the double and triple exits on the profile forms and the Tailor panel, and the fixed-parent arrows.
- **Adjust tailored points:** the read-only review after Create.
- **Job emails tab:** the 296 px header with 2 primary actions, the dead end after Add or Prepare, and the empty Reply tab.

Together these should take the job page, Reply tab and Job emails from Demanding to Fine (estimate).

## Top 5 cuts for Sprint 02's own screens (the profile), smallest first

| # | Cut | Attention saved | Effort | File(s) |
| --- | --- | --- | --- | --- |
| 1 | **Default the project Type to "Personal"** (the `aria-required` fix helps screen readers only; nothing marks it on screen) | Removes the failed Save: 1 click and 1 error screen per project. Journey 8 goes from 5 clicks to 4. | XS | `profile/fields.tsx` / project form |
| 2 | **Fill review: hide field rows where the resume says "Not set"** (ticking them can only blank a value) and pre-tick the rest when the profile value is empty | Changed entry: 5 decisions become 2, about 40 fewer words, and Add moves into the fold | XS | Fill review component (ProfileEditor / ResumeImportCard) |
| 3 | **One exit per form, and a sticky Save on the phone:** drop the form's own back arrow and keep Cancel; move Delete away from Save (into "More" or the bottom of Details) | 3 exits become 1. Removes 2 "primary above fold = false" rows. Ends the risk of tapping Delete beside Save. | S | experience / project forms in `ProfileEditor.tsx` |
| 4 | **Shorten the Profile header:** cut the intro to one line ("Resumes start from what is here."); "Your resumes" becomes a link inside the Resume tab; "Your portfolio" becomes a quiet link | About 20 words and about 110 px less on every tab. Tab content rises from y=385 to about y=275, and more of the 7 tabs show on the phone (est.). | S | `ProfileEditor.tsx:630-680` |
| 5 | **Merge the two resume imports into one card**, "Fill from a resume", with the saved base resume first and "or upload another" as a link. Cut each explainer to one line and put "What is kept?" behind a disclosure. | Resume tab (edit) goes from about 169 to under 120 words. One decision instead of two. Fill done also falls under budget (est.). | S-M | `ResumeImportCard.tsx`, Resume tab in `ProfileEditor.tsx` |

Not in the 5, also cheap:
- Link the Fill done message to the tabs it names.
- Put a filled "Fill from my resume" on the empty Experience tab (it has 0 primary actions today).
- Cut the allowances explanation to one line.
- Replace the month and year pair with one field (tester problem 3).

## Unfair advantage
**A profile that fills itself.** Competitors make you rebuild your history by hand, or after an import you go
through every field (Teal and Huntr; from `competitors.md`, not measured). When the profile is empty, nothing can
be overwritten. So the first resume upload could fill every tab straight away with no review step, and show
"Added 2 jobs, 2 projects, 1 degree. Undo". That means 0 decisions and 1 click to a complete profile. The field-by-field
review would then only appear when something would actually change. No new service or AI cost: Fill already runs
without AI.

## Gate output (re-run after the 14:03 re-measure; full output in `ux-gate.txt`)

```
UX gate [sprint gate]: 196 checks, 58 over budget, 0 missing, stale or untrusted
```
Exit 1: the measurement is fresh and trusted, and some rows are over budget. There are no tester/analyst
disagreements. The tester's run had 54 rows over; the 4 extra rows are screens I added:
- the changed Fill review: words, and primary action below the fold;
- the job page Interview prep tab: primary actions;
- Job emails: primary actions.

The profile rows over budget are cleared by cuts 1, 3 and 5 (journey clicks and fields stay over until the forms
ask for less).
