"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { api, describeError } from "@/lib/api";
import {
  KIND_LABELS,
  applyImport,
  checkResumeFile,
  defaultChoice,
  planImport,
  type ImportChoice,
  type ImportOptions,
  type ImportPlan,
  type PersonField,
  type ProfileDraft,
  type ResumeImport,
} from "@/lib/profile";

const FALLBACK_OPTIONS: ImportOptions = { aiEnabled: false, maxBytes: 5 * 1024 * 1024, accepted: [".docx", ".pdf"] };

type State =
  | { kind: "idle" }
  | { kind: "reading" }
  | { kind: "error"; message: string }
  | { kind: "review"; result: ResumeImport; plan: ImportPlan; fileName: string }
  | { kind: "applied"; fieldsSet: number; skillsAdded: number };

interface Props {
  draft: ProfileDraft;
  /** Receives the draft with the chosen values merged in. Nothing is saved until the profile is saved. */
  onApply: (next: ProfileDraft) => void;
  announce: (message: string) => void;
}

/** Upload a resume, see what was read from it, and choose what goes into the profile form. */
export function ResumeImportCard({ draft, onApply, announce }: Props) {
  const id = useId();
  const [options, setOptions] = useState<ImportOptions | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [state, setState] = useState<State>({ kind: "idle" });
  const [choice, setChoice] = useState<ImportChoice>({ fields: [], skills: [] });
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
    setState({ kind: "reading" });
    announce("Reading your resume…");
    const controller = new AbortController();
    request.current = controller;
    try {
      const r = await api.readResume(file, controller.signal);
      const plan = planImport(draft, r.data);
      setChoice(defaultChoice(plan));
      setState({ kind: "review", result: r.data, plan, fileName: file.name });
      announce("Resume read. Choose what to add to your profile.");
    } catch (err) {
      if (controller.signal.aborted) return;
      const message = describeError(err);
      setState({ kind: "error", message });
      announce(`The resume could not be read. ${message}`);
    }
  };

  const reset = (message?: string) => {
    setState({ kind: "idle" });
    setFile(null);
    if (inputRef.current) inputRef.current.value = "";
    if (message) announce(message);
    inputRef.current?.focus();
  };

  const apply = () => {
    if (state.kind !== "review") return;
    // Plan against the form as it is now, in case it was edited while the review was open.
    const plan = planImport(draft, state.result);
    const result = applyImport(draft, plan, choice, () => crypto.randomUUID());
    onApply(result.draft);
    setState({ kind: "applied", fieldsSet: result.fieldsSet, skillsAdded: result.skillsAdded });
    setFile(null);
    if (inputRef.current) inputRef.current.value = "";
    announce(`Added ${result.fieldsSet} ${result.fieldsSet === 1 ? "detail" : "details"} and ${result.skillsAdded} ${result.skillsAdded === 1 ? "skill" : "skills"} to the form. Not saved yet.`);
  };

  const toggleField = (field: PersonField, on: boolean) =>
    setChoice((c) => ({ ...c, fields: on ? [...c.fields, field] : c.fields.filter((f) => f !== field) }));
  const toggleSkill = (name: string, on: boolean) =>
    setChoice((c) => ({ ...c, skills: on ? [...c.skills, name] : c.skills.filter((s) => s !== name) }));

  const review = state.kind === "review" ? state : null;
  const nothingChosen = choice.fields.length === 0 && choice.skills.length === 0;
  const overRoom = review ? choice.skills.length > review.plan.room : false;

  return (
    <section className="card" aria-labelledby={`${id}-heading`}>
      <h2 id={`${id}-heading`}>Start from your resume</h2>
      <p className="hint">
        Upload your current resume and Career Studio will read your name, current position, client and skills from it. You
        choose what to keep before anything is added.
      </p>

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
              ? "The text of your resume is sent to OpenAI to be read. The file is not stored."
              : "Your resume is read by Career Studio itself and is not sent anywhere or stored."}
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
              {state.skillsAdded === 1 ? "skill" : "skills"} to the form below.
            </strong>
            <p>Check them, set levels and top strengths, then choose Save profile. Nothing is saved yet.</p>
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

          <div className="import-actions end">
            <button type="button" className="btn" onClick={() => reset("Resume results discarded.")}>
              Discard
            </button>
            <button type="button" className="btn btn-primary" disabled={nothingChosen || overRoom} onClick={apply}>
              Add to profile
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
