"use client";

import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { sceneFor } from "@/lib/horizon";
import { AppShell } from "./AppShell";
import { AuthHorizon } from "./AuthHorizon";

const SentContext = createContext<(sent: boolean) => void>(() => {});

/** A screen says that its link has been sent (or the password is set): the sun rises. It sets back when the screen goes or changes its mind. */
export function useAuthSent(sent: boolean) {
  const set = useContext(SentContext);
  useEffect(() => {
    set(sent);
    return () => set(false);
  }, [set, sent]);
}

/** The heading of the screen, for a route change to land on (as the page title would be read after a full load). */
function focusHeading(): boolean {
  const h = document.querySelector<HTMLElement>("#main .auth-card h1");
  if (!h) return false;
  h.focus({ preventScroll: true });
  return true;
}

/**
 * The layout of the sign-in pages: one shell with the horizon as its header, kept across Sign in, Sign up, Forgot password and the pages
 * reached from emailed links. The horizon reads the address to choose its scene.
 */
export function AuthFrame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [sent, setSent] = useState(false);
  const before = useRef(pathname);
  useEffect(() => {
    if (before.current === pathname) return;
    before.current = pathname;
    // A new screen: focus moves to its heading. A screen that is still waiting for its answer gets the focus as soon as its heading is there.
    if (focusHeading()) return;
    const main = document.getElementById("main");
    if (!main) return;
    const watch = new MutationObserver(() => {
      // Someone who has already moved on (into a field) is not pulled back.
      if (document.activeElement && document.activeElement !== document.body && document.activeElement !== main) return done();
      if (focusHeading()) done();
    });
    const timer = window.setTimeout(() => done(), 3000);
    function done() {
      watch.disconnect();
      window.clearTimeout(timer);
    }
    watch.observe(main, { childList: true, subtree: true });
    return done;
  }, [pathname]);

  return (
    <SentContext.Provider value={setSent}>
      <AppShell hero={<AuthHorizon scene={sceneFor(pathname, sent)} />}>{children}</AppShell>
    </SentContext.Provider>
  );
}
