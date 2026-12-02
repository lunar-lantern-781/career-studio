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

## Addition: a chosen number of pages, and taking points out (2026-12-01)

Asked for by the owner after a tailored copy of a two-page resume ran a third of the way onto a third page.

- Each position has a page count for its tailored resume: one, two or three, or by default the length of
  the resume it is tailored from. That length is the PDF's page count, or for a Word file an estimate from
  the file's own text, fonts, margins and spacing (`DocxPages`): the count Word stores in a file was found to
  be stale ("1" for a two-page file), so it is used only when it says more than one.
- Length is budgeted in lines, counted in the standard layout at the design's own sizes. A resume with its
  own file is taken to fill its pages, so its tailored copy may have as many lines per page as the original
  and no more. New points are asked for while there is room; when there is none, one per position is still
  asked for.
- When the changes ticked by default would run over, the application proposes taking points out
  (`remove_bullet`): those covering fewest of the job's terms first, from older positions first, never one
  another change rewords, never an "Environment: …" line, and never leaving a position under three points.
  They are ticked by default and the person can untick any. If that is not enough a warning says so.
- The standard layout is fitted to the chosen count (`PageFit.Fit(…, wanted)`); when the text cannot be made
  to fit it, the nearest possible count is used.
- A closing "Environment: …" line that the reader took for a bullet point is recognised: new points go
  before it and take the style of the points, not of that line.
- Limits: for a person's own file the budget is an estimate, since Word's layout of it cannot be reproduced
  here; a copy can still come out a few lines over or under. The page estimate ignores multi-column tables
  and images.

## Addition: closing the gap in a person's own Word file (2026-12-01)

A tailored copy of an uploaded two-page file still ended several lines short. Opening the original in Word
showed that it ends about fifteen lines above the bottom margin itself, so matching the original's length is
not the same as filling the page.

- `DocxPages` now lays each paragraph's words on lines the way Word does (word by word, with the paragraph's
  indents and each run's font and size) and uses the true single-line height of Arial and Calibri. On that
  file its estimate of the free space was within about a point of Word's.
- The room on the original's last page, by that estimate, is added to the line budget, so more points can
  be suggested before anything is taken out.
- After the copy is made, a little space is added after every paragraph of text (never more than 3 pt each)
  to bring the text towards the bottom margin. A line and a half plus 0.5% of the length is held back, so
  an error in the estimate does not push a line onto a new page. On that file the gap went from about
  fifteen lines to about two, checked in Word.
- It remains an estimate. Only the standard layout, which the application lays out itself, ends exactly on
  the bottom margin.

## Addition: a straight right-hand edge, and points of at most two lines (2026-12-01)

- Running text (paragraphs and bullet points) is set flush with both margins: `jc=both` in the Word file, and
  in the PDF each line but a paragraph's last is spread word by word to the right margin, each word still
  written with its space so extracted text is unchanged. Headings are not justified. In a tailored copy of a
  person's own file, paragraphs long enough to wrap that were left-aligned are justified too. Checked in Word
  on a one-page sample: same 48 lines, same last line, 19 lines ending on the right margin as in the PDF.
- An experience point may not run past two lines. The limit is a number of characters: worked out from the
  person's own Word file (page width, indent and font size of its longer paragraphs) when one is kept,
  otherwise from the standard layout. The agent is told the limit and which existing points are over it, and
  asked to shorten those keeping their facts. The application refuses a new point over the limit, and a
  reworded one that is over it unless it is at least shorter than before. It is a character count, so a point
  of unusually wide or narrow letters can still land a word over or under.

## Addition: judging length in the person's own file (2026-12-01)

A resume set to two pages came out at two pages and seven lines. Two things were wrong.

- Removals were chosen by counting lines in the standard layout, which is only a rough stand-in for the
  person's own file, and stopped at a cap of fifteen. Now, when the resume has its own Word file, each
  candidate is written into a copy of that file in memory and its length is taken from `DocxPages`; points
  are taken out until that fits the pages, less one line. The cap is twenty-five.
- The file being tailored was itself a few lines over two pages (it was an earlier tailored copy, uploaded
  again). Treating "no longer than the original" as fitting carried that overrun into the copy. The limit is
  now the page itself, whatever the original's length.

Checked in Word on that job: the earlier copy was 3 pages (7 lines on the third); after the first fix
3 pages (2 lines); after the second, 2 pages ending about two lines above the bottom margin. The estimate
for the three files was 2.09, 2.03 and 1.99 pages, so it tracks Word to within a line or two here.

When the person accepts a different set of changes from the one proposed, the result is measured again
and a warning says so if it is estimated to run past the pages.
