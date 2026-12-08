# ADR 0015 — Word/PDF download, extra job details, and the keyword match

Status: accepted · 2026-12-01 · replaces the export design of Milestone 3 for now (see "Not done")

## Download
`GET /resumes/{id}/download?format=docx|pdf` makes the file on request from the resume's current
revision and returns it. **Word is the default** (no `format`), and the first choice everywhere in the
UI, because it is the format recruiters and applicant tracking systems handle best. Nothing is stored.

**One layout, two writers.** `ResumeLayout.Build` turns content + design into a flat list of blocks in
reading order (name, contact line, section headings, entry headings with dates, bullets). `DocxWriter`
and `PdfWriter` both render that list, so the two files always say the same thing in the same order.

**Made for applicant tracking systems:**
- one column, top to bottom; no tables, text boxes, columns, headers, footers or images;
- Word: real heading styles (Heading 1 / Heading 2), a real bulleted list, dates on a right tab stop;
- PDF: real text written in reading order, each line as one string with real spaces, so text extracted
  from the file is the resume from top to bottom (tests extract it and check the order);
- skills as one comma-separated line per group; standard section titles.

**PDF fonts.** The PDF embeds fonts so it looks the same everywhere. Arial and Calibri cannot be
redistributed, so their metric-compatible open equivalents are embedded instead: Liberation Sans for
Arial and Carlito for Calibri (both SIL Open Font License; files and licences in
`src/CareerStudio.Modules/Exports/Fonts`, listed in `NOTICE.md`). The Word file names Arial/Calibri and
uses the reader's own copy. A character the embedded font cannot draw is written as "?".

**Dependencies:** none new. Word files use `DocumentFormat.OpenXml`; PDFs use `PdfPig`'s document
builder. Both were already referenced (for reading uploads).

**Why not the Milestone 3 design** (queued export jobs, LibreOffice conversion in a worker, stored
artifacts, page images): it needs LibreOffice installed and a worker running, to produce a file that
takes milliseconds to write directly. The direct writer has no moving parts. The `ExportJobs` tables and
artifact store from Milestone 1 are left in place, unused.

## Extra job details
A position can carry **keywords** (up to 25, 60 characters each) and **notes** (up to 1,000 characters).
Both are the person's own words. They are passed to the tailoring agent as preferences ("use this exact
word where the resume supports it", "lead with this"), explicitly below the truthfulness rules, which
are enforced in code regardless. The Jobs form is now a single "Generate tailored resume" action: it
saves the position, researches the client (when there is one and AI is on), analyses the job, opens the
position and proposes changes. Each step can still be run by hand; a failed step leaves the position saved.

## Keyword match
`KeywordMatch` reports what share of the job's keywords the resume contains: before, and with the changes.
- **Terms**: the person's keywords, then the analysis' requirements **whose words are actually in the
  description** (an analyser may phrase a requirement in its own words; no keyword scan looks for those).
  Without an analysis, the skills the description names.
- **Covered** means the visible resume text contains the term as whole words, or names the same skill
  under a known alias. Calculated by the application, never by the model.
- Each term is `covered`, `added` (covered by the changes) or `missing`, with whether the profile lists it.

**New change type `add_skill`**, proposed only by the application (`TailoringRules.ProposeSkills`), never
by the model: when the job asks for a skill, the profile lists it, and the resume does not mention it, the
change adds it to the first skills group. Like every change, the person accepts or rejects it.

**On "100%".** The match reaches 100% only when every keyword is something the resume or profile can
truthfully support. A keyword that is in neither is shown as "Not in your resume or profile" and stays
out; the page points to the profile, where the person can add it if they do have it. The number measures
wording only. It is not a prediction of how any employer's system will score the resume.

## Not done
- No editor yet: corrections are made in the downloaded Word file.
- The PDF is not tagged for screen readers; the Word file is the accessible format.
- No page-count target or overflow check (the design's `pageTarget` is not enforced).
- Italic and links are not rendered in the PDF; a credential URL appears as text.
- The match is recalculated on the server only (ticking a change does not update it until created).

## Addition: suggesting skills that are not in the profile (2026-12-01)

Asked for by the owner: skills the job names that are in neither the resume nor the profile should be
suggested too, and added on approval, so the keyword match can get close to full.

- The application proposes them as `suggest_skill` changes, after the profile's own `add_skill` ones. They
  are never ticked by default: the application cannot know the person has the skill, so adding one is the
  person's own statement. The reason on each says so, and one button ticks them all.
- Only things a skills list can hold are suggested: a known skill or a phrase of up to three words, and
  never a degree, certification, years or kind of experience, leadership or customer-facing requirement.
  A version list is dropped ("Angular 4.0/7.0" is suggested as "Angular").
- The match shown on a proposal is with every change applied, suggestions included; it is measured again
  for what was actually accepted.
- This replaces the earlier rule that nothing outside the profile is ever proposed. An accepted suggestion
  is not copied into the profile.
- The match still cannot be promised to reach a given figure: requirements that are not skills stay
  uncovered unless the resume's own wording covers them.

## Addition: asking about gaps (2026-12-01)

Asked for by the owner: for requirements the analysis lists as gaps (including ones that are not tools, such
as leading offshore teams or customer-facing work), the application asks whether the person has them and
saves a yes as a skill in their profile.

- The gaps list on a position has a tick box per gap and one button to save. A yes is the person's own
  statement, stored like a skill they typed in (source `manual`, level `intermediate`; kind `technology`
  when it is a recognised skill, otherwise `professional`).
- Only gaps of the latest analysis are accepted, so the endpoint cannot write arbitrary text to the profile.
- The analysis is scored again at once without calling the AI; a new analysis row is stored.
- Because the profile now lists them, the next tailoring proposal offers them as ordinary `add_skill`
  changes and may use them in the summary and in suggested points.
- A "no" is not stored, so the same gaps are asked about again for the next job.
