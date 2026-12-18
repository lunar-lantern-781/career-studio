"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { hasAccount } from "@/lib/account";
import { signOutAndLeave, useSession } from "./Session";
import { ThemeSettings } from "./ThemeSettings";
import { Icon } from "./icons";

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
  // Someone signed in (or a copy with no sign-in at all) gets Settings. Anyone else gets only light or dark:
  // the rest belongs to an account. Until we know who it is, the smaller one is shown.
  const full = session !== null && (session.mode !== "accounts" || hasAccount(session));
  const name = full ? "Settings" : "Theme";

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
        title={name}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((o) => !o)}
      >
        {full ? <Icon name="cog" size={22} /> : <Icon name="contrast" size={22} />}
        {/* On a wide screen only the icon is shown; the word is still the button's name, and its tooltip. */}
        <span className="bar-label">{name}</span>
      </button>
      {open && (
        <div id={panelId} className={`menu settings-panel${full ? "" : " is-basic"}`}>
          {/* The account comes first on a phone, where there is no room for it in the bar. */}
          {full && session?.mode === "accounts" && hasAccount(session) && (
            <div className="settings-account is-phone-only">
              <span className="hint" title={session.email ?? undefined}>
                Signed in as {session.email}
              </span>
              <button type="button" className="btn btn-sm" onClick={signOutAndLeave}>
                Sign out
              </button>
            </div>
          )}
          <ThemeSettings basic={!full} />
          {full && (
            <Link className="settings-panel-link" href="/me/account" onClick={() => setOpen(false)}>
              All settings
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
