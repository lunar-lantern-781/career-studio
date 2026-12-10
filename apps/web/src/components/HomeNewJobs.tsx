"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, describeError } from "@/lib/api";
import { relativeDay } from "@/lib/format";
import { leaveHandoff, searchQuery, type JobLatest, type JobListing } from "@/lib/jobSearch";

/**
 * The newest jobs for the person's role, on the start page. It shows what today's search already found, which
 * costs nothing. When nothing has been checked today it offers the search; it does not make one by itself,
 * because the listings service allows only a small number a month and each person has a daily number of their own.
 */
export function HomeNewJobs() {
  const router = useRouter();
  const [latest, setLatest] = useState<JobLatest | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    api
      .getLatestJobs(controller.signal)
      .then((r) => setLatest(r.data))
      .catch(() => {
        // The rest of the start page does not depend on this: without it the section is simply not shown.
      });
    return () => controller.abort();
  }, []);

  const check = async () => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try {
      // The same search Find jobs opens with, so opening that page afterwards is answered from what this found.
      const d = (await api.getJobSearchDefaults()).data;
      await api.searchJobs(searchQuery({ keywords: d.keywords ?? "", skills: d.skillWords ?? "", location: d.location ?? "", remote: false, posted: "today" }));
      setLatest((await api.getLatestJobs()).data);
    } catch (e) {
      setProblem(describeError(e));
    } finally {
      setBusy(false);
    }
  };

  const tailor = (job: JobListing) => {
    try {
      leaveHandoff(job);
    } catch {
      // The browser will not keep it: My jobs opens empty and the description can be pasted there.
    }
    router.push("/jobs#tailor");
  };

  // Nothing to show where there is no listings service, or no role or skills to search by (Get started asks for those).
  if (!latest || !latest.configured || !latest.canSearch) return null;
  const checked = latest.fetchedAt !== null;

  return (
    <section className="card home-new" aria-labelledby="home-new-heading">
      <div className="home-card-head">
        <h2 id="home-new-heading">New jobs for you</h2>
        {checked && <span className="hint">Posted in the past day, checked {relativeDay(latest.fetchedAt!)}</span>}
      </div>
      {problem && (
        <div className="notice warning" role="alert">
          <div>{problem}</div>
        </div>
      )}
      <div role="status">
        {checked && latest.items.length === 0 && <p className="muted">No new jobs were posted for your role in the past day.</p>}
        {!checked && !busy && <p className="muted">Today's jobs for your role have not been checked yet.</p>}
        {busy && <p className="muted">Checking…</p>}
      </div>
      {latest.items.length > 0 && (
        <ul className="home-new-list" aria-label="New jobs for you">
          {latest.items.map((job) => (
            <li key={job.id}>
              <div className="info">
                <strong>{job.title}</strong>
                <span className="meta">
                  {[job.company, job.remote ? "Remote" : job.location, job.postedAt ? `Posted ${relativeDay(job.postedAt)}` : null].filter(Boolean).join(" · ")}
                </span>
                {job.matchedSkills.length > 0 && <span className="hint">Names your skills: {job.matchedSkills.slice(0, 4).join(", ")}</span>}
              </div>
              <button type="button" className="btn btn-sm" onClick={() => tailor(job)}>
                Tailor to this
                <span className="sr-only">
                  {" "}
                  job: {job.title}
                  {job.company ? ` at ${job.company}` : ""}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="home-new-foot">
        {checked ? (
          <Link href="/find-jobs" className="link-go">
            {latest.total > latest.items.length ? `See all ${latest.total} in Find jobs` : "Search in Find jobs"}
          </Link>
        ) : (
          <>
            <button type="button" className="btn btn-primary btn-sm" onClick={check} disabled={busy || latest.searchesLeftToday === 0} aria-busy={busy}>
              {busy ? "Checking…" : "Check today's jobs"}
            </button>
            <span className="hint">
              {latest.searchesLeftToday === 0 ? "You have used today's job searches. They start again tomorrow." : `Uses one of your ${latest.searchesLeftToday} job searches left today.`}
            </span>
          </>
        )}
      </div>
    </section>
  );
}
