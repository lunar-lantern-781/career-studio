# 0038. Lists of lessons carry an index; a lesson is loaded when it is opened

Date: 2026-12-08
Status: accepted

## Context
Every lesson that ships with the application is written as data in its own file, and one list (`LESSONS`)
imported them all. Every page that named a lesson imported that list: Learn, each course, each lesson, the
lesson search and Home. So each of those pages downloaded all 38 lessons, whole: one file of 360 KB (108 KB
compressed). The cost grew with every lesson written, and Home paid it to name one lesson.
The owner asked how the lessons section should hold up as it grows and under many people at once.
Catalogs on comparable sites (Codecademy, Coursera, roadmap.sh, Exercism, read 2026-12-08) show titles and
summaries only, with each lesson on its own page.

## Decision
- **A small index** (`lib/learn/lessonIndex.ts`): for each lesson its name, module, title, summary, minutes,
  level, number of steps and what it teaches (for search). About 22 KB for 38 lessons. Lists, search, Home and
  the helpers in `catalog.ts` work from it.
- **A lesson is fetched by itself when it is opened** (`loadLesson`, `useLesson`): one file of 3 to 6 KB
  compressed. If it cannot be fetched, the page tries once more and then says so with a way to try again.
- **The index is written by a test from the lessons themselves** and the same test fails when the two differ
  (`UPDATE_LESSON_INDEX=1 npx vitest run src/lib/learn/lessonIndex.test.ts` after adding or changing a lesson).
  It cannot drift, and nobody edits it by hand.
- `lib/learn/lessons.ts` still holds every lesson whole, for the tests that check them all. Pages must not
  import it.
- Lessons written with AI arrive whole from the server, as before; they are few and belong to the owner's studio.

## Consequences and what is not done
- Adding a lesson is now two steps: add it to `lessons.ts`, then run the command above.
- Opening a lesson shows a brief loading state where there was none.
- **Many people at once** is a question for hosting, not for these pages: lessons are static files, and Learn
  asks the server for three small things. The hosted API runs as one copy and the web app as at most two
  (`infra/main.bicep`); raising those is a cost decision for the owner and has not been made.
- The list of courses is not cut to a first few with "show more": there are six.
