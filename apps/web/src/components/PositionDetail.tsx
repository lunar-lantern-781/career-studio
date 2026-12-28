"use client";

import Link from "next/link";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Tabs } from "./Tabs";
import { ApiError, api, describeError } from "@/lib/api";
import { relativeDay } from "@/lib/format";
import { importanceLabel, isWebLink, matchLabel, methodLabel, splitRequirements, stageOf, type ClientBrief, type JobAnalysis, type Position, type Requirement, type Stage, type Tailoring } from "@/lib/jobs";
import { TAB_IDS, cameFromEmail, defaultTab, nextCard, partFromHash, pipelineOf, tabLabel, type CardAction, type TabId } from "@/lib/jobPage";
import type { InterviewPrep as Prep } from "@/lib/prep";
import { PageLoading } from "./PageLoading";
import { AppShell } from "./AppShell";
import { JobRecruiters } from "./network/JobRecruiters";
import { useSession } from "./Session";
import { BackLink, TrailTitle } from "./BackLink";
import { forgetPath, setTrailHash } from "@/lib/navTrail";
import { mayAskForSimilar, SIDE_FIRST, takeScroll } from "@/lib/similarJobs";
import { SimilarSideCard, SimilarTabPanel } from "./job/SimilarJobs";
import { useSimilarJobs } from "./job/useSimilarJobs";
import { invalidateNeeds } from "@/lib/needs";
import { ConfirmDialog } from "./Dialog";
import { JobResume } from "./JobResume";
import { Menu } from "./Menu";
import { useWide } from "./useWide";
import { InterviewPrep } from "./InterviewPrep";
import { JobReply } from "./JobReply";
import { TailoringPanel } from "./TailoringPanel";
import { Says } from "./Says";
import { MatchRing } from "./MatchRing";
import { StageTrack } from "./job/StageTrack";
import { NextStepCard, ReturnPrompt } from "./job/NextStepCard";
import { usePrepareLead } from "./usePrepareLead";
import { stepLine } from "@/lib/jobsList";
import { JobSide } from "./job/JobSide";

type LoadState = { kind: "loading" } | { kind: "missing" } | { kind: "error"; message: string } | { kind: "ready"; position: Position };
type RunState = { kind: "idle" } | { kind: "running" } | { kind: "error"; message: string; needsProfile: boolean };

function RequirementList({
  label,
  items,
  have,
  picked,
  onPick,
  disabled,
}: {
  label: string;
  items: Requirement[];
  have: boolean;
  /** For gaps: the ones the person has ticked as "I have this". */
  picked?: string[];
  onPick?: (skill: string, on: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <ul className="req-list" aria-label={label}>
      {items.map((r) => {
        const covered = have && r.profileSkill && r.profileSkill.toLowerCase() !== r.skill.toLowerCase();
        const fromResume = have && !r.profileSkill;
        const hasDetail = covered || fromResume || !!r.evidence;
        return (
        <li key={r.skill} className={have ? "have" : "missing"}>
          <div className="req-main">
            {onPick ? (
              <label className="choice">
                <input
                  type="checkbox"
                  aria-label={`I have this: ${r.skill}`}
                  checked={picked?.includes(r.skill) ?? false}
                  disabled={disabled}
                  onChange={(e) => onPick(r.skill, e.target.checked)}
                />
                <strong>{r.skill}</strong>
              </label>
            ) : (
              <strong>{r.skill}</strong>
            )}
            <span className={`badge ${r.importance}`}>{importanceLabel(r.importance)}</span>
          </div>
          {/* One line each; where it comes from is a click away, so a long list stays short. */}
          {hasDetail && (
            <details className="req-why">
              <summary>
                <span className="sr-only">Where {r.skill} comes from</span>
              </summary>
              {covered && <span className="req-note">Covered by your skill: {r.profileSkill}</span>}
              {fromResume && <span className="req-note">Found in the resume for this job</span>}
              {r.evidence && <span className="req-note">From the description: “{r.evidence}”</span>}
            </details>
          )}
        </li>
        );
      })}
    </ul>
  );
}

/** The site a posting is on, in words: its own name where the listing gave one, else the address without "www.". */
function siteOf(position: Position): string | null {
  const named = position.source?.trim();
  if (named) return named;
  try {
    return position.applyUrl ? new URL(position.applyUrl).hostname.replace(/^www\./, "") : null;
  } catch {
    return null;
  }
}

/**
 * One job, one page (flow v2): the title and where it came from, the next step with its one filled button, the stage track (the only place a
 * status is changed by hand), then five tabs (Job, Resume, Reply or Note, People, Prep) with, on a wide screen, a side column beside them.
 */
export function PositionDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const params = useSearchParams();
  // Recruiters are kept in an account's own list: a free try has the job's other parts.
  const session = useSession();
  const guest = session?.guest === true;
  const wide = useWide();
  const pathname = usePathname();
  const autoGenerate = params.get("generate") === "1";
  const resumeUploadFailed = useRef(params.get("resume") === "failed").current;
  // The job was saved, but the positions added on the form could not be saved with it.
  const experienceFailed = useRef(params.get("experience") === "failed").current;
  // How "Tailor and download" on the new-job form ended, when it brought the person here.
  const quick = useRef(params.get("quick")).current;
  const confirmRecent = useRef(params.get("recent") === "1").current;
  // Arriving from "Prepare for the interview" on a listing: the preparation is made on arrival if there is none.
  const autoPrepare = useRef(params.get("prepare") === "1").current;
  const [tab, setTab] = useState<TabId>(autoGenerate || quick || resumeUploadFailed || experienceFailed ? "resume" : autoPrepare ? "prep" : "job");
  // The preparation starts on arrival when asked for in the address, and when the next step says to start it.
  const [startPrep, setStartPrep] = useState(autoPrepare);
  // The address already named a part (arriving to tailor, to prepare): the stage does not choose over it.
  const tabChosen = useRef(autoGenerate || Boolean(quick) || resumeUploadFailed || experienceFailed || autoPrepare);
  const firstTailoring = useRef(true);
  const tabRefs = useRef<Partial<Record<TabId, HTMLButtonElement | null>>>({});
  const choose = (next: TabId, focus = false) => {
    tabChosen.current = true;
    setTab(next);
    // Kept in the address, so a reload or the Back button returns to the same part (a tab change adds no step to the back arrow).
    window.history.replaceState(null, "", `#${next}`);
    if (focus) requestAnimationFrame(() => tabRefs.current[next]?.focus());
  };
  useEffect(() => {
    const named = partFromHash(window.location.hash);
    if (named) {
      tabChosen.current = true;
      setTab(named);
    }
  }, []);
  const [load, setLoad] = useState<LoadState>({ kind: "loading" });
  // Jobs like this one (Sprint 05, story 4): asked for after the page is up, and only for an account. A computer asks at once; a phone, when the Similar tab is pressed.
  const similarOk = mayAskForSimilar(session);
  const onSimilarTab = !wide && tab === "similar";
  const similar = useSimilarJobs("position", id, similarOk && load.kind === "ready" && (wide || onSimilarTab));
  // The arrow back from a similar job returns to this page with the Similar tab open.
  useEffect(() => setTrailHash(pathname, onSimilarTab ? "#similar" : ""), [pathname, onSimilarTab]);
  // Back from a similar job: the same place on the page.
  useEffect(() => {
    // Once the list is drawn (the page is tall enough then); while it is still loading, the place would be cut short.
    if (load.kind !== "ready" || similar.state.kind === "loading" || (onSimilarTab && similar.state.kind === "idle")) return;
    const y = takeScroll(pathname);
    if (y !== null) requestAnimationFrame(() => window.scrollTo(0, y));
  }, [load.kind, similar.state.kind, onSimilarTab, pathname]);
  const [reloadToken, setReloadToken] = useState(0);
  const [analysis, setAnalysis] = useState<JobAnalysis | null>(null);
  const [run, setRun] = useState<RunState>({ kind: "idle" });
  const [brief, setBrief] = useState<ClientBrief | null>(null);
  const [research, setResearch] = useState<{ kind: "idle" } | { kind: "running" } | { kind: "error"; message: string }>({ kind: "idle" });
  const briefRef = useRef<HTMLHeadingElement>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [confirm, setConfirm] = useState<{ kind: "idle" } | { kind: "saving" } | { kind: "saved"; count: number } | { kind: "error"; message: string }>({ kind: "idle" });
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  // What the next step and the track are worked out from. undefined: still loading.
  const [tailoring, setTailoring] = useState<Tailoring | null | undefined>(undefined);
  const [hasReply, setHasReply] = useState<boolean | undefined>(undefined);
  const [prep, setPrep] = useState<Prep | null | undefined>(undefined);
  const [stage, setStage] = useState<Stage>("saved");
  const [stageBusy, setStageBusy] = useState(false);
  const [stageProblem, setStageProblem] = useState<string | null>(null);
  const [adjustSignal, setAdjustSignal] = useState(0);
  const [panelFilled, setPanelFilled] = useState(false);
  const [replyFilled, setReplyFilled] = useState(false);
  const [sendState, setSendState] = useState<"on" | "off" | "sent" | "unknown" | null>(null);
  const [proposeSignal, setProposeSignal] = useState(0);
  const [writeSignal, setWriteSignal] = useState(0);
  const resultRef = useRef<HTMLHeadingElement>(null);
  const focusResult = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    setLoad({ kind: "loading" });
    api
      .getPosition(id, controller.signal)
      .then((r) => {
        setLoad({ kind: "ready", position: r.data });
        setStage(stageOf(r.data));
        // The first part follows where the job stands, unless the address or a choice already named one.
        if (!tabChosen.current) setTab(defaultTab(pipelineOf(r.data.stage ?? "saved", r.data.track?.pipeline === "tailored"), r.data.sourceEmail != null, false));
        setAnalysis(r.data.analysis);
        setBrief(r.data.clientBrief);
      })
      .catch((e: unknown) => {
        if (controller.signal.aborted) return;
        setLoad(e instanceof ApiError && e.status === 404 ? { kind: "missing" } : { kind: "error", message: describeError(e) });
      });
    return () => controller.abort();
  }, [id, reloadToken]);

  // The preparation's size for the next step: asked for again whenever the person leaves the preparation itself.
  useEffect(() => {
    if (tab === "prep") return;
    const controller = new AbortController();
    api
      .getInterviewPrep(id, controller.signal)
      .then((r) => setPrep(r.data.prep))
      .catch(() => {
        if (!controller.signal.aborted) setPrep((p) => (p === undefined ? null : p));
      });
    return () => controller.abort();
  }, [id, tab === "prep"]);

  useEffect(() => {
    if (focusResult.current && analysis) {
      focusResult.current = false;
      resultRef.current?.focus();
    }
  }, [analysis]);

  const analyze = async () => {
    if (run.kind === "running") return;
    choose("job"); // the result, or what went wrong, is shown there
    setRun({ kind: "running" });
    setAnnouncement("Comparing the position with your profile…");
    try {
      const r = await api.analyzePosition(id);
      focusResult.current = true;
      setAnalysis(r.data);
      setRun({ kind: "idle" });
      setAnnouncement(`Analysis finished: ${r.data.matchScore} percent match.`);
    } catch (e) {
      const needsProfile = e instanceof ApiError && e.code === "profile_empty";
      const message = describeError(e);
      setRun({ kind: "error", message, needsProfile });
      setAnnouncement(`The analysis could not be done. ${message}`);
    }
  };

  const confirmExperience = async () => {
    if (confirm.kind === "saving" || picked.length === 0) return;
    setConfirm({ kind: "saving" });
    try {
      const count = picked.length;
      const r = await api.confirmExperience(id, picked);
      setAnalysis(r.data);
      setPicked([]);
      setConfirm({ kind: "saved", count });
      setAnnouncement(`Saved to your profile. The match is now ${r.data.matchScore} percent.`);
    } catch (e) {
      const message = describeError(e);
      setConfirm({ kind: "error", message });
      setAnnouncement(`Not saved. ${message}`);
    }
  };

  const researchClient = async () => {
    if (research.kind === "running") return;
    setResearch({ kind: "running" });
    setAnnouncement("Researching the company…");
    try {
      const r = await api.researchClient(id, brief !== null);
      setBrief(r.data);
      setResearch({ kind: "idle" });
      setAnnouncement("Company research finished.");
      queueMicrotask(() => briefRef.current?.focus());
    } catch (e) {
      const message = describeError(e);
      setResearch({ kind: "error", message });
      setAnnouncement(`The company could not be researched. ${message}`);
    }
  };

  const remove = async () => {
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await api.deletePosition(id);
      forgetPath(`/jobs/${id}`);
      router.push("/jobs");
    } catch (e) {
      setDeleteError(describeError(e));
      setDeleteBusy(false);
    }
  };

  // The return prompt: after the person opened Apply (their site) or the Gmail link, the next time this page is in view it asks "Did you apply?".
  // Nothing moves without their click; "Not yet" changes nothing; it is asked once per visit and never for a job that is already Applied.
  const openedOut = useRef(false);
  const promptShown = useRef(false);
  const [askApplied, setAskApplied] = useState(false);
  const stageNow = useRef<Stage>("saved");
  stageNow.current = stage;
  useEffect(() => {
    const back = () => {
      if (!openedOut.current || promptShown.current || document.visibilityState === "hidden") return;
      openedOut.current = false;
      if (stageNow.current !== "saved") return;
      promptShown.current = true;
      setAskApplied(true);
    };
    window.addEventListener("focus", back);
    document.addEventListener("visibilitychange", back);
    return () => {
      window.removeEventListener("focus", back);
      document.removeEventListener("visibilitychange", back);
    };
  }, []);

  // "Tailor & draft reply" for a job that came from an email: runs in the background, step by step, then lands on Reply. It never sends.
  const prepare = usePrepareLead(() => {
    setReloadToken((n) => n + 1);
    setTab("reply");
    window.history.replaceState(null, "", "#reply");
  });
  const prepareView = load.kind === "ready" && load.position.sourceEmail ? prepare.views[load.position.sourceEmail.leadId] : undefined;

  /** Moves the job along the stage track (the only way a status is changed by hand). */
  const moveStage = async (next: Stage | "reopen", on?: string) => {
    if (stageBusy || load.kind !== "ready") return;
    setStageBusy(true);
    setStageProblem(null);
    try {
      const r = await api.setStage(id, next, on ?? null);
      setLoad({ kind: "ready", position: { ...load.position, ...r.data } });
      setStage(stageOf(r.data));
      invalidateNeeds(); // the bar's count may have changed
      setAnnouncement(next === "closed" ? "Not going ahead with this job." : next === "reopen" ? "Brought back." : `Moved to ${next === "interviewing" ? "Interview" : next}.`);
    } catch (e) {
      setStageProblem(`The stage was not changed. ${describeError(e)}`);
    } finally {
      setStageBusy(false);
    }
  };

  const act = (action: CardAction) => {
    switch (action.id) {
      case "tailor":
        choose("resume", true);
        setProposeSignal((n) => n + 1);
        break;
      case "review":
        choose("resume", true);
        break;
      case "write-reply":
        choose("reply", true);
        setWriteSignal((n) => n + 1);
        break;
      case "prep":
        setStartPrep(true);
        choose("prep", true);
        break;
      case "practise":
        choose("prep", true);
        break;
      case "follow-up":
        choose("people", true);
        break;
      case "applied-elsewhere":
        void moveStage("applied");
        break;
      case "reopen":
        void moveStage("reopen");
        break;
      case "apply":
      case "draft":
        // Their site or the Gmail draft opens in a new tab; when the person comes back, ask whether they applied.
        openedOut.current = true;
        break;
      case "prepare-email":
        if (load.kind === "ready" && load.position.sourceEmail) void prepare.start(load.position.sourceEmail.leadId);
        break;
      default:
        // download: a link. Nothing to do here, and nothing is sent or applied for the person.
        break;
    }
  };

  if (load.kind !== "ready") {
    return (
      <AppShell>
        <BackLink href="/jobs" to="Jobs" />
        {load.kind === "loading" && (
          <PageLoading label="Loading the job" shape="job" />
        )}
        {load.kind === "missing" && (
          <div className="empty">
            <h1>Position not found</h1>
            <p className="muted">It may have been deleted.</p>
          </div>
        )}
        {load.kind === "error" && (
          <div className="notice error" role="alert">
            <div>
              <strong>This position could not be loaded.</strong>
              <p>
                <Says text={load.message} />
              </p>
            </div>
            <div className="actions">
              <button type="button" className="btn btn-sm" onClick={() => setReloadToken((n) => n + 1)}>
                Try again
              </button>
            </div>
          </div>
        )}
      </AppShell>
    );
  }

  const { position } = load;
  const split = analysis ? splitRequirements(analysis.requirements) : null;
  const email = position.sourceEmail ?? null;
  const resumeId = tailoring?.status === "applied" ? (tailoring.tailoredResume?.id ?? null) : null;
  const proposalWaiting = tailoring?.status === "proposed" && tailoring.changes.length > 0;
  const pipeline = pipelineOf(stage, tailoring === undefined ? position.track?.pipeline === "tailored" : resumeId !== null);
  const site = siteOf(position);
  const card = nextCard({
    pipeline,
    fromEmail: email !== null,
    hasReply,
    hasDraft: email?.hasDraft === true,
    applyUrl: position.applyUrl && isWebLink(position.applyUrl) ? position.applyUrl : null,
    site,
    proposalWaiting,
    tailoredResumeId: resumeId,
    hasPrep: prep === undefined ? undefined : prep !== null,
    appliedAt: position.track?.appliedAt ?? null,
    send: sendState,
    now: new Date(),
  });
  const showSimilarTab = !wide && similarOk;
  const tabs: TabId[] = [...TAB_IDS.filter((t) => !(guest && t === "people")), ...(showSimilarTab ? (["similar"] as const) : [])];
  // A wide screen has no Similar tab: a page left on it (turned round, widened) shows the first part and keeps its choice for the way back.
  const shownTab: TabId = tab === "similar" && !showSimilarTab ? "job" : tab;
  // One filled button on the page: when the tab on show has its own (Create and preview, Save while adjusting, Prepare), the next step is drawn plain.
  const ownFilled = (shownTab === "resume" && panelFilled) || (shownTab === "prep" && prep === null) || (shownTab === "reply" && replyFilled);
  const tabNames = Object.fromEntries([...TAB_IDS, "similar" as const].map((t) => [t, tabLabel(t, email !== null)])) as Record<TabId, string>;
  const source = email ? "Email" : position.applyUrl || position.source ? "Search" : "Pasted";

  return (
    <AppShell>
      <BackLink href="/jobs" to="Jobs" />
      <TrailTitle title={position.title} />
      <header className="job-top" data-tab={shownTab}>
        <div className="job-title">
          <div className="job-title-row">
            <h1>{position.title}</h1>
            <Menu
              label="More: not going ahead, delete"
              items={[
                ...(stage !== "closed" ? [{ label: "Not going ahead", onSelect: () => void moveStage("closed") }] : [{ label: "Undo: bring it back", onSelect: () => void moveStage("reopen") }]),
                { label: "Delete this job", danger: true, onSelect: () => setConfirmDelete(true) },
              ]}
            >
              <span aria-hidden="true">⋯</span>
            </Menu>
          </div>
          <p className="muted job-meta">
            {position.clientName ? `${position.clientName} · ` : ""}
            {email ? cameFromEmail(email, relativeDay(email.receivedAt)) : `Added ${relativeDay(position.createdAt)}`}
          </p>
          <p className="job-tags">
            <span className="tag tag-line">{source}</span>
            {analysis && <span className="tag t-mint">{analysis.matchScore}% match</span>}
          </p>
        </div>
        {askApplied && stage === "saved" ? (
          <ReturnPrompt
            busy={stageBusy}
            plain={ownFilled}
            onYes={() => {
              setAskApplied(false);
              void moveStage("applied");
            }}
            onNotYet={() => setAskApplied(false)}
          />
        ) : (
          <NextStepCard
            card={card}
            busy={stageBusy || prepareView?.kind === "running"}
            plain={ownFilled}
            onAct={act}
            note={
              prepareView && prepareView.kind !== "idle" ? (
                <>
                  {prepareView.kind === "running" && (
                    <>
                      <strong>{prepareView.line}.</strong> Tailoring your resume and drafting the reply. This takes about a minute. Nothing is sent.
                    </>
                  )}
                  {prepareView.kind === "failed" && (
                    <>
                      <strong>The reply was not prepared.</strong> {prepareView.message}{" "}
                      {prepareView.needsResume && <Link href="/me/profile">Add your resume</Link>}
                    </>
                  )}
                  {prepareView.kind === "busy" && (
                    <>
                      <strong>Another email is being prepared.</strong> Wait for it to finish, then try again.
                    </>
                  )}
                  {prepareView.kind === "lost" && (
                    <>
                      <strong>The preparation was interrupted.</strong> It may have finished: look at the Reply tab, or start it again.
                    </>
                  )}
                </>
              ) : null
            }
          />
        )}
      </header>
      {stageProblem && (
        <p className="field-msg error" role="alert">
          <span className="tag">Error:</span> {stageProblem}
        </p>
      )}
      <StageTrack pipeline={pipeline} busy={stageBusy} hasDates={Boolean(position.track?.appliedAt || position.track?.interviewAt || position.track?.offerAt)} onSet={(s, on) => void moveStage(s, on)} />

      <div className="job-cols">
        <div className="job-main">
          <Tabs
            label="This job"
            tabs={tabs.map((t) => ({ id: t, label: tabNames[t], note: t === "job" && analysis ? `${analysis.matchScore}%` : undefined }))}
            value={shownTab}
            onChange={(t) => choose(t as TabId)}
            tabRef={(t, el) => {
              tabRefs.current[t as TabId] = el;
            }}
            tabPrefix="tab"
            panelPrefix="panel"
          />

          {/* Every part stays on the page, hidden when not chosen, so nothing typed or ticked in one is lost by looking at another. */}
          <div className="profile tab-panel" role="tabpanel" id="panel-job" aria-labelledby="tab-job" hidden={shownTab !== "job"}>
            <div className="job-actions-row">
              <button type="button" className="btn btn-sm btn-quiet" onClick={analyze} disabled={run.kind === "running"} aria-busy={run.kind === "running"}>
                {run.kind === "running" ? "Analyzing…" : analysis ? "Analyze again" : "Analyze against my profile"}
              </button>
            </div>
        {run.kind === "error" && (
          <div className="notice error" role="alert">
            <div>
              <strong>The analysis could not be done.</strong>
              <p>{run.message}</p>
            </div>
            {run.needsProfile && (
              <div className="actions">
                <Link className="btn btn-sm" href="/me/profile">
                  Go to your profile
                </Link>
              </div>
            )}
          </div>
        )}

        {!analysis && run.kind !== "error" && (
          <div className="notice">
            <div>
              <strong>Not analyzed yet</strong>
              <p className="muted not-analyzed-hint">Choose “Analyze against my profile” to see what your skills cover.</p>
            </div>
          </div>
        )}

        {analysis && split && (
          <section className="card" aria-labelledby="analysis-heading">
            <h2 id="analysis-heading" ref={resultRef} tabIndex={-1}>
              How you match
            </h2>
            <div className="score-row">
              <MatchRing score={analysis.matchScore} label={matchLabel(analysis.matchScore, analysis.requirements.length)} />
              <div className="score-text">
                {analysis.summary && <p>{analysis.summary}</p>}
                <p className="hint">
                  {methodLabel(analysis)} · {relativeDay(analysis.createdAt)}. The score is the share of requirements covered by your
                  profile or by the resume used for this job, with required ones counting double.
                </p>
              </div>
            </div>

            {analysis.warnings.length > 0 && (
              <div className="notice warning">
                <div>
                  {analysis.warnings.map((w) => (
                    <p key={w}>
                    <Says text={w} />
                  </p>
                  ))}
                </div>
              </div>
            )}

            {confirm.kind === "saved" && (
              <div className="notice" role="status">
                <div>
                  <strong>
                    {confirm.count} {confirm.count === 1 ? "answer" : "answers"} saved to your profile.
                  </strong>
                  <p>Choose “Propose changes” again below so the tailored resume can use {confirm.count === 1 ? "it" : "them"}.</p>
                </div>
              </div>
            )}

            <div className="req-columns">
              <div>
                <h3>You have ({split.have.length})</h3>
                {split.have.length === 0 ? <p className="muted">None of the requirements are in your profile.</p> : <RequirementList label="Requirements you have" items={split.have} have />}
              </div>
              <div>
                <h3>Gaps ({split.missing.length})</h3>
                {split.missing.length === 0 ? (
                  <p className="muted">No gaps found.</p>
                ) : (
                  <>
                    <p>
                      <strong>Do you have any of these?</strong> They were not found in your profile or resume. Tick the ones you really
                      have and save: they are added to <Link href="/me/profile">your profile</Link> as skills and the match is worked out again.
                    </p>
                    <RequirementList
                      label="Requirements you are missing"
                      items={split.missing}
                      have={false}
                      picked={picked}
                      disabled={confirm.kind === "saving"}
                      onPick={(skill, on) => {
                        setPicked((p) => (on ? [...p.filter((s) => s !== skill), skill] : p.filter((s) => s !== skill)));
                        setConfirm({ kind: "idle" });
                      }}
                    />
                    <div className="actions">
                      <button type="button" className="btn btn-sm" onClick={confirmExperience} disabled={picked.length === 0 || confirm.kind === "saving"} aria-busy={confirm.kind === "saving"}>
                        {confirm.kind === "saving" ? "Saving…" : picked.length > 0 ? `I have these ${picked.length}: save to my profile` : "Save to my profile"}
                      </button>
                    </div>
                    {confirm.kind === "error" && (
                      <p className="field-msg error" role="alert">
                        <span className="tag">Error:</span> {confirm.message}
                      </p>
                    )}
                    <p className="hint">Only tick what you can talk about in an interview. Nothing is added unless you tick it.</p>
                  </>
                )}
              </div>
            </div>

            {analysis.strengthsToLead.length > 0 && (
              <div className="skill-group">
                <h3>Lead with these</h3>
                <ul className="skill-labels" aria-label="Skills to lead with">
                  {analysis.strengthsToLead.map((s) => (
                    <li key={s} className="skill-label top">
                      <strong>{s}</strong>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {analysis.keywords.length > 0 && (
              <div className="skill-group">
                <h3>Words used in the description</h3>
                <ul className="skill-labels" aria-label="Keywords">
                  {analysis.keywords.map((k) => (
                    <li key={k} className="skill-label">
                      {k}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        )}



        {position.clientName && (
          <section className="card" aria-labelledby="client-heading">
            <h2 id="client-heading" ref={briefRef} tabIndex={-1}>
              About {position.clientName}
            </h2>
            {brief ? (
              <>
                <p className="description-text">{brief.summary}</p>
                {brief.sources.length > 0 && (
                  <div>
                    <h3 className="small-heading">Sources</h3>
                    <ul className="source-list" aria-label="Sources">
                      {brief.sources.map((s) => (
                        <li key={s.url}>
                          {isWebLink(s.url) ? (
                            <a href={s.url} target="_blank" rel="noopener noreferrer">
                              {s.title}
                              <span className="sr-only"> (opens in a new tab)</span>
                            </a>
                          ) : (
                            s.title
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                <p className="hint">
                  Found by web search {relativeDay(brief.createdAt)}
                  {brief.model ? ` (${brief.model})` : ""}. It can be wrong or about a different organization with the same name: check
                  the sources. Analyze again to take it into account.
                </p>
              </>
            ) : (
              <p className="muted">
                Find out what this company does, so the analysis and later tailoring can take its business into account. Only the
                company name and job title are sent to OpenAI, which searches the web. Nothing about you is sent.
              </p>
            )}
            {research.kind === "error" && (
              <div className="notice error" role="alert">
                <div>
                  <strong>The company could not be researched.</strong>
                  <p>{research.message}</p>
                </div>
              </div>
            )}
            <div>
              <button type="button" className="btn" onClick={researchClient} disabled={research.kind === "running"} aria-busy={research.kind === "running"}>
                {research.kind === "running" ? "Researching…" : brief ? "Research again" : `Research ${position.clientName}`}
              </button>
            </div>
          </section>
        )}

        <section className="card" aria-labelledby="description-heading">
          <h2 id="description-heading">Job description</h2>
          {position.keywords.length > 0 && (
            <p>
              <strong>Keywords to cover:</strong> {position.keywords.join(", ")}
            </p>
          )}
          {position.notes && (
            <>
              <h3>Your notes</h3>
              <p className="description-text">{position.notes}</p>
            </>
          )}
          {(position.keywords.length > 0 || position.notes) && <h3>Description</h3>}
          <p className="description-text">{position.description}</p>
        </section>
          </div>

          <div className="profile tab-panel" role="tabpanel" id="panel-resume" aria-labelledby="tab-resume" hidden={shownTab !== "resume"}>
            {/* The set-up (which resume, how long, extra positions) is folded: the proposed changes and the one filled button show first. */}
            <details className="job-setup" open={resumeUploadFailed || experienceFailed || !position.baseResume} data-testid="tailor-setup">
              <summary>
                Set-up for this job <span className="muted">· {position.baseResume ? position.baseResume.name : "no resume chosen yet"}</span>
              </summary>
              <JobResume position={position} announce={setAnnouncement} uploadFailed={resumeUploadFailed} onChange={(next) => setLoad({ kind: "ready", position: next })} />
            </details>

            {experienceFailed && (
              <div className="notice warning" role="status" data-testid="experience-failed">
                <div>
                  <strong>This job is saved, but the positions you added were not.</strong>
                  <p>Add them again in the set-up above. Nothing else was lost.</p>
                </div>
              </div>
            )}
            {quick === "done" && (
              <div className="notice success" role="status">
                <div>
                  <strong>Your tailored resume was created and downloaded as a Word file.</strong>
                  <p>What was changed is listed below. To choose the changes yourself, use Propose again.</p>
                </div>
              </div>
            )}
            {quick === "download" && (
              <div className="notice warning" role="status">
                <div>
                  <strong>Your tailored resume was created, but the file could not be downloaded.</strong>
                  <p>Download it from the section below.</p>
                </div>
              </div>
            )}
            {quick === "review" && (
              <div className="notice warning" role="status">
                <div>
                  <strong>The resume was not created automatically.</strong>
                  <p>The proposed changes are below: choose what to use and create it from there.</p>
                </div>
              </div>
            )}

            {/* Remounted when the resume changes: changes proposed from the other resume no longer apply. */}
            <TailoringPanel
              key={`${position.baseResume?.id ?? "none"}:${position.pageTarget ?? "same"}:${(position.experiences ?? []).map((e) => `${e.title}|${e.start}`).join(",")}`}
              positionId={position.id}
              announce={setAnnouncement}
              autoPropose={autoGenerate}
              confirmRecent={confirmRecent}
              onAutoProposeStarted={() => {
                setTab("resume");
                router.replace(`/jobs/${position.id}`);
              }}
              adjustSignal={adjustSignal}
              proposeSignal={proposeSignal}
              onFilled={setPanelFilled}
              onTailoring={(t) => {
                setTailoring(t);
                // The first time it is known: changes waiting for a yes open the Resume tab, unless the address or a choice named a part.
                if (!firstTailoring.current) return;
                firstTailoring.current = false;
                if (!tabChosen.current && t?.status === "proposed") setTab("resume");
              }}
            />
          </div>

          <div className="profile tab-panel" role="tabpanel" id="panel-reply" aria-labelledby="tab-reply" hidden={shownTab !== "reply"}>
            <JobReply positionId={position.id} announce={setAnnouncement} active={shownTab === "reply"} tailoredKey={resumeId} writeSignal={writeSignal} onLoaded={setHasReply} onFilled={setReplyFilled} onSendMode={setSendState} onTailor={() => act({ id: "tailor", label: "Tailor my resume" })} onSent={() => setStage((st) => (st === "saved" ? "applied" : st))} />
          </div>

          {!guest && (
            <div className="profile tab-panel" role="tabpanel" id="panel-people" aria-labelledby="tab-people" hidden={shownTab !== "people"}>
              {/* Looked for only when the part is on show. */}
              {shownTab === "people" && <JobRecruiters positionId={position.id} title={position.title} company={position.clientName} compact />}
            </div>
          )}

          <div className="profile tab-panel" role="tabpanel" id="panel-prep" aria-labelledby="tab-prep" hidden={shownTab !== "prep"}>
            <InterviewPrep positionId={position.id} title={position.title} announce={setAnnouncement} autoStart={startPrep} onPrep={setPrep} />
          </div>
          {showSimilarTab && (
            <div className="profile tab-panel" role="tabpanel" id="panel-similar" aria-labelledby="tab-similar" hidden={shownTab !== "similar"}>
              {shownTab === "similar" && <SimilarTabPanel state={similar.state} title={position.title} onRetry={similar.retry} />}
            </div>
          )}
        </div>
        {wide && <JobSide position={position} tailoring={tailoring} fromEmail={email ? cameFromEmail(email, relativeDay(email.receivedAt)) : null} onPeople={guest ? undefined : () => choose("people", true)} similar={similarOk ? <SimilarSideCard state={similar.state} title={position.title} limit={SIDE_FIRST} onRetry={similar.retry} /> : undefined} />}
      </div>

      <ConfirmDialog
        open={confirmDelete}
        title="Delete this position?"
        message={`“${position.title}” and its analysis will be deleted. This cannot be undone.`}
        confirmLabel="Delete position"
        danger
        busy={deleteBusy}
        error={deleteError}
        onConfirm={remove}
        onClose={() => setConfirmDelete(false)}
      />

      <div className="sr-only" role="status" aria-live="polite">
        {announcement}
      </div>
    </AppShell>
  );
}
