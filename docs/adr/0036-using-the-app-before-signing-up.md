# ADR 0036: Something to use before signing up: open lessons, and a preview of real jobs

## Status
Accepted (2026-12-08).

## Context
A visitor who has not signed up saw a description of the application and one thing to try: tailoring a
resume, which asks them to upload their resume first. The owner asked for more to go on before someone
trusts the application enough to sign up: let them use it to find jobs or lessons from a search.

## Decision
- **One search box on the visitor's page**: a role, a skill or a topic. It gives two things.
- **Lessons, at once.** The search runs in the browser over the lessons that ship with the application (by
  title, by what a lesson is about, by the skills and the line of work a course is for). Nothing is sent
  anywhere and it costs nothing.
- **The lessons are open to everyone.** The Learn pages no longer need a session. A visitor's progress is
  kept in their browser only; nothing is asked of the server for them, so they are never bounced to sign in
  for reading. Writing lessons (the studio) is still the owner's, and running C# on the code-running service
  is still for accounts, and says so.
- **Jobs, as a small preview, on request.** A button fetches the newest few listings (six) for what was typed
  and an optional place, over the past week, with the title, employer, place, date and source: no description
  and no matching to skills, since a visitor has no profile. It shows how many there were and what an account
  adds. It is the same search an account would make, so what one fetches the other is answered from.
- **It is tightly limited, because each new search is paid for.** It needs a free try session (ADR 0028), so
  there is someone to count against: two new searches a day for a visitor and ten a month for all visitors
  together (settings: `JobSearch:VisitorDailySearches`, `VisitorMonthlySearches`, `VisitorResults`), inside the
  plan's monthly allowance, which is there first for accounts. A search already kept costs nothing. Past the
  limit the page says so and offers an account.

## Later the same day: interview preparation too, and the same rule for all three
The owner asked for interview preparation to be offered to visitors as well, limited, with an account asked
for to continue; and for the same kind of limit to apply to everything a visitor can use.
- **One rule: a real taste of each thing, then an account to carry on.**

  | For a visitor | What they get | Where it stops |
  |---|---|---|
  | Lessons | The first four steps of any lesson | The fifth step asks for an account. Questions and exercises come after it, so with an account. |
  | Jobs | The six newest listings for a search | Two new searches a day; all of them, matched, with an account |
  | Interview preparation | A short preview | Two previews; the whole of it, against their profile, with an account |

- **Interview preparation for a visitor** takes a job description if they have one; if not, the role, skill or
  topic they typed. One agent run (the same agent as for an account, told there is no profile and asked for a
  short answer) returns what the role is about, up to three expectations, four topics with what to know, and
  three likely questions. Nothing is said about what the person knows, because nothing is known; nothing is
  kept. Without AI, a job description still gives the skills it names; a bare topic is refused.
- **Its previews are counted apart from the free try's AI runs** (two a visitor, in the small table of counters
  the job search uses), so that looking at interview preparation cannot use up the runs their one free
  tailored resume needs. Each one still counts towards the daily total for all free tries.
- **The limit on lessons is in the page, not a lock.** The lessons ship with the application, so someone
  determined could read them from its files. For free lessons that is acceptable; it would not be for anything
  paid for or private.
- This narrows the morning's decision that lessons were open in full: they are now open in part.

## Consequences and what is not done
- With three pages a search, ten visitor searches are at most 30 of the plan's 190 monthly requests. Raising
  the visitor allowance takes from what accounts have; the plan itself would have to grow first.
- A visitor who uses the job preview has started their free try, as they would by pressing "Tailor a resume".
- The preview has no link to apply and no description: enough to see the jobs are real, not enough to do
  without an account. That is a choice, and easy to change.
- The navigation still shows Find jobs, Jobs and Resumes to a visitor, and those still lead to sign in.
- Not done: a match score for visitors (it needs a profile), full answers or explanations in the interview
  preview, and any way for a visitor to carry what they previewed into the account they then create.
