"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { hasAccount } from "@/lib/account";
import { ACCOUNT_LIMITS, emailProblem, locationProblem, nameProblem, safeNext, type Session } from "@/lib/account";
import { ApiError, api, describeError } from "@/lib/api";
import { checkResumeFile } from "@/lib/profile";
import { AuthForm } from "./AuthForm";
import { AppShell } from "./AppShell";
import { useSession } from "./Session";
import { AuthPanel, SentTick, WithIcon } from "./AuthPanel";
import { useAuthSent } from "./AuthFrame";

const RESUME = { maxBytes: 5 * 1024 * 1024, accepted: [".docx", ".pdf"] };
type Field = "firstName" | "lastName" | "email" | "location" | "resume";
type Errors = Partial<Record<Field, string>>;
const ORDER: Field[] = ["firstName", "lastName", "email", "location", "resume"];

/**
 * Creating an account. Where email can be sent, the person gives their name and email address (and, if they
 * like, a location and their resume), and finishes from a link sent to that address, where they choose a
 * password. Where it cannot, they choose the password here.
 */
export function SignUp() {
  // The answer the page already has (asked once for the whole app) is used at once, so that opening this screen from another one shows the form
  // in the same moment, and the card can slide in; the answer is asked again below for the redirect and in case it has changed.
  const known = useSession();
  const [session, setSession] = useState<Session | null | undefined>(known && !hasAccount(known) ? known : undefined);

  useEffect(() => {
    const controller = new AbortController();
    api
      .getSession(controller.signal)
      .then((r) => {
        if (hasAccount(r.data)) window.location.replace(safeNext(new URLSearchParams(window.location.search).get("next")));
        else setSession(r.data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setSession(null);
      });
    return () => controller.abort();
  }, []);

  if (session === undefined)
    return (
      <AppShell>
      <div className="auth-page">
        <AuthPanel>
          <p className="hint is-loading">Loading…</p>
        </AuthPanel>
      </div>
    </AppShell>
    );
  return session?.signupByEmail && session.registrationOpen ? <SignUpByEmail /> : <AuthForm kind="signup" />;
}

function SignUpByEmail() {
  const [values, setValues] = useState({ firstName: "", lastName: "", email: "", location: "" });
  const [resume, setResume] = useState<File | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [resent, setResent] = useState("");
  const refs = useRef<Partial<Record<Field, HTMLInputElement | null>>>({});
  const doneRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (sentTo) doneRef.current?.focus();
  }, [sentTo]);
  // The link is sent: the sun rises.
  useAuthSent(sentTo !== null);

  const problemOf = (name: Field): string | null =>
    name === "firstName"
      ? nameProblem(values.firstName, "first name")
      : name === "lastName"
        ? nameProblem(values.lastName, "last name")
        : name === "email"
          ? emailProblem(values.email)
          : name === "location"
            ? locationProblem(values.location)
            : resume
              ? checkResumeFile(resume, RESUME)
              : null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setProblem(null);
    const found: Errors = {};
    for (const name of ORDER) {
      const p = problemOf(name);
      if (p) found[name] = p;
    }
    setErrors(found);
    const first = ORDER.find((name) => found[name]);
    if (first) return refs.current[first]?.focus();

    setBusy(true);
    try {
      await api.signUp({ firstName: values.firstName.trim(), lastName: values.lastName.trim(), email: values.email.trim(), location: values.location.trim(), resume });
      setSentTo(values.email.trim());
    } catch (e) {
      if (e instanceof ApiError && e.status === 422) {
        const fromServer: Errors = {};
        for (const name of ORDER) if (e.errors[name]?.[0]) fromServer[name] = e.errors[name][0];
        setErrors(fromServer);
        const bad = ORDER.find((name) => fromServer[name]);
        if (bad) refs.current[bad]?.focus();
        else setProblem(e.message);
      } else if (e instanceof ApiError && e.status === 413) {
        setErrors({ resume: "That file is too large. The limit is 5 MB." });
        refs.current.resume?.focus();
      } else setProblem(e instanceof ApiError && e.code === "rate_limited" ? "Too many tries. Wait a minute and try again." : describeError(e));
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    if (!sentTo) return;
    setResent("");
    try {
      await api.resendSignup(sentTo);
      setResent("Sent again, unless one went out in the last minute. Check your inbox and your spam folder.");
    } catch (e) {
      setResent(describeError(e));
    }
  };

  const text = (name: Exclude<Field, "resume">, label: string, options: { optional?: boolean; type?: string; autoComplete: string; maxLength: number; hint?: string }) => (
    <div className="field">
      <label htmlFor={`signup-${name}`}>
        {label} {options.optional && <span className="optional">(optional)</span>}
      </label>
      <WithIcon icon={name === "email" ? "mail" : undefined}>
      <input
        ref={(el) => {
          refs.current[name] = el;
        }}
        id={`signup-${name}`}
        className="input"
        type={options.type ?? "text"}
        inputMode={name === "email" ? "email" : undefined}
        autoComplete={options.autoComplete}
        autoCapitalize={name === "email" ? "none" : undefined}
        spellCheck={false}
        maxLength={options.maxLength}
        value={values[name]}
        aria-required={options.optional ? undefined : true}
        aria-invalid={errors[name] ? true : undefined}
        aria-describedby={errors[name] ? `signup-${name}-error` : options.hint ? `signup-${name}-hint` : undefined}
        onChange={(e) => {
          setValues((v) => ({ ...v, [name]: e.target.value }));
          setErrors((er) => (er[name] ? { ...er, [name]: undefined } : er));
        }}
        onBlur={() => values[name] && setErrors((er) => ({ ...er, [name]: problemOf(name) ?? undefined }))}
      />
      </WithIcon>
      {options.hint && !errors[name] && (
        <span id={`signup-${name}-hint`} className="hint">
          {options.hint}
        </span>
      )}
      {errors[name] && (
        <span id={`signup-${name}-error`} className="field-msg error">
          <span className="tag">Error:</span> {errors[name]}
        </span>
      )}
    </div>
  );

  if (sentTo)
    return (
      <AppShell>
      <div className="auth-page">
        <AuthPanel>
          <h1 ref={doneRef} tabIndex={-1}>
            Check your email
          </h1>
          <div className="auth-done">
            <SentTick />
            <p>
              We sent a link to <strong>{sentTo}</strong>. Open it to choose a password and finish creating your account.
            </p>
          </div>
          <p className="muted">
            The link works for 3 days. Until you open it no account is made; if you never do, what you entered{resume ? " and your resume are" : " is"} deleted.
          </p>
          <div className="reply-actions">
            <button type="button" className="btn" onClick={resend}>
              Send the link again
            </button>
            <button type="button" className="btn" onClick={() => setSentTo(null)}>
              Change my details
            </button>
          </div>
          <p className="save-status" role="status">
            {resent}
          </p>
        </AuthPanel>
      </div>
    </AppShell>
    );

  return (
    <AppShell>
      <div className="auth-page">
      <AuthPanel className="signup-card">
        <h1 tabIndex={-1}>Create your account</h1>
        <p className="muted">
          Tell us who you are and we will email you a link. Your account is made, and these details saved, only when you open that link and choose a
          password.
        </p>
        <form className="stack" onSubmit={submit} noValidate>
          {problem && (
            <div className="notice error" role="alert">
              <div>
                <strong>The account could not be started.</strong>
                <p>{problem}</p>
              </div>
            </div>
          )}
          <div className="signup-names">
            {text("firstName", "First name", { autoComplete: "given-name", maxLength: ACCOUNT_LIMITS.name })}
            {text("lastName", "Last name", { autoComplete: "family-name", maxLength: ACCOUNT_LIMITS.name })}
          </div>
          {text("email", "Email address", { type: "email", autoComplete: "email", maxLength: ACCOUNT_LIMITS.email, hint: "The link to finish your account is sent here." })}
          {text("location", "Location", { optional: true, autoComplete: "address-level2", maxLength: ACCOUNT_LIMITS.location, hint: "For example: Chicago, IL. Used when a recruiter asks where you are." })}
          <div className="field">
            <label htmlFor="signup-resume">
              Your resume <span className="optional">(optional)</span>
            </label>
            <input
              ref={(el) => {
                refs.current.resume = el;
              }}
              id="signup-resume"
              className="input"
              type="file"
              accept={RESUME.accepted.join(",")}
              aria-invalid={errors.resume ? true : undefined}
              aria-describedby={`signup-resume-hint${errors.resume ? " signup-resume-error" : ""}`}
              onChange={(e) => {
                const file = e.target.files?.[0] ?? null;
                setResume(file);
                setErrors((er) => ({ ...er, resume: (file && checkResumeFile(file, RESUME)) ?? undefined }));
              }}
            />
            <span id="signup-resume-hint" className="hint">
              A Word document (.docx) or a PDF, up to 5 MB. After you sign in it is read into your profile, and you choose what to keep.
            </span>
            {errors.resume && (
              <span id="signup-resume-error" className="field-msg error">
                <span className="tag">Error:</span> {errors.resume}
              </span>
            )}
          </div>
          <button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy}>
            {busy ? "Sending…" : "Email me the link"}
          </button>
        </form>
        <p className="auth-switch">
          Already have an account?{" "}
          <Link href="/signin" transitionTypes={["auth-back"]}>
            Sign in
          </Link>
        </p>
      </AuthPanel>
    </div>
    </AppShell>
  );
}
