"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ApiError, api, describeError } from "@/lib/api";
import { REPLY_LIMITS, toDetailsBody } from "@/lib/reply";

const EMPTY = { workAuthorization: "", availability: "", location: "" };
type Details = typeof EMPTY;

const FIELDS: {
  key: keyof Details;
  label: string;
  placeholder: string;
  hint?: string;
}[] = [
  {
    key: "workAuthorization",
    label: "Work authorization",
    placeholder: "For example: US citizen",
    hint: "Stated in every reply to a recruiter.",
  },
  {
    key: "availability",
    label: "Availability or notice",
    placeholder: "For example: two weeks' notice",
  },
  {
    key: "location",
    label: "Location and relocation",
    placeholder: "For example: Chicago; open to remote",
  },
];

/**
 * The person's standing answers for recruiters, on their profile: work authorization, availability and location.
 * They are the same ones the Reply tab of a job shows, kept in one place, and saved on their own so that they do
 * not wait on the rest of the profile.
 */
export function RecruiterDetails() {
  const [details, setDetails] = useState<Details>(EMPTY);
  const [saved, setSaved] = useState<Details>(EMPTY);
  const [state, setState] = useState<"loading" | "ready" | "saving">("loading");
  const [problem, setProblem] = useState<string | null>(null);
  const [said, setSaid] = useState("");
  // Shown as labels, like the rest of a saved profile, until the person chooses to change them.
  const [editing, setEditing] = useState(false);
  const firstRef = useRef<HTMLInputElement>(null);
  const editRef = useRef<HTMLButtonElement>(null);
  const moveFocus = useRef<"form" | "button" | null>(null);
  useEffect(() => {
    if (moveFocus.current === "form") firstRef.current?.focus();
    if (moveFocus.current === "button") editRef.current?.focus();
    moveFocus.current = null;
  }, [editing]);

  useEffect(() => {
    const controller = new AbortController();
    api
      .getReplyDetails(controller.signal)
      .then((r) => {
        const d = {
          workAuthorization: r.data.workAuthorization ?? "",
          availability: r.data.availability ?? "",
          location: r.data.location ?? "",
        };
        setDetails(d);
        setSaved(d);
        setState("ready");
      })
      .catch((e: unknown) => {
        if (controller.signal.aborted) return;
        setProblem(describeError(e));
        setState("ready");
      });
    return () => controller.abort();
  }, []);

  const changed = FIELDS.some(
    ({ key }) => details[key].trim() !== saved[key].trim(),
  );

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setState("saving");
    setProblem(null);
    setSaid("");
    try {
      const r = await api.saveReplyDetails(toDetailsBody(details));
      const d = {
        workAuthorization: r.data.workAuthorization ?? "",
        availability: r.data.availability ?? "",
        location: r.data.location ?? "",
      };
      setDetails(d);
      setSaved(d);
      setSaid("Details for recruiters saved.");
      moveFocus.current = "button";
      setEditing(false);
    } catch (err) {
      const message =
        err instanceof ApiError && err.status === 422
          ? (Object.values(err.errors).flat()[0] ?? err.message)
          : describeError(err);
      setProblem(message);
      firstRef.current?.focus();
    } finally {
      setState("ready");
    }
  };

  return (
    <section className="card" aria-labelledby="recruiter-details-heading">
      <h2 id="recruiter-details-heading">Details for recruiters</h2>
      <p className="hint">
        Used when a reply to a recruiter is written for you. Your work
        authorization is stated in every reply; the others when the recruiter
        asks. Anything left empty is never made up.
      </p>
      {!editing && (
        <>
          <dl className="facts">
            {FIELDS.map(({ key, label }) => (
              <div key={key}>
                <dt>{label}</dt>
                <dd>
                  {saved[key].trim() || <span className="muted">Not set</span>}
                </dd>
              </div>
            ))}
          </dl>
          {problem && (
            <div className="notice error" role="alert">
              <div>
                <strong>These details could not be loaded.</strong>
                <p>{problem}</p>
              </div>
            </div>
          )}
          <div className="recruiter-details-actions">
            <button
              ref={editRef}
              type="button"
              className="btn"
              disabled={state === "loading"}
              onClick={() => {
                setProblem(null);
                setSaid("");
                moveFocus.current = "form";
                setEditing(true);
              }}
            >
              Edit details
            </button>
            <span role="status" className="hint">
              {said}
            </span>
          </div>
        </>
      )}
      {editing && (
        <form onSubmit={save} noValidate className="recruiter-details">
          <div className="reply-details-grid">
            {FIELDS.map(({ key, label, placeholder, hint }, index) => (
              <div className="field" key={key}>
                <label htmlFor={`recruiter-${key}`}>
                  {label} <span className="optional">(optional)</span>
                </label>
                <input
                  ref={index === 0 ? firstRef : undefined}
                  id={`recruiter-${key}`}
                  className="input"
                  maxLength={REPLY_LIMITS.detail}
                  placeholder={placeholder}
                  autoComplete="off"
                  disabled={state === "loading"}
                  value={details[key]}
                  onChange={(e) => {
                    setDetails((d) => ({ ...d, [key]: e.target.value }));
                    setSaid("");
                  }}
                  aria-describedby={hint ? `recruiter-${key}-hint` : undefined}
                />
                {hint && (
                  <span id={`recruiter-${key}-hint`} className="hint">
                    {hint}
                  </span>
                )}
              </div>
            ))}
          </div>
          {problem && (
            <div className="notice error" role="alert">
              <div>
                <strong>These details could not be saved.</strong>
                <p>{problem}</p>
              </div>
            </div>
          )}
          <div className="recruiter-details-actions">
            <button
              type="submit"
              className="btn btn-primary"
              disabled={state !== "ready" || !changed}
              aria-busy={state === "saving"}
            >
              {state === "saving" ? "Saving…" : "Save details"}
            </button>
            <button
              type="button"
              className="btn"
              disabled={state === "saving"}
              onClick={() => {
                setDetails(saved);
                setProblem(null);
                moveFocus.current = "button";
                setEditing(false);
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
