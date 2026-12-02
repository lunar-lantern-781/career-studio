"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, describeError } from "@/lib/api";
import { relativeDay } from "@/lib/format";
import type { PositionSummary } from "@/lib/jobs";
import type { BaseResume } from "@/lib/profile";
import { AppShell } from "./AppShell";

type State =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; base: BaseResume | null; name: string | null; jobs: PositionSummary[] };

/** How many recent jobs the start page shows; the rest are on the Jobs page. */
export const HOME_JOBS = 5;

/** The start page: one button for the main task, the resume everything is tailored from, and the latest jobs. */
export function HomePage() {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setState({ kind: "loading" });
    Promise.all([api.getProfile(controller.signal), api.listPositions(controller.signal)])
      .then(([profile, positions]) =>
        setState({ kind: "ready", base: profile.data.baseResume, name: profile.data.fullName, jobs: positions.data.items.slice(0, HOME_JOBS) }),
      )
      .catch((e: unknown) => {
        if (!controller.signal.aborted) setState({ kind: "error", message: describeError(e) });
      });
    return () => controller.abort();
  }, [reloadToken]);

  // A name typed in capitals on a resume is greeted in ordinary case.
  const given = state.kind === "ready" ? state.name?.trim().split(/\s+/)[0] : null;
  const first = given && given.length > 1 && given === given.toUpperCase() ? given[0] + given.slice(1).toLowerCase() : given;
  const hasBase = state.kind === "ready" && state.base !== null;

  return (
    <AppShell>
      <div className="page-head">
        <div>
          <h1>{first ? `Welcome back, ${first}` : "Welcome"}</h1>
          <p className="muted">Paste a job, get a resume written for it.</p>
        </div>
      </div>

      <div className="home">
        <section className="card home-start" aria-labelledby="home-start-heading">
          <div>
            <h2 id="home-start-heading">Tailor a resume to a job</h2>
            <p className="muted">
              {state.kind === "ready" && !hasBase
                ? "First add the resume to tailor from: upload it on your profile."
                : "Paste the job description and download a Word file made for that job. Your base resume is never changed."}
            </p>
          </div>
          {state.kind === "ready" && !hasBase ? (
            <Link className="btn btn-primary btn-lg" href="/profile">
              Upload your resume
            </Link>
          ) : (
            <Link className="btn btn-primary btn-lg" href="/jobs#tailor">
              Tailor a resume
            </Link>
          )}
        </section>

        {state.kind === "loading" && (
          <div aria-busy="true" aria-label="Loading your resume and jobs">
            <div className="skeleton" />
          </div>
        )}
        {state.kind === "error" && (
          <div className="notice error" role="alert">
            <div>
              <strong>Your resume and jobs could not be loaded.</strong>
              <p>{state.message}</p>
            </div>
            <div className="actions">
              <button type="button" className="btn btn-sm" onClick={() => setReloadToken((n) => n + 1)}>
                Try again
              </button>
            </div>
          </div>
        )}

        {state.kind === "ready" && (
          <div className="home-columns">
            <section className="card" aria-labelledby="home-base-heading">
              <h2 id="home-base-heading">Your base resume</h2>
              {state.base ? (
                <>
                  <p>
                    <Link className="home-name" href={`/resumes/${state.base.id}/edit`}>
                      {state.base.name}
                    </Link>
                  </p>
                  <p className="hint">Updated {relativeDay(state.base.updatedAt)}. Every tailored resume starts from this one.</p>
                  <p>
                    <Link href="/profile">Replace it on your profile</Link>
                  </p>
                </>
              ) : (
                <p className="muted">
                  None yet. <Link href="/profile">Upload your resume on your profile</Link> and it becomes the one every job is tailored from.
                </p>
              )}
            </section>

            <section className="card" aria-labelledby="home-jobs-heading">
              <h2 id="home-jobs-heading">Recent jobs</h2>
              {state.jobs.length === 0 ? (
                <p className="muted">None yet. The jobs you tailor a resume to are listed here.</p>
              ) : (
                <>
                  <ul className="resume-list" aria-label="Recent jobs">
                    {state.jobs.map((p) => (
                      <li key={p.id} className="resume-row">
                        <div className="info">
                          <Link className="name" href={`/jobs/${p.id}`}>
                            {p.title}
                          </Link>
                          <div className="meta">
                            {p.clientName && <span>{p.clientName}</span>}
                            <span>Added {relativeDay(p.createdAt)}</span>
                          </div>
                        </div>
                        {p.analysis ? <span className="badge score-badge">{p.analysis.matchScore}% match</span> : <span className="badge">Not analysed</span>}
                      </li>
                    ))}
                  </ul>
                  <p>
                    <Link href="/jobs#history">All jobs</Link>
                  </p>
                </>
              )}
            </section>
          </div>
        )}
      </div>
    </AppShell>
  );
}
