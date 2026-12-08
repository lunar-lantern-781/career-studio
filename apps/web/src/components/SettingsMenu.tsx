"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { hasAccount } from "@/lib/account";
import { signOutAndLeave, useSession } from "./Session";
import { ThemeSettings } from "./ThemeSettings";

/**
 * Top-right settings dropdown. A disclosure (button + panel) rather than an ARIA menu, because it
 * holds form controls (radio groups), which a role="menu" may not contain.
 */
export function SettingsMenu() {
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

  return (
    <div
      className="menu-wrap"
      ref={wrapRef}
      onBlur={(e) => {
        // Close when keyboard focus leaves the button and panel.
        if (e.relatedTarget && !wrapRef.current?.contains(e.relatedTarget as Node)) setOpen(false);
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        className="btn"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((o) => !o)}
      >
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h0a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h0a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v0a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
        Settings
      </button>
      {open && (
        <div id={panelId} className="menu settings-panel">
          {/* The account comes first: it must not be buried under the theme choices. */}
          {session?.mode === "accounts" && !hasAccount(session) && (
            <div className="settings-account">
              <span className="hint">{session.guest ? "You are trying Career Studio without an account." : "You are not signed in."}</span>
              <Link className="btn btn-sm btn-primary" href="/signup" onClick={() => setOpen(false)}>
                Create an account
              </Link>
              <Link className="btn btn-sm" href="/signin" onClick={() => setOpen(false)}>
                Sign in
              </Link>
            </div>
          )}
          {session?.mode === "accounts" && hasAccount(session) && (
            <div className="settings-account is-phone-only">
              <span className="hint" title={session.email ?? undefined}>
                Signed in as {session.email}
              </span>
              <button type="button" className="btn btn-sm" onClick={signOutAndLeave}>
                Sign out
              </button>
            </div>
          )}
          <ThemeSettings />
          <Link className="settings-panel-link" href="/settings" onClick={() => setOpen(false)}>
            All settings
          </Link>
        </div>
      )}
    </div>
  );
}
