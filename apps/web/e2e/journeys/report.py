#!/usr/bin/env python3
"""Writes .squadwright/sprints/sprint-03/ux-report.md from ux-metrics.json (one source of truth), compared with Sprint 02.
Run from the project root after aggregate.py: python3 apps/web/e2e/journeys/report.py"""
import json, subprocess

M = json.load(open(".squadwright/sprints/sprint-03/ux-metrics.json"))
P = json.load(open(".squadwright/sprints/sprint-02/ux-metrics.json"))
RAW = ".squadwright/tmp/ux3/raw"
KEY = {"1": "new-visitor", "2": "tailor-from-listing", "3": "interview-prep", "4": "my-jobs", "5": "network", "6": "profile-fill-from-resume", "7": "profile-add-experience", "8": "profile-add-project", "9": "email-job", "10": "listing-tailor", "11": "settings-email"}
pj = {j["name"].split(".")[0]: j for j in P["journeys"]}
ps = {s["name"]: s for s in P["screens"]}
d = lambda a, b: "new" if b is None else ("=" if a == b else f"{a - b:+g}")
num = lambda j: j["name"].split(".")[0]
out = ["# UX report: Sprint 03", "",
       "Generated from `ux-metrics.json` by `apps/web/e2e/journeys/report.py`, compared with Sprint 02. Measured by ux-test-engineer on the working tree (uncommitted Sprint 03 work included): web 4107 / API 5287, every secret blanked, database on the Windows machine through the relay (about 30 ms a query, so machine times are longer than Sprint 02's). Listings, AI, Gmail and the inbox are stand-ins; jobs and resumes are real. Desktop 1440x900 and phone 390x844. Companion: `flow-audit-recheck.md` in this folder.", ""]
out += ["## Journeys vs Sprint 02", "", "| Journey | Clicks | Keys | Scrolls (phone) | Max fields in a step | Time to value (s) | Dead ends | Critical a11y | Clicks, whole journey | vs Sprint 02 (clicks / scrolls / fields / time) |", "|---|---|---|---|---|---|---|---|---|---|"]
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
out += ["## Screens vs Sprint 02", "", "| Screen | Primary actions | Words above fold (phone) | Primary above fold (desktop / phone) |", "|---|---|---|---|"]
for s in M["screens"]:
    o = ps.get(s["name"])
    if o: out.append(f"| {s['name']} | {s['primary_actions']} (was {o['primary_actions']}) | {s['words_above_fold']} (was {o['words_above_fold']}) | {s['primary_above_fold_desktop']} / {s['primary_above_fold_mobile']} (was {o['primary_above_fold_desktop']} / {o['primary_above_fold_mobile']}) |")
out += ["", "New or renamed screens this sprint:", "", "| Screen | Primary actions | Words above fold (phone) | Primary above fold (desktop / phone) |", "|---|---|---|---|"]
for s in M["screens"]:
    if s["name"] not in ps: out.append(f"| {s['name']} | {s['primary_actions']} | {s['words_above_fold']} | {s['primary_above_fold_desktop']} / {s['primary_above_fold_mobile']} |")
rows = json.loads(subprocess.check_output(["python3", "apps/web/e2e/journeys/exceptions.py", "--json"]))
out += ["", "## The 29 targeted exception rows", "", "A row passes when this run's value is within the budget (`ux-budgets.json`). \"Gone\" means the screen no longer exists after the redesign. \"Not measured by me\" rows come from the attention analyst's screens, which my journeys do not reach.", "", "| Row | Metric | Exception max | Sprint 02 | Sprint 03 | Budget | Result |", "|---|---|---|---|---|---|---|"]
npass = 0
for n, m, mx, ov, v, b, res in rows:
    if v is None and n.startswith("Tailor form (pre-filled from a listing"): res = "PASS (screen gone: one step)"
    if res.startswith("PASS"): npass += 1
    out.append(f"| {n} | {m} | {mx} | {ov if ov is not None else '-'} | {v if v is not None else '-'} | {b} | {res} |")
out += ["", f"**{npass} of {len(rows)} targeted rows now pass.** See the table for the ones still over.", ""]
gate = open(".squadwright/sprints/sprint-03/ux-gate-preview.txt").read().splitlines()
out += ["## Gate preview (budgets with the standing exceptions applied)", "", "`ux-gate-preview.txt`: " + gate[0], "", "Over budget after exceptions:", ""] + [g.replace("  OVER     ", "- ") for g in gate if g.startswith("  OVER")] + [""]
out += open("apps/web/e2e/journeys/report-findings.md").read().splitlines()
open(".squadwright/sprints/sprint-03/ux-report.md", "w").write("\n".join(out) + "\n")
print("wrote ux-report.md", npass, len(rows))
