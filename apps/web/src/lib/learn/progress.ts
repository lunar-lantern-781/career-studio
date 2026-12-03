/**
 * How far someone has got in each lesson. It is saved with their account, so it follows them to another
 * device; a copy is also kept in this browser, so the pages show it at once and a lesson still works when the
 * server cannot be reached. The two are merged by taking the furthest of each, since progress only moves forward.
 * The browser copy is under a key that depends on who is signed in, so two people sharing a browser do not see
 * each other's. Reading and writing never throw: progress is a convenience.
 */
export interface LessonProgress {
  /** The furthest step reached, counting from 1. */
  step: number;
  done: boolean;
}
export type Progress = Record<string, LessonProgress>;

/** A short code for the signed-in person, so their address itself is not written into the browser's storage. */
export function ownerKey(email: string | null | undefined): string {
  let hash = 2166136261;
  for (const ch of (email ?? "").trim().toLowerCase()) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619);
  return `careerstudio:learn:${(hash >>> 0).toString(36)}`;
}

export function readProgress(storage: Pick<Storage, "getItem"> | undefined, key: string): Progress {
  try {
    const parsed: unknown = JSON.parse(storage?.getItem(key) ?? "{}");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const progress: Progress = {};
    for (const [slug, value] of Object.entries(parsed as Record<string, Partial<LessonProgress>>))
      if (value && Number.isInteger(value.step) && value.step! >= 1) progress[slug] = { step: value.step!, done: value.done === true };
    return progress;
  } catch {
    return {};
  }
}

/** Records reaching a step. Progress only moves forward: going back to re-read does not undo it. */
export function reach(progress: Progress, slug: string, step: number, totalSteps: number): Progress {
  const before = progress[slug] ?? { step: 0, done: false };
  const next = { step: Math.max(before.step, Math.min(step, totalSteps)), done: before.done || step >= totalSteps };
  return next.step === before.step && next.done === before.done ? progress : { ...progress, [slug]: next };
}

export function writeProgress(storage: Pick<Storage, "setItem"> | undefined, key: string, progress: Progress): void {
  try {
    storage?.setItem(key, JSON.stringify(progress));
  } catch {
    /* storage full or unavailable: the lesson still works */
  }
}

export const doneCount = (progress: Progress, slugs: string[]) => slugs.filter((s) => progress[s]?.done).length;

/** The furthest of the two for every lesson either knows about. */
export function merge(a: Progress, b: Progress): Progress {
  const merged: Progress = { ...a };
  for (const [slug, theirs] of Object.entries(b)) {
    const mine = merged[slug];
    merged[slug] = mine ? { step: Math.max(mine.step, theirs.step), done: mine.done || theirs.done } : theirs;
  }
  return merged;
}

/** The lessons where `mine` is ahead of `theirs`: what still has to be sent. */
export const ahead = (mine: Progress, theirs: Progress): [string, LessonProgress][] =>
  Object.entries(mine).filter(([slug, p]) => p.step > (theirs[slug]?.step ?? 0) || (p.done && !theirs[slug]?.done));
