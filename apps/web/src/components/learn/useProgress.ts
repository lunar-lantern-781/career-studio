"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { ahead, merge, ownerKey, reach as reachStep, readProgress, writeProgress, type Progress } from "@/lib/learn/progress";
import { useSession } from "../Session";

/**
 * A person's progress through the lessons: shown at once from the copy in this browser, then brought up to
 * date from their account, and saved to the account as they go. If the server cannot be reached, the lesson
 * carries on from the browser copy and what was not sent is sent the next time a Learn page opens.
 */
export function useProgress(): { progress: Progress; reach: (slug: string, step: number, totalSteps: number) => void; startAgain: () => Promise<void> } {
  const session = useSession();
  const key = ownerKey(session?.email);
  const account = session?.signedIn === true && session.guest !== true;
  // Until it is known who this is, nothing is recorded: a step reached in that moment would be kept under
  // nobody's name, and lost to the person if they moved on before it was known. It is recorded as soon as it is.
  const known = session !== null;
  const [progress, setProgress] = useState<Progress>({});
  const latest = useRef<Progress>({});
  const set = useCallback(
    (next: Progress) => {
      latest.current = next;
      setProgress(next);
      writeProgress(window.localStorage, key, next);
    },
    [key],
  );

  useEffect(() => {
    const local = readProgress(window.localStorage, key);
    latest.current = local;
    setProgress(local);
    if (!session?.signedIn || session.guest) return;
    const controller = new AbortController();
    api
      .getLearningProgress(controller.signal)
      .then((r) => {
        const saved: Progress = Object.fromEntries(r.data.items.map((i) => [i.lesson, { step: i.step, done: i.done }]));
        // Anything this browser has that the account does not (from before, or from a time offline) is sent now.
        for (const [slug, mine] of ahead(latest.current, saved)) void api.saveLessonProgress(slug, mine).catch(() => undefined);
        set(merge(latest.current, saved));
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [key, session?.signedIn, session?.guest, set]);

  const reach = useCallback(
    (slug: string, step: number, totalSteps: number) => {
      if (!known) return;
      const next = reachStep(latest.current, slug, step, totalSteps);
      if (next === latest.current) return;
      set(next);
      // Without an account there is nowhere on the server to keep it: it stays in this browser.
      if (account) void api.saveLessonProgress(slug, next[slug]!).catch(() => undefined);
    },
    [set, account, known],
  );

  /** Forgets everything, on the account first: if that fails nothing is forgotten here either. */
  const startAgain = useCallback(async () => {
    if (account) await api.resetLearningProgress();
    set({});
  }, [set, account]);

  return { progress, reach, startAgain };
}
