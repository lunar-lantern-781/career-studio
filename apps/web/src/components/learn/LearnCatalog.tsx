"use client";

import Link from "next/link";
import { useState } from "react";
import { describeError } from "@/lib/api";
import { lessonPath, lessonsIn } from "@/lib/learn/catalog";
import { COURSES } from "@/lib/learn/course";
import { doneCount } from "@/lib/learn/progress";
import { AppShell } from "../AppShell";
import { BackLink } from "../BackLink";
import { ConfirmDialog } from "../Dialog";
import { useSession } from "../Session";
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

  return (
    <AppShell>
      <BackLink href="/home" to="Home" />
      <div className="page-head">
        <div>
          <h1>Learn</h1>
          <p className="muted">Choose a course. Each one is made of small lessons, about ten minutes each, told step by step with a picture that changes as you go.</p>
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
      {problem && (
        <div className="notice error" role="alert">
          <div>{problem}</div>
        </div>
      )}

      <section aria-labelledby="learn-courses-heading" className="learn-courses-section">
        <h2 id="learn-courses-heading" className="sr-only">
          Courses
        </h2>
        <ul className="learn-courses" aria-label="Courses">
          {open.map((c) => {
            const lessons = lessonsIn(c.key, all);
            const done = doneCount(progress, lessons.map((l) => l.slug));
            // Within this course: the lesson already begun comes first; otherwise the first one not yet finished.
            const started = lessons.some((l) => progress[l.slug]);
            const next = lessons.find((l) => progress[l.slug] && !progress[l.slug]!.done) ?? lessons.find((l) => !progress[l.slug]?.done);
            const minutes = lessons.reduce((sum, l) => sum + l.minutes, 0);
            return (
              <li key={c.key} className="card learn-course">
                <h3>
                  <Link href={`/learn/${c.key}`}>{c.title}</Link>
                </h3>
                <p>{c.about}</p>
                <p className="hint">
                  {lessons.length} lessons · about {minutes} minutes · {c.modules.length} modules
                </p>
                <div className="learn-course-progress">
                  <progress value={done} max={lessons.length} aria-label={`${c.title}: lessons finished`} />
                  <span>
                    {done} of {lessons.length} finished
                  </span>
                </div>
                <div className="learn-course-actions">
                  <Link href={`/learn/${c.key}`} className="btn">
                    See the lessons<span className="sr-only"> in {c.title}</span>
                  </Link>
                  {next && (
                    <Link href={lessonPath(next)} className="btn btn-primary">
                      {started ? "Continue" : "Start"}: {next.title}
                    </Link>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby="learn-coming-heading" className="learn-courses-section">
        <h2 id="learn-coming-heading">Coming courses</h2>
        <p className="muted">Not written yet. They are listed so you can see what is planned.</p>
        <ul className="learn-courses" aria-label="Coming courses">
          {coming.map((c) => (
            <li key={c.key} className="card learn-course is-coming">
              <h3>{c.title}</h3>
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
