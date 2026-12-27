"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { AppShell } from "./AppShell";
import { ME_SETTINGS, ME_THINGS, isBareMePage, isHere, type MeItem } from "@/lib/me";
import { Icon } from "./icons";
import { signOutAndLeave, useSession } from "./Session";

type Item = MeItem;
const THINGS = ME_THINGS;
const SETTINGS = ME_SETTINGS;

/** The width at which the bar draws the person's own link (and Me draws its index beside the page): the same as the style sheets' phone rule. */
const WIDE = "(min-width: 761px)";


/**
 * Me (layout A, side index): the index of the person's things and settings. On a wide screen it sits beside the page and Me opens on
 * Profile; on a phone Me is the list and each page below it has an arrow back. The shell stays mounted between the pages.
 */
export function MeFrame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const bare = isBareMePage(pathname);
  const at = bare ? "bare" : pathname === "/me" ? "index" : "page";
  return (
    <AppShell>
      <div className="me-frame" data-at={at}>
        {!bare && <MeNav index={at === "index"} pathname={pathname} />}
        <div className="me-content">{children}</div>
      </div>
    </AppShell>
  );
}

/** /me itself: a phone sees the index (drawn by the frame); a wide screen goes straight to Profile (a replace, so Back does not trap). */
export function MeHome() {
  const router = useRouter();
  useEffect(() => {
    const wide = window.matchMedia(WIDE);
    const go = () => {
      if (wide.matches) router.replace("/me/profile");
    };
    go();
    // A window that is made wider (a tablet turned over, a resized browser) while Me is the list: the list is not left beside nothing.
    wide.addEventListener("change", go);
    return () => wide.removeEventListener("change", go);
  }, [router]);
  // A wide screen is on its way to Profile: the pane keeps its room meanwhile, so the page does not jump when Profile is drawn. A phone shows the list and no pane.
  return <div className="me-wait skeleton" aria-hidden="true" />;
}

function MeNav({ index, pathname }: { index: boolean; pathname: string }) {
  const session = useSession();
  const signedInWithAccount = session?.mode === "accounts" && session.signedIn && session.guest !== true;
  const here = (href: string) => (isHere(pathname, href) ? ("page" as const) : undefined);
  const group = (id: string, title: string, items: Item[], foot?: ReactNode) => (
    <section className="me-group" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      <ul className="me-list">
        {items.map((t) => (
          <li key={t.href}>
            <Link href={t.href} aria-current={here(t.href)} aria-describedby={`${id}-${t.label}`}>
              <span className="me-ico" aria-hidden="true"><Icon name={t.icon} size={20} /></span>
              <span className="me-label">{t.label}</span>
              {/* The hint is the link's description, not part of its name. */}
              <span className="me-hint" id={`${id}-${t.label}`} aria-hidden="true">{t.hint}</span>
            </Link>
          </li>
        ))}
        {foot}
      </ul>
    </section>
  );
  const Title = index ? "h1" : "p";
  return (
    <nav className="me-nav" aria-label="Me">
      <div className="me-nav-head">
        <Title className="me-nav-title">Me</Title>
        {/* The line keeps its room while the session is on its way, so the index does not grow when it arrives. */}
        <p className="muted me-who">{signedInWithAccount && session?.email ? `Signed in as ${session.email}` : session === null ? "\u00a0" : null}</p>
      </div>
      {group("me-things", "Your things", THINGS)}
      {group("me-settings", "Settings", SETTINGS)}
      {session === null && (
        <button type="button" className="me-out me-out-hold" aria-hidden="true" tabIndex={-1} disabled>
          <span className="me-ico" aria-hidden="true"><Icon name="arrow" size={20} /></span>
          <span className="me-label">Sign out</span>
        </button>
      )}
      {signedInWithAccount && (
        <button type="button" className="me-out" onClick={signOutAndLeave} data-testid="me-sign-out">
          <span className="me-ico" aria-hidden="true"><Icon name="arrow" size={20} /></span>
          <span className="me-label">Sign out</span>
        </button>
      )}
    </nav>
  );
}
