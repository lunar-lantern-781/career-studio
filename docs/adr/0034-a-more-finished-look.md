# ADR 0034: A more finished look, as one layer of styling

## Status
Accepted for the first round (2026-12-08). Further rounds are listed, not yet done.

## Context
The owner asked for the application to look "a little premium throughout", and in particular for links to be
shown in a better way. Looking at the main pages, the layout and colours were sound, but the details were the
browser's defaults: every link the same heavy underline whatever it was for, flat buttons, one flat shadow,
plain focus outlines, and lesson cards where only the title could be clicked.

## Decision
- **One layer at the end of the stylesheet**, changing how things are drawn and not what a page contains or how
  it is laid out. It uses the theme's tokens, so every colour theme and both modes are covered. It can be
  removed in one piece.
- **Links in three kinds.** In a sentence: a fine underline that firms up when pointed at. Taking you somewhere
  (a lesson, a list): a soft pill with an arrow that moves (`.link-go`). Leaving the application (a new tab): a
  small marker after it. Arrows are drawn as shapes, not characters, so they are not read out as part of the
  link's name.
- **A lesson in a list is clickable as a whole card**, with an arrow at its edge; the keyboard focus ring is
  drawn round the card.
- **Buttons** get a lit face, a soft coloured shadow and a one-pixel lift on hover; the border that makes a
  button findable is kept at its earlier strength. **Fields** get a soft ring when in use. **Cards** get a
  three-layer shadow and rounder corners. Headings are set a little tighter.
- **Type**: Inter where the device has it, otherwise the system font as before. No font is downloaded.
- **Motion** only where it is welcome (`prefers-reduced-motion: no-preference`), and never more than a short
  fade or a pixel or two.

## Round two: background strength and richer themes
- **Background colour is a choice of its own** (Settings, Theme): Subtle, as before; Medium; Rich. It only
  scales the theme's colour wash (`--wash-strength`), so it works with every theme and mode. Plain has no
  colour to strengthen, so the choice is switched off there and says why.
- **Three richer themes**: Midnight (deep navy, violet glow), Sand (warm cream and gold), Graphite (neutral
  greys with one bright accent). Unlike the first five, these tint the page itself, its cards and its borders,
  with a light and a dark set each, because a theme that only changed the accent did not read as a different
  theme. Text colours are not changed, so contrast is as before.
- Every theme in both modes is checked for accessibility at the richest background, where text on the page
  itself has the least contrast to spare.
- The settings panel had grown taller than the window; it is now kept inside it and scrolls within itself.
- Kept in the browser like the other theme choices: it is a preference of the device, not of the account.

## Round three: the start page
The owner found the start page flat and asked for it to be redesigned with 3D animation.
- **A hero at the top**: the greeting, the one main thing to do, and a picture in depth: a resume, a job match
  and a lesson as three panes of glass floating at different distances, which lean towards the pointer. The
  match shown is the person's latest analysed job, when they have one. The hero is dark in every theme, like
  the stage in the lessons, and takes its colours from the theme.
- **Four tiles** for where to go (search, saved jobs, courses, resumes) that tip and lift when pointed at.
- **The cards below arrive** one after another when the page opens.
- The picture is decoration: hidden from screen readers, still for anyone who has asked for less motion, and
  left out below 860 pixels wide, where the hero is text and button only. As elsewhere it is CSS (perspective,
  transforms, keyframes) with a few lines of script for the lean, not a 3D engine.
- Everything the page held before is still there under the same headings; the page's only heading of the
  first level is now inside the hero.

## Round four: the way out, the first visit, the first day
- **Sign out is in the side bar**, with who is signed in, always in view. It had been at the foot of the
  Settings panel, under the theme choices, which had grown long. On a phone, where there is no side bar, the
  account heads the Settings panel. It is shown only to someone signed in to an account.
- **The introduction for a visitor** has the same hero and picture as the start page, and lists everything an
  account gives (tailored resumes, job search, match, replies, interview preparation, courses): before, it
  spoke only of resumes. Its wording, buttons and free try are unchanged.
- **A new account is shown its first four steps** on the start page, ticked off as they are done: say what
  you do, add your resume, add your first job, take your first lesson. Saying what you do comes first, because
  the jobs, courses and interview preparation offered all follow from it (ADR 0035). The list goes away when
  all four are done. It is worked out from what the account already holds; nothing new is stored.

## Round five: the places along the top
The owner preferred a bar along the top to the one down the left side.
- On a wide screen the same header lies across the top: the name, the six places, and at the right the
  account (who, and Sign out) and Settings, whose panel now opens downwards. The page has the full width
  (1,200 pixels at most, from 1,100). It stays in view as the page scrolls; things that stick to the top of
  the window (table headings, the resume preview) stop below it.
- As the window narrows, the email goes first and then the name, so the places always fit.
- Profile and Settings are icons at the right-hand end, at the owner's request: Profile is set apart from
  the places because it is about the person, not somewhere to work. Each keeps its word as its name for screen
  readers and as a tooltip.
- **Profile and Settings are for someone signed in** (or a copy with no sign-in). Anyone else is shown one
  small button in their place: Theme, with light, dark or the system's and nothing more. Colour themes, the
  background strength and the rest of Settings belong to an account. Until the page knows who it is, the
  smaller one is shown. The profile's address still explains itself to a visitor who goes there directly.
- On a phone nothing changes: the places stay along the bottom, in reach of a thumb.
- It is styling only: the header's markup, its order for the keyboard and its names for screen readers are
  the same. This supersedes the side bar of ADR 0021 for wide screens.

## Round six: the person's own menu
- Signed in, the round icon at the right opens a menu: who is signed in, My profile, and Sign out. The pill
  that showed the email and Sign out in the bar is gone, and Sign out is no longer repeated in Settings on a
  wide screen. On a phone Profile stays among the places along the bottom, and Sign out heads Settings.
- A message that asks for an account ("The free try has already been used…") is followed by both ways forward
  as links, create an account or sign in, wherever it can reach someone who is not signed in (`Says`). Where
  those two are already buttons directly under the message, they are not repeated.

## Round seven: the Learn pages
The owner asked for the course pages to be looked at and redone if needed. They were plain beside Home: a
heading, flat cards told apart only by a coloured line, two buttons of equal weight on each, and a progress strip.
- **A dark banner tops both pages**, the same stage as Home's. On the list of courses it says how many courses,
  lessons and hours there are (and how many this person has finished). On a course it carries the course's
  picture, what there is in it, the person's progress with a bar, and the one way in.
- **Each course has a picture and a colour of its own** (`courseLook.tsx`), the same on its card and its page.
  The colour used to depend on where the card fell in the list, so it changed when the order followed the profile.
- **A course card has one main button** (start or continue) and a quieter link to the list of lessons.
- **A lesson in a course shows its state**: an empty ring for new, a dashed one for begun, a tick for done; the
  one to take next is outlined. A module with nothing written yet steps back and is marked Coming.
- **A correction**: a course told someone without an account that progress was "Saved to your account". It now
  says it is kept in this browser, and that an account keeps it everywhere.

## Round eight: a stage with depth for every lesson's picture
The owner asked how lessons could keep up with sites that show a request travelling from the user to the
server in 3D, and to see what those sites do. Read on 2026-12-08: samwho.dev (load balancing, memory),
ciechanow.ski, VisuAlgo, the DNSimple comics, ByteByteGo, Josh Comeau's 3D button and the react-three-fiber
introduction. What they show: the best-known explainers of request flow are flat animated diagrams made
interactive; true 3D appears where space itself is the subject; and a convincing "3D" look is often made with
ordinary styling. Three ways were put to the owner (a drawn stage with depth; a real 3D engine; flat with more
interaction), and the first was chosen.
- **The picture for a step is now a stage** (`Scene.tsx`, the `.scene-stage` styles): dark in every theme like
  the stage for algorithms, a floor grid that recedes, the picture leaning away, each part a block with a top,
  a side and a shadow in the colour of its kind, lines that glow on the floor, and what travels drawn as a lit
  packet with a tail that turns to face where it is going. An overloaded part throbs; one just added arrives
  with a ring.
- **No 3D engine.** It is the same drawing from the same data, so nothing more is downloaded, it works on a
  phone, the words for screen readers are unchanged, and people who ask for less motion get it still.
  A scene the learner can turn round would need one (about half a megabyte, and each scene built by hand).
- **Two older faults on a phone were found while looking and fixed**: a lesson's words were squeezed into a
  strip 26px wide beside the picture (a wide-screen rule written after the narrow one), and the page scrolled
  sideways (words kept for screen readers in the row of steps were not clipped by it).
- Also fixed in this round: a link drawn as a filled button lost its text on hover (it took the link colour).

## Round nine: the name leads home, and the sign-in pages have the bar
- The application has a logo, a small mark ("CS") beside the name, in the bar and in the strip that carries it on
  a phone. Clicking it leads to the start page from anywhere, as a site's logo does, so "Home" is no longer
  among the places. The owner tried it as a link and as a button first and asked for neither: it has no
  border, no surface and no underline, only a pointer and a slight fade when pointed at. (It is a link
  underneath, since it goes somewhere, and says where to a screen reader.)
- The sign-in, sign-up and password pages sit inside the same shell as every other page, so they have the bar
  (for a visitor: Home, Find jobs, Learn and the theme button). They had been bare cards with no way on for
  someone who decided not to sign in. The card's own copy of the name, and a "Back to Home" arrow that was
  added to it first, are gone: the bar does both.

## Not done (candidates for the next rounds)
- Page headers with an icon and a short summary strip; empty states with a picture and one clear action.
- The job page and the profile, which are the densest pages, restyled section by section.
- Tables (history, resumes) as cards on narrow screens.
- A dark-mode pass: the shadows and the washes were tuned in light mode.
- Shipping the Inter font with the application so that everyone sees the same type.
