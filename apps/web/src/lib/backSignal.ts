/**
 * Whether the person has just come back to Find jobs the way "Back" works: the browser's Back button (a step in this page's history that lands on
 * /jobs/search) or the back arrow of a listing that leads to it. Only then may Find jobs show the results it had; any other arrival (the menu, a
 * link, "Search for (title)") is a new visit. Installed once, when Find jobs is first loaded, and it stays for the rest of the visit.
 */
const WINDOW_MS = 10_000;
let at = 0;
let installed = false;
let loadedByBack = false;

export function installBackSignal() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  try {
    // A page opened by the browser's Back (a full load, after a reload or a returning tab): no popstate is seen for it.
    loadedByBack = (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined)?.type === "back_forward";
  } catch {
    loadedByBack = false;
  }
  window.addEventListener("popstate", () => {
    if (window.location.pathname.replace(/\/$/, "") === "/jobs/search") at = Date.now();
  });
  document.addEventListener(
    "click",
    (e) => {
      const arrow = (e.target as Element | null)?.closest?.("a.back-link") as HTMLAnchorElement | null;
      if (arrow && new URL(arrow.href, window.location.href).pathname.replace(/\/$/, "") === "/jobs/search") at = Date.now();
    },
    true,
  );
}

/** True once for each way back that was seen; read when Find jobs opens. */
export function takeBackSignal(now = Date.now()): boolean {
  const seen = (at > 0 && now - at <= WINDOW_MS) || loadedByBack;
  at = 0;
  loadedByBack = false;
  return seen;
}
