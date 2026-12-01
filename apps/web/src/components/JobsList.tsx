"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ApiError, api, describeError } from "@/lib/api";
import { relativeDay } from "@/lib/format";
import { POSITION_LIMITS, mapPositionErrors, toCreateBody, validatePosition, type PositionErrors, type PositionForm, type PositionSummary } from "@/lib/jobs";
import { AppShell } from "./AppShell";

type LoadState = { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready"; items: PositionSummary[]; aiEnabled: boolean };

const EMPTY: PositionForm = { title: "", clientName: "", description: "", keywords: "", notes: "" };

/** Jobs: describe a position, and the app compares it with the profile and proposes a tailored resume for it. */
export function JobsList() {
  const router = useRouter();
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [reloadToken, setReloadToken] = useState(0);
  const [form, setForm] = useState<PositionForm>(EMPTY);
  const [errors, setErrors] = useState<PositionErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [step, setStep] = useState("");
  const formRef = useRef<HTMLFormElement>(null);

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

  const set = (field: keyof PositionForm, value: string) => {
    setForm((f) => ({ ...f, [field]: value }));
    setErrors((e) => ({ ...e, [field]: undefined }));
  };

  const focusFirstError = () => queueMicrotask(() => formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    // "Save only" is the other submit button; the main one also prepares the tailored resume.
    const saveOnly = ((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value === "save";
    const local = validatePosition(form);
    setErrors(local);
    setFormError(null);
    if (Object.keys(local).length > 0) {
      focusFirstError();
      return;
    }

    setSaving(true);
    let createdId: string;
    try {
      setStep("Saving the position…");
      createdId = (await api.createPosition(toCreateBody(form))).data.id;
    } catch (err) {
      setStep("");
      if (err instanceof ApiError && err.status === 422) {
        const mapped = mapPositionErrors(err.errors);
        setErrors(mapped.errors);
        setFormError(mapped.other.join(" ") || (Object.keys(mapped.errors).length === 0 ? err.message : null));
        focusFirstError();
      } else {
        setFormError(`Not saved. ${describeError(err)}`);
      }
      setSaving(false);
      return;
    }

    if (saveOnly) {
      router.push(`/jobs/${createdId}`);
      return;
    }
    // The position is saved. If a later step fails it is not lost: the position page shows what is missing
    // and offers each step again, so failures here are not reported twice.
    const aiEnabled = state.kind === "ready" && state.aiEnabled;
    if (aiEnabled && form.clientName.trim()) {
      setStep("Looking up what the client does…");
      await api.researchClient(createdId).catch(() => undefined);
    }
    setStep("Comparing the job with your profile…");
    await api.analyzePosition(createdId).catch(() => undefined);
    setStep("Opening the position to propose changes to your resume…");
    router.push(`/jobs/${createdId}?generate=1`);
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

  return (
    <AppShell>
      <div className="page-head">
        <div>
          <h1>Jobs</h1>
          <p className="muted">Describe a job and get a copy of your base resume tailored to it.</p>
        </div>
      </div>

      <div className="profile">
        <section className="card" aria-labelledby="add-position-heading">
          <h2 id="add-position-heading">Tailor a resume to a job</h2>
          <p className="muted">
            The more exactly you describe the job, the closer the resume can match it. Every proposed change is shown to you before
            anything is created.
          </p>
          <form ref={formRef} className="stack" onSubmit={submit} noValidate>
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
                  Client <span className="optional">(optional)</span>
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
                rows={9}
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
                  Separate with commas, for example: payments, PCI DSS, microservices. Use the exact words a recruiter told you matter.
                  Up to {POSITION_LIMITS.maxKeywords}.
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
                rows={3}
                value={form.notes}
                maxLength={POSITION_LIMITS.maxNotes}
                onChange={(e) => set("notes", e.target.value)}
                {...field("notes")}
              />
              {!errors.notes && (
                <span id="position-notes-hint" className="hint">
                  For example: lead with my cloud migration work; the team is small, so show ownership. These guide the wording but never
                  add experience you do not have.
                </span>
              )}
              {error("notes")}
            </div>
            {formError && (
              <div className="notice error" role="alert">
                <div>{formError}</div>
              </div>
            )}
            <div className="form-end">
              <span className="save-status" role="status">
                {step}
              </span>
              <button type="submit" name="intent" value="save" className="btn" disabled={saving}>
                Save only
              </button>
              <button type="submit" name="intent" value="generate" className="btn btn-primary" disabled={saving} aria-busy={saving}>
                {saving ? "Working…" : "Generate tailored resume"}
              </button>
            </div>
          </form>
        </section>

        <section className="card" aria-labelledby="positions-heading">
          <h2 id="positions-heading">Your positions</h2>
          {state.kind === "loading" && (
            <div aria-busy="true" aria-label="Loading positions">
              <div className="skeleton" />
            </div>
          )}
          {state.kind === "error" && (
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
          {state.kind === "ready" && (
            <>
              <p className="hint">
                {state.aiEnabled
                  ? "Analysis is done by the AI agent. The job description and your skills are sent to OpenAI; your name and client are not."
                  : "Analysis uses basic reading on this computer: it compares the skills named in the description with your profile. Nothing is sent anywhere."}
              </p>
              {state.items.length === 0 ? (
                <div className="empty">
                  <h3>No positions yet</h3>
                  <p className="muted">Describe one above to see how it matches your skills and get a tailored resume.</p>
                </div>
              ) : (
                <ul className="resume-list" aria-label="Your positions">
                  {state.items.map((p) => (
                    <li key={p.id} className="resume-row">
                      <div className="info">
                        <Link className="name" href={`/jobs/${p.id}`}>
                          {p.title}
                        </Link>
                        <div className="meta">
                          {p.clientName && <span>{p.clientName}</span>}
                          <span>Added {relativeDay(p.createdAt)}</span>
                        </div>
                      </div>
                      {p.analysis ? (
                        <span className="badge score-badge">{p.analysis.matchScore}% match</span>
                      ) : (
                        <span className="badge">Not analysed</span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </section>
      </div>
    </AppShell>
  );
}
