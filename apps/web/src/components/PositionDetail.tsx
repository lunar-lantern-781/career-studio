"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { ApiError, api, describeError } from "@/lib/api";
import { relativeDay } from "@/lib/format";
import { importanceLabel, isWebLink, matchLabel, methodLabel, splitRequirements, type ClientBrief, type JobAnalysis, type Position, type Requirement } from "@/lib/jobs";
import { AppShell } from "./AppShell";
import { JobNextSteps } from "./JobNextSteps";
import { JobRecruiters } from "./network/JobRecruiters";
import { useSession } from "./Session";
import { BackLink } from "./BackLink";
import { ConfirmDialog } from "./Dialog";
import { JobResume } from "./JobResume";
import { InterviewPrep } from "./InterviewPrep";
import { JobReply } from "./JobReply";
import { TailoringPanel } from "./TailoringPanel";
import { Says } from "./Says";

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

/** The parts of a job's page, one shown at a time so the page is not one long scroll. */
const TABS = [
  { id: "match", label: "Match" },
  { id: "tailor", label: "Tailor" },
  { id: "reply", label: "Reply" },
  { id: "recruiters", label: "Recruiters" },
  { id: "prepare", label: "Interview prep" },
  { id: "description", label: "Job description" },
] as const;
type TabId = (typeof TABS)[number]["id"];

/** One position: its description, and how it compares with the profile. */
export function PositionDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const params = useSearchParams();
  // Recruiters are kept in an account's own list: a free try has the job's other parts.
  const guest = useSession()?.guest === true;
  const tabs = guest ? TABS.filter((t) => t.id !== "recruiters") : TABS;
  const autoGenerate = params.get("generate") === "1";
  const resumeUploadFailed = useRef(params.get("resume") === "failed").current;
  // How "Tailor and download" on the new-job form ended, when it brought the person here.
  const quick = useRef(params.get("quick")).current;
  const confirmRecent = useRef(params.get("recent") === "1").current;
  // Arriving from "Prepare for the interview" on a listing: the preparation is made on arrival if there is none.
  const autoPrepare = useRef(params.get("prepare") === "1").current;
  // Arriving to tailor (from the new-job form) opens Tailor; otherwise Match, until it is known that changes
  // were already proposed, when Tailor is shown unless the person has chosen a tab themselves.
  const [tab, setTab] = useState<TabId>(autoGenerate || quick || resumeUploadFailed ? "tailor" : autoPrepare ? "prepare" : "match");
  const tabChosen = useRef(false);
  const tabRefs = useRef<Partial<Record<TabId, HTMLButtonElement | null>>>({});
  const choose = (next: TabId, focus = false) => {
    tabChosen.current = true;
    setTab(next);
    // Kept in the address, so a reload or the Back button returns to the same part.
    window.history.replaceState(null, "", `#${next}`);
    if (focus) tabRefs.current[next]?.focus();
  };
  useEffect(() => {
    const named = tabs.find((t) => `#${t.id}` === window.location.hash);
    if (named) {
      tabChosen.current = true;
      setTab(named.id);
    }
  }, []);
  const onTabKey = (e: KeyboardEvent) => {
    const at = tabs.findIndex((t) => t.id === tab);
    const to = e.key === "ArrowRight" ? at + 1 : e.key === "ArrowLeft" ? at - 1 : e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : null;
    if (to === null) return;
    e.preventDefault();
    choose(tabs[(to + tabs.length) % tabs.length]!.id, true);
  };
  const [load, setLoad] = useState<LoadState>({ kind: "loading" });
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
  const resultRef = useRef<HTMLHeadingElement>(null);
  const focusResult = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    setLoad({ kind: "loading" });
    api
      .getPosition(id, controller.signal)
      .then((r) => {
        setLoad({ kind: "ready", position: r.data });
        setAnalysis(r.data.analysis);
        setBrief(r.data.clientBrief);
      })
      .catch((e: unknown) => {
        if (controller.signal.aborted) return;
        setLoad(e instanceof ApiError && e.status === 404 ? { kind: "missing" } : { kind: "error", message: describeError(e) });
      });
    return () => controller.abort();
  }, [id, reloadToken]);

  useEffect(() => {
    if (focusResult.current && analysis) {
      focusResult.current = false;
      resultRef.current?.focus();
    }
  }, [analysis]);

  const analyze = async () => {
    if (run.kind === "running") return;
    choose("match"); // the result, or what went wrong, is shown there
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
    setAnnouncement("Researching the client…");
    try {
      const r = await api.researchClient(id, brief !== null);
      setBrief(r.data);
      setResearch({ kind: "idle" });
      setAnnouncement("Client research finished.");
      queueMicrotask(() => briefRef.current?.focus());
    } catch (e) {
      const message = describeError(e);
      setResearch({ kind: "error", message });
      setAnnouncement(`The client could not be researched. ${message}`);
    }
  };

  const remove = async () => {
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await api.deletePosition(id);
      router.push("/jobs");
    } catch (e) {
      setDeleteError(describeError(e));
      setDeleteBusy(false);
    }
  };

  if (load.kind !== "ready") {
    return (
      <AppShell>
        <BackLink href="/jobs" to="My jobs" />
        {load.kind === "loading" && (
          <div role="status" aria-busy="true" aria-label="Loading position">
            <div className="skeleton" />
          </div>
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

  return (
    <AppShell>
      <BackLink href="/jobs" to="My jobs" />
      <div className="page-head">
        <div>
          <h1>{position.title}</h1>
          <p className="muted">
            {position.clientName ? `${position.clientName} · ` : ""}Added {relativeDay(position.createdAt)}
          </p>
        </div>
        <div className="head-actions">
          <button type="button" className="btn btn-primary" onClick={analyze} disabled={run.kind === "running"} aria-busy={run.kind === "running"}>
            {run.kind === "running" ? "Analysing…" : analysis ? "Analyse again" : "Analyse against my profile"}
          </button>
          <button type="button" className="btn btn-danger" onClick={() => setConfirmDelete(true)}>
            Delete
          </button>
        </div>
      </div>

      <JobNextSteps position={position} announce={setAnnouncement} onReply={() => choose("reply", true)} onRecruiters={guest ? undefined : () => choose("recruiters", true)} />

      <div className="job-tabs" role="tablist" aria-label="Parts of this job" onKeyDown={onTabKey}>
        {tabs.map((t) => (
          <button
            key={t.id}
            ref={(el) => {
              tabRefs.current[t.id] = el;
            }}
            type="button"
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={`panel-${t.id}`}
            tabIndex={tab === t.id ? 0 : -1}
            onClick={() => choose(t.id)}
          >
            {t.label}
            {t.id === "match" && analysis && <span className="tab-note">{analysis.matchScore}%</span>}
          </button>
        ))}
      </div>

      {/* Every part stays on the page, hidden when not chosen, so nothing typed or ticked in one is lost by looking at another. */}
      <div className="profile tab-panel" role="tabpanel" id="panel-match" aria-labelledby="tab-match" hidden={tab !== "match"}>
        {run.kind === "error" && (
          <div className="notice error" role="alert">
            <div>
              <strong>The analysis could not be done.</strong>
              <p>{run.message}</p>
            </div>
            {run.needsProfile && (
              <div className="actions">
                <Link className="btn btn-sm" href="/profile">
                  Go to your profile
                </Link>
              </div>
            )}
          </div>
        )}

        {!analysis && run.kind !== "error" && (
          <div className="notice">
            <div>
              <strong>Not analysed yet</strong>
              <p className="muted">Choose “Analyse against my profile” to see which requirements your skills cover and which they do not.</p>
            </div>
          </div>
        )}

        {analysis && split && (
          <section className="card" aria-labelledby="analysis-heading">
            <h2 id="analysis-heading" ref={resultRef} tabIndex={-1}>
              How you match
            </h2>
            <div className="score-row">
              <div className="score" aria-label={`${analysis.matchScore} percent match`}>
                <span className="score-number">{analysis.matchScore}%</span>
                <span className="score-label">{matchLabel(analysis.matchScore, analysis.requirements.length)}</span>
              </div>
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
                      have and save: they are added to <Link href="/profile">your profile</Link> as skills and the match is worked out again.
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

      </div>

      <div className="profile tab-panel" role="tabpanel" id="panel-tailor" aria-labelledby="tab-tailor" hidden={tab !== "tailor"}>
        <JobResume
          position={position}
          announce={setAnnouncement}
          uploadFailed={resumeUploadFailed}
          onChange={(next) => setLoad({ kind: "ready", position: next })}
        />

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
          onAutoProposeStarted={() => router.replace(`/jobs/${position.id}`)}
          onLoaded={(has) => {
            if (has && !tabChosen.current) setTab("tailor");
          }}
        />
      </div>

      <div className="profile tab-panel" role="tabpanel" id="panel-reply" aria-labelledby="tab-reply" hidden={tab !== "reply"}>
        <JobReply positionId={position.id} announce={setAnnouncement} />
      </div>

      {!guest && (
        <div className="profile tab-panel" role="tabpanel" id="panel-recruiters" aria-labelledby="tab-recruiters" hidden={tab !== "recruiters"}>
          {/* Looked for only when the tab is opened. */}
          {tab === "recruiters" && <JobRecruiters positionId={position.id} title={position.title} company={position.clientName} />}
        </div>
      )}

      <div className="profile tab-panel" role="tabpanel" id="panel-prepare" aria-labelledby="tab-prepare" hidden={tab !== "prepare"}>
        <InterviewPrep positionId={position.id} title={position.title} announce={setAnnouncement} autoStart={autoPrepare} />
      </div>

      <div className="profile tab-panel" role="tabpanel" id="panel-description" aria-labelledby="tab-description" hidden={tab !== "description"}>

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
                  {brief.model ? ` (${brief.model})` : ""}. It can be wrong or about a different organisation with the same name: check
                  the sources. Analyse again to take it into account.
                </p>
              </>
            ) : (
              <p className="muted">
                Find out what this client does, so the analysis and later tailoring can take its business into account. Only the
                client name and job title are sent to OpenAI, which searches the web. Nothing about you is sent.
              </p>
            )}
            {research.kind === "error" && (
              <div className="notice error" role="alert">
                <div>
                  <strong>The client could not be researched.</strong>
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
