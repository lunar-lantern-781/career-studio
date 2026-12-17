"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { previousPath, setTrailTitle, subscribeTrail, type Origin } from "@/lib/navTrail";

/**
 * A back arrow at the top of a page. It returns to the in-app page the person came from (a resume opened from a job goes back to
 * that job, a listing opened from Home goes back to Home); with no such page (a typed address, a reload, a new tab) it goes to the
 * fixed parent given as `href`. `origin` says which earlier pages count: "any" (default), "detail" (only a job, listing or resume,
 * for the main pages, whose usual parent is Home), or "none" (always the fixed parent, as in Learn).
 * It is a small round arrow on the title's line, so it takes no row of its own; the words say where it goes, to screen readers
 * and as a tooltip.
 */
export function BackLink({ href, to, origin = "any" }: { href: string; to: string; origin?: Origin }) {
  const pathname = usePathname();
  // Empty on the server and on the first client render, so the page hydrates the same; then the trail decides.
  const key = useSyncExternalStore(
    subscribeTrail,
    () => {
      const p = previousPath(pathname, origin);
      return p ? `${p.href}\u0000${p.label}` : "";
    },
    () => "",
  );
  const [target, label] = key ? key.split("\u0000") : [href, to];
  return (
    <Link href={target!} className="back-link" title={`Back to ${label}`} data-testid="back-link">
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M19 12H5" />
        <path d="M11 6l-6 6 6 6" />
      </svg>
      <span className="sr-only">Back to {label}</span>
    </Link>
  );
}

/** Names the page being shown, so a later page can say "Back to Senior Backend Engineer". Draws nothing; the name stays in memory. */
export function TrailTitle({ title }: { title: string }) {
  const pathname = usePathname();
  useEffect(() => setTrailTitle(pathname, title), [pathname, title]);
  return null;
}
