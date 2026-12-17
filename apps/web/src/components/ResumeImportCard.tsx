"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { ApiError, api, describeError } from "@/lib/api";
import { useSession } from "./Session";
import {
  KIND_LABELS,
  applyImport,
  checkResumeFile,
  defaultChoice,
  planImport,
  type ApplyImport,
  type ImportChoice,
  type ImportOptions,
  type ImportPlan,
  type PersonField,
  type BaseResume,
  type ProfileDraft,
  type ResumeImport,
} from "@/lib/profile";
import { resumeStats, statsLabel } from "@/lib/resumeView";
import { fileKindOf } from "@/lib/download";
import { PreviewToggle } from "./DocumentPreview";
import { RecordsReview } from "./profile/FillFromResume";
import { applyCount, buildApply, defaultChecked, reviewRows, type ReviewBase } from "@/lib/profileRecords";

const FALLBACK_OPTIONS: ImportOptions = { aiEnabled: false, maxBytes: 5 * 1024 * 1024, accepted: [".docx", ".pdf"] };

type State =
  | { kind: "idle" }
  | { kind: "reading" }
  | { kind: "error"; message: string }
  | { kind: "review"; result: ResumeImport; plan: ImportPlan; fileName: string }
  | { kind: "applied"; fieldsSet: number; skillsAdded: number; baseSaved: boolean; records: number };

interface Props {
  draft: ProfileDraft;
  /** Merges the chosen details and skills into the form as it is when this is called. Nothing is saved until the profile is saved. */
  onApply: (merge: (draft: ProfileDraft) => ProfileDraft) => void;
  /** The profile as it is now, to mark which found items are new or changed and show what would change. */
  profile?: ReviewBase;
  /** Adds the ticked jobs, projects, education, certifications and links in one save. Throws when it cannot. */
  onApplyRecords: (body: ApplyImport) => Promise<void>;
  announce: (message: string) => void;
  /** Called once the uploaded resume has been saved as the base resume, with the profile's new ETag. */
  onBaseResume: (baseResume: BaseResume, etag: string | null) => void;
  /** Inside the "Fill from a resume" card: no card or heading of its own. */
  bare?: boolean;
  /** Shows the file form. When false only a waiting resume, a review or a result is shown (the card offers "or upload another resume"). */
  showUpload?: boolean;
}

/** Upload a resume, see what was read from it, and choose what goes into the profile form. */
export function ResumeImportCard({ draft, onApply, profile, onApplyRecords, announce, onBaseResume, bare = false, showUpload = true }: Props) {
  const id = useId();
  const [options, setOptions] = useState<ImportOptions | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [state, setState] = useState<State>({ kind: "idle" });
  const [choice, setChoice] = useState<ImportChoice>({ fields: [], skills: [] });
  const [saveBase, setSaveBase] = useState(false);
  const [recordChecked, setRecordChecked] = useState<Set<string>>(new Set());
  const [applying, setApplying] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const reviewRef = useRef<HTMLHeadingElement>(null);
  const request = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    api
      .importOptions(controller.signal)
      .then((r) => setOptions(r.data))
      .catch(() => {
        // The upload itself will report any real problem; until then assume the stricter wording below.
        if (!controller.signal.aborted) setOptions(null);
      });
    return () => {
      controller.abort();
      request.current?.abort();
    };
  }, []);

  // Once the results are on screen, move keyboard focus to them (they appear below the button just pressed).
  const reviewing = state.kind === "review";
  useEffect(() => {
    if (reviewing) reviewRef.current?.focus();
  }, [reviewing]);

  const limits = options ?? FALLBACK_OPTIONS;

  // The resume uploaded when the account was started waits here until it is read or declined.
  const waiting = useSession()?.signupResume ?? null;
  const [waitingGone, setWaitingGone] = useState(false);
  const fromWaiting = useRef(false);
  const [waitingError, setWaitingError] = useState<string | null>(null);
  const readWaiting = async () => {
    if (!waiting || state.kind === "reading") return;
    setWaitingError(null);
    try {
      const kept = await api.getSignupResume(waiting);
      setFile(kept);
      await readFile(kept);
      fromWaiting.current = true;
    } catch (e) {
      setWaitingError(describeError(e));
    }
  };
  const declineWaiting = async () => {
    setWaitingError(null);
    try {
      await api.discardSignupResume();
      setWaitingGone(true);
      announce("The resume you uploaded when signing up was deleted.");
    } catch (e) {
      setWaitingError(describeError(e));
    }
  };

  const readFile = async (chosen: File) => {
    setState({ kind: "reading" });
    announce("Reading your resume…");
    const controller = new AbortController();
    request.current = controller;
    try {
      const r = await api.readResume(chosen, controller.signal);
      const plan = planImport(draft, r.data);
      setChoice(defaultChoice(plan));
      setRecordChecked(r.data.records ? defaultChecked(reviewRows(r.data.records, profile)) : new Set());
      setSaveBase(r.data.resume !== null);
      setApplyError(null);
      setState({ kind: "review", result: r.data, plan, fileName: chosen.name });
      announce("Resume read. Choose what to add to your profile.");
    } catch (err) {
      if (controller.signal.aborted) return;
      const message = describeError(err);
      setState({ kind: "error", message });
      announce(`The resume could not be read. ${message}`);
    }
  };

  const read = async (e: FormEvent) => {
    e.preventDefault();
    if (state.kind === "reading") return;
    if (!file) {
      setFileError("Choose your resume file first.");
      inputRef.current?.focus();
      return;
    }
    const problem = checkResumeFile(file, limits);
    if (problem) {
      setFileError(problem);
      inputRef.current?.focus();
      return;
    }

    setFileError(null);
    await readFile(file);
  };

  const reset = (message?: string) => {
    setState({ kind: "idle" });
    setFile(null);
    if (inputRef.current) inputRef.current.value = "";
    if (message) announce(message);
    inputRef.current?.focus();
  };

  const apply = async () => {
    if (state.kind !== "review" || applying) return;
    setApplyError(null);

    // The jobs, projects, education and links go in first, in one save with the profile's current ETag. If that fails, nothing has
    // been changed and the review stays open with its ticks.
    const records = state.result.records;
    const recordBody = records ? buildApply(records, recordChecked, "resume", profile) : null;
    const recordCount = recordBody ? applyCount(recordBody) : 0;
    if (recordBody && recordCount > 0) {
      setApplying(true);
      try {
        await onApplyRecords(recordBody);
      } catch (err) {
        const stale = err instanceof ApiError && (err.status === 412 || err.status === 428);
        const message = stale
          ? "Your profile was changed somewhere else. Nothing was added. Reload the page and read the resume again."
          : `Nothing was added. ${describeError(err)}`;
        setApplyError(message);
        announce(message);
        setApplying(false);
        return;
      }
      setApplying(false);
    }

    // The base resume is saved next: if that fails the records are already in and the review stays open.
    let baseSaved = false;
    let formatKept: boolean | null = null; // whether the uploaded file itself was kept with the base resume
    if (saveBase && state.result.resume) {
      setApplying(true);
      try {
        const r = await api.setBaseResume(state.result.resume);
        if (r.data.baseResume) onBaseResume(r.data.baseResume, r.etag);
        baseSaved = true;
        // A Word upload is kept with the base resume so tailored copies keep its formatting. If that fails the
        // base resume is still saved; the file can be attached again from the profile.
        if (r.data.baseResume && file) {
          try {
            await api.attachSourceFile(r.data.baseResume.id, file);
            formatKept = true;
          } catch {
            formatKept = false;
          }
        }
      } catch (err) {
        const message = describeError(err);
        setApplyError(`The base resume could not be saved. ${message}`);
        announce(`The base resume could not be saved. ${message}`);
        setApplying(false);
        return;
      }
      setApplying(false);
    }

    // Plan against the form as it is now, in case it was edited while the review was open.
    const result = applyImport(draft, planImport(draft, state.result), choice, () => crypto.randomUUID());
    const shown = state.result;
    onApply((current) => applyImport(current, planImport(current, shown), choice, () => crypto.randomUUID()).draft);
    setState({ kind: "applied", fieldsSet: result.fieldsSet, skillsAdded: result.skillsAdded, baseSaved, records: recordCount });
    setFile(null);
    if (inputRef.current) inputRef.current.value = "";
    // The waiting copy has done its job once its contents are in the profile form.
    if (fromWaiting.current) {
      fromWaiting.current = false;
      setWaitingGone(true);
      api.discardSignupResume().catch(() => {});
    }
    announce(
      `${baseSaved ? `Base resume saved${formatKept === true ? ", with your file kept" : formatKept === false ? ", but your file could not be kept; attach it from your profile" : ""}. ` : ""}Added ${result.fieldsSet} ${result.fieldsSet === 1 ? "detail" : "details"} and ${result.skillsAdded} ${result.skillsAdded === 1 ? "skill" : "skills"} to the form${recordCount > 0 ? `, and ${recordCount} ${recordCount === 1 ? "record" : "records"} to your profile` : ""}. The form is not saved yet.`,
    );
  };

  const toggleField = (field: PersonField, on: boolean) =>
    setChoice((c) => ({ ...c, fields: on ? [...c.fields, field] : c.fields.filter((f) => f !== field) }));
  const toggleSkill = (name: string, on: boolean) =>
    setChoice((c) => ({ ...c, skills: on ? [...c.skills, name] : c.skills.filter((s) => s !== name) }));

  const review = state.kind === "review" ? state : null;
  const baseStats = review?.result.resume ? resumeStats(review.result.resume) : null;
  const recordsChosen = review?.result.records ? applyCount(buildApply(review.result.records, recordChecked, "resume", profile)) : 0;
  const nothingChosen = choice.fields.length === 0 && choice.skills.length === 0 && recordsChosen === 0 && !(saveBase && baseStats);
  const overRoom = review ? choice.skills.length > review.plan.room : false;

  const Wrap = bare ? "div" : "section";
  return (
    <Wrap className={bare ? "prof-upload" : "card"} {...(bare ? {} : { "aria-labelledby": `${id}-heading` })}>
      {!bare && (
        <>
          <h2 id={`${id}-heading`}>Start from your resume</h2>
          <p className="hint">Upload a resume and choose what goes into your profile.</p>
        </>
      )}

      {waiting && !waitingGone && (
        <div className="notice" role="region" aria-label="The resume you uploaded when signing up">
          <div>
            <strong>Your resume is waiting: {waiting}</strong>
            <p>You uploaded it when you created your account. Read it now to fill in your profile, or delete it.</p>
            {waitingError && (
              <p className="field-msg error" role="alert">
                <span className="tag">Error:</span> {waitingError}
              </p>
            )}
          </div>
          <div className="actions">
            <button type="button" className="btn btn-primary btn-sm" onClick={readWaiting} disabled={state.kind === "reading"}>
              Read my resume
            </button>
            <button type="button" className="btn btn-sm" onClick={declineWaiting} disabled={state.kind === "reading"}>
              Delete it
            </button>
          </div>
        </div>
      )}

      {(showUpload || state.kind === "reading") && (
      <form className="upload" onSubmit={read} noValidate>
        <div className="field grow">
          <label htmlFor={`${id}-file`}>Resume file</label>
          <input
            id={`${id}-file`}
            ref={inputRef}
            className="input"
            type="file"
            accept={limits.accepted.join(",")}
            aria-invalid={fileError ? true : undefined}
            aria-describedby={`${id}-file-hint${fileError ? ` ${id}-file-error` : ""}`}
            disabled={state.kind === "reading"}
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              setFileError(null);
              if (state.kind === "error" || state.kind === "applied") setState({ kind: "idle" });
            }}
          />
          <span id={`${id}-file-hint`} className="hint">
            Word (.docx) or PDF, up to {Math.floor(limits.maxBytes / (1024 * 1024))} MB.{" "}
            {limits.aiEnabled
              ? "The text of your resume is sent to OpenAI to be read. The file is kept only if you save it as your base resume."
              : "Read here; not sent anywhere or stored."}
          </span>
          {fileError && (
            <span id={`${id}-file-error`} className="field-msg error">
              <span className="tag">Error:</span> {fileError}
            </span>
          )}
        </div>
        <button type="submit" className="btn" disabled={state.kind === "reading"} aria-busy={state.kind === "reading"}>
          {state.kind === "reading" ? "Reading…" : "Read resume"}
        </button>
      </form>
      )}

      {state.kind === "reading" && limits.aiEnabled && (
        <p className="hint">
          The AI reader copies out your whole work history, so this takes a while: about half a minute per page, and up to a few minutes
          for a long resume. Keep this page open.
        </p>
      )}

      {state.kind === "error" && (
        <div className="notice error" role="alert">
          <div>
            <strong>The resume could not be read.</strong>
            <p>{state.message}</p>
          </div>
        </div>
      )}

      {state.kind === "applied" && (
        <div className="notice success">
          <div>
            <strong>
              Added {state.fieldsSet} {state.fieldsSet === 1 ? "detail" : "details"} and {state.skillsAdded}{" "}
              {state.skillsAdded === 1 ? "skill" : "skills"} to your profile{state.records > 0 && `, and ${state.records} ${state.records === 1 ? "record" : "records"} (jobs, projects, education, links)`}.
            </strong>
            <p>
              {state.baseSaved && "Your base resume is saved. "}Check the details under About you and the skills under Skills, set levels and
              top strengths, then choose Save profile. The details and skills are not saved yet; the jobs, projects, education and links already are.
            </p>
          </div>
        </div>
      )}

      {review && (
        <div className="import-review" role="group" aria-labelledby={`${id}-review`}>
          <h3 id={`${id}-review`} ref={reviewRef} tabIndex={-1}>
            Found in {review.fileName}
          </h3>
          <p className="hint">
            {review.result.method === "ai" ? "Read with AI." : "Read with basic reading, which can miss things."} Untick
            anything that is wrong. You can still edit everything afterwards.
          </p>
          {file && fileKindOf(file.name) && (
            <div className="preview-row">
              <PreviewToggle load={async () => file} kind={fileKindOf(file.name)!} label={`Preview of ${review.fileName}`} buttonLabel="Preview this file" />
              <span className="hint">Check it is the right resume. If it is not, discard this and upload another.</span>
            </div>
          )}

          {review.result.warnings.length > 0 && (
            <div className="notice warning">
              <div>
                {review.result.warnings.map((w) => (
                  <p key={w}>{w}</p>
                ))}
              </div>
            </div>
          )}

          <fieldset className="plain">
            <legend>Base resume</legend>
            {baseStats ? (
              <>
                <label className="check">
                  <input type="checkbox" checked={saveBase} onChange={(e) => setSaveBase(e.target.checked)} />
                  <span>
                    Save this resume as my base resume <span className="muted">({statsLabel(baseStats)})</span>
                  </span>
                </label>
                <p className="hint">
                  Your work history is copied word for word. Tailored resumes are made as copies of it; the base itself is never
                  changed. This is saved straight away when you choose Add to profile.{" "}
                  {file?.name.toLowerCase().endsWith(".docx")
                    ? "Your Word file is kept too, so the Word download of a tailored copy keeps its formatting when every change can be placed in it."
                    : "Your PDF is kept too, so you can look at it later, but a PDF cannot be edited: tailored copies will use the standard layout. Upload the Word version to keep your own formatting."}
                </p>
              </>
            ) : (
              <p className="muted">
                {review.result.method === "basic"
                  ? "Basic reading cannot read your work history, so there is no base resume to save. That needs the AI reader."
                  : "No work history was found, so there is no base resume to save."}
              </p>
            )}
          </fieldset>

          <fieldset className="plain">
            <legend>Details</legend>
            <ul className="import-list">
              {review.plan.fields.map((f) => (
                <li key={f.field}>
                  {f.state === "missing" ? (
                    <span className="muted">
                      {f.label}: not found
                    </span>
                  ) : f.state === "same" ? (
                    <span>
                      {f.label}: <strong>{f.found}</strong> <span className="muted">(already in your profile)</span>
                    </span>
                  ) : (
                    <label className="check">
                      <input
                        type="checkbox"
                        checked={choice.fields.includes(f.field)}
                        onChange={(e) => toggleField(f.field, e.target.checked)}
                      />
                      <span>
                        {f.label}: <strong>{f.found}</strong>
                        {f.state === "replaces" && <span className="muted"> (replaces “{f.current}”)</span>}
                      </span>
                    </label>
                  )}
                </li>
              ))}
            </ul>
          </fieldset>

          {review.result.records && (
            <fieldset className="plain">
              <legend>Jobs, projects, education and links ({recordsChosen} ticked)</legend>
              <RecordsReview records={review.result.records} profile={profile} checked={recordChecked} onChecked={setRecordChecked} notes={review.result.records.notes} />
            </fieldset>
          )}

          <fieldset className="plain">
            <legend>
              Skills ({choice.skills.length} of {review.plan.newSkills.length} selected)
            </legend>
            {review.plan.newSkills.length === 0 ? (
              <p className="muted">No new skills were found.</p>
            ) : (
              <>
                <div className="import-actions">
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setChoice((c) => ({ ...c, skills: review.plan.newSkills.slice(0, review.plan.room).map((s) => s.name) }))}
                  >
                    Select all
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => setChoice((c) => ({ ...c, skills: [] }))}>
                    Select none
                  </button>
                </div>
                <ul className="import-skills">
                  {review.plan.newSkills.map((s) => (
                    <li key={s.name}>
                      <label className="check">
                        <input
                          type="checkbox"
                          checked={choice.skills.includes(s.name)}
                          onChange={(e) => toggleSkill(s.name, e.target.checked)}
                        />
                        <span>
                          {s.name}
                          {s.kind !== "technology" && <span className="muted"> ({KIND_LABELS[s.kind].toLowerCase()})</span>}
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {review.plan.knownSkills.length > 0 && (
              <p className="hint">Already in your profile: {review.plan.knownSkills.join(", ")}.</p>
            )}
            {overRoom && (
              <p className="field-msg error" role="alert">
                <span className="tag">Error:</span> Your profile has room for {review.plan.room} more{" "}
                {review.plan.room === 1 ? "skill" : "skills"}. Untick some.
              </p>
            )}
          </fieldset>

          {applyError && (
            <div className="notice error" role="alert">
              <div>{applyError}</div>
            </div>
          )}
          <div className="import-actions end">
            <button type="button" className="btn" disabled={applying} onClick={() => reset("Resume results discarded.")}>
              Discard
            </button>
            <button type="button" className="btn btn-primary" disabled={nothingChosen || overRoom || applying} aria-busy={applying} onClick={apply}>
              {applying ? "Saving…" : "Add to profile"}
            </button>
          </div>
        </div>
      )}
    </Wrap>
  );
}
