"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { signInUrl, type Session } from "@/lib/account";
import { api } from "@/lib/api";

const SessionContext = createContext<Session | null>(null);

/** Who is signed in, or null while that is being asked (or could not be). */
export const useSession = () => useContext(SessionContext);

/**
 * Asks the server who is using the app and sends a visitor who is not signed in to the sign-in page,
 * remembering where they were. The server is what protects the data: this only saves them a dead end.
 */
export function SessionGate({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    api
      .getSession(controller.signal)
      .then((r) => {
        if (r.data.signedIn) setSession(r.data);
        else window.location.replace(signInUrl(window.location.pathname + window.location.search + window.location.hash));
      })
      .catch(() => {
        // Offline or the server is down: each page says so itself.
      });
    return () => controller.abort();
  }, []);

  return <SessionContext.Provider value={session}>{children}</SessionContext.Provider>;
}

export async function signOutAndLeave() {
  try {
    await api.signOut();
  } finally {
    window.location.assign("/signin");
  }
}
