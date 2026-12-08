"use client";

import Link from "next/link";
import { hasAccount, needsAccount } from "@/lib/account";
import { BackLink } from "./BackLink";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { ConfirmEmailBanner } from "./ConfirmEmailBanner";
import { AccountNeeded } from "./AccountNeeded";
import { useSession, signOutAndLeave } from "./Session";
import { SettingsMenu } from "./SettingsMenu";

const icon = (path: ReactNode) => (
  <svg
    aria-hidden="true"
    width="18"
    height="18"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    {path}
  </svg>
);

/** The places in the app, in the order the work goes: start, describe a job, find the resume, keep the profile. */
const PLACES = [
  {
    href: "/home",
    label: "Home",
    icon: icon(
      <>
        <path d="M3 11l9-8 9 8" />
        <path d="M5 10v10h14V10" />
      </>,
    ),
  },
  {
    href: "/find-jobs",
    label: "Find jobs",
    icon: icon(
      <>
        <circle cx="11" cy="11" r="7" />
        <path d="M21 21l-4.3-4.3" />
      </>,
    ),
  },
  {
    href: "/jobs",
    label: "Jobs",
    icon: icon(
      <>
        <rect x="3" y="7" width="18" height="13" rx="2" />
        <path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2" />
      </>,
    ),
  },
  {
    href: "/learn",
    label: "Learn",
    icon: icon(
      <>
        <path d="M3 8l9-4 9 4-9 4-9-4z" />
        <path d="M7 10.5V15c0 1.4 2.2 2.5 5 2.5s5-1.1 5-2.5v-4.5" />
      </>,
    ),
  },
  {
    href: "/resumes",
    label: "Resumes",
    icon: icon(
      <>
        <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
        <path d="M14 3v5h5" />
        <path d="M9 13h6M9 17h6" />
      </>,
    ),
  },
  {
    href: "/profile",
    label: "Profile",
    icon: icon(
      <>
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21a8 8 0 0 1 16 0" />
      </>,
    ),
  },
];

/** The pages one step below Home. */
const TOP_PAGES = ["/jobs", "/find-jobs", "/resumes", "/resumes/new", "/profile", "/settings"];

/**
 * Frame for every library-level screen: the places down the left side with settings at the foot.
 * On a phone the same list sits along the bottom of the window, within reach of a thumb.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const session = useSession();
  // A free try has no profile, library or settings of its own: those pages say what an account adds.
  const gated = session?.guest === true && needsAccount(pathname);
  // Profile is the signed-in person's own page: it is not offered to someone who is not signed in.
  const places = session?.mode === "accounts" && !hasAccount(session) ? PLACES.filter((p) => p.href !== "/profile") : PLACES;
  const current = (prefix: string) =>
    pathname.startsWith(prefix) ? ("page" as const) : undefined;

  return (
      <div className="shell">
        <a className="skip-link" href="#main">
          Skip to main content
        </a>
        <header className="sidebar">
          <div className="brand">CAREER STUDIO</div>
          <nav className="shell-nav" aria-label="Primary">
            <ul>
              {/* Profile sits apart from the places, at the right, as an icon: it is about you, not somewhere to work. */}
              {places.map((p) => (
                <li key={p.href} className={p.href === "/profile" ? "is-aside" : undefined}>
                  <Link href={p.href} aria-current={current(p.href)} title={p.href === "/profile" ? p.label : undefined}>
                    {p.icon}
                    <span className={p.href === "/profile" ? "bar-label" : undefined}>{p.label}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          {/* Who is signed in, and the way out, always in view (on a phone it is at the top of the Settings panel). */}
          {session?.mode === "accounts" && hasAccount(session) && (
            <div className="sidebar-account">
              <span className="sidebar-avatar" aria-hidden="true">
                {(session.email ?? "?").trim().charAt(0).toUpperCase()}
              </span>
              <span className="sidebar-who" title={session.email ?? undefined}>
                <span className="sr-only">Signed in as </span>
                {session.email}
              </span>
              <button type="button" className="btn btn-sm sidebar-signout" onClick={signOutAndLeave}>
                Sign out
              </button>
            </div>
          )}
          <SettingsMenu />
        </header>
        <main id="main" className="shell-main" tabIndex={-1}>
          <ConfirmEmailBanner />
          {/* The main pages lead back to Home. Pages below them carry their own arrow to the page above. */}
          {TOP_PAGES.includes(pathname) && <BackLink href="/home" to="Home" />}
          {gated ? <AccountNeeded /> : children}
        </main>
      </div>
  );
}
