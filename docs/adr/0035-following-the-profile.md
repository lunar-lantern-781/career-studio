# ADR 0035: What is shown follows the profile; a first course for project managers

## Status
Accepted (2026-12-08). First round: two lines of work are told apart, and one new course is written.

## Context
Every course in the Learning Studio was for software developers. The owner pointed out that someone who
signs up as a project manager would find nothing for them, and asked that everything follow the profile.
They chose: personalise from the profile and write a first project management course by hand; and adapt the
start page, interview preparation and the profile's skill links as well.

## Decision
- **Who a person is, is worked out from their profile** (`audienceOf`, in the browser): the role they are
  aiming for first, then the job they hold, then their skills (two or more skills that one kind of course
  teaches). Two lines of work are told apart for now: software development, and project and delivery
  management. "Technical project manager" is a project manager. With nothing to go on, nobody is assumed.
- **It only orders and recommends. Nothing is hidden.** Each course says who it is for. Learn shows "For you"
  first and "Other courses" after; it says where the choice came from and links to the profile to change it.
  A profile that does not say gets one list of everything, as before. A line of work with no course yet is
  told so, and shown everything.
- **A project management course, written by hand**: five lessons on one worked project (launching an online
  shop): scope, time and cost; breaking the work down; the critical path; risks; stakeholders. Same shape as
  every other lesson: a picture that changes step by step, a guess first, a quiz at the end.
- **Pictures gained what plans and people need**: boxes for a goal, a task, a milestone, a risk and a
  document; states for late, finished and "the one that matters here"; and two kinds of line, "must finish
  before" and "leads to". The key to moving dots, and Replay and Pause, are shown only where something moves.
- **The start page** suggests what to learn next: the first unfinished course for the person's line of work,
  and the lesson to open in it.
- **Interview preparation** was already built from the profile's skills. Its instructions now say to use
  coding and system design questions only for a job that writes software, and for any other job to ask about
  that profession's own methods and situations, with worked cases in place of code. The page offers those
  two kinds of question only once a job's questions include them.
- **Skill links**: project management skills on a profile lead to the new lessons and course.
- It is decided in the browser from the profile the person can already see and edit; nothing new is stored
  and nothing is sent anywhere.

## Consequences and what is not done
- Only two lines of work. A nurse, an accountant or a designer is shown every course alike and has none of
  their own. Each further line of work needs its own course written.
- The project management lessons have no playground or exercise yet (the developer lessons have code to
  run): a critical-path calculator and a risk-scoring exercise are the obvious ones.
- The title rules are simple patterns in English. An unusual title is not recognised, and then nothing is
  assumed, which is the safe way to be wrong.
- The AI lesson writer still writes only system design and JavaScript lessons.
- Find jobs was already based on the profile's role and skills and is unchanged.
