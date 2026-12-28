import { ApiError, SLOW_DOWN, isRateLimited } from "./api";
import type { Session } from "./account";

/** How many similar jobs a kept job's side card shows before "Show all". A listing shows every one. */
export const SIDE_FIRST = 3;

export type SimilarState =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "found"; items: SimilarItem[] }
  | { kind: "none" }
  | { kind: "unavailable" }
  | { kind: "failed"; text: string };

export type SimilarItem = {
  id: string;
  title: string;
  company: string | null;
  location: string | null;
  remote: boolean;
  postedAt: string | null;
  employmentType: string | null;
  salary: string | null;
};

/** Only someone signed in to an account is shown the list (and asked for it): a visitor on a free try, or not signed in, sees neither. */
export const mayAskForSimilar = (session: Pick<Session, "signedIn" | "guest"> | null): boolean => session !== null && session.signedIn && session.guest !== true;

/** What a request that did not answer 200 means: 403 and 404 mean there is nothing to show (no card), anything else is a failure to say so. */
export function stateFromError(e: unknown): SimilarState {
  if (e instanceof ApiError && (e.status === 403 || e.status === 404)) return { kind: "unavailable" };
  return { kind: "failed", text: isRateLimited(e) ? SLOW_DOWN : "The similar jobs did not load. Check your connection, then press Try again." };
}

/** The jobs the side card draws now: all of them on a listing, or the first few of a kept job until "Show all". */
export function sideItems(items: readonly SimilarItem[], limit: number | null, all: boolean): { shown: SimilarItem[]; more: boolean } {
  if (limit === null || all || items.length <= limit) return { shown: [...items], more: false };
  return { shown: items.slice(0, limit), more: true };
}

/** Where "Search for (title)" goes: Search jobs, with the title as the words to search for. */
export const searchHrefFor = (title: string): string => `/jobs/search?keywords=${encodeURIComponent(title.trim())}`;

/** The address of a similar job's own listing page. */
export const listingHref = (id: string): string => `/jobs/search/${encodeURIComponent(id)}`;

// Where the page was scrolled to when a similar job was opened, so the back arrow returns to the same place. In memory only; used once.
const scrolls = new Map<string, number>();
export const rememberScroll = (path: string, y: number) => void scrolls.set(path, Math.max(0, Math.round(y)));
export function takeScroll(path: string): number | null {
  const y = scrolls.get(path);
  scrolls.delete(path);
  return y ?? null;
}

// "Search for (title)" searches by itself only because the person pressed it inside the app. The press leaves a one-time marker in this tab
// (never in the address); an address typed, bookmarked, opened from outside, reloaded or come back to has none, and only fills the box.
const PRESS_KEY = "careerstudio:find-jobs-press";
const PRESS_MS = 30_000;
const clean = (text: string) => text.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
export function markSearchPress(title: string, now = Date.now(), storage: Pick<Storage, "setItem"> = window.sessionStorage) {
  try {
    storage.setItem(PRESS_KEY, `${now}|${clean(title)}`);
  } catch {
    // Not kept: the box is filled and the person presses Search.
  }
}
/** True once, when the marker names these words and is fresh. It is gone after it is read, whatever it said. */
export function takeSearchPress(words: string, now = Date.now(), storage: Pick<Storage, "getItem" | "removeItem"> = window.sessionStorage): boolean {
  try {
    const v = storage.getItem(PRESS_KEY);
    storage.removeItem(PRESS_KEY);
    if (!v) return false;
    const at = v.indexOf("|");
    const when = Number(v.slice(0, at));
    return at > 0 && Number.isFinite(when) && now - when >= 0 && now - when <= PRESS_MS && v.slice(at + 1) === clean(words);
  } catch {
    return false;
  }
}
