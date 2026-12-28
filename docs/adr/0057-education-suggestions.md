# ADR 0057 — Suggestions for university, degree and field of study

Status: accepted · 2026-12-27

## Context
Profile > Education has three free-text boxes. People misspell names, and write the same degree many ways
("BTech", "B.Tech", "Bachelor of Technology"). A list of suggestions while typing helps, as long as it never
forces a value: someone with a local college, or a degree we do not list, must be able to save it as typed.

## Decision
- **Universities** come from the ROR data dump (release v2.17, 2026-12-14): the 31,566 active records of type
  "education". Names are CC0; country names are GeoNames (Creative Commons Attribution), so the Education tab
  credits both. `tools/education-catalog/build.py` reduces the dump to `education-catalog.json.gz`
  (about 700 KB; name, English name when the display name is another language, up to 5 short names,
  country, a weight and a secondary-school flag) embedded in `CareerStudio.Modules` like the role catalogue (ADR 0009).
  The same input gives the same bytes. There is no call to ROR at run time.
- **Degrees** (130) **and fields of study** (341) are two plain JSON files written for this application (not copied from
  CIP or another list), most common first, each with short forms and aliases. A unit test fails on a duplicate spelling.
- **Search** is in memory (`SuggestionIndex`), loaded on first use per list (universities: about 0.6 s and 40 MB once;
  a search takes 2 to 10 ms). Case, accents, dots, apostrophes and hyphens are ignored; spaces are also ignored when
  comparing the start, so "b tech", "b.tech" and "btech" find the same degree. Ranking: exact (including short names such
  as "MIT"), starts with, every word starts a word, contains. Of equal matches: a match on the name itself before one on
  an alias, colleges and universities before secondary schools, then the entry with more public records
  (a Wikipedia page, plus one for each of wikidata, isni, grid, fundref: 0 to 6), then the shorter name.
- **High schools** (about 330 names containing "high school", "secondary school" and similar) are kept, because
  someone without a degree may list one, and ranked after universities of the same match quality.
- `GET /institutions`, `/degrees`, `/fields-of-study` with `?search=`: signed in only, the global rate limit like `/roles`,
  at least 2 characters, the query cut at 100, at most 10 items. The typed text is not logged and goes nowhere else.
- **Web**: one `SuggestField` (WAI-ARIA combobox with a list). Choosing only fills the box; free text is always kept and
  saved as typed. A failed request is "no suggestions", never an error. The list opens only when the person types.
  The job title box keeps its own code (see consequences).

## Added after review (same day)
- **Well-known short names**: `popular-schools.json`, hand-written (about 150 entries, 220 short names: USC, OSU, MSU, ASU, Berkeley, TUM,
  King's College, Penn State, IIT Bombay, JNTU, LSE, NUS ...). When the whole text typed is one of them, those schools lead, in the listed
  order; the normal matches follow. A unit test checks every school exists and every short name returns its first school first.
- **Old or alternative full names** (ROR aliases such as "King's College" for Columbia) count on an exact match only as "starts with",
  so names that begin with the words come first; acronyms and short names still win an exact match.
- **Units inside a university** (a parent that is an education record, plus department, laboratory, centre, research institute, division,
  observatory, press, museum, library, network or consortium in the name; 262 of them) rank after schools of equal match, like secondary
  schools. Colleges, schools and faculties are not units. Nothing is removed.
- A query is cut without splitting an emoji, repeated words are searched once, at most 8 different words; a failed first load is retried by the next request.
- Enter chooses only an option reached with the arrow keys; a resting mouse no longer highlights (it only tints the option under it). The job title box had the same fault and got the same one-line fix.
- The GeoNames credit links to the Creative Commons Attribution 4.0 licence.

## Consequences
- ROR includes departments, institutes and presses as well as universities; they appear as suggestions too.
  Some short names are shared (USC, ASU, MIT); the weight puts the larger institution first, not always the one meant.
- The list is fixed at build time; refresh about yearly with the note at the top of `build.py`.
- **Attribution**: the Education tab shows the ROR and GeoNames credit; `NOTICE.md` should repeat it if the owner keeps one.
- The job title box was not moved onto `SuggestField`: its list shows search errors, a searching note, key hints and
  level words, and its tests rely on those texts and ids. Moving it would mean changing them.
