"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ApiError, api, describeError } from "@/lib/api";
import type { Template } from "@/lib/types";
import { Dialog } from "./Dialog";

const DEFAULT_NAME = "Untitled resume";
const DEFAULT_TEMPLATE = "compact-ats";

const TEMPLATE_BLURB: Record<string, string> = {
  "compact-ats": "9 pt, tight margins. Fits more on two pages.",
  "classic-ats": "11 pt, roomier spacing. Easier to read.",
};

/** Screen B — create a resume, then go straight to the editor. */
export function CreateResumeDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const [name, setName] = useState(DEFAULT_NAME);
  const [targetRole, setTargetRole] = useState("");
  const [templateKey, setTemplateKey] = useState(DEFAULT_TEMPLATE);
  const [templates, setTemplates] = useState<Template[] | null>(null);
  const [templatesError, setTemplatesError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  // One key per dialog session: a double click (or a retry after a lost response) cannot create two resumes.
  const idempotencyKey = useRef("");
  const submittingRef = useRef(false);
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    idempotencyKey.current = crypto.randomUUID();
    submittingRef.current = false;
    setName(DEFAULT_NAME);
    setTargetRole("");
    setTemplateKey(DEFAULT_TEMPLATE);
    setNameError(null);
    setFormError(null);
    setSubmitting(false);
    queueMicrotask(() => nameRef.current?.select());

    const controller = new AbortController();
    setTemplatesError(null);
    api
      .listTemplates(controller.signal)
      .then((r) => setTemplates(r.data.items))
      .catch((e: unknown) => {
        if (!controller.signal.aborted) setTemplatesError(describeError(e));
      });
    return () => controller.abort();
  }, [open]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;

    const trimmed = name.trim();
    if (!trimmed) {
      setNameError("Enter a name for this resume.");
      nameRef.current?.focus();
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    setNameError(null);
    setFormError(null);
    try {
      const { data } = await api.createResume(
        { name: trimmed, targetRole: targetRole.trim() || null, templateKey },
        idempotencyKey.current,
      );
      router.push(`/resumes/${data.id}/edit`);
    } catch (err) {
      if (err instanceof ApiError && err.errors.name?.[0]) {
        setNameError(err.errors.name[0]);
        nameRef.current?.focus();
      } else {
        setFormError(describeError(err));
      }
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const options = templates ?? [];

  return (
    <Dialog open={open} title="Create resume" onClose={onClose} dismissible={!submitting}>
      <form onSubmit={submit} noValidate>
        <div className="dialog-body">
          <div className="field">
            <label htmlFor="new-name">Resume name</label>
            <input
              id="new-name"
              ref={nameRef}
              className="input"
              value={name}
              maxLength={200}
              onChange={(e) => setName(e.target.value)}
              aria-invalid={nameError ? true : undefined}
              aria-describedby={nameError ? "new-name-error" : "new-name-hint"}
              autoComplete="off"
            />
            {nameError ? (
              <p id="new-name-error" className="field-msg error">
                <span className="tag">Error:</span> {nameError}
              </p>
            ) : (
              <p id="new-name-hint" className="hint">
                Only you see this name. For example, “Senior Software Engineer”.
              </p>
            )}
          </div>

          <div className="field">
            <label htmlFor="new-role">
              Target role <span className="optional">(optional)</span>
            </label>
            <input
              id="new-role"
              className="input"
              value={targetRole}
              maxLength={200}
              onChange={(e) => setTargetRole(e.target.value)}
              autoComplete="off"
            />
          </div>

          <fieldset className="plain">
            <legend>Start from</legend>
            <div className="radio-cards">
              <label className="radio-card">
                <input type="radio" name="start" defaultChecked />
                <span>
                  <strong>Blank resume</strong>
                  <span className="hint">Standard sections, ready to fill in.</span>
                </span>
              </label>
              <label className="radio-card">
                <input type="radio" name="start" disabled />
                <span>
                  <strong>Existing resume</strong>
                  <span className="hint">Import arrives in version 1.1.</span>
                </span>
              </label>
            </div>
          </fieldset>

          <fieldset className="plain">
            <legend>Template</legend>
            {templatesError ? (
              <p className="notice warning" role="status">
                Templates could not be loaded ({templatesError}) The default template will be used; you can change it later
                in Design.
              </p>
            ) : templates === null ? (
              <p className="hint">Loading templates…</p>
            ) : (
              <div className="radio-cards">
                {options.map((t) => (
                  <label className="radio-card" key={t.key}>
                    <input
                      type="radio"
                      name="template"
                      value={t.key}
                      checked={templateKey === t.key}
                      onChange={() => setTemplateKey(t.key)}
                    />
                    <span>
                      <strong>{t.name}</strong>
                      <span className="hint">{TEMPLATE_BLURB[t.key] ?? `${t.defaults.bodyPt} pt body text.`}</span>
                    </span>
                  </label>
                ))}
              </div>
            )}
          </fieldset>

          {formError && (
            <p className="notice error" role="alert">
              {formError}
            </p>
          )}
        </div>
        <div className="dialog-foot">
          <button type="button" className="btn" onClick={onClose} disabled={submitting}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? "Creating…" : "Create & edit"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
