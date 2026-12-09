"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { hasAccount } from "@/lib/account";
import { signOutAndLeave, useSession } from "./Session";

/**
 * The person's own corner of the bar, on a wide screen: one round button that opens to who is signed in, their
 * profile, and the way out. A disclosure (a button and a panel), like Settings beside it. It is only there for
 * someone signed in, or on a copy with no sign-in at all (which has a profile, but nobody to sign out).
 */
export function AccountMenu() {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const session = useSession();

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  if (!session) return null;
  const account = session.mode === "accounts" && hasAccount(session);
  if (session.mode === "accounts" && !account) return null;

  return (
    <div
      className="menu-wrap account-menu"
      ref={wrapRef}
      onBlur={(e) => {
        if (e.relatedTarget && !wrapRef.current?.contains(e.relatedTarget as Node)) setOpen(false);
      }}
    >
      <button ref={buttonRef} type="button" className="btn" title="Your account" aria-expanded={open} aria-controls={open ? panelId : undefined} onClick={() => setOpen((o) => !o)}>
        <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="8" r="4" />
          <path d="M4.5 20a7.5 7.5 0 0 1 15 0" />
        </svg>
        <span className="bar-label">Your account</span>
      </button>
      {open && (
        <div id={panelId} className="menu account-panel">
          {account && (
            <p className="account-who">
              <span className="hint">Signed in as</span>
              <strong title={session.email ?? undefined}>{session.email}</strong>
            </p>
          )}
          <Link href="/profile" onClick={() => setOpen(false)}>
            My profile
          </Link>
          {account && (
            <Link href="/job-emails" onClick={() => setOpen(false)}>
              Job emails
            </Link>
          )}
          {account && (
            <button type="button" onClick={signOutAndLeave}>
              Sign out
            </button>
          )}
        </div>
      )}
    </div>
  );
}
