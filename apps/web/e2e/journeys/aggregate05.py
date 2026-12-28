#!/usr/bin/env python3
"""Reads the raw journey numbers (.squadwright/tmp/ux5/raw) and writes ux-metrics.json (the gate's shape).
Run from the project root: python3 .squadwright/apps/web/e2e/journeys/aggregate05.py"""
import glob, json, os

RAW = ".squadwright/tmp/ux5/raw"
OUT = ".squadwright/sprints/sprint-05/ux-metrics.json"
ORDER = ["new-visitor", "tailor-from-listing", "interview-prep", "my-jobs", "network", "profile-fill-from-resume", "profile-add-experience", "profile-add-project", "email-job", "listing-tailor", "settings-email", "today-to-applied", "today-quick-actions", "send-reply-on", "send-reply-off", "jobs-row-status-delete", "return-prompt", "me-people", "search-similar-roles", "jobs-like-this-one", "sign-in", "profile-add-education", "today-new-jobs"]
TITLE = {
    "new-visitor": "1. New visitor: jobs for a role, free try, tailored resume",
    "tailor-from-listing": "2. Account holder: Find jobs, tailor to a listing",
    "interview-prep": "3. Account holder: prepare for an interview from a listing",
    "my-jobs": "4. Account holder: My jobs, open a job, next-steps row",
    "network": "5. Account holder: Network, find, save a recruiter, write",
    "profile-fill-from-resume": "6. Account holder: Profile, Fill from my resume",
    "profile-add-experience": "7. Account holder: Profile, add an experience",
    "profile-add-project": "8. Account holder: Profile, add a project",
    "email-job": "9. Account holder: email job, Prepare reply and open the job, reply with the resume to download",
    "listing-tailor": "10. Account holder: Find jobs, open the listing, Tailor, job page",
    "settings-email": "11. Account holder: Me, Email settings, Connect and Automatic",
    "today-to-applied": "12. Account holder: Today, open the top item, mark it Applied",
    "today-quick-actions": "13. Account holder: Today, quick actions (Check my email, Tailor a resume, Search jobs)",
    "send-reply-on": "14. Account holder: send a reply from the job page (sending on)",
    "send-reply-off": "14b. Account holder: reply with sending off, as shipped (copy the reply)",
    "jobs-row-status-delete": "15. Account holder: Jobs row, set the status and delete",
    "return-prompt": "16. Account holder: the return prompt, Did you apply, Yes",
    "me-people": "17. Account holder: Me, People",
    "search-similar-roles": "18. Account holder: Find jobs, results with Similar roles (found by meaning)",
    "jobs-like-this-one": "19. Account holder: open a listing, Jobs like this one, open a similar job",
    "sign-in": "20. Returning user: sign in (animated pages)",
    "profile-add-education": "21. Account holder: Profile, add education with suggestions",
    "today-new-jobs": "22. Account holder: Today, New for you (at most six), open a job",
}

runs = {}
for f in glob.glob(f"{RAW}/*.json"):
    d = json.load(open(f))
    runs.setdefault(d["journey"], {})[d["viewport"]] = d

journeys, screens = [], {}
for j in ORDER:
    v = runs[j]
    both = [v["desktop"], v["mobile"]]
    first = [x["at_first_value"] for x in both]
    clicks = max(f["clicks"] for f in first)
    keys = max(f["keystrokes"] for f in first)
    scrolls = v["mobile"]["at_first_value"]["scrolls"]
    machine = max(x["machine_time_s"] for x in both)
    counted = lambda x: [s for s in x["screens"][: x["at_first_value"]["screens"] + 1] if "observed" not in s["name"]]
    n_screens = max(len(counted(x)) for x in both)
    fields = max(s["fields"] for x in both for s in counted(x))
    crit = sorted({c for x in both for c in x["a11y_critical"]})
    ttv = round(machine + 2 * n_screens + 0.3 * keys + clicks, 1)
    journeys.append({
        "name": TITLE[j], "core": True, "clicks": clicks, "keystrokes": keys, "scrolls": scrolls, "max_fields_in_step": fields,
        "time_to_value_s": ttv, "a11y_critical": len(crit),
        "dead_ends": sum(1 for x in both if x["failed_at"]),
        "working": f"machine {machine:.1f}s + 2s x {n_screens} screens + 0.3s x {keys} keystrokes + 1s x {clicks} clicks = {ttv}s",
        "max_fields_visible_only": max((s.get("fields_visible", s["fields"]) for x in both for s in counted(x)), default=0),
        "scrolls_desktop": v["desktop"]["at_first_value"]["scrolls"],
        "clicks_whole_journey": max(x["clicks"] for x in both),
    })
    for x in both:
        for s in x["screens"]:
            m = screens.setdefault(s["name"], {"name": s["name"], "primary_actions": 0, "primary_action_above_fold": True, "words_above_fold": 0,
                                               "primary_above_fold_desktop": True, "primary_above_fold_mobile": True})
            m["primary_actions"] = max(m["primary_actions"], s["primary_actions"])
            m["primary_action_above_fold"] = m["primary_action_above_fold"] and s["primary_action_above_fold"]
            m["primary_above_fold_" + x["viewport"]] = m["primary_above_fold_" + x["viewport"]] and s["primary_action_above_fold"]
            if x["viewport"] == "mobile":
                m["words_above_fold"] = max(m["words_above_fold"], s["words_above_fold"])

os.makedirs(os.path.dirname(OUT), exist_ok=True)
json.dump({"sprint": "sprint-05", "measured_by": "ux-test-engineer", "journeys": journeys, "screens": list(screens.values())}, open(OUT, "w"), indent=2)
print("wrote", OUT)
