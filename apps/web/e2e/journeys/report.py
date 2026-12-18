#!/usr/bin/env python3
"""Writes .squadwright/sprints/sprint-04/ux-report.md from ux-metrics.json (one source of truth), compared with Sprint 03.
Run from the project root after aggregate.py: python3 apps/web/e2e/journeys/report.py"""
import json, subprocess

M = json.load(open(".squadwright/sprints/sprint-04/ux-metrics.json"))
P = json.load(open(".squadwright/sprints/sprint-03/ux-metrics.json"))
RAW = ".squadwright/tmp/ux4/raw"
KEY = {"1": "new-visitor", "2": "tailor-from-listing", "3": "interview-prep", "4": "my-jobs", "5": "network", "6": "profile-fill-from-resume", "7": "profile-add-experience", "8": "profile-add-project", "9": "email-job", "10": "listing-tailor", "11": "settings-email", "12": "today-to-applied"}
pj = {j["name"].split(".")[0]: j for j in P["journeys"]}
ps = {s["name"]: s for s in P["screens"]}
d = lambda a, b: "new" if b is None else ("=" if a == b else f"{a - b:+g}")
num = lambda j: j["name"].split(".")[0]
out = ["# UX report: Sprint 04", "",
       "Generated from `ux-metrics.json` by `apps/web/e2e/journeys/report.py`, compared with Sprint 03. Measured by ux-test-engineer on the working tree (Sprint 04 code as built, review fixes included): web 4116 / API 5296, every secret blanked, database on the Windows machine through the relay (about 30 ms a query). Listings, AI, Gmail and the inbox are stand-ins; jobs and resumes are real. Desktop 1440x900 and phone 390x844. Companion: `shots/` (desktop, phone and `-dark` screenshots).", ""]
out += ["## Journeys vs Sprint 03", "", "| Journey | Clicks | Keys | Scrolls (phone) | Max fields in a step | Time to value (s) | Dead ends | Critical a11y | Clicks, whole journey | vs Sprint 03 (clicks / scrolls / fields / time) |", "|---|---|---|---|---|---|---|---|---|---|"]
for j in M["journeys"]:
    o = pj.get(num(j))
    vs = f"{d(j['clicks'], o['clicks'])} / {d(j['scrolls'], o['scrolls'])} / {d(j['max_fields_in_step'], o['max_fields_in_step'])} / {d(j['time_to_value_s'], o['time_to_value_s'])}" if o else "new in Sprint 03"
    out.append(f"| {j['name']} | {j['clicks']} | {j['keystrokes']} | {j['scrolls']} | {j['max_fields_in_step']} | {j['time_to_value_s']} | {j['dead_ends']} | {j['a11y_critical']} | {j.get('clicks_whole_journey', '')} | {vs} |")
out += ["", "Time to value working (machine + 2 s per screen + 0.3 s per keystroke + 1 s per click):", ""]
for j in M["journeys"]: out.append(f"- {j['name']}: {j['working']}")
out += ["", "Journeys 2 and 4 were re-recorded for the new flows under the same names and ids; 9 and 10 are new. Journey 2 now stops at the proposed changes (first value, as in the baseline) and counts Create and preview in the whole journey.", ""]
out += ["## Steps per journey (desktop run)", ""]
for k in sorted(KEY, key=int):
    r = json.load(open(f"{RAW}/{KEY[k]}.desktop.json"))
    name = next(j["name"] for j in M["journeys"] if num(j) == k)
    out += [f"**{name}**: " + " > ".join(s for s in r["steps"] if not s.startswith("screen:")), ""]
out += ["## Screens vs Sprint 03", "", "| Screen | Primary actions | Words above fold (phone) | Primary above fold (desktop / phone) |", "|---|---|---|---|"]
for s in M["screens"]:
    o = ps.get(s["name"])
    if o: out.append(f"| {s['name']} | {s['primary_actions']} (was {o['primary_actions']}) | {s['words_above_fold']} (was {o['words_above_fold']}) | {s['primary_above_fold_desktop']} / {s['primary_above_fold_mobile']} (was {o['primary_above_fold_desktop']} / {o['primary_above_fold_mobile']}) |")
out += ["", "New or renamed screens this sprint:", "", "| Screen | Primary actions | Words above fold (phone) | Primary above fold (desktop / phone) |", "|---|---|---|---|"]
for s in M["screens"]:
    if s["name"] not in ps: out.append(f"| {s['name']} | {s['primary_actions']} | {s['words_above_fold']} | {s['primary_above_fold_desktop']} / {s['primary_above_fold_mobile']} |")
rows = json.loads(subprocess.check_output(["python3", "apps/web/e2e/journeys/exceptions.py", "--json"]))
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
gate = open(".squadwright/sprints/sprint-04/ux-gate-preview.txt").read().splitlines()
out += ["## Gate preview (budgets with the standing exceptions applied)", "", "`ux-gate-preview.txt`: " + gate[0], "", "Over budget after exceptions:", ""] + [g.replace("  OVER     ", "- ") for g in gate if g.startswith("  OVER")] + [""]
out += open("apps/web/e2e/journeys/report-findings.md").read().splitlines()
open(".squadwright/sprints/sprint-04/ux-report.md", "w").write("\n".join(out) + "\n")
print("wrote ux-report.md", npass, len(rows))
