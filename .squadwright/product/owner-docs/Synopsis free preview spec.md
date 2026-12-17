# Career Studio — Learning Synopsis Free Web Preview: Build Spec

Dec 15, 2026. Goal: validate the AI skill-based learning synopsis on the web,
free, before building mobile apps or charging $10/mo.
Core loop: tailoring "new points" the user honestly declined become study modules.
"Tailoring asks: can you truthfully claim this today? Learning asks: here is how
to make it true."

## Scope (v1 preview)

In:
- Target-role picker (5 curated roles) + inferred role from saved jobs/tailoring.
- Readiness % + have/partial/missing gap list.
- Module 1 fully unlocked; modules 2-4 titles + why-it-matters visible, rest gated
  behind "Join waitlist / Pro coming soon" (no payment yet).
- Module completion checkbox + practice note (module 1 only in preview).
- "Add to resume?" Yes/No gate after module 1 completion.
- Analytics events for validation (below).

Out (later): payments, mobile apps, quizzes/flashcards, synopsis per saved job,
auto-submit/assisted apply, notifications.

## User flow

1. Entry points: (a) after a tailoring run, card: "You said No to 8 points.
   Turn them into a 4-week plan?" (b) Learn tab banner; (c) Profile: "See your
   readiness for [target role]".
2. Pick/confirm target role. If no resume parsed yet, prompt upload first
   (reuse existing parse; do not re-upload).
3. Generating state (reuse progress copy pattern, ~10-30s, cached after first).
4. Synopsis screen:
   - Header: role, readiness %, "Study plan, not a credential" disclaimer.
   - "You already have" chips with evidence count.
   - Gap list ordered by weight, each with source tag: "From job description"
     or "Common for this role".
   - Module cards: title, hours estimate, why, learn bullets, practice task,
     self-test questions. Module 1 open; 2-4 locked preview.
   - CTA on locked modules: "Pro is coming — join the waitlist" (email capture,
     one click if signed in).
5. Complete module 1: checkbox + optional practice note/link. Then Yes/No gate:
   "Add '[skill]' to your resume? Only say yes if you can discuss this in an
   interview." Yes updates profile skills with source=learned, date. Readiness
   ticks up. No = nothing changes, no nagging.
6. Empty/error states: no gaps (celebrate + suggest harder role), AI failure
   (show gap list alone), stale resume (prompt re-parse).

Guest vs signed-in: guests who tailored can see readiness + gaps + module 1
titles; full module 1 and progress require free account (conversion lever,
consistent with existing guest limits). State this plainly on screen.

## Data model (3 new tables)

- role_skill_graphs(id, role_key, role_label, skill_key, skill_label, weight,
  interview_weight, lesson_slug nullable)
  Seed 5 roles by hand: senior-dotnet, fullstack-dotnet-angular, backend-api,
  react-frontend, data-sql. 15-25 skills each. Weight from JD frequency in
  Find-jobs listings where available, else curator judgment.
- synopses(id, user_id nullable, guest_token nullable, role_key, readiness_pct,
  have_json, gaps_json, modules_json, source_resume_hash, model, created_at)
  Cache key: (role_key, source_resume_hash). Regenerate only on resume/role change.
- module_progress(id, synopsis_id, module_key, status, practice_note,
  added_to_resume bool, completed_at)
- waitlist(id, email, user_id nullable, source, created_at) — reuse if exists.

## API

- POST /api/synopsis {role_key} -> synopsis (cached or generated)
- GET /api/synopsis/:id
- POST /api/synopsis/:id/modules/:key/complete {practice_note}
- POST /api/synopsis/:id/modules/:key/add-to-resume {confirm: true|false}
- POST /api/waitlist {email, source: "synopsis"}
All behind existing auth/guest-token pattern; counts as 1 AI run on generation,
0 on cache hit (say so in allowances copy).

## AI generation

Inputs: role graph skills+weights, parsed resume skills with evidence snippets,
declined new points from latest tailoring (if any), existing lesson catalog
(slug+tags). Output: strict JSON modules[4] {key, title, hours, why, learn[],
practice, self_test[], lesson_slug nullable}.
Prompt rules: only gaps from input list (no invented gaps); hours realistic
2-8/module; practice task produces an artifact; self-test = interview questions;
plain US English; no credential claims. Validate JSON schema server-side;
on failure retry once, then gap-list fallback.
Cost control: one generation per user per role, cached; temperature low.

## Readiness calculation

Readiness = weighted have / weighted total (partial = 0.5). Show formula in a
tooltip: "Based on skills evidenced in your resume vs skills employers ask for
in this role." Recompute on module completion only for that skill (partial->have
after Yes gate; completion alone = partial).

## Copy (paste-ready)

- Entry card: "You honestly said No to [n] points. Turn them into a plan?"
- Header disclaimer: "A study plan, not a credential. Nothing is added to your
  resume unless you confirm it."
- Locked module: "Modules 2-4 unlock with Pro. Join the waitlist to hear first —
  free while we're in early access."
- Completion gate: "Add '[skill]' to your resume? Only say yes if you can
  discuss this in an interview."

## Validation metrics (decide in 2-4 weeks)

- synopsis_viewed / eligible users (entry card CTR)
- module1_started, module1_completed rates
- waitlist_join rate from locked modules  <-- Pro demand signal
- add_to_resume_yes rate
- Return visits to synopsis within 7 days
Ship/kill bar: if waitlist joins >= 10% of synopsis viewers or module-1
completion >= 15%, build Pro + apps. Below that, fix entry/copy once, retest,
then park.

## Acceptance criteria

- Synopsis generates from existing parsed resume without re-upload.
- Declined new points from last tailoring appear as gaps with source tag.
- Cache hit returns instantly and uses 0 AI runs.
- Module 1 completable; Yes gate updates profile + readiness; No changes nothing.
- Locked modules show waitlist CTA; join recorded with source.
- Mobile: no nav overlap, module cards readable at 360px (fix bottom nav first
  or use 5-item nav on this screen).
- Privacy: synopsis generation disclosure ("your skills and target role are
  sent to OpenAI") consistent with privacy page; no resume full-text needed,
  skills+evidence only.

## Build order (est. 3-5 days part-time)

1. Seed role graphs (5 roles) + readiness/gap computation (no AI yet).
2. Synopsis screen with gap list + module placeholders.
3. AI module generation + cache + fallback.
4. Module 1 completion + Yes/No gate + readiness update.
5. Waitlist + analytics events + entry card after tailoring.
