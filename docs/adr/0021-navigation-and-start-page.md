# ADR 0021: Navigation down the side, and a start page

Status: accepted (2026-12-01)

## Context

The top bar listed Resumes, Profile, Jobs and Settings, and had a second Settings button beside it. The order
did not follow the work (describe a job, then find its resume), and the app opened on the resume list, so the
main task, tailoring a resume to a job, had no obvious starting point. The owner asked for different
navigation and chose a left side bar.

## Decision

- The places are listed down the left side with an icon and a label each, in working order: Home, Jobs,
  Resumes, Profile. On a window 760px wide or less the same list sits along the bottom.
- Settings appears once, as the button at the foot of the side bar (last in the bottom bar). It still opens
  the theme choices, with a link to the Settings page; it is no longer also a navigation link.
- `/` opens `/home`: one main button, **Tailor a resume**, which goes to the new-job form with the first
  field focused; the base resume; and the five most recent jobs with their match. Without a base resume the
  button asks for one instead.
- The side bar stays in view while the page scrolls. On a phone the bar along the bottom is fixed, so the page
  keeps scroll padding clear of it and the review's sticky bar sits above it.

## Consequences

- The start page reads the profile and the job list; it adds no API.
- The earlier note that the bar is not pinned (so it cannot cover focused controls) is met differently: the
  side bar does not overlap content, and the bottom bar is allowed for with scroll padding.

## Addition: the resume library is arranged by what each resume is for

- The base resume is pinned at the top. Under it each job lists the resumes made for it, newest first, with
  the day and time, numbered (v1, v2) when there are several, and the resume uploaded for that job if any.
  Everything else follows as "Other resumes".
- A search, a sort by name or the archive shows a flat list, each resume labelled with what it is for.
- Edit and Download (Word) are in view on each row; Rename, Duplicate, Archive and PDF are under More. Delete
  stays limited to archived resumes, with its confirmation.
- The Jobs module answers which resume belongs to which job (`GET /resume-links`), so the Resumes module still
  knows nothing about jobs. Arranged by job, the library reads up to 100 resumes at once so a job's resumes
  are not split across pages.


## Addition: a job's page in three parts, and a calmer look

- A job's page is split into tabs: **Match** (the score, what is covered, the gaps), **Tailor** (the resume
  for the job and the proposed changes) and **Job description** (the client and the job's own text). All three
  stay on the page and the ones not chosen are hidden, so nothing ticked or typed is lost by switching.
- It opens on Tailor when arriving to tailor or when changes have already been proposed, otherwise on Match.
  The chosen tab is kept in the address (`#tailor`), so a reload or Back returns to it. Analysing switches to
  Match, where its result is shown.
- Each requirement is one line; where it comes from opens on request.
- Short controls (a page count, a number of points, dates) sit beside their labels instead of filling a row.
- The colour wash behind the page is less than half as strong; buttons and cards are slightly rounder, the
  primary button is heavier, table headers stay in view and rows highlight under the pointer. All motion is
  off when the system asks for reduced motion.

## Addition: editing a resume in the app

The resume page was read-only and its button was labelled Edit. The owner asked for a real editor, knowing the
cost below.

- The resume page opens as it reads, with an **Edit resume** button (not offered for an archived resume). The
  editor covers the name, contact details, each section's heading, the summary, and every entry with its
  fields and points: add, change, reorder and remove. Adding or removing whole sections is not included.
- Nothing is saved until **Save changes**; it uses the existing `PUT /resumes/{id}` with `If-Match`, so a resume
  changed elsewhere is not overwritten (the person is told, and what they typed stays on the page). Leaving
  with unsaved changes, or removing an entry that has content, asks first. Blank points and empty entries are
  not saved.
- **Cost, accepted by the owner:** a resume that keeps the person's own Word file loses that formatting once it
  is edited here, because the edit cannot be written into their file; downloads then use the standard layout.
  The editor says so before anything is changed. Tailoring is unaffected: it still works inside the file.

## Addition (2026-12-03): sections, undo, and saving as you go
- Sections can be added, removed (asking first when they hold anything), moved and hidden. Every change is a
  step that can be undone and redone; typing in one box within a second is one step.
- Changes are saved a moment after typing stops (`Autosaver`, 1.5 s), so there is no Save button. What is sent
  is the tidied copy; the boxes keep what was typed, so nothing moves under the cursor. "Done" sends whatever is
  waiting and leaves only once it is on the server.
- When the server cannot be reached, the status says so (never "saved"), retries with a growing wait, and a
  copy is kept in the browser's storage. If the page closes first, that copy is offered back next time, with a
  warning when the resume has been saved since. Signing out removes every such copy from the device.
- A save refused because the resume changed elsewhere stops autosave and overwrites nothing; the person can
  load the latest version, giving up what they typed since.
- A resume that keeps the person's own Word file is the exception: any save gives that formatting up, so it is
  saved only when they choose "Save changes".
- Each save that changes the content makes a revision. Saving as you go makes more of them; trimming old ones
  is still an open issue.
- Earlier versions can be listed, looked at as they read, and brought back. Bringing one back is an ordinary
  change in the editor (its content replaces what is there), so it can be undone, is saved like any other
  change, and the versions since are kept. No version is ever altered.
- A preview of the resume as it reads sits beside the form on a wide window and behind a tab on a narrow one.
  It shows wording and order, not fonts or page breaks: those are in the download.
- Points, entries and sections can be dragged by a handle onto another of the same list. The handle is for
  the mouse and hidden from assistive technology; the Move up and Move down buttons remain the way to do it
  from the keyboard and on a touch screen.
- What the server says about a save is shown under the field, entry or section it is about, and tied to the
  field for screen readers; the rest is listed at the end of the form.
- The resume's own page now shows sections in the order the editor gives them (it used the stored order before).
