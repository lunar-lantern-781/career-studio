Signal: a crisp graphite-and-jade workspace where your fit glows green and anything waiting on you glows apricot.

## The idea
- Polished SaaS (Linear/Vercel precision) without the purple: spruce-tinted neutrals, one jade accent that only ever means "fits / go", one apricot accent that only ever means "waits for you / gap". Colour carries product meaning, not decoration.
- Geist + Geist Mono (OFL, self-host woff2, ~90 KB for 2 weights each). Mono for every number: match %, pay, counts, tallies.
- Glass only where it earns it: the sticky top bar, the phone tab bar, and the floating hero layers. Everything else is solid cards with a 1px line and a soft long shadow; in dark mode a faint inner top highlight replaces the shadow.
- Glows are two very low-opacity radial washes at the top of the page (jade right, apricot left). No blobs, no gradient text. The only gradient lines are a 2px jade-to-apricot hairline on the Tailor sheet, the resume preview and under the hero headline: the "job to resume" signal.
- Tabs are a pill track (segmented control); the active tab carries its count in a jade badge. Sections stay in tabs or columns.
- Motion: 160 ms hover/press, 240 ms tab fade, hero layers rise in staggered and drift 6 px apart on hover. All off under reduced motion.
- Dark mode: `?dark` on any page (or the toggle). Deep spruce-black, mint primary with dark text, resume paper stays light so the product's output is the brightest object on screen.

## The hero
A layered, floating product preview built in HTML/CSS/SVG: a glass job card (Northwind Freight, keywords highlighted jade, the Kafka gap apricot) sits behind; the tailored resume (real diffs: struck words, inserted words, "Moved up", the Kafka question waiting for a yes or no) sits in front; a glass match card (SVG 82% ring, three checks, one gap) floats over the right edge. Under it, pill tallies: 3 reworded, 1 moved up, 1 waits for you, 0 made up. On phone it collapses to a match strip over the resume, below the main action.

## Risks
- Glass + backdrop-filter costs paint on low-end Android; fall back to the solid surface under `@supports not (backdrop-filter)` and on `prefers-reduced-transparency`.
- Jade-on-white is near the AA line in places: the primary gradient's light stop is 4.9:1; do not lighten it. The brand mark is 3.2:1 (logotype, decorative).
- "SaaS polish" can drift generic if the jade/apricot meaning is diluted; keep accents tied to fit and to "waits for you" only.
- The hero is hand-composed with absolute positions; it needs one rule set per breakpoint (desktop, tablet single column, phone strip) and real data must keep line lengths similar.
- Chromium full-page screenshots can drop backdrop-filter layers; screenshots here are taken at full height instead.

## Build size: M
Tokens and component restyle are mostly CSS variables over the existing structure (S); the hero composition, pill tabs, ring score, glass bar/tab bar and dark-mode pass bring it to M. Self-hosting Geist adds two font files.
