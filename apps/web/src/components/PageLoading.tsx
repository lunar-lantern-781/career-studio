"use client";

import { useSessionFailed } from "./Session";

/** The grey shapes stand where the page's own parts will be: a list, a job with its side card, or Today's two columns. */
export function PageLoading({ label, shape = "list" }: { label: string; shape?: "list" | "job" | "columns" }) {
  return (
    <div className={`page-loading is-${shape}`} role="status" aria-busy="true" aria-label={label}>
      <div className="skeleton" />
      <div className="skeleton is-tall" />
      <div className="skeleton is-tall is-side" />
    </div>
  );
}

/** The content of a page that first has to know who is using the app: what is coming, never an empty screen. If that question fails, it says so.
    It goes inside the page's own AppShell, so the bar at the top stays as it is when the page arrives. */
export function PageWaiting({ label, shape }: { label: string; shape?: "list" | "job" | "columns" }) {
  const failed = useSessionFailed();
  if (!failed) return <PageLoading label={label} shape={shape} />;
  return (
    <div className="notice error" role="alert">
      <div>
        <strong>This page could not be loaded.</strong>
        <p>Career Studio did not answer. Check your connection, then try again.</p>
      </div>
      <div className="actions">
        <button type="button" className="btn btn-sm" onClick={() => window.location.reload()}>
          Try again
        </button>
      </div>
    </div>
  );
}
