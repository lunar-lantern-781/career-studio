# License audit (2026-12-14)

Risk screen only, not legal advice. Distribution model: SaaS (server-side use; no copy of the software is handed to users,
but the web bundle and JS served to browsers is distribution of those packages). Sources: `Directory.Packages.props`,
`apps/web/package.json` and `package-lock.json` (licenses as declared in the lockfile). No tools installed.

## Direct dependencies
| Package | Version | License | Risk | Note |
|---|---|---|---|---|
| Microsoft.EntityFrameworkCore (+SqlServer, Design), Extensions.Hosting, HealthChecks.EFCore, AspNetCore.Mvc.Testing | 10.0.15 | MIT | Low | Licenses recalled, not read from NuGet here |
| DocumentFormat.OpenXml | 3.5.1 | MIT | Low | |
| PdfPig | 0.1.16 | Apache-2.0 | Low | |
| xunit, xunit.runner.visualstudio, Microsoft.NET.Test.Sdk | 2.9.3 / 3.1.4 / 18.12.0 | Apache-2.0 / MIT | Low | Test only |
| next, react, react-dom | 16.4.6 / 19.3.1 | MIT | Low | |
| docx-preview | 0.4.1 | Apache-2.0 | Low | |
| jszip | 3.10.1 | MIT OR GPL-3.0-or-later (dual) | Low if MIT is chosen | Choose MIT in notices; not a GPL obligation |
| typescript 7.0.2 (dev) and typescript-6 6.0.3 | | Apache-2.0 | Low | 6.0.3 is served to browsers (needs license and notice text served; NOTICE.md says it is) |
| vitest, @playwright/test, @axe-core/playwright | | MIT / Apache-2.0 / MPL-2.0 | Low-Medium | Dev/test only, not shipped. axe-core is MPL-2.0 |

NuGet transitive licenses: not audited (no restore tool output read). Lockfile-based audit applies to npm only.

## npm lockfile totals (all packages, from `package-lock.json`)
| License | Count | Risk |
|---|---|---|
| MIT | 79 | Low |
| Apache-2.0 | 43 | Low |
| MPL-2.0 | 14 | Medium (file-level copyleft; fine unmodified. Likely axe-core/lightningcss, dev or build) |
| LGPL-3.0-or-later (sharp-libvips binaries) | 10 | Medium |
| Apache-2.0 AND LGPL-3.0-or-later (sharp win32) | 3 | Medium |
| Apache-2.0 AND LGPL-3.0-or-later AND MIT (sharp-wasm32) | 1 | Medium |
| ISC, BSD-3-Clause, 0BSD, (MIT AND Zlib) | 6 | Low |
| CC-BY-4.0 (caniuse-lite data) | 1 | Low (attribution) |
| (MIT OR GPL-3.0-or-later) jszip | 1 | Low (pick MIT) |
| No license / unknown / AGPL / SSPL / BUSL / non-commercial | 0 | None found |

## Flags
- **High:** none found.
- **Medium: @img/sharp-libvips (LGPL-3.0)**: Next.js image optimisation (optional dependency of `sharp`), runs on the server in the Docker
  image. LGPL allows use as a dynamically linked library without opening your code. For the SaaS this is fine; the image ships the libvips
  binaries, so keep the license text in the image and do not modify them. If images are not optimised at all
  (`images.unoptimized`), sharp can be dropped. Not checked here whether the Dockerfile installs it.
- **Medium: MPL-2.0 (14 packages):** file-level copyleft; only matters if you modify those files. Fine unmodified.
- **Data:** O*NET 31.0 is CC BY 4.0: attribution is in `NOTICE.md` (good, includes "modified" statement and trademark line).
  Fonts Liberation Sans and Carlito: SIL OFL 1.1, embedded unmodified in PDFs; license files present per NOTICE.md.
- **Not a package license:** SQL Server 2025 **Express** (free for production, 10 GB per database cap), Microsoft EULA. Developer edition
  must not be used live; compose file uses Express (good). Check the cap before SaaS growth.
- **API terms matter more than package licenses for SaaS:** JSearch/RapidAPI (redistribution of listings may be restricted), the ATS public
  APIs of Greenhouse, Lever, Ashby and SmartRecruiters (read their terms on storing and showing postings), Gmail restricted scopes (Google
  verification), OpenAI usage policy. These were not reviewed here.

## NOTICE.md
Covers O*NET (CC BY 4.0), embedded fonts (OFL 1.1) and TypeScript 6.0.3 (Apache-2.0). It does not list npm or NuGet
dependency notices, nor the sharp/libvips LGPL notice. For SaaS this is acceptable; add a short third-party list before
distributing any build (desktop, on-premise).

## Recommendations
1. Lawyer review only if the owner wants to ship binaries or keep a restricted Gmail scope for public SaaS; no high-risk licenses found.
2. Add `libvips` (LGPL) to NOTICE.md if sharp stays in the production image.
3. Run `npm ls`/a license checker and `dotnet list package --include-transitive` later to cover NuGet transitive packages (needs the Architect's OK to install any tool).
