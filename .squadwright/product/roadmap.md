# Roadmap (updated 2026-12-15, Sprint 02 planning)

Goal: improve UX and conversion. Constraints: owner's standing rules (tabs or columns, keep functionality, drafts only,
no restricted scraping, nothing paid without approval, $10/month for job sources). Partial features and the core
journey come before new features. Items are proposals until the developer confirms.

## Now (Sprint 02: the full profile, see sprints/sprint-02/backlog.md)
| Item | Why | Size |
|---|---|---|
| Experience tab and profile links (LinkedIn, GitHub, portfolio, website) | Profile becomes the person's full record | L |
| Projects tab (freelance, personal, academic, open source) | Work outside jobs counts | M |
| Education & certifications tab | Complete record | S |
| Skills show where used; years worked out from dates | Honest levels, no double typing | M |
| Resume upload fills all of it, with review | Fast start; the demo of the sprint | L |
| Carried over: CSS @layer (m9), UX test and attention check of Sprint 01 screens, Safari/Firefox smoke | Owner shipped Sprint 01 early without them | M |

## Sprint 03 (flows, see sprints/sprint-03/backlog.md)
One job one page, back arrows, adjust tailored points, Job emails as a My jobs tab, the 5 profile cuts, the flaky discovery test.

## Sprint 04 (updated 2026-12-16): flow v2, part 1 (sprints/sprint-04/backlog.md)
Four places (Today | Jobs | Prepare | Me), routes with redirects, one job page with stage track, Today, cuts 3 and 4, test migration. Tailoring review step stays.

## Sprint 04b: flow v2, part 2
One Jobs list, search sheet (Search | Paste), return prompt after Apply/Gmail, email "Tailor & draft reply" as one action, Prepare and Me in full (People merge), remaining journeys and budget rows.

## Sprint 05: AI search
Semantic job search and "jobs like this one" (vector search; cost and provider to be approved by the owner first).

## Sprint 06 (proposal): learning synopsis preview
Free preview of the learning synopsis. Inputs (root, untracked): "Synopsis free preview spec.md", "Career Studio learning synopsis prototype.md", "Role skill graphs seed.json", "Career Studio P0 copy pack.md", "Career Studio app and subscription plan.md". Plans and pricing stay a proposal until the owner confirms; nothing paid is added without approval.

## Next
| Item | Why |
|---|---|
| Use profile evidence in tailoring and matching | The reason for the data; needs Sprint 02 first |
| Baseline the first-minute journeys (visitor to first tailored resume; signed-in job to tailored resume) | Brief budgets unmeasured; partly covered by Sprint 02 UX test |
| Fix friction on the visitor path; privacy-safe funnel events (needs owner OK on what is stored) | Conversion lives here |
| Decide whether an account made after a free try keeps its work (ADR 0028 says no) | Likely the biggest conversion loss |
| Network usefulness: clear empty states, guide to LinkedIn search, own contacts, emailed recruiters | Avoid a feature that feels empty |
| Job status and follow-up: one "what to do next" on Home | Completes apply and track without auto-applying |
| Run discovery to 100 validated employers; confirm USAJobs with a free key | Freshness within $10/month |
| Manual accessibility walkthrough (screen reader, 200% zoom); close security items open in ADR 0040 | Before SaaS |

## Later
| Item | Why |
|---|---|
| Build a base resume from the profile | One source of truth, after the profile is trusted |
| Resume export polish: design panel, final preview, overflow flow (Milestone 3) | Download works; polish |
| LinkedIn export import (1b) | Faster profile start |
| Portfolio: AI writing, photo, download (P2, P3) | Nice to have |
| Learn: saved quiz results, path from a job's missing skills (L5), Angular, more lessons | Connects Learn to the job journey |
| Paid recruiter-data providers (phase 4) | Needs separate owner approval and budget |
| Google/Apple sign-in, encryption at rest, hosted restore rehearsal | SaaS readiness |
| Pricing and plans | Unclear if intended; ask owner |
| Browser tests in CI | Owner said not now; revisit if a UX break reaches live |

## Left out on purpose
New feature areas (more courses, new tools) until the baseline shows where visitors and new users drop off. In Sprint 02: GitHub API lookups, AI-written profile text, recommendations, profile photo.
