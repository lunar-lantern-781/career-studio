# ADR 0046 — Seeing the tailored resume before downloading it

Status: accepted · 2026-12-11

## Context
"Create and download" made the tailored resume and downloaded the file in one step. The first time a person
saw the result was in Word, and changing anything meant finding the resume in the library and opening the
editor. The owner asked that the resume be shown before it is downloaded, with a way to add or change
something there, without much scrolling. Asked how the changing should work, the owner chose a quick edit
beside the preview (over opening the full editor, or describing the change in words to the AI).

## Decision
- **Creating no longer downloads.** The button is "Create and preview". The resume is made exactly as before;
  the file is fetched when the person chooses Download, in the format chosen there.
- **The preview is the first thing under "Tailored resume"**: the resume as it reads on one side, and on the
  other the things people change at this point: the summary, the skills (as a line of text, separated by
  commas), and the points under each position and project, each of which can be reworded, removed or added
  to. Each part folds; the summary and the first position start open. On a wide screen the two sides scroll
  on their own and stay on screen together; on a narrow one they take turns, the preview first.
- **The preview follows what is typed. Saving is the person's act**: "Save changes", or a download, which
  saves first and goes ahead only if that worked. It is not saved as typed, for the reason the editor gives:
  a saved change cannot be written into an uploaded Word file, so the Word download then uses the standard
  layout. Where that applies the panel says so before anything is saved, and "Preview the Word file" still
  shows that file exactly.
- **It uses what exists**: the editor's own document operations and tidy-up before saving, the same save
  call with the same guard against a change made elsewhere, and the same sheet the editor previews with.
  Nothing on the server changed. Everything else (contact details, dates, education, a new position) is one
  link away in the full editor.
- **The download does not depend on the preview.** If the resume cannot be read for the preview, the page
  says so and the download is still offered.

## Consequences
A tailored resume now takes two clicks to download instead of one. The preview is the standard sheet, not the
Word file: for a resume that keeps an uploaded file's formatting it shows the words, not that layout. Leaving
the page with unsaved changes asks first. The job form's one-go run still names its last step "Create and
download the resume"; that run ends at the review, as before.
