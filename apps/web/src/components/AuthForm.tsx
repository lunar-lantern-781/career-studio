"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ACCOUNT_LIMITS, emailProblem, newPasswordProblem, safeNext } from "@/lib/account";
import { ApiError, api, describeError } from "@/lib/api";

type Kind = "signin" | "signup";
const nextFromAddress = () => safeNext(new URLSearchParams(window.location.search).get("next"));

/** Sign in, or create an account. Both ask for an email address and a password and then open the app. */
export function AuthForm({ kind }: { kind: Kind }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [closed, setClosed] = useState(false);
  const [query, setQuery] = useState("");
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const signup = kind === "signup";

  useEffect(() => {
    setQuery(window.location.search);
    const controller = new AbortController();
    api
      .getSession(controller.signal)
      .then((r) => {
        // Already signed in (or this copy has no accounts): there is nothing to do here.
        if (r.data.signedIn) window.location.replace(nextFromAddress());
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
      password: signup ? (newPasswordProblem(password) ?? undefined) : password ? undefined : "Enter your password.",
    };
    setErrors(found);
    if (found.email) return emailRef.current?.focus();
    if (found.password) return passwordRef.current?.focus();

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
    }
  };

  const field = (name: "email" | "password") => ({
    "aria-invalid": errors[name] ? (true as const) : undefined,
    "aria-describedby": errors[name] ? `auth-${name}-error` : name === "password" && signup ? "auth-password-hint" : undefined,
  });
  const error = (name: "email" | "password") =>
    errors[name] && (
      <span id={`auth-${name}-error`} className="field-msg error">
        <span className="tag">Error:</span> {errors[name]}
      </span>
    );

  return (
    <main className="auth-page" id="main">
      <div className="auth-card card">
        <div className="brand">CAREER STUDIO</div>
        <h1>{signup ? "Create your account" : "Sign in"}</h1>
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
          <form className="stack" onSubmit={submit} noValidate>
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
                onChange={(e) => setEmail(e.target.value)}
                {...field("email")}
              />
              {error("email")}
            </div>
            <div className="field">
              <label htmlFor="auth-password">Password</label>
              <input
                ref={passwordRef}
                id="auth-password"
                className="input"
                type={show ? "text" : "password"}
                autoComplete={signup ? "new-password" : "current-password"}
                maxLength={ACCOUNT_LIMITS.maxPassword}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                {...field("password")}
              />
              {signup && !errors.password && (
                <span id="auth-password-hint" className="hint">
                  At least {ACCOUNT_LIMITS.minPassword} characters. A few unrelated words make a good one.
                </span>
              )}
              {error("password")}
              <div className="auth-row">
                <label className="choice">
                  <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> Show password
                </label>
                {!signup && <Link href="/forgot-password">Forgot your password?</Link>}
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
              Already have an account? <Link href={`/signin${query}`}>Sign in</Link>
            </>
          ) : closed ? (
            "New accounts are closed on this copy of Career Studio."
          ) : (
            <>
              New here? <Link href={`/signup${query}`}>Create an account</Link>
            </>
          )}
        </p>
      </div>
    </main>
  );
}
