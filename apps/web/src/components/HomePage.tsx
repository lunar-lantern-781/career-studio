"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, describeError } from "@/lib/api";
import { relativeDay } from "@/lib/format";
import { STAGES, STAGE_LABELS, nextStep, stageCounts, stageOf, type PositionSummary } from "@/lib/jobs";
import type { BaseResume } from "@/lib/profile";
import { audienceOf, coursesFor } from "@/lib/learn/audience";
import { lessonPath, lessonsIn } from "@/lib/learn/catalog";
import { AUDIENCE_WORDS, COURSES, type Audience } from "@/lib/learn/course";
import { AppShell } from "./AppShell";
import { HomeJobEmails } from "./HomeJobEmails";
import { HomeNewJobs } from "./HomeNewJobs";
import { HomeScene } from "./HomeScene";
import { useProgress } from "./learn/useProgress";

const icon = (d: string) => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d={d} />
  </svg>
);

/** The places the start page offers, in the order people use them. */
const TILES = [
  { href: "/find-jobs", title: "Find jobs", text: "Search new openings that fit your role and your strongest skills.", tone: "a", icon: icon("M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM20 20l-4-4") },
  { href: "/jobs", title: "My jobs", text: "The jobs you are applying for: tailored resume, match, reply and interview prep for each.", tone: "b", icon: icon("M4 8h16v11H4zM9 8V5h6v3M4 13h16") },
  { href: "/learn", title: "Courses and lessons", text: "Short lessons with pictures that move, chosen for your line of work.", tone: "c", icon: icon("M3 9l9-4 9 4-9 4-9-4ZM7 11v5c2 2 8 2 10 0v-5") },
  { href: "/resumes", title: "Your resumes", text: "Edit, preview and download every version.", tone: "d", icon: icon("M7 3h8l4 4v14H7zM14 3v5h5M10 13h6M10 17h6") },
] as const;

type State =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; base: BaseResume | null; name: string | null; jobs: PositionSummary[]; audience: Audience | null; described: boolean; jobCount: number };

/** How many recent jobs the start page shows; the rest are on the Jobs page. */
export const HOME_JOBS = 5;

/** The start page: one button for the main task, the resume everything is tailored from, and the latest jobs. */
export function HomePage() {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setState({ kind: "loading" });
    Promise.all([api.getProfile(controller.signal), api.listPositions(controller.signal)])
      .then(([profile, positions]) =>
        setState({ kind: "ready", base: profile.data.baseResume, name: profile.data.fullName, jobs: positions.data.items, audience: audienceOf(profile.data),
          // "Said what they do": a role, or enough skills to go on.
          described: Boolean(profile.data.currentTitle?.trim() || profile.data.targetRole?.trim()) || (profile.data.skills?.length ?? 0) >= 3,
          jobCount: positions.data.items.length,
        }),
      )
      .catch((e: unknown) => {
        if (!controller.signal.aborted) setState({ kind: "error", message: describeError(e) });
      });
    return () => controller.abort();
  }, [reloadToken]);

  // A name typed in capitals on a resume is greeted in ordinary case.
  const given = state.kind === "ready" ? state.name?.trim().split(/\s+/)[0] : null;
  const first = given && given.length > 1 && given === given.toUpperCase() ? given[0] + given.slice(1).toLowerCase() : given;
  const hasBase = state.kind === "ready" && state.base !== null;

  // What to learn next: the first course for the person's line of work that is not finished, and the lesson to open in it.
  const { progress } = useProgress();
  const audience = state.kind === "ready" ? state.audience : null;
  const withLessons = COURSES.filter((c) => lessonsIn(c.key).length > 0);
  const mine = coursesFor(withLessons, audience);
  const candidates = mine.forYou.length > 0 ? mine.forYou : withLessons;
  const begunIn = candidates.find((c) => lessonsIn(c.key).some((l) => progress[l.slug] && !progress[l.slug]!.done));
  const course = begunIn ?? candidates.find((c) => lessonsIn(c.key).some((l) => !progress[l.slug]?.done));
  const lessons = course ? lessonsIn(course.key) : [];
  const nextLesson = lessons.find((l) => progress[l.slug] && !progress[l.slug]!.done) ?? lessons.find((l) => !progress[l.slug]?.done);
  const finished = lessons.filter((l) => progress[l.slug]?.done).length;
  // Across everything offered to this person: how much of it they have finished.
  const offered = candidates.flatMap((c) => lessonsIn(c.key));
  const finishedInAll = offered.filter((l) => progress[l.slug]?.done).length;

  // Applications: how many jobs are at each stage, and the open ones with the next thing to do for each.
  const allJobs = state.kind === "ready" ? state.jobs : [];
  const counts = stageCounts(allJobs);
  const open = allJobs.filter((j) => stageOf(j) !== "closed").slice(0, HOME_JOBS);

  // The steps a new account takes, in the order that helps most: saying what you do first means the jobs
  // and the courses offered fit from the start.
  const ready = state.kind === "ready" ? state : null;
  const started = [
    { title: "Say what you do", text: "Your role and skills, so that jobs, courses and interview preparation fit you.", href: "/profile", action: "Open your profile", done: ready?.described ?? false },
    { title: "Add your resume", text: "Upload the resume every tailored copy will be made from.", href: "/profile", action: "Upload it", done: ready ? ready.base !== null : false },
    { title: "Add your first job", text: "Paste a job description to get a tailored resume, a match and interview preparation.", href: "/jobs#tailor", action: "Add a job", done: (ready?.jobCount ?? 0) > 0 },
    { title: "Take your first lesson", text: nextLesson ? `${nextLesson.title}: ${nextLesson.minutes} minutes.` : "Short lessons with pictures that move.", href: nextLesson ? lessonPath(nextLesson) : "/learn", action: "Open the lesson", done: Object.keys(progress).length > 0 },
  ];

  return (
    <AppShell>
      <div className="home">
        {/* The top of the page: the greeting, the one main thing to do, and a picture of what the app does. */}
        <section className="home-hero" aria-labelledby="home-start-heading">
          <div className="home-hero-text">
            <h1>{first ? `Welcome back, ${first}` : "Welcome"}</h1>
            <h2 id="home-start-heading">Tailor a resume to a job</h2>
            <p>
              {state.kind === "ready" && !hasBase
                ? "First add the resume to tailor from: upload it on your profile."
                : "Paste the job description and download a Word file made for that job. Your base resume is never changed."}
            </p>
            <div className="home-hero-actions">
              {state.kind === "ready" && !hasBase ? (
                <Link className="btn btn-primary btn-lg" href="/profile">
                  Upload your resume
                </Link>
              ) : (
                <Link className="btn btn-primary btn-lg" href="/jobs#tailor">
                  Tailor a resume
                </Link>
              )}
            </div>
          </div>
          <HomeScene match={state.kind === "ready" ? (state.jobs.find((j) => j.analysis)?.analysis?.matchScore ?? null) : null} />
        </section>

        {/* For a new account: the four things that make the rest of the app work, ticked off as they are done. */}
        {state.kind === "ready" && started.some((s) => !s.done) && (
          <section className="card home-started" aria-labelledby="home-started-heading">
            <div className="home-started-head">
              <div>
                <h2 id="home-started-heading">Get started</h2>
                <p className="muted">Four steps, a few minutes each. Everything else in Career Studio builds on them.</p>
              </div>
              <div className="home-started-count">
                <progress value={started.filter((s) => s.done).length} max={started.length} aria-label="Steps done" />
                <span>
                  {started.filter((s) => s.done).length} of {started.length} done
                </span>
              </div>
            </div>
            <ol className="home-steps">
              {started.map((s, i) => (
                <li key={s.title} className={s.done ? "is-done" : started.findIndex((x) => !x.done) === i ? "is-next" : undefined}>
                  <span className="home-step-mark" aria-hidden="true">
                    {s.done ? "✓" : i + 1}
                  </span>
                  <span className="home-step-text">
                    <strong>
                      {s.title}
                      <span className="sr-only">{s.done ? " (done)" : " (to do)"}</span>
                    </strong>
                    <span className="hint">{s.text}</span>
                  </span>
                  {!s.done && (
                    <Link href={s.href} className={started.findIndex((x) => !x.done) === i ? "btn btn-sm btn-primary" : "btn btn-sm"}>
                      {s.action}
                    </Link>
                  )}
                </li>
              ))}
            </ol>
          </section>
        )}

        {/* The four places people go from here, each one a tile that lifts towards you. */}
        <nav className="home-tiles" aria-label="Where to go">
          {TILES.map((t) => (
            <Link key={t.href} href={t.href} className={`home-tile is-${t.tone}`}>
              <span className="home-tile-icon" aria-hidden="true">
                {t.icon}
              </span>
              <span className="home-tile-title">{t.title}</span>
              <span className="home-tile-text">{t.text}</span>
            </Link>
          ))}
        </nav>

        {state.kind === "loading" && (
          <div role="status" aria-busy="true" aria-label="Loading your resume and jobs">
            <div className="skeleton" />
          </div>
        )}
        {state.kind === "error" && (
          <div className="notice error" role="alert">
            <div>
              <strong>Your resume and jobs could not be loaded.</strong>
              <p>{state.message}</p>
            </div>
            <div className="actions">
              <button type="button" className="btn btn-sm" onClick={() => setReloadToken((n) => n + 1)}>
                Try again
              </button>
            </div>
          </div>
        )}

        {state.kind === "ready" && <HomeJobEmails />}

        {state.kind === "ready" && (
          <section className="card home-apps" aria-labelledby="home-jobs-heading">
            <div className="home-card-head">
              <h2 id="home-jobs-heading">Your applications</h2>
              {allJobs.length > 0 && (
                <Link href="/jobs#history" className="link-go">
                  All my jobs
                </Link>
              )}
            </div>
            {allJobs.length === 0 ? (
              <p className="muted">
                None yet. <Link href="/jobs#tailor">Add a job you want to apply for</Link> and it is tracked here, with the next thing to do for it.
              </p>
            ) : (
              <>
                {/* How many jobs are at each stage, in the order an application moves through them. */}
                <dl className="home-stages" aria-label="Jobs at each stage">
                  {STAGES.map((s) => (
                    <div key={s} className={`home-stage is-${s}${counts[s] === 0 ? " is-empty" : ""}`}>
                      <dt>{STAGE_LABELS[s]}</dt>
                      <dd>{counts[s]}</dd>
                    </div>
                  ))}
                </dl>
                {open.length === 0 ? (
                  <p className="muted">Every job you added is closed.</p>
                ) : (
                  <ul className="resume-list" aria-label="Open applications">
                    {open.map((p) => {
                      const next = nextStep(p);
                      return (
                        <li key={p.id} className="resume-row">
                          <div className="info">
                            <Link className="name" href={`/jobs/${p.id}`}>
                              {p.title}
                            </Link>
                            <div className="meta">
                              {p.clientName && <span>{p.clientName}</span>}
                              <span>Added {relativeDay(p.createdAt)}</span>
                              {p.analysis && <span>{p.analysis.matchScore}% match</span>}
                            </div>
                            {next && (
                              <Link href={next.href} className="home-next">
                                <span className="sr-only">Next for {p.title}: </span>
                                {next.text}
                              </Link>
                            )}
                          </div>
                          <span className={`badge stage-badge is-${stageOf(p)}`}>{STAGE_LABELS[stageOf(p)]}</span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </>
            )}
          </section>
        )}

        {state.kind === "ready" && (
          <div className="home-columns">
            <HomeNewJobs />
            <section className="card" aria-labelledby="home-base-heading">
              <h2 id="home-base-heading">Your base resume</h2>
              {state.base ? (
                <>
                  <p>
                    <Link className="home-name" href={`/resumes/${state.base.id}/edit`}>
                      {state.base.name}
                    </Link>
                  </p>
                  <p className="hint">Updated {relativeDay(state.base.updatedAt)}. Every tailored resume starts from this one.</p>
                  <p>
                    <Link href="/profile" className="link-go">
                      Replace it on your profile
                    </Link>
                  </p>
                </>
              ) : (
                <p className="muted">
                  None yet. <Link href="/profile">Upload your resume on your profile</Link> and it becomes the one every job is tailored from.
                </p>
              )}
            </section>
          </div>
        )}

        {state.kind === "ready" && course && nextLesson && (
          <section className="card home-learn" aria-labelledby="home-learn-heading">
            <div>
              <h2 id="home-learn-heading">Learn next</h2>
              <p>
                <strong>{course.title}</strong>
                {audience && course.audience.includes(audience) ? <span className="badge">For {AUDIENCE_WORDS[audience]}</span> : null}
              </p>
              <p className="muted">
                {finished > 0 ? `${finished} of ${lessons.length} lessons finished. Next: ` : `${lessons.length} short lessons. First: `}
                {nextLesson.title} ({nextLesson.minutes} minutes).
              </p>
              <div className="home-learn-progress">
                <progress value={finished} max={lessons.length} aria-label={`Lessons finished in ${course.title}`} />
                <span className="hint">
                  {finished} of {lessons.length} in this course
                  {offered.length > lessons.length ? ` · ${finishedInAll} of ${offered.length} across your courses` : ""}
                </span>
              </div>
            </div>
            <div className="home-learn-actions">
              <Link href={lessonPath(nextLesson)} className="btn btn-primary">
                {progress[nextLesson.slug] ? "Continue the lesson" : "Start the lesson"}
              </Link>
              <Link href="/learn" className="link-go">
                All courses
              </Link>
            </div>
          </section>
        )}
      </div>
    </AppShell>
  );
}
