"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { findCourse, findLesson, lessonPath, lessonsIn, neighbours } from "@/lib/learn/catalog";
import { CALLOUT_LABELS, MODULES, STEP_KIND_LABELS, type Prediction, type StepLesson } from "@/lib/learn/course";
import type { SimulationType } from "@/lib/learn/types";
import { AppShell } from "../AppShell";
import { BackLink } from "../BackLink";
import { AlgoPlayer } from "./AlgoPlayer";
import { ApiGatewaySim } from "./ApiGatewaySim";
import { CodeView } from "./CodeView";
import { ExerciseBox } from "./ExerciseBox";
import { HaArchitectureSim } from "./HaArchitectureSim";
import { LoadBalancerSim } from "./LoadBalancerSim";
import { Scene } from "./Scene";
import { useLesson, useLessons } from "./useLessons";
import { useProgress } from "./useProgress";
import { useSession } from "../Session";
import { hasAccount } from "@/lib/account";
import { VISITOR_STEPS, beyondPreview } from "@/lib/learn/access";

/** The playgrounds a "try" step may name. A lesson is data; these are the only things that data can put on the page. */
const SIMULATIONS: Record<SimulationType, () => ReactNode> = {
  load_balancer: () => <LoadBalancerSim />,
  api_gateway: () => <ApiGatewaySim />,
  ha_architecture: () => <HaArchitectureSim />,
  algo_binary_search: () => <AlgoPlayer algo="binary-search" />,
  algo_pair_sum: () => <AlgoPlayer algo="pair-sum" />,
  algo_bubble_sort: () => <AlgoPlayer algo="bubble-sort" />,
  algo_brackets: () => <AlgoPlayer algo="brackets" />,
  algo_bst: () => <AlgoPlayer algo="bst" />,
  algo_level_order: () => <AlgoPlayer algo="level-order" />,
  algo_linked_list: () => <AlgoPlayer algo="linked-list" />,
  algo_reverse_list: () => <AlgoPlayer algo="reverse-list" />,
  algo_recursion: () => <AlgoPlayer algo="recursion" />,
};

/** Text with `code` between backticks. Nothing else in a lesson's text is treated as markup. */
function Text({ children }: { children: string }) {
  const parts = children.split("`");
  return <>{parts.map((part, i) => (i % 2 === 1 ? <code key={i}>{part}</code> : part))}</>;
}

function Quiz({ lesson }: { lesson: StepLesson }) {
  const [chosen, setChosen] = useState<Record<number, number>>({});
  const [checked, setChecked] = useState(false);
  const right = lesson.quiz.filter((q, i) => chosen[i] === q.answer).length;
  const all = Object.keys(chosen).length === lesson.quiz.length;
  return (
    <form
      className="learn-quiz"
      onSubmit={(e) => {
        e.preventDefault();
        setChecked(true);
      }}
    >
      {lesson.quiz.map((q, i) => {
        const correct = chosen[i] === q.answer;
        return (
          <fieldset key={i} className="learn-question">
            <legend>
              {i + 1}. {q.question}
            </legend>
            {q.options.map((option, o) => (
              <label key={o} className="choice">
                <input
                  type="radio"
                  name={`quiz-${i}`}
                  checked={chosen[i] === o}
                  onChange={() => {
                    setChosen((c) => ({ ...c, [i]: o }));
                    setChecked(false);
                  }}
                />
                <span>{option}</span>
              </label>
            ))}
            {checked && chosen[i] !== undefined && (
              <p className={`learn-answer ${correct ? "is-right" : "is-wrong"}`}>
                <strong>{correct ? "Correct." : `Not quite. The answer is: ${q.options[q.answer]}.`}</strong> {q.why}
              </p>
            )}
          </fieldset>
        );
      })}
      <div className="learn-quiz-actions">
        <button type="submit" className="btn btn-primary" disabled={!all}>
          Check my answers
        </button>
        <span role="status" className="hint">
          {checked ? `${right} of ${lesson.quiz.length} correct.` : all ? "" : "Answer every question to check them."}
        </span>
      </div>
    </form>
  );
}

/** Guess before you are told. The answer and the reason appear at once; nothing is recorded. */
function Predict({ predict }: { predict: Prediction }) {
  const [chosen, setChosen] = useState<number | null>(null);
  return (
    <fieldset className="learn-question learn-predict">
      <legend>{predict.question}</legend>
      {predict.options.map((option, o) => (
        <label key={o} className="choice">
          <input type="radio" name="predict" checked={chosen === o} onChange={() => setChosen(o)} />
          <span>
            <code>{option}</code>
          </span>
        </label>
      ))}
      <p role="status" className={chosen === null ? "hint" : `learn-answer ${chosen === predict.answer ? "is-right" : "is-wrong"}`}>
        {chosen === null ? (
          "Choose one, then carry on to see it happen."
        ) : (
          <>
            <strong>{chosen === predict.answer ? "Right." : "Not this one."}</strong> {chosen === predict.answer ? predict.why : "The next steps show why."}
          </>
        )}
      </p>
    </fieldset>
  );
}

/** Longer material for after the lesson, closed until asked for: it is there for those who want more, not in the way of those who do not. */
function Deeper({ lesson }: { lesson: StepLesson }) {
  const more = lesson.deeper;
  if (!more) return null;
  return (
    <section className="card learn-deeper" aria-labelledby="learn-deeper-heading">
      <h2 id="learn-deeper-heading">Go deeper</h2>
      <p className="muted">Optional, for when you want more than the basics.</p>
      <details className="learn-details">
        <summary>Build it yourself</summary>
        <p>
          <Text>{more.handsOn.goal}</Text>
        </p>
        <ol className="learn-flow">
          {more.handsOn.steps.map((s, i) => (
            <li key={i}>
              <Text>{s}</Text>
            </li>
          ))}
        </ol>
        {more.handsOn.code && (
          <figure className="learn-code">
            <figcaption>{more.handsOn.code.caption}</figcaption>
            {/* Focusable so that a long listing can be scrolled with the keyboard. */}
            <pre tabIndex={0} aria-label={more.handsOn.code.caption}>
              <code>{more.handsOn.code.text}</code>
            </pre>
          </figure>
        )}
        {more.handsOn.cleanup && (
          <>
            <h3>Clean up afterwards</h3>
            <ul>
              {more.handsOn.cleanup.map((c, i) => (
                <li key={i}>
                  <Text>{c}</Text>
                </li>
              ))}
            </ul>
          </>
        )}
      </details>
      <details className="learn-details">
        <summary>When it fails in production</summary>
        <ul className="learn-failures">
          {more.failures.map((f) => (
            <li key={f.scenario}>
              <h3>{f.scenario}</h3>
              <p>
                <strong>What you see:</strong> <Text>{f.symptom}</Text>
              </p>
              <p>
                <strong>What to do:</strong> <Text>{f.recovery}</Text>
              </p>
            </li>
          ))}
        </ul>
      </details>
      <details className="learn-details">
        <summary>Trade-offs and alternatives</summary>
        <dl className="learn-parts">
          {more.tradeoffs.map((t) => (
            <div key={t.point}>
              <dt>{t.point}</dt>
              <dd>
                <Text>{t.detail}</Text>
              </dd>
            </div>
          ))}
        </dl>
      </details>
      <details className="learn-details">
        <summary>Interview practice</summary>
        <p className="muted">Answer aloud first, then read what a good answer covers.</p>
        {more.interview.map((q) => (
          <div key={q.question} className="learn-interview">
            <h3>{q.question}</h3>
            <ul>
              {q.covers.map((c, i) => (
                <li key={i}>
                  <Text>{c}</Text>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </details>
    </section>
  );
}

const typingIn = (target: EventTarget | null) => target instanceof HTMLElement && (["INPUT", "SELECT", "TEXTAREA"].includes(target.tagName) || target.isContentEditable);

/**
 * One lesson, a step at a time: a picture that changes on the left, a short explanation of what changed and
 * why on the right. Nothing here calls AI or the server; the lesson is data and the picture is drawn from it.
 */
export function LessonPlayer() {
  const { course: courseKey, lesson: slug } = useParams<{ course: string; lesson: string }>();
  const course = findCourse(courseKey);
  const { all, full, drafts, loaded } = useLessons();
  // The list knows whether there is such a lesson; the lesson itself is fetched by itself, now.
  const info = findLesson(courseKey, slug, all);
  const { lesson, state: lessonState } = useLesson(info?.slug, full);
  const { progress, reach } = useProgress();
  const session = useSession();
  // Until the session is known nobody is treated as a visitor, so a signed-in person never sees the limit flash by.
  const visitor = session !== null && session.mode === "accounts" && !hasAccount(session);
  const total = lesson?.steps.length ?? 1;
  const [step, setStep] = useState(1);
  const [paused, setPaused] = useState(false);
  const [replay, setReplay] = useState(0);

  // The step is in the address (?step=3), so a reload or a shared link opens the same place.
  useEffect(() => {
    const wanted = Number(new URLSearchParams(window.location.search).get("step"));
    if (Number.isInteger(wanted) && wanted >= 1 && wanted <= total) setStep(wanted);
  }, [total]);

  const go = useCallback(
    (to: number) => {
      const next = Math.max(1, Math.min(total, to));
      setStep(next);
      setPaused(false);
      window.history.replaceState(null, "", next === 1 ? window.location.pathname : `${window.location.pathname}?step=${next}`);
    },
    [total],
  );

  // Reaching a step is recorded with the account (and in this browser, for when the server cannot be reached).
  useEffect(() => {
    if (lesson && !beyondPreview(visitor, step)) reach(lesson.slug, step, total);
  }, [lesson, step, total, reach]);
  const furthest = Math.max(step, lesson ? (progress[lesson.slug]?.step ?? 0) : 0);

  // Left and right arrows step through the lesson, unless the cursor is in a box or a slider.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || typingIn(e.target)) return;
      if (e.key === "ArrowRight") go(step + 1);
      else if (e.key === "ArrowLeft") go(step - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, step]);

  // The lesson's own file could not be fetched: say so, with a way to try again, and not "not found".
  if (info && course && lessonState === "failed")
    return (
      <AppShell>
        <BackLink href={`/prepare/learn/${course.key}`} to={course.title} origin="none" />
        <div className="page-head">
          <h1>{info.title}</h1>
        </div>
        <div className="notice error" role="alert">
          <div>
            <strong>The lesson could not be loaded.</strong>
            <p>Check your connection and try again.</p>
          </div>
          <div className="actions">
            <button type="button" className="btn btn-sm" onClick={() => window.location.reload()}>
              Try again
            </button>
          </div>
        </div>
      </AppShell>
    );

  // The lesson is on its way; or it is not one of the built-in ones and may be a written one that has not arrived yet.
  if ((info && lessonState === "loading") || (!info && course && !loaded))
    return (
      <AppShell>
        <div role="status" aria-busy="true" aria-label="Loading the lesson">
          <div className="skeleton" />
          <div className="skeleton" />
        </div>
      </AppShell>
    );

  if (!lesson || !course)
    return (
      <AppShell>
        <BackLink href={course ? `/prepare/learn/${course.key}` : "/prepare/learn"} to={course ? course.title : "Learn"} origin="none" />
        <div className="page-head">
          <h1>Lesson not found</h1>
        </div>
        <p>
          There is no lesson at this address. {course ? <Link href={`/prepare/learn/${course.key}`}>See the lessons in {course.title}</Link> : <Link href="/prepare/learn">See all courses</Link>}.
        </p>
      </AppShell>
    );

  const current = lesson.steps[step - 1]!;
  const moduleInfo = MODULES.find((m) => m.key === lesson.module)!;
  const inModule = lessonsIn(course.key, all).filter((l) => l.module === lesson.module);
  const { previous, next } = neighbours(lesson, all);
  const last = step === total;
  const locked = beyondPreview(visitor, step);
  // A step beyond the preview is not drawn until it is known who is asking: otherwise a visitor who opened
  // its address directly would see it for a moment before the limit applied.
  const waiting = session === null && step > VISITOR_STEPS;

  return (
    <AppShell>
      <BackLink href={`/prepare/learn/${course.key}`} to={course.title} origin="none" />
      {drafts.has(lesson.slug) && (
        <div className="notice warning">
          <div>
            <strong>This is a draft written by AI. Only you can see it.</strong>
            <p>
              Read every step before publishing it from the <Link href="/prepare/learn/studio">lesson studio</Link>.
            </p>
          </div>
        </div>
      )}
      <div className="page-head learn-head">
        <div>
          <p className="hint">
            <Link href="/prepare/learn">Learn</Link> · <Link href={`/prepare/learn/${course.key}`}>{course.title}</Link> · {moduleInfo.title} · Lesson {inModule.findIndex((l) => l.slug === lesson.slug) + 1} of{" "}
            {inModule.length}
          </p>
          <h1>{lesson.title}</h1>
          <p className="muted">{lesson.summary}</p>
        </div>
        <ul className="learn-facts" aria-label="About this lesson">
          <li>{lesson.minutes} min</li>
          <li>{lesson.level}</li>
          <li>{total} steps</li>
        </ul>
      </div>

      {waiting ? (
        <div role="status" aria-busy="true" aria-label="Loading the lesson">
          <div className="skeleton" />
          <div className="skeleton" />
        </div>
      ) : locked ? (
        // Someone without an account reads the first steps of any lesson; the rest comes with an account.
        <section className="card learn-gate" aria-labelledby="learn-gate-heading">
          <h2 id="learn-gate-heading">Create an account to carry on</h2>
          <p>
            You have read the first {VISITOR_STEPS} of this lesson&apos;s {total} steps. The rest of it, its questions, and every other lesson are free with an
            account, and your progress is kept wherever you sign in.
          </p>
          <div className="learn-gate-actions">
            <Link href="/signup" className="btn btn-primary">
              Create an account
            </Link>
            <Link href="/signin" className="btn">
              Sign in
            </Link>
            <button type="button" className="btn" onClick={() => go(VISITOR_STEPS)}>
              Back to step {VISITOR_STEPS}
            </button>
          </div>
        </section>
      ) : (
        <div className="learn-player">
          <div className="learn-stage">
            <section className="card learn-picture" aria-label="Picture for this step">
              {current.scene && current.scene.stats.length > 0 && (
                <dl className="learn-stats">
                  {current.scene.stats.map((s) => (
                    <div key={s.label} className={s.tone ? `is-${s.tone}` : undefined}>
                      <dt>{s.label}</dt>
                      <dd>{s.value}</dd>
                    </div>
                  ))}
                </dl>
              )}
              {current.exercise ? (
                // A new exercise for each step it appears in: what was typed for one is not carried into another.
                <ExerciseBox key={`${lesson.slug}-${step}`} exercise={current.exercise} />
              ) : current.simulation ? (
                SIMULATIONS[current.simulation]()
              ) : current.code ? (
                <CodeView code={current.code} />
              ) : current.scene ? (
                <>
                  <Scene scene={current.scene} paused={paused} replay={replay} />
                  {/* The key to the lines, and the controls for what moves along them, only where something does move. */}
                  {current.scene.links.some((l) => l.flow && l.flow !== "then" && l.flow !== "feeds") && (
                    <div className="learn-picture-bar">
                      <ul className="learn-legend" aria-label="What the lines mean">
                        <li className="is-request">request</li>
                        <li className="is-heavy">heavy request</li>
                        <li className="is-probe">check or copy</li>
                        <li className="is-blocked">blocked</li>
                      </ul>
                      <span className="learn-motion">
                        <button type="button" className="btn btn-sm" onClick={() => setReplay((n) => n + 1)}>
                          Replay
                        </button>
                        <button type="button" className="btn btn-sm" aria-pressed={paused} onClick={() => setPaused((p) => !p)}>
                          {paused ? "Play" : "Pause"}
                        </button>
                      </span>
                    </div>
                  )}
                </>
              ) : null}
            </section>

            <nav className="card learn-timeline" aria-label="Steps in this lesson">
              <ol>
                {lesson.steps.map((s, i) => (
                  <li key={i} className={`is-kind-${s.kind}${i + 1 === step ? " is-current" : i + 1 <= furthest ? " is-seen" : ""}${beyondPreview(visitor, i + 1) ? " is-beyond" : ""}`}>
                    <button type="button" aria-current={i + 1 === step ? "step" : undefined} onClick={() => go(i + 1)} title={beyondPreview(visitor, i + 1) ? "With an account" : undefined}>
                      <span className="learn-timeline-number">{i + 1}</span>
                      <span className="learn-timeline-name">{s.short}</span>
                    {beyondPreview(visitor, i + 1) && <span className="sr-only"> (with an account)</span>}
                    </button>
                  </li>
                ))}
              </ol>
            </nav>
          </div>

          <div className="learn-side">
            <section className={`card learn-step-panel is-${current.kind}`} aria-labelledby="learn-step-title" aria-live="polite">
              <p className="learn-step-meta">
                <span>
                  Step {step} of {total}
                </span>
                <span className={`learn-kind is-${current.kind}`}>{STEP_KIND_LABELS[current.kind]}</span>
              </p>
              {/* Above the words, not below them: the words differ in length from step to step, and the buttons must not move. */}
              <div className="learn-step-nav">
                <button type="button" className="btn" disabled={step === 1} onClick={() => go(step - 1)}>
                  Back
                </button>
                {last ? (
                  <a className="btn btn-primary" href="#learn-check-heading">
                    Check what you learned
                  </a>
                ) : (
                  <button type="button" className="btn btn-primary" onClick={() => go(step + 1)}>
                    Next: {lesson.steps[step]!.short}
                  </button>
                )}
              </div>
              <p className="hint learn-keys">Left and right arrow keys also move between steps.</p>
              <h2 id="learn-step-title">{current.title}</h2>
              {current.body.map((p, i) => (
                <p key={i}>
                  <Text>{p}</Text>
                </p>
              ))}
              {current.predict && <Predict key={`${lesson.slug}-${step}`} predict={current.predict} />}
              {current.callout && (
                <p className={`learn-callout is-${current.callout.kind}`}>
                  <strong>{CALLOUT_LABELS[current.callout.kind]}</strong>
                  <span>
                    <Text>{current.callout.text}</Text>
                  </span>
                </p>
              )}
              {current.changes && (
                <div className="learn-changes">
                  <h3>What changed</h3>
                  <ul>
                    {current.changes.map((c, i) => (
                      <li key={i}>
                        <span className={`learn-sign is-${c.sign === "+" ? "added" : c.sign === "-" ? "removed" : "changed"}`} aria-hidden="true">
                          {c.sign === "-" ? "−" : c.sign}
                        </span>
                        <span className="sr-only">{c.sign === "+" ? "Added: " : c.sign === "-" ? "Removed: " : "Changed: "}</span>
                        <Text>{c.text}</Text>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>

            <section className="card" aria-labelledby="learn-goals-heading">
              <h2 id="learn-goals-heading" className="learn-small-heading">
                You will learn
              </h2>
              <ul className="learn-goals">
                {lesson.learn.map((g) => {
                  const reached = furthest >= g.atStep;
                  return (
                    <li key={g.text} className={reached ? "is-reached" : undefined}>
                      <span aria-hidden="true">{reached ? "✓" : "○"}</span>
                      <span>
                        {g.text}
                        <span className="sr-only">{reached ? " (covered)" : " (not yet)"}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          </div>
        </div>
      )}

      {/* The questions and the longer material belong to the end of the lesson: they appear with its last step. */}
      {last && !locked && !waiting && (
        <>
          <section className="card learn-check" aria-labelledby="learn-check-heading">
            <h2 id="learn-check-heading" tabIndex={-1}>
              Check what you learned
            </h2>
            <Quiz lesson={lesson} />
          </section>

          <Deeper lesson={lesson} />
        </>
      )}

      <nav className="learn-next" aria-label="Other lessons">
        {previous ? <Link href={lessonPath(previous)}>← {previous.title}</Link> : <span />}
        {next ? (
          <Link href={lessonPath(next)} className="btn btn-primary">
            Next lesson: {next.title}
          </Link>
        ) : (
          <Link href={`/prepare/learn/${course.key}`}>All lessons in {course.title}</Link>
        )}
      </nav>
    </AppShell>
  );
}
