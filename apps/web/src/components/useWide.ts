"use client";

import { useSyncExternalStore } from "react";

/** The job page puts its blocks side by side from this width (the same as the CSS in d-jobpage.css). */
export const WIDE_QUERY = "(min-width: 960px)";

const subscribe = (notify: () => void) => {
  const query = window.matchMedia(WIDE_QUERY);
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
};

/** Whether the window is wide enough for columns; false on the server (the pages that use it draw after they load). */
export function useWide(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(WIDE_QUERY).matches,
    () => false,
  );
}
