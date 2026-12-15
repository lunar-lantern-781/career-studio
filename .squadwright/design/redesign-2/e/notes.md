Calm, bright and exact: big confident type on white, one evergreen accent, and a tailored resume that floats in front of the job it was written for.

## The idea
- Apple-like restraint: white (light) or near-black (dark), grey canvas in the app, white cards with hairline-plus-soft shadows in three steps (rest, raised, floating). No borders on cards, no boxes inside boxes.
- One accent, evergreen `#0a7d5a` (mint `#3ccf98` in dark): primary buttons, inserted words, the match ring, focus. Everything else is ink and greys. Secondary emphasis (search button, active filter) is ink, not a second colour.
- Type: Geist, self-hosted (OFL); mockups use the system face (SF). Hero 68/650 at -0.042em, page titles 44, tabular numbers.
- One control language: pill buttons, 10 px fields with a focus halo, one segmented control for every tab row (home, job, network), pill chips.

## The hero
- Three layered sheets in HTML/CSS: the job posting (title, company, the skills it asks for) tilted at the back, the original resume behind, and the tailored resume in front with its real changes (struck words, inserted words, the Kafka question set apart). An 82% match ring floats on the corner. A soft blurred field of green, peach and sky sits behind it; in dark mode it dims to a faint glow.
- Under it, the tally (3 reworded, 1 moved up, 1 waits, 0 made up) in big tabular numbers with hairline separators.

## Screens
- Find jobs: search in one raised card, source filters as pills (ink when on), listings as one grouped card with hairline rows.
- My jobs: history as a grouped list; the Tailor panel is the floating layer (deepest shadow), sticky footer with the primary action.
- Job match: 82% inside a conic ring; Have and Gaps as two cards side by side.
- Network: contact list as a grouped card with an evergreen tint on the selected person; message card beside notes and reminders.

## Risks
- Calm can read as "another Apple clone" if the hero layers are cut; the stack and the ring are the identity, keep them.
- `backdrop-filter` on the bar and tab bar costs paint on low-end phones; fall back to a solid bar.
- Input borders are `#8e8e93` (3.3:1) to meet non-text contrast; lighter borders would look prettier and fail AA.
- Two filled-colour actions can appear on one screen (green primary, ink search); keep ink for search and filters only.
- Measured: no text contrast failures, no sideways overflow, main action in the first screen on every page at 1440x900 light and dark and 390x844.

## Build size
M. Tokens and the shared control set (buttons, fields, segmented tabs, cards, chips) are one pass; the hero stack and the match ring are small self-contained components; Geist woff2 files to self-host.
