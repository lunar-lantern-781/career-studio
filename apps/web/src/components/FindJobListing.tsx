"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, describeError } from "@/lib/api";
import { POSITION_LIMITS, type PositionSummary } from "@/lib/jobs";
import { employmentLabel, keptListing, leaveHandoff, postedAgo, postingOf, savedJobFor, toHandoff, type JobListing } from "@/lib/jobSearch";
import { AppShell } from "./AppShell";
import { Avatar } from "./Avatar";
import { BackLink } from "./BackLink";

type Load = { kind: "loading" } | { kind: "found"; job: JobListing } | { kind: "missing" };

/**
 * One listing from Find jobs, with everything the listing says. It is shown from what Find jobs or Home left in this
 * browser tab; opened afresh (a reload, a shared address) it is found in the latest result, which costs no search.
 * Listings are the service's text and are shown as plain text.
 */
export function FindJobListing() {
  const params = useParams<{ id: string }>();
  const id = decodeURIComponent(params.id);
  const router = useRouter();
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [saved, setSaved] = useState<PositionSummary[]>([]);
  const [preparing, setPreparing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const kept = keptListing(id);
    if (kept) setLoad({ kind: "found", job: kept });
    else
      api
        .getLatestJobs(controller.signal)
        .then((r) => {
          const job = r.data.items.find((j) => j.id === id);
          if (!controller.signal.aborted) setLoad(job ? { kind: "found", job } : { kind: "missing" });
        })
        .catch(() => {
          if (!controller.signal.aborted) setLoad({ kind: "missing" });
        });
    api
      .listPositions(controller.signal)
      .then((r) => setSaved(r.data.items))
      .catch(() => undefined);
    return () => controller.abort();
  }, [id]);

  if (load.kind !== "found") {
    return (
      <AppShell>
        <BackLink href="/find-jobs" to="Find jobs" />
        {load.kind === "loading" ? (
          <div role="status" aria-busy="true" aria-label="Loading the listing">
            <div className="skeleton" />
          </div>
        ) : (
          <div className="empty">
            <h1>This listing is not here any more</h1>
            <p className="muted">Listings are kept for a short time. Search again to see the latest ones.</p>
            <Link className="btn btn-primary" href="/find-jobs">
              Back to Find jobs
            </Link>
          </div>
        )}
      </AppShell>
    );
  }

  const job = load.job;
  const kept = savedJobFor(job, saved);
  const when = postedAgo(job.postedAt);
  const place = job.remote ? (job.location ? `${job.location} · Remote` : "Remote") : job.location;
  const where = job.sources.length > 0 ? job.sources.join(", ") : job.source;

  const tailor = () => {
    try {
      leaveHandoff(job);
    } catch {
      // My jobs opens empty and the description can be pasted there.
    }
    router.push("/jobs#tailor");
  };

  const prepare = async () => {
    if (preparing) return;
    setProblem(null);
    if (kept) return router.push(`/jobs/${kept.id}${kept.hasPrep ? "" : "?prepare=1"}#prepare`);
    const listing = toHandoff(job);
    if (listing.description.trim().length < POSITION_LIMITS.minDescription) return setProblem("This listing says too little to prepare from. Paste its full description on My jobs.");
    setPreparing(true);
    try {
      const r = await api.createPosition({ title: listing.title.trim(), clientName: listing.clientName.trim() || null, description: listing.description.trim(), keywords: [], notes: null, ...postingOf(job) });
      router.push(`/jobs/${r.data.id}?prepare=1#prepare`);
    } catch (e) {
      setProblem(`The job could not be kept, so nothing was prepared. ${describeError(e)}`);
      setPreparing(false);
    }
  };

  return (
    <AppShell>
      <BackLink href="/find-jobs" to="Find jobs" />
      <div className="listing-page">
        <section className="card listing-main" aria-labelledby="listing-title">
          <div className="listing-head">
            <Avatar name={job.company ?? job.title} tone="sky" large />
            <div>
              <h1 id="listing-title">{job.title}</h1>
              {job.company && <p className="listing-company">{job.company}</p>}
            </div>
          </div>
          {job.fromEmployer && <p className="find-direct">Direct from the employer</p>}
          <dl className="listing-facts">
            {place && (
              <div>
                <dt>Where</dt>
                <dd>{place}</dd>
              </div>
            )}
            {employmentLabel(job.employmentType) && (
              <div>
                <dt>Type</dt>
                <dd>{employmentLabel(job.employmentType)}</dd>
              </div>
            )}
            {job.salary && (
              <div>
                <dt>Pay</dt>
                <dd>
                  <span className="pay-pill">{job.salary}</span>
                </dd>
              </div>
            )}
            <div>
              <dt>Posted</dt>
              <dd>{when ?? "Posting date not given"}</dd>
            </div>
            {where && (
              <div>
                <dt>Found on</dt>
                <dd>{where}</dd>
              </div>
            )}
          </dl>
          {(job.contacts ?? 0) > 0 && (
            <p className="find-contact">
              {job.contacts === 1 ? "A recruiter is named on this job" : `${job.contacts} contacts are named on this job`}: keep it to see {job.contacts === 1 ? "who" : "them"} under its Recruiters tab.
            </p>
          )}
          <div>
            <h2 className="small-h" id="listing-skills">
              Your skills it names
            </h2>
            {job.matchedSkills.length > 0 ? (
              <ul className="find-skills" aria-labelledby="listing-skills">
                {job.matchedSkills.map((s) => (
                  <li key={s} className="find-skill">
                    {s}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="hint">Names none of the skills in your profile.</p>
            )}
          </div>
          <div className="listing-actions">
            <button type="button" className="btn btn-primary" onClick={tailor}>
              Tailor my resume
            </button>
            <button type="button" className="btn" onClick={() => void prepare()} disabled={preparing} aria-busy={preparing}>
              {preparing ? "Keeping the job…" : kept?.hasPrep ? "See my interview preparation" : "Prepare for the interview"}
            </button>
            {job.applyUrl && (
              <a className="btn" href={job.applyUrl} target="_blank" rel="noopener noreferrer nofollow">
                {job.fromEmployer ? "Apply on the employer’s site" : "Apply"}
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            )}
          </div>
          {kept && (
            <p className="hint">
              Kept under <Link href={`/jobs/${kept.id}`}>My jobs</Link>.
            </p>
          )}
          {problem && (
            <div className="notice warning" role="alert">
              <div>
                <p>{problem}</p>
              </div>
            </div>
          )}
        </section>
        <section className="card listing-text" aria-labelledby="listing-desc">
          <h2 id="listing-desc">Job description</h2>
          <p className="description-text">{job.description}</p>
          <p className="hint find-note">Career Studio does not check listings: confirm the details on the listing itself before you apply.</p>
        </section>
      </div>
    </AppShell>
  );
}
