"use client";

import Link from "next/link";
import { useState } from "react";
import { hasAccount, keptFor } from "@/lib/account";
import { ApiError, api, describeError } from "@/lib/api";
import { AppShell } from "./AppShell";
import { HomePage } from "./HomePage";
import { useSession } from "./Session";

/** The start page: the usual one for an account, and an introduction with a free try for everyone else. */
export function HomeEntry() {
  const session = useSession();
  if (!session) return <AppShell>{null}</AppShell>;
  return hasAccount(session) || session.mode === "local" ? <HomePage /> : <Landing />;
}

function Landing() {
  const session = useSession()!;
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const used = session.guest === true && session.guestUsed === true;
  const canTry = session.guest === true || session.guestsAllowed === true;

  const start = async () => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try {
      if (!session.guest) await api.startGuest();
      // A full page load, so the Jobs page starts with the new session.
      window.location.assign("/jobs#tailor");
    } catch (e) {
      setBusy(false);
      if (e instanceof ApiError && e.code === "account_required") setRefused(e.message);
      else setProblem(e instanceof ApiError && e.code === "rate_limited" ? "Too many tries. Wait a minute and try again." : describeError(e));
    }
  };

  return (
    <AppShell>
      <div className="landing">
        <section className="card landing-hero" aria-labelledby="landing-heading">
          <h1 id="landing-heading">A resume written for each job</h1>
          <p className="landing-lead">
            Paste a job description, upload your resume, and download a copy tailored to that job. It only uses what your resume already says:
            nothing is made up.
          </p>

          {used ? (
            <>
              <div className="notice" role="status">
                <div>
                  <strong>You have made your free resume</strong>
                  <p>
                    It can be opened and downloaded for {keptFor(session.guestKeepHours)} from when you started, then it is deleted. Create an account
                    to tailor more jobs and keep your resumes: it is free.
                  </p>
                </div>
              </div>
              <div className="reply-actions">
                <Link className="btn btn-primary" href="/signup">
                  Create an account
                </Link>
                <Link className="btn" href="/jobs#history">
                  Open my resume
                </Link>
                <Link className="btn" href="/signin">
                  Sign in
                </Link>
              </div>
            </>
          ) : refused || !canTry ? (
            <>
              {refused && (
                <div className="notice warning" role="alert">
                  <div>
                    <strong>The free try is not available</strong>
                    <p>{refused}</p>
                  </div>
                </div>
              )}
              <div className="reply-actions">
                <Link className="btn btn-primary" href="/signup">
                  Create an account
                </Link>
                <Link className="btn" href="/signin">
                  Sign in
                </Link>
              </div>
            </>
          ) : (
            <>
              {problem && (
                <div className="notice error" role="alert">
                  <div>
                    <strong>That did not work.</strong>
                    <p>{problem}</p>
                  </div>
                </div>
              )}
              <div className="reply-actions">
                <button type="button" className="btn btn-primary btn-lg" onClick={start} disabled={busy} aria-busy={busy}>
                  {busy ? "Opening…" : "Tailor a resume"}
                </button>
                <Link className="btn" href="/signin">
                  Sign in
                </Link>
                <Link className="btn" href="/signup">
                  Create an account
                </Link>
              </div>
              <p className="hint">Your first tailored resume is free and needs no account. To tailor more, and keep them, create an account: that is free too.</p>
            </>
          )}
        </section>

        <section className="landing-steps" aria-label="How it works">
          <div className="card">
            <h2>1. Paste the job</h2>
            <p className="muted">The title and the full description, as the employer wrote them.</p>
          </div>
          <div className="card">
            <h2>2. Upload your resume</h2>
            <p className="muted">A Word document or a PDF. A Word file keeps its own look.</p>
          </div>
          <div className="card">
            <h2>3. Download it tailored</h2>
            <p className="muted">Reworded and reordered for that job, with every change shown to you.</p>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
