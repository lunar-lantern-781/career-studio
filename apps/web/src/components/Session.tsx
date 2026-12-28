"use client";

import { clearAllDrafts } from "@/lib/editor/draft";
import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { isPublicPage, signInUrl, type Session } from "@/lib/account";
import { api } from "@/lib/api";
import { clearTabMemory } from "@/lib/jobSearch";
import { clearTrail } from "@/lib/navTrail";

const SessionContext = createContext<Session | null>(null);
const SessionFailedContext = createContext(false);

/** The call that asks who is using the app failed (offline, or the server is down): it is not asked again until the page is reloaded. */
export const useSessionFailed = () => useContext(SessionFailedContext);

/**
 * Who is using the app, or null while that is being asked (or could not be). It may be someone signed in to
 * an account, a visitor on a free try (`guest`), or a visitor who is not signed in at all (`signedIn` false,
 * only on the pages anyone may open).
 */
export const useSession = () => useContext(SessionContext);

/**
 * Asks the server once who is using the app, and sends a visitor who is not signed in to the sign-in page
 * when they open a page that needs it, remembering where they were. The server is what protects the data:
 * this only saves them a dead end.
 */
export function SessionGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [session, setSession] = useState<Session | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    api
      .getSession(controller.signal)
      .then((r) => setSession(r.data))
      .catch(() => {
        // Offline or the server is down: each page says so itself. The places in the bar stop waiting for an answer that is not coming.
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (session && !session.signedIn && !isPublicPage(pathname))
      window.location.replace(signInUrl(window.location.pathname + window.location.search + window.location.hash));
  }, [session, pathname]);

  return (
    <SessionContext.Provider value={session}>
      <SessionFailedContext.Provider value={failed}>{children}</SessionFailedContext.Provider>
    </SessionContext.Provider>
  );
}

export async function signOutAndLeave() {
  try {
    await api.signOut();
  } finally {
    // Unsaved resume edits kept for recovery belong to the person who typed them.
    clearTrail();
    clearTabMemory();
    clearAllDrafts(typeof window === "undefined" ? undefined : window.localStorage);
    window.location.assign("/signin");
  }
}
