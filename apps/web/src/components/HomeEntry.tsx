"use client";

import Link from "next/link";
import { useState } from "react";
import { hasAccount, keptFor } from "@/lib/account";
import { ApiError, api, describeError } from "@/lib/api";
import { AppShell } from "./AppShell";
import { HomePage } from "./HomePage";
import { HomeScene } from "./HomeScene";
import { LandingSearch } from "./LandingSearch";

/** What an account gives, as the introduction lists it. */
const FEATURES = [
  { title: "A resume for each job", text: "Reworded and reordered for the job you paste, using only what your own resume says.", tone: "a", icon: "M7 3h8l4 4v14H7zM14 3v5h5M10 13h6M10 17h6" },
  { title: "Jobs that fit you", text: "Search new openings by your role and your strongest skills, newest first.", tone: "b", icon: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM20 20l-4-4" },
  { title: "How well you match", text: "What each job asks for, set against your profile: what you have and what is missing.", tone: "d", icon: "M4 12a8 8 0 1 0 16 0 8 8 0 0 0-16 0ZM8.5 12.5l2.5 2.5 4.5-5" },
  { title: "Replies to recruiters", text: "A reply written from the recruiter's email, the job and your own facts, for you to send.", tone: "c", icon: "M4 6h16v12H4zM4 7l8 6 8-6" },
  { title: "Interview preparation", text: "What the role really expects, what to study, likely questions, and full answers on request.", tone: "a", icon: "M5 5h14v10H9l-4 4zM9 9h6M9 12h4" },
  { title: "Courses with moving pictures", text: "Short lessons chosen for your line of work: software, algorithms, project management.", tone: "b", icon: "M3 9l9-4 9 4-9 4-9-4ZM7 11v5c2 2 8 2 10 0v-5" },
] as const;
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
        <section className="home-hero landing-hero" aria-labelledby="landing-heading">
          <div className="home-hero-text">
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
          </div>
          <HomeScene match={null} />
        </section>

        {/* Something to use before signing up: lessons at once, and a look at real jobs. */}
        <LandingSearch />

        {/* Everything an account gives, so nobody thinks this is only a resume tool. */}
        <section className="landing-features" aria-labelledby="landing-features-heading">
          <h2 id="landing-features-heading">Everything for the job hunt, in one place</h2>
          <ul className="home-tiles">
            {FEATURES.map((f) => (
              <li key={f.title} className={`home-tile is-${f.tone}`}>
                <span className="home-tile-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d={f.icon} />
                  </svg>
                </span>
                <span className="home-tile-title">{f.title}</span>
                <span className="home-tile-text">{f.text}</span>
              </li>
            ))}
          </ul>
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
