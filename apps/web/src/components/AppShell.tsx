"use client";

import Link from "next/link";
import { hasAccount, needsAccount } from "@/lib/account";
import { AccountMenu } from "./AccountMenu";
import { BackLink } from "./BackLink";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { visitPath } from "@/lib/navTrail";
import { useNeedsCount } from "@/lib/needs";
import { Icon, LogoMark, type IconName } from "./icons";
import { ConfirmEmailBanner } from "./ConfirmEmailBanner";
import { AccountNeeded } from "./AccountNeeded";
import { useSession, useSessionFailed } from "./Session";
import { SettingsMenu } from "./SettingsMenu";

/**
 * The four places (flow v2): where things are, the same on a phone and on a wide screen. Today is what needs the person now, Jobs is every job
 * and the search for more, Prepare is interviews and learning, Me is the person and their things. Network lives under Me (People).
 */
type Place = { id: "today" | "jobs" | "prepare" | "me"; href: string; label: string; icon: IconName; /** Starts with: the place is current for any address below it. */ under: string };
const PLACES: Place[] = [
  { id: "today", href: "/today", label: "Today", icon: "today", under: "/today" },
  { id: "jobs", href: "/jobs", label: "Jobs", icon: "myjobs", under: "/jobs" },
  { id: "prepare", href: "/prepare", label: "Prepare", icon: "prep", under: "/prepare" },
  { id: "me", href: "/me", label: "Me", icon: "profile", under: "/me" },
];

/** The pages that are a step below Me: a small round arrow beside the title leads back to it. (The four places themselves have none.) */
const ME_PAGES = ["/me/profile", "/me/people", "/me/portfolio", "/me/email", "/me/appearance", "/me/account", "/me/resumes"];

/**
 * The application's logo: a small mark and the name. As on most sites, clicking it leads to the start page
 * from anywhere, which is why there is no separate "Home" among the places. It looks like a logo, not like a
 * button or a link in a sentence; it is a link underneath, and says where it goes to a screen reader.
 */
export function Logo({ current }: { current: boolean }) {
  return (
    <Link href="/today" className="logo" aria-current={current ? "page" : undefined}>
      <span className="logo-mark" aria-hidden="true">
        <LogoMark />
      </span>
      <span className="brand">CAREER STUDIO</span>
      {/* Said, not shown: where the logo leads. (Its name is what is on the screen, with this after it.) */}
      <span className="sr-only"> (go to the start page)</span>
    </Link>
  );
}

/**
 * A page under Me sits inside the Me layout, which already has the shell (so the shell and the index stay put between pages). A page's own
 * AppShell then only tells that shell whether to draw the back arrow, and draws its children.
 */
const ShellContext = createContext<{ setBack: (back: boolean) => void } | null>(null);

/** How long a press waits for the answer before the link works as a normal link. */
const WAIT_MS = 3000;

/**
 * A place pressed before the server has said who is there, and the address the person was on. Kept outside the component: the page may swap one
 * shell for another when the answer arrives. Any other navigation, or leaving, drops it (see Shell).
 */
let waitingFor: { id: Place["id"]; from: string } | null = null;
/** Shells on screen now: a press is dropped when the last one goes (a swap of one for another is not leaving). */
let shells = 0;

/** `back={false}`: the page draws its own back control (the profile editor, whose way back is to the profile view). */
export function AppShell({ children, back = true, hero }: { children: ReactNode; back?: boolean; hero?: ReactNode }) {
  const parent = useContext(ShellContext);
  const setParentBack = parent?.setBack;
  useEffect(() => {
    if (!setParentBack) return;
    setParentBack(back);
    return () => setParentBack(true);
  }, [setParentBack, back]);
  if (parent) return <>{children}</>;
  return (
    <Shell back={back} hero={hero}>
      {children}
    </Shell>
  );
}

/**
 * `hero`: a header drawn above the page in place of the top bar's name (the sign-in pages: the horizon, with the logo in it). The places and the
 * theme control stay in the bar, which then floats over it on a wide screen and stays along the bottom on a phone.
 */
function Shell({ children, back, hero }: { children: ReactNode; back: boolean; hero?: ReactNode }) {
  const [childBack, setChildBack] = useState(true);
  const pathname = usePathname();
  const session = useSession();
  // Every page in the shell is a step in the trail the back arrows read (in memory only; see lib/navTrail).
  useEffect(() => visitPath(pathname), [pathname]);
  // A free try has no profile, library or settings of its own: those pages say what an account adds.
  const gated = session?.guest === true && needsAccount(pathname);
  const account = session !== null && (session.mode !== "accounts" || hasAccount(session));
  const known = session !== null;
  const signedIn = !known || session.mode !== "accounts" || session.signedIn;
  // The count on Today: what needs the person (never the new jobs). Only for someone with jobs of their own.
  const needs = useNeedsCount(account);
  // Someone not signed in has no jobs or things of their own: Today is the start page, Jobs is the search preview, Prepare is the lessons, and Me is left out so that
  // nothing in the bar answers a click with a demand to sign in. A free try keeps Jobs, where its one job is, and no Me.
  const places = PLACES.filter((p) => p.id !== "me" || account || !known).map((p) => ({
    ...p,
    href: p.id === "jobs" && !signedIn ? "/jobs/search" : p.id === "prepare" && known && !account ? "/prepare/learn" : p.href,
  }));
  // A place pressed before the server has said who is there: where it leads depends on that (a visitor's Jobs is the preview, not My jobs), so
  // the press waits for the answer and then goes to the right address, rather than guessing and landing a visitor on sign-in.
  const router = useRouter();
  const failed = useSessionFailed();
  // The answer is not coming (it failed) or is slow: after a few seconds the places are normal links, and a press that was waiting goes through.
  const [tired, setTired] = useState(false);
  useEffect(() => {
    if (known) return;
    const timer = window.setTimeout(() => setTired(true), WAIT_MS);
    return () => window.clearTimeout(timer);
  }, [known]);
  const ready = known || failed || tired;
  const [, wake] = useState(0);
  useEffect(() => {
    if (!ready || waitingFor === null) return;
    const waiting = waitingFor;
    waitingFor = null;
    // Another page was opened meanwhile: the press is not wanted any more.
    if (waiting.from !== pathname) return;
    const to = places.find((p) => p.id === waiting.id)?.href;
    if (to) router.push(to);
  }, [ready, places, router, pathname]);
  // Any other navigation (a link anywhere, Back) or leaving drops the press that is waiting.
  useEffect(() => {
    if (waitingFor && waitingFor.from !== pathname) waitingFor = null;
  }, [pathname]);
  useEffect(() => {
    shells++;
    const drop = () => {
      waitingFor = null;
    };
    window.addEventListener("popstate", drop);
    return () => {
      window.removeEventListener("popstate", drop);
      shells--;
      // A page swapping one shell for another mounts the new one in the same moment; only when none is left is the press dropped.
      window.setTimeout(() => {
        if (shells === 0) waitingFor = null;
      }, 0);
    };
  }, []);
  const current = (p: Place) => (pathname === p.under || pathname.startsWith(`${p.under}/`) ? ("page" as const) : undefined);

  return (
      <div
        className={hero ? "shell has-hero" : "shell"}
        onClickCapture={(e) => {
          // A press on anything else that leads somewhere (Today, the logo, a link in the page) drops the one that is waiting.
          const link = (e.target as HTMLElement).closest("a");
          if (link && waitingFor && link.dataset.place !== waitingFor.id) waitingFor = null;
        }}
      >
        <a className="skip-link" href="#main">
          Skip to main content
        </a>
        {hero}
        <header className="sidebar">
          {/* The name leads to the start page from anywhere, as a site's name usually does. */}
          {!hero && <Logo current={pathname === "/today"} />}
          <nav className="shell-nav" aria-label="Primary">
            <ul>
              {/* On a wide screen Me is not among the places: it is the person's own menu at the right. On a phone it is the fourth. */}
              {places.map((p) => (
                <li key={p.id} className={p.id === "me" ? "is-aside" : undefined}>
                  {/* The count is drawn by the style from data-count, so it is not part of the link's text; the name says it in words. */}
                  <Link
                    href={p.href}
                    onClick={(e) => {
                      if (ready || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || p.id === "today") return;
                      e.preventDefault();
                      waitingFor = { id: p.id, from: pathname };
                      wake((n) => n + 1);
                    }}
                    aria-current={current(p)}
                    data-place={p.id}
                    data-count={p.id === "today" && needs !== null && needs > 0 ? (needs > 9 ? "9+" : String(needs)) : undefined}
                    aria-label={p.id === "today" && needs !== null && needs > 0 ? `Today, ${needs} ${needs === 1 ? "needs" : "need"} you` : undefined}
                  >
                    <Icon name={p.icon} />
                    <span>{p.label}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          {/* On a wide screen: the person's own menu (who they are, their things, the way out). On a phone the same is Me, the fourth place. */}
          <AccountMenu />
          {/* Someone without an account has no Me to hold the theme: the light-or-dark switch stays in the bar for them. */}
          {known && !account && <SettingsMenu />}
        </header>
        <main id="main" className="shell-main" tabIndex={-1}>
          <ConfirmEmailBanner />
          {/* The four places have no arrow; the pages below Me lead back to it, and Network, opened from a job, goes back to that job. */}
          {/* On a wide screen the Me index beside the page replaces the arrow to Me (it is hidden by the style). */}
          {back && childBack && ME_PAGES.includes(pathname) && <BackLink href="/me" to="Me" origin={pathname === "/me/people" ? "detail" : "none"} />}
          {pathname === "/me/resumes/new" && <BackLink href="/me/resumes" to="Resumes" origin="none" />}
          {gated ? <AccountNeeded /> : <ShellContext.Provider value={{ setBack: setChildBack }}>{children}</ShellContext.Provider>}
        </main>
      </div>
  );
}
