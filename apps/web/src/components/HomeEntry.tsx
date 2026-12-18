"use client";

import Link from "next/link";
import { useState } from "react";
import { hasAccount, keptFor } from "@/lib/account";
import { ApiError, api, describeError } from "@/lib/api";
import { AppShell } from "./AppShell";
import { HomePage } from "./HomePage";
import { HeroProof } from "./HeroProof";
import { Icon } from "./icons";
import { CLAIM, DAILY_AI_RUNS, WORD_NOTE } from "@/lib/copy";

/** The questions a first-time visitor asks, answered as the application really behaves. */
const faq = (many: boolean) =>
  [
    { q: "Is it free?", a: `Yes, while we're in early access. ${many ? "Your first two tailored resumes are free" : "Your first tailored resume is free"} with no account. With a free account you can keep your resumes and jobs, use the full lessons, and tailor more, within a daily fair-use limit. To keep Career Studio free, AI features are limited to ${DAILY_AI_RUNS} runs a day per account. When you reach it, built-in rules take over and the page tells you. No subscription, no card, nothing to cancel. Pricing may be introduced later; anything you create now stays yours to download.` },
    { q: "Will it invent experience I do not have?", a: `No. ${CLAIM} A tailored resume is made from what your own resume says. Where a suggestion would add something your resume does not say today, it is set apart and waits for your yes or no.` },
    { q: "Does it apply for jobs or contact recruiters for me?", a: "No. It prepares your resume, a reply and your interview notes. You send them yourself, from your own email, when you are ready." },
    { q: "What happens to my resume?", a: "It is kept in your account so that it can be tailored to each job, and you can delete it. When you upload a file, its full text is sent to OpenAI to be read. When the AI rewords your resume for a job, the text is sent without the name and contact details at the top. A free try's work is deleted after a day." },
    { q: "What kind of file can I upload?", a: `A Word document or a PDF. ${WORD_NOTE}` },
    { q: "Which jobs does the job search cover?", a: "Listings gathered from the public job sites, such as LinkedIn, Indeed and Dice, for the United States. You can also paste any job description from anywhere." },
    { q: "Who are the lessons for?", a: "So far: software developers (system design, JavaScript, TypeScript, C#, data structures and algorithms) and project managers. More lines of work are being added." },
    { q: "Is the AI always right?", a: "No. It is a helper, and it can be wrong. That is why every change to your resume is shown to you first, and why explanations and answers for interviews carry a note to check anything you rely on." },
  ] as const;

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
import { Says } from "./Says";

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
  const many = (session.guestJobs ?? 1) > 1;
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
        <section className="dh-hero landing-hero" aria-labelledby="landing-heading">
          <div className="dh-hero-text">
          <h1 id="landing-heading">
            A resume written{" "}
            <span className="dh-mark">
              for each job
              <svg className="dh-scribble" viewBox="0 0 300 18" preserveAspectRatio="none" aria-hidden="true">
                <path d="M4 12c60-7 130-9 200-6 30 1 62 3 92 6" />
              </svg>
            </span>
          </h1>
          <p className="landing-lead">
            Paste a job description, upload your resume, and download a copy tailored to that job. {CLAIM}
          </p>

          {used ? (
            <>
              <div className="notice" role="status">
                <div>
                  <strong>You have made your free {many ? "resumes" : "resume"}</strong>
                  <p>
                    {many ? "They" : "It"} can be opened and downloaded for {keptFor(session.guestKeepHours)} from when you started, then {many ? "they are" : "it is"} deleted. Create an account
                    to tailor more jobs and keep your resumes: it is free.
                  </p>
                </div>
              </div>
              <div className="reply-actions">
                <Link className="btn btn-primary" href="/signup">
                  Create an account
                </Link>
                <Link className="btn" href="/jobs">
                  Open my {many ? "resumes" : "resume"}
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
                    {/* The two ways forward are the buttons just below, so they are not repeated in the sentence. */}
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
                    <p>
                      <Says text={problem} />
                    </p>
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
              <p className="hint">{many ? "Your first two tailored resumes are free and need" : "Your first tailored resume is free and needs"} no account. To tailor more, and keep them, create an account: that is free too.</p>
            </>
          )}
          </div>
          <HeroProof />
        </section>

        {/* How it works, straight after the promise: three steps, in the order they happen. */}
        <section className="landing-steps" aria-label="How it works">
          <div className="card">
            <span className="landing-step-number" aria-hidden="true">1</span>
            <Icon name="paste" size={26} className="dh-step-icon" />
            <h2>1. Paste the job</h2>
            <p className="muted">The title and the full description, as the employer wrote them.</p>
          </div>
          <div className="card">
            <span className="landing-step-number" aria-hidden="true">2</span>
            <Icon name="upload" size={26} className="dh-step-icon" />
            <h2>2. Upload your resume</h2>
            <p className="muted">A Word document or a PDF. Word is best: a Word file can keep its own look, and otherwise a clean, ATS-friendly layout is used.</p>
          </div>
          <div className="card">
            <span className="landing-step-number" aria-hidden="true">3</span>
            <Icon name="download" size={26} className="dh-step-icon" />
            <h2>3. Download it tailored</h2>
            <p className="muted">Reworded and reordered for that job. Every change is shown to you.</p>
          </div>
        </section>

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

        {/* Two things to look at before deciding anything, each on its own page. */}
        <section className="landing-look" aria-labelledby="landing-look-heading">
          <h2 id="landing-look-heading">Look around before you sign up</h2>
          <div className="landing-look-cards">
            <Link href="/jobs/search" className="card landing-look-card">
              <strong>See real jobs for your role</strong>
              <span className="muted">Type a job title or a skill and see the newest listings from the public job sites. You can also get a start on preparing for an interview.</span>
              <span className="link-go">Open Find jobs</span>
            </Link>
            <Link href="/prepare/learn" className="card landing-look-card">
              <strong>Read a lesson</strong>
              <span className="muted">Short lessons told step by step with pictures that move: software, algorithms, project management. The first steps of every lesson are open.</span>
              <span className="link-go">Open Learn</span>
            </Link>
          </div>
        </section>

        {/* What the application does and does not do with a person's resume, said plainly. Every line is how it works. */}
        <section className="card landing-control" aria-labelledby="landing-control-heading">
          <h2 id="landing-control-heading">You stay in control</h2>
          <ul className="landing-promises">
            <li>
              <strong>Nothing is made up.</strong>
              <span>A tailored resume rewords and reorders what your own resume says. Anything that would say something new about you waits for your yes or no.</span>
            </li>
            <li>
              <strong>You see every change first.</strong>
              <span>Each change is shown beside what your resume says now. The file is made only after you have looked.</span>
            </li>
            <li>
              <strong>Your own resume is never changed.</strong>
              <span>Every tailored resume is a new copy. The one you uploaded stays as it is.</span>
            </li>
            <li>
              <strong>Your contact details stay out of the tailoring.</strong>
              <span>When the AI rewords your resume it is sent the text without the name and contact details at the top. Reading an uploaded file sends its full text.</span>
            </li>
            <li>
              <strong>Nothing is sent to employers.</strong>
              <span>Career Studio never applies for a job or emails a recruiter. It writes; you decide what to send.</span>
            </li>
            <li>
              <strong>A free try does not linger.</strong>
              <span>
                Work made without an account can be opened for {keptFor(session.guestKeepHours)} and is then deleted.
              </span>
            </li>
          </ul>
        </section>

        {/* What is free without an account, and what an account adds. The numbers are the real limits. */}
        <section className="card landing-compare" aria-labelledby="landing-compare-heading">
          <h2 id="landing-compare-heading">What you get, with and without an account</h2>
          <p><strong>Free while we&apos;re in early access.</strong> {many ? "Your first two tailored resumes are free" : "Your first tailored resume is free"} with no account. With a free account you can keep your resumes and jobs, use the full lessons, and tailor more, within a daily fair-use limit. No subscription, no card, nothing to cancel.</p>
          <p className="hint">Pricing may be introduced later; anything you create now stays yours to download.</p>
          <div className="table-scroll" tabIndex={0} role="group" aria-label="Comparison, scrolls sideways on a narrow screen">
            <table className="data-table landing-table">
              <thead>
                <tr>
                  <th scope="col">&nbsp;</th>
                  <th scope="col">Without an account</th>
                  <th scope="col">With a free account</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">Tailored resumes</th>
                  <td>{many ? "Two, to try it" : "One, to try it"}</td>
                  <td>For every job you apply to, kept in your library</td>
                </tr>
                <tr>
                  <th scope="row">Job search</th>
                  <td>The newest few listings, two searches a day, {many ? "two" : "one"} of them opened in full</td>
                  <td>Every listing, ordered by how well it fits your skills</td>
                </tr>
                <tr>
                  <th scope="row">Interview preparation</th>
                  <td>A short preview, twice</td>
                  <td>The whole of it for each job, against your own profile, with full answers on request</td>
                </tr>
                <tr>
                  <th scope="row">Lessons</th>
                  <td>The first four steps of any lesson</td>
                  <td>Every lesson in full, with exercises, and your progress kept</td>
                </tr>
                <tr>
                  <th scope="row">Match and replies</th>
                  <td>{many ? "For your two jobs" : "For your one job"}</td>
                  <td>For every job: what it asks for against your profile, and a reply to the recruiter</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section className="landing-faq" aria-labelledby="landing-faq-heading">
          <h2 id="landing-faq-heading">Questions people ask</h2>
          {faq(many).map((f) => (
            <details key={f.q} className="card landing-question">
              <summary>{f.q}</summary>
              <p>{f.a}</p>
            </details>
          ))}
        </section>

        <section className="dh-close landing-close" aria-labelledby="landing-close-heading">
          <svg className="dh-close-art" viewBox="0 0 160 120" aria-hidden="true">
            <path d="M18 70 142 18 104 104 78 78z" />
            <path d="M142 18 78 78l-6 30 18-22" />
            <path d="M10 104c14-6 26-6 38 0" />
          </svg>
          <div className="dh-close-text">
            <h2 id="landing-close-heading">Start with one job</h2>
            <p>Paste a job you want, upload your resume, and see what a version written for that job looks like. It takes a few minutes.</p>
            <div className="reply-actions">
              <Link className="btn btn-primary btn-lg" href="/signup">
                Create your free account
              </Link>
              <Link className="btn" href="/jobs/search">
                Look at jobs first
              </Link>
            </div>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
