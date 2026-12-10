"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { hasAccount } from "@/lib/account";
import { AppShell } from "./AppShell";
import { FindJobs } from "./FindJobs";
import { JobsPreview } from "./JobsPreview";
import { PrepPreview } from "./PrepPreview";
import { useSession } from "./Session";

const TABS = [
  { id: "jobs", label: "Look at jobs" },
  { id: "prep", label: "Prepare for an interview" },
] as const;
type Tab = (typeof TABS)[number]["id"];

/**
 * Find jobs: the full search for an account, and for anyone else a preview, so that choosing "Find jobs" is
 * never answered with a demand to sign in. The preview has two parts, side by side as tabs so that neither is
 * below the other and missed: real listings, and a start on interview preparation. A listing that was opened
 * can be carried over to the preparation.
 */
export function FindJobsEntry() {
  const session = useSession();
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<Tab>("jobs");
  const [description, setDescription] = useState("");
  const [carried, setCarried] = useState<string | null>(null);
  const tabRefs = useRef<Partial<Record<Tab, HTMLButtonElement | null>>>({});

  useEffect(() => {
    if (window.location.hash === "#prepare") setTab("prep");
  }, []);

  if (!session) return <AppShell>{null}</AppShell>;
  if (session.mode !== "accounts" || hasAccount(session)) return <FindJobs />;

  const choose = (next: Tab, focus = false) => {
    setTab(next);
    if (focus) tabRefs.current[next]?.focus();
  };
  const onTabKey = (e: KeyboardEvent) => {
    if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    choose(e.key === "Home" ? "jobs" : e.key === "End" ? "prep" : tab === "jobs" ? "prep" : "jobs", true);
  };

  return (
    <AppShell>
      <div className="page-head">
        <div>
          <h1>Find jobs</h1>
          <p className="muted">Look at real openings and get ready for the interview. Without an account you see a short preview of each.</p>
        </div>
      </div>
      <div className="card find-what">
        <div className="field">
          <label htmlFor="find-query">Job title or skill</label>
          <input id="find-query" className="input" value={query} maxLength={80} autoComplete="off" placeholder="For example: project manager" onChange={(e) => setQuery(e.target.value)} />
        </div>
        <p className="hint">Used for both: the jobs to look at, and what to prepare you for.</p>
      </div>

      <div className="job-tabs" role="tablist" aria-label="What to do" onKeyDown={onTabKey}>
        {TABS.map((t) => (
          <button
            key={t.id}
            ref={(el) => {
              tabRefs.current[t.id] = el;
            }}
            type="button"
            role="tab"
            id={`find-tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={`find-panel-${t.id}`}
            tabIndex={tab === t.id ? 0 : -1}
            onClick={() => choose(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="tab-panel find-panel" role="tabpanel" id="find-panel-jobs" aria-labelledby="find-tab-jobs" hidden={tab !== "jobs"}>
        <section className="card landing-try" aria-labelledby="find-preview-heading">
          <h2 id="find-preview-heading">Look at real jobs, no account needed</h2>
          <JobsPreview
            query={query}
            onPrepare={(job) => {
              setDescription(job.description.slice(0, 20000));
              setCarried(job.title);
              choose("prep", true);
            }}
          />
        </section>
      </div>

      <div className="tab-panel find-panel" role="tabpanel" id="find-panel-prep" aria-labelledby="find-tab-prep" hidden={tab !== "prep"}>
        {carried && description.length > 0 && (
          <div className="notice success" role="status">
            <div>
              <strong>The description of “{carried}” is filled in</strong>
              <p>Choose “Prepare me” to get what the role expects, what to study, and a few likely questions.</p>
            </div>
          </div>
        )}
        <PrepPreview
          topic={query}
          description={description}
          onDescription={(text) => {
            setDescription(text);
            if (text.length === 0) setCarried(null);
          }}
        />
      </div>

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
