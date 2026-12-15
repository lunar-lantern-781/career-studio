"use client";

import { useEffect, useState } from "react";
import { api, type AiBudget } from "@/lib/api";

/**
 * What is left of each allowance, from the endpoints that already report it. A part that cannot be read (no account, a
 * service that is not set up here, a failed request) is null and is not shown. Only the AI budget reports its limit; the
 * other two report what is left, so no limit is shown for them.
 */
export interface Allowances {
  ai: AiBudget | null;
  /** Job searches today: what is left and the limit (null when the server does not say it); null when job search is not set up here. */
  searches: { left: number; limit: number | null } | null;
  /** AI-written network messages this month, likewise; null when they are not available. */
  network: { left: number; limit: number | null } | null;
  /** Every request has finished, whatever its answer. */
  loaded: boolean;
}

export function useAllowances(parts: { ai?: boolean; searches?: boolean; network?: boolean } = { ai: true, searches: true, network: true }): Allowances {
  const [state, setState] = useState<Allowances>({ ai: null, searches: null, network: null, loaded: false });
  const { ai: wantAi = false, searches: wantSearches = false, network: wantNetwork = false } = parts;

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const none = <T,>() => Promise.resolve<T | null>(null);
    Promise.all([
      wantAi ? api.getAiBudget(signal).then((r) => r.data).catch(() => null) : none<AiBudget>(),
      wantSearches ? api.getJobSearchDefaults(signal).then((r) => (r.data.configured ? { left: r.data.searchesLeftToday, limit: r.data.limit || null } : null)).catch(() => null) : none<{ left: number; limit: number | null }>(),
      wantNetwork ? api.networkOverview(signal).then((r) => (r.data.aiEnabled ? { left: r.data.aiMessagesLeft, limit: r.data.aiMessagesLimit || null } : null)).catch(() => null) : none<{ left: number; limit: number | null }>(),
    ]).then(([budget, searches, network]) => {
      if (!signal.aborted) setState({ ai: budget, searches, network, loaded: true });
    });
    return () => controller.abort();
  }, [wantAi, wantSearches, wantNetwork]);

  return state;
}
