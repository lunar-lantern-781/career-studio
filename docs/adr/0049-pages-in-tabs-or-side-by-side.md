# 0049: Pages in tabs or side by side, not one long column

- Status: accepted
- Date: 2026-12-12

## Context

The owner asked that no page be one long scrolling column: a section added at the bottom of a page is easily
never seen. Several pages had grown that way: the Portfolio editor (seven stacked sections), the Profile (four
cards to read, five to edit), Settings, and My jobs once interview preparation was added to it.

## Decision

A page with several parts shows them as **tabs** (one part at a time) or **side by side** (columns on a wide
screen), whichever suits the parts:

- **Tabs** where the parts are separate tasks: My jobs (Tailor a resume, History), Interview prep (New
  preparation, My preparations), Settings for the owner (Account, Job sources, AI usage), the Portfolio editor's
  parts, and the Profile form (Resume, About you, Target role, Suggestions, Skills).
- **Job emails** in tabs (Found in your email, with a count of new ones; Connect; Automatic; What is kept), with
  **Check my email now** moved to the page head so it is at hand whichever tab is open. Forwarding and Gmail sit
  side by side on Connect, the automatic replies and the morning email side by side on Automatic.
- **Side by side** where the parts are read together: the Portfolio form beside its live preview (from 1200
  pixels wide; narrower, Edit and Preview choose which), the saved Profile (the short facts on the left; Skills
  and details for recruiters on the right, from 1000 pixels), and Settings for everyone else.

Rules that come with it:

- Tabs follow the WAI-ARIA tabs pattern (arrow keys, Home and End), and a hidden part stays in the page, so what
  was typed in it is kept when another tab is looked at.
- A problem found on saving opens the tab it is in and focuses the field.
- A side-by-side pair is used only where both columns keep a usable width. The Profile's skills table did not
  (its name boxes were squeezed), so Suggestions became a tab of its own instead of a column beside it.
- Text that pointed "above" or "below" now names the tab.
- A long list inside one tab (many skills, many projects) still scrolls with the page; the save bar stays pinned
  at the bottom of the window.

## Also fixed

- Tab rows were 1 pixel taller than their box, which gave them a small vertical scrollbar: they now never scroll
  up and down, and slide sideways without a visible scrollbar on a narrow screen.
- A button lifts 1 pixel on hover. A pointer resting on its bottom edge then left it, it dropped back, and the
  hover started again: a flicker. A strip the height of the lift under a hovered button keeps the pointer on it.

## Consequences

- Each new section goes into a tab or a column, never below the rest of a page.
- Tests reach a field through its tab, which states where the field lives.
