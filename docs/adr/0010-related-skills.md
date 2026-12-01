# ADR 0010 — Related skills from a hand-maintained map

Status: accepted · 2026-11-30

## Context
The product owner asked that selecting a skill proposes the ones that go with it
("if I select ASP.NET, add Entity Framework and related skills").

O*NET cannot do this. It has no entry for Entity Framework at all, and ranking its technologies by how
often they appear in the same occupations returns competitors, not companions: for ASP.NET the top
results were JavaServer Pages, Ext JS and Spring.

## Decision
A hand-written map, `Profiles/BusinessObjects/Data/related-skills.json`, embedded in the assembly and
read by `RelatedSkills`. Each entry names one skill (with aliases, including O*NET's wording) and the
skills commonly used with it, closest first. `POST /skills/related` takes the names a person has and
returns up to 18 suggestions, each with the skills that led to it; skills already held under any alias
are left out. Suggestions are never stored; a skill added from them is saved with `source: "related"`.

About 100 entries, weighted towards software roles (.NET, Java, JavaScript, Python, data, cloud,
DevOps, testing, mobile) with a few business platforms.

## Consequences
- Coverage is limited to what is written down. A skill with no entry simply produces no suggestions.
- The file is plain JSON and reviewed like code; a unit test checks it for self-references,
  duplicate aliases across entries and over-long names.
- When the AI provider is wired in (slice 1c), it can propose companions for skills the map does not
  know. The endpoint's shape does not need to change for that.
