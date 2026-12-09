"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { findCourse, lessonPath, lessonsIn, modulesIn } from "@/lib/learn/catalog";
import { doneCount } from "@/lib/learn/progress";
import { AppShell } from "../AppShell";
import { BackLink } from "../BackLink";
import { useSession } from "../Session";
import { CourseIcon, courseStyle } from "./courseLook";
import { useLessons } from "./useLessons";
import { useProgress } from "./useProgress";

/** One course: its modules in order, each with its small lessons, how far you have got, and what is still to come. */
export function CourseView() {
  const { course: key } = useParams<{ course: string }>();
  const course = findCourse(key);
  const { progress } = useProgress();
  const { all, drafts } = useLessons();
  const session = useSession();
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
  const minutes = lessons.reduce((sum, l) => sum + l.minutes, 0);
  const account = session?.signedIn === true && session.guest !== true;

  return (
    <AppShell>
      <BackLink href="/learn" to="Learn" />
      {/* The top of the course: what it is, how much there is, how far this person has got, and the way in. */}
      <div className="learn-hero is-course" style={courseStyle(key)}>
        <div className="learn-hero-text">
          <div className="learn-hero-title">
            <CourseIcon course={key} size={26} />
            <h1>{course.title}</h1>
          </div>
          <p>{course.about}</p>
          <p className="learn-course-meta">
            <span>{lessons.length} lessons</span>
            <span>about {minutes} minutes</span>
            <span>{modules.filter((m) => m.lessons.length > 0).length} modules with lessons</span>
          </p>
        </div>
        <section className="learn-hero-progress" aria-labelledby="learn-progress-heading">
          <h2 id="learn-progress-heading" className="learn-small-heading">
            Your progress
          </h2>
          <p>
            <strong>
              {done} of {lessons.length}
            </strong>{" "}
            lessons finished. <span className="hint">{account ? "Saved to your account." : "Kept in this browser. Create an account to keep it everywhere."}</span>
          </p>
          <progress value={done} max={lessons.length} aria-label={`${course.title}: lessons finished`} />
          {upNext ? (
            <Link href={lessonPath(upNext)} className="btn btn-primary btn-lg">
              {begun ? "Continue" : "Start"}: {upNext.title}
            </Link>
          ) : (
            <p className="learn-hero-done">You have finished every lesson in this course.</p>
          )}
        </section>
      </div>

      <ol className="learn-modules" style={courseStyle(key)}>
        {modules.map((m, index) => (
          <li key={m.key} className={`card${m.lessons.length === 0 ? " is-coming" : ""}`}>
            <div className="learn-module-head">
              <h2>
                <span className="learn-step-number">{index + 1}</span> {m.title}
              </h2>
              {m.lessons.length > 0 ? (
                <span className="badge">
                  {doneCount(progress, m.lessons.map((l) => l.slug))} of {m.lessons.length} done
                </span>
              ) : (
                <span className="badge">Coming</span>
              )}
            </div>
            <p className="muted">{m.about}</p>
            {m.lessons.length > 0 && (
              <ul className="learn-lessons" aria-label={`${m.title} lessons`}>
                {m.lessons.map((lesson) => {
                  const mine = progress[lesson.slug];
                  const state = mine?.done ? "done" : mine ? "begun" : "new";
                  return (
                    <li key={lesson.slug} className={`is-${state}${upNext?.slug === lesson.slug ? " is-next" : ""}`}>
                      <span className="learn-lesson-mark" aria-hidden="true">
                        {state === "done" ? "✓" : state === "begun" ? "…" : ""}
                      </span>
                      <div className="learn-lesson-body">
                        <Link href={lessonPath(lesson)} className="learn-lesson-link">
                          {lesson.title}
                        </Link>
                        {drafts.has(lesson.slug) && <span className="badge">Draft: only you see this</span>}
                        <span className="hint">
                          {lesson.minutes} min · {lesson.stepCount} steps · {lesson.level}
                          {mine?.done ? " · Finished" : mine ? ` · Step ${mine.step} of ${lesson.stepCount}` : ""}
                        </span>
                        <p>{lesson.summary}</p>
                      </div>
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
