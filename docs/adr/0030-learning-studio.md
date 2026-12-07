# ADR 0030: Learning Studio: lessons as data, simulations as tested components

## Status
Accepted for the first slice (2026-12-03). Later phases are listed and not yet decided in detail.

## Context
The specification "Career Studio | Learning Studio" (17 pages) asks for a learning area that teaches cloud
architecture and system design by doing: interactive simulations, diagrams, hands-on exercises, failure
scenarios, assessments and interview practice, across ten course areas, with an architecture playground, AI
tutoring and evaluation later. Its estimate for the whole is 195 to 315 hours. It sets these rules:
AI generates structured lesson data, not interface code; content is generated once, validated and stored;
replaying a simulation must not call AI; simulations are deterministic, resettable and accessible; cloud
exercises include cleanup steps; no new framework, database or service without a demonstrated need.

What the application already has that this builds on: the Next.js app shell and navigation, accounts and the
free try, the design system in `globals.css`, the OpenAI adapter with its per-account allowance and usage
records (ADR 0024, 0019), and the profile's skills and each job's analysed requirements (the future link from
"skills this job asks for that you lack" to lessons).

## Decision
- **A lesson is data in one fixed shape** (`apps/web/src/lib/learn/types.ts`): the specification's ten parts
  (problem, explanation, architecture, workflow, simulation, hands-on, failures, trade-offs, assessment,
  interview). Lesson text is plain text; the only markup is `code` between backticks. A lesson names its
  simulation by type and cannot put anything else on the page.
- **`lessonProblems` checks a lesson before it may be shown**: every part present, quiz answers valid and not
  all in one position, a slug that is safe in an address. It runs on every lesson in the tests. It is the
  check AI-written lessons will have to pass later.
- **Each simulation is a pure engine plus a component.** The engine (`loadBalancer.ts`, `apiGateway.ts`,
  `haArchitecture.ts`) is a set of pure functions with unit tests, including the exact pictures in the
  specification's mock-ups. The component only draws the engine's state and sends it clicks. So a simulation
  is deterministic and resettable by construction and never calls the server or AI.
- **Drawn with ordinary elements and CSS, no new libraries yet.** Boxes, lists, native radio buttons, range
  inputs and a status line: they work from the keyboard, are read out, and stack on a phone. The
  specification's suggested libraries (React Flow, Motion, Mermaid, D3, Monaco) are not needed for these three
  and are deferred to the parts that do need them: React Flow for the drag-and-drop architecture playground,
  Monaco for coding labs. Each will be its own decision when that part is built.
- **The first three lessons are written by hand and kept in the repository**, not generated: Load balancing,
  API gateway and request routing, and AWS highly available web application (the three the specification
  draws). They need no database and cost no AI. Every simulation states what it leaves out, as the
  specification's notes do.
- **Learn is for accounts**, like Find jobs; a free try is asked to create one.

## Revision (2026-12-03, same day): small lessons told step by step
The first version gave each topic one long page in ten parts. The owner's direction after seeing it: lessons
should be small pieces a junior developer can take one at a time, in the manner of step-by-step interactive
courses, not a whole architecture at once. So the lesson shape changed:
- **A lesson is one small idea in five to twelve steps** (`apps/web/src/lib/learn/course.ts`, `StepLesson`),
  about ten minutes. A step is a kind (problem, solution, technique, try, recap), a title, at most two short
  paragraphs, at most one callout, and a list of what changed. `stepLessonProblems` enforces those limits, so
  a lesson cannot grow back into a long page.
- **Each step has a picture drawn from data**: boxes (browser, load balancer, server, database, cache), their
  state (overloaded, down, idle, just added), lines between them and what moves along each. One component
  (`Scene`) draws every lesson's pictures as SVG, with requests moving along the lines. The same picture is
  given in words for people who cannot see it, and without motion for people who ask for less of it.
- **The player**: the picture and a timeline of steps on one side, the step's words with Back and Next on the
  other; arrow keys step; the step is in the address; a "You will learn" list is ticked as steps are reached.
- **The three playgrounds are now "try" steps** inside their lessons, after the idea has been explained.
- **The long material is kept but optional**: the hands-on exercise, production failures, trade-offs and
  interview questions sit under "Go deeper", closed until asked for.
- **A course of modules** (fundamentals, scalability, caching, data, APIs and messaging, reliability, cloud
  building blocks, security), each listing its lessons and the ones still to come. Six lessons exist: what
  happens when you open a page, one server is not enough, load balancing, caching, API gateway, and surviving
  a failure on AWS.
- **Progress is saved with the account** (table `LessonProgress`, `GET` / `PUT` / `DELETE
  /learning/progress`), so it follows the person to another device. It only moves forward: re-reading a step
  does not undo it, and the server enforces that. The server knows a lesson only by its address name, since
  lessons live in the web application; it checks the name's shape and caps the step and the number of
  lessons. A copy is also kept in the browser (under a key derived from the signed-in person, not their
  address) so pages show progress at once and a lesson still works offline; the two are merged by taking the
  furthest, and what the browser has beyond the account is sent the next time a Learn page opens.
  "Start again" forgets it in both places. Progress is removed with the account.
- The wording, pictures and course outline are this project's own. Another course was looked at only for how
  it teaches (small steps, a changing picture), and nothing of its text or artwork is used.

## Addition (2026-12-03): courses
The Learn page lists courses; a course opens to its lessons by module (`/learn/{course}`), and a lesson's
address is `/learn/{course}/{lesson}`. System design is the one course with lessons. JavaScript, TypeScript,
C# and .NET, and Angular are listed as coming, with what each will cover, and are not links. A lesson belongs
to a course through its module. Lesson names stay unique across courses, since progress is recorded by lesson
name. Also since the revision above: the picture zooms in on a few boxes and draws back as steps add more;
Back and Next sit above the step's words so they never move; the questions appear at a lesson's last step.

## Addition (2026-12-03): coding lessons, and running a learner's code
The JavaScript course is the first coding course: three lessons (copies that are not copies, closures, the
event loop). The same step player is used, with three additions to the lesson shape:
- **A program in place of the picture** (`CodeScene`): the code, the line running, variables, the objects they
  point at, the call stack, what is waiting to run, and what has been printed, as a debugger shows them. Each
  step's state is written by hand; nothing is executed to show it.
- **A prediction**: a question to answer before the lesson shows what happens.
- **An exercise**: code to write and run, with checks (expressions and the values they must give, or the
  output the program must print) and a solution shown only after a first try.

Running the code (`apps/web/src/lib/learn/runCode.ts`) happens only in the learner's browser, and the code is
treated as untrusted, since it may be pasted from anywhere:
- It runs in a frame sandboxed to scripts only, so it has another origin: no cookies, no access to the page
  or to what the app stores, and requests it makes to the API are not signed in.
- Inside the frame it runs in a worker, so a loop that never ends does not freeze the page; after three
  seconds the frame is removed, which ends it.
- What comes back is cut to size and shown as text.
Checked in Chromium by the browser tests (a runaway loop, a syntax error, and an attempt to reach the API as
the signed-in person). Not yet checked in Firefox or Safari. The editor is a plain text box; a code editor
with highlighting (the specification suggests Monaco) is a later decision. TypeScript, C# and Angular are
separate later steps: TypeScript needs its compiler in the browser, C# and Angular cannot run this way.

## Addition (2026-12-03): lessons written by AI
The owner can have a lesson written by AI (`/learn/studio`, `LessonWriterManager`, `LessonWriterAgent`).
- **What the model returns is data in the lesson shape**, enforced by the provider's structured output, never
  interface code. It is given the topic, the course and module, and the titles of existing lessons: nothing
  about any person.
- **Checked twice.** `LessonRules` on the server applies the same limits as the web application's check
  before anything is stored; the web application checks again when it loads a stored lesson, and leaves out
  one that fails. A written lesson may not name a hand-built playground.
- **One correction round.** An answer that fails the checks is sent back once with what was wrong. A lesson
  that still fails is not kept, and the AI run is given back.
- **Written once, kept, and read from storage** (`GeneratedLessons`): reading a lesson never calls AI.
- **A draft until the owner publishes it.** Only the owner is sent drafts; only the owner may write, publish,
  take back or remove. Others get "not found" for those requests.
- **Checked by running.** In the studio the owner can run a coding lesson's programs in the sandbox: what
  each prints is compared with what the lesson says, and the exercise's solution must pass its checks while
  its starting code must not. The values shown for variables at each step cannot be checked that way and
  need reading, which the studio says.
- Tried for real once (2026-12-03, a lesson on == and ===): written in about 40 seconds, needed the
  correction round for two names that were too long, then passed both checks, and every program printed
  what the lesson said. One lesson is not a measure of quality in general.

## Addition (2026-12-06): the TypeScript course, and a type checker in the browser
Three lessons (types catch mistakes early, unions and narrowing, generics). A TypeScript step shows, beside
the program, what the compiler reports before anything runs (with the line marked) and what it knows each
name to be. Exercises are TypeScript: the code is type-checked first and runs only when the compiler accepts
it, as in a real project. Several use `// @ts-expect-error` so that the task is to make the compiler reject a
mistake.
- **The checker is the real compiler.** The project is built with TypeScript 7, a native program that cannot
  run in a browser. TypeScript 6.0.3, the last written in JavaScript, is installed beside it under the name
  `typescript-6` for this alone, and copied into the site (`public/ts`, generated, about 9 MB plus library
  declarations) before `dev` and `build`. This is the one library added for the Learning Studio so far; the
  need is that a TypeScript exercise without a type checker teaches nothing.
- **Checking runs in a worker of the application's own** (`public/ts-check-worker.js`). It only reads the
  code as text; nothing the learner wrote is run by it. The JavaScript it produces is run in the same sandbox
  as every other exercise. The compiler is fetched the first time an exercise is checked.
- **Settings:** strict, ES2020, no browser types; `console` and timers are declared by the checker.
- **The lessons are held to the compiler.** A test compiles every program in the TypeScript lessons with the
  same compiler and settings: the lines the lesson marks as errors must be the lines that are, what it quotes
  must be what the compiler says, what it says is printed must be what is printed, and each exercise's
  solution must compile and pass while its starting code must not compile.
- Two packages now offer a `tsc` command; the project's own check names version 7 explicitly
  (`npm run typecheck`).
- The AI lesson writer does not write TypeScript lessons yet: its lesson shape has no compiler panel.

## Addition (2026-12-07): the C# course
Three lessons (value types and reference types, LINQ, async and await), stepped through like the others:
the program with the running line, variables, objects in memory, the call stack and the console, and a guess
to make before the answer is shown. A step can also show a compiler warning (it compiles, and may go wrong
when it runs), and the program's language is named above it.
- **C# does not run in the browser, so these lessons have no code box.** Running a learner's C# would need
  either the .NET compiler loaded into the browser or a locked-down container on the server; neither is
  built. The questions at the end of each lesson are the check.
- **What the lessons say is checked against the real compiler instead.** `apps/web/src/lib/learn/cs/truth.test.ts`
  compiles and runs every program in the C# lessons with the .NET SDK (`dotnet run file.cs`) and compares
  what is printed, and what is warned about, with what the lesson shows. It takes a minute or two, so it
  runs only when asked for (`CS_TRUTH=1`); run it whenever a C# lesson changes. All 29 claims held on
  2026-12-07 with SDK 10.0.404.
- **Five more lessons the same day** (null and nullable reference types, records, dictionaries, GroupBy,
  exceptions in async code), eight in all. The check now also covers programs the compiler refuses (the lines
  it marks and the message quoted) and, where a step says what the compiler warns about, that it warns about
  nothing else. It found one false claim while these were written: which exception `await Task.WhenAll`
  rethrows when several tasks fail is the one that failed first in time, not the first listed, and with equal
  delays it varies from run to run. The lesson was corrected and its example made deterministic.
- **Four more** (pattern matching, joins, cancellation and timeouts, dependency injection lifetimes), twelve
  in all, in four modules. Their programs were run before the lessons were written, so the lessons were
  written from real output. A program that needs lines the lesson is not about (a package reference and a
  `using`, for dependency injection) keeps them in a `setup` field: the page says what goes at the top of the
  file, and the check puts the lines back and adjusts line numbers. All 102 claims pass.

## Not built yet (the specification's later phases)
1. Assessment (quiz) results saved per account. Step progress is saved (see the revision above).
2. More simulations: distributed caching, database replication and consistency, message queues and retries
   (the rest of the specification's first release), then the remaining reusable engines.
3. Lessons stored in the database and written by AI into the lesson shape, validated, generated once, with
   token use recorded under the existing allowance.
4. The link from a job's missing skills to a learning path.
5. The architecture design playground and AI evaluation of a design.
6. Coding labs with sandboxed execution, and the AI tutor.
7. Azure modules, the system design curriculum's twelve levels, and the case studies.

## Consequences
- Lessons ship with the application, so adding one today is a code change. That is deliberate for the first
  three; moving lessons to the database is phase 3.
- The models are simplifications (even traffic split, instant health checks, a fixed capacity). Each lesson
  says so beside its simulation, so the model is not mistaken for the real behaviour.
- The AWS exercise uses real resources that cost money. It opens with a billing alarm and ends with cleanup
  steps, and leaves out the costlier parts (NAT gateways, RDS) on purpose.
