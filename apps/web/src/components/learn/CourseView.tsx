"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { findCourse, lessonPath, lessonsIn, modulesIn } from "@/lib/learn/catalog";
import { doneCount } from "@/lib/learn/progress";
import { AppShell } from "../AppShell";
import { BackLink } from "../BackLink";
import { useLessons } from "./useLessons";
import { useProgress } from "./useProgress";

/** One course: its modules in order, each with its small lessons, how far you have got, and what is still to come. */
export function CourseView() {
  const { course: key } = useParams<{ course: string }>();
  const course = findCourse(key);
  const { progress } = useProgress();
  const { all, drafts } = useLessons();
  const lessons = lessonsIn(key, all);

  if (!course || lessons.length === 0)
    return (
      <AppShell>
        <BackLink href="/learn" to="Learn" />
        <div className="page-head">
          <h1>{course ? `${course.title} is not ready yet` : "Course not found"}</h1>
        </div>
        <p>
          {course ? "This course has no lessons yet." : "There is no course at this address."} <Link href="/learn">See all courses</Link>.
        </p>
      </AppShell>
    );

  const modules = modulesIn(key, all);
  const done = doneCount(progress, lessons.map((l) => l.slug));
  const upNext = lessons.find((l) => progress[l.slug] && !progress[l.slug]!.done) ?? lessons.find((l) => !progress[l.slug]?.done);
  const begun = lessons.some((l) => progress[l.slug]);

  return (
    <AppShell>
      <BackLink href="/learn" to="Learn" />
      <div className="page-head">
        <div>
          <h1>{course.title}</h1>
          <p className="muted">{course.about}</p>
        </div>
      </div>

      <section className="card learn-progress" aria-labelledby="learn-progress-heading">
        <div>
          <h2 id="learn-progress-heading" className="learn-small-heading">
            Your progress
          </h2>
          <p>
            <strong>
              {done} of {lessons.length}
            </strong>{" "}
            lessons finished. <span className="hint">Saved to your account.</span>
          </p>
        </div>
        {upNext && (
          <Link href={lessonPath(upNext)} className="btn btn-primary">
            {begun ? "Continue" : "Start"}: {upNext.title}
          </Link>
        )}
      </section>

      <ol className="learn-modules">
        {modules.map((m, index) => (
          <li key={m.key} className="card">
            <div className="learn-module-head">
              <h2>
                <span className="learn-step-number">{index + 1}</span> {m.title}
              </h2>
              {m.lessons.length > 0 && (
                <span className="badge">
                  {doneCount(progress, m.lessons.map((l) => l.slug))} of {m.lessons.length} done
                </span>
              )}
            </div>
            <p className="muted">{m.about}</p>
            {m.lessons.length > 0 && (
              <ul className="learn-lessons" aria-label={`${m.title} lessons`}>
                {m.lessons.map((lesson) => {
                  const mine = progress[lesson.slug];
                  return (
                    <li key={lesson.slug}>
                      <Link href={lessonPath(lesson)} className="learn-lesson-link">
                        {lesson.title}
                      </Link>
                      {drafts.has(lesson.slug) && <span className="badge">Draft: only you see this</span>}
                      <span className="hint">
                        {lesson.minutes} min · {lesson.steps.length} steps · {lesson.level}
                        {mine?.done ? " · Finished" : mine ? ` · Step ${mine.step} of ${lesson.steps.length}` : ""}
                      </span>
                      <p>{lesson.summary}</p>
                    </li>
                  );
                })}
              </ul>
            )}
            <p className="hint">Coming: {m.coming.join(", ")}.</p>
          </li>
        ))}
      </ol>
    </AppShell>
  );
}
