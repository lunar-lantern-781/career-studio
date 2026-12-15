"use client";

import Link from "next/link";
import { useState } from "react";
import { describeError } from "@/lib/api";
import { lessonPath, lessonsIn } from "@/lib/learn/catalog";
import { coursesFor } from "@/lib/learn/audience";
import { AUDIENCE_WORDS, COURSES } from "@/lib/learn/course";
import { doneCount } from "@/lib/learn/progress";
import { BackLink } from "../BackLink";
import { AppShell } from "../AppShell";
import { ConfirmDialog } from "../Dialog";
import { useSession } from "../Session";
import { CourseIcon, courseStyle } from "./courseLook";
import { LessonSearch } from "./LessonSearch";
import { useAudience } from "./useAudience";
import { useLessons } from "./useLessons";
import { useProgress } from "./useProgress";

/** The Learn page: the courses. One that has lessons opens to its list of them; the others say what they will cover. */
export function LearnCatalog() {
  const { progress, startAgain } = useProgress();
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const { all } = useLessons();
  const session = useSession();
  const open = COURSES.filter((c) => lessonsIn(c.key, all).length > 0);
  const coming = COURSES.filter((c) => lessonsIn(c.key, all).length === 0);
  const begun = Object.keys(progress).length > 0;
  const { audience, known, role } = useAudience();
  const { forYou, others } = coursesFor(open, audience);
  // Personal only when the profile says who they are and there is something for them: otherwise one list, as for anyone.
  const personal = known && audience !== null && forYou.length > 0 && others.length > 0;
  // What there is in all, for the top of the page.
  const everyLesson = open.flatMap((c) => lessonsIn(c.key, all));
  const hours = Math.round(everyLesson.reduce((sum, l) => sum + l.minutes, 0) / 60);
  const finishedInAll = doneCount(progress, everyLesson.map((l) => l.slug));

  return (
    <AppShell>
      {/* The top of the page: what Learn is, how much of it there is, and how far this person has got. */}
      <div className="learn-hero">
        <div className="learn-hero-text">
          <div className="learn-hero-title">
            <BackLink href="/home" to="Home" />
            <h1>Learn</h1>
          </div>
          <p>Choose a course. Each one is made of small lessons, about ten minutes each, told step by step with a picture that changes as you go.</p>
          <dl className="learn-hero-stats" aria-label="What there is to learn">
            <div>
              <dt>Courses</dt>
              <dd>{open.length}</dd>
            </div>
            <div>
              <dt>Lessons</dt>
              <dd>{everyLesson.length}</dd>
            </div>
            <div>
              <dt>Hours, about</dt>
              <dd>{hours}</dd>
            </div>
            {begun && (
              <div>
                <dt>Finished by you</dt>
                <dd>{finishedInAll}</dd>
              </div>
            )}
          </dl>
        </div>
        <span className="learn-progress-actions">
          {/* Only the owner writes lessons; the server refuses anyone else whatever this page shows. */}
          {session?.owner && (
            <Link href="/learn/studio" className="btn">
              Lesson studio
            </Link>
          )}
          {begun && (
            <button type="button" className="btn" onClick={() => setAsking(true)}>
              Start again
            </button>
          )}
        </span>
      </div>
      <LessonSearch />
      {problem && (
        <div className="notice error" role="alert">
          <div>{problem}</div>
        </div>
      )}

      {/* Chosen from the profile: the courses for the person's line of work first, the rest after. Nothing is hidden. */}
      {personal && (
        <p className="learn-for-you">
          <strong>Chosen for you</strong> from your profile{role ? ` (${role})` : ""}: courses for {AUDIENCE_WORDS[audience!]} come first.{" "}
          <Link href="/profile">Change your role on your profile</Link>
        </p>
      )}
      {known && audience && forYou.length === 0 && (
        <div className="notice warning">
          <div>
            <strong>No course is written for {AUDIENCE_WORDS[audience]} yet.</strong>
            <p>Every course is listed below, and more are being written.</p>
          </div>
        </div>
      )}
      {[
        { id: "learn-courses-heading", title: personal ? "For you" : "Courses", label: "Courses", list: personal ? forYou : open, hidden: !personal },
        ...(personal && others.length > 0 ? [{ id: "learn-other-heading", title: "Other courses", label: "Other courses", list: others, hidden: false }] : []),
      ].map(({ id, title, label, list, hidden }) => (
        <section key={id} aria-labelledby={id} className="learn-courses-section">
          <h2 id={id} className={hidden ? "sr-only" : undefined}>
            {title}
          </h2>
          {id === "learn-other-heading" && <p className="muted">For other lines of work. Open to everyone.</p>}
          <ul className="learn-courses" aria-label={label}>
            {list.map((c) => {
              const lessons = lessonsIn(c.key, all);
              const done = doneCount(progress, lessons.map((l) => l.slug));
              // Within this course: the lesson already begun comes first; otherwise the first one not yet finished.
              const started = lessons.some((l) => progress[l.slug]);
              const next = lessons.find((l) => progress[l.slug] && !progress[l.slug]!.done) ?? lessons.find((l) => !progress[l.slug]?.done);
              const minutes = lessons.reduce((sum, l) => sum + l.minutes, 0);
              return (
                <li key={c.key} className={`card learn-course is-row${done === lessons.length ? " is-finished" : ""}`} style={courseStyle(c.key)}>
                  <div className="learn-course-head">
                    <CourseIcon course={c.key} />
                    <h3>
                      <Link href={`/learn/${c.key}`} className="row-main">
                        {c.title}
                      </Link>
                    </h3>
                  </div>
                  <p>{c.about}</p>
                  <p className="learn-course-meta">
                    <span>{lessons.length} lessons</span>
                    <span>about {minutes} minutes</span>
                    <span>{c.modules.length} modules</span>
                  </p>
                  <div className="learn-course-progress">
                    <progress value={done} max={lessons.length} aria-label={`${c.title}: lessons finished`} />
                    <span>
                      {done} of {lessons.length} finished
                    </span>
                  </div>
                  <div className="learn-course-actions">
                    {next && (
                      <Link href={lessonPath(next)} className="btn btn-primary">
                        {started ? "Continue" : "Start"}: {next.title}
                      </Link>
                    )}
                    <Link href={`/learn/${c.key}`} className="link-go">
                      See the lessons<span className="sr-only"> in {c.title}</span>
                    </Link>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      <section aria-labelledby="learn-coming-heading" className="learn-courses-section">
        <h2 id="learn-coming-heading">Coming courses</h2>
        <p className="muted">Not written yet. They are listed so you can see what is planned.</p>
        <ul className="learn-courses" aria-label="Coming courses">
          {coming.map((c) => (
            <li key={c.key} className="card learn-course is-coming" style={courseStyle(c.key)}>
              <div className="learn-course-head">
                <CourseIcon course={c.key} />
                <h3>{c.title}</h3>
              </div>
              <p>{c.about}</p>
              <p className="hint">Will cover: {c.topics.join(", ")}.</p>
              <span className="badge">Coming</span>
            </li>
          ))}
        </ul>
      </section>

      <ConfirmDialog
        open={asking}
        title="Start again?"
        danger
        confirmLabel="Start again"
        message={<p>Your progress in every lesson of every course will be forgotten, on this device and in your account. The lessons themselves stay as they are.</p>}
        onConfirm={() => {
          setAsking(false);
          setProblem(null);
          startAgain().catch((e: unknown) => setProblem(`Your progress was not cleared. ${describeError(e)}`));
        }}
        onClose={() => setAsking(false)}
      />
    </AppShell>
  );
}
