"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { hasAccount } from "@/lib/account";
import { ACCOUNT_LIMITS, SESSION_ENDED, confirmProblem, emailProblem, newPasswordProblem, passwordChecks, safeNext } from "@/lib/account";
import { ApiError, api, describeError } from "@/lib/api";
import { AppShell } from "./AppShell";
import { AuthPanel, WithIcon, shakeOnce } from "./AuthPanel";

type Kind = "signin" | "signup";
const nextFromAddress = () => safeNext(new URLSearchParams(window.location.search).get("next"));

/** Sign in, or create an account. Both ask for an email address and a password and then open the app. */
export function AuthForm({ kind }: { kind: Kind }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [again, setAgain] = useState("");
  const [errors, setErrors] = useState<{ email?: string; password?: string; again?: string }>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [closed, setClosed] = useState(false);
  const [query, setQuery] = useState("");
  const [ended, setEnded] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const againRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const signup = kind === "signup";

  useEffect(() => {
    setQuery(window.location.search);
    setEnded(new URLSearchParams(window.location.search).get("ended") === "1");
    const controller = new AbortController();
    api
      .getSession(controller.signal)
      .then((r) => {
        // Already signed in (or this copy has no accounts): there is nothing to do here.
        if (hasAccount(r.data)) window.location.replace(nextFromAddress());
        else setClosed(!r.data.registrationOpen);
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setProblem(null);
    const found = {
      email: emailProblem(email) ?? undefined,
      password: signup ? (newPasswordProblem(password, email) ?? undefined) : password ? undefined : "Enter your password.",
      again: signup ? (confirmProblem(password, again) ?? undefined) : undefined,
    };
    setErrors(found);
    if (found.email) return emailRef.current?.focus();
    if (found.password) return passwordRef.current?.focus();
    if (found.again) return againRef.current?.focus();

    setBusy(true);
    try {
      await (signup ? api.register(email.trim(), password) : api.signIn(email.trim(), password));
      // A full page load, so nothing kept in memory from before the sign-in is shown.
      window.location.assign(nextFromAddress());
    } catch (e) {
      setBusy(false);
      if (e instanceof ApiError && e.status === 422) {
        const fromServer = { email: e.errors.email?.[0], password: e.errors.password?.[0] };
        setErrors(fromServer);
        if (fromServer.email) emailRef.current?.focus();
        else if (fromServer.password) passwordRef.current?.focus();
        else setProblem(e.message);
        return;
      }
      setProblem(e instanceof ApiError && e.status === 429 && e.code === "rate_limited" ? "Too many tries. Wait a minute and try again." : describeError(e));
      // A failed sign-in: the form moves once, gently, with the notice.
      if (!signup) shakeOnce(formRef.current);
    }
  };

  // A field is checked when the person leaves it, once they have typed something; the message goes as soon as it is put right.
  const check = (name: "email" | "password" | "again") => {
    const value = name === "email" ? email : name === "password" ? password : again;
    if (!value) return;
    const found =
      name === "email" ? emailProblem(email) : name === "password" ? (signup ? newPasswordProblem(password, email) : null) : confirmProblem(password, again);
    setErrors((e) => ({ ...e, [name]: found ?? undefined }));
  };
  const clear = (name: "email" | "password" | "again") => setErrors((e) => (e[name] ? { ...e, [name]: undefined } : e));

  const field = (name: "email" | "password" | "again") => ({
    "aria-invalid": errors[name] ? (true as const) : undefined,
    "aria-describedby": errors[name] ? `auth-${name}-error` : name === "password" && signup ? "auth-password-rules" : undefined,
    "aria-required": true as const,
    onBlur: () => check(name),
  });
  const error = (name: "email" | "password" | "again") =>
    errors[name] && (
      <span id={`auth-${name}-error`} className="field-msg error">
        <span className="tag">Error:</span> {errors[name]}
      </span>
    );

  return (
    <AppShell>
      <div className="auth-page">
      <AuthPanel>
        <h1 tabIndex={-1}>{signup ? "Create your account" : "Sign in"}</h1>
        <p className="muted">
          {signup ? "Your profile, jobs and resumes are kept under your own account. Nobody else can see them." : "Welcome back. Sign in to open your resumes and jobs."}
        </p>

        {signup && closed ? (
          <div className="notice warning" role="status">
            <div>
              <strong>New accounts are closed</strong>
              <p>This copy of Career Studio is not taking new accounts. If you already have one, sign in.</p>
            </div>
          </div>
        ) : (
          <form ref={formRef} className="stack" onSubmit={submit} noValidate>
            {!signup && ended && !problem && (
              <div className="notice warning" role="status" data-testid="auth-ended">
                <div>
                  <strong>You were signed out.</strong>
                  <p>{SESSION_ENDED}</p>
                </div>
              </div>
            )}
            {problem && (
              <div className="notice error" role="alert">
                <div>
                  <strong>{signup ? "The account could not be created." : "You could not be signed in."}</strong>
                  <p>{problem}</p>
                </div>
              </div>
            )}
            <div className="field">
              <label htmlFor="auth-email">Email address</label>
              <WithIcon icon="mail">
<input
                ref={emailRef}
                id="auth-email"
                className="input"
                type="email"
                inputMode="email"
                autoComplete={signup ? "email" : "username"}
                autoCapitalize="none"
                spellCheck={false}
                maxLength={ACCOUNT_LIMITS.email}
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  clear("email");
                }}
                {...field("email")}
              />
              </WithIcon>
              {error("email")}
            </div>
            <div className="field">
              <label htmlFor="auth-password">Password</label>
              <WithIcon icon="lock">
<input
                ref={passwordRef}
                id="auth-password"
                className="input"
                type={show ? "text" : "password"}
                autoComplete={signup ? "new-password" : "current-password"}
                maxLength={ACCOUNT_LIMITS.maxPassword}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  clear("password");
                  if (again) setErrors((er) => ({ ...er, again: undefined }));
                }}
                {...field("password")}
              />
              </WithIcon>
              {error("password")}
              {signup && (
                <ul id="auth-password-rules" className="password-rules" aria-label="Password rules">
                  {passwordChecks(password, email).map((c) => (
                    <li key={c.label} className={c.met ? "met" : undefined}>
                      <span aria-hidden="true">{c.met ? "✓" : "○"}</span> {c.label}
                      <span className="sr-only">{c.met ? " (met)" : " (not met yet)"}</span>
                    </li>
                  ))}
                  <li className="hint">Passwords everyone tries first, like Password123!, are refused.</li>
                </ul>
              )}
              {signup && (
                <>
                  <label htmlFor="auth-again">Confirm password</label>
                  <WithIcon icon="lock">
<input
                    ref={againRef}
                    id="auth-again"
                    className="input"
                    type={show ? "text" : "password"}
                    autoComplete="new-password"
                    maxLength={ACCOUNT_LIMITS.maxPassword}
                    value={again}
                    onChange={(e) => {
                      setAgain(e.target.value);
                      clear("again");
                    }}
                    {...field("again")}
                  />
                  </WithIcon>
                  {error("again")}
                </>
              )}
              <div className="auth-row">
                <label className="choice">
                  <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> Show password{signup ? "s" : ""}
                </label>
                {!signup && (
                  <Link href="/forgot-password" transitionTypes={["auth-back"]}>
                    Forgot your password?
                  </Link>
                )}
              </div>
            </div>
            <button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy}>
              {busy ? (signup ? "Creating…" : "Signing in…") : signup ? "Create account" : "Sign in"}
            </button>
          </form>
        )}

        <p className="auth-switch">
          {signup ? (
            <>
              Already have an account?{" "}
              <Link href={`/signin${query}`} transitionTypes={["auth-back"]}>
                Sign in
              </Link>
            </>
          ) : closed ? (
            "New accounts are closed on this copy of Career Studio."
          ) : (
            <>
              New here? <Link href={`/signup${query}`}>Create an account</Link>
            </>
          )}
        </p>
      </AuthPanel>
    </div>
    </AppShell>
  );
}
