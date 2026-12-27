"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ApiError, api, describeError, type JobPreview, type JobPreviewDetail } from "@/lib/api";
import { relativeDay } from "@/lib/format";
import { PEEK, leaveHandoff, peek } from "@/lib/jobSearch";
import { Says } from "./Says";
import { useSession } from "./Session";

const countWord = (n: number) => ["no", "one", "two", "three"][n] ?? String(n);

/**
 * A look at real jobs for someone without an account: the newest few listings for what they asked for, how
 * many there were, and what an account adds (ADR 0036). Any of them can be opened in full (its description,
 * the posting it came from) and taken on to a tailored resume or to interview preparation, but a free try
 * opens only a couple of different ones (ADR 0044). It starts a free try, so the server has someone to count
 * against, and is tightly limited because each new search is paid for.
 */
export function JobsPreview({ query, onPrepare }: { query: string; onPrepare?: (job: JobPreviewDetail) => void }) {
  const session = useSession();
  const [place, setPlace] = useState("");
  const [jobs, setJobs] = useState<{ for: string; place: string; data: JobPreview } | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // Which listing is unfolded, what has been fetched of each, and what went wrong opening one.
  const [shown, setShown] = useState<string | null>(null);
  const [details, setDetails] = useState<Record<string, JobPreviewDetail>>({});
  const [opening, setOpening] = useState<string | null>(null);
  const [openProblem, setOpenProblem] = useState<{ id: string; text: string } | null>(null);
  const [opensLeft, setOpensLeft] = useState(0);
  const [wholeFor, setWholeFor] = useState<string | null>(null);
  const typed = query.trim();
  // A listing that was just opened brings its actions into the first screen (its description can be long): the card goes to the top
  // when the main action would otherwise be below the fold or under the bar along the bottom of a phone.
  useEffect(() => {
    if (!shown) return;
    const card = document.getElementById(`landing-job-${shown}`)?.closest("li");
    const action = card?.querySelector<HTMLElement>(".reply-actions .btn-primary");
    if (!card || !action) return;
    if (action.getBoundingClientRect().bottom > window.innerHeight - 110) card.scrollIntoView({ block: "start" });
  }, [shown, details]);
  const canTry = session?.guest === true || session?.guestsAllowed === true || session?.signedIn === true;

  const search = async () => {
    if (busy) return;
    if (typed.length < 2) return setProblem("Type a job title or a skill first.");
    setBusy(true);
    setProblem(null);
    try {
      // A free try gives the server someone to count the searches against. Starting one twice is harmless.
      if (!session?.signedIn) await api.startGuest();
      const where = place.trim();
      const r = await api.previewJobs(typed, where);
      setJobs({ for: typed, place: where, data: r.data });
      setOpensLeft(r.data.opensLeft);
      setShown(null);
      setDetails({});
      setOpenProblem(null);
    } catch (e) {
      setJobs(null);
      setProblem(e instanceof ApiError && e.code === "rate_limited" ? "Too many searches at once. Wait a minute and try again." : describeError(e));
    } finally {
      setBusy(false);
    }
  };

  const toggle = async (id: string) => {
    if (!jobs || opening) return;
    if (shown === id) return setShown(null);
    setOpenProblem(null);
    if (details[id]) return setShown(id);
    setOpening(id);
    try {
      const r = await api.openPreviewJob(jobs.for, jobs.place, id);
      setDetails((d) => ({ ...d, [id]: r.data }));
      setOpensLeft(r.data.opensLeft);
      setShown(id);
    } catch (e) {
      if (e instanceof ApiError && e.code === "open_limit_reached") setOpensLeft(0);
      setOpenProblem({ id, text: e instanceof ApiError && e.code === "rate_limited" ? "Too many at once. Wait a minute and try again." : describeError(e) });
    } finally {
      setOpening(null);
    }
  };

  const tailor = (job: JobPreviewDetail) => {
    try {
      leaveHandoff(job);
    } catch {
      // The browser will not keep it: the form opens empty and the description can be pasted there.
    }
    // A full page load, so My jobs starts with the free try's session.
    window.location.assign("/jobs#tailor");
  };

  if (!canTry)
    return (
      <p className="muted">
        <Link href="/signup">Create an account</Link> or <Link href="/signin">sign in</Link> to search jobs.
      </p>
    );

  const items = jobs?.data.items ?? [];
  const wasOpened = (id: string) => Boolean(details[id]) || items.some((j) => j.id === id && j.opened);
  const anyOpened = items.some((j) => wasOpened(j.id));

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
        <button type="button" className={jobs ? "btn" : "btn btn-primary"} onClick={search} disabled={busy} aria-busy={busy}>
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
        {jobs && jobs.data.configured && items.length === 0 && <p className="muted">No jobs were found for “{jobs.for}” in the past week. Try a broader title.</p>}
        {jobs && items.length > 0 && (
          <p className="hint">
            Showing {items.length} of {jobs.data.total} posted in the past week for “{jobs.for}”.{" "}
            {opensLeft > 0
              ? `Choose any ${countWord(opensLeft)} to open in full${anyOpened ? " as well" : ""}.`
              : "You have opened the jobs a free try includes. Create an account to open the rest: it is free."}
          </p>
        )}
      </div>
      {jobs && items.length > 0 && (
        <>
          <ul className="landing-hits" aria-label="Jobs found">
            {items.map((job) => {
              const detail = details[job.id];
              const open = shown === job.id && Boolean(detail);
              const locked = opensLeft === 0 && !wasOpened(job.id);
              const facts = (
                <>
                  <strong>{job.title}</strong>
                  <span>{[job.company, job.remote ? "Remote" : job.location].filter(Boolean).join(" · ")}</span>
                  <span className="hint">
                    {[job.postedAt ? `Posted ${relativeDay(job.postedAt)}` : null, job.source ? `on ${job.source}` : null, job.salary].filter(Boolean).join(" · ")}
                  </span>
                </>
              );
              return (
                <li key={job.id} className={`landing-job${open ? " is-open" : ""}${locked ? " is-locked" : ""}`}>
                  {locked ? (
                    <div className="landing-job-head">
                      {facts}
                      <span className="hint">
                        <Link href="/signup">Create an account</Link> to open this one.
                      </span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="landing-job-head landing-job-open"
                      aria-expanded={open}
                      aria-controls={`landing-job-${job.id}`}
                      aria-busy={opening === job.id}
                      disabled={opening !== null && opening !== job.id}
                      onClick={() => void toggle(job.id)}
                    >
                      {facts}
                      <span className="landing-job-cue" aria-hidden="true">
                        {opening === job.id ? "Opening…" : open ? "Close" : "Open"}
                      </span>
                    </button>
                  )}
                  {openProblem?.id === job.id && (
                    <div className="notice warning" role="alert">
                      <div>
                        <p>
                          <Says text={openProblem.text} />
                        </p>
                      </div>
                    </div>
                  )}
                  <div id={`landing-job-${job.id}`} className="landing-job-more" hidden={!open}>
                    {detail && open && (
                      <>
                        <div className="reply-actions">
                          <button type="button" className="btn btn-primary" onClick={() => tailor(detail)}>
                            Tailor my resume to this job
                          </button>
                          {onPrepare && (
                            <button type="button" className="btn" onClick={() => onPrepare(detail)}>
                              Prepare me for this interview
                            </button>
                          )}
                          {detail.applyUrl && (
                            <a className="btn" href={detail.applyUrl} target="_blank" rel="noopener noreferrer nofollow">
                              See the original posting<span className="sr-only"> (opens in a new tab)</span>
                            </a>
                          )}
                        </div>
                        <div className="landing-job-text" tabIndex={0} role="group" aria-label={`Description of ${detail.title}`}>
                          {wholeFor === job.id ? detail.description : peek(detail.description)}
                        </div>
                        {wholeFor !== job.id && detail.description.length > PEEK && (
                          <button type="button" className="btn btn-sm btn-quiet" onClick={() => setWholeFor(job.id)}>
                            Read the whole description
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="notice">
            <div>
              <strong>With a free account</strong>
              <p>See all {jobs.data.total}, best fit first, and open any.</p>
            </div>
            <div className="actions">
              <Link className="btn btn-sm" href="/signup">
                Create an account
              </Link>
              <Link className="btn btn-sm" href="/signin">
                Sign in
              </Link>
            </div>
          </div>
        </>
      )}
      {!jobs && !problem && <p className="hint">A free try has two searches a day, and opens two jobs in full.</p>}
    </>
  );
}
