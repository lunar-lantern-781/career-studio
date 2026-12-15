Career Studio as a warm, tidy desk on a sunny morning: cream paper, five pastels that each mean one thing, and one persimmon button that says "start here".

## The idea
- **Calm, then clear.** Warm cream ground, white cards with 24 px corners and soft warm shadows; colour is never decoration alone. Each pastel has one job: peach = where you are / the open task, mint = you have it, sky = information, butter = waits for you (gaps, the Kafka question, reminders, pay), rose = delete only. Gaps are butter, not red, so a missing skill reads as "a question for you", not a failure.
- **One loud thing per screen.** Persimmon (#C4472D, white text 4.9:1) is only the main action; Search is ink; everything else is a white pill button that lifts 1 px on hover and sinks on press.
- **Friendly, not childish.** Own hand-drawn line icons (1.75 stroke, round caps, wobbly curves) in nav, phone bar and the three steps; initials avatars in pastel tiles for companies and contacts; no mascots, no emoji, no gradients except the flat two-colour match ring.
- **Type:** Plus Jakarta Sans (self-host, OFL), 800 for display with tight tracking, 450 body; mockups use Avenir Next as the stand-in. Navigation is unchanged (top bar with icons; phone: floating rounded bar of 4 + More). Tabs are soft pill tracks; new sections go in tabs or a side column (My jobs sheet, Network contact columns, Find jobs source rail).

## The visitor home hero (showpiece)
Left: "A resume written **for each job**", the last words in persimmon on a hand-drawn butter underline, then the lede, the big Tailor button and the "no job yet" search in its own card. Right: a 40 px-rounded peach stage with flat butter, mint and sky shapes, the original resume peeking from behind, a pencil and a squiggle doodle, and the tailored sheet tilted 1° on top. The changes are the illustration: struck words in rose, new words on mint, "Reworded" in sky, "Moved up" in mint, the Kafka line as a butter note that waits for a yes or no, and tally stickers "3 reworded · 1 moved up · 1 waits for you · 0 made up". On hover the sheet settles straight. Below the fold, the five tabs sit in a centred pill track; the closing call is a mint band with a paper-plane doodle.

## Checks (Playwright, measured)
All 5 screens at 1440×900 light and dark and 390×844 light: no sideways overflow, 0 text-contrast failures (AA). Main action above the fold everywhere except two phone screens where the first field is the top item instead: Find jobs (search form first, listing's Tailor button below) and Network (contact strip and Where it stands first, Write it below).

## Risks
- Pastel tints must stay semantic; if teams start using them for decoration the meaning collapses. Lock the five meanings in components.md.
- `color-mix()` and `:has()` are used (radio pills, translucent bar): fine in current Chrome/Safari/Firefox, needs a check against the app's browser floor.
- Avenir Next is only on Apple devices; the real build must self-host Plus Jakarta Sans (two weights files, ~60 KB woff2) or the look goes generic on Windows.
- Tilted cards and doodles are hero-only; spreading them into app screens would turn it childish.
- Sticky Tailor sheet footer on My jobs depends on `overflow: clip` (not hidden).

## Build size: M
New token set and one CSS layer over the existing components; three new small pieces (icon set, initials avatar, match ring) and the hero stage. No structural or content change: every control and text is the round 1 base.
