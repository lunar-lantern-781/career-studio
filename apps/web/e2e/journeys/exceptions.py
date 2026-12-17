#!/usr/bin/env python3
"""Which targeted exception rows (expiring sprint-03) now pass the budget, from ux-metrics.json. Run from the project root."""
import json, sys
B = json.load(open(".squadwright/ux-budgets.json"))
M = json.load(open(".squadwright/sprints/sprint-03/ux-metrics.json"))
OLD = json.load(open(".squadwright/sprints/sprint-02/ux-metrics.json"))
bud = {"clicks": B["max_clicks_core_task"], "scrolls": B["max_scrolls_core_task"], "max_fields_in_step": B["max_fields_per_step"], "primary_actions": B["max_primary_actions_per_screen"], "words_above_fold": B["max_words_above_fold"]}
find = lambda d, n: next((x for x in d["journeys"] + d["screens"] if x["name"] == n), None)
rows = []
for e in B["exceptions"]:
    if e["expires_sprint"] == "sprint-05": continue
    cur, old = find(M, e["name"]), find(OLD, e["name"])
    v = cur.get(e["metric"]) if cur else None
    ov = old.get(e["metric"]) if old else None
    rows.append((e["name"], e["metric"], e["max"], ov, v, bud[e["metric"]], "not measured" if v is None else ("PASS" if v <= bud[e["metric"]] else "over")))
if "--json" in sys.argv: print(json.dumps(rows))
else:
    for r in rows: print(" | ".join(str(x) for x in r))
    print(sum(1 for r in rows if r[-1] == "PASS"), "pass of", len(rows), "; not measured:", sum(1 for r in rows if r[-1] == "not measured"))
