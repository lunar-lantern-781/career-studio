"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { api, describeError } from "@/lib/api";
import { dayAndTime } from "@/lib/library";
import { KIND_WORDS, PRIORITY_WORDS, STATUS_WORDS, asText, byStatus, lessonFor, standing, type InterviewPrep as Prep } from "@/lib/prep";

type LoadState = { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready" };

/**
 * Preparation for the interview for one job (ADR 0033): what the role is really asking for, what to prepare
 * (set against the person's own profile, with a lesson where the Learning Studio has one), the questions
 * likely to be asked, and which of their own work to have ready. Made when asked for, kept with the job.
 */
export function InterviewPrep({ positionId, title, announce }: { positionId: string; title: string; announce: (message: string) => void }) {
  const [load, setLoad] = useState<LoadState>({ kind: "loading" });
  const [reloadToken, setReloadToken] = useState(0);
  const [prep, setPrep] = useState<Prep | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ message: string; profile: boolean } | null>(null);
  const [copied, setCopied] = useState("");
  /** The topic being explained now, the one just explained (shown open), and what went wrong for a topic, if anything. */
  const [explaining, setExplaining] = useState<string | null>(null);
  const [justExplained, setJustExplained] = useState<string | null>(null);
  const [explainProblem, setExplainProblem] = useState<{ topic: string; message: string } | null>(null);
  const resultRef = useRef<HTMLHeadingElement>(null);
  const focusResult = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    setLoad({ kind: "loading" });
    api
      .getInterviewPrep(positionId, controller.signal)
      .then((r) => {
        setPrep(r.data.prep);
        setLoad({ kind: "ready" });
      })
      .catch((e: unknown) => {
        if (!controller.signal.aborted) setLoad({ kind: "error", message: describeError(e) });
      });
    return () => controller.abort();
  }, [positionId, reloadToken]);

  useEffect(() => {
    if (focusResult.current && prep) {
      focusResult.current = false;
      resultRef.current?.focus();
    }
  }, [prep]);

  const prepare = async () => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    setCopied("");
    announce("Preparing. This can take up to a minute…");
    try {
      const r = await api.prepareInterview(positionId);
      focusResult.current = true;
      setPrep(r.data);
      announce(`Your preparation is ready: ${standing(r.data.topics) || "nothing to prepare was found"}.`);
    } catch (e) {
      const message = describeError(e);
      setProblem({ message, profile: (e as { code?: string }).code === "profile_empty" });
      announce(`The preparation could not be made. ${message}`);
    } finally {
      setBusy(false);
    }
  };

  const explain = async (topic: string) => {
    if (explaining) return;
    setExplaining(topic);
    setExplainProblem(null);
    announce(`Writing a detailed explanation of ${topic}. This can take up to a minute…`);
    try {
      const r = await api.explainPrepTopic(positionId, topic);
      setPrep(r.data);
      setJustExplained(topic);
      announce(`${topic} is explained in detail below.`);
    } catch (e) {
      const message = describeError(e);
      setExplainProblem({ topic, message });
      announce(`${topic} could not be explained. ${message}`);
    } finally {
      setExplaining(null);
    }
  };

  const copy = async () => {
    if (!prep) return;
    try {
      await navigator.clipboard.writeText(asText(prep, title));
      setCopied("Copied. Paste it into your notes.");
    } catch {
      setCopied("Could not copy from here.");
    }
  };

  return (
    <section className="card prep" aria-labelledby="prep-heading">
      <h2 id="prep-heading">Prepare for the interview</h2>
      <p className="muted">
        What this role is really asking for, what to study before the interview set against your own profile, the questions you are likely to be asked, and which of your
        own work to have ready to talk about.
      </p>

      {load.kind === "loading" && <p className="hint">Loading…</p>}
      {load.kind === "error" && (
        <div className="notice error" role="alert">
          <div>
            <strong>The preparation could not be loaded.</strong>
            <p>{load.message}</p>
          </div>
          <div className="actions">
            <button type="button" className="btn btn-sm" onClick={() => setReloadToken((n) => n + 1)}>
              Try again
            </button>
          </div>
        </div>
      )}

      {load.kind === "ready" && (
        <>
          <div className="prep-actions">
            <button type="button" className={`btn${prep ? "" : " btn-primary"}`} onClick={prepare} disabled={busy} aria-busy={busy}>
              {busy ? "Preparing…" : prep ? "Prepare again" : "Prepare me for this interview"}
            </button>
            {prep && (
              <button type="button" className="btn" onClick={copy}>
                Copy as notes
              </button>
            )}
            <span role="status" className="hint">
              {busy ? "Reading the description against your profile. This can take up to a minute." : copied}
            </span>
          </div>
          {!prep && !busy && <p className="hint">It uses your profile's skills and the resume that goes with this job. Keep your profile up to date for a truer picture.</p>}
          {problem && (
            <div className="notice error" role="alert">
              <div>
                <strong>The preparation could not be made.</strong>
                <p>
                  {problem.message} {problem.profile && <Link href="/profile">Open your profile</Link>}
                </p>
              </div>
            </div>
          )}
        </>
      )}

      {load.kind === "ready" && prep && (
        <div className="prep-result">
          <h3 ref={resultRef} tabIndex={-1} className="prep-title">
            Your preparation
          </h3>
          <p className="hint">
            Made {dayAndTime(prep.createdAt)} {prep.method === "ai" ? "by the AI agent, and checked against your profile" : "without AI"}. {standing(prep.topics) && `${standing(prep.topics)}.`}
          </p>
          {prep.warnings.map((w) => (
            <div key={w} className="notice warning">
              <div>
                <p>{w}</p>
              </div>
            </div>
          ))}

          {(prep.roleFocus || prep.expectations.length > 0) && (
            <section className="prep-block is-role" aria-labelledby="prep-role-heading">
              <h3 id="prep-role-heading">What this role is really about</h3>
              {prep.roleFocus && <p className="prep-focus">{prep.roleFocus}</p>}
              {prep.expectations.length > 0 && (
                <ol className="prep-expectations" aria-label="What they expect, most important first">
                  {prep.expectations.map((e) => (
                    <li key={e.area}>
                      <strong>{e.area}</strong>
                      <span>{e.why}</span>
                      {e.evidence && <q className="prep-evidence">{e.evidence}</q>}
                    </li>
                  ))}
                </ol>
              )}
            </section>
          )}

          {prep.topics.length > 0 && (
            <section className="prep-block" aria-labelledby="prep-topics-heading">
              <h3 id="prep-topics-heading">What to prepare</h3>
              <p className="hint">The points under each topic are a checklist. Choose “Explain in detail” on a topic for a full explanation of each point, with examples. Each one uses one of your AI uses and is kept here.</p>
              {byStatus(prep.topics).map((group) => (
                <div key={group.status} className={`prep-group is-${group.status}`}>
                  <h4>
                    {STATUS_WORDS[group.status].heading} <span className="prep-count">{group.topics.length}</span>
                  </h4>
                  <p className="hint">{STATUS_WORDS[group.status].about}</p>
                  <ul className="prep-topics" aria-label={STATUS_WORDS[group.status].heading}>
                    {group.topics.map((t) => {
                      const lesson = lessonFor(t);
                      return (
                        <li key={t.topic}>
                          <div className="prep-topic-head">
                            <strong>{t.topic}</strong>
                            <span className={`badge prep-priority is-${t.priority}`}>{PRIORITY_WORDS[t.priority]}</span>
                            {t.profileSkill && t.profileSkill.toLowerCase() !== t.topic.toLowerCase() && <span className="hint">covered by your “{t.profileSkill}”</span>}
                          </div>
                          {t.whatToKnow.length > 0 && (
                            <ul className="prep-points">
                              {t.whatToKnow.map((w) => (
                                <li key={w}>{w}</li>
                              ))}
                            </ul>
                          )}
                          {t.evidence && <q className="prep-evidence">{t.evidence}</q>}
                          <div className="prep-topic-actions">
                            {!t.detail && (
                              <button
                                type="button"
                                className="btn btn-sm"
                                onClick={() => explain(t.topic)}
                                disabled={explaining !== null}
                                aria-busy={explaining === t.topic}
                                // Each topic has this button, so its name says which topic it is for.
                                aria-label={explaining === t.topic ? `Writing the explanation of ${t.topic}…` : `Explain in detail: ${t.topic}`}
                              >
                                {explaining === t.topic ? "Writing the explanation…" : "Explain in detail"}
                              </button>
                            )}
                            {lesson && (
                              <Link className="prep-lesson" href={lesson.href}>
                                {lesson.label} →
                              </Link>
                            )}
                          </div>
                          {explainProblem?.topic === t.topic && (
                            <p role="alert" className="field-error">
                              {explainProblem.message}
                            </p>
                          )}
                          {t.detail && (
                            <details className="prep-detail" open={justExplained === t.topic}>
                              <summary>
                                Detailed explanation<span className="sr-only"> of {t.topic}</span>
                              </summary>
                              {t.detail.overview && <p className="prep-detail-overview">{t.detail.overview}</p>}
                              {t.detail.points.map((p) => (
                                <section key={p.point} className="prep-point">
                                  <h5>{p.point}</h5>
                                  {p.explanation.split("\n").filter((line) => line.trim().length > 0).map((line, i) => (
                                    <p key={i}>{line}</p>
                                  ))}
                                  {p.example && (
                                    <figure className="learn-code">
                                      <figcaption>Example</figcaption>
                                      {/* Focusable so that a wide line can be scrolled with the keyboard. */}
                                      <pre tabIndex={0} aria-label={`Example for: ${p.point}`}>
                                        <code>{p.example}</code>
                                      </pre>
                                    </figure>
                                  )}
                                  {p.sayIt && (
                                    <p className="prep-say">
                                      <strong>How to open your answer:</strong> {p.sayIt}
                                    </p>
                                  )}
                                </section>
                              ))}
                              {t.detail.mistakes.length > 0 && (
                                <div className="prep-mistakes">
                                  <strong>Common mistakes</strong>
                                  <ul className="prep-points">
                                    {t.detail.mistakes.map((m) => (
                                      <li key={m}>{m}</li>
                                    ))}
                                  </ul>
                                </div>
                              )}
                              <p className="hint">Written by AI as a study aid. Check anything you plan to rely on against the official documentation.</p>
                            </details>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </section>
          )}

          {prep.questions.length > 0 && (
            <section className="prep-block" aria-labelledby="prep-questions-heading">
              <h3 id="prep-questions-heading">Questions you are likely to be asked</h3>
              <p className="hint">Answer each one aloud first. Then open it to see what a strong answer covers.</p>
              <ol className="prep-questions">
                {prep.questions.map((q) => (
                  <li key={q.question}>
                    <details>
                      <summary>
                        <span className="prep-question">{q.question}</span>
                        <span className="badge">{KIND_WORDS[q.kind]}</span>
                        {q.topic && <span className="badge">{q.topic}</span>}
                      </summary>
                      {q.goodAnswer.length > 0 ? (
                        <ul className="prep-points">
                          {q.goodAnswer.map((g) => (
                            <li key={g}>{g}</li>
                          ))}
                        </ul>
                      ) : (
                        <p className="hint">No notes for this one.</p>
                      )}
                    </details>
                  </li>
                ))}
              </ol>
            </section>
          )}

          {prep.stories.length > 0 && (
            <section className="prep-block" aria-labelledby="prep-stories-heading">
              <h3 id="prep-stories-heading">From your own work, have ready</h3>
              <p className="hint">Suggested from your resume. Tell them as they really happened: what the situation was, what you did, and what came of it.</p>
              <ul className="prep-stories">
                {prep.stories.map((s) => (
                  <li key={`${s.fromWork}-${s.prompt}`}>
                    <strong>{s.fromWork}</strong>
                    <span>{s.prompt}</span>
                    {s.about && <span className="hint">Speaks to: {s.about}</span>}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </section>
  );
}
