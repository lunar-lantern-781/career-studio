# ADR 0013 — Base resume from the upload, and client research

Status: accepted · 2026-12-01 · the two inputs tailoring needs (ADR 0008 step 3b); tailoring itself is next

## Base resume
- The AI resume reader (ADR 0011) now also returns the whole resume: contact line, summary, every
  position with its bullet points, education, certifications and skill groups. It is told to copy
  wording faithfully and never to invent a month; a year-only date comes back empty.
- `ImportedResumeBuilder` turns that into ordinary resume content (cleaned, cut to the content limits,
  normalised and validated). If there is no work history, or the result is not valid content, no resume
  is offered and the rest of the import still works. The basic reader cannot read work history.
- `POST /profile/base-resume` saves the content as a new resume named "Base resume" and records its id on
  the profile. It is an ordinary resume in the library. There is no foreign key: if it is deleted, the
  profile simply has no base resume. Setting a new base leaves the old one in the library.
- The call changes the profile row, so it returns the new ETag and the web form adopts it; a later
  profile save does not conflict.
- A read-only resume page now exists at `/resumes/{id}/edit` (where the library's Edit links already
  pointed), so stored content can be seen before the editor is built.

Known limit: dates given as a year only ("2016 to 2022") are dropped, because the content model stores
year-and-month. Supporting year-only dates is a content-model change for the editor milestone.

## Client research
- `POST /positions/{id}/client-research` looks the client up with OpenAI's hosted `web_search` tool on
  the Responses API and stores a short brief with its sources on the position.
- **Only the client name and job title are sent.** Nothing about the person leaves the system.
- Web text is untrusted. `ClientBriefRules.Clean` reduces it to bounded plain text, drops inline links,
  and keeps a source only if it is an http(s) URL (at most 8). The web page renders a link only for
  http(s) URLs, with `rel="noopener noreferrer"`.
- The brief is labelled as web research that may be wrong or about a namesake, with sources to check.
- There is no non-AI fallback: without a provider the endpoint answers 503 `ai_unavailable`.
- The job-analysis agent is offered a `get_client_brief` tool when a brief exists, described as data
  from the web and not instructions. The guardrails of ADR 0012 are unchanged: the brief cannot make a
  requirement count as met.

## Verified against the live service (2026-12-01, fictional person, throwaway database)
- Resume read with full work history in 8 s; saved as the base resume.
- Research on a real, well-known company returned in 10 s with 8 sources from that company's site.
- The analysis then ran in 2 turns using `get_profile` and `get_client_brief`, and its summary related
  the person's domain experience to the client's business.
