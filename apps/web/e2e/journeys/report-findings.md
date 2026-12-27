## Final round: what was checked (phone 390x844 unless noted; raw in `.squadwright/tmp/ux4b/checks-final.json`)

| Check | Result |
|---|---|
| Reply tab, running, failed (with link), "Did you apply?", unconfirmed send | All inside the screen above the bottom bar (top 771) and not covered; unconfirmed send asks "Was it sent?" and offers no second Send. Pass. |
| Tab strips at 360, 390, 430, heights 844, 700, 844, 600, 844 | 87 frames each; the Profile strip stayed at 2 rows (96 px) with 0 changes at all three widths. No cut labels, no sideways scroll. Pass (was 4 flips in 4 changes). |
| Sort and filter label, sheet focus return | Label matched the controls; focus returned to the opener 3 of 3. Pass. |
| Desktop "My jobs (history)", 5 runs | Main action above the fold 5 of 5, no failures. |
| Visitor's last screen without the "made-up id" stand-in | Used the real-tailoring stand-in (keeps ids consistent): the preview shows the resume (Avery Example, Skills, Experience) and Download Word is in view, 105 words on the phone. The earlier "could not be shown" was the stand-in, not the app. The real AI path is not testable here (AI blanked on the test host); a real visitor-made resume was not produced. |
| Me opens | CLS 0.0001 desktop, 0 phone; no empty pane. The heading text changes Me to Profile once (desktop, about 250 ms) and drifts 8 px over 300 ms (animation). |
| Keyboard | Send is 3 Tab presses from the top; Escape closes the confirm and returns focus to Send; Enter after 700 ms sends once; the account menu passes. |
| Overflow sweep | No sideways overflow on any screen at either size. |

## Corrections suggested by the analyst
| # | Decision | Why |
|---|---|---|
| 1 | Accepted: removed the "tab Reply" press from journey 14 (14b already had no more than the same step; its press was the same line, now an assertion that Reply is selected). | Probed in the browser: from Today, Jobs, the email job's row, the page opens with Reply selected, desktop and phone, sending on and off. |
| 2 | Not accepted, kept the higher number: 14b stays at 6 fields. | `ux-budgets.json` has no rule that excludes fields inside a closed section (only "first field the user must fill" for the fold). Visible-only would be 4; it is recorded as `max_fields_visible_only` in the metrics for information only. |
| 3 | Accepted: `.btn-ink` counted as filled on every screen (also the "filled" helper used to find the main action). | The class is a filled button. Result: no screen changed its count except the ones below. |

## Problems still open, ranked by effort
| # | Problem | Evidence | Fix |
|---|---|---|---|
| 1 | Journey 10 clicks 4 (budget 3), row 5 | gate preview | Owner decision |
| 2 | Journeys 14 (4 clicks), 16 (4 clicks) and 14b (6 fields) over the default budgets, no exceptions | gate preview | Exceptions, or merge a step |
| 3 | Back from a listing resets the chosen sort | checks | Keep the sort in the address |
| 4 | Dark: selected tab pill has low contrast | pictures | Stronger selected state |
