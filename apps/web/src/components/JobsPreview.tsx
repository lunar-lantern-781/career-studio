"use client";

import Link from "next/link";
import { useState } from "react";
import { ApiError, api, describeError, type JobPreview } from "@/lib/api";
import { relativeDay } from "@/lib/format";
import { Says } from "./Says";
import { useSession } from "./Session";

/**
 * A look at real jobs for someone without an account: the newest few listings for what they asked for, how
 * many there were, and what an account adds (ADR 0036). It starts a free try, so the server has someone to
 * count the searches against, and is tightly limited because each new search is paid for. Used on the
 * visitor's start page and on Find jobs.
 */
export function JobsPreview({ query }: { query: string }) {
  const session = useSession();
  const [place, setPlace] = useState("");
  const [jobs, setJobs] = useState<{ for: string; data: JobPreview } | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const typed = query.trim();
  const canTry = session?.guest === true || session?.guestsAllowed === true || session?.signedIn === true;

  const search = async () => {
    if (busy) return;
    if (typed.length < 2) return setProblem("Type a job title or a skill first.");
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

  if (!canTry)
    return (
      <p className="muted">
        <Link href="/signup">Create an account</Link> or <Link href="/signin">sign in</Link> to search jobs.
      </p>
    );

  return (
    <>
      <div className="landing-jobs-form">
        <div className="field">
          <label htmlFor="landing-place">
            Where <span className="optional">(optional)</span>
          </label>
          <input
            id="landing-place"
            className="input"
            value={place}
            maxLength={100}
            autoComplete="off"
            placeholder="City or state"
            onChange={(e) => setPlace(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void search();
              }
            }}
          />
        </div>
        <button type="button" className="btn btn-primary" onClick={search} disabled={busy} aria-busy={busy}>
          {busy ? "Searching…" : "Show me jobs"}
        </button>
      </div>
      {problem && (
        <div className="notice warning" role="alert">
          <div>
            <p>
              <Says text={problem} />
            </p>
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
                <span>{[job.company, job.remote ? "Remote" : job.location].filter(Boolean).join(" · ")}</span>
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
              <Link className="btn btn-sm" href="/signin">
                Sign in
              </Link>
            </div>
          </div>
        </>
      )}
      {!jobs && !problem && <p className="hint">A short preview of real listings. A free try has two searches a day.</p>}
    </>
  );
}
