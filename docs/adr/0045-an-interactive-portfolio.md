# ADR 0045 — An interactive portfolio

Status: accepted (first slice) · 2026-12-10

## Context
The owner asked for a portfolio built "in a new way": animations that follow the cursor, and a page that is
"literally a website" rather than a document. The three designs of ADR 0042 are all one column of text.

## Decision
- **A fourth design, `interactive`, beside the other three.** Nobody's existing page changes; it is chosen in
  the editor like any design, and uses the same content, the same rules about what is public, and the same
  address.
- **It is a small website of its own.** The name fills the first screen; a menu of the page's sections
  follows the reader down, marks the section they are in, and shows how far they have read; projects are
  cards; experience is a timeline; the page ends on a "Get in touch" band. It is the full width of the
  window, where the other designs are a column.
- **What follows the pointer**: a soft light under it across the page, a ring that trails it and grows over
  anything that can be pressed, coloured shapes behind the name that drift against it, project cards that
  lean towards it with a highlight under it, and buttons that are drawn a little towards it. Sections glide
  in as they are reached. The pointer itself is left alone: hiding it makes a page harder to use.
- **All of that is decoration over a page that is complete without it.** The whole page is in the server's
  first answer. Nothing is hidden waiting for a script: the "glide in" state exists only under a mark the
  script itself sets. A reader who asked for less motion gets none of it; a reader with no pointer that
  hovers (a phone) gets the gliding but nothing that follows a pointer. Without scripts the page is all there.
- **No library.** It is one component and plain CSS: pointer positions are written into CSS variables and the
  stylesheet does the rest. Nothing is added to what a visitor downloads on other pages.
- **The same safety as every design**: what was typed is text, never markup; a link is made only from an
  ordinary web address; hidden items are not sent.

## Not built yet
A photo or pictures of projects (waiting on ADR 0042's photo); a choice of colours for the page (it takes the
site's); more than one layout of the first screen.

## Consequences
The page takes its colours from the reader's own theme and light or dark setting, not from a choice of its
owner's. The editor's preview shows the design in a box, where the menu does not stick and there is no ring;
the public address is where it is seen as intended.
