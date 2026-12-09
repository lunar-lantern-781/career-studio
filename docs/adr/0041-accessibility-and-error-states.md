# 0041. An accessibility and error-state pass over every screen

Date: 2026-12-09
Status: accepted

## Context
Accessibility had been checked feature by feature as each was built, with automated checks in most browser
tests. Milestone 4 asks for a pass over every screen, and for the error states of every screen to be looked at.
Feature tests wait for a page's content before checking it, so what a page shows before its data arrives, and
what it shows when the data never arrives, had mostly not been checked at all.

## Decisions
1. **One audit visits every screen** (`apps/web/e2e/a11y-audit.spec.ts`): thirteen screens for someone signed
   in and nine for a visitor, each in light and dark and at a wide and a phone width. For each: the automated
   WCAG 2.2 A and AA checks, exactly one main heading, a page title, one main region, a language on the
   document, and nothing wider than the window. A new screen is added to its list.
2. **The loading state of every screen is audited too**, by holding the server's answers back. This found the
   one real defect of the pass: eleven loading placeholders carried a label without a role, which assistive
   technology may not read and the rules forbid. They are now `role="status"`, so "Loading your job emails" is
   announced.
3. **Keyboard alone**: on the main screens the first Tab stop is "Skip to main content", using it moves focus
   into the page, and each of the next twenty-five stops has a name, a size on screen and a visible focus mark.
   This is an automated stand-in for a walkthrough by hand, which is still worth doing before release.
4. **The application has its own pages for when things go wrong**, where the framework's bare defaults showed before:
   - `not-found.tsx`: an address that is no page says so, with the ways back, and answers 404.
   - `error.tsx`: a page that fails while being drawn says it is a fault on our side and that what was saved
     is safe, takes focus, and offers "Try again".
   - `global-error.tsx`: the last resort when the frame around every page fails; a plain document of its own.
5. **Every screen that needs the server is tested with the server unreachable**
   (`apps/web/e2e/error-states.spec.ts`): it must keep its heading, say what happened in words, leave nothing
   looking as if it were still loading, raise no script error, and pass the accessibility checks. All eight
   screens already did.

## What this does not cover
- A walkthrough by a person with a screen reader (VoiceOver, NVDA) and with the keyboard on every screen.
- Zoom to 200% and 400%, and text spacing overrides.
- Reduced motion, beyond what the lessons already honour.
- Dialogs and menus opened on each screen are covered by their own feature tests, not by this audit.
