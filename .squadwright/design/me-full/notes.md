# Me in full (Sprint 04b, story 4): layout options

Files: `option-a.html`, `option-b.html`, `option-c.html` (three phone and three desktop frames; `?dark`;
`?screen=me|profile|people` shows one screen alone), `compare.html`, `shots/` (each screen at phone 390 × 844 and desktop
1440 × 900, light and dark, plus a sheet per option and `measures.json`). Built by `.squadwright/design/tools/me-full/build.mjs`,
measured by `shoot.mjs` (headless Playwright, static server on 4120, stopped after). Fictional data (Avery Lin, Priya
Raman, Contoso, Northwind Traders, Woodgrove Bank, Fabrikam, Tailspin Toys). Look is the current D theme (Plus Jakarta Sans,
persimmon, peach, butter); only the structure is up for decision.

All three meet the story's rules: Me is an index with the content beside it on desktop and a list on the phone, and the
bar's Me opens it directly (no dropdown first). On desktop, Me opens on Profile.

## Recommendation: A, the side index

1. **Smallest change, so the lowest risk.** A shared `app/me/layout.tsx` draws the index beside the existing pages.
   Every address stays the same (`/me/profile`, `/me/people#find`, `/me/email?gmail=`, `/me/account#sources`). That means
   no new redirects, Google's return address is untouched, and most specs only change how they open the page.
2. **Nothing is renamed or moved.** The index holds today's seven items in today's two groups, with Sign out at the
   foot. People keeps its four tabs, including Reminders. The "nothing lost" checklist below is the shortest for A.
3. **It passes every budget with room to spare.** On the phone, words above the fold are 45 / 51 / 76 (Me / Profile /
   People). Desktop People is 118, the closest to the limit (see Risks). The main action on the phone ends 444 px or more
   above the bar.

Take from B, if wanted, at no structural cost: the live line on the phone rows ("Missing: projects", "Gmail on") in
place of A's fixed hints. The index can carry the information as well as the links.

## The three options

| | A. Side index | B. Two doors first | C. Five rows |
|---|---|---|---|
| Index, desktop | 232 px list, two groups, icons | 272 px: Profile and People as two cards with a status line, then a compact list | 96 px icon rail with labels |
| Index, phone | 7 rows with hints, Sign out | Profile and People tiles side by side, then 5 short rows | 5 large rows (Settings folds Email, Appearance, Account), Sign out |
| People | 4 tabs, as today; list with the chosen contact beside it | "Find recruiters" becomes a header button; the list switches Contacts / Messages / Reminders | 3 tabs (Contacts, Find recruiters, Messages); due reminders head the Contacts list |
| Clicks from the bar's Me: Profile · People · Email | 1 · 1 · 1 (desktop 0 · 1 · 1) | 1 · 1 · 1 (desktop 0 · 1 · 1); Find recruiters 2 | 1 · 1 · 2 (desktop 0 · 1 · 2) |
| Phone words, Me / Profile / People (≤ 120) | 45 / 51 / 76 | 28 / 51 / 77 | 36 / 51 / 76 |
| Desktop words, Me / Profile / People | 74 / 74 / 118 | 77 / 77 / 120 | 66 / 66 / 108 |
| Main action bottom, phone (bar top 764): Me / Profile / People | 190 / 182 / 320 | 213 / 182 / 278 | 167 / 182 / 320 |
| Filled buttons | 0 on Me (phone), 1 elsewhere | same | same |
| Contrast failures (light and dark), sideways overflow | 0, none | 0, none | 0, none |
| Route and test churn | Low: a layout, the desktop Me link | Medium: two live counts; `#find` becomes a button state | High: `/me/settings` with tabs, redirects for `/me/email`, `/me/appearance`, `/me/account` and `?gmail=`; the Reminders tab goes |

Main actions: the phone Me list has no filled button, so its main action is the Profile row. Profile's is Edit profile.
People's is Write a message for the reminder that is due. On a phone that is the peach card above the list; on desktop it
sits in the chosen contact's reminder box, and the phone card is hidden there, so each screen still has one filled button.

## Feature checklist (every current Me feature, and where it lives)

| Today | A | B | C |
|---|---|---|---|
| Me index: "Signed in as" email | Index head | Index head (email under the initials) | Index head (phone); the desktop rail drops it, the bar's Me shows initials |
| Profile: view, Edit profile, Fill from my resume, the 7 parts (About you, Target role, Experience, Projects, Education & certifications, Skills with Your skills / Suggestions, Resume) | Me > Profile (desktop opens here) | same | same |
| Resumes: library, new, edit | Me > Resumes (`/me/resumes`, `/new`, `/[id]/edit` beside the index; the editor may need the full width, see Risks) | same | same |
| People: Contacts (list, add someone, the contact: where it stands, notes, tie to a job, reminder, messages, write a message, Gmail draft, mark sent, their answer) | People > Contacts, list and the contact beside it | People, list (Contacts) and the contact beside it | People > Contacts |
| People: Find recruiters (search, industry, recruiters who emailed you, save) | People > Find recruiters tab (`#find`) | "Find recruiters" button in the People header, opens in the right pane | People > Find recruiters tab |
| People: Messages (all, newest first) | People > Messages tab | List switch: Messages | People > Messages tab |
| People: Reminders | People > Reminders tab (`#reminders`) | List switch: Reminders | "Due today" group at the top of Contacts, and on each contact; no tab (`#reminders` must point to Contacts) |
| People overview (contacts, reminders due, AI messages left) | Counts on the tabs; "18 AI messages left this month" under the title | Count on the People door and the Reminders switch; AI line under the title | Contacts count on the tab, due count on the index row and group; AI line under the title |
| Each job's People (`JobRecruiters`, "Open in Network") | Unchanged, opens Me > People | same | same |
| Portfolio editor | Me > Portfolio | same | same |
| Email: connect Gmail, drafts permission, Promotions, forwarding address, what is kept and deleting it, automatic replies (threshold), morning email (time, time zone) | Me > Email (short copy, see below) | same | Me > Settings > Email tab |
| Appearance: mode (System, Light, Dark), color theme | Me > Appearance | same | Settings > Appearance tab |
| Account: account details, change password, delete account, AI allowances; owner tabs Job sources, Acquisition, AI usage | Me > Account (its tabs stay) | same | Settings > Account tab, with the owner's three as further tabs (6 tabs for the owner) |
| Sign out | Foot of the index | Last row of the index | Last row of the index |
| Desktop account menu (Profile, Resumes, People, Portfolio, Appearance, job emails, All of Me, Sign out) | Replaced: the bar's Me goes straight to Me, where every item is 1 click away. The "job emails" link (`/jobs#email`) is under Jobs already | same | same |
| Visitors without an account: the theme switch in the bar | Unchanged (no Me for them) | same | same |
| Back arrow from Me pages to Me | Phone only; the desktop index replaces it | same | same |

## Email: the short form (row 22, Automatic 176 words to under 120)

One line per section, with the detail behind a "What this means" disclosure. Nothing is removed.
- Connect Gmail: "Find job emails in your inbox and keep replies as drafts in your Gmail. You can take this back at any time."
  Google's wording, the unverified-app warning and the 25-email limit move into the disclosure.
- Forward emails: "Or forward job emails to your private address." The Gmail filter steps go in the disclosure.
- Automatic replies: "Prepare a reply when a job email names at least [n] of your skills. Your resume is only reworded,
  never added to. Gaps are marked [like this]."
- Morning email: "One email on mornings with new jobs. None when there is nothing new."
- What is kept: "Only job emails are kept, until you delete them. Nothing is sent unless you press Send." The delete
  button stays visible.

## Risks and open points

- **Desktop People is at the 120-word line** (A 118, B 120), measured with 5 contacts and short notes. Real names and a
  longer "where it stands" will go over. Fix in the build: the contact pane shows the last message only, and notes sit
  behind their heading. Desktop words have no hard gate (the gate rows are phone), but the story says 120 for both.
- **Phone People tabs scroll sideways in A.** "Reminders" starts past the edge at 390 px. Either shorten the tab to
  "Find" or accept the scroll; the due card above the list covers the main use.
- **The resume editor beside an index** loses about 270 px. Recommend that `/me/resumes/[id]/edit` and `/new` hide the index
  (full width, back arrow to Resumes), as they do today.
- **Desktop account menu removal** changes `home.spec` and `account.spec` (menu items, "All of Me"). The checklist row
  above keeps every item reachable, and the test list needs updating with it.
- Not drawn: recruiter results (row 17) and Message written (row 18). Both live inside People unchanged in every
  option; the sticky composer action and the compact recruiter cards are a component change, the same in A, B and C.
- Not checked: 320 px phones, very long email addresses in the index head (A wraps them on desktop with
  `overflow-wrap: anywhere`).
