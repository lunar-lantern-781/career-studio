"use client";

import Link from "next/link";
import { useState } from "react";
import { ApiError, api, describeError, type PrepPreview as Preview } from "@/lib/api";
import { Says } from "./Says";
import { useSession } from "./Session";

/**
 * A start on interview preparation for someone without an account (ADR 0036): from a job description if they
 * have one, otherwise from the role, skill or topic given. A short preview; an account gets the whole of it,
 * set against their own profile. It starts a free try, which has two of these.
 */
export function PrepPreview({ topic, description, onDescription }: { topic: string; description: string; onDescription: (text: string) => void }) {
  const session = useSession();
  const [prep, setPrep] = useState<Preview | null>(null);
  const [prepBusy, setPrepBusy] = useState(false);
  const [prepProblem, setPrepProblem] = useState<string | null>(null);
  const typed = topic.trim();
  const canTry = session?.guest === true || session?.guestsAllowed === true || session?.signedIn === true;

  const prepare = async () => {
    if (prepBusy) return;
    if (description.trim().length === 0 && typed.length < 2) return setPrepProblem("Paste a job description, or type a job title or skill in the box above.");
    setPrepBusy(true);
    setPrepProblem(null);
    try {
      if (!session?.signedIn) await api.startGuest();
      setPrep((await api.previewInterviewPrep({ description: description.trim(), topic: typed })).data);
    } catch (e) {
      setPrep(null);
      setPrepProblem(e instanceof ApiError && e.status === 422 ? (Object.values(e.errors).flat()[0] ?? e.message) : describeError(e));
    } finally {
      setPrepBusy(false);
    }
  };

  if (!canTry) return null;
  return (
    <section aria-labelledby="landing-prep-heading" className="card landing-prep">
      <h2 id="landing-prep-heading">Prepare for an interview</h2>
      <p className="muted">
        Paste the job description if you have one. If you do not, it is prepared from the job title or skill you typed above
        {typed.length >= 2 ? ` (“${typed}”)` : ""}.
      </p>
      <div className="field">
        <label htmlFor="landing-description">
          Job description <span className="optional">(optional)</span>
        </label>
        <textarea
          id="landing-description"
          className="textarea"
          rows={4}
          maxLength={20000}
          value={description}
          placeholder="Paste the job description here"
          onChange={(e) => onDescription(e.target.value)}
        />
      </div>
      <div className="landing-jobs-form">
        <button type="button" className="btn btn-primary" onClick={prepare} disabled={prepBusy} aria-busy={prepBusy}>
          {prepBusy ? "Preparing… up to a minute" : "Prepare me"}
        </button>
        <span className="hint">A short preview: what the role expects, what to study, and a few likely questions. A free try has two.</span>
      </div>
      {prepProblem && (
        <div className="notice warning" role="alert">
          <div>
            <p>
              <Says text={prepProblem} />
            </p>
          </div>
        </div>
      )}
      {prep && (
        <div className="landing-prep-result" role="status">
          {prep.method === "basic" && <p className="hint">This is the basic list: the skills the description names. The AI agent was not available for more.</p>}
          {prep.roleFocus && <p className="prep-focus">{prep.roleFocus}</p>}
          {prep.expectations.length > 0 && (
            <div>
              <h3>What they expect</h3>
              <ul className="prep-points" aria-label="What they expect">
                {prep.expectations.map((e) => (
                  <li key={e.area}>
                    <strong>{e.area}:</strong> {e.why}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {prep.topics.length > 0 && (
            <div>
              <h3>What to prepare</h3>
              <ul className="landing-hits" aria-label="Topics to prepare">
                {prep.topics.map((t) => (
                  <li key={t.topic} className="landing-job">
                    <strong>{t.topic}</strong>
                    {t.whatToKnow.length > 0 && (
                      <ul className="prep-points">
                        {t.whatToKnow.map((w) => (
                          <li key={w}>{w}</li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {prep.questions.length > 0 && (
            <div>
              <h3>Questions you may be asked</h3>
              <ol className="prep-points" aria-label="Likely questions">
                {prep.questions.map((q) => (
                  <li key={q.question}>{q.question}</li>
                ))}
              </ol>
            </div>
          )}
          <div className="notice">
            <div>
              <strong>This is the start of it</strong>
              <p>
                With a free account you get the whole preparation, set against your own skills: up to 14 topics sorted into what to learn and what you already know, 12
                questions with full answers on request, and which of your own work to talk about.
              </p>
            </div>
            <div className="actions">
              <Link className="btn btn-sm btn-primary" href="/signup">
                Create an account
              </Link>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
