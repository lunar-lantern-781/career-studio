# ADR 0033: Interview preparation for a job: what the role expects, set against the profile

## Status
Accepted (2026-12-08). Built and tested with a stand-in for the AI; not yet run against the real provider.

## Context
The owner asked that, for any job description they add, the application say what they have to prepare to
clear the interview: an analysis based on their profile, from the point of view of what to learn, concentrating
on what the role is actually expecting. The existing job analysis (ADR 0012) answers a different question: how
well the profile matches, for the purpose of writing a resume. It lists named skills as met or missing; it does
not say what the role is really about, how deep to go, or what will be asked.

## Decision
- **A separate result, on its own tab of the job** ("Interview prep"), made when asked for and kept with the
  position (`Positions.PrepJson`), replaced when made again. It does not change the match analysis.
- **One agent run** (`InterviewPrepAgent`, task `interview_prep`) given the job description and, through one
  tool, the person's skills with their levels and what they did at their latest positions in the resume that
  goes with the job. Not their name, contact details or anything else. It returns:
  what the role is really about; three to six expectations with the description's words as evidence; up to 14
  topics to prepare with what an interviewer would probe; up to 12 likely questions with what a good answer
  covers; and up to four pieces of the person's own work to have ready.
- **The application decides what the person knows, not the model** (`InterviewPrepRules.Enforce`), as with the
  match analysis: a topic is "to learn" when the profile does not have it, "a strength" only when the profile
  has it as advanced, expert or a top strength, and "to refresh" otherwise. Evidence is kept only if those
  words are in the description. A story is kept only if it names a position that is in the person's resume.
  Everything is cleaned and cut to size.
- **Topics link to the Learning Studio** where a lesson or course covers them (`skillLinks`), decided in the
  browser from the lessons that exist; nothing about lessons is sent to the model.
- **A topic can be explained in depth, when asked** ("Explain in detail", `TopicExplainAgent`). The points
  under a topic are a checklist; the owner asked for "detailed explanations, like answers". One more agent run
  for that one topic returns, for each point, what a strong candidate would say (four to eight sentences), a
  concrete example (code, a query or a worked case), a sentence to open the answer with, and up to three
  common mistakes. It is given the job, the topic and its points, and how well the person knows the topic in
  the application's own words ("new to it", "has used it", "well"); nothing else about the person. It is
  done per topic and on request, not for every topic up front, because that would cost a dozen runs for text
  most of which is never read. The explanation is kept with the topic, shown under the topic's own wording of
  each point, and survives preparing again while the topic is still there. Each one costs one use of the AI
  allowance; a failure is refunded. There is no version without AI: the request is refused, not faked.
- **Without AI** (no key, the allowance used up, or the provider failing) the result is the basic list: the
  skills the description names, compared with the profile. The page says plainly that this cannot tell what the
  role is about or what will be asked. A failed AI run is refunded.
- **Costs one use of the AI allowance** (ADR 0024) and shares the rate limit of the costlier operations.

## Consequences and what is not done
- The questions and "what to know" points are the model's judgement of what such an interview asks. They are
  a study guide, not a promise; the page words them as "likely".
- The suggested stories point at real positions, but the sentence on what to tell is the model's reading of
  the resume's points. The page asks the person to tell them as they really happened.
- Only the profile's skills and the resume decide what is known. A skill the person has but never listed shows
  as "to learn" until they add it.
- An explanation is the model's knowledge of the subject, not checked by the application: it cannot be. The
  page says so under each one, and asks the person to check what they will rely on against the documentation.
- Not done: a study plan by day, tracking which topics have been prepared, practice with answers checked,
  research on the client's interview process, or lessons written for topics that have none.
