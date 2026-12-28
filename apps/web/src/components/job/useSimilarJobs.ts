"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { stateFromError, type SimilarState } from "@/lib/similarJobs";

/**
 * Jobs like this one, asked for once per job after the page is up (`enabled`): at once on a computer, when the Similar tab is pressed on a phone.
 * Turning `enabled` off and on again (a resize, a rotation) never asks again; only "Try again" (`retry`) does. A new job id starts over.
 */
export function useSimilarJobs(kind: "listing" | "position", id: string, enabled: boolean): { state: SimilarState; retry: () => void } {
  const key = `${kind}:${id}`;
  const [stored, setStored] = useState<{ key: string; state: SimilarState }>({ key, state: { kind: "idle" } });
  const asked = useRef<string | null>(null);
  const controller = useRef<AbortController | null>(null);

  const ask = useCallback(() => {
    controller.current?.abort();
    const mine = new AbortController();
    controller.current = mine;
    asked.current = key;
    setStored({ key, state: { kind: "loading" } });
    api
      .getSimilarJobs(kind, id, mine.signal)
      .then((r) => {
        if (mine.signal.aborted) return;
        const d = r.data;
        setStored({ key, state: d.state === "found" && d.items.length > 0 ? { kind: "found", items: d.items } : d.state === "found" || d.state === "none" ? { kind: "none" } : { kind: "unavailable" } });
      })
      .catch((e: unknown) => {
        if (!mine.signal.aborted) setStored({ key, state: stateFromError(e) });
      });
  }, [kind, id, key]);

  useEffect(() => {
    if (enabled && asked.current !== key) ask();
  }, [enabled, key, ask]);

  // Leaving the page or moving to another job stops a request still on its way; asking again after that (a remount) is allowed.
  useEffect(
    () => () => {
      controller.current?.abort();
      asked.current = null;
    },
    [key],
  );

  const state: SimilarState = stored.key === key ? stored.state : { kind: "idle" };
  return { state: enabled && state.kind === "idle" ? { kind: "loading" } : state, retry: ask };
}
