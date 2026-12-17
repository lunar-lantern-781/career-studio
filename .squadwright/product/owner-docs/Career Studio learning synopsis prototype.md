# Career Studio — AI Learning Synopsis: worked example + build spec

Dec 15, 2026. This makes the idea from the app/subscription plan concrete, using
your own tailoring run from this morning as the test case. It is a prototype
spec, not a decision to charge: you chose "keep it free for now" for the web
copy, and the $10/mo app plan is still a direction to validate (and to get your own legal and tax advice
before any subscription income).

## The connection worth building

Your tailoring run produced 8 "new points" — claims in the job description
that were **not** in your resume (mentoring, Docker containerization, GitHub
Actions, modernization leadership, among others) — each gated behind a Yes/No
truth confirmation. You (correctly) declined them all.

Those declined points are the learning synopsis, for free:

> Tailoring asks: "Can you truthfully claim this today?"
> Learning asks: "Here is how to make it true in 2-4 weeks."

No competitor does that loop honestly. Teal/Huntr/Jobscan score keywords;
Career Studio can turn every honest "No" into a study module, then offer
"add to resume" only after the module's practice task is done and the user
confirms again. That is the Pro feature worth $10/mo.

## Worked example — what the user would see

**Target role:** Senior .NET Developer (Dallas) · **Readiness: 81%**
(from this morning's run: 90% keyword match after wording changes, 18/20)

**You already have (evidence in resume):** C#/.NET, ASP.NET Core Web API,
SQL Server, Angular/TypeScript, REST APIs, modernization work.

**Gaps, ordered by interview weight — your 4-week synopsis:**

1. **Docker for .NET apps** (~6 hrs)
   Why: appeared in the JD, no containerization evidence in resume.
   Learn: Dockerfile for ASP.NET Core, multi-stage builds, compose with SQL
   Server, image size/security basics.
   Practice: containerize one existing API; push to a registry; write the
   README you would show an interviewer.
   Self-test: "How do you keep secrets out of an image?" / "Why multi-stage?"

2. **CI/CD with GitHub Actions** (~5 hrs)
   Why: JD claim, not in resume.
   Learn: workflow YAML, build/test/publish pipeline, caching, environments,
   secrets.
   Practice: pipeline that builds, tests, and publishes the Docker image
   from module 1 on every push.
   Self-test: "Where do you store connection strings in CI?" / "How do you
   fail a deploy safely?"

3. **Mentoring & technical leadership stories** (~3 hrs)
   Why: senior-level JD expectation, no explicit mentoring evidence.
   Learn: STAR framing from your real work (code reviews, onboarding help,
   design decisions at your current employer) — this module is recall, not new skill.
   Practice: write 3 stories with situation, your call, and measurable result.
   Self-test: "Tell me about a time you raised the bar for a team."

4. **Modernization leadership narrative** (~3 hrs)
   Why: you do .NET Framework → modern .NET work; the resume under-claims it.
   Learn: strangler-fig pattern, incremental migration, risk/rollback framing.
   Practice: one-page migration case study from your current work (no confidential
   detail) you can walk through on a whiteboard.
   Self-test: "How do you modernize without a big-bang rewrite?"

**Free preview:** readiness %, the gap list, and module 1 in full.
**Pro ($10/mo):** all modules, practice-task checks, interview self-tests,
re-scoring after each module, synopsis for every saved job.

When a module is marked done + practice task attached, show:
"Add 'Docker' to your resume? Only say yes if you can discuss this in an
interview." — the same Yes/No gate as tailoring. Never auto-add.

## Build spec (smallest version that proves it)

**Data you already have:** parsed resume skills with evidence, JD analysis,
the new-points list with Yes/No answers. The synopsis is mostly a new view
over existing data.

**New tables:**
- `role_skill_graphs` — role, skill, weight (curate top 5 roles by hand:
  Senior .NET, Full-Stack .NET/Angular, Backend API, React Frontend, Data/SQL)
- `synopses` — user_id, role, readiness_pct, gaps_json, modules_json,
  source_resume_hash, created_at (cache key: role + resume hash; regenerate
  only when resume or target role changes)
- `module_progress` — synopsis_id, module_key, status, practice_note,
  completed_at

**Flow:**
1. User picks target role (or it is inferred from saved jobs).
2. Gap analysis = role graph minus resume skills, plus declined new points
   from recent tailorings, ordered by weight.
3. One AI call generates modules (why / learn / hours / practice / self-test)
   as structured JSON; map to existing Learn lessons by skill tag where they
   exist, generate the rest.
4. Cache it. Cost is one generation per user per role — cents, well inside
   the $8.50 net per $10 subscription after store fees.
5. Progress loop: check off module → readiness % ticks up → optional
   "add to resume" confirmation → next tailoring run scores higher honestly.

**Guardrails (your differentiator, keep them visible):**
- Synopsis is a study plan, not a credential. Say so on the screen.
- No skill enters the resume without the explicit Yes confirmation.
- Hours are estimates; label them as such.
- If AI generation fails, fall back to the gap list alone (still useful).

## Validation before building the apps

You do not need the stores to test this. Ship the free preview on the web
(readiness + gaps + module 1) behind the current free model, and watch:
do users open it, finish module 1, and ask for the rest? That answer tells
you whether the $10/mo Pro tier has a real anchor feature — before Capacitor,
RevenueCat, store reviews, and the legal questions about income all come due.
