# ADR 0009 — Role catalogue from O*NET, embedded in the application

Status: accepted · 2026-11-30

## Context
The role-based picker needs a list of roles, the job titles people actually use for them, and the
skills common to each. Hand-writing this would cover a handful of roles and go stale.

## Decision
Use the O*NET 31.0 database (U.S. Department of Labor), which is free and licensed CC BY 4.0.
`tools/role-catalog/build.py` reduces seven of its CSV files to one gzipped JSON file
(350 KB: 923 roles, about 50,000 job titles, about 3,100 distinct skills) that is embedded in
`CareerStudio.Modules` and loaded into memory on first use (`RoleCatalog`).

- Per role: technologies flagged "in demand" or "hot" by O*NET (in demand first, at most 200), the 12
  most important professional skills and the 8 most important knowledge areas (importance ≥ 3.5 of 5).
- Search is in-memory over titles: every query word must match one title of the role.
- No new runtime dependency and no network call; the data is reference data, the same for every user.

Alternatives rejected: ESCO (larger, multilingual, but no demand flags and a heavier data model);
calling the O*NET web service at runtime (needs an account and a network dependency for a lookup).

## Consequences
- Skill names are O*NET's wording (for example "Structured query language SQL"). Users can rename a
  skill after selecting it.
- The catalogue is US-centric and fixed at build time; refresh by re-running the script against a newer
  release and updating `ONET_VERSION`.
- **Attribution is a licence condition.** The UI shows the required statement wherever suggestions are
  shown, and `NOTICE.md` repeats it.
- The catalogue suggests; it never writes to a profile. Only skills the user selects are stored.
