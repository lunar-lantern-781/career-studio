"use client";

import { AiRunsLeft } from "./AiRunsLeft";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ApiError, api, describeError } from "@/lib/api";
import { dayAndTime } from "@/lib/library";
import {
  JOB_RESUME_LIMITS,
  PAGE_CHOICES,
  POSITION_LIMITS,
  mapPositionErrors,
  POSITION_LABELS,
  pageChoiceLabel,
  stepState,
  tailorSteps,
  toCreateBody,
  validatePosition,
  type JobExperience,
  type PositionErrors,
  type PositionForm,
  type PositionSummary,
  type ResumeChoice,
  type Stage,
  type TailorMode,
  type TailorStep,
  stageOf,
  versionsLabel,
} from "@/lib/jobs";
import { StageSelect } from "./StageSelect";
import { Avatar, type AvatarTone } from "./Avatar";
import { checkResumeFile } from "@/lib/profile";
import { keptFor } from "@/lib/account";
import { takeHandoff } from "@/lib/jobSearch";
import { setTrailHash } from "@/lib/navTrail";
import { AppShell } from "./AppShell";
import { ConfirmDialog } from "./Dialog";
import { JobEmails } from "./JobEmails";
import { FindJobs } from "./FindJobs";
import { JobsAll } from "./JobsAll";
import { Tabs } from "./Tabs";
import { JobExperiences } from "./JobExperiences";
import { useSession } from "./Session";
import { Says } from "./Says";
import { FormErrorNotice } from "./FormErrorNotice";
import { fixTitle, NOTHING_TO_FIX, type FormIssue } from "@/lib/formErrors";

const AI_NOTE = "Analysis is done by the AI agent. The job description and your skills are sent to OpenAI; your name and your own current company are not. The job's company name is sent.";
const BASIC_NOTE = "Analysis uses basic reading on this computer: it compares the skills named in the description with your profile. Nothing is sent anywhere.";
const detailsOf = (s: LoadState) => (s.kind === "ready" ? new Map(s.items.map((p) => [p.id, p])) : undefined);
type LoadState = { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready"; items: PositionSummary[]; aiEnabled: boolean };

const EMPTY: PositionForm = { title: "", clientName: "", description: "", keywords: "", notes: "" };

const countWord = (n: number) => ["no", "one", "two", "three"][n] ?? String(n);

/** The pastel a job's tile takes from where it stands: sky for saved, peach in motion, mint for an offer, plain when closed. */
const STAGE_TONE: Record<Stage, AvatarTone> = { saved: "sky", applied: "peach", interviewing: "peach", offer: "mint", closed: "plain" };

/** Jobs: describe a position, and the app compares it with the profile and proposes a tailored resume for it. */
export function JobsList() {
  const router = useRouter();
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [reloadToken, setReloadToken] = useState(0);
  const [form, setForm] = useState<PositionForm>(EMPTY);
  const [errors, setErrors] = useState<PositionErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  // Goes up each time Save finds something to fix: the notice at the top of the form takes focus.
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [step, setStep] = useState("");
  // The steps of the run in progress and the one being done, shown in place of the form while it works.
  const [steps, setSteps] = useState<TailorStep[]>([]);
  const [current, setCurrent] = useState<TailorStep["id"] | null>(null);
  const progressRef = useRef<HTMLHeadingElement>(null);
  const [optionsOpen, setOptionsOpen] = useState(false);
  // Deleting a job from the history: which one, whether its resumes go too, and how it is going.
  const [removing, setRemoving] = useState<PositionSummary | null>(null);
  const [withResumes, setWithResumes] = useState(true);
  const [removeBusy, setRemoveBusy] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const [removed, setRemoved] = useState("");

  const confirmRemove = async () => {
    if (!removing || removeBusy) return;
    const resumes = withResumes ? (removing.resumeCount ?? 0) : 0;
    setRemoveBusy(true);
    setRemoveError(null);
    try {
      await api.deletePosition(removing.id, resumes > 0);
      setRemoved(`“${removing.title}” was deleted${resumes > 0 ? ` with ${resumes === 1 ? "its resume" : `its ${resumes} resumes`}` : ""}.`);
      setRemoving(null);
      setReloadToken((n) => n + 1);
    } catch (e) {
      setRemoveError(describeError(e));
    } finally {
      setRemoveBusy(false);
    }
  };
  const formRef = useRef<HTMLFormElement>(null);
  const [resumeChoice, setResumeChoice] = useState<ResumeChoice>("base");
  // A free try has no base resume: the resume is always uploaded, and it may make only a couple of jobs.
  const session = useSession();
  const guest = session?.guest === true;
  // An account that has never given a resume has nothing to tailor from: it is asked for one here, as a free
  // try is. Unknown (null) until the server has said; if it cannot say, the server still refuses to tailor
  // from nothing, so nothing is lost by offering the usual choice.
  const [hasBase, setHasBase] = useState<boolean | null>(null);
  const known = session !== null;
  useEffect(() => {
    if (!known || guest) return;
    const controller = new AbortController();
    api
      .resumeLinks(controller.signal)
      .then((r) => setHasBase(r.data.baseResumeId !== null))
      .catch(() => undefined);
    return () => controller.abort();
  }, [known, guest]);
  const noBase = !guest && hasBase === false;
  const mustUpload = guest || noBase;
  useEffect(() => {
    if (mustUpload) setResumeChoice("upload");
  }, [mustUpload]);
  const guestJobs = Math.max(1, session?.guestJobs ?? 1);
  const guestUsed = guest && !saving && state.kind === "ready" && state.items.length >= guestJobs;
  const [resumeFile, setResumeFile] = useState<File | null>(null);
  const [resumeError, setResumeError] = useState<string | null>(null);
  const [pageTarget, setPageTarget] = useState("");
  const [experiences, setExperiences] = useState<JobExperience[]>([]);
  // Off unless asked for: a web search is the most expensive AI step and the tailoring works without it.
  const [research, setResearch] = useState(false);
  // The person's say, before anything is written, that the job's skills may be shown in their most recent position.
  const [recentSkills, setRecentSkills] = useState(false);
  const [fromListing, setFromListing] = useState(false);
  // The posting a listing came with, kept with the job so its page can offer "Apply".
  const [posting, setPosting] = useState<{ applyUrl: string | null; source: string | null }>({ applyUrl: null, source: null });

  useEffect(() => {
    const controller = new AbortController();
    setState((s) => (s.kind === "ready" ? s : { kind: "loading" }));
    api
      .listPositions(controller.signal)
      .then((r) => setState({ kind: "ready", items: r.data.items, aiEnabled: r.data.aiEnabled }))
      .catch((e: unknown) => {
        if (!controller.signal.aborted) setState({ kind: "error", message: describeError(e) });
      });
    return () => controller.abort();
  }, [reloadToken]);

  // The page is the history of the person's jobs. The form for a new one opens in a panel beside it (over it on a
  // phone) and closes again in one step (✕, Esc, or "Back to history"), so the history is never more than a click
  // away. The address says when it is open (#tailor), so a link, a reload or Back opens it again.
  const [panel, setPanel] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const searchOpener = useRef<HTMLButtonElement>(null);
  // The sheet has two parts, side by side as tabs: paste a job to tailor a resume to, or search for openings.
  const [sheetTab, setSheetTab] = useState<"paste" | "search">("paste");
  const lastOpener = useRef<"paste" | "search">("paste");
  const panelHeading = useRef<HTMLHeadingElement>(null);
  // History and "From your email" (the job requirements found in the person's email, ADR 0039) are two tabs of this page; the address says which (#email).
  const [tab, setTab] = useState<"history" | "email">("history");
  const [newMail, setNewMail] = useState(0);
  const chooseTab = (next: "history" | "email") => {
    setTab(next);
    window.history.replaceState(null, "", next === "email" ? "#email" : panel ? "#tailor" : window.location.pathname);
    setTrailHash("/jobs", next === "email" ? "#email" : "");
  };
  useEffect(() => {
    const fromAddress = () => {
      if (window.location.hash !== "#email") return;
      setTab("email");
      setTrailHash("/jobs", "#email");
    };
    fromAddress();
    window.addEventListener("hashchange", fromAddress);
    return () => window.removeEventListener("hashchange", fromAddress);
  }, []);
  const openPanel = (focus = true, which: "paste" | "search" = "paste") => {
    setTab("history");
    setTrailHash("/jobs", "");
    setSheetTab(which);
    lastOpener.current = which;
    setPanel(true);
    window.history.replaceState(null, "", which === "search" ? "#search" : "#tailor");
    if (focus) queueMicrotask(() => (which === "search" ? sheetSearchHeading.current : panelHeading.current)?.focus());
  };
  const sheetSearchHeading = useRef<HTMLHeadingElement>(null);
  const closePanel = () => {
    // While a job is being worked on the panel shows the progress: it stays until that is done.
    if (saving) return;
    setPanel(false);
    window.history.replaceState(null, "", window.location.pathname);
    queueMicrotask(() => (lastOpener.current === "search" ? searchOpener.current : opener.current)?.focus());
  };
  // With nothing in the history yet, the form is what there is to do: it opens by itself.
  const empty = state.kind === "ready" && state.items.length === 0;
  useEffect(() => {
    if (empty) setPanel(true);
  }, [empty]);
  // A free try that has made its jobs has no form to show.
  useEffect(() => {
    if (guestUsed) setPanel(false);
  }, [guestUsed]);
  useEffect(() => {
    if (window.location.hash === "#tailor") setPanel(true);
    if (window.location.hash === "#search") {
      setSheetTab("search");
      lastOpener.current = "search";
      setPanel(true);
    }
    // Arriving from "Tailor my resume for this job" on Find jobs: the listing fills in the form.
    const listing = takeHandoff();
    if (listing) {
      setForm((f) => ({ ...f, title: listing.title, clientName: listing.clientName, description: listing.description }));
      setPosting({ applyUrl: listing.applyUrl ?? null, source: listing.source ?? null });
      setFromListing(true);
      setPanel(true);
    }
    // Arriving from "Tailor a resume" on the start page: go straight to the first field, once the panel is shown.
    if (window.location.hash === "#tailor") setTimeout(() => formRef.current?.querySelector<HTMLElement>("#position-title")?.focus(), 0);
  }, []);

  const set = (field: keyof PositionForm, value: string) => {
    setForm((f) => ({ ...f, [field]: value }));
    setErrors((e) => ({ ...e, [field]: undefined }));
  };

  const focusFirstError = () => setAttempt((n) => n + 1);
  // What is to fix, each with the box it is about; Options opens for the boxes inside it.
  const toFix: FormIssue[] = [
    ...(Object.keys(POSITION_LABELS) as (keyof PositionForm)[]).flatMap((k): FormIssue[] =>
      errors[k]
        ? [{ id: k === "clientName" ? "position-client" : `position-${k}`, label: POSITION_LABELS[k], message: errors[k]!, reveal: k === "keywords" || k === "notes" ? () => setOptionsOpen(true) : undefined }]
        : [],
    ),
    ...(resumeError ? [{ id: "position-resume", label: mustUpload ? "Your resume" : "Resume file", message: resumeError }] : []),
  ];

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    // Three ways to finish: create the file straight away, look at the changes first, or only save the job.
    const pressed = ((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value;
    const mode: TailorMode = pressed === "save" ? "save" : "review";
    const local = validatePosition(form);
    setErrors(local);
    setFormError(null);
    // With no resume of theirs here at all, one is needed to tailor, but a job can still be saved without it.
    const fileProblem =
      resumeChoice !== "upload" || (noBase && mode === "save" && !resumeFile)
        ? null
        : !resumeFile
          ? guest
            ? "Choose your resume file."
            : noBase
              ? "Upload your resume: one is needed to tailor it to this job."
              : "Choose the resume file to use for this job, or use your base resume."
          : checkResumeFile(resumeFile, JOB_RESUME_LIMITS);
    setResumeError(fileProblem);
    if (Object.keys(local).length > 0 || fileProblem) {
      // A field with a problem may be inside Options: open it so the field can be seen and focused.
      if (local.keywords || local.notes) setOptionsOpen(true);
      focusFirstError();
      return;
    }

    const aiEnabled = state.kind === "ready" && state.aiEnabled;
    const plan = tailorSteps({
      mode,
      upload: resumeChoice === "upload" && resumeFile !== null,
      experiences: experiences.length,
      research: aiEnabled && research && form.clientName.trim() !== "",
    });
    const at = (id: TailorStep["id"], message: string) => {
      setCurrent(id);
      setStep(message);
    };
    const has = (id: TailorStep["id"]) => plan.some((p) => p.id === id);
    setSteps(plan);
    setSaving(true);
    queueMicrotask(() => progressRef.current?.focus());

    let createdId: string;
    try {
      at("save", "Saving the job…");
      createdId = (await api.createPosition({ ...toCreateBody(form), pageTarget: pageTarget === "" ? null : Number(pageTarget), ...posting })).data.id;
    } catch (err) {
      setStep("");
      setCurrent(null);
      setSaving(false);
      if (err instanceof ApiError && err.status === 422) {
        const mapped = mapPositionErrors(err.errors);
        setErrors(mapped.errors);
        setFormError(mapped.other.join(" ") || (Object.keys(mapped.errors).length === 0 ? (Object.keys(err.errors).length > 0 ? NOTHING_TO_FIX : err.message) : null));
        if (mapped.errors.keywords || mapped.errors.notes) setOptionsOpen(true);
        focusFirstError();
      } else {
        setFormError(`Not saved. ${describeError(err)}`);
      }
      return;
    }

    // From here the job is saved. If a later step fails it is not lost: its page shows what is missing and
    // offers each step again, so the person is taken there rather than shown the same failure twice.
    const job = `/jobs/${createdId}`;
    if (has("resume") && resumeFile) {
      at("resume", "Reading the resume you uploaded… this can take up to a minute.");
      try {
        await api.uploadJobResume(createdId, resumeFile);
      } catch {
        router.push(`${job}?resume=failed`);
        return;
      }
    }

    // Positions added on this form go with the job before anything is proposed, so the first proposal includes them.
    if (has("experience")) {
      at("experience", "Adding your experience to the job…");
      try {
        await api.setExperiences(createdId, experiences);
      } catch {
        router.push(`${job}?experience=failed`);
        return;
      }
    }

    if (mode === "save") {
      router.push(job);
      return;
    }
    if (has("research")) {
      at("research", "Looking up what the company does…");
      await api.researchClient(createdId).catch(() => undefined);
    }
    at("analyze", "Comparing the job with your profile…");
    await api.analyzePosition(createdId).catch(() => undefined);

    at("propose", "Working out the changes to your resume… this can take a minute or two.");
    try {
      await api.proposeTailoring(createdId);
    } catch {
      // The job's page asks once more and explains what went wrong if it fails again.
      router.push(`${job}?generate=1`);
      return;
    }
    // Always to the review: a tailored resume is never made without the person seeing what it will say and
    // answering each new point. (It used to be possible in one click, which skipped exactly that.)
    setStep("Opening the changes for you to review…");
    router.push(recentSkills ? `${job}?recent=1` : job);
  };

  const field = (name: keyof PositionForm) => ({
    "aria-invalid": errors[name] ? (true as const) : undefined,
    "aria-describedby": errors[name]
      ? `position-${name}-error`
      : name === "description" || name === "keywords" || name === "notes"
        ? `position-${name}-hint`
        : undefined,
  });
  const error = (name: keyof PositionForm) =>
    errors[name] && (
      <span id={`position-${name}-error`} className="field-msg error">
        <span className="tag">Error:</span> {errors[name]}
      </span>
    );

  // A visitor who has made nothing yet and has the form open sees only the form (the empty list beside it is words and no help).
  const visitorFormOnly = guest && panel && state.kind === "ready" && state.items.length === 0;
  const resumeBlock = (
    <>
            {noBase && (
        <div className="notice" role="status">
          <div>
            <strong>Upload your resume to tailor it</strong>
            <p>
              You have not given a resume yet, so there is nothing to tailor from. Upload one below for this job. To use the same one for every job, add it once on
              your <Link href="/me/profile">Profile</Link>.
            </p>
          </div>
        </div>
      )}
      <fieldset className="choice-group" hidden={mustUpload}>
        <legend>Resume to tailor</legend>
        <label className="choice">
          <input type="radio" name="resume-choice" checked={resumeChoice === "base"} onChange={() => { setResumeChoice("base"); setResumeError(null); }} />
          <span>My base resume</span>
        </label>
        <label className="choice">
          <input type="radio" name="resume-choice" checked={resumeChoice === "upload"} onChange={() => setResumeChoice("upload")} />
          <span>A resume I upload for this job</span>
        </label>
      </fieldset>
      {resumeChoice === "upload" && (
        <div className="field">
          <label htmlFor="position-resume">{mustUpload ? "Your resume" : "Resume file"}</label>
          <input
            id="position-resume"
            type="file"
            accept={JOB_RESUME_LIMITS.accepted.join(",")}
            aria-invalid={resumeError ? true : undefined}
            aria-describedby={resumeError ? "position-resume-error" : "position-resume-hint"}
            onChange={(e) => {
              setResumeFile(e.target.files?.[0] ?? null);
              setResumeError(null);
            }}
          />
          {!resumeError && (
            <span id="position-resume-hint" className="hint">
              Word (.docx) or PDF, up to 5 MB. It is read by the AI reader, so its text is sent to OpenAI.{" "}
              {!mustUpload && "It is used for this job only; your base resume is not changed."}
            </span>
          )}
          {!resumeError && mustUpload && (
            <details className="why-word hint">
              <summary>Which file is best?</summary>
              <span>Word is best: a Word file keeps its own look in the Word download when every change can be placed in it, otherwise a clean, ATS-friendly layout is used.</span>
            </details>
          )}
          {resumeError && (
            <span id="position-resume-error" className="field-msg error">
              <span className="tag">Error:</span> {resumeError}
            </span>
          )}
        </div>
      )}
    </>
  );

  return (
    <AppShell>
      <div className={`page-head${panel ? " is-behind-sheet" : ""}`}>
        <div>
          <h1>My jobs</h1>
          <p className="muted">{guest
              ? "Paste a job and get your resume tailored to it."
              : "Jobs you are applying for. For new openings, use Search jobs."}</p>
        </div>
        <div className="head-actions">
          {!guestUsed && (
            <button ref={opener} type="button" className={tab === "email" || panel ? "btn" : "btn btn-primary"} aria-expanded={panel} aria-controls="jobs-panel" onClick={() => (panel ? closePanel() : openPanel())}>
              Tailor a resume
            </button>
          )}
          {!guest && (
            <>
            <button ref={searchOpener} type="button" className="btn" aria-expanded={panel && sheetTab === "search"} aria-controls="jobs-panel" onClick={() => (panel && sheetTab === "search" ? closePanel() : openPanel(true, "search"))} data-testid="open-search-sheet">
              Search jobs
            </button>
            <Link href="/prepare" className="btn">
              Prepare for an interview
            </Link>
            </>
          )}
        </div>
      </div>

      {!guest && (
        <div className="jobs-tabs-page" data-behind-sheet={panel ? "true" : undefined}>
        <Tabs
          label="My jobs"
          tabs={[
            { id: "history", label: "My jobs" },
            { id: "email", label: "From your email", note: newMail > 0 ? `${newMail} new` : undefined },
            // Search is its own page (Jobs > Search); choosing it goes there.
            { id: "search", label: "Search" },
          ]}
          value={tab}
          onChange={(id) => (id === "search" ? router.push("/jobs/search") : chooseTab(id as "history" | "email"))}
          tabPrefix="jobs-tab"
          panelPrefix="jobs-tabpanel"
        />
        </div>
      )}
      {!guest && <div role="tabpanel" id="jobs-tabpanel-search" aria-labelledby="jobs-tab-search" hidden />}
      {!guest && (
        <div className="tab-panel" role="tabpanel" id="jobs-tabpanel-email" aria-labelledby="jobs-tab-email" hidden={tab !== "email"}>
          <JobEmails onNewCount={setNewMail} />
        </div>
      )}
      <div className="jobs-tabpanel" role={guest ? undefined : "tabpanel"} id="jobs-tabpanel-history" aria-labelledby={guest ? undefined : "jobs-tab-history"} hidden={!guest && tab !== "history"}>
      <div className="jobs-layout" data-open={panel && !visitorFormOnly ? "true" : undefined}>
        <div className="profile jobs-history" hidden={visitorFormOnly}>
          {guestUsed && (
            <div className="guest-used">
              <div className="notice" role="status">
                <div>
                  <strong>You have made your free {guestJobs === 1 ? "resume" : "resumes"}</strong>
                  <p>
                    {guestJobs === 1 ? "It is" : "They are"} below, ready to open and download for {keptFor(session?.guestKeepHours)} from when you started; after that{" "}
                    {guestJobs === 1 ? "it is" : "they are"} deleted. Create an account to tailor more jobs and keep your resumes: it is free.
                  </p>
                </div>
              </div>
              <div className="reply-actions">
                <Link className="btn btn-primary" href="/signup">
                  Create an account
                </Link>
                <Link className="btn" href="/signin">
                  Sign in
                </Link>
              </div>
            </div>
          )}
        <section className="card" aria-labelledby="positions-heading">
          <h2 id="positions-heading">Jobs you have added</h2>
          {guest && state.kind === "loading" && (
            <div role="status" aria-busy="true" aria-label="Loading positions">
              <div className="skeleton" />
            </div>
          )}
          {guest && state.kind === "error" && (
            <div className="notice error" role="alert">
              <div>
                <strong>Your positions could not be loaded.</strong>
                <p>{state.message}</p>
              </div>
              <div className="actions">
                <button type="button" className="btn btn-sm" onClick={() => setReloadToken((n) => n + 1)}>
                  Try again
                </button>
              </div>
            </div>
          )}
          {guest && state.kind === "ready" && (
            <p className="hint">
              {state.aiEnabled
                ? "Analysis is done by the AI agent. The job description and your skills are sent to OpenAI; your name and your own current company are not. The job's company name is sent."
                : "Analysis uses basic reading on this computer: it compares the skills named in the description with your profile. Nothing is sent anywhere."}
            </p>
          )}
          {!guest && <JobsAll onSearch={() => openPanel(true, "search")} details={detailsOf(state)} note={state.kind === "ready" ? (state.aiEnabled ? AI_NOTE : BASIC_NOTE) : undefined} />}
          {guest && state.kind === "ready" && (
            <>
              {state.items.length === 0 ? (
                <div className="empty">
                  <h3>No positions yet</h3>
                  <p className="muted">Paste a job under Tailor a resume to see how it matches your skills and get a tailored resume.</p>
                  {!panel && (
                    <button type="button" className="btn" onClick={() => openPanel()}>
                      Tailor a resume
                    </button>
                  )}
                </div>
              ) : (
                <ul className="resume-list" aria-label="Your positions">
                  {state.items.map((p) => (
                    <li key={p.id} className="resume-row is-row">
                      <Avatar name={p.clientName ?? p.title} tone={STAGE_TONE[stageOf(p)]} />
                      <div className="info">
                        <Link className="name row-main" href={`/jobs/${p.id}`}>
                          {p.title}
                        </Link>
                        <div className="meta">
                          {p.clientName && <span>{p.clientName}</span>}
                          <span>Added {dayAndTime(p.createdAt)}</span>
                          <span>{versionsLabel(p, dayAndTime)}</span>
                        </div>
                      </div>
                      <div className="row-actions">
                        <StageSelect positionId={p.id} title={p.title} value={stageOf(p)} />
                        {p.analysis ? (
                          <span className="badge score-badge">{p.analysis.matchScore}% match</span>
                        ) : (
                          <span className="badge">Not analyzed</span>
                        )}
                        {!guest && (
                          <button
                            type="button"
                            className="btn btn-sm btn-danger"
                            onClick={() => {
                              setRemoveError(null);
                              setWithResumes(true);
                              setRemoving(p);
                            }}
                          >
                            Delete<span className="sr-only"> {p.title}</span>
                          </button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
          <p className="save-status" role="status">
            {removed}
          </p>
        </section>
      </div>

        <aside id="jobs-panel" className="profile jobs-panel" aria-labelledby="add-position-heading" hidden={!panel}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.stopPropagation();
              closePanel();
            }
          }}>
        {!guest && <div className="jobs-sheet-tabs">
          <Tabs
            label="Add a job"
            tabs={[
              { id: "paste", label: "Paste a job" },
              { id: "search", label: "Search" },
            ]}
            value={sheetTab}
            onChange={(id) => {
              setSheetTab(id as "paste" | "search");
              lastOpener.current = id as "paste" | "search";
              window.history.replaceState(null, "", id === "search" ? "#search" : "#tailor");
            }}
            tabPrefix="sheet-tab"
            panelPrefix="sheet-panel"
          />
        </div>}
        {sheetTab === "search" && panel && (
          <section className="card sheet-search" id="sheet-panel-search" role="tabpanel" aria-labelledby="sheet-tab-search">
            <div className="jobs-panel-head">
              <h2 ref={sheetSearchHeading} tabIndex={-1}>Search for jobs</h2>
              <button type="button" className="btn btn-sm jobs-panel-close" onClick={closePanel}>
                <span aria-hidden="true">✕</span> Back to jobs
              </button>
            </div>
            <FindJobs embedded />
          </section>
        )}
        <section className="card" id="sheet-panel-paste" role="tabpanel" aria-labelledby="sheet-tab-paste" hidden={sheetTab !== "paste"}>
          <div className="jobs-panel-head">
            <h2 id="add-position-heading" ref={panelHeading} tabIndex={-1}>Tailor a resume to a job</h2>
            <button type="button" className="btn btn-sm jobs-panel-close" onClick={closePanel} disabled={saving}>
              <span aria-hidden="true">✕</span> Back to history
            </button>
          </div>
          <p className="muted">
            {guest
              ? `${fromListing ? "" : "Paste the job and upload your resume. "}${guestJobs === 1 ? "This first one is free and needs" : `Your first ${countWord(guestJobs)} are free and need`} no account. Download ${guestJobs === 1 ? "it" : "each"} within ${keptFor(session?.guestKeepHours)}: then ${guestJobs === 1 ? "it is" : "they are"} deleted.`
              : "Paste the job and choose your resume. The fuller the job text, the closer the match. Your base resume is never changed."}
          </p>
          {fromListing && !saving && (
            <div className="notice success" role="status">
              <div>
                <strong>The job is filled in from the listing</strong>
                {!guest && <p>Check the title, company and description, then choose how to tailor your resume.</p>}
              </div>
            </div>
          )}
          {saving && (
            <div className="tailor-progress">
              <h3 ref={progressRef} tabIndex={-1}>
                Working on {form.title.trim() || "your job"}
              </h3>
              <p className="save-status" role="status">
                {step}
              </p>
              <div
                className="progress-track"
                role="progressbar"
                aria-label="Progress"
                aria-valuemin={0}
                aria-valuemax={steps.length}
                aria-valuenow={Math.max(steps.findIndex((s) => s.id === current), 0)}
                aria-valuetext={step}
              >
                <span style={{ width: `${((Math.max(steps.findIndex((s) => s.id === current), 0) + 0.5) / Math.max(steps.length, 1)) * 100}%` }} />
              </div>
              <ol className="progress-steps" aria-label="Steps">
                {steps.map((s) => {
                  const where = stepState(steps, current, s.id);
                  return (
                    <li key={s.id} className={where} aria-current={where === "current" ? "step" : undefined}>
                      <span className="mark" aria-hidden="true" />
                      <span>
                        {s.label}
                        <span className="sr-only">{where === "done" ? " (done)" : where === "current" ? " (in progress)" : " (to do)"}</span>
                      </span>
                    </li>
                  );
                })}
              </ol>
              <p className="hint">Keep this page open. If a step fails, the job is still saved and its page offers the step again.</p>
            </div>
          )}
          <form ref={formRef} className="stack" onSubmit={submit} noValidate hidden={saving || guestUsed}>
            {/* A visitor who came from a listing has the job filled in: the one thing left is the resume, so it comes first. */}
            {/* At the top of the form, where Save was pressed from and where a phone's first screen is. */}
            <FormErrorNotice title={fixTitle("This job is not saved yet.", toFix.length)} issues={toFix} attempt={attempt} testId="job-form-errors" />
            {guest && fromListing && resumeBlock}
            <div className="field-row two">
              <div className="field">
                <label htmlFor="position-title">Job title</label>
                <input
                  id="position-title"
                  className="input"
                  value={form.title}
                  maxLength={POSITION_LIMITS.maxTitle}
                  autoComplete="off"
                  onChange={(e) => set("title", e.target.value)}
                  {...field("title")}
                />
                {error("title")}
              </div>
              <div className="field">
                <label htmlFor="position-client">
                  Company <span className="optional">(optional)</span>
                </label>
                <input
                  id="position-client"
                  className="input"
                  value={form.clientName}
                  maxLength={POSITION_LIMITS.maxClient}
                  autoComplete="off"
                  onChange={(e) => set("clientName", e.target.value)}
                  {...field("clientName")}
                />
                {error("clientName")}
              </div>
            </div>
            <div className="field">
              <label htmlFor="position-description">Job description</label>
              <textarea
                id="position-description"
                className="textarea"
                rows={guest && fromListing ? 4 : 9}
                value={form.description}
                onChange={(e) => set("description", e.target.value)}
                {...field("description")}
              />
              {!errors.description && (
                <span id="position-description-hint" className="hint">
                  Paste the full text. {form.description.trim().length.toLocaleString("en-US")} of{" "}
                  {POSITION_LIMITS.maxDescription.toLocaleString("en-US")} characters.
                </span>
              )}
              {error("description")}
            </div>
            {!(guest && fromListing) && resumeBlock}
            <details className="options" open={optionsOpen} onToggle={(e) => setOptionsOpen(e.currentTarget.open)}>
              <summary>
                Options
                <span className="hint"> keywords, focus, company lookup, added experience, length</span>
              </summary>
              {/* Mounted when opened: a closed disclosure is not a field the person has to look at (or that a screen reader or the UX count should list). */}
              {optionsOpen && <div className="stack">
            <div className="field">
              <label htmlFor="position-keywords">
                Keywords the resume must cover <span className="optional">(optional)</span>
              </label>
              <input
                id="position-keywords"
                className="input"
                value={form.keywords}
                autoComplete="off"
                onChange={(e) => set("keywords", e.target.value)}
                {...field("keywords")}
              />
              {!errors.keywords && (
                <span id="position-keywords-hint" className="hint">
                  Separate with commas, for example: payments, PCI DSS, microservices. Up to {POSITION_LIMITS.maxKeywords}.
                </span>
              )}
              {error("keywords")}
            </div>
            <div className="field">
              <label htmlFor="position-notes">
                Anything else to focus on <span className="optional">(optional)</span>
              </label>
              <textarea
                id="position-notes"
                className="textarea"
                rows={2}
                value={form.notes}
                maxLength={POSITION_LIMITS.maxNotes}
                onChange={(e) => set("notes", e.target.value)}
                {...field("notes")}
              />
              {!errors.notes && (
                <span id="position-notes-hint" className="hint">
                  For example: lead with my cloud migration work. This guides the wording; it never adds experience you do not have.
                </span>
              )}
              {error("notes")}
            </div>
            <div className="option-row">
            <div className="field inline">
              <label htmlFor="position-pages">Resume length</label>
              <select id="position-pages" className="select" value={pageTarget} aria-describedby="position-pages-hint" onChange={(e) => setPageTarget(e.target.value)}>
                <option value="">Same as the resume</option>
                {PAGE_CHOICES.map((n) => (
                  <option key={n} value={n}>
                    {pageChoiceLabel(n)}
                  </option>
                ))}
              </select>
              <span id="position-pages-hint" className="hint">
                Kept to this many pages; the least relevant points are proposed for removal if it would run over.
              </span>
            </div>
            {state.kind === "ready" && state.aiEnabled && (
              <div className="field">
                <label className="choice">
                  <input type="checkbox" checked={research} onChange={(e) => setResearch(e.target.checked)} aria-describedby="position-research-hint" />
                  <span>Look up what the company does on the web</span>
                </label>
                <span id="position-research-hint" className="hint">
                  An AI web search, which costs more than the other steps. Only the company name and job title are sent.
                </span>
              </div>
            )}
            </div>
            <JobExperiences
              experiences={experiences}
              heading="Experience to add for this job"
              announce={setStep}
              save={async (next) => setExperiences(next)}
            />
              </div>}
            </details>
            {formError && (
              <div className="notice error" role="alert">
                <div>
                  <Says text={formError} />
                </div>
              </div>
            )}
            {state.kind === "ready" && state.aiEnabled && (
              <div className="field recent-option">
                <label className="choice">
                  <input type="checkbox" checked={recentSkills} onChange={(e) => setRecentSkills(e.target.checked)} aria-describedby="position-recent-hint" />
                  <span>Show this job&apos;s skills in my two most recent positions</span>
                </label>
                <span id="position-recent-hint" className="hint">
                  Adds up to three points to each of your two latest positions for skills the job asks for that you have but that position does not
                  mention, and takes out the same number of points there that have nothing to do with this job. Tick this only if you used those
                  skills there: the resume will say you did. Left unticked, those points are suggested for you to review
                  and are not added on their own.
                </span>
              </div>
            )}
            <p id="tailor-how" className="hint">
              {guest ? (
                <>
                  <strong>Tailor my resume</strong> shows you every change before the file is made.
                </>
              ) : (
                <>
                  <strong>Tailor my resume</strong> works out the changes for this job and shows them to you. Rewording is ticked for you. Anything
                  that would say something new about you waits for your yes or no, and the file is made once you have answered.
                </>
              )}
            </p>
            {!guest && <AiRunsLeft />}
            <div className="form-end tailor-actions">
              <button type="submit" name="intent" value="save" className="btn btn-quiet" disabled={saving}>
                Save only
              </button>
              <button type="submit" name="intent" value="review" className="btn btn-primary" disabled={saving} aria-describedby="tailor-how">
                Tailor my resume
              </button>
            </div>
            {/* Announces what the experience form inside Options did. While the job is worked on, the progress above speaks instead. */}
            <span className="sr-only" role="status">
              {saving ? "" : step}
            </span>
          </form>
        </section>
      </aside>
      </div>
      </div>

      <ConfirmDialog
        open={removing !== null}
        title="Delete this job?"
        danger
        busy={removeBusy}
        error={removeError}
        confirmLabel={withResumes && (removing?.resumeCount ?? 0) > 0 ? "Delete job and resumes" : "Delete job"}
        message={
          <div className="stack">
            <p>
              “{removing?.title}”, its analysis and its proposed changes will be deleted from this computer. This cannot be undone.
            </p>
            {(removing?.resumeCount ?? 0) > 0 ? (
              <label className="choice">
                <input type="checkbox" checked={withResumes} disabled={removeBusy} onChange={(e) => setWithResumes(e.target.checked)} />
                <span>
                  Also delete the {removing?.resumeCount === 1 ? "resume" : `${removing?.resumeCount} resumes`} made for this job
                </span>
              </label>
            ) : (
              <p className="hint">No resumes were made for this job.</p>
            )}
            <p className="hint">Your base resume is never deleted here.</p>
          </div>
        }
        onConfirm={confirmRemove}
        onClose={() => setRemoving(null)}
      />
    </AppShell>
  );
}
