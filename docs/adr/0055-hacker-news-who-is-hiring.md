# 0055: Hacker News "Ask HN: Who is hiring?" as a job source

- Status: Accepted (the owner asked for it directly)
- Date: 2026-12-19
- Builds on: ADR 0048 (jobs from employers' own boards), ADR 0050 (the acquisition engine: connectors)

## Context

Each month the user `whoishiring` posts "Ask HN: Who is hiring?". Hundreds of companies answer as top-level
comments. It is a good source of engineering jobs, many at small companies that have no Greenhouse or Lever board.

## Decision

1. **A connector, `HackerNewsSource`** (system `hackernews`), behind `IJobSource` like the others, using `BoardHttp`
   (retries, backoff, response ceiling, gap per host). One board, `whoishiring`, meaning the current month's thread.
   Any other board name is not found.
2. **Endpoints** (Algolia's public HN Search API, no key):
   - `GET https://hn.algolia.com/api/v1/search_by_date?tags=story,author_whoishiring&hitsPerPage=10`, filtered in code
     to titles starting "Ask HN: Who is hiring?" (this leaves out "Who wants to be hired?"); the newest wins.
   - `GET https://hn.algolia.com/api/v1/items/{id}`: the whole thread in one answer.
   A reading is two calls; identifying the board is one. The usual `CareerStudio-job-reader/1.0` User-Agent is sent.
   The API is public and HN asks for reasonable use: the board is read on the normal schedule (every few hours, and
   the thread changes slowly), never in bursts, and nothing is cached or republished beyond the job rows.
3. **Depth.** The items answer nests every reply under its comment. `BoardHttp.GetJsonAsync` gained an optional
   `maxDepth` (default unchanged at 32); this connector allows 512 so a long reply chain cannot make the whole
   thread unreadable. The size ceiling still applies.
4. **Parser** (`JobBoardReader.HackerNews`, static). Top-level comments only; deleted, dead, empty and non-comment
   entries are skipped, and replies are never read. The rule is to never invent a field.

   | Field | Rule |
   |---|---|
   | Post must | have a first line with at least one `\|` and a first segment of 80 characters or fewer; otherwise it is not shown as a job (the post does not say whose job it is) |
   | Text | HTML decoded once; `<p>`/`<br>` kept as line breaks; `<a href>` written as its text and address (just the address when the text is the address or a cut-off of it) |
   | Company | the first segment, as written (`Acme (YC W21)` stays) |
   | Title | the first later segment (120 characters or fewer, no `$` or link) that names a role (engineer, developer, SWE, SRE, devops, architect, scientist, designer, analyst, full-stack, ...); otherwise "Engineering roles (see post)" |
   | Location | the first later segment that is plainly a place: a known country or city, `City, ST`, or one that says remote, hybrid or onsite with more words; "Remote" alone is not a place. Otherwise empty |
   | Remote, WorkplaceType | remote true when "remote" appears in the first line (not after "no", "not", "non-"). WorkplaceType is set only when exactly one of remote, hybrid, onsite is stated; two or more leave it empty |
   | EmploymentType | full-time, part-time, contract or intern, only when exactly one is stated in the first line |
   | Salary | the first segment with a currency amount, as written. SalaryMin/Max (USD, per year) only for a plain range: `$150k-$200k`, `$150,000 - $200,000`, `$150-200k`, `$120K to $160K`. Not for hourly or other-period pay, other currencies, a single figure, or a range that is out of order |
   | ApplyUrl | the first http(s) link in the post (anchors first, then bare addresses); else the comment's own HN page. Never a `mailto:` |
   | Id, SourceUrl, PostedAt | the comment id; `https://news.ycombinator.com/item?id={id}`; `created_at` |
   | Description | the plain text, capped like the other connectors (20,000 characters) |
   | Visa wording | kept in the description. Nothing is filtered here; a later visa layer reads it |

5. **Registration and seeding.** `JobBoards.HackerNews` is in `JobBoards.All` (so it is a choice when adding a board,
   and appears in the control centre's sources); the source is registered next to the others. `JobBoardSeeds` has
   `Hacker News: Who is hiring?` / `hackernews` / `whoishiring`, added by the existing seed action, switched off
   until the owner switches it on, add-only. It is not in `Discoverable` (it is not an employer's own board). The web
   label for the system is "Hacker News". No migration is needed: `Ats` is a text column.
6. **Employer name.** Each job carries its own `Company`; the registry's name ("Hacker News: Who is hiring?") is only
   the board's.

## What is not done

- No posts without the pipe-separated first line (free-form posts are skipped, not guessed at).
- No company, role or place is recovered from the description; a place written as a bare unknown city ("NYC", "Bay
  Area") is left empty, and the job's country is then unknown (kept in searches, as for other unknown places).
- No salary figure for non-USD, hourly or single-figure pay; no equity parsing.
- No old threads: only the newest. A job from last month's thread closes when the next thread replaces it, by the
  engine's normal rule for a complete reading.
- No contact extraction (emails in posts are left in the description only), and no visa filtering.
- Comments' text is untrusted: it is reduced to plain text and never rendered as markup.

## Consequences

- Quality varies with how each poster wrote the first line; the fields left empty are the honest cost of not guessing.
- Edits to a comment change its description at the next reading; the id stays the same.
