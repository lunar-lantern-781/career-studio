"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { postedAgo } from "@/lib/jobSearch";
import { listingHref, markSearchPress, rememberScroll, searchHrefFor, sideItems, type SimilarItem, type SimilarState } from "@/lib/similarJobs";
import { Avatar } from "../Avatar";

const TITLE = "Jobs like this one";
const placeOf = (j: SimilarItem) => (j.remote ? (j.location ? `${j.location} · Remote` : "Remote") : j.location);

/** A similar job opens its own listing page. The scroll place is kept first, so the back arrow returns to where this page was. */
function useOpen() {
  const path = usePathname();
  return () => rememberScroll(path, window.scrollY);
}

function Loading({ rows }: { rows: number }) {
  return (
    <div role="status" aria-busy="true" data-testid="similar-loading">
      <p className="muted sim-wait is-loading">Looking for jobs like this one…</p>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="skeleton" />
      ))}
    </div>
  );
}

function None({ title }: { title: string }) {
  return (
    <div className="sim-empty" data-testid="similar-none">
      <h3>Nothing close enough right now</h3>
      <p className="muted">We only show open jobs that are really like this one.</p>
      <Link className="btn" href={searchHrefFor(title)} onClick={() => markSearchPress(title)} data-testid="similar-search">
        Search for “{title}”
      </Link>
    </div>
  );
}

function Failed({ text, onRetry }: { text: string; onRetry: () => void }) {
  return (
    <div className="sim-empty" data-testid="similar-failed">
      <p className="muted" role="alert">
        {text}
      </p>
      <button type="button" className="btn btn-sm" onClick={onRetry} data-testid="similar-retry">
        Try again
      </button>
    </div>
  );
}

/**
 * The side card beside the job on a computer. `limit` is how many show before "Show all" (a kept job: 3); null shows every one (a listing).
 * Draws nothing when the list is not available, or has not been asked for.
 */
export function SimilarSideCard({ state, title, limit, onRetry }: { state: SimilarState; title: string; limit: number | null; onRetry: () => void }) {
  const [all, setAll] = useState(false);
  const open = useOpen();
  if (state.kind === "idle" || state.kind === "unavailable") return null;
  const { shown, more } = state.kind === "found" ? sideItems(state.items, limit, all) : { shown: [], more: false };
  return (
    <section className="card sim-card" aria-labelledby="sim-side-h" data-testid="similar-card">
      <h2 id="sim-side-h">{TITLE}</h2>
      {state.kind === "loading" && <Loading rows={3} />}
      {state.kind === "none" && <None title={title} />}
      {state.kind === "failed" && <Failed text={state.text} onRetry={onRetry} />}
      {state.kind === "found" && (
        <>
          <ul className="sim-list" aria-label={TITLE}>
            {shown.map((j) => (
              <li key={j.id} className="is-row" data-testid="similar-row">
                <h3>
                  <Link className="row-main" href={listingHref(j.id)} onClick={open}>
                    {j.title}
                  </Link>
                </h3>
                <p>{[j.company, placeOf(j)].filter(Boolean).join(" · ")}</p>
              </li>
            ))}
          </ul>
          {more && (
            <button type="button" className="btn btn-sm" onClick={() => setAll(true)} data-testid="similar-all">
              Show all {state.items.length}
            </button>
          )}
        </>
      )}
    </section>
  );
}

/** The Similar tab's panel on a phone: the same list as rows (as Find jobs draws them), or the one line that says why there is none. */
export function SimilarTabPanel({ state, title, onRetry }: { state: SimilarState; title: string; onRetry: () => void }) {
  const open = useOpen();
  if (state.kind === "idle") return null;
  return (
    <div className="sim-tab" data-testid="similar-tab">
      {state.kind === "found" && (
        <>
          <h2 className="sim-h">{TITLE}</h2>
          <ul className="find-list" aria-label={TITLE}>
            {state.items.map((j) => {
              const when = postedAgo(j.postedAt);
              const place = placeOf(j);
              return (
                <li key={j.id} className="card find-job is-row" data-testid="similar-row">
                  <Avatar name={j.company ?? j.title} tone="sky" />
                  <div className="find-title">
                    <h3>
                      <Link className="row-main" href={listingHref(j.id)} onClick={open}>
                        {j.title}
                      </Link>
                    </h3>
                  </div>
                  <div className="find-meta">
                    <p className="find-facts">
                      {j.company && <span className="co-name">{j.company}</span>}
                      {j.company && place ? " · " : ""}
                      {place}
                    </p>
                    {(j.salary || when) && (
                      <p className="sim-when">
                        {j.salary && <span className="pay-pill">{j.salary}</span>}
                        {when && <span className="hint">Posted {when}</span>}
                      </p>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {state.kind !== "found" && <h2 className="sim-h">{TITLE}</h2>}
      {state.kind === "loading" && <Loading rows={4} />}
      {state.kind === "none" && (
        <section className="card">
          <None title={title} />
        </section>
      )}
      {state.kind === "failed" && (
        <section className="card">
          <Failed text={state.text} onRetry={onRetry} />
        </section>
      )}
      {state.kind === "unavailable" && (
        <section className="card" data-testid="similar-unavailable">
          <p className="muted">Similar jobs are not available right now. Everything else on this page works as usual.</p>
        </section>
      )}
    </div>
  );
}
