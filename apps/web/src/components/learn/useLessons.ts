"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { infoOf, type LessonInfo, type StepLesson } from "@/lib/learn/course";
import { LESSON_INDEX, loadLesson } from "@/lib/learn/lessonIndex";
import { readLesson, type GeneratedLesson } from "@/lib/learn/generated";
import { useSession } from "../Session";

const SHIPPED = new Set(LESSON_INDEX.map((l) => l.slug));

export interface Lessons {
  /** Every lesson the person may open, as a list shows it: the ones that ship with the app, then the written ones. */
  all: LessonInfo[];
  /** The written lessons, whole: they arrive whole from the server. The shipped ones are loaded one at a time. */
  full: ReadonlyMap<string, StepLesson>;
  /** Address names of written lessons that are still drafts (only the owner is sent these). */
  drafts: ReadonlySet<string>;
  /** The written lessons as stored, with why any cannot be shown. For the owner's studio. */
  written: { item: GeneratedLesson; problems: string[] }[];
  /** False until the written lessons have been asked for (whether or not that worked). */
  loaded: boolean;
  reload: () => void;
}

/**
 * The lessons that ship with the application, plus those written by AI and stored on the server. For the
 * shipped ones this is the small index of them, there at once; a lesson itself is loaded when it is opened
 * (see useLesson). The written ones arrive a moment later, and a failure to fetch them leaves the shipped
 * ones working. A written lesson that does not pass the checks is left out.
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
    return { all: [...LESSON_INDEX, ...extra.map(infoOf)], full: new Map(extra.map((l) => [l.slug, l])), drafts, written, loaded, reload };
  }, [items, loaded, reload]);
}

/**
 * One lesson, whole, for the page that plays it. A written lesson is already here; a shipped one is fetched
 * by itself, so opening a lesson downloads that lesson and no other. `state` says where that has got to.
 */
export function useLesson(slug: string | undefined, full: ReadonlyMap<string, StepLesson>): { lesson: StepLesson | undefined; state: "loading" | "ready" | "failed" } {
  const [got, setGot] = useState<{ slug: string; lesson: StepLesson | undefined; failed: boolean } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const written = slug ? full.get(slug) : undefined;
  const shipped = slug !== undefined && SHIPPED.has(slug);
  useEffect(() => {
    if (!slug || !shipped) return;
    let live = true;
    loadLesson(slug)
      .then((lesson) => live && setGot({ slug, lesson, failed: false }))
      .catch(() => {
        // The file did not arrive (the connection dropped, or a new version was deployed meanwhile): try once more.
        if (!live) return;
        if (attempt < 1) setAttempt((n) => n + 1);
        else setGot({ slug, lesson: undefined, failed: true });
      });
    return () => {
      live = false;
    };
  }, [slug, shipped, attempt]);
  if (written) return { lesson: written, state: "ready" };
  if (!shipped) return { lesson: undefined, state: "ready" };
  if (!got || got.slug !== slug) return { lesson: undefined, state: "loading" };
  return { lesson: got.lesson, state: got.failed ? "failed" : "ready" };
}
