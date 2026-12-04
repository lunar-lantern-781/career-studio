"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { LESSONS } from "@/lib/learn/catalog";
import type { StepLesson } from "@/lib/learn/course";
import { readLesson, type GeneratedLesson } from "@/lib/learn/generated";
import { useSession } from "../Session";

const SHIPPED = new Set(LESSONS.map((l) => l.slug));

export interface Lessons {
  /** Every lesson the person may open: the ones that ship with the app, then the written ones. */
  all: StepLesson[];
  /** Address names of written lessons that are still drafts (only the owner is sent these). */
  drafts: ReadonlySet<string>;
  /** The written lessons as stored, with why any cannot be shown. For the owner's studio. */
  written: { item: GeneratedLesson; problems: string[] }[];
  /** False until the written lessons have been asked for (whether or not that worked). */
  loaded: boolean;
  reload: () => void;
}

/**
 * The lessons that ship with the application, plus those written by AI and stored on the server. The shipped
 * ones are there at once; the written ones arrive a moment later, and a failure to fetch them leaves the
 * shipped ones working. A written lesson that does not pass the checks is left out.
 */
export function useLessons(): Lessons {
  const session = useSession();
  const [items, setItems] = useState<GeneratedLesson[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [token, setToken] = useState(0);
  const reload = useCallback(() => setToken((n) => n + 1), []);

  useEffect(() => {
    if (!session?.signedIn || session.guest) return;
    const controller = new AbortController();
    api
      .getGeneratedLessons(controller.signal)
      .then((r) => setItems(r.data.items))
      .catch(() => undefined)
      .finally(() => {
        if (!controller.signal.aborted) setLoaded(true);
      });
    return () => controller.abort();
  }, [session?.signedIn, session?.guest, token]);

  return useMemo(() => {
    const taken = new Set(SHIPPED);
    const extra: StepLesson[] = [];
    const drafts = new Set<string>();
    const written = items.map((item) => {
      const read = readLesson(item, taken);
      if (read.lesson) {
        taken.add(item.slug);
        extra.push(read.lesson);
        if (item.status === "draft") drafts.add(item.slug);
      }
      return { item, problems: read.problems as string[] };
    });
    return { all: [...LESSONS, ...extra], drafts, written, loaded, reload };
  }, [items, loaded, reload]);
}
