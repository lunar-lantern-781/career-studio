# ADR 0018: A job can be tailored from a resume uploaded for it

Date: 2026-12-01. Status: accepted.

## Decision

Each position is tailored from the profile's base resume unless a resume is uploaded for that position, in
which case that one is used for it. The choice is offered when a job is added and on the job's page.

- `Positions.BaseResumeId` (nullable) points at the uploaded resume. It is not a foreign key: if that
  resume is deleted, the position falls back to the profile's base resume.
- Uploading reuses the profile's import (`ResumeImportManager`), creates an ordinary resume named
  "<job title> – uploaded resume", and keeps the file with it (ADR 0016) so tailored copies have its
  formatting. Unlike the profile import there is no review step: what the reader found is used as it is.
- The profile, its skills and its base resume are not changed. The truthfulness checks on tailoring still
  use the profile's skills.
- Changing the resume discards a proposal still waiting for a decision, since it was made from the other one.

## Consequences and limits

- It needs the AI reader (the work history cannot be read without it), so the resume's text is sent to
  OpenAI, as with the profile import. The page says so.
- The upload takes about as long as the profile import (tens of seconds).
- Each upload adds a resume to the library; going back to the base resume does not delete it.
- Because there is no review step, a misread line is only seen in the proposed changes or the resume itself.
