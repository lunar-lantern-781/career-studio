"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { audienceOf } from "@/lib/learn/audience";
import type { Audience } from "@/lib/learn/course";
import { useSession } from "../Session";

/**
 * Who the person is, for choosing what to show them first: read from their profile. `known` is false until
 * the profile has arrived; if it cannot be read, nobody is assumed and everything is shown alike.
 */
export function useAudience(): { audience: Audience | null; known: boolean; role: string | null } {
  const [state, setState] = useState<{ audience: Audience | null; known: boolean; role: string | null }>({ audience: null, known: false, role: null });
  const session = useSession();
  const account = session ? session.signedIn === true && session.guest !== true : null;
  useEffect(() => {
    if (account === null) return; // not known yet
    // A visitor has no profile to read: nobody is assumed, and everything is shown alike.
    if (!account) return setState({ audience: null, known: true, role: null });
    const controller = new AbortController();
    api
      .getProfile(controller.signal)
      .then((r) => setState({ audience: audienceOf(r.data), known: true, role: r.data.targetRole?.trim() || r.data.currentTitle?.trim() || null }))
      .catch(() => {
        if (!controller.signal.aborted) setState({ audience: null, known: true, role: null });
      });
    return () => controller.abort();
  }, [account]);
  return state;
}
