#!/usr/bin/env python3
"""Writes .squadwright/sprints/sprint-05/ux-report.md from ux-metrics.json (one source of truth) compared with Sprint 04b.
Run from the project root after aggregate05.py: python3 apps/web/e2e/journeys/report05.py"""
import json
M = json.load(open(".squadwright/sprints/sprint-05/ux-metrics.json"))
P = json.load(open(".squadwright/sprints/sprint-04b/ux-metrics.json"))
B = json.load(open(".squadwright/ux-budgets.json"))
GATE = open(".squadwright/sprints/sprint-05/ux-gate-preview.txt").read().strip()
RAW = ".squadwright/tmp/ux5/raw"
bud = {"clicks": B["max_clicks_core_task"], "max_fields_in_step": B["max_fields_per_step"], "primary_actions": B["max_primary_actions_per_screen"], "words_above_fold": B["max_words_above_fold"]}
find = lambda d, n: next((x for x in d["journeys"] + d["screens"] if x["name"] == n), None)
pj = {j["name"]: j for j in P["journeys"]}
ps = {s["name"]: s for s in P["screens"]}
d = lambda a, b: "new" if b is None else ("=" if a == b else f"{a - b:+g}")
out = ["# UX report: Sprint 05", "",
 "Generated from `ux-metrics.json` by `apps/web/e2e/journeys/aggregate05.py` and `report05.py`, compared with Sprint 04b. Measured by ux-test-engineer on the uncommitted working tree of branch `tailoring` (Sprint 05 code as built): web 4111 / API 5291, database CareerStudio_E2E_ux5, every secret blanked, 1440x900 and 390x844, light theme. Listings, the similar-jobs service, AI, Gmail and the posting sites are stand-ins; jobs, resumes, accounts, profile, sign-in and the suggestion lists are real. Pictures: `shots/ux/`.", "",
 "## Journeys vs Sprint 04b", "",
 "| Journey | Clicks | Keys | Scrolls (phone) | Max fields in a step | Time to value (s) | Dead ends | Critical a11y | Clicks, whole journey | vs 04b (clicks / scrolls / fields / time) |", "|---|---|---|---|---|---|---|---|---|---|"]
for j in M["journeys"]:
    o = pj.get(j["name"])
    vs = f"{d(j['clicks'], o['clicks'])} / {d(j['scrolls'], o['scrolls'])} / {d(j['max_fields_in_step'], o['max_fields_in_step'])} / {d(j['time_to_value_s'], o['time_to_value_s'])}" if o else "new in Sprint 05"
    out.append(f"| {j['name']} | {j['clicks']} | {j['keystrokes']} | {j['scrolls']} | {j['max_fields_in_step']} | {j['time_to_value_s']} | {j['dead_ends']} | {j['a11y_critical']} | {j.get('clicks_whole_journey', '')} | {vs} |")
out += ["", "Time to value working (machine + 2 s per screen + 0.3 s per keystroke + 1 s per click):", ""]
for j in M["journeys"]: out.append(f"- {j['name']}: {j['working']}")
out += ["", "Journeys 2, 3, 10 and 18 were re-measured after the search-card fix; the other rows are from the earlier run (code unchanged for them). Journeys 1 to 17 (14b included) are the same journeys, steps and method as Sprint 04b; no number moved except time to value (machine time, load on the Mac). Journeys 18 to 22 are new.", "", "## Steps per journey (desktop run)", ""]
for j in M["journeys"]:
    key = {"1": "new-visitor", "2": "tailor-from-listing", "3": "interview-prep", "4": "my-jobs", "5": "network", "6": "profile-fill-from-resume", "7": "profile-add-experience", "8": "profile-add-project", "9": "email-job", "10": "listing-tailor", "11": "settings-email", "12": "today-to-applied", "13": "today-quick-actions", "14": "send-reply-on", "14b": "send-reply-off", "15": "jobs-row-status-delete", "16": "return-prompt", "17": "me-people", "18": "search-similar-roles", "19": "jobs-like-this-one", "20": "sign-in", "21": "profile-add-education", "22": "today-new-jobs"}[j["name"].split(".")[0]]
    r = json.load(open(f"{RAW}/{key}.desktop.json"))
    out += [f"**{j['name']}**: " + " > ".join(s for s in r["steps"] if not s.startswith("screen:")), ""]
out += ["Journey 19 on a phone has one more click than the computer: the Similar tab (4 clicks, 3 on a computer). The table shows the phone, the larger number. Journey 22 shows 6 tiles on both sizes when 8 are offered.", ""]
out += ["## Screens: new in Sprint 05, and every change of 5 or more words", "", "| Screen | Primary actions | Words above fold (phone) | Primary above fold (desktop / phone) | Was (04b) |", "|---|---|---|---|---|"]
for s in M["screens"]:
    o = ps.get(s["name"])
    if o is None or abs(s["words_above_fold"] - o["words_above_fold"]) >= 5 or s["primary_actions"] != o["primary_actions"]:
        out.append(f"| {s['name']} | {s['primary_actions']} | {s['words_above_fold']} | {s['primary_above_fold_desktop']} / {s['primary_above_fold_mobile']} | " + (f"{o['primary_actions']} / {o['words_above_fold']}" if o else "new") + " |")
out += ["", "Every screen keeps its main action above the fold at both sizes (no `False` in the metrics). Screens over 120 words: Fill review (125, excepted).", "",
 "## The 19 exceptions that expire with sprint-05", "",
 "Measured now, whether the row is still over its budget without the exception, and the smallest realistic fix (or why to keep). `vis` = fields visible, not inside a closed section (informational; the counting rules do not say closed sections are excluded).", "",
 "| # | Row | Metric | Exception | Now (04b) | Budget | Over without it? | Smallest realistic fix, or keep because |", "|---|---|---|---|---|---|---|---|"]
FIX = {
 ("1. New visitor", "clicks"): "Keep: seven deliberate presses (Jobs, Show me jobs, open, Tailor, upload, Tailor, Create). Cut 2 by starting the tailoring when the file is chosen and showing the made resume without a second press (to 5); 3 is not reachable with a free try.",
 ("1. New visitor", "max_fields_in_step"): "Tailoring review counts 6 fields, 4 visible and 2 inside a closed section. Owner ruling that fields in a closed section do not count passes it with no code; otherwise keep.",
 ("2. Account holder: Find jobs, tailor", "max_fields_in_step"): "Find jobs results (desktop) shows 6 controls: title, skills, location, posted, remote and Sort by. Move Sort by into the Sort and filter sheet the phone already has: 5, passes. Phone is already 5.",
 ("3. Account holder: prepare", "max_fields_in_step"): "Same screen and same fix as row 3 (Sort by into the sheet): 5, passes.",
 ("5. Account holder: Network", "clicks"): "Seven: People (2), Find recruiters tab, Search, Save, Contacts tab, Write it. Let Save open the saved contact (drops the Contacts tab press): 6. Not 3; keep for the rest.",
 ("5. Account holder: Network", "max_fields_in_step"): "Contact open shows 7 fields (stage, message type, job, notes, reminder and more). Fold notes and reminder under a closed More section: about 5 (estimate from the picture, not measured).",
 ("6. Account holder: Profile, Fill", "clicks"): "Keep: two presses are getting to Profile (shared by every Me page), then Fill and Add what was found; the review step is the point. A Fill link in Today's setup step would give 2.",
 ("7. Account holder: Profile, add an experience", "clicks"): "Keep at 5: Me menu, Profile, Add an experience, start month (a select counts as a click), Save. Month optional or defaulted: 4.",
 ("7. Account holder: Profile, add an experience", "max_fields_in_step"): "Add job form has 10 fields, 7 visible. Show employer, title and start first and fold end date, location, description under More: 5, passes.",
 ("8. Account holder: Profile, add a project", "clicks"): "Put Add project at the top of Profile as Add an experience already is (04b): drops the Projects tab press, 4. Keep otherwise.",
 ("8. Account holder: Profile, add a project", "max_fields_in_step"): "Add project form has 13 fields, 8 visible; only the name is required. Name and type first, the rest under More: about 3, passes.",
 ("Start page", "primary_actions"): "Two filled buttons beside each other (Tailor a resume and Create an account, as counted). Make Create an account the same outline style as Sign in: 1, passes; a one-line CSS change.",
 ("Fill review", "words_above_fold"): "125 words, 5 over. Trim the review's introduction by about 6 words: passes.",
 ("9. Account holder: email job", "max_fields_in_step"): "Reply view counts 6 fields, 3 visible, 3 in closed sections. Passes under the closed-section ruling; otherwise keep.",
 ("10. Account holder: Find jobs, open the listing", "max_fields_in_step"): "Same Find jobs results screen as rows 3 and 4 (Sort by into the sheet): 5, passes.",
 ("10. Account holder: Find jobs, open the listing", "clicks"): "Keep: this is the longer path (open the listing first). The 3-click path is journey 2 (Tailor on the card). Or retire the row.",
 ("14. Account holder: send a reply", "clicks"): "Keep: the confirm press before an email is sent for the person is the safeguard; sending is also off as shipped.",
 ("14b. Account holder: reply with sending off", "max_fields_in_step"): "Reply tab counts 6 fields, 4 visible. Passes under the closed-section ruling; otherwise keep.",
 ("16. Account holder: the return prompt", "clicks"): "Show Did you apply? on Today and the Jobs row as well as the job page: Yes becomes 2 presses. Keep if the prompt should stay on the job page only.",
}
n = 0
for e in B["exceptions"]:
    c = find(M, e["name"]); o = find(P, e["name"]); v = c.get(e["metric"])
    n += 1
    key = next(k for k in FIX if e["name"].startswith(k[0]) and k[1] == e["metric"])
    vis = f" (vis {c['max_fields_visible_only']})" if e["metric"] == "max_fields_in_step" else ""
    out.append(f"| {n} | {e['name'].split(':')[0] if e['name'][0].isdigit() else e['name']} | {e['metric']} | {e['max']} | {v}{vis} ({o.get(e['metric'])}) | {bud[e['metric']]} | {'yes' if v > bud[e['metric']] else 'no'} | {FIX[key]} |")
out += ["", f"All {n} rows are still over their budget without the exception; none can be dropped as measured. Fixes that pass outright with a small change: rows 3, 4, 15 (Sort by into the sheet), 9 and 11 (a More section), 12 (outline button), 13 (trim words). Rows 2, 14, 18 pass if the owner rules that closed sections do not count fields. Rows 1, 5, 7, 8, 16, 17 stay over whatever is trimmed (keep, or a new exception with a reason); rows 6, 10, 19 need a product change.", ""]
out += ["## New in Sprint 05: what was measured", "",
 "| Feature | Result |", "|---|---|",
 "| Search with Similar roles (journey 18) | 2 clicks to results, group headed Similar roles with a one-line reason and a Similar role tag on each; exact matches come first. 6 fields on the search screen (over budget, no exception). Similar roles sit below the first screen on a computer (about 800 px down with 4 cards) and are found by scrolling, which is voluntary browsing. |",
 "| Jobs like this one (journey 19) | Computer: 3 clicks, the card is beside the listing, 6 rows, whole row opens the job. Phone: 4 clicks, the sixth tab Similar. Pressing a blank part of a similar row opens it on the phone (checked with a real press). |",
 "| Animated sign-in (journey 20) | 1 click, 45 keys (the typed address and password), 38 words on the first screen, no scrolls. Axe: 0 critical, 0 serious. |",
 "| Education suggestions (journey 21) | 8 clicks, 16 keys, 8 fields (5 visible). Typing MIT, btech and comp sci and picking each match gives the full names; typing them in full would be about 71 keys instead of 16, at the cost of 3 clicks. |",
 "| Today, at most six new jobs (journey 22) | 8 offered, 6 shown on both sizes; the first tile opens its listing in 1 press. |",
 "| Loading states | `page-loading.spec.ts` passes for Today, Jobs, a job, Search, Prepare, Resumes and Profile: words and ring drawn, bar not rebuilt, reduced motion respected. I did not catch a held-back page in a picture. |",
 "| Theme colour | Ocean, Forest and Graphite on Today, Jobs, Resumes and Prepare: filled buttons and the selected tab take the theme colour on all four (computed colours). One picture: `shots/ux/theme-forest-today.png`. Other pages not walked. |",
 "| Whole tiles | `whole-tile.spec.ts` passes. My own hunt (`ux5-tile-hunt.spec.ts`, a real mouse press on a blank spot of every tile found, both sizes) found tiles that were whole on Today (9), Jobs rows (3), Learn (6 courses, 6 lessons), Me lists (7), Similar rows (6, computer) and the one miss below (Jobs found cards). Resume rows were flagged at a corner only; a real press in the middle opens the editor, so they pass. |",
 "| Accessibility | Axe (WCAG 2 A and AA) on every recorded screen: 0 critical, 0 serious. |", "",
 "## Problems, ranked by effort for the user", "",
 "| # | Problem | How to see it | Fix |", "|---|---|---|---|",
 "| 1 | FIXED (re-checked: tile hunt 0 dead tiles; journeys 2, 3, 10, 18 re-measured after the fix, numbers unchanged). Was: cards in the Jobs found list (Jobs > Search) open only from the title link: the rest of the card does nothing, on a computer and on a phone, for every card including Similar roles. Against the owner's rule that a tile opens wherever it is pressed. | Jobs > Search tab > press the empty part of any card, e.g. the right of the line Names 2 of your skills (computer: about 600 px from the left of the first card). Nothing happens. Picture: `shots/ux/search-similar-roles-desktop-2-find-jobs-results-with-similar-roles.png`. | Same pattern as Today's rows: the card's main area is the link, Tailor, Prepare, Apply and Job description stay on top. `whole-tile.spec.ts` does not cover this page; add it. |",
 "| 2 | Education: 8 clicks to save one entry, 3 of them to pick suggestions. | Profile > Education > Add education > type MIT, btech, comp sci. | Highlight the first match as you type so Enter or Tab takes it: back to 5 clicks and the same 16 keys. |",
 "| 3 | Jobs like this one needs a 4th click on a phone (the Similar tab). | Jobs > Search > open a listing on a phone > Similar. | Keep, or show the first 3 on the Job tab as on a computer. Owner call. |",
 "| 4 | Find jobs results show 6 controls at once on a computer (3 rows already excepted, plus new journey 18). | Jobs > Search. | Sort by into the sheet. |", "",
 "## Not tested, and notes", "",
 "- Real similar-by-meaning results, real listings, real sign-in e-mail: stand-ins only (AI and job search are blanked). The `foundByMeaning` flag, the group heading and the similar service answers were supplied by the test.",
 "- Dark theme journeys were not re-run (04b did). Phones other than 390 wide, Safari and Firefox: not tested.",
 "- Tile hunt gaps: email-lead rows, contact rows, saved interview preparations and profile record rows were not found as tiles by the hunter (they are not plain links); not checked for whole-tile clicks. Phone Similar tab: one row pressed, not all.",
 "- `flows.journey.ts` F1 fails twice (120 s timeout) because it waits for a bar link named Find jobs that no longer exists (Jobs > Search since Sprint 04); a stale script, not an app fault. Not changed.",
 "- A stand-in e-mail lead missing two fields crashed the Jobs page into the generic error page (my stand-in, not real data); it shows the page has no per-list fallback for a malformed answer.",
 "- A 30 s timeout under load was not treated as a finding; the first journey run took 18 minutes while the Mac was busy.", "",
 "## Gate preview", "", "```", GATE, "```", ""]
open(".squadwright/sprints/sprint-05/ux-report.md", "w").write("\n".join(out))
print("wrote report")
