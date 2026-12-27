#!/usr/bin/env python3
"""Writes .squadwright/sprints/sprint-04b/ux-report.md from ux-metrics.json (one source of truth), compared with Sprint 04.
Run from the project root after aggregate.py: python3 apps/web/e2e/journeys/report.py"""
import json, subprocess

M = json.load(open(".squadwright/sprints/sprint-04b/ux-metrics.json"))
P = json.load(open(".squadwright/sprints/sprint-04/ux-metrics.json"))
LAST = json.load(open(".squadwright/tmp/old-04b/last-metrics.json"))
RAW = ".squadwright/tmp/ux4b/raw"
KEY = {"1": "new-visitor", "2": "tailor-from-listing", "3": "interview-prep", "4": "my-jobs", "5": "network", "6": "profile-fill-from-resume", "7": "profile-add-experience", "8": "profile-add-project", "9": "email-job", "10": "listing-tailor", "11": "settings-email", "12": "today-to-applied", "13": "today-quick-actions", "14": "send-reply-on", "14b": "send-reply-off", "15": "jobs-row-status-delete", "16": "return-prompt", "17": "me-people"}
pj = {j["name"].split(".")[0]: j for j in P["journeys"]}
ps = {s["name"]: s for s in P["screens"]}
d = lambda a, b: "new" if b is None else ("=" if a == b else f"{a - b:+g}")
num = lambda j: j["name"].split(".")[0]
out = ["# UX report: Sprint 04b", "",
       "Generated from `ux-metrics.json` by `apps/web/e2e/journeys/report.py`, compared with Sprint 04. Measured by ux-test-engineer on the uncommitted working tree of branch `tailoring` (Sprint 04b code as built): web 4116 / API 5296, database CareerStudio_E2E_ux4b on the Windows machine through the relay, every secret blanked. Listings, AI, Gmail, the inbox and (for the send flow) the send preview and the sender are stand-ins; jobs, resumes and accounts are real. Desktop 1440x900 and phone 390x844, light and dark. Companion: `shots/` (desktop, phone and `-dark` screenshots).", ""]
out += ["## Journeys vs Sprint 04", "", "| Journey | Clicks | Keys | Scrolls (phone) | Max fields in a step | Time to value (s) | Dead ends | Critical a11y | Clicks, whole journey | vs Sprint 04 (clicks / scrolls / fields / time) |", "|---|---|---|---|---|---|---|---|---|---|"]
for j in M["journeys"]:
    o = pj.get(num(j))
    vs = f"{d(j['clicks'], o['clicks'])} / {d(j['scrolls'], o['scrolls'])} / {d(j['max_fields_in_step'], o['max_fields_in_step'])} / {d(j['time_to_value_s'], o['time_to_value_s'])}" if o else "new in Sprint 04b"
    out.append(f"| {j['name']} | {j['clicks']} | {j['keystrokes']} | {j['scrolls']} | {j['max_fields_in_step']} | {j['time_to_value_s']} | {j['dead_ends']} | {j['a11y_critical']} | {j.get('clicks_whole_journey', '')} | {vs} |")
out += ["", "Time to value working (machine + 2 s per screen + 0.3 s per keystroke + 1 s per click):", ""]
for j in M["journeys"]: out.append(f"- {j['name']}: {j['working']}")
out += ["", "Journeys 13 to 17 (and 14b, the same send journey with sending off) are new in Sprint 04b. Journeys 6 and 7 now run on an account that has saved a profile (see problem 12 in the findings).", ""]
out += ["## Steps per journey (desktop run)", ""]
for k in sorted(KEY, key=lambda x: (int("".join(c for c in x if c.isdigit())), x)):
    r = json.load(open(f"{RAW}/{KEY[k]}.desktop.json"))
    name = next(j["name"] for j in M["journeys"] if num(j) == k)
    out += [f"**{name}**: " + " > ".join(s for s in r["steps"] if not s.startswith("screen:")), ""]
out += ["## Screens vs Sprint 04", "", "| Screen | Primary actions | Words above fold (phone) | Primary above fold (desktop / phone) |", "|---|---|---|---|"]
for s in M["screens"]:
    o = ps.get(s["name"])
    if o: out.append(f"| {s['name']} | {s['primary_actions']} (was {o['primary_actions']}) | {s['words_above_fold']} (was {o['words_above_fold']}) | {s['primary_above_fold_desktop']} / {s['primary_above_fold_mobile']} (was {o['primary_above_fold_desktop']} / {o['primary_above_fold_mobile']}) |")
out += ["", "New or renamed screens this sprint:", "", "| Screen | Primary actions | Words above fold (phone) | Primary above fold (desktop / phone) |", "|---|---|---|---|"]
for s in M["screens"]:
    if s["name"] not in ps: out.append(f"| {s['name']} | {s['primary_actions']} | {s['words_above_fold']} | {s['primary_above_fold_desktop']} / {s['primary_above_fold_mobile']} |")
rows = json.loads(subprocess.check_output(["python3", "apps/web/e2e/journeys/exceptions.py", "--json"]))

# ---- The 22 gate rows of Sprint 04 (backlog Story 5): old value (Sprint 04 metrics) and new value, pass when within the row's budget ----
ROWS = [
 (1, "1. New visitor: jobs for a role, free try, tailored resume", "max_fields_in_step", 7, "4 (visitor)"),
 (2, "5. Account holder: Network, find, save a recruiter, write", "clicks", 8, "4 (People)"),
 (3, "6. Account holder: Profile, Fill from my resume", "clicks", 4, "4"),
 (4, "7. Account holder: Profile, add an experience", "clicks", 5, "4"),
 (5, "10. Account holder: Find jobs, open the listing, Tailor, job page", "clicks", 3, "3 (list and sheet)"),
 (6, "Jobs found (preview)", "words_above_fold", 126, "3, 4"),
 (7, "Listing opened (preview)", "fold", None, "4 (visitor)"),
 (8, "Tailor form (pre-filled)", "fold", None, "4 (visitor)"),
 (9, "Tailoring review", "fold", None, "4 (visitor)"),
 (10, "Tailored resume made", "words_above_fold", 142, "4 (visitor)"),
 (11, "Find jobs results (listing card with its buttons)", "words_above_fold", 120, "3 (sheet)"),
 (12, "Find jobs results (listing card with its buttons)", "fold", None, "3 (sheet)"),
 (13, "Find jobs results", "words_above_fold", 120, "3 (sheet)"),
 (14, "Find jobs results", "fold", None, "3 (sheet)"),
 (15, "My jobs with the Tailor panel open (observed, not counted)", "fold", None, "3 (one list; panel gone)"),
 (16, "Note tab", "words_above_fold", 120, "3 (tab copy)"),
 (17, "Recruiter results", "words_above_fold", 120, "4 (People)"),
 (18, "Message written", "fold", None, "4 (People)"),
 (19, "Profile (view)", "fold", None, "4 (Me in full)"),
 (20, "Job page, Reply view (reply, draft, resume to download)", "fold", None, "2 with 3"),
 (21, "Listing page", "words_above_fold", 120, "3"),
 (22, "Settings > Email: Automatic & morning email", "words_above_fold", 157, "4 (Email words cut)"),
]
def val(d, name, metric):
    x = next((x for x in d["journeys"] + d["screens"] if x["name"] == name), None)
    if x is None: return None
    if metric == "fold": return f"{'yes' if x['primary_above_fold_desktop'] else 'NO'} / {'yes' if x['primary_above_fold_mobile'] else 'NO'}"
    return x[metric]
out += ["", "## The 22 gate rows from Sprint 04", "", "Pass means the row is within the budget it was over in the Sprint 04 gate (for the fold rows: the main action is fully inside the first screen on desktop and on the phone). Fold rows cannot be excepted.", "", "| # | Row | Metric | Budget | Sprint 04 | Last run | Now | Result | Story |", "|---|---|---|---|---|---|---|---|---|"]
npass = 0
for n, name, metric, budget, story in ROWS:
    new, old = val(M, name, metric), val(P, name, metric)
    ok = (new == "yes / yes") if metric == "fold" else (new is not None and new <= budget)
    npass += ok
    out.append(f"| {n} | {name} | {'main action above fold (desktop / phone)' if metric == 'fold' else metric} | {'both' if metric == 'fold' else budget} | {old} | {val(LAST, name, metric)} | {new} | {'PASS' if ok else 'MISS'} | {story} |")
out += ["", f"**{npass} of 22 rows pass; {22 - npass} miss.** Fold rows (the nine that cannot be excepted): " + ", ".join(f"{n} {'PASS' if (val(M, name, m) == 'yes / yes') else 'MISS'}" for n, name, m, b, s in ROWS if m == 'fold'), ""]
FOCUS = ["Listing opened", "Listing page", "Tailor form", "Tailoring review", "Tailored resume made", "Job page with the proposed", "Job page, tailored resume made", "Reply tab", "Job page, Reply view", "Recruiters tab", "Job page: Interview prep tab", "Find jobs results"]
import glob
out += ["", "## Focus rows, per journey and viewport (light theme)", "", "Main action above the fold means fully inside the first screen and not covered by anything (the phone's bottom bar counts).", "", "| Screen | Journey | Viewport | Filled buttons | Main action above fold | Words above fold | Main action |", "|---|---|---|---|---|---|---|"]
for f in sorted(glob.glob(RAW + "/*.json")):
    r = json.load(open(f))
    for sc in r["screens"]:
        if any(sc["name"].startswith(w) for w in FOCUS):
            out.append(f"| {sc['name']} | {r['journey']} | {r['viewport']} | {sc['primary_actions']} | {sc['primary_action_above_fold']} | {sc['words_above_fold']} | {sc.get('main_action', '')[:40]} |")
dark = sorted(glob.glob(RAW + "-dark/*.json"))
bad = [(json.load(open(f))["journey"], json.load(open(f))["viewport"]) for f in dark if json.load(open(f))["failed_at"] or json.load(open(f))["a11y_critical"] or json.load(open(f))["a11y_serious"]]
out += ["", f"Dark theme: {len(dark)} journey runs (all journeys, desktop and phone); journeys with a failed step or a critical or serious axe violation: {len(bad)}.", ""]
out += ["", "## Exception rows (all now expiring Sprint 05)", "", "A row passes when this run's value is within the budget (`ux-budgets.json`), so its exception can be dropped. Rows marked not measured are screens that no longer exist or come from the attention analyst's screens, which my journeys do not reach.", "", "| Row | Metric | Exception max | Sprint 02 | Sprint 03 | Budget | Result |", "|---|---|---|---|---|---|---|"]
npass = 0
for n, m, mx, ov, v, b, res in rows:
    if v is None and n.startswith("Tailor form (pre-filled from a listing"): res = "PASS (screen gone)"
    if res.startswith("PASS"): npass += 1
    out.append(f"| {n} | {m} | {mx} | {ov if ov is not None else '-'} | {v if v is not None else '-'} | {b} | {res} |")
out += ["", f"**{npass} of {len(rows)} exception rows now pass the budget.**", ""]
gate = open(".squadwright/sprints/sprint-04b/ux-gate-preview.txt").read().splitlines()
out += ["## Gate preview (budgets with the standing exceptions applied)", "", "`ux-gate-preview.txt`: " + gate[0], "", "Over budget after exceptions:", ""] + [g.replace("  OVER     ", "- ") for g in gate if g.startswith("  OVER")] + [""]
out += open("apps/web/e2e/journeys/report-findings.md").read().splitlines()
open(".squadwright/sprints/sprint-04b/ux-report.md", "w").write("\n".join(out) + "\n")
print("wrote ux-report.md", npass, len(rows))
