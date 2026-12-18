"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { ApiError, api, describeError } from "@/lib/api";
import { lessonPath, lessonsIn } from "@/lib/learn/catalog";
import { COURSES, MODULES } from "@/lib/learn/course";
import { dayAndTime } from "@/lib/library";
import { verifyLesson, type Finding } from "@/lib/learn/verify";
import { AppShell } from "../AppShell";
import { BackLink } from "../BackLink";
import { ConfirmDialog } from "../Dialog";
import { useSession } from "../Session";
import { useLessons } from "./useLessons";

const TOPIC = { min: 10, max: 600 };
/** Courses whose lessons step through a program; the others are drawn as systems. */
const CODE_COURSES = ["javascript"];
const WRITABLE = ["system-design", "javascript"];

/**
 * Where the owner has lessons written by AI and decides which are shown. A lesson comes back as a draft. The
 * owner can run its code to see whether it prints what the lesson says, read it in the real lesson page,
 * and then publish it, take it back, or remove it. Nobody else is offered this page, and the server
 * refuses anyone else whatever is sent to it.
 */
export function LessonStudio() {
  const session = useSession();
  const { all, full, written, loaded, reload } = useLessons();
  // The lesson writer knows two kinds of lesson: a system drawn as boxes, and a JavaScript program. Other courses are written by hand for now.
  const writable = COURSES.filter((c) => c.modules.length > 0 && WRITABLE.includes(c.key));
  const [course, setCourse] = useState(writable[0]!.key);
  const modules = MODULES.filter((m) => COURSES.find((c) => c.key === course)!.modules.includes(m.key));
  const [moduleKey, setModuleKey] = useState<string>(modules[0]!.key);
  const [topic, setTopic] = useState("");
  const [topicError, setTopicError] = useState<string | null>(null);
  const [writing, setWriting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [said, setSaid] = useState("");
  const [findings, setFindings] = useState<Record<string, Finding[] | "running">>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [removing, setRemoving] = useState<{ id: string; title: string } | null>(null);
  const topicRef = useRef<HTMLTextAreaElement>(null);

  if (session && !session.owner)
    return (
      <AppShell>
        <BackLink href="/prepare/learn" to="Learn" origin="none" />
        <div className="page-head">
          <h1>Page not found</h1>
        </div>
        <p>
          There is nothing at this address. <Link href="/prepare/learn">See all courses</Link>.
        </p>
      </AppShell>
    );

  const write = async (e: FormEvent) => {
    e.preventDefault();
    const text = topic.trim();
    if (text.length < TOPIC.min) {
      setTopicError("Say what the lesson should teach, in a sentence or two.");
      return topicRef.current?.focus();
    }
    setTopicError(null);
    setProblem(null);
    setWriting(true);
    setSaid("Writing the lesson. This takes about a minute.");
    try {
      const chosen = COURSES.find((c) => c.key === course)!;
      const r = await api.writeLesson({
        course,
        courseTitle: chosen.title,
        module: moduleKey,
        moduleTitle: MODULES.find((m) => m.key === moduleKey)!.title,
        kind: CODE_COURSES.includes(course) ? "code" : "system",
        topic: text,
        existing: lessonsIn(course, all).map((l) => ({ slug: l.slug, title: l.title })),
      });
      setTopic("");
      setSaid(`“${r.data.title}” is written and waiting below as a draft.`);
      reload();
    } catch (err) {
      const message = err instanceof ApiError && err.status === 422 ? (Object.values(err.errors).flat()[0] ?? err.message) : describeError(err);
      setProblem(message);
      setSaid("");
    } finally {
      setWriting(false);
    }
  };

  const act = async (id: string, what: () => Promise<unknown>, done: string) => {
    setBusy(id);
    setProblem(null);
    try {
      await what();
      setSaid(done);
      reload();
    } catch (err) {
      setProblem(describeError(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <AppShell>
      <BackLink href="/prepare/learn" to="Learn" origin="none" />
      <div className="page-head">
        <div>
          <h1>Lesson studio</h1>
          <p className="muted">Have a lesson written by AI, check it, read it, and decide whether to publish it. Only you see this page and your drafts.</p>
        </div>
      </div>

      <form className="card studio-form" onSubmit={write} noValidate aria-labelledby="studio-write-heading">
        <h2 id="studio-write-heading">Write a lesson</h2>
        <div className="studio-where">
          <div className="field">
            <label htmlFor="studio-course">Course</label>
            <select
              id="studio-course"
              className="input"
              value={course}
              onChange={(e) => {
                setCourse(e.target.value);
                setModuleKey(COURSES.find((c) => c.key === e.target.value)!.modules[0]!);
              }}
            >
              {writable.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.title}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="studio-module">Module</label>
            <select id="studio-module" className="input" value={moduleKey} onChange={(e) => setModuleKey(e.target.value)}>
              {modules.map((m) => (
                <option key={m.key} value={m.key}>
                  {m.title}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="field">
          <label htmlFor="studio-topic">What should the lesson teach?</label>
          <textarea
            ref={topicRef}
            id="studio-topic"
            className="textarea"
            rows={3}
            maxLength={TOPIC.max}
            placeholder="For example: array map, filter and reduce, with one small example of each and when to use which"
            value={topic}
            onChange={(e) => {
              setTopic(e.target.value);
              setTopicError(null);
            }}
            aria-invalid={topicError ? true : undefined}
            aria-describedby={topicError ? "studio-topic-error" : "studio-topic-hint"}
          />
          {topicError ? (
            <span id="studio-topic-error" className="field-msg error">
              <span className="tag">Error:</span> {topicError}
            </span>
          ) : (
            <span id="studio-topic-hint" className="hint">
              One small idea works best. Only this text and the course are sent to the AI: nothing about you or anyone else. It uses one of your AI runs
              for today, and one lesson is a long answer, so it costs more than a tailored resume.
            </span>
          )}
        </div>
        <div className="studio-actions">
          <button type="submit" className="btn btn-primary" disabled={writing} aria-busy={writing}>
            {writing ? "Writing…" : "Write the lesson"}
          </button>
          <span role="status" className="hint">
            {said}
          </span>
        </div>
        {problem && (
          <div className="notice error" role="alert">
            <div>
              <strong>That did not work.</strong>
              <p>{problem}</p>
            </div>
          </div>
        )}
      </form>

      <section aria-labelledby="studio-list-heading" className="studio-list">
        <h2 id="studio-list-heading">Written lessons</h2>
        {!loaded ? (
          <div className="skeleton" role="status" aria-label="Loading" />
        ) : written.length === 0 ? (
          <p className="muted">None yet. Lessons you have written appear here as drafts.</p>
        ) : (
          <ul aria-label="Written lessons">
            {written.map(({ item, problems }) => {
              const lesson = problems.length === 0 ? full.get(item.slug) : undefined;
              const result = findings[item.id];
              const published = item.status === "published";
              return (
                <li key={item.id} className="card">
                  <div className="studio-item-head">
                    <h3>{item.title}</h3>
                    <span className={`badge${published ? " accepted" : ""}`}>{published ? "Published" : "Draft"}</span>
                  </div>
                  <p className="hint">
                    {COURSES.find((c) => c.key === item.course)?.title ?? item.course} · {MODULES.find((m) => m.key === item.module)?.title ?? item.module} · written{" "}
                    {dayAndTime(item.createdAt)}
                    {item.model ? ` by ${item.model}` : ""}
                  </p>
                  {problems.length > 0 ? (
                    <div className="notice error">
                      <div>
                        <strong>This lesson cannot be shown.</strong>
                        <p>{problems.slice(0, 4).join("; ")}. Remove it and write it again.</p>
                      </div>
                    </div>
                  ) : (
                    lesson && (
                      <div className="studio-actions">
                        <Link href={lessonPath(lesson)} className="btn">
                          Read it<span className="sr-only">: {item.title}</span>
                        </Link>
                        <button
                          type="button"
                          className="btn"
                          disabled={result === "running"}
                          aria-busy={result === "running"}
                          onClick={async () => {
                            setFindings((f) => ({ ...f, [item.id]: "running" }));
                            const found = await verifyLesson(lesson);
                            setFindings((f) => ({ ...f, [item.id]: found }));
                          }}
                        >
                          {result === "running" ? "Checking…" : "Run its code to check it"}
                          <span className="sr-only">: {item.title}</span>
                        </button>
                        <button
                          type="button"
                          className={`btn${published ? "" : " btn-primary"}`}
                          disabled={busy === item.id}
                          onClick={() => act(item.id, () => api.publishLesson(item.id, !published), published ? `“${item.title}” is a draft again.` : `“${item.title}” is published.`)}
                        >
                          {published ? "Take back to draft" : "Publish"}
                          <span className="sr-only">: {item.title}</span>
                        </button>
                      </div>
                    )
                  )}
                  {Array.isArray(result) && (
                    <ul className="studio-findings" aria-label={`Checks for ${item.title}`}>
                      {result.map((f, i) => (
                        <li key={i} className={f.ok ? "is-right" : "is-wrong"}>
                          <span aria-hidden="true">{f.ok ? "✓" : "!"}</span>
                          <span>
                            <span className="sr-only">{f.ok ? "Fine: " : "Look at this: "}</span>
                            {f.text}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                  <div>
                    <button type="button" className="btn btn-sm btn-danger" disabled={busy === item.id} onClick={() => setRemoving({ id: item.id, title: item.title })}>
                      Remove<span className="sr-only">: {item.title}</span>
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <ConfirmDialog
        open={removing !== null}
        title="Remove this lesson?"
        danger
        confirmLabel="Remove"
        message={<p>“{removing?.title}” will be deleted for everyone. This cannot be undone; writing it again uses another AI run.</p>}
        onConfirm={() => {
          const target = removing;
          setRemoving(null);
          if (target) void act(target.id, () => api.deleteGeneratedLesson(target.id), `“${target.title}” is removed.`);
        }}
        onClose={() => setRemoving(null)}
      />
    </AppShell>
  );
}
