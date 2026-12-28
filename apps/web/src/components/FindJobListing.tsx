"use client";

import Link from "next/link";
import { useParams, usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { SLOW_DOWN, api, describeError, isRateLimited } from "@/lib/api";
import { POSITION_LIMITS, type PositionSummary } from "@/lib/jobs";
import { employmentLabel, keptListing, postedAgo, postingOf, savedJobFor, toHandoff, type JobListing, noteAside } from "@/lib/jobSearch";
import { PageLoading } from "./PageLoading";
import { AppShell } from "./AppShell";
import { Avatar } from "./Avatar";
import { BackLink, TrailTitle } from "./BackLink";
import { freshSaved, tailorFromListing } from "@/lib/tailorListing";
import { invalidateNeeds } from "@/lib/needs";
import { Tabs } from "./Tabs";
import { useWide } from "./useWide";
import { useSession } from "./Session";
import { setTrailHash } from "@/lib/navTrail";
import { mayAskForSimilar, takeScroll } from "@/lib/similarJobs";
import { SimilarSideCard, SimilarTabPanel } from "./job/SimilarJobs";
import { useSimilarJobs } from "./job/useSimilarJobs";
import { StageTrack } from "./job/StageTrack";
import { NextStepCard } from "./job/NextStepCard";
import type { CardAction } from "@/lib/jobPage";

type Load = { kind: "loading" } | { kind: "found"; job: JobListing } | { kind: "missing" };
type Tab = "job" | "resume" | "reply" | "people" | "prep" | "similar";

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
  const [problem, setProblem] = useState<string | { text: string; keptHref: string | null; needsProfile: boolean } | null>(null);
  const [tailoringNow, setTailoringNow] = useState(false);
  const tailoringRef = useRef(false);
  const [closed, setClosed] = useState(false);
  const [slow, setSlow] = useState(false);
  const [hidden, setHidden] = useState<"idle" | "busy" | "done">("idle");
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState<Tab>("job");
  // Jobs like this one (Sprint 05, story 4): a side card on a computer, a sixth tab on a phone. Asked for after the page is up and the listing is
  // opened (the server knows a listing from elsewhere only once it is), and only for an account.
  const session = useSession();
  const wide = useWide();
  const pathname = usePathname();
  const [opened, setOpened] = useState(false);
  const similarOk = mayAskForSimilar(session);
  const onSimilarTab = !wide && tab === "similar";
  const similar = useSimilarJobs("listing", id, similarOk && load.kind === "found" && opened && (wide || onSimilarTab));
  const pick = (next: Tab) => {
    setTab(next);
    // Kept in the address so the arrow back from a similar job returns to this tab (a tab change adds no step to the back arrow).
    if (next === "similar") window.history.replaceState(null, "", "#similar");
    else if (window.location.hash === "#similar") window.history.replaceState(null, "", window.location.pathname + window.location.search);
  };
  useEffect(() => {
    if (window.location.hash === "#similar") setTab("similar");
  }, []);
  useEffect(() => setTrailHash(pathname, onSimilarTab ? "#similar" : ""), [pathname, onSimilarTab]);
  // Back from a similar job: the same place on the page.
  useEffect(() => {
    // Once the list is drawn (the page is tall enough then); while it is still loading, the place would be cut short.
    if (load.kind !== "found" || similar.state.kind === "loading" || (onSimilarTab && similar.state.kind === "idle")) return;
    const y = takeScroll(pathname);
    if (y !== null) requestAnimationFrame(() => window.scrollTo(0, y));
  }, [load.kind, similar.state.kind, onSimilarTab, pathname]);

  useEffect(() => {
    const controller = new AbortController();
    const kept = keptListing(id);
    // Opening a listing keeps a copy for this person, so the page still opens after the listing expires (and makes no job). A listing that has
    // become a job leads to that job's page. The answer may come from the stand-in or fail: the page then works from what it has.
    const snapshot = api
      .openListing(id)
      .then((r) => {
        if (controller.signal.aborted) return null;
        if (r.data.positionId) router.replace(`/jobs/${r.data.positionId}`);
        setClosed(r.data.mayBeClosed);
        return r.data.listing;
      })
      .catch((e: unknown) => {
        // Asked too often: not a broken listing. Say so, calmly; what the page already has is shown.
        if (isRateLimited(e) && !controller.signal.aborted) setSlow(true);
        return null;
      });
    void snapshot.then(() => {
      if (!controller.signal.aborted) setOpened(true);
    });
    if (kept) setLoad({ kind: "found", job: kept });
    else
      api
        .getLatestJobs(controller.signal)
        .then(async (r) => {
          const job = r.data.items.find((j) => j.id === id) ?? (await snapshot);
          if (!controller.signal.aborted) setLoad(job ? { kind: "found", job } : { kind: "missing" });
        })
        .catch(async () => {
          const stored = await snapshot;
          if (!controller.signal.aborted) setLoad(stored ? { kind: "found", job: stored } : { kind: "missing" });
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
        <BackLink href="/jobs/search" to="Search jobs" />
        {load.kind === "loading" ? (
          <PageLoading label="Loading the job" shape="job" />
        ) : slow ? (
          <div className="empty" data-testid="slow-down">
            <h1>Too many at once</h1>
            <p className="muted" role="status">{SLOW_DOWN}</p>
            <button type="button" className="btn" onClick={() => window.location.reload()}>
              Try again
            </button>
          </div>
        ) : (
          <div className="empty">
            <h1>This listing is not here any more</h1>
            <p className="muted">Listings are kept for a short time. Search again to see the latest ones.</p>
            <Link className="btn btn-primary" href="/jobs/search">
              Back to Search jobs
            </Link>
          </div>
        )}
      </AppShell>
    );
  }

  const job = load.job;
  const showSimilarTab = !wide && similarOk;
  // A wide screen has no Similar tab: a page left on it (widened) shows the first part and keeps the choice for the way back.
  const shownTab: Tab = tab === "similar" && !showSimilarTab ? "job" : tab;
  const kept = savedJobFor(job, saved);
  const when = postedAgo(job.postedAt);
  const place = job.remote ? (job.location ? `${job.location} · Remote` : "Remote") : job.location;
  const where = job.sources.length > 0 ? job.sources.join(", ") : job.source;

  /** One step: the job and its proposed changes are made together, and the person lands on the job's Tailor tab (Sprint 03). */
  const tailor = async () => {
    if (preparing || tailoringNow || tailoringRef.current) return;
    tailoringRef.current = true; // a ref: a second click in the same moment must not start a second call
    setProblem(null);
    setTailoringNow(true);
    const outcome = await tailorFromListing(job, saved);
    if (outcome.kind === "go") return router.push(outcome.href);
    tailoringRef.current = false;
    setProblem(outcome);
    setTailoringNow(false);
  };

  const prepare = async () => {
    if (preparing) return;
    setProblem(null);
    setPreparing(true);
    const now = savedJobFor(job, await freshSaved(saved));
    setPreparing(false);
    if (now) return router.push(`/jobs/${now.id}${now.hasPrep ? "" : "?prepare=1"}#prepare`);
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

  const keepForLater = async () => {
    if (saving) return;
    setSaving(true);
    setProblem(null);
    const listing = toHandoff(job);
    if (listing.description.trim().length < POSITION_LIMITS.minDescription) {
      setSaving(false);
      return setProblem("This listing says too little to keep. Paste its full description under Jobs.");
    }
    try {
      const r = await api.createPosition({ title: listing.title.trim(), clientName: listing.clientName.trim() || null, description: listing.description.trim(), keywords: [], notes: null, ...postingOf(job), listingId: job.id });
      invalidateNeeds();
      router.push(`/jobs/${r.data.id}`);
    } catch (e) {
      setProblem(`The job could not be kept. ${describeError(e)}`);
      setSaving(false);
    }
  };

  const notForMe = async (undo = false) => {
    setHidden("busy");
    try {
      await api.dismissListing(job.id, undo);
      noteAside(job.id, undo);
      invalidateNeeds();
      setHidden(undo ? "idle" : "done");
    } catch (e) {
      setProblem(isRateLimited(e) ? SLOW_DOWN : `That did not work. ${describeError(e)}`);
      setHidden(undo ? "done" : "idle");
    }
  };

  const act = (action: CardAction) => {
    if (action.id === "tailor") void tailor();
  };
  const note = (text: string) => <p className="muted">{text}</p>;

  return (
    <AppShell>
      <BackLink href="/jobs/search" to="Search jobs" />
      <TrailTitle title={job.title} />
      <header className="job-top">
        <div className="job-title">
          <div className="job-title-row">
            <Avatar name={job.company ?? job.title} tone="sky" large />
            <h1 id="listing-title">{job.title}</h1>
          </div>
          <p className="muted job-meta">
            {[job.company, place].filter(Boolean).join(" · ")}
            {job.company || place ? " · " : ""}
            {when ?? "Posting date not given"}
          </p>
          <p className="job-tags">
            <span className="tag tag-line">Search{where ? ` · ${where}` : ""}</span>
            {employmentLabel(job.employmentType) && <span className="tag tag-line">{employmentLabel(job.employmentType)}</span>}
            {job.salary && <span className="tag t-mint">{job.salary}</span>}
            {job.fromEmployer && <span className="tag tag-line">Direct from the employer</span>}
            {closed && <span className="tag tag-line" data-testid="may-be-closed">This listing may be closed</span>}
          </p>
        </div>
        <NextStepCard
          card={{
            why: "You choose each change before anything is made. Nothing is sent or applied.",
            primary: { id: "tailor", label: tailoringNow ? "Making the changes…" : "Tailor my resume" },
            quiet: [],
          }}
          busy={tailoringNow || preparing || saving}
          onAct={act}
        />
      </header>
      <StageTrack pipeline="saved" saved={false} onSet={() => undefined} />
      <div className="job-actions-row listing-quiet">
        <button type="button" className="btn btn-sm btn-quiet" onClick={() => void keepForLater()} disabled={saving} data-testid="save-for-later">
          {saving ? "Keeping…" : "Save for later"}
        </button>
        <button type="button" className="btn btn-sm btn-quiet" onClick={() => void notForMe()} disabled={hidden !== "idle"} data-testid="not-for-me">
          Not for me
        </button>
        <button type="button" className="btn btn-sm btn-quiet" onClick={() => void prepare()} disabled={preparing} aria-busy={preparing}>
          {preparing ? "Keeping the job…" : kept?.hasPrep ? "See my interview preparation" : "Prepare for the interview"}
        </button>
        {job.applyUrl && (
          <a className="btn btn-sm btn-quiet" href={job.applyUrl} target="_blank" rel="noopener noreferrer nofollow" aria-label={`${job.fromEmployer ? "Apply on the employer’s site" : "Apply"} (opens in a new tab)`}>
            {job.fromEmployer ? "Apply on the employer’s site" : "Apply"}
          </a>
        )}
      </div>
      {hidden === "done" && (
        <div className="notice" role="status">
          <div>
            <strong>Hidden: you will not see this one under what is new.</strong>
            <p>
              <button type="button" className="btn btn-sm btn-quiet" onClick={() => void notForMe(true)}>
                Undo
              </button>{" "}
              · <Link href="/jobs/search">Back to the search</Link>
            </p>
          </div>
        </div>
      )}
      {slow && (
        <div className="notice" role="status" data-testid="slow-down-note">
          <div>
            <p>{SLOW_DOWN} This page is shown as it is; a copy is not kept for later until then.</p>
          </div>
        </div>
      )}
      {kept && (
        <p className="hint">
          Kept under <Link href={`/jobs/${kept.id}`}>Jobs</Link>.
        </p>
      )}
      {problem && (
        <div className="notice warning" role="alert">
          <div>
            <p>{typeof problem === "string" ? problem : problem.text}</p>
            {typeof problem !== "string" && (problem.keptHref || problem.needsProfile) && (
              <p>
                {problem.keptHref && <Link href={problem.keptHref}>Open the job</Link>}
                {problem.keptHref && problem.needsProfile && " · "}
                {problem.needsProfile && <Link href="/me/profile">Go to your profile</Link>}
              </p>
            )}
          </div>
        </div>
      )}

      <div className="job-cols">
        <div className="job-main">
          <Tabs
            label="This job"
            tabs={[
              { id: "job", label: "Job" },
              { id: "resume", label: "Resume" },
              { id: "reply", label: "Note" },
              { id: "people", label: "People" },
              { id: "prep", label: "Prep" },
              ...(showSimilarTab ? [{ id: "similar", label: "Similar" }] : []),
            ]}
            value={shownTab}
            onChange={(t) => pick(t as Tab)}
            tabPrefix="tab"
            panelPrefix="panel"
          />
          <div className="profile tab-panel" role="tabpanel" id="panel-job" aria-labelledby="tab-job" hidden={shownTab !== "job"}>
            <section className="card listing-main" aria-labelledby="listing-skills-h">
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
                  {job.contacts === 1 ? "A recruiter is named on this job" : `${job.contacts} contacts are named on this job`}: keep it to see {job.contacts === 1 ? "who" : "them"} under its People tab.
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
              <span id="listing-skills-h" className="sr-only">
                About this listing
              </span>
            </section>
            <section className="card listing-text" aria-labelledby="listing-desc">
              <h2 id="listing-desc">Job description</h2>
              <p className="description-text">{job.description}</p>
              <p className="hint find-note">Career Studio does not check listings: confirm the details on the listing itself before you apply.</p>
            </section>
          </div>
          <div className="profile tab-panel" role="tabpanel" id="panel-resume" aria-labelledby="tab-resume" hidden={shownTab !== "resume"}>
            <section className="card">{note("Your tailored resume for this job is made here. Tailor my resume keeps the job and proposes the changes, each listed before anything is made.")}</section>
          </div>
          <div className="profile tab-panel" role="tabpanel" id="panel-reply" aria-labelledby="tab-reply" hidden={shownTab !== "reply"}>
            <section className="card">{note("A short note, if their form asks for one, is written here once the job is kept.")}</section>
          </div>
          <div className="profile tab-panel" role="tabpanel" id="panel-people" aria-labelledby="tab-people" hidden={shownTab !== "people"}>
            <section className="card">{note("Recruiters for this job are found here once the job is kept.")}</section>
          </div>
          <div className="profile tab-panel" role="tabpanel" id="panel-prep" aria-labelledby="tab-prep" hidden={shownTab !== "prep"}>
            <section className="card">{note("Interview preparation is made here once the job is kept. Prepare for the interview keeps it now.")}</section>
          </div>
          {showSimilarTab && (
            <div className="profile tab-panel" role="tabpanel" id="panel-similar" aria-labelledby="tab-similar" hidden={shownTab !== "similar"}>
              {shownTab === "similar" && <SimilarTabPanel state={similar.state.kind === "idle" ? { kind: "loading" } : similar.state} title={job.title} onRetry={similar.retry} />}
            </div>
          )}
        </div>
        {wide && similarOk && similar.state.kind !== "idle" && similar.state.kind !== "unavailable" && (
          <aside className="job-side" aria-label="Similar jobs">
            <SimilarSideCard state={similar.state} title={job.title} limit={null} onRetry={similar.retry} />
          </aside>
        )}
      </div>
    </AppShell>
  );
}
