"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { hasAccount } from "@/lib/account";
import { signOutAndLeave, useSession } from "./Session";
import { Icon } from "./icons";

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
        <Icon name="profile" size={22} />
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
          <Link href="/me/profile" onClick={() => setOpen(false)}>
            My profile
          </Link>
          {account && (
            <Link href="/me/resumes" onClick={() => setOpen(false)}>
              My resumes
            </Link>
          )}
          {account && (
            <Link href="/me/people" onClick={() => setOpen(false)}>
              People
            </Link>
          )}
          {account && (
            <Link href="/me/portfolio" onClick={() => setOpen(false)}>
              Portfolio
            </Link>
          )}
          {account && (
            <Link href="/me/appearance" onClick={() => setOpen(false)}>
              Appearance
            </Link>
          )}
          {account && (
            <Link
              href="/jobs#email"
              onClick={(e) => {
                setOpen(false);
                // Already on My jobs: only the address changes, and Next does not announce that. Setting the hash does, so the tab follows.
                if (window.location.pathname === "/jobs") {
                  e.preventDefault();
                  window.location.hash = "#email";
                }
              }}
            >
              Job emails
            </Link>
          )}
          {account && (
            <Link href="/me" onClick={() => setOpen(false)}>
              All of Me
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
