"use client";

import { useRef, useState, type FormEvent } from "react";
import { ACCOUNT_LIMITS, confirmProblem, newPasswordProblem } from "@/lib/account";
import { ApiError, api, describeError } from "@/lib/api";
import { signOutAndLeave, useSession } from "./Session";

/** The account in use: its email address, a way to change the password, and sign out. */
export function AccountSettings() {
  const session = useSession();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [errors, setErrors] = useState<{ current?: string; next?: string; again?: string }>({});
  const againRef = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);
  const currentRef = useRef<HTMLInputElement>(null);
  const nextRef = useRef<HTMLInputElement>(null);

  if (!session) return null;
  if (session.mode === "local")
    return (
      <div className="notice">
        <div>
          <strong>No sign-in on this copy</strong>
          <p className="muted">This copy of Career Studio runs on this computer for one person, without accounts. Do not open it to a network.</p>
        </div>
      </div>
    );

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setProblem(null);
    setDone("");
    const found = {
      current: current ? undefined : "Enter your current password.",
      next: newPasswordProblem(next, session.email ?? "") ?? (next === current ? "Choose a password different from the current one." : undefined),
      again: confirmProblem(next, again) ?? undefined,
    };
    setErrors(found);
    if (found.current) return currentRef.current?.focus();
    if (found.next) return nextRef.current?.focus();
    if (found.again) return againRef.current?.focus();

    setBusy(true);
    try {
      await api.changePassword(current, next);
      setCurrent("");
      setNext("");
      setAgain("");
      setDone("Password changed. Other devices signed in to this account have been signed out.");
    } catch (e) {
      if (e instanceof ApiError && e.status === 422) {
        const fromServer = { current: e.errors.currentPassword?.[0], next: e.errors.newPassword?.[0] };
        setErrors(fromServer);
        if (fromServer.current) currentRef.current?.focus();
        else if (fromServer.next) nextRef.current?.focus();
        else setProblem(e.message);
      } else setProblem(describeError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card account-card" aria-labelledby="account-heading">
      <h2 id="account-heading">Account</h2>
      <p>
        Signed in as <strong>{session.email}</strong>
      </p>
      <div>
        <button type="button" className="btn" onClick={signOutAndLeave}>
          Sign out
        </button>
      </div>

      <form className="stack account-password" onSubmit={submit} noValidate aria-labelledby="password-heading">
        <h3 id="password-heading">Change password</h3>
        {problem && (
          <div className="notice error" role="alert">
            <div>
              <strong>The password was not changed.</strong>
              <p>{problem}</p>
            </div>
          </div>
        )}
        {/* Lets a password manager tie the new password to the right account. */}
        <input type="text" autoComplete="username" value={session.email ?? ""} readOnly hidden />
        <div className="field">
          <label htmlFor="account-current">Current password</label>
          <input
            ref={currentRef}
            id="account-current"
            className="input"
            type="password"
            autoComplete="current-password"
            maxLength={ACCOUNT_LIMITS.maxPassword}
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            aria-invalid={errors.current ? true : undefined}
            aria-describedby={errors.current ? "account-current-error" : undefined}
          />
          {errors.current && (
            <span id="account-current-error" className="field-msg error">
              <span className="tag">Error:</span> {errors.current}
            </span>
          )}
        </div>
        <div className="field">
          <label htmlFor="account-next">New password</label>
          <input
            ref={nextRef}
            id="account-next"
            className="input"
            type="password"
            autoComplete="new-password"
            maxLength={ACCOUNT_LIMITS.maxPassword}
            value={next}
            onChange={(e) => setNext(e.target.value)}
            aria-invalid={errors.next ? true : undefined}
            aria-describedby={errors.next ? "account-next-error" : "account-next-hint"}
          />
          {!errors.next && (
            <span id="account-next-hint" className="hint">
              At least {ACCOUNT_LIMITS.minPassword} characters, with an uppercase letter, a number and a special character.
            </span>
          )}
          {errors.next && (
            <span id="account-next-error" className="field-msg error">
              <span className="tag">Error:</span> {errors.next}
            </span>
          )}
        </div>
        <div className="field">
          <label htmlFor="account-again">Confirm new password</label>
          <input
            ref={againRef}
            id="account-again"
            className="input"
            type="password"
            autoComplete="new-password"
            maxLength={ACCOUNT_LIMITS.maxPassword}
            value={again}
            onChange={(e) => setAgain(e.target.value)}
            aria-invalid={errors.again ? true : undefined}
            aria-describedby={errors.again ? "account-again-error" : undefined}
          />
          {errors.again && (
            <span id="account-again-error" className="field-msg error">
              <span className="tag">Error:</span> {errors.again}
            </span>
          )}
        </div>
        <div className="reply-actions">
          <button type="submit" className="btn" disabled={busy} aria-busy={busy}>
            {busy ? "Changing…" : "Change password"}
          </button>
          <span className="save-status" role="status">
            {done}
          </span>
        </div>
      </form>
    </section>
  );
}
