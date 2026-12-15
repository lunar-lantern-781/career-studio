# Direction B: Marked listings (the classifieds page)

Pitch: a dense, fast job-hunting desk where the highlighter marks what is yours.

**The idea.** The job hunt is going through a lot of listings, the way people once went through the classifieds with a highlighter.
The design is newsprint, black type, condensed headings, mono figures and ruled rows. One yellow mark means "this one is for me": the current place, the chosen source, your top skills, the match score, changes in your resume.

**Who it is for and why it fits.** For active seekers who go through many listings a day and want to compare pay, place and fit at a glance.
It turns Find jobs into a real working surface (search and sources in a left column, results as rows with pay and posted time aligned) and keeps the same honesty story (highlighted insertions in the hero).

**What changes most for the user**
- Find jobs on desktop: a two-column page. On the left are the search fields and the sources as a vertical list with counts (today a wrapped tab row). On the right is one compact row per job with the three actions stacked. About twice the listings above the fold compared with today.
- My jobs: the history is a ruled ledger with one line per job (status, match, Delete aligned) beside the Tailor sheet.
- The black masthead bar has the current place highlighted. Hierarchy comes from 1px and 3px rules instead of cards.
- Visitor home, phone bar, sheet and moved items: as in A (shared base). See `../a/notes.md`, "Where things moved".

**Main action per screen:** same as A, measured within the first viewport at 1440×900 and 390×844.

**Risks**
- Density can feel like work to a first-time or stressed visitor. The visitor home stays airy, and only signed-in screens are dense.
- Yellow is used only as a background behind black text (AA measured). Yellow text on a light page must never ship. The token rule is in tokens.json.
- Condensed display faces need a real font. The fallback (Avenir Next Condensed) exists only on Apple systems, so Archivo Narrow must be self-hosted.
- In dark mode the primary buttons turn yellow, which is louder than light mode. Judge it on the screenshots.

**Build size: M (slightly above A).** Same token and primitive work as A, plus two layout changes: the Find jobs left column and listing rows, and the My jobs ledger rows. Three self-hosted fonts. No API or flow changes.
