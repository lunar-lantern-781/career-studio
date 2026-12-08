# ADR 0016 — Tailored resumes keep the formatting of the uploaded Word file

Status: accepted · 2026-12-01 · the person chose "exact original look" over "similar style" or "same file type only"

## Decision
When the base resume came from a Word (.docx) upload, that file is **kept** with the base resume, and a
tailored resume's Word download is **a copy of that file with only the accepted changes made inside it**.
Fonts, spacing, layout, headings, tables and everything else are the person's own. Without a kept file,
and always for PDF downloads, the standard layout of ADR 0015 is used.

**Keeping the file.** `ResumeSourceFiles` holds one file per resume, tied to the **revision** whose
wording it contains. It is attached automatically when a Word upload is saved as the base resume, and
can be attached, replaced or removed later from the profile (`POST/DELETE /resumes/{id}/source-file`).
Only .docx is accepted (same size and archive limits as resume uploads), and a file in which none of the
resume's bullet points can be found is refused as the wrong document. Once the resume's content changes,
the file no longer matches its revision and is ignored.

**Making the tailored copy** (`DocxTailor.Apply`), when a proposal is applied:
- it compares the base content with the tailored content, and for each difference finds the paragraph in
  the file by its text (letters and digits only, so bullet marks, spacing and punctuation do not matter);
- reworded bullets and summary: the paragraph's text is replaced; a hand-typed bullet mark stays, and the
  new text takes the formatting most of the paragraph had (not that of a bold opening word);
- skills: a one-line list ("Label: a, b, c", with `,` `|` `•` `·` `;` or `/`) is rewritten in the new order
  keeping its label and separator; a one-per-paragraph list is rewritten in place, new items added after the last;
- paragraphs inside tables and text boxes are found too. Nothing else in the file is touched.

**All or nothing.** If any accepted change cannot be placed with certainty (the paragraph is not found
because the file words it differently, or the skills are laid out in a way that cannot be rewritten
safely), no edited file is kept: the tailored resume uses the standard layout, and the page says so. A
file that looked right but silently lacked an accepted change would be worse than a plain one.

The result is stored as the tailored resume's own source file, and `TailoringDto.originalFormat` records
the outcome (`true` kept, `false` could not be kept, `null` nothing was uploaded).

## Why not the alternatives
- *Copy the style only* (fonts, sizes, order): works for PDFs too, but looks similar, not identical.
- *Convert the edited Word file to PDF*: needs Word or LibreOffice on the server.

## Limits
- **PDF uploads** cannot be edited, so their tailored copies use the standard layout. Uploading the Word
  version of the same resume is the way to keep its look.
- **PDF downloads** are always the standard layout, even when a Word file is kept.
- Wording that spans several paragraphs (a summary with line breaks) is not attempted, so such a change
  falls back to the standard layout.
- If the AI reader corrected or reworded a line while reading the upload, that line no longer matches the
  file; a change to it cannot be placed and the copy falls back.
- The kept file is stored in the database unencrypted, like the rest of the resume (see open issues).
- Duplicating a resume does not copy its file.

## Addition (same day): PDFs are kept too, and the kept file can be previewed
- **PDF uploads are now kept as well**, so the person can look at what they uploaded and download it again
  unchanged (a PDF download of that resume returns their file). A PDF still cannot be edited, so tailored
  copies of it use the standard layout; the page says so and suggests the Word version.
- **Preview before downloading.** `GET /resumes/{id}/source-file/content` returns the kept file to its owner
  (inline, `no-store`, type decided from the bytes). The web app shows it on the page in three places: in
  the upload review (from the chosen file itself, before anything is saved), on the profile's base resume
  card, and in a resume's Download section (which for a tailored resume is the tailored copy).
- A PDF is shown by the browser's own viewer from a blob URL. A Word file is drawn in the browser by
  **`docx-preview` 0.4.1** (Apache-2.0; needs `jszip` 3.10.1, MIT), loaded only when a preview is opened.
  Nothing is sent anywhere to be converted. Links inside a previewed Word file are made inert unless they
  are http(s) or mailto links. The preview is a browser rendering: close to Word, not identical to it.
- **Upload another.** The base resume card's "Upload another file" replaces the kept file; it must still
  be the same resume (a file in which none of the base resume's lines are found is refused). To change the
  resume itself, upload it on the profile and save it as the base resume again.

## Addition: lining up hand-typed bullet points (2026-12-01)

A tailored copy is no longer identical in look to the upload in one respect. Where a bullet point's mark was
typed by hand ("• " followed by the text) in a paragraph with a hanging indent, the space after the mark is
replaced by a tab, so the first line of the point starts exactly where its wrapped lines start. In the file
that prompted this the typed mark was about 2 pt narrower than the indent, which showed as a ragged left edge.
It is only done when the indent is clearly wider than the mark (so the tab cannot overshoot), never to real
Word lists, and never to the stored upload itself: downloading the base resume still returns the file as
uploaded. Checked in Word on that file: all 45 multi-line points start their first and following lines at
the same position, and the page count did not change.
