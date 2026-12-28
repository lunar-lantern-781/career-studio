"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { SLOW_DOWN, api, describeError, isRateLimited } from "@/lib/api";
import { relativeDay } from "@/lib/format";
import { JOB_TYPES, keepListing, searchQuery, type JobLatest, type JobListing, type JobType } from "@/lib/jobSearch";
import { Avatar, type AvatarTone } from "./Avatar";
import { MoreSkills } from "./SkillChips";
import type { JobLead } from "@/lib/mail";
import { tailorFromListing } from "@/lib/tailorListing";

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

/** Rows on the start page: enough to choose from, never a page to scroll. The rest are one press away in Jobs. */
const SHOWN = 6;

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
export function HomeNewJobs({ latest, onLatest, leads = [], onLeads, variant, primary = false, role, jobType = "all", panel }: { latest: JobLatest | null; onLatest: (l: JobLatest) => void; leads?: JobLead[]; onLeads?: (update: (all: JobLead[]) => JobLead[]) => void; variant: "column" | "row"; primary?: boolean; role?: string | null; jobType?: JobType; panel?: { labelledBy: string } }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [problemLinks, setProblemLinks] = useState<{ href: string | null; profile: boolean }>({ href: null, profile: false });
  const [tailoring, setTailoring] = useState<string | null>(null);
  const tailoringRef = useRef(false);

  const check = async () => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    setProblemLinks({ href: null, profile: false });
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

  /** One step, as on Find jobs (Sprint 03): the job and its proposed changes are made together and the job's Tailor tab opens. */
  const tailor = async (job: JobListing) => {
    if (tailoring || tailoringRef.current) return;
    tailoringRef.current = true; // a ref: a second click in the same moment must not start a second call
    setProblem(null);
    setTailoring(job.id);
    const outcome = await tailorFromListing(job, []);
    if (outcome.kind === "go") return router.push(outcome.href);
    tailoringRef.current = false;
    setProblem(outcome.text);
    setProblemLinks({ href: outcome.keptHref, profile: outcome.needsProfile });
    setTailoring(null);
  };

  /** "Not for me" on a row, with the way back: nothing is lost by a slip. */
  const [undo, setUndo] = useState<{ text: string; restore: () => Promise<void> } | null>(null);
  const dismissListing = async (job: JobListing) => {
    if (!latest) return;
    setProblem(null);
    const before = latest;
    onLatest({ ...latest, items: latest.items.filter((j) => j.id !== job.id), total: Math.max(0, latest.total - 1) });
    try {
      await api.dismissListing(job.id);
      setUndo({
        text: `${job.title} is set aside.`,
        restore: async () => {
          await api.dismissListing(job.id, true);
          onLatest(before);
        },
      });
    } catch (e) {
      onLatest(before);
      setProblem(isRateLimited(e) ? SLOW_DOWN : describeError(e));
    }
  };
  const dismissLead = async (lead: JobLead) => {
    setProblem(null);
    try {
      const saved = (await api.dismissJobLead(lead.id, true)).data;
      onLeads?.((all) => all.map((l) => (l.id === saved.id ? saved : l)));
      setUndo({
        text: `${lead.title} is set aside.`,
        restore: async () => {
          const back = (await api.dismissJobLead(lead.id, false)).data;
          onLeads?.((all) => all.map((l) => (l.id === back.id ? back : l)));
        },
      });
    } catch (e) {
      setProblem(describeError(e));
    }
  };
  /** An email job is saved the moment the person acts on it; its page opens. */
  const [opening, setOpening] = useState<string | null>(null);
  const openLead = async (lead: JobLead) => {
    if (opening) return;
    setProblem(null);
    setOpening(lead.id);
    try {
      const added = (await api.addJobLead(lead.id)).data;
      onLeads?.((all) => all.map((l) => (l.id === added.id ? added : l)));
      router.push(added.positionId ? `/jobs/${added.positionId}` : "/jobs#email");
    } catch (e) {
      setProblem(describeError(e));
      setOpening(null);
    }
  };

  // Nothing to show where there is no listings service, or no role or skills to search by, and no email waiting.
  const listingsOn = Boolean(latest && latest.configured && latest.canSearch);
  if (!latest || (!listingsOn && leads.length === 0)) return null;
  const checked = listingsOn && latest.fetchedAt !== null;
  // Half the places each for emails and listings; places one of them does not need go to the other.
  const listings = listingsOn ? latest.items.slice(0, Math.max(SHOWN / 2, SHOWN - leads.length)) : [];
  const emails = leads.slice(0, SHOWN - listings.length);
  const row = variant === "row";
  // The kind of job the person looks for leads the subtitle ("Full time · Backend engineer"); "All" is no preference and is not said.
  const kindLabel = jobType !== "all" ? JOB_TYPES.find((t) => t.value === jobType)?.label : undefined;
  const lead = [kindLabel, role].filter(Boolean).join(" · ");
  const subtitle = !checked ? "" : row ? `${lead ? `${lead}, ` : ""}posted in the past day, checked ${relativeDay(latest.fetchedAt!)}` : lead || "Posted in the past day";

  return (
    <section className={row ? "hm-preview" : "hm-col hm-col-new"} id="home-col-new" {...(panel ? { role: "tabpanel", "aria-labelledby": panel.labelledBy } : { "aria-labelledby": "home-new-heading" })}>
      <div className={row ? "hm-preview-head" : "hm-col-head"}>
        <h2 id="home-new-heading">{row ? "New jobs for you" : "New for you"}</h2>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {problem && (
        <div className="notice warning" role="alert">
          <div>
            {problem}
            {(problemLinks.href || problemLinks.profile) && (
              <p>
                {problemLinks.href && <Link href={problemLinks.href}>Open the job</Link>}
                {problemLinks.href && problemLinks.profile && " · "}
                {problemLinks.profile && <Link href="/me/profile">Go to your profile</Link>}
              </p>
            )}
          </div>
        </div>
      )}
      <div role="status">
        {undo && (
          <p className="hm-undo">
            {undo.text}{" "}
            <button
              type="button"
              className="link-btn"
              onClick={async () => {
                const back = undo;
                setUndo(null);
                try {
                  await back.restore();
                } catch (e) {
                  setProblem(describeError(e));
                }
              }}
            >
              Undo
            </button>
          </p>
        )}
        {listingsOn && checked && latest.items.length === 0 && leads.length === 0 && <p className="muted">No new jobs were posted for your role in the past day.</p>}
        {listingsOn && !checked && !busy && leads.length === 0 && <p className="muted">Today's jobs for your role have not been checked yet.</p>}
        {busy && <p className="muted is-loading">Checking…</p>}
      </div>
      {leads.length > 0 && (
        <ul className="hm-items" aria-label="New job emails">
          {emails.map((lead, i) => (
            <li key={lead.id} className="hm-item is-row">
              <Avatar name={lead.company ?? lead.title} tone={toneOf(lead.company ?? lead.title)} />
              <p className="hm-t">
                {/* The same as the button: the tile opens the job, not the list it is in. */}
                <button type="button" className="row-main hm-open" onClick={() => void openLead(lead)} aria-busy={opening === lead.id}>
                  <strong>{lead.title}</strong>
                </button>
              </p>
              <p className="hm-d">
                <span className="hm-tag is-plain">Email · {lead.fromName || lead.fromAddress}</span>
                <span>{[lead.company, lead.location, lead.terms].filter(Boolean).join(" · ")}</span>
              </p>
              <span className="hm-acts">
                <button type="button" className={`btn btn-sm hm-act${primary && i === 0 ? " btn-primary" : ""}`} onClick={() => void openLead(lead)} disabled={opening !== null} aria-busy={opening === lead.id}>
                  Open the job<span className="sr-only"> {lead.title}</span>
                </button>
                <button type="button" className="hm-x" aria-label={`Not for me: ${lead.title}`} onClick={() => void dismissLead(lead)}>
                  <span aria-hidden="true">×</span>
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {listings.length > 0 && (
        <ul className={row ? "hm-jobrow" : "hm-items"} aria-label="New jobs for you">
          {listings.map((job, i) => (
            <li key={job.id} className={`${row ? "hm-jobcard" : "hm-item"} is-row`}>
              <Avatar name={job.company ?? job.title} tone={toneOf(job.company ?? job.title)} />
              <p className="hm-t">
                <Link href={`/jobs/search/${encodeURIComponent(job.id)}`} className="row-main" onClick={() => keepListing(job)}>
                  <strong>{job.title}</strong>
                </Link>
              </p>
              <p className="hm-d">
                <span>{[job.company, job.remote ? "Remote" : job.location, job.postedAt ? `Posted ${relativeDay(job.postedAt)}` : null].filter(Boolean).join(" · ")}</span>
                {job.matchedSkills.length > 0 && <HomeSkills skills={job.matchedSkills} />}
              </p>
              <span className="hm-acts">
                <button type="button" className={`btn btn-sm hm-act${primary && leads.length === 0 && i === 0 ? " btn-primary" : ""}`} onClick={() => void tailor(job)} disabled={tailoring !== null} aria-busy={tailoring === job.id}>
                  {tailoring === job.id ? "Making the changes…" : "Tailor my resume"}
                  <span className="sr-only">
                    {" "}
                    for {job.title}
                    {job.company ? ` at ${job.company}` : ""}
                  </span>
                </button>
                <button type="button" className="hm-x" aria-label={`Not for me: ${job.title}`} onClick={() => void dismissListing(job)}>
                  <span aria-hidden="true">×</span>
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="hm-col-foot">
        {leads.length > emails.length && (
          <Link href="/jobs#email" className="link-go">
            See all {leads.length} from your email
          </Link>
        )}
        {checked ? (
          <Link href="/jobs/search" className="link-go">
            {latest.total > listings.length ? `See all ${latest.total} in Search jobs` : "Open Search jobs"}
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
