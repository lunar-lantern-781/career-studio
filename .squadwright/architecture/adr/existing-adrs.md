# Existing ADRs (index)

The project's own records live in `docs/adr/` and keep their numbers (code comments cite them). They are not copied
here. Status for all: **Accepted (existing)**. The "Note" column flags where a record is superseded or where the
code now differs from it. New Squadwright ADRs continue the project's numbering from **0052** in `docs/adr/`.

| # | Title | One line | Note |
|---|---|---|---|
| 0001 | Solution structure: modular monolith | One API, one web app, one DB | Project layout superseded by 0007 |
| 0002 | Snapshot revisions, optimistic concurrency, two-tier validation | Resume revisions, ETag/If-Match, blocking vs warning issues | Holds for resumes/profile only |
| 0003 | Local single-user authentication for V1 | No sign-in, one local user | Superseded by 0023; mode kept for Development only (`Program.cs:67-79`) |
| 0004 | Export pipeline and rendering | Queued exports via Worker | Download path replaced by 0015; Worker never built (`Worker/Program.cs`) |
| 0005 | Frontend approach and dependencies | Next.js, plain CSS, few deps, same-origin `/api` proxy | Holds |
| 0006 | Keeping V1 ready for AI | AI behind ports | "No AI in 1.0" changed by 0008 |
| 0007 | Modules with BO / DO / Managers / ExternalServices | Folder rules per module | **Partly contradicted:** cross-module ExternalServices use, background work in API not Worker (structure.md) |
| 0008 | Scope change: skills profile and AI tailoring pulled forward | Profile + AI tailoring early | Holds |
| 0009 | Role catalogue from O*NET, embedded | Roles shipped in code | Holds |
| 0010 | Related skills from a hand-maintained map | Static map | Holds |
| 0011 | Reading an uploaded resume into the profile | Rule-based + AI import | Holds |
| 0012 | The job-analysis agent | AI analysis of a job vs profile | Holds |
| 0013 | Base resume from the upload, and client research | Base resume; AI web research on the employer | Holds |
| 0014 | Tailoring a resume to a position | Proposals, accept, create resume | Holds |
| 0015 | Word/PDF download, extra job details, keyword match | Direct downloads | Holds |
| 0016 | Tailored resumes keep the uploaded Word format | Edit the original .docx | Holds |
| 0017 | Downloads in the standard layout fill whole pages | Page fitting | Holds |
| 0018 | A job can be tailored from a resume uploaded for it | Per-job base resume | Holds |
| 0019 | Using fewer AI tokens | Caching, smaller prompts | Holds |
| 0020 | A position the person adds for one job | Per-job experience | Holds |
| 0021 | Navigation down the side, and a start page | Side nav + home | Side bar on wide screens superseded by 0034 |
| 0022 | Replies to recruiters | Drafted replies, never sent | Holds |
| 0023 | Accounts and sign-in | Cookie accounts | Holds |
| 0024 | A daily AI allowance per account | `AiBudget` | Holds |
| 0025 | Email confirmation and password reset | Via ZeptoMail | Holds |
| 0026 | Hosting on Azure | Container Apps, sleeping when idle | **Superseded in practice by 0043** but still marked accepted; `infra/main.bicep`, `scripts/azure` remain |
| 0027 | Creating an account from an emailed link | Sign-up by link | Holds |
| 0028 | A free try without an account | Guest session with limits | Holds |
| 0029 | Searching job listings | JSearch with caps and cache | Holds; monthly price not entered |
| 0030 | Learning Studio | Lessons as data, sims as components | Holds |
| 0031 | Running a learner's code | Judge0 behind an interface | Holds |
| 0032 | DSA lessons: animation from the real algorithm | Traced runs | Holds |
| 0033 | Interview preparation for a job | Role expectations vs profile | Holds |
| 0034 | A more finished look, as one layer of styling | Theme layer in CSS | Holds (single `globals.css`) |
| 0035 | What is shown follows the profile | Audience-aware content | Holds |
| 0036 | Something to use before signing up | Open lessons, job preview | Holds |
| 0037 | Home for someone signed in | Applications and next steps | Holds |
| 0038 | Lessons load one at a time | Index + lazy lesson | Holds |
| 0039 | Job requirements from email, and a morning email | Gmail leads, forwarded mail, digest | **Milestone 2 not built; morning run has no scheduler at home** (`MailEndpoints.cs:58`) |
| 0040 | Security review before release | Fixes; second pass listed | Second-pass items listed in the record; whether each is done was not checked here |
| 0041 | Accessibility and error-state pass | axe in every e2e spec | Holds; e2e not in CI |
| 0042 | A portfolio page at a public address | `/p/{slug}` | First slice; AI writing and photo to come |
| 0043 | Hosting on a machine of one's own, in containers | Compose + Cloudflare Tunnel + self-hosted deploy | Live; status text "not yet run on the Windows machine" is out of date |
| 0044 | Opening a job before signing up | Guest opens listings | Holds |
| 0045 | An interactive portfolio | Pointer-following site | First slice |
| 0046 | Seeing the tailored resume before downloading it | Preview | Holds |
| 0047 | A resume before tailoring; prep from a listing | Ask for a resume first | Holds |
| 0048 | Jobs read from employers' own boards | Owner-approved board registry | Holds |
| 0049 | Pages in tabs or side by side | No long stacked pages | Holds (standing rule) |
| 0050 | A job acquisition engine on employers' boards | Connectors, scheduled sync, discovery, Control Center | Holds; in-process scheduler (tech-debt T4) |
| 0051 | Recruiter discovery and networking | Contacts from postings, CRM, outreach drafts | **Uncommitted** (file untracked); phase 4 paid providers awaits a decision |
