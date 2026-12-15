"use client";

import Link from "next/link";
import { hasAccount, needsAccount } from "@/lib/account";
import { AccountMenu } from "./AccountMenu";
import { BackLink } from "./BackLink";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Icon, LogoMark, type IconName } from "./icons";
import { ConfirmEmailBanner } from "./ConfirmEmailBanner";
import { AccountNeeded } from "./AccountNeeded";
import { useSession } from "./Session";
import { SettingsMenu } from "./SettingsMenu";

/** The places in the app, in the order the work goes: start, describe a job, find the resume, keep the profile. */
const PLACES: { href: string; label: string; icon: IconName }[] = [
  { href: "/find-jobs", label: "Find jobs", icon: "find" },
  { href: "/jobs", label: "My jobs", icon: "myjobs" },
  { href: "/interview-prep", label: "Interview prep", icon: "prep" },
  { href: "/network", label: "Network", icon: "network" },
  { href: "/learn", label: "Learn", icon: "learn" },
  { href: "/portfolio", label: "Portfolio", icon: "portfolio" },
  { href: "/profile", label: "Profile", icon: "profile" },
];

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
        <LogoMark />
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
                    <Icon name={p.icon} />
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
          {/* Main pages need no way back: the logo goes Home and the bar shows them all. Pages below them carry a small arrow to the page above. */}
          {PROFILE_PAGES.includes(pathname) && <BackLink href="/profile" to="Profile" />}
          {gated ? <AccountNeeded /> : children}
        </main>
      </div>
  );
}
