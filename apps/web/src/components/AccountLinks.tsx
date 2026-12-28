"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ACCOUNT_LIMITS, confirmProblem, emailProblem, newPasswordProblem, passwordChecks, tokenFromHash } from "@/lib/account";
import { ApiError, api, describeError } from "@/lib/api";
import { AppShell } from "./AppShell";
import { useAuthSent } from "./AuthFrame";
import { AuthPanel, SentTick, WithIcon } from "./AuthPanel";

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <AppShell>
      <div className="auth-page">
      <AuthPanel>
        <h1 tabIndex={-1}>{title}</h1>
        {children}
      </AuthPanel>
    </div>
    </AppShell>
  );
}

const BAD_LINK = "This link has expired or was already used.";

/** Asks for the account's email address and sends a link to set a new password. */
export function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const doneRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (sentTo) doneRef.current?.focus();
  }, [sentTo]);
  // The link is sent: the sun rises.
  useAuthSent(sentTo !== null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setProblem(null);
    const found = emailProblem(email);
    setError(found);
    if (found) return inputRef.current?.focus();
    setBusy(true);
    try {
      await api.forgotPassword(email.trim());
      setSentTo(email.trim());
    } catch (e) {
      if (e instanceof ApiError && e.status === 422 && e.errors.email?.[0]) {
        setError(e.errors.email[0]);
        inputRef.current?.focus();
      } else setProblem(e instanceof ApiError && e.code === "rate_limited" ? "Too many tries. Wait a minute and try again." : describeError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title="Forgot your password?">
      {sentTo ? (
        <>
          <div className="auth-done">
            <SentTick />
            <p ref={doneRef} tabIndex={-1}>
              If <strong>{sentTo}</strong> has an account, we have sent it a link to set a new password. It works for 60 minutes.
            </p>
          </div>
          <p className="muted">Nothing arrived? Check your spam folder, and that this is the address you signed up with.</p>
        </>
      ) : (
        <form className="stack" onSubmit={submit} noValidate>
          <p className="muted">Enter the email address of your account and we will send you a link to set a new password.</p>
          {problem && (
            <div className="notice error" role="alert">
              <div>
                <strong>The link could not be sent.</strong>
                <p>{problem}</p>
              </div>
            </div>
          )}
          <div className="field">
            <label htmlFor="forgot-email">Email address</label>
            <WithIcon icon="mail">
            <input
              ref={inputRef}
              id="forgot-email"
              className="input"
              type="email"
              inputMode="email"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={ACCOUNT_LIMITS.email}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "forgot-email-error" : undefined}
            />
            </WithIcon>
            {error && (
              <span id="forgot-email-error" className="field-msg error">
                <span className="tag">Error:</span> {error}
              </span>
            )}
          </div>
          <button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy}>
            {busy ? "Sending…" : "Send the link"}
          </button>
        </form>
      )}
      <p className="auth-switch">
        <Link href="/signin">Back to sign in</Link>
      </p>
    </Card>
  );
}

/** Opened from the emailed link: sets a new password. */
export function ResetPassword() {
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [againError, setAgainError] = useState<string | null>(null);
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const againRef = useRef<HTMLInputElement>(null);
  const doneRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    const read = () => {
      const found = tokenFromHash(window.location.hash);
      // The secret has been read: take it out of the address bar and the browser's history.
      window.history.replaceState(null, "", window.location.pathname);
      return found;
    };
    setToken(read());
    // A second link opened in this same tab only changes the part after "#": read that one too.
    const onHash = () => {
      const found = read();
      if (found) setToken(found);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  useEffect(() => {
    if (done) doneRef.current?.focus();
  }, [done]);
  useAuthSent(done);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !token) return;
    setProblem(null);
    const found = newPasswordProblem(password);
    const foundAgain = confirmProblem(password, again);
    setError(found);
    setAgainError(foundAgain);
    if (found) return inputRef.current?.focus();
    if (foundAgain) return againRef.current?.focus();
    setBusy(true);
    try {
      await api.resetPassword(token, password);
      setDone(true);
    } catch (e) {
      if (e instanceof ApiError && e.status === 422 && e.errors.password?.[0]) {
        setError(e.errors.password[0]);
        inputRef.current?.focus();
      } else if (e instanceof ApiError && e.code === "invalid_token") setToken(null);
      else setProblem(e instanceof ApiError && e.code === "rate_limited" ? "Too many tries. Wait a minute and try again." : describeError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title="Set a new password">
      {done ? (
        <>
          <p ref={doneRef} tabIndex={-1}>
            Your password is changed. Every device that was signed in to this account has been signed out.
          </p>
          <Link className="btn btn-primary" href="/signin">
            Sign in
          </Link>
        </>
      ) : token === null ? (
        <>
          <div className="notice warning" role="alert">
            <div>
              <strong>{BAD_LINK}</strong>
              <p>Links to set a password work for 60 minutes and only once.</p>
            </div>
          </div>
          <Link className="btn" href="/forgot-password">
            Send a new link
          </Link>
        </>
      ) : token === undefined ? (
        <p className="hint">Checking the link…</p>
      ) : (
        <form className="stack" onSubmit={submit} noValidate>
          {problem && (
            <div className="notice error" role="alert">
              <div>
                <strong>The password was not changed.</strong>
                <p>{problem}</p>
              </div>
            </div>
          )}
          <div className="field">
            <label htmlFor="reset-password">New password</label>
            <input
              ref={inputRef}
              id="reset-password"
              className="input"
              type={show ? "text" : "password"}
              autoComplete="new-password"
              maxLength={ACCOUNT_LIMITS.maxPassword}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "reset-password-error" : "reset-password-hint"}
            />
            {!error && (
              <span id="reset-password-hint" className="hint">
                At least {ACCOUNT_LIMITS.minPassword} characters, with an uppercase letter, a number and a special character.
              </span>
            )}
            {error && (
              <span id="reset-password-error" className="field-msg error">
                <span className="tag">Error:</span> {error}
              </span>
            )}
            <label htmlFor="reset-again">Confirm new password</label>
            <input
              ref={againRef}
              id="reset-again"
              className="input"
              type={show ? "text" : "password"}
              autoComplete="new-password"
              maxLength={ACCOUNT_LIMITS.maxPassword}
              value={again}
              onChange={(e) => {
                setAgain(e.target.value);
                setAgainError(null);
              }}
              onBlur={() => again && setAgainError(confirmProblem(password, again))}
              aria-required
              aria-invalid={againError ? true : undefined}
              aria-describedby={againError ? "reset-again-error" : undefined}
            />
            {againError && (
              <span id="reset-again-error" className="field-msg error">
                <span className="tag">Error:</span> {againError}
              </span>
            )}
            <label className="choice">
              <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> Show passwords
            </label>
          </div>
          <button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy}>
            {busy ? "Saving…" : "Set password"}
          </button>
        </form>
      )}
    </Card>
  );
}

/** Opened from the emailed link: confirms the address, then offers the way on. */
export function VerifyEmail() {
  const [state, setState] = useState<"checking" | "done" | "bad" | { problem: string }>("checking");
  const started = useRef(false);
  useAuthSent(state === "done");

  useEffect(() => {
    if (started.current) return; // the link is single-use: never spend it twice
    started.current = true;
    const token = tokenFromHash(window.location.hash);
    window.history.replaceState(null, "", window.location.pathname);
    if (!token) return setState("bad");
    api
      .verifyEmail(token)
      .then(() => setState("done"))
      .catch((e: unknown) => setState(e instanceof ApiError && e.code === "invalid_token" ? "bad" : { problem: describeError(e) }));
  }, []);

  return (
    <Card title="Confirm your email address">
      <div role="status">
        {state === "checking" && <p className="hint">Confirming…</p>}
        {state === "done" && <p>Thank you. Your email address is confirmed and the AI features are on.</p>}
      </div>
      {state === "bad" && (
        <div className="notice warning" role="alert">
          <div>
            <strong>{BAD_LINK}</strong>
            <p>If your address is not confirmed yet, sign in and choose “Send the link again”.</p>
          </div>
        </div>
      )}
      {typeof state === "object" && (
        <div className="notice error" role="alert">
          <div>
            <strong>The address could not be confirmed.</strong>
            <p>{state.problem} Open the link from the email again in a moment.</p>
          </div>
        </div>
      )}
      {state !== "checking" && (
        <a className={`btn${state === "done" ? " btn-primary" : ""}`} href="/today">
          Open Career Studio
        </a>
      )}
    </Card>
  );
}

/** Opened from the emailed sign-up link: greets the person, takes a password, and opens the app. */
export function CompleteSignup() {
  const [link, setLink] = useState<{ token: string; firstName: string; email: string } | null | undefined>(undefined);
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [show, setShow] = useState(false);
  const [errors, setErrors] = useState<{ password?: string; again?: string }>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const passwordRef = useRef<HTMLInputElement>(null);
  const againRef = useRef<HTMLInputElement>(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const token = tokenFromHash(window.location.hash);
    window.history.replaceState(null, "", window.location.pathname);
    if (!token) return setLink(null);
    api
      .checkSignup(token)
      .then((r) => setLink({ token, ...r.data }))
      .catch((e: unknown) => {
        if (e instanceof ApiError && e.code === "invalid_token") setLink(null);
        else {
          setLink(null);
          setProblem(describeError(e));
        }
      });
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !link) return;
    setProblem(null);
    const found = { password: newPasswordProblem(password, link.email) ?? undefined, again: confirmProblem(password, again) ?? undefined };
    setErrors(found);
    if (found.password) return passwordRef.current?.focus();
    if (found.again) return againRef.current?.focus();
    setBusy(true);
    try {
      const r = await api.completeSignup(link.token, password);
      // Signed in. With a resume waiting, go where it is read into the profile.
      window.location.assign(r.data.signupResume ? "/me/profile" : "/today");
    } catch (e) {
      setBusy(false);
      if (e instanceof ApiError && e.status === 422 && e.errors.password?.[0]) {
        setErrors({ password: e.errors.password[0] });
        passwordRef.current?.focus();
      } else if (e instanceof ApiError && e.code === "invalid_token") setLink(null);
      else setProblem(e instanceof ApiError && e.code === "rate_limited" ? "Too many tries. Wait a minute and try again." : describeError(e));
    }
  };

  return (
    <Card title={link ? `Welcome, ${link.firstName}` : "Finish creating your account"}>
      {link === undefined && <p className="hint">Checking the link…</p>}
      {link === null &&
        (problem ? (
          <div className="notice error" role="alert">
            <div>
              <strong>The link could not be checked.</strong>
              <p>{problem} Open the link from the email again in a moment.</p>
            </div>
          </div>
        ) : (
          <>
            <div className="notice warning" role="alert">
              <div>
                <strong>{BAD_LINK}</strong>
                <p>Links to finish an account work for 3 days and only once. If you already chose a password, sign in.</p>
              </div>
            </div>
            <div className="reply-actions">
              <Link className="btn" href="/signup">
                Start again
              </Link>
              <Link className="btn" href="/signin">
                Sign in
              </Link>
            </div>
          </>
        ))}
      {link && (
        <form className="stack" onSubmit={submit} noValidate>
          <p className="muted">
            Your email address <strong>{link.email}</strong> is confirmed. Choose a password to finish creating your account.
          </p>
          {problem && (
            <div className="notice error" role="alert">
              <div>
                <strong>The account could not be finished.</strong>
                <p>{problem}</p>
              </div>
            </div>
          )}
          {/* Lets a password manager save the password against the right account. */}
          <input type="text" autoComplete="username" value={link.email} readOnly hidden />
          <div className="field">
            <label htmlFor="complete-password">Password</label>
            <input
              ref={passwordRef}
              id="complete-password"
              className="input"
              type={show ? "text" : "password"}
              autoComplete="new-password"
              maxLength={ACCOUNT_LIMITS.maxPassword}
              value={password}
              aria-required
              aria-invalid={errors.password ? true : undefined}
              aria-describedby={errors.password ? "complete-password-error" : "complete-password-rules"}
              onChange={(e) => {
                setPassword(e.target.value);
                setErrors({});
              }}
              onBlur={() => password && setErrors((er) => ({ ...er, password: newPasswordProblem(password, link.email) ?? undefined }))}
            />
            {errors.password && (
              <span id="complete-password-error" className="field-msg error">
                <span className="tag">Error:</span> {errors.password}
              </span>
            )}
            <ul id="complete-password-rules" className="password-rules" aria-label="Password rules">
              {passwordChecks(password, link.email).map((c) => (
                <li key={c.label} className={c.met ? "met" : undefined}>
                  <span aria-hidden="true">{c.met ? "✓" : "○"}</span> {c.label}
                  <span className="sr-only">{c.met ? " (met)" : " (not met yet)"}</span>
                </li>
              ))}
            </ul>
            <label htmlFor="complete-again">Confirm password</label>
            <input
              ref={againRef}
              id="complete-again"
              className="input"
              type={show ? "text" : "password"}
              autoComplete="new-password"
              maxLength={ACCOUNT_LIMITS.maxPassword}
              value={again}
              aria-required
              aria-invalid={errors.again ? true : undefined}
              aria-describedby={errors.again ? "complete-again-error" : undefined}
              onChange={(e) => {
                setAgain(e.target.value);
                setErrors((er) => ({ ...er, again: undefined }));
              }}
              onBlur={() => again && setErrors((er) => ({ ...er, again: confirmProblem(password, again) ?? undefined }))}
            />
            {errors.again && (
              <span id="complete-again-error" className="field-msg error">
                <span className="tag">Error:</span> {errors.again}
              </span>
            )}
            <label className="choice">
              <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> Show passwords
            </label>
          </div>
          <button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy}>
            {busy ? "Creating…" : "Create account"}
          </button>
        </form>
      )}
    </Card>
  );
}
