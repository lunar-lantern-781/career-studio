# Build notes, developer 2, Sprint 02

## Story 6 part 1: CSS layers (m9), no visible change

### What changed
| File | Change |
|---|---|
| `globals.css` | Everything wrapped in `@layer legacy`. The order `@layer legacy, base, shell, screens;` is declared at the top of every `d-*.css` too (first declaration wins, so it holds whichever file loads first). The two `.doc-page .docx-wrapper` rules sit after the layer, unlayered on purpose: the docx-preview library injects its own unlayered `.docx-wrapper` styles and these must keep beating them by specificity. 274 declarations removed that a same-selector rule in a later layer always overrides (59 rules emptied). |
| `d-shell.css` | Wrapped in `@layer shell`. Receives the learn-course hover transition (see "Cross-layer flips"). |
| `d-screens.css` | Wrapped in `@layer screens`. 41 of the 46 repeated selectors folded (349 to 306 rules). Receives the three Edit/Preview `display: none` rules and the slim job-page status select. |
| `d-legal.css`, `d-profile.css` | Not mine, wrapped in `@layer screens` so they slot into the order. **Rule for every new CSS file: wrap it in `@layer screens { ... }`; an unlayered rule beats all layers.** |

### The one trap: layers invert specificity across files
Before, `globals.css` rule `.a .b` (higher specificity) beat `d-shell.css` rule `.b` (lower). In layers the later layer wins whatever the specificity. Found by the comparison and fixed by moving the winning legacy declaration into the later layer, after the rule it used to beat:
- `.tabs.edit-panes`, `.tabs.pf-panes`, `.tabs.tp-panes` (`display: none` on wide screens) now in `d-screens.css`. This is the cause of the `editor.spec:154` and `portfolio.spec:17` failures the trust developer saw (the Edit/Preview switch stayed visible).
- `.learn-courses li.learn-course` hover transition now in `d-shell.css` (beat `.is-row`).
- `.job-quick-status .input.stage-select` now in `d-screens.css` (beat `.input.stage-select`).
- Folding: moving a later rule up to an earlier one flipped base-versus-media order in six selectors; those stay as two rules (`.find-form`, `.find-tabs .tabs`, `.jobs-panel .jobs-panel-head`, `.job-quick-status`, `.match-ring`, `.match-ring .score-number`; 5 selectors remain repeated, all with a reason). Only same-selector rules with nothing conflicting between them were merged.
- Not found, nothing to remove: the `.is-row .row-main` "static" workaround and any `.btn` position fight are no longer in the tree.

`!important` (8 in `globals.css`, none elsewhere): all stay in the first layer; none competes with an `!important` in a later layer, so they win exactly as before. `next/font` is not affected (its `@font-face` and variable class do not clash with layered rules). Third-party: only docx-preview (handled above).

### Proof of no change
`.squadwright/design/tools/css-diff.mjs` (committed). Loads 20 screens (Home, Find jobs and the listing page, My jobs with the Tailor sheet, the job page and all its tabs, Network, Profile, Resumes and the editor, Settings, Learn, Portfolio, Interview prep, Job emails, visitor Home, Sign in) plus every tab of 7 of them, at 1440 and 390 wide, light and dark: 212 views. For each: computed style (about 150 properties plus the box) of every visible element and its `::before/::after`, and a full-page screenshot.
- Run on two builds from one snapshot of the working tree (so other developers' parallel edits are in both): "before" = the same tree with the three original CSS files from git; "after" = this change. Both against the same API and data.
- Result: **212 views, 205 identical, 7 identical in computed styles and layout with pixel noise, 0 different.** The 7: five are the sideways tab strip on a phone (its scroll fade cue is caught at a different moment; two runs of the *same* build differ in the same views) and `my-jobs-tailor` desktop (about 1,500 pixels of text anti-aliasing: a viewport screenshot of the same state is pixel-identical across the two builds, a full-page screenshot is not, and two runs of one build agree). `network-tabs` phone dark is the same kind (1,026 px).
- How the proof earned its keep: the first run found 34 differing views (the fold and the flips above); the second 7; the third, after fixes, only the Edit/Preview switch on Portfolio at 1440; then none.
- Tool limits (honest): states not in the list are not covered (hover, focus, open menus, error states, dialogs, the Word preview, the Learn lessons, signed-out settings); text is not compared (the copy pack changes it); the tool treats a border or outline colour as equal when nothing is drawn. Numbers within 0.05 are treated as equal (an entrance animation caught at a different moment).

### Tests
- tsc clean. Vitest 380 passed, 116 skipped.
- Playwright, full suite on my config (4102/5282): 254 passed, 1 failed: `dashboard.spec:163` axe target-size on `#search` (scroll-position effect; passes on rerun with `editor.spec` and `portfolio.spec`: 13 passed). `editor.spec:154` and `portfolio.spec:17` pass.

### For whoever touches CSS next
- New CSS files: wrap in `@layer screens`. A rule that must beat another from an earlier layer needs no extra specificity; one that must beat a *later* layer cannot, so put it in that layer.
- Re-run the proof: build the tree and a copy with your change reverted (see the header of `css-diff.mjs`), capture both, diff.
