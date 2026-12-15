# Differentiators and conversion ideas (Onboard sprint, 2026-12-14)

Evidence: `.squadwright/product/competitors.md` (numbers in [n] refer to its source list).
Screens named by route and component. Effort: S = a day or less, M = a few days, L = more.

## Differentiators Career Studio already has or could own cheaply

| # | Differentiator | Pain it answers | Why competitors don't | Status / effort |
|---|---|---|---|---|
| D1 | **Truthful tailoring with every change shown** ("nothing is made up", diff before download, ADR 0046) | AI output that is keyword-stuffed or invents skills [6][25][26][27] | Jobscan and Rezi sell a match score, which rewards stuffing; nobody else leads with "only what your resume says" | **Have it.** Under-shown: the promise sits in `landing-control`, below the fold. S to surface it |
| D2 | **Value before an account**: 2 tailored resumes and 2 full listings, no sign-up, no card (ADR 0028, 0044) | Free tiers that feel like teasers; card required for a trial [3][9][12] | Huntr gives 2 tailored resumes only after sign-up; Rezi 1; Final Round asks for a card | **Have it.** S to say "no card" plainly |
| D3 | **One place from listing to interview**: find job, tailor, prepare, track, contact, without a browser extension | Juggling a tracker, a builder, an extension and a chatbot; extension lag [17] | Teal, Huntr and Simplify rely on a Chrome extension; Final Round is interview-only at ~$90/mo | **Have it.** M to make the listing page the hub (see C3) |
| D4 | **Recruiter found from the posting itself**, drafts only, never sends (ADR 0051) | Not knowing who to write to; InMail costs $39.99/mo for 5 messages [10] | Teal/Huntr contact lists are manual; LinkedIn charges | **Built, uncommitted.** S to show "1 contact found" on a job card |
| D5 | **Plain, published limits and nothing that renews by surprise** | Most-cited complaint in 6 of 8 products: opaque pricing, refunds, vanishing credits [1][5][6][13][19][21] | Their model depends on subscriptions and credits | **Partly have it** (`landing-compare` shows real limits). S. Pricing itself is the owner's call, out of scope here |

## The 3 conversion ideas with the best evidence

### C1. Put "start from a real job" on the hero, not only "paste a job"
- **Screen:** `/` landing, `apps/web/src/components/HomeEntry.tsx:132-143` (hero buttons) and the `landing-look` card at line 191 that sends visitors to `/find-jobs`.
- **Today:** the main button "Tailor a resume" opens `/jobs#tailor`, which needs the visitor to have a job description to paste. The path that already works without one (Find jobs, open a listing, tailor) is a card further down the page.
- **Change:** a job title field in the hero ("What job are you looking for?") that opens `/find-jobs` with that search, and keep "I have a job description" as the second button. The visitor's 2 listing opens and 2 tailored resumes stay as they are.
- **Evidence:** Jobscan's fast first value is "paste and see a result" [6], but it assumes you already have a job. Simplify and Teal are praised for saving jobs where people browse [4][1]. Visitors without a job in hand currently have no first step in the hero (inference, not measured).
- **Measure:** visitor to first tailored preview rate; time to first preview (budget < 60 s after upload).
- **Effort:** S-M.

### C2. Show the trust promise and the "no card" fact at the moment of decision
- **Screens:** the landing hint `HomeEntry.tsx:143`, and the tailored-resume preview (ADR 0046, `/jobs/[id]`, "Tailored resume" tab).
- **Change:** (a) under the hero button, one line: "Free, no card. Nothing made up: you see every change." (b) in the preview, a small count of changes ("12 rewordings, 0 new claims, 3 for your yes or no") above the diff, so the difference from score-chasing tools is visible right when the result appears.
- **Evidence:** billing and trust are the top complaint themes across the field [1][5][6][13][19]; AI invention and stuffing are the top quality complaint [25][26][27].
- **Measure:** guest start rate on `/`; preview-to-download rate.
- **Effort:** S (copy), S-M (counts, if the tailoring result already marks rewordings vs suggestions; not verified with my tools).

### C3. Ask for the account when there is something to keep, on the preview
- **Screens:** the tailored preview for a guest (`/jobs/[id]`, Tailored resume tab) and the landing "used" notice `HomeEntry.tsx:77-99`.
- **Today:** the sign-up ask appears on the landing page after the free try is used, and the work is deleted after the guest window.
- **Change:** on the guest's preview, beside Download: "Keep this resume and its interview prep: create a free account" (the work carries over, as ADR 0023/0028 already allow). Then show what the account unlocks next for that same job: interview prep and the found recruiter contact (D3, D4).
- **Evidence:** competitors gate value behind sign-up and lose people to "free plan too restrictive" [9]; Huntr cut its free tailoring to 2 [3]. Career Studio gives value first, so the ask should come at the point of value. Placement is inference; measure it.
- **Measure:** guest-to-account conversion; share of new accounts that open Interview prep or Network within the first session.
- **Effort:** S-M (copy and placement; check that guest work carries into the new account, not verified with my tools).

## Not recommended now
- A match score like Jobscan's: it rewards the keyword stuffing users complain about and weakens D1.
- A browser extension or auto-apply: owner rule (never apply on a person's behalf) and the lag complaints [17].
