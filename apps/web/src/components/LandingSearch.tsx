"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ApiError, api, describeError, type JobPreview, type PrepPreview } from "@/lib/api";
import { relativeDay } from "@/lib/format";
import { searchLearning } from "@/lib/learn/search";
import { useSession } from "./Session";

const IDEAS = ["Project manager", "C# developer", "System design", "Binary search", "JavaScript"];

/**
 * For a visitor who has not signed up: one box to say what they do or want to learn, and real results from it
 * straight away. Lessons are found in the browser and open without an account. Job listings are a small
 * preview fetched on request (it starts a free try, and is tightly limited because each new search is paid for).
 */
export function LandingSearch() {
  const session = useSession();
  const [query, setQuery] = useState("");
  const [place, setPlace] = useState("");
  const [jobs, setJobs] = useState<{ for: string; data: JobPreview } | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [description, setDescription] = useState("");
  const [prep, setPrep] = useState<PrepPreview | null>(null);
  const [prepBusy, setPrepBusy] = useState(false);
  const [prepProblem, setPrepProblem] = useState<string | null>(null);
  const found = useMemo(() => searchLearning(query), [query]);
  const typed = query.trim();
  const canTry = session?.guest === true || session?.guestsAllowed === true || session?.signedIn === true;

  const searchJobs = async () => {
    if (busy || typed.length < 2) return;
    setBusy(true);
    setProblem(null);
    try {
      // A free try gives the server someone to count the searches against. Starting one twice is harmless.
      if (!session?.signedIn) await api.startGuest();
      const r = await api.previewJobs(typed, place.trim());
      setJobs({ for: typed, data: r.data });
    } catch (e) {
      setJobs(null);
      setProblem(e instanceof ApiError && e.code === "rate_limited" ? "Too many searches at once. Wait a minute and try again." : describeError(e));
    } finally {
      setBusy(false);
    }
  };

  const prepare = async () => {
    if (prepBusy) return;
    if (description.trim().length === 0 && typed.length < 2) return setPrepProblem("Paste a job description, or type your role, a skill or a topic in the box above.");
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

  return (
    <section className="card landing-try" aria-labelledby="landing-try-heading">
      <div>
        <h2 id="landing-try-heading">Try it now, no account needed</h2>
        <p className="muted">
          Say what you do, or what you want to learn. You get lessons to open straight away, a look at real jobs, and a start on preparing for an interview. Each is a
          taste: an account, which is free, gives you the rest.
        </p>
      </div>

      <form
        className="landing-try-form"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          void searchJobs();
        }}
      >
        <div className="field">
          <label htmlFor="landing-query">Your role, a skill, or a topic</label>
          <input id="landing-query" className="input" value={query} maxLength={80} autoComplete="off" placeholder="For example: project manager" onChange={(e) => setQuery(e.target.value)} />
        </div>
        <div className="landing-ideas" aria-label="Examples to try">
          {IDEAS.map((idea) => (
            <button key={idea} type="button" className="chip" onClick={() => setQuery(idea)}>
              {idea}
            </button>
          ))}
        </div>
      </form>

      {typed.length >= 2 && (
        <div className="landing-results">
          <section aria-labelledby="landing-learn-heading" className="landing-column">
            <h3 id="landing-learn-heading">Lessons you can open now</h3>
            {found.courses.length + found.lessons.length === 0 ? (
              <p className="muted">
                Nothing here teaches that yet. <Link href="/learn">See every course</Link>: software development, algorithms and project management so far.
              </p>
            ) : (
              <ul className="landing-hits" aria-label="Lessons and courses">
                {[...found.courses, ...found.lessons].map((hit) => (
                  <li key={hit.href}>
                    <Link href={hit.href} className="landing-hit">
                      <span className="badge">{hit.kind}</span>
                      <strong>{hit.title}</strong>
                      <span className="hint">
                        {hit.minutes ? `${hit.minutes} minutes. ` : ""}
                        {hit.about}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            <p className="hint">The first steps of every lesson are free to read. An account gives you the rest, and keeps your progress.</p>
          </section>

          <section aria-labelledby="landing-jobs-heading" className="landing-column">
            <h3 id="landing-jobs-heading">Jobs for “{typed}”</h3>
            {canTry ? (
              <div className="landing-jobs-form">
                <div className="field">
                  <label htmlFor="landing-place">
                    Where <span className="optional">(optional)</span>
                  </label>
                  <input id="landing-place" className="input" value={place} maxLength={100} autoComplete="off" placeholder="City or state" onChange={(e) => setPlace(e.target.value)} />
                </div>
                <button type="button" className="btn btn-primary" onClick={searchJobs} disabled={busy} aria-busy={busy}>
                  {busy ? "Searching…" : "Show me jobs"}
                </button>
              </div>
            ) : (
              <p className="muted">
                <Link href="/signup">Create an account</Link> to search jobs.
              </p>
            )}
            {problem && (
              <div className="notice warning" role="alert">
                <div>
                  <p>{problem}</p>
                </div>
              </div>
            )}
            <div role="status">
              {jobs && !jobs.data.configured && <p className="muted">Job search is not set up on this copy of Career Studio.</p>}
              {jobs && jobs.data.configured && jobs.data.items.length === 0 && <p className="muted">No jobs were found for “{jobs.for}” in the past week. Try a broader title.</p>}
              {jobs && jobs.data.items.length > 0 && (
                <p className="hint">
                  Showing {jobs.data.items.length} of {jobs.data.total} posted in the past week for “{jobs.for}”.
                </p>
              )}
            </div>
            {jobs && jobs.data.items.length > 0 && (
              <>
                <ul className="landing-hits" aria-label="Jobs found">
                  {jobs.data.items.map((job, i) => (
                    <li key={`${job.title}-${i}`} className="landing-job">
                      <strong>{job.title}</strong>
                      <span>
                        {[job.company, job.remote ? "Remote" : job.location].filter(Boolean).join(" · ")}
                      </span>
                      <span className="hint">
                        {[job.postedAt ? `Posted ${relativeDay(job.postedAt)}` : null, job.source ? `on ${job.source}` : null, job.salary].filter(Boolean).join(" · ")}
                      </span>
                    </li>
                  ))}
                </ul>
                <div className="notice">
                  <div>
                    <strong>With a free account</strong>
                    <p>See all {jobs.data.total}, ordered by how well each fits your skills, open any of them, and get a resume tailored to it.</p>
                  </div>
                  <div className="actions">
                    <Link className="btn btn-sm btn-primary" href="/signup">
                      Create an account
                    </Link>
                  </div>
                </div>
              </>
            )}
            {!jobs && !problem && <p className="hint">A short preview of real listings. A free try has two searches a day.</p>}
          </section>
        </div>
      )}

      {/* Interview preparation: from a job description if they have one, otherwise from what they typed above. */}
      {canTry && (
        <section aria-labelledby="landing-prep-heading" className="landing-prep">
          <h3 id="landing-prep-heading">Prepare for an interview</h3>
          <p className="muted">
            Paste the job description if you have one. If you do not, it is prepared from the role, skill or topic you typed above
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
              onChange={(e) => setDescription(e.target.value)}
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
                <p>{prepProblem}</p>
              </div>
            </div>
          )}
          {prep && (
            <div className="landing-prep-result" role="status">
              {prep.method === "basic" && <p className="hint">This is the basic list: the skills the description names. The AI agent was not available for more.</p>}
              {prep.roleFocus && <p className="prep-focus">{prep.roleFocus}</p>}
              {prep.expectations.length > 0 && (
                <div>
                  <h4>What they expect</h4>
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
                  <h4>What to prepare</h4>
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
                  <h4>Questions you may be asked</h4>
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
      )}
    </section>
  );
}
