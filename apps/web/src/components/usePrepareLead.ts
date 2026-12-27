"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, api, describeError } from "@/lib/api";
import { POLL_FAILURES_LIMIT, PREPARE_POLL_MS, afterPoll, stepLine, viewOf, type PrepareView } from "@/lib/jobsList";

/**
 * "Tailor & draft reply" for a job email: start it in the background, poll its steps ("Step n of 5"), and tell the caller when
 * it is done so the job can open on its Reply tab. It never sends anything (the draft is left in Gmail; Send is story 2's, on the person's press).
 * Handles a failed run (with its reason), another email being prepared (prepare_busy), and a status lost after a restart.
 */
export function usePrepareLead(onDone: (leadId: string, positionId: string) => void) {
  const [views, setViews] = useState<Record<string, PrepareView>>({});
  const live = useRef(true);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const seenRunning = useRef(new Set<string>());
  const failures = useRef(new Map<string, number>());
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    live.current = true;
    const t = timers.current;
    return () => {
      live.current = false;
      t.forEach((h) => clearTimeout(h));
      t.clear();
    };
  }, []);

  const set = useCallback((id: string, v: PrepareView) => {
    if (live.current) setViews((all) => ({ ...all, [id]: v }));
  }, []);

  const apply = useCallback(
    (id: string, view: PrepareView): boolean => {
      set(id, view);
      if (view.kind === "running") seenRunning.current.add(id);
      if (view.kind === "done") {
        if (live.current && view.positionId) onDoneRef.current(id, view.positionId);
        return true;
      }
      return view.kind !== "running";
    },
    [set],
  );

  const poll = useCallback(
    (id: string) => {
      timers.current.set(
        id,
        setTimeout(async () => {
          timers.current.delete(id);
          if (!live.current) return;
          try {
            const s = (await api.prepareLeadStatus(id)).data;
            failures.current.set(id, 0);
            if (!apply(id, afterPoll(seenRunning.current.has(id), s))) poll(id);
          } catch (e) {
            const n = (failures.current.get(id) ?? 0) + 1;
            failures.current.set(id, n);
            // A job email that is not theirs or a guest is not a retry; anything else is tried again a few times, then the status is called lost.
            if ((e instanceof ApiError && e.status !== 429 && e.status < 500) || n >= POLL_FAILURES_LIMIT) set(id, { kind: "lost" });
            else poll(id);
          }
        }, PREPARE_POLL_MS),
      );
    },
    [apply, set],
  );

  const start = useCallback(
    async (id: string) => {
      seenRunning.current.delete(id);
      failures.current.set(id, 0);
      set(id, { kind: "running", line: stepLine({ stepNumber: 1, steps: 5 }), positionId: null });
      try {
        const s = (await api.startPrepareLead(id)).data;
        if (!apply(id, viewOf(s))) poll(id);
      } catch (e) {
        if (e instanceof ApiError && e.code === "prepare_busy") set(id, { kind: "busy" });
        else set(id, { kind: "failed", message: describeError(e), needsResume: e instanceof ApiError && e.code === "base_resume_missing" });
      }
    },
    [apply, poll, set],
  );

  const clear = useCallback((id: string) => set(id, { kind: "idle" }), [set]);
  return { views, start, clear };
}
