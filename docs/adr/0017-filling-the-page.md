# ADR 0017: Downloads in the standard layout fill whole pages

Date: 2026-12-01. Status: accepted. Adds to ADR 0015.

## Decision

A resume written in the standard layout (Word or PDF) ends at the bottom margin of its last page: one, two
or three full pages, never a page that stops part-way down.

`PageFit` does this before either writer runs. It measures the text with the real letter widths (the embedded
fonts have the same widths as Arial and Calibri), then searches the sizes the design rules allow: text size
9 to 12 pt, margins 0.5 to 1 in, line spacing 1.0 to 1.3, and the space between sections, entries and bullet
points stretched 0.6 to 3 times. Among the settings at which the text ends within one line of the bottom
margin it takes the one closest to the resume's own design. Both writers draw that one result.

So that Word breaks lines and pages where the fit expects, the Word file uses exact line heights, space only
above paragraphs (never below), no widow/orphan control, and "keep with next" on headings, which the fit
models. Sizes at which a word fits or fails to fit by under 0.6 pt are avoided, since Word could decide such
a line the other way.

## Checked against Word

Five samples (one to three pages, both fonts) were opened in Microsoft Word for Mac and exported to PDF. On
every page Word had the same number of lines as the fit, with the last line within 1.5 pt of where the fit
put it. This check was done by hand; the automated tests check the fit and the PDF, not Word itself.

## Consequences and limits

- The design's sizes are a starting point, not a promise: a download may use a different text size, margin
  or spacing than the design says. `PageTarget` is not used.
- A resume too short to fill one page at 12 pt with the widest spacing is made as full as that allows.
  A resume longer than three pages at the smallest sizes runs to more pages.
- A resume that lands between page counts is stretched up to the next full page, which can make the text
  noticeably larger and more widely spaced than the design.
- Dates sit at the right of the last line of an entry heading; when they do not fit there they take a line
  of their own (a forced line break in the Word file).
- If the person edits the Word file, the page no longer ends exactly at the margin.
- Other word processors (Pages, Google Docs, LibreOffice) may break lines differently from Word.
- A person's own uploaded file (ADR 0016) is not refitted: its layout is theirs.

## Addition: filling with content before spacing

Asked for by the owner on 2026-12-01: the page may also be filled by adding a few bullet points to each
position, drawn from the job description, rather than only by widening the spacing.

- When changes are proposed, the application works out how many lines the base resume is short of a full
  page at its own design (`PageFit.MissingLines`) and lets the tailoring agent suggest up to that many new
  points, shared between the positions and never more than three each (`add_bullet`). None are asked for
  when the page is already within two lines of full. Basic (non-AI) tailoring cannot write any.
- This is a deliberate exception to ADR 0014's rule that tailoring only rewords what the resume states. A
  suggested point describes work the person plausibly did; the application cannot know it is true. So:
  the agent is told to write modest, role-specific points with no figures or results; the application
  refuses any that contains a figure the position does not already state, or a recognised skill that is in
  neither that position nor the profile; and every one is shown as "New bullet point" with a warning to
  keep it only if it is true. They are ticked to begin with, like other changes; the person decides.
- Accepted points are added after the position's existing points. In a kept Word file (ADR 0016) each is a
  copy of the position's last bullet paragraph, so it has the same mark, indent and font.
- Whatever space is still left after the accepted points is taken up by the page fit as before.
- Limit: the count is an estimate (about 1.8 lines per point), and the agent may suggest fewer than allowed.
