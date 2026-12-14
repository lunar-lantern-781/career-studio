"use client";

import Link from "next/link";
import { hasAccount, needsAccount } from "@/lib/account";
import { AccountMenu } from "./AccountMenu";
import { BackLink } from "./BackLink";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { ConfirmEmailBanner } from "./ConfirmEmailBanner";
import { AccountNeeded } from "./AccountNeeded";
import { useSession } from "./Session";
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
    label: "My jobs",
    icon: icon(
      <>
        <rect x="3" y="7" width="18" height="13" rx="2" />
        <path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2" />
      </>,
    ),
  },
  {
    href: "/interview-prep",
    label: "Interview prep",
    icon: icon(
      <>
        <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" />
        <path d="M9 11l2 2 4-4" />
      </>,
    ),
  },
  {
    href: "/network",
    label: "Network",
    icon: icon(
      <>
        <circle cx="9" cy="8" r="3.5" />
        <path d="M2.5 20a6.5 6.5 0 0 1 13 0" />
        <circle cx="17.5" cy="9.5" r="2.5" />
        <path d="M16 14.6a5 5 0 0 1 5.5 5.4" />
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
    href: "/portfolio",
    label: "Portfolio",
    icon: icon(
      <>
        <rect x="3" y="4" width="18" height="16" rx="2" />
        <path d="M3 9h18" />
        <path d="M8 14h8" />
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
const TOP_PAGES = ["/jobs", "/find-jobs", "/interview-prep", "/network", "/portfolio", "/profile", "/settings", "/job-emails"];
/** Pages one step below Profile, now that resumes are kept there. */
const PROFILE_PAGES = ["/resumes", "/resumes/new"];

/**
 * Frame for every library-level screen: the places down the left side with settings at the foot.
 * On a phone the same list sits along the bottom of the window, within reach of a thumb.
 */
/**
 * The application's logo: a small mark and the name. As on most sites, clicking it leads to the start page
 * from anywhere, which is why there is no separate "Home" among the places. It looks like a logo, not like a
 * button or a link in a sentence; it is a link underneath, and says where it goes to a screen reader.
 */
function Logo({ current }: { current: boolean }) {
  return (
    <Link href="/home" className="logo" aria-current={current ? "page" : undefined}>
      <span className="logo-mark" aria-hidden="true">
        CS
      </span>
      <span className="brand">CAREER STUDIO</span>
      {/* Said, not shown: where the logo leads. (Its name is what is on the screen, with this after it.) */}
      <span className="sr-only"> (go to the start page)</span>
    </Link>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const session = useSession();
  // A free try has no profile, library or settings of its own: those pages say what an account adds.
  const gated = session?.guest === true && needsAccount(pathname);
  // Profile is the signed-in person's own page: it is not offered to someone who is not signed in.
  // Someone not signed in at all has no jobs or resumes of their own to go to: those places are left out, so that
  // nothing in the bar answers a click with a demand to sign in. A free try keeps My jobs, where its one job is.
  // Interview prep is kept jobs' preparation: without an account the preview on Find jobs is the place for it.
  const places =
    session?.mode === "accounts" && !hasAccount(session)
      ? PLACES.filter((p) => p.href !== "/profile" && p.href !== "/portfolio" && p.href !== "/interview-prep" && p.href !== "/network" && (session.signedIn || p.href !== "/jobs"))
      : PLACES;
  // Resumes are kept under Profile: on their pages Profile is where the person is.
  const current = (prefix: string) =>
    pathname.startsWith(prefix) || (prefix === "/profile" && pathname.startsWith("/resumes")) ? ("page" as const) : undefined;

  return (
      <div className="shell">
        <a className="skip-link" href="#main">
          Skip to main content
        </a>
        <header className="sidebar">
          {/* The name leads to the start page from anywhere, as a site's name usually does. */}
          <Logo current={pathname === "/home"} />
          <nav className="shell-nav" aria-label="Primary">
            <ul>
              {/* Only a wide screen's bar has room for Portfolio: on anything narrower it is reached from Profile. */}
              {/* On a wide screen Profile is not among the places: it is in the person's own menu at the right. */}
              {places.map((p) => (
                <li key={p.href} className={p.href === "/profile" ? "is-aside" : p.href === "/portfolio" ? "is-wide-only" : undefined}>
                  <Link href={p.href} aria-current={current(p.href)} >
                    {p.icon}
                    <span>{p.label}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          {/* On a wide screen: the person's own menu (who they are, their profile, the way out). On a phone
              Profile is one of the places along the bottom, and signing out is in Settings. */}
          <AccountMenu />
          <SettingsMenu />
        </header>
        {/* On a phone the bar is along the bottom and has no room for the name: it is shown in a strip at the top instead. */}
        <div className="phone-brand">
          <Logo current={pathname === "/home"} />
        </div>
        <main id="main" className="shell-main" tabIndex={-1}>
          <ConfirmEmailBanner />
          {/* The main pages lead back to Home. Pages below them carry their own arrow to the page above. */}
          {TOP_PAGES.includes(pathname) && <BackLink href="/home" to="Home" />}
          {PROFILE_PAGES.includes(pathname) && <BackLink href="/profile" to="Profile" />}
          {gated ? <AccountNeeded /> : children}
        </main>
      </div>
  );
}
