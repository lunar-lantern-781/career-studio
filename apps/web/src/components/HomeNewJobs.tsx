"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, describeError } from "@/lib/api";
import { relativeDay } from "@/lib/format";
import { keepListing, leaveHandoff, searchQuery, type JobLatest, type JobListing } from "@/lib/jobSearch";
import { Avatar, type AvatarTone } from "./Avatar";
import { MoreSkills } from "./SkillChips";

const TONES: AvatarTone[] = ["peach", "sky", "butter", "mint"];
const toneOf = (s: string) => TONES[Array.from(s).reduce((n, c) => n + c.charCodeAt(0), 0) % TONES.length]!;

/** The skills a listing names, the first four with a "+N more" that shows the rest in place. */
function HomeSkills({ skills }: { skills: string[] }) {
  const [open, setOpen] = useState(false);
  const hidden = skills.slice(4);
  return (
    <span className="hm-tag is-mint">
      Names your skills: {(open ? skills : skills.slice(0, 4)).join(", ")}
      {hidden.length > 0 && (
        <>
          {" "}
          <MoreSkills hidden={hidden} open={open} onToggle={() => setOpen((o) => !o)} />
        </>
      )}
    </span>
  );
}

/** What today's search already found (it costs nothing to read). Null until known, and when nothing can be shown. */
export function useLatestJobs() {
  const [latest, setLatest] = useState<JobLatest | null>(null);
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
  return [latest, setLatest] as const;
}

/**
 * The newest jobs for the person's role, on the start page. It shows what today's search already found. When nothing
 * has been checked today it offers the search; it does not make one by itself, because the listings service allows only
 * a small number a month and each person has a daily number of their own.
 * `column` is the Today layout (a list in a card); `row` is the Setting up layout (cards across). `primary` makes the
 * first "Tailor my resume" the page's one filled button, which happens only when nothing else waits for the person.
 */
export function HomeNewJobs({ latest, onLatest, variant, primary = false, role, panel }: { latest: JobLatest | null; onLatest: (l: JobLatest) => void; variant: "column" | "row"; primary?: boolean; role?: string | null; panel?: { labelledBy: string } }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const check = async () => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try {
      // The same search Find jobs opens with, so opening that page afterwards is answered from what this found.
      const d = (await api.getJobSearchDefaults()).data;
      await api.searchJobs(searchQuery({ keywords: d.keywords ?? "", skills: d.skillWords ?? "", location: d.location ?? "", remote: false, posted: "today" }));
      onLatest((await api.getLatestJobs()).data);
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

  // Nothing to show where there is no listings service, or no role or skills to search by.
  if (!latest || !latest.configured || !latest.canSearch) return null;
  const checked = latest.fetchedAt !== null;
  const row = variant === "row";
  const subtitle = !checked ? "" : row ? `${role ? `${role}, ` : ""}posted in the past day, checked ${relativeDay(latest.fetchedAt!)}` : (role ?? "Posted in the past day");

  return (
    <section className={row ? "hm-preview" : "hm-col hm-col-new"} id="home-col-new" {...(panel ? { role: "tabpanel", "aria-labelledby": panel.labelledBy } : { "aria-labelledby": "home-new-heading" })}>
      <div className={row ? "hm-preview-head" : "hm-col-head"}>
        <h2 id="home-new-heading">{row ? "New jobs for you" : "New for you"}</h2>
        {subtitle && <p>{subtitle}</p>}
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
        <ul className={row ? "hm-jobrow" : "hm-items"} aria-label="New jobs for you">
          {latest.items.map((job, i) => (
            <li key={job.id} className={`${row ? "hm-jobcard" : "hm-item"} is-row`}>
              <Avatar name={job.company ?? job.title} tone={toneOf(job.company ?? job.title)} />
              <p className="hm-t">
                <Link href={`/find-jobs/${encodeURIComponent(job.id)}`} className="row-main" onClick={() => keepListing(job)}>
                  <strong>{job.title}</strong>
                </Link>
              </p>
              <p className="hm-d">
                <span>{[job.company, job.remote ? "Remote" : job.location, job.postedAt ? `Posted ${relativeDay(job.postedAt)}` : null].filter(Boolean).join(" · ")}</span>
                {job.matchedSkills.length > 0 && <HomeSkills skills={job.matchedSkills} />}
              </p>
              <button type="button" className={`btn btn-sm hm-act${primary && i === 0 ? " btn-primary" : ""}`} onClick={() => tailor(job)}>
                Tailor my resume
                <span className="sr-only">
                  {" "}
                  for {job.title}
                  {job.company ? ` at ${job.company}` : ""}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="hm-col-foot">
        {checked ? (
          <Link href="/find-jobs" className="link-go">
            {latest.total > latest.items.length ? `See all ${latest.total} in Find jobs` : "Search in Find jobs"}
          </Link>
        ) : (
          <>
            <button type="button" className="btn btn-sm" onClick={check} disabled={busy || latest.searchesLeftToday === 0} aria-busy={busy}>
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
