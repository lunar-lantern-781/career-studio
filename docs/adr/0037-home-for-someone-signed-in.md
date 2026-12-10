# 0037. Home for someone signed in: where their applications stand and what to do next

Date: 2026-12-08
Status: accepted

## Context
The start page for a signed-in person listed their recent jobs by name, their base resume and one lesson. The
owner asked what else it should show. Products of the same kind (read for ADR 0036) put the person's own activity
first after sign-in: each application and its status, what to do next, new openings, and progress.

## Decisions
1. **A job has a status the person sets**: saved, applied, interviewing, offer or closed
   (`Positions.Stage`, `StageChangedAt`; `PUT /positions/{id}/stage`). It is their own record. Career Studio
   does not apply for jobs and cannot know; nothing is sent to anyone. It is set on the job's page and in the
   My jobs list. A job starts as saved; existing jobs became saved.
2. **Home shows how many jobs are at each status, and the open ones** (up to five, closed ones left out), each
   with **one next thing to do** and a link to where it is done. The rule is small and lives in one place
   (`nextStep` in `lib/jobs.ts`): tailor the resume if none has been; then send it and mark it applied; once
   applied or interviewing, prepare for the interview, or go over the notes if they exist. A closed job has none.
   The list of jobs now says, for each, whether a reply and interview preparation exist (`hasReply`, `hasPrep`).
3. **New jobs for the person's role are shown from what is already kept, and never fetched by the page itself.**
   The listings service allows about 190 requests a month for everyone and a search uses three. A search made
   for each person who opens Home would use the month up with two or three people. So `GET /job-search/latest`
   only reads what the person's own opening search (the one Find jobs opens with: role, leading skills, place,
   the past day) kept in the last 24 hours, and returns the five newest, compared with their skills. When
   nothing is kept, Home offers a button that makes that search as one of the person's own daily searches;
   opening Find jobs afterwards is then answered from the same kept result.
4. **Learning progress is shown as a bar**: lessons finished in the course suggested, and across the courses
   for the person's line of work.

## Consequences and what is not done
- The status is not changed automatically (for instance to "applied" when a reply is written): the application
  cannot know what was sent. The next step says to mark it.
- No dates per status, reminders or follow-ups, and no board view; `StageChangedAt` is kept so these can come.
- New jobs depend on a role or skills in the profile and on the listings service being set up; without either
  the section is not shown.
