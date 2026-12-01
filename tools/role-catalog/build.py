#!/usr/bin/env python3
"""Builds the role → skills catalogue used by the profile's role-based skill picker.

Source: O*NET database (https://www.onetcenter.org/database.html), licensed CC BY 4.0 by the
U.S. Department of Labor, Employment and Training Administration. Career Studio has modified
the data: it is filtered, capped and reshaped below.

Usage:
  python3 -I tools/role-catalog/build.py <dir with O*NET csv files> <output .json.gz>

Needs these files from the "CSV" download of one O*NET release:
  occupation_data.csv  job_titles.csv  sample_of_reported_titles.csv
  software_skills.csv  essential_skills.csv  transferable_skills.csv  knowledge.csv
"""
import csv, gzip, json, sys
from collections import defaultdict
from pathlib import Path

ONET_VERSION = "31.0"
MAX_TECH = 200         # technology skills kept per role (in-demand first, then hot)
MIN_TECH_FILL = 20     # if fewer hot/in-demand than this, fill with other examples
MAX_PROFESSIONAL = 12
MAX_KNOWLEDGE = 8
MIN_IMPORTANCE = 3.5   # O*NET importance scale is 1–5
MAX_NAME = 80

def rows(folder: Path, name: str):
    with open(folder / name, newline="", encoding="utf-8-sig") as f:
        yield from csv.DictReader(f)

def clean(s: str) -> str:
    return " ".join(s.split())

def main(src: Path, out: Path) -> None:
    roles = {r["O*NET-SOC Code"]: {"c": r["O*NET-SOC Code"], "t": clean(r["Title"]), "a": [], "s": []}
             for r in rows(src, "occupation_data.csv")}

    alt = defaultdict(dict)  # code -> {lowercase: display}, insertion ordered
    for r in rows(src, "sample_of_reported_titles.csv"):
        t = clean(r["Reported Job Title"])
        alt[r["O*NET-SOC Code"]].setdefault(t.lower(), t)
    for r in rows(src, "job_titles.csv"):
        for key in ("Job Title", "Short Title"):
            t = clean(r[key])
            if t:
                alt[r["O*NET-SOC Code"]].setdefault(t.lower(), t)

    skills, skill_index = [], {}
    def skill_id(name: str, kind: str, group: str) -> int:
        key = (name.lower(), kind)
        if key not in skill_index:
            skill_index[key] = len(skills)
            skills.append([name, kind, group])
        return skill_index[key]

    tech = defaultdict(dict)  # code -> {name.lower(): (rank, name, group, flags)}
    for r in rows(src, "software_skills.csv"):
        name = clean(r["Workplace Example"])
        if not name or len(name) > MAX_NAME:
            continue
        hot, demand = r["Hot Technology"] == "Y", r["In Demand"] == "Y"
        flags = (1 if hot else 0) | (2 if demand else 0)
        rank = 0 if demand else 1 if hot else 2
        tech[r["O*NET-SOC Code"]].setdefault(name.lower(), (rank, name, clean(r["Element Name"]), flags))

    rated = defaultdict(list)  # (code, kind) -> [(importance, name)]
    for file, kind in (("essential_skills.csv", "professional"), ("transferable_skills.csv", "professional"),
                       ("knowledge.csv", "knowledge")):
        for r in rows(src, file):
            if r["Scale ID"] != "IM" or r["Recommend Suppress"] == "Y":
                continue
            value = float(r["Data Value"])
            if value >= MIN_IMPORTANCE:
                rated[(r["O*NET-SOC Code"], kind)].append((value, clean(r["Element Name"])))

    result = []
    for code, role in sorted(roles.items()):
        items = sorted(tech.get(code, {}).values(), key=lambda x: (x[0], x[1].lower()))
        flagged = [i for i in items if i[0] < 2]
        chosen = flagged[:MAX_TECH]
        if len(chosen) < MIN_TECH_FILL:
            chosen += [i for i in items if i[0] == 2][: MIN_TECH_FILL - len(chosen)]
        entries = [[skill_id(name, "technology", group), flags] for _, name, group, flags in chosen]
        for kind, limit in (("professional", MAX_PROFESSIONAL), ("knowledge", MAX_KNOWLEDGE)):
            top = sorted(rated.get((code, kind), []), key=lambda x: (-x[0], x[1]))[:limit]
            entries += [[skill_id(name, kind, ""), 0] for _, name in top]
        if not entries:
            continue  # "All Other" style occupations with no data cannot suggest anything
        role["s"] = entries
        role["a"] = [t for k, t in alt.get(code, {}).items() if k != role["t"].lower()]
        result.append(role)

    doc = {"source": f"O*NET {ONET_VERSION}", "skills": skills, "roles": result}
    payload = json.dumps(doc, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    with open(out, "wb") as raw, gzip.GzipFile(fileobj=raw, mode="wb", mtime=0, filename="") as gz:
        gz.write(payload)
    print(f"roles={len(result)} skills={len(skills)} titles={sum(len(r['a']) for r in result)} "
          f"json={len(payload)//1024}KB gz={out.stat().st_size//1024}KB")

if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(Path(sys.argv[1]), Path(sys.argv[2]))
