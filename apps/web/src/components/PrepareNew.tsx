"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { ApiError, api, describeError } from "@/lib/api";
import { NOTHING_TO_FIX } from "@/lib/formErrors";
import { POSITION_LIMITS, mapPositionErrors, toCreateBody, validatePosition, type PositionErrors, type PositionForm } from "@/lib/jobs";

export const EMPTY_PREPARE: PositionForm = { title: "", clientName: "", description: "", keywords: "", notes: "" };

/**
 * Interview preparation for a job that is not in the list yet: paste its description, and the job is saved and
 * its preparation is started on its own page. No resume is needed for this, unlike tailoring. What was typed
 * is held by the page, so looking at another tab and coming back does not lose it.
 */
export function PrepareNew({ form, onForm }: { form: PositionForm; onForm: (next: PositionForm) => void }) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [errors, setErrors] = useState<PositionErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const set = (field: keyof PositionForm, value: string) => {
    onForm({ ...form, [field]: value });
    setErrors((e) => ({ ...e, [field]: undefined }));
  };
  const focusFirstError = () => queueMicrotask(() => formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const local = validatePosition(form);
    setErrors(local);
    setFormError(null);
    if (Object.keys(local).length > 0) {
      focusFirstError();
      return;
    }
    setBusy(true);
    try {
      const id = (await api.createPosition({ ...toCreateBody(form), pageTarget: null })).data.id;
      // The job's own page starts the preparation and keeps it, so it is there again from History.
      router.push(`/jobs/${id}?prepare=1#prepare`);
    } catch (err) {
      setBusy(false);
      if (err instanceof ApiError && err.status === 422) {
        const mapped = mapPositionErrors(err.errors);
        setErrors(mapped.errors);
        setFormError(mapped.other.join(" ") || (Object.keys(mapped.errors).length === 0 ? (Object.keys(err.errors).length > 0 ? NOTHING_TO_FIX : err.message) : null));
        focusFirstError();
      } else {
        setFormError(`Not saved. ${describeError(err)}`);
      }
    }
  };

  const field = (name: "title" | "clientName" | "description") => ({
    "aria-invalid": errors[name] ? (true as const) : undefined,
    "aria-describedby": errors[name] ? `prep-new-${name}-error` : name === "description" ? "prep-new-description-hint" : undefined,
  });
  const error = (name: "title" | "clientName" | "description") =>
    errors[name] && (
      <span id={`prep-new-${name}-error`} className="field-msg error">
        <span className="tag">Error:</span> {errors[name]}
      </span>
    );

  return (
    <section className="card" aria-labelledby="prep-new-heading">
      <h2 id="prep-new-heading">Prepare for an interview</h2>
      <p className="muted">
        Paste any job description. You get what the role expects, what to study, and the questions you are likely to be asked, with answers on
        request. The job is saved under History, so the preparation is there when you come back. No resume is needed for this.
      </p>
      {formError && (
        <div className="notice error" role="alert">
          <div>
            <strong>The job could not be saved.</strong>
            <p>{formError}</p>
          </div>
        </div>
      )}
      <form ref={formRef} className="stack" onSubmit={submit} noValidate>
        <div className="field-row two">
          <div className="field">
            <label htmlFor="prep-new-title">Job title</label>
            <input id="prep-new-title" className="input" value={form.title} maxLength={POSITION_LIMITS.maxTitle} autoComplete="off" onChange={(e) => set("title", e.target.value)} {...field("title")} />
            {error("title")}
          </div>
          <div className="field">
            <label htmlFor="prep-new-client">
              Company <span className="optional">(optional)</span>
            </label>
            <input id="prep-new-client" className="input" value={form.clientName} maxLength={POSITION_LIMITS.maxClient} autoComplete="off" onChange={(e) => set("clientName", e.target.value)} {...field("clientName")} />
            {error("clientName")}
          </div>
        </div>
        <div className="field">
          <label htmlFor="prep-new-description">Job description</label>
          <textarea id="prep-new-description" className="textarea" rows={9} value={form.description} onChange={(e) => set("description", e.target.value)} {...field("description")} />
          {!errors.description && (
            <span id="prep-new-description-hint" className="hint">
              Paste the full text. {form.description.trim().length.toLocaleString("en-US")} of {POSITION_LIMITS.maxDescription.toLocaleString("en-US")} characters.
            </span>
          )}
          {error("description")}
        </div>
        <div className="form-end">
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? "Saving the job…" : "Prepare me"}
          </button>
        </div>
        <span className="sr-only" role="status">
          {busy ? "Saving the job, then opening its interview preparation." : ""}
        </span>
      </form>
    </section>
  );
}
