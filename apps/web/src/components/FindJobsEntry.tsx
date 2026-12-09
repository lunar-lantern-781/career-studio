"use client";

import Link from "next/link";
import { useState } from "react";
import { hasAccount } from "@/lib/account";
import { AppShell } from "./AppShell";
import { FindJobs } from "./FindJobs";
import { JobsPreview } from "./JobsPreview";
import { PrepPreview } from "./PrepPreview";
import { useSession } from "./Session";

/**
 * Find jobs: the full search for an account, and for anyone else the same preview the start page offers, so
 * that choosing "Find jobs" is never answered with a demand to sign in.
 */
export function FindJobsEntry() {
  const session = useSession();
  const [query, setQuery] = useState("");
  if (!session) return <AppShell>{null}</AppShell>;
  if (session.mode !== "accounts" || hasAccount(session)) return <FindJobs />;

  return (
    <AppShell>
      <div className="page-head">
        <div>
          <h1>Find jobs</h1>
          <p className="muted">Search new openings by job title or skill. Without an account you see a short preview of what is out there.</p>
        </div>
      </div>
      <section className="card landing-try" aria-labelledby="find-preview-heading">
        <h2 id="find-preview-heading">Look at real jobs, no account needed</h2>
        <div className="field">
          <label htmlFor="find-query">Job title or skill</label>
          <input id="find-query" className="input" value={query} maxLength={80} autoComplete="off" placeholder="For example: project manager" onChange={(e) => setQuery(e.target.value)} />
        </div>
        <JobsPreview query={query} />
      </section>
      {/* Preparing for an interview goes with looking for a job: from a description they have, or from what they typed above. */}
      <PrepPreview topic={query} />
      <section className="card" aria-labelledby="find-more-heading">
        <h2 id="find-more-heading">What an account adds</h2>
        <ul>
          <li>Every listing the search finds, not only the first few, as often as you like.</li>
          <li>Listings ordered by how well each fits your own skills, with your matching skills shown.</li>
          <li>Tabs by where a job was posted: LinkedIn, Indeed, Dice, vendors, government and direct employers.</li>
          <li>One click from a listing to a resume tailored for it, and to interview preparation.</li>
        </ul>
        <div className="reply-actions">
          <Link className="btn btn-primary" href="/signup">
            Create an account
          </Link>
          <Link className="btn" href="/signin">
            Sign in
          </Link>
        </div>
      </section>
    </AppShell>
  );
}
