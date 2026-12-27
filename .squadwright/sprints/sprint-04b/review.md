# Sprint 04b review (2026-12-24)

Judged against `backlog.md`, the owner decisions of 2026-12-17 to 2026-12-23, `ux-report.md` and `ux-gate-preview.txt` (measured on the working tree), `code-review.md`, `security-review.md`.
"Built, not live" = works only with `Mail:SendEnabled` on; sending ships off and is switched on later as its own step (`before-switching-sending-on.md`).

## Evidence
| Check | Result |
|---|---|
| Browser suite, final code | 536 of 537; the one failure measured before the page loaded, corrected: 60 of 60. A further full run is under way (result added by the Architect). |
| Vitest | 461 passed, 116 skipped (database-gated) |
| Server | 706 unit, 352 integration passed; server code unchanged since |
| Code review | Ship with sending off |
| Security review | Pass with sending off. Not ready to switch on (N4 closed per last review; list in `before-switching-sending-on.md`) |
| UX gate preview | 309 checks, 3 over budget, 0 missing or stale |
| Privacy page | Text approved by the owner (decisions 2026-12-23); not lawyer-reviewed |

## Story verdicts
| # | Story | Verdict |
|---|---|---|
| 1 | Quick actions on Today | **Accepted** |
| 2 | Send a job-email reply | **Accepted as built, not live** (not proven live) |
| 3 | One Jobs list, sheet, return prompt, email one-action | **Partly accepted** |
| 4 | Me in full, visitor free try | **Accepted** (one criterion changed by decision; real AI path not proven) |
| 5 | The 22 gate rows | **Partly accepted** (21 of 22) |

### 1. Quick actions on Today: Accepted
| Criterion | Judgement | Evidence |
|---|---|---|
| Three actions visible, no scroll, both sizes | Met (layout A, owner pick 2026-12-19) | `ux-report.md` journey 13, "Today with its tool row" |
| Search / Check email in place / Tailor start work | Met | journey 13: 1 click each; screens "Today, mail checked in place", "Tailor start", "Search jobs" |
| One filled button | Met | Today 1 primary; Search becomes the filled one only when nothing needs the person (decision) |
| Words at most 120 | Met | 87 (Today), 96 (checked), 118 (Search jobs) |
| Offline/AI-off error cases | Not proven in this review | Not named in the reports I read |

### 2. Send a reply on the person's click: Accepted as built, not live
| Criterion | Judgement | Evidence |
|---|---|---|
| Preview, one filled Send, "Leave it as a draft", confirm line naming recipient | Met, built, not live | journey 14, "Reply tab, sending on", "Send confirm", "Reply sent" |
| Nothing sent without the second press | Met | code review: no path sends without the confirm press; security: send path held |
| Recipient from server, idempotency, limits, audit, no logging | Met | security review: held and re-checked, M1-M5, N1-N3 closed |
| Fake sender in tests; real send verified once by hand | Fake: met. **Real send: not proven** | still to do with the owner present |
| Click budget "open Reply, Send, confirm" (3) | Met from the job page; journey as measured (Jobs, open job, Send, confirm) is 4 and sits over the default budget with no exception | gate preview row 14 |
| Reply tab one filled button; fold on phone | Met | gate rows 20 and Reply tab 1 filled |
| Privacy and Me > Email copy ship with the feature | Met, text approved; carries "not switched on yet" line | decisions 2026-12-23 |
| Google verification wording and use updated | **Not met yet** (owner's step; text must not be submitted until switching on) | `google-verification-wording.md` |

Ships off. Gate to switching on: all ten items in `before-switching-sending-on.md`, including message-before-Send, `[gap]` block, "not known" on every open attempt, one supervised real send.

### 3. One Jobs list, sheet, return prompt, email one-action: Partly accepted
| Criterion | Judgement | Evidence |
|---|---|---|
| One list, source tag, filters, row stage and delete with Undo | Met | journey 15: 2 clicks (select, Delete); "row deleted (Undo offered)" |
| Search sheet; collapsed line; fold on phone | Met | rows 11-15 pass; words 118 |
| Return prompt, Yes moves to Applied, Not yet changes nothing | Met on desktop and the 390 wide run in journey 16; **phone test of the prompt not written** | journey 16; leftover to Sprint 05 |
| Click budget for the return prompt | Not met: 4 clicks vs 3, no exception | gate preview |
| Email one-action "Tailor & draft reply" | Met, built; "at most 2 clicks from Today" **not proven** (measured from Jobs: 3, journey 9) | `ux-report.md` |
| Search job to tailored resume at most 3 clicks | **Not met**: journey 10 = 4 | gate row 5 MISS |
| Words at most 120 on list, results, Listing, Note, Reply | Met | 112, 118, 111, 115, 100 |
| Back from a listing keeps the sort | Not met (small, found in checks) | Sprint 05 |

### 4. Me in full and visitor free try: Accepted
| Criterion | Judgement | Evidence |
|---|---|---|
| People and Profile 1 click from Me | **Changed by owner decision 2026-12-23**: the account icon opens a menu; Profile and People are 2 presses. Judged against the decision: met | journeys 5, 6, 17 |
| Profile fill 4 clicks, add experience 5, People journey 8 | Met | journeys 6 (4), 7 (5), 5 (7) |
| Recruiter results at most 120; Message written and Profile (view) fold | Met | 112; rows 18, 19 pass |
| Visitor screens: fold on both sizes, words at most 120, fields at most 7 | Met | rows 1, 6-10; 6 fields, 7 clicks |
| Failed AI call keeps typed text; real visitor resume made | **Not proven**: AI blanked on the test host, stand-in used | `ux-report.md` final round |
| Fill review words | 125 over the 120 budget, excepted | exception table |

### 5. The 22 gate rows: Partly accepted
- 21 of 22 pass; all 9 fold rows pass (cannot be excepted).
- **Miss:** row 5, journey 10 clicks 4 (budget 3). Excepted until sprint-05; needs an owner decision.
- Five new journeys and the redirect smoke added; dark theme: 0 failed runs.
- **Not done:** exceptions for rows that now pass were not removed from `ux-budgets.json` (the preview still lists them; 43 of 60 pass). Do before the gate.
- **New overs with no exception:** journey 14 clicks 4, 14b fields 6 (hidden fields in a closed section), 16 clicks 4. Either exceptions with an expiry, or a merged step; owner's gate.

## Release stoppers
None for a release with sending off. The code is accepted by both reviews; the privacy text is approved.
Before the gate: decide the 3 overs and row 5; remove passing exceptions; read the final full browser run.
For the owner at the gate: tests looser than commit d960038 (`profile-records` panel under 330 instead of 300; "searches left" no longer required in the first screen; `job-type` opens "Sort and filter" first).
Committing and going live: not yet asked.

## Left out and moved
Sprint 05: Back from a listing resets the sort; selected tab contrast in the dark theme; two filled buttons when the "open jobs on employers' own sites" notice shows; phone test for the return prompt.
Separate item: switch sending on.
