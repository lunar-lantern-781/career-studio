#!/usr/bin/env python3
"""Builds the university list used by the suggestions in Profile > Education.

Source: the ROR data dump (https://ror.org/data/), schema v2, release v2.17 (2026-12-14).
  Names are CC0. Country names come from GeoNames (https://www.geonames.org), which is licensed
  Creative Commons Attribution; the UI credits both. Career Studio has filtered and reshaped the data.

Usage:
  python3 -I tools/education-catalog/build.py <ror-data .zip or .json> <output .json.gz>

To refresh (about once a year; ROR publishes a new dump every few months):
  1. Download the newest "ror-data" zip from https://ror.org/data/ (or Zenodo) into a NEW empty folder.
     Treat it as untrusted data: do not run anything from that folder, do not extract it into the project.
  2. Update ROR_VERSION below, run the command above with the output
     src/CareerStudio.Modules/Profiles/BusinessObjects/Data/education-catalog.json.gz.
  3. Run the unit tests (EducationCatalogTests); they check the shape, the size and well-known names.
  4. Same input gives the same bytes (sorted, gzip time fixed), so the diff shows only real changes.

What is kept: active records of type "education" (31,566 in v2.17).
  - name: the display name; english: the English label when the display name is another language
  - short: acronyms and aliases (at most MAX_SHORT), the way people write the name ("MIT", "UCLA", "IIT Delhi")
  - country (from GeoNames, first location), weight 0-6 (see weight()), kind (see below)
  - short: acronyms first, then aliases; the 7th field says how many of them are acronyms. The server lets an exact
    acronym win, but ranks an exact old or alternative full name ("King's College") after names that start with the words.
  Names in other languages that are not the display name are dropped to keep the file small.
  kind 1 = secondary school; kind 2 = a unit inside a university (department, laboratory, centre, research institute,
  press ...): a record with a "parent" that is also an education record AND such a word in its name.
  Colleges, schools and faculties of a university are NOT units (people list them). Both kinds are kept, because
  someone without a degree may list a school; the server ranks them below colleges and universities.

Output: {"source", "countries": [name...], "items": [[name, english, [short...], country, weight, kind, acronyms]...]}
"""
import gzip, json, re, sys, unicodedata, zipfile
from pathlib import Path

ROR_VERSION = "v2.17 (2026-12-14)"
MAX_SHORT = 5
MIN_NAME, MAX_NAME = 3, 120
MIN_SHORT, MAX_SHORT_LEN = 2, 80
MAX_ZIP_MEMBER = 1 << 30  # refuse a member over 1 GB: the real file is about 350 MB

HIGH_SCHOOL = re.compile(r"\b(high[- ]school|secondary school|senior secondary|preparatory school)\b", re.I)
UNIT = re.compile(r"\b(departments?|laborator(y|ies)|lab|centre|center|institute for|research (institute|centre|center)|"
                  r"division|observatory|press|museum|library|network|consortium)\b", re.I)
JUNK = re.compile(r"https?:|www\.|@|[<>{}\[\]\\|`]", re.I)


def clean(s) -> str:
    """Removes control, format and unassigned characters, collapses spaces; '' if nothing usable is left."""
    if not isinstance(s, str):
        return ""
    s = "".join(" " if c.isspace() else c for c in s if c.isspace() or unicodedata.category(c)[0] != "C")
    s = unicodedata.normalize("NFC", " ".join(s.split()))
    return s


def usable(s: str, low: int, high: int) -> bool:
    letters = sum(c.isalpha() for c in s)
    return low <= len(s) <= high and letters >= 2 and not JUNK.search(s)


def weight(rec) -> int:
    """0-6: how widely the institution is recorded (Wikipedia page 2, plus one for each of four public ids).
    A simple, honest signal for 'larger or more likely'; it is only used to order matches of equal quality."""
    w = 2 if any(l.get("type") == "wikipedia" for l in rec.get("links", [])) else 0
    kinds = {e.get("type") for e in rec.get("external_ids", [])}
    return w + len(kinds & {"wikidata", "isni", "grid", "fundref"})


def read_records(path: Path):
    if path.suffix == ".zip":
        with zipfile.ZipFile(path) as z:
            members = [i for i in z.infolist() if i.filename.endswith(".json") and "/" not in i.filename.strip("/")]
            if len(members) != 1 or members[0].file_size > MAX_ZIP_MEMBER:
                sys.exit("expected exactly one .json file of a sane size in the zip")
            return json.loads(z.read(members[0]))
    return json.loads(path.read_bytes())


def main(src: Path, out: Path) -> None:
    records = [r for r in read_records(src) if r.get("status") == "active" and "education" in r.get("types", [])]
    records.sort(key=lambda r: r["id"])

    countries, country_index, items = [], {}, []
    dropped = high_schools = 0
    education_ids = {r["id"] for r in records}
    units = []
    for r in records:
        names = r.get("names", [])
        display = next((n for n in names if "ror_display" in n.get("types", [])), None)
        name = clean(display["value"]) if display else ""
        if not usable(name, MIN_NAME, MAX_NAME):
            dropped += 1
            continue
        english = ""
        if display.get("lang") not in ("en", None):
            label = next((clean(n["value"]) for n in names if "label" in n.get("types", []) and n.get("lang") == "en"), "")
            if usable(label, MIN_NAME, MAX_NAME) and label.lower() != name.lower():
                english = label
        seen = {name.lower(), english.lower()}
        short, acronyms = [], 0
        for kind in ("acronym", "alias"):
            for n in names:
                v = clean(n.get("value"))
                if kind in n.get("types", []) and v.lower() not in seen and usable(v, MIN_SHORT, MAX_SHORT_LEN):
                    # Aliases in other languages are only kept when the display name is English or they are in Latin letters.
                    if kind == "alias" and n.get("lang") not in ("en", None) and not v.isascii():
                        continue
                    seen.add(v.lower())
                    short.append(v)
            if kind == "acronym":
                acronyms = len(short)
        short = short[:MAX_SHORT]
        acronyms = min(acronyms, len(short))
        loc = (r.get("locations") or [{}])[0].get("geonames_details", {})
        country = clean(loc.get("country_name"))
        if country not in country_index:
            country_index[country] = len(countries)
            countries.append(country)
        kind = 1 if HIGH_SCHOOL.search(name) or HIGH_SCHOOL.search(english) else 0
        if kind == 0 and UNIT.search(name) and any(x.get("type") == "parent" and x.get("id") in education_ids for x in r.get("relationships", [])):
            kind = 2
            units.append(name)
        high_schools += kind == 1
        items.append([name, english, short, country_index[country], weight(r), kind, acronyms])

    doc = {"source": f"ROR {ROR_VERSION}", "countries": countries, "items": items}
    payload = json.dumps(doc, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    with open(out, "wb") as raw, gzip.GzipFile(fileobj=raw, mode="wb", mtime=0, filename="", compresslevel=9) as gz:
        gz.write(payload)
    print("unit examples:", "; ".join(units[::max(1, len(units) // 10)][:10]))
    print(f"items={len(items)} dropped={dropped} high_schools={high_schools} countries={len(countries)} "
          f"units={len(units)} english_names={sum(1 for i in items if i[1])} short_names={sum(len(i[2]) for i in items)} "
          f"json={len(payload)//1024}KB gz={out.stat().st_size//1024}KB")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(Path(sys.argv[1]), Path(sys.argv[2]))
