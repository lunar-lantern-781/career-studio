# Roadmap (reconstructed 2026-12-14)

Goal: improve UX and conversion. Constraints: owner's standing rules (tabs or columns, keep the look, drafts only,
no restricted scraping, nothing paid without approval, $10/month for job sources). Partial features and the core
journey come before new features. Items are proposals until the developer confirms.

## Now
| Item | Why | Size |
|---|---|---|
| Review and commit the uncommitted Network module and My jobs panel (owner gate; do not commit without owner) | Built and tested, but not in git or live | S |
| Baseline the first-minute journeys: visitor -> first tailored resume, and signed-in find job -> tailored resume (clicks, seconds, blockers) | Brief budgets (<= 3 clicks, < 60 s) are unmeasured | M |
| Fix friction found in that baseline on the visitor path (Home -> Find jobs preview -> My jobs -> resume upload -> download -> create account) | Conversion lives here | M |
| Add privacy-safe funnel events (visit, free try, download, signup) | Cannot judge "conversion" without them; needs owner OK on what is stored | M |
| Decide whether an account made after a free try keeps its work (ADR 0028 says no) | Likely the biggest conversion loss | S (decision) + M |

## Next
| Item | Why |
|---|---|
| Make the first signed-in minute shorter: Home next steps lead to profile/resume, then a job, then tailor | ADR 0047 adds a resume-before-tailoring step; check it does not stall users |
| Network usefulness: sparse contacts expected; show clear empty states and guide to LinkedIn search, add-own and emailed recruiters | Avoid a feature that feels empty |
| Job status and follow-up: tie Status and Network reminders into one "what to do next" on Home | Completes "apply and track" without auto-applying |
| Check Apply/Status row and Recruiters tab for the tab/column rule and the 3-click budget | ADR 0049 rule |
| Run discovery to reach 100 validated employers; confirm USAJobs with a free key | Job freshness and coverage inside $10/month |
| Manual accessibility walkthrough (screen reader, 200% zoom) | Only open item from ADR 0041 |
| Close security items listed open in ADR 0040 | Needed before SaaS |

## Later
| Item | Why |
|---|---|
| Resume export polish: design panel, final preview, overflow flow (Milestone 3) | Download works; this is polish |
| LinkedIn export import (1b) | Faster profile start |
| Portfolio: AI writing, photo, download (P2, P3) | Nice to have |
| Learn: quiz results saved, path from a job's missing skills (L5), Angular, more lessons | Connects Learn to the job journey |
| Paid recruiter-data providers (phase 4) | Needs separate owner approval and budget |
| Google/Apple sign-in, encryption at rest, hosted restore rehearsal | SaaS readiness |
| Pricing and plans | Unclear if intended; ask owner |

## Left out on purpose
New feature areas (more courses, new tools) until the baseline shows where visitors and new users drop off.
