# Today quick actions (Sprint 04b, decision 2026-12-17)

Files: `option-a.html`, `option-b.html`, `option-c.html` (phone and desktop side by side; `?dark`, `?gmail=off`;
`?screen` shows the screen alone), `compare.html`, `shots/` (phone light/dark/Gmail off, desktop light/dark, sheet,
`measures.json`). Built by `.squadwright/design/tools/today-quick/build.mjs`, measured by `shoot.mjs` (Playwright,
static server on 4120, stopped after). Data is fictional (Avery, Contoso, Northwind Traders, Woodgrove Bank).

## How the three tools relate to the moving main button (all options)

- The moving filled button (top need, then first new job, then Find jobs) stays **the only filled button**.
- The tools are drawn one level down: outlined or tonal, terracotta line icon, no fill, no glow.
- When Today has nothing to do, the fallback filled "Find jobs" would repeat "Search jobs". Rule: in that state the
  Search tool **is** the filled button (the tool takes the fill) and no second "Find jobs" appears.
- Check my email shows only when Gmail is connected ("checked 20 min ago" under it, runs the existing check in place,
  then shows "Checking…" and the count found). Not connected: the same slot says "Connect Gmail" and goes to `/me/email`.
- Tailor a resume opens the Jobs search sheet on its Paste tab, with "or choose a saved job" under the field.
  Search jobs goes to `/jobs/search`.

## Measured (390 × 844 light unless noted; 0 contrast failures and no sideways overflow in every render, light and dark)

| | A. Tool row | B. Start line | C. Tools column |
|---|---|---|---|
| Words above the fold (budget 120) | 91 | 93 | 99 |
| Filled buttons (budget 1) | 1 | 1 | 1 |
| Filled button bottom / bar top | 534 / 764 px | 602 / 764 px | 577 / 764 px |
| Height the tools add on the phone | 98 px | 166 px | 140 px |
| Targets under 44 px on the phone | 0 | 0 | 0 |
| Clicks: tailor · search · email | 2 · 1 · 1 | 1 · 1 · 1 (+ paste/typing) | 2 · 1 · 1 |
| Desktop words in view (no budget) | 156 | 165 | 166 |

## Recommendation: A, the tool row

1. **Clearly the main actions, at the cost of one row.** They are the first thing after the name, same place on phone
   and desktop, and the filled button still sits 230 px above the bar on a phone.
2. **Fits the code.** Outlined pills and tiles already exist on Today (row actions, stage strip); it is one small
   component (`hm-tools`) in `HomePage.tsx`, no new section and no stacking, so the owner's tab/column rule holds.
3. **No trust or focus cost.** B puts a live input on Today: the phone keyboard covers the list, and a pasted job on
   Today needs its own loading and error states. C's peach Tailor tile competes with the peach card that holds the filled
   button, and its desktop column squeezes Needs you and New for you to about 450 px each.

Keep B's idea for later: if tailoring from Today becomes the most-used path, the Tailor tool can open the paste field in
place instead of the sheet (saves one click) without changing the layout.

## Risks

- The tool row repeats nav-adjacent actions on desktop (Jobs is one bar item away); acceptable because the owner asked
  for them on Today, not in the bar.
- "Check my email" in place needs a busy state and a result line ("2 new job emails") so the tap visibly did something.
- Not checked: real data lengths (long names in the greeting), 320 px phones.
