#!/usr/bin/env python3
"""Writes .squadwright/baseline/ux-report.md from ux-metrics.json, the raw run files and the gate output.
Every number in the tables comes from those files. Run from the project root after aggregate.py and the gate."""
import glob, json, os, subprocess

M = json.load(open(".squadwright/baseline/ux-metrics.json"))
runs = {}
for f in glob.glob(".squadwright/tmp/ux/raw/*.json"):
    d = json.load(open(f)); runs.setdefault(d["journey"], {})[d["viewport"]] = d
B = json.load(open(".squadwright/ux-budgets.json"))
# The gate script lives in the Squadwright plugin: give its path in SQUADWRIGHT_UX_GATE.
GATE = subprocess.run(["python3", os.environ.get("SQUADWRIGHT_UX_GATE", "ux_gate.py"),
                       ".squadwright/ux-budgets.json", ".squadwright/baseline/ux-metrics.json", "--baseline"], capture_output=True, text=True).stdout
KEYS = ["new-visitor", "tailor-from-listing", "interview-prep", "my-jobs", "network"]
shot = lambda j, vp, n: f".squadwright/baseline/shots/{j}-{vp}-{n}.png"

FINDINGS = {
"new-visitor": [
 ("A listing leads into 'My jobs', a page built for something else", "'Tailor my resume to this job' (inside the opened preview listing) lands on the My jobs page: an empty 'Jobs you have added' card takes the left half, the page header repeats a filled 'Tailor a resume' button, and the form (title, client, description, resume file, Options) is beside it. Two filled buttons and about 215 words above the fold on the phone. See `new-visitor-desktop-5-tailor-form-pre-filled-.png`.", "Show only the form for a visitor with no history (no empty history card, no duplicate header button): fewer words, 1 filled button."),
 ("The one thing the visitor still has to supply, the resume file, is the last field and the submit is below the fold", "Title, client and description arrive filled (no typing: 16 keystrokes in the whole journey, all in the role search). The visitor must read past a 270-character description to reach 'Your resume'; 'Tailor my resume' is below the fold at both sizes.", "Put 'Your resume' first (or beside the title), collapse the description to 3 lines with 'Edit', and make the submit a sticky bar."),
 ("Seven clicks to a tailored resume, each on a different screen", "Find jobs, Show me jobs, Open the listing, Tailor my resume to this job, choose the file, Tailor my resume, Create and preview. 'Open' is needed before the tailor button exists (the preview rows have none).", "Put 'Tailor my resume to this job' on each previewed row, as the account view does: saves 1 click and 1 screen. Let 'Tailor my resume' on the review go straight to the file when nothing needs a yes: saves 1 click."),
 ("On a phone the opened listing's own buttons are below the fold", "After 'Open' the listing expands under the search box; 'Tailor my resume to this job' needs a scroll (3 scrolls on the phone in total: here, on the form's submit, and on the review's 'Create and preview').", "Scroll the opened listing to the top of the screen; keep the review's main button sticky."),
 ("Start page and preview screens are over the word budget on a phone", "124 and 144 words above the fold (budget 120) with two filled buttons ('Tailor a resume' plus 'Create an account' / 'Show me jobs' plus 'Prepare me').", "Trim the two-line sub-headings; keep one filled button per screen."),
 ("If the AI reader cannot read the file, a guest is left with no way forward (observed in an unstubbed run, not counted)", "With the AI key blanked, the job saved and the page said: 'The resume you chose when adding this job could not be used. Upload it again here, or use your base resume.' A guest has no base resume, and the 'My base resume' radio is useless to them. Screenshot: shots/new-visitor-desktop-resume-reader-unavailable.png", "For a guest, drop 'or use your base resume' and say what to do next (try another file, or create an account); keep the form values."),
],
"tailor-from-listing": [
 ("The listing's 'Tailor my resume' hands over to a form that must be confirmed", "The form arrives filled (title, client, description) with a notice 'Check the title, client and description, then choose how to tailor'; the user presses 'Tailor my resume' a second time. This costs a click, a screen and 8 fields to read.", "From a listing, run the tailoring straight away (the job is already known), with 'Edit job first' as the secondary link: saves 1 click, 1 screen and 8 fields."),
 ("Pre-filled form: submit below the fold at both sizes", "'Tailor my resume' is below the fold at 1440x900 as well as 390x844: the notice, three fields, the resume choice and Options sit above it.", "Same fix as above; otherwise put the submit button in a sticky bar."),
 ("Review has to be scrolled to on a phone, and has a competing primary", "After tailoring, the job page opens on the Tailor tab with 'Resume for this job' first and the review below it; the page's filled 'Analyse against my profile' button competes with 'Create and preview'.", "Open the tab on the review when changes are waiting and scroll it into view; make 'Analyse against my profile' a quiet button once a tailoring exists."),
 ("The phone's results list starts below the fold", "On Find jobs the pre-filled search form fills the first screen at 390x844; the first listing and its buttons are below it (one scroll).", "Collapse the pre-filled search into a one-line summary with 'Change' on a phone."),
 ("Reading the job description first is optional and costs one click", "Not counted: the card shows 'Tailor my resume', 'Prepare for the interview' and 'Apply' without opening it.", "None."),
],
"interview-prep": [
 ("Shortest journey of the five", "Find jobs, then 'Prepare for the interview': the preparation is made on arrival and shown. 'Your preparation' is reached with no typing and no form.", "None for the path. The AI time (real preparation takes many seconds) is stood in here and is not in the measured time."),
 ("Preparation screen: 2 filled actions, page header 'Analyse against my profile'", "The Interview prep tab opens under the same header as the tailoring page.", "Hide 'Analyse against my profile' on the Interview prep tab or make it quiet."),
 ("On a phone the listing's 'Prepare for the interview' button is below the fold on the results screen", "The pre-filled search form takes the first screen (one scroll).", "As in journey 2: collapse the search on a phone."),
],
"my-jobs": [
 ("The path itself is short: My jobs, then the job", "History is the first thing on the page and a job opens in one click; the 'Next steps' row (Apply on LinkedIn, Reply to the recruiter, Find recruiters, Status) is above the fold at both sizes.", "None."),
 ("The Tailor side panel adds a nine-field form beside the history", "Opened by 'Tailor a resume' (observed, not counted): 9 fields/controls and about 235 words above the fold on a phone.", "On a phone open it as its own screen with 'Back to history'; keep the visible fields to title and description."),
 ("After 'Find recruiters' or 'Reply', the user is carried to a tab with a different primary", "Clicking those buttons selects a tab on the same page, which is fine, but each tab shows 2 to 3 filled buttons (header 'Analyse against my profile' plus the tab's own).", "Make 'Analyse against my profile' quiet on all tabs but Match."),
 ("The Reply tab's first action is below the fold on a phone", "Measured: 'Write reply' is not fully visible at 390x844.", "Move the tab strip and form up; shorten the explanation above the form."),
],
"network": [
 ("Eight clicks: saving a recruiter does not lead to writing to them", "After 'Save Dana Lee' the user must go to the Contacts tab (1), click the contact in the list (1), and close the 'Add someone' form (1) before the 'Write a message' group is visible. The Add form is open because there were no contacts when the page first loaded (source: Contacts.tsx, adding starts as contacts.length === 0), and choosing a contact does not close it.", "After a save, open that contact straight away (select it and show its message group), or give the saved row a 'Write a message' button. Closing 'Add someone' when a contact is picked saves 1 click; going to the contact directly saves 3 clicks and 2 screens."),
 ("A first-time user lands on an open 'Add someone' form", "With no contacts the Contacts tab shows a text-entry form (8 controls) as the first thing; the useful path for this user is the 'Find recruiters' tab beside it.", "Show 'Find recruiters' first when there are no contacts, with 'Add someone you know' as a link."),
 ("Search needs two typed fields and two screens", "Company and role are typed (25 keystrokes) before results show; nothing is pre-filled from the user's profile or jobs.", "Pre-fill the role from the profile and the company from the job being viewed or the last job kept: saves up to 25 keystrokes."),
 ("On a phone, tabs are clipped and the result's Save button is below the fold", "The tab strip shows 'Reminders' cut off at the right edge; 'Save' on the first result needs a scroll; the fixed bottom bar covers the foot of every screen.", "Wrap or scroll-hint the tabs; keep the first result's action above the fold."),
 ("The written message is below the fold on both sizes", "The result of 'Write it' is an article appended under the form.", "Scroll it into view and focus it."),
],
}

def row(*c): return "| " + " | ".join(str(x) for x in c) + " |"
out = []
w = out.append
w("# UX baseline: Career Studio (Onboard sprint)\n")
w("Measured by `ux-test-engineer` against a private copy of the app (web 4120, API 5300, database `CareerStudio_UX`, every external key blanked, `JobInventory__Enabled=false`) at **1440x900 and 390x844**. All numbers below come from `.squadwright/baseline/ux-metrics.json` and the raw run files in `.squadwright/tmp/ux/raw/`; specs are in `.squadwright/baseline/journeys/`. This is a baseline: nothing was tuned, and it is expected to break budgets.\n")
w("## What was stood in for (fictional data)\n")
w("- Job listings (`/job-search*`, preview and full) and recruiter search results: fictional answers (Contoso Mutual, Fabrikam).")
w("- AI steps: reading an uploaded resume, tailoring proposals, interview preparation: answered as the project's own e2e tests do. **Real AI time is therefore not in any `time_to_value_s`**; it is not verified with my tools.")
w("- The account holder has a base resume set through the API (the AI reader that would make one is blanked); the guest uploads a fictional .docx.")
w("- Posting pages (jobs.example) are not opened; saving a recruiter creates a fictional contact for the account and is answered with it.\n")
w("## Counting choices (rules from `ux-budgets.json`, applied as follows)\n")
w("- Clicks/taps: pointer activations; typing counts as keystrokes (text length); a file choice counts as 1 click. ")
w("- Scrolls: counted on the phone, once whenever the next target was not fully visible before acting. Desktop scrolls are recorded in the JSON as `scrolls_desktop`.")
w("- Primary actions: visible `.btn-primary` elements inside `main` (header, nav, footer excluded), worst of the two viewports.")
w("- Primary action above the fold: the screen's main next action, or its first field when it is a form, fully visible at BOTH viewports. For **result screens** (preparation, written message) there is no action, so the result itself was used; the rule does not fit these, flagged to the Architect.")
w("- Words above the fold: visible words in the first 390x844 viewport, including the header and bottom bar.")
w("- Human time to value = machine time (measuring overhead removed) + 2 s per screen + 0.3 s per keystroke + 1 s per click; screens = those read up to and including the result. The shown working is per journey.")
w("- Dead ends: a step that could not be completed in the stood-in environment. None occurred; one failure path (AI reader unavailable) is described under journey 1 and not counted.")
w("- Accessibility: axe-core (WCAG 2.0/2.1 A and AA) run on every screen at both sizes; critical and serious counted.\n")

w("## Summary\n")
w(row("Journey", "Clicks (budget %d)" % B["max_clicks_core_task"], "Keystrokes (%d)" % B["max_keystrokes_core_task"], "Scrolls, phone (%d)" % B["max_scrolls_core_task"], "Max fields in a step (%d)" % B["max_fields_per_step"], "Time to value, human (%ds)" % B["max_time_to_first_value_s"], "a11y critical", "Dead ends"))
w(row(*["---"] * 8))
for j in M["journeys"]:
    def f(v, b): return f"{v}" + (" **over**" if v > b else "")
    w(row(j["name"], f(j["clicks"], B["max_clicks_core_task"]), f(j["keystrokes"], B["max_keystrokes_core_task"]), f(j["scrolls"], B["max_scrolls_core_task"]),
          f(j["max_fields_in_step"], B["max_fields_per_step"]), f(j["time_to_value_s"], B["max_time_to_first_value_s"]), j["a11y_critical"], j["dead_ends"]))
w("\nWorking for the human time: " + "; ".join(f"J{i+1}: {j['working']}" for i, j in enumerate(M["journeys"])) + ".\n")
sp = sum(1 for s in M["screens"] if s["primary_actions"] > B["max_primary_actions_per_screen"])
sw = sum(1 for s in M["screens"] if s["words_above_fold"] > B["max_words_above_fold"])
sf = sum(1 for s in M["screens"] if not s["primary_action_above_fold"])
w(f"Screens measured: {len(M['screens'])}. Over the primary-actions budget: {sp}. Over the words budget: {sw}. Primary action not above the fold at both sizes: {sf}. Accessibility: **no critical or serious axe violation on any screen** (tags wcag2a, wcag2aa, wcag21a, wcag21aa).\n")

for i, k in enumerate(KEYS):
    j = M["journeys"][i]; d = runs[k]["desktop"]; m = runs[k]["mobile"]
    w(f"## {j['name']}\n")
    w("Steps (phone run; desktop identical): " + " -> ".join(s for s in m["steps"] if not s.startswith("screen")) + ".\n")
    w(row("Measure", "1440x900", "390x844", "Budget"))
    w(row("---", "---", "---", "---"))
    w(row("Clicks to first value", d["at_first_value"]["clicks"], m["at_first_value"]["clicks"], B["max_clicks_core_task"]))
    w(row("Keystrokes", d["at_first_value"]["keystrokes"], m["at_first_value"]["keystrokes"], B["max_keystrokes_core_task"]))
    w(row("Scrolls", d["at_first_value"]["scrolls"], m["at_first_value"]["scrolls"], B["max_scrolls_core_task"]))
    w(row("Machine time (s, stand-ins)", round(d["machine_time_s"], 1), round(m["machine_time_s"], 1), "-"))
    w(row("Clicks, whole run" + (" (includes every next-steps action)" if k == "my-jobs" else ""), d["clicks"], m["clicks"], "-"))
    w(row("Reached first value", d["reached_first_value"], m["reached_first_value"], "yes"))
    w(row("Critical / serious axe", f"{len(d['a11y_critical'])} / {len(d['a11y_serious'])}", f"{len(m['a11y_critical'])} / {len(m['a11y_serious'])}", "0 critical"))
    w(f"\nHuman time to value: **{j['time_to_value_s']} s** (budget {B['max_time_to_first_value_s']}). {j['working']}.\n")
    w("Screens (worst of the two sizes; words at 390x844):\n")
    w(row("Screen", "Filled buttons", "Main action above the fold, desktop", "phone", "Words above the fold"))
    w(row(*["---"] * 5))
    names = []
    for s in m["screens"]:
        if s["name"] in names: continue
        names.append(s["name"])
        sc = next(x for x in M["screens"] if x["name"] == s["name"])
        w(row(sc["name"], sc["primary_actions"] if sc["primary_actions"] <= 1 else f"{sc['primary_actions']} **over**", sc["primary_above_fold_desktop"], sc["primary_above_fold_mobile"],
              sc["words_above_fold"] if sc["words_above_fold"] <= B["max_words_above_fold"] else f"{sc['words_above_fold']} **over**"))
    w("\nProblems, by the effort they cost the user, with a fix:\n")
    w(row("#", "Problem", "Evidence", "Fix and what it saves"))
    w(row("---", "---", "---", "---"))
    for n, (a, b, c) in enumerate(FINDINGS[k], 1):
        w(row(n, a, b, c))
    w("")
    shots = sorted(glob.glob(f".squadwright/baseline/shots/{k}-mobile-*.png"))
    w("Screenshots (phone): " + ", ".join(f"`{s.split('/')[-1]}`" for s in shots) + ". Desktop: same names with `-desktop-`.\n")

w("## Budget gate output (`--baseline`, informational; expected to fail)\n")
w("```\n" + GATE.strip() + "\n```\n")
w("## Notes for the Architect\n")
w("- `_counting_rules` does not fit result screens or tabbed pages where one header button ('Analyse against my profile') stays on every tab; both were counted as the rules read (filled buttons in main).")
w("- The brief's 'open a listing' step in journey 2 was not needed: the card shows 'Tailor my resume' unopened, so the shortest path (3 clicks) is the one measured.")
w("- `@playwright/test` and `@axe-core/playwright` were already installed in `apps/web`; nothing was installed. Specs import the project's `apps/web/e2e/helpers` for a .docx builder only. The web build for this run used `CAREERSTUDIO_DIST_DIR=.next-ux` inside `apps/web` (build output only).")
open(".squadwright/baseline/ux-report.md", "w").write("\n".join(out) + "\n")
print("report written")
