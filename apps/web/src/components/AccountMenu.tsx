"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { hasAccount } from "@/lib/account";
import { ME_SETTINGS, ME_THINGS, isHere, type MeItem } from "@/lib/me";
import { signOutAndLeave, useSession } from "./Session";
import { Icon } from "./icons";

/**
 * The person's own corner of the bar, on a wide screen: one round button that opens a menu on the page the person is on (it never
 * navigates): who is signed in, the things and settings Me holds (the same list as Me's index), job emails, All of Me, and the way out.
 * Escape, a press outside, or choosing an item closes it. On a phone Me is a place in the bottom bar, and its list is the options.
 */
export function AccountMenu() {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const session = useSession();
  const pathname = usePathname();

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

  const item = (t: MeItem) => (
    <Link key={t.href} href={t.href} onClick={() => setOpen(false)} aria-current={isHere(pathname, t.href) ? "page" : undefined}>
      <Icon name={t.icon} size={18} />
      {t.label}
    </Link>
  );

  return (
    <div
      className="menu-wrap account-menu"
      ref={wrapRef}
      onBlur={(e) => {
        if (e.relatedTarget && !wrapRef.current?.contains(e.relatedTarget as Node)) setOpen(false);
      }}
    >
      <button ref={buttonRef} type="button" className="btn" title="Your account" aria-expanded={open} aria-controls={open ? panelId : undefined} onClick={() => setOpen((o) => !o)} data-testid="account-menu">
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
          {account ? ME_THINGS.map(item) : item(ME_THINGS[0]!)}
          {account && (
            <>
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
                <Icon name="mail" size={18} />
                Job emails
              </Link>
              {ME_SETTINGS.map(item)}
              <Link href="/me" onClick={() => setOpen(false)}>
                <Icon name="arrow" size={18} />
                All of Me
              </Link>
              <button type="button" onClick={signOutAndLeave}>
                <Icon name="arrow" size={18} />
                Sign out
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
