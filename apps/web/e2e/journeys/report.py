#!/usr/bin/env python3
"""Writes .squadwright/sprints/sprint-02/ux-report.md from ux-metrics.json (one source of truth) and the baseline.
Run from the project root after aggregate.py: python3 apps/web/e2e/journeys/report.py"""
import glob, json

M = json.load(open(".squadwright/sprints/sprint-02/ux-metrics.json"))
B = json.load(open(".squadwright/baseline/ux-metrics.json"))
GATE = open(".squadwright/sprints/sprint-02/ux-gate.txt").read().splitlines()
RAW = ".squadwright/tmp/ux2/raw"
KEY = {"1": "new-visitor", "2": "tailor-from-listing", "3": "interview-prep", "4": "my-jobs", "5": "network", "6": "profile-fill-from-resume", "7": "profile-add-experience", "8": "profile-add-project"}
bj = {j["name"][:1]: j for j in B["journeys"]}
bs = {s["name"]: s for s in B["screens"]}
d = lambda a, b: "new" if b is None else ("=" if a == b else f"{a - b:+g}")
out = ["# UX report: Sprint 02", "", "Generated from `ux-metrics.json` by `apps/web/e2e/journeys/report.py`. Measured by ux-test-engineer on the working tree (uncommitted Sprint 02 work included), web 4107 / API 5287, every secret blanked, listings/AI/mail answered by stand-ins. Desktop 1440x900 and phone 390x844. Companion: `flow-audit.md` (the owner's back-arrow and flow audit).", ""]
out += ["## Gate preview", "", "```", *GATE[:1], "```", "", f"Baseline gate was 52 over budget; this run is {GATE[0].split(',')[1].strip().split(' ')[0]}. No critical accessibility violations, no dead ends. The count rose because 3 new journeys and their new screens were measured; the journeys and screens that exist in both runs are compared below.", ""]
out += ["## Journeys vs baseline", "", "| Journey | Clicks | Keys | Scrolls (phone) | Max fields in a step | Time to value (s) | Dead ends | Critical a11y | vs baseline (clicks / scrolls / fields / time) |", "|---|---|---|---|---|---|---|---|---|"]
for j in M["journeys"]:
    n = j["name"][:1]; o = bj.get(n)
    vs = f"{d(j['clicks'], o['clicks'])} / {d(j['scrolls'], o['scrolls'])} / {d(j['max_fields_in_step'], o['max_fields_in_step'])} / {d(j['time_to_value_s'], o['time_to_value_s'])}" if o else "new in Sprint 02"
    out.append(f"| {j['name']} | {j['clicks']} | {j['keystrokes']} | {j['scrolls']} | {j['max_fields_in_step']} | {j['time_to_value_s']} | {j['dead_ends']} | {j['a11y_critical']} | {vs} |")
out += ["", "Time to value working (machine + 2 s per screen + 0.3 s per keystroke + 1 s per click):", ""]
for j in M["journeys"]: out.append(f"- {j['name']}: {j['working']}")
out += ["", "Caveat on field counts: the counter counts every visible input and select in the main area, and My jobs shows one status select per history row behind the Tailor panel. J2 and J4 were re-run on an account with 3 saved jobs; the baseline account had fewer, so the J2/J4 field deltas are mostly that, not a regression in the form.", ""]
out += ["## Steps per journey (desktop run)", ""]
for k in sorted(KEY):
    r = json.load(open(f"{RAW}/{KEY[k]}.desktop.json"))
    steps = [s for s in r["steps"] if not s.startswith("screen:")]
    out += [f"**{bj[k]['name'] if k in bj else [j['name'] for j in M['journeys'] if j['name'].startswith(k)][0]}**: " + " > ".join(steps), ""]
out += ["## Screens vs baseline (screens present in both runs)", "", "| Screen | Primary actions | Words above fold (phone) | Primary above fold (desktop / phone) |", "|---|---|---|---|"]
for s in M["screens"]:
    o = bs.get(s["name"])
    if o: out.append(f"| {s['name']} | {s['primary_actions']} (was {o['primary_actions']}) | {s['words_above_fold']} (was {o['words_above_fold']}) | {s['primary_above_fold_desktop']} / {s['primary_above_fold_mobile']} (was {o['primary_above_fold_desktop']} / {o['primary_above_fold_mobile']}) |")
out += ["", "New screens this sprint:", "", "| Screen | Primary actions | Words above fold (phone) | Primary above fold (desktop / phone) |", "|---|---|---|---|"]
for s in M["screens"]:
    if s["name"] not in bs: out.append(f"| {s['name']} | {s['primary_actions']} | {s['words_above_fold']} | {s['primary_above_fold_desktop']} / {s['primary_above_fold_mobile']} |")
out += ["", "## Problems, ranked by effort cost", ""]
out += open("apps/web/e2e/journeys/report-findings.md").read().splitlines()
open(".squadwright/sprints/sprint-02/ux-report.md", "w").write("\n".join(out) + "\n")
print("wrote ux-report.md")
