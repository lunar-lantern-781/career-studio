/**
 * The in-app pages the person has been through in this browser tab, so a back arrow can return to the page they came from.
 * It lives in memory only: a path per step (no titles, no ids of people, nothing stored). A reload, a typed address or a new tab
 * starts empty, and then the arrow shows its fixed parent. Signing out clears it.
 * Titles of the pages (a job's title for "Back to Senior Backend Engineer") are kept in memory too, for the same reason.
 */

let trail: string[] = [];
const titles = new Map<string, string>();
// A page's own state that the arrow should restore (My jobs on its "From your email" tab): "#email". In memory, like the rest.
const hashes = new Map<string, string>();
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

export function subscribeTrail(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

/** The page the person is on. Coming back to a page already in the trail cuts the trail back to it (A, B, A is just A). */
export function visitPath(path: string) {
  if (trail[trail.length - 1] === path) return;
  const at = trail.indexOf(path);
  trail = at >= 0 ? trail.slice(0, at + 1) : [...trail.slice(-9), path];
  changed();
}

/** A page that is gone (a deleted job) or a person who left: nothing should lead back to it. */
export function forgetPath(path: string) {
  trail = trail.filter((p) => p !== path);
  titles.delete(path);
  changed();
}

export function clearTrail() {
  trail = [];
  titles.clear();
  hashes.clear();
  changed();
}

export function setTrailTitle(path: string, title: string) {
  if (titles.get(path) === title) return;
  titles.set(path, title);
  changed();
}

/** Remembers the tab a page was left on, so the arrow returns to it ("" for the first tab). */
export function setTrailHash(path: string, hash: string) {
  if ((hashes.get(path) ?? "") === hash) return;
  if (hash) hashes.set(path, hash);
  else hashes.delete(path);
  changed();
}

/** What a path is called in "Back to ...", or null when it is not a page to return to. */
export function labelFor(path: string): string | null {
  const fixed: Record<string, string> = {
    "/today": "Today",
    "/jobs": "Jobs",
    "/jobs/search": "Search jobs",
    "/me": "Me",
    "/me/people": "People",
    "/me/resumes": "Resumes",
    "/prepare": "Prepare",
    "/me/profile": "Profile",
    "/me/portfolio": "Portfolio",
    "/me/account": "Settings",
    "/me/email": "Email",
    "/me/appearance": "Appearance",
  };
  if (fixed[path]) return fixed[path];
  if (/^\/jobs\/(?!search$)[^/]+$/.test(path)) return titles.get(path) ?? "the job";
  if (/^\/jobs\/search\/[^/]+$/.test(path)) return titles.get(path) ?? "the listing";
  if (/^\/me\/resumes\/(?!new$)[^/]+\/edit$/.test(path)) return titles.get(path) ?? "the resume";
  return null;
}

export type Origin = "any" | "detail" | "none";

/** The page before `current` in the trail, if it may be returned to under `origin`. */
export function previousPath(current: string, origin: Origin): { href: string; label: string } | null {
  if (origin === "none") return null;
  const at = trail.lastIndexOf(current);
  const prev = at >= 0 ? trail[at - 1] : trail[trail.length - 1];
  if (!prev || prev === current) return null;
  if (origin === "detail" && !/^\/(jobs\/(?!search$)[^/]+|jobs\/search\/.+|me\/resumes\/.+)$/.test(prev)) return null;
  const label = labelFor(prev);
  return label ? { href: prev + (hashes.get(prev) ?? ""), label } : null;
}
