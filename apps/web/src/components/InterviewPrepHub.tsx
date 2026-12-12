"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { hasAccount } from "@/lib/account";
import { api, describeError } from "@/lib/api";
import { dayAndTime } from "@/lib/library";
import { STAGE_LABELS, stageOf, type PositionForm, type PositionSummary } from "@/lib/jobs";
import { AppShell } from "./AppShell";
import { EMPTY_PREPARE, PrepareNew } from "./PrepareNew";
import { useSession } from "./Session";

const TABS = [
  { id: "new", label: "New preparation" },
  { id: "mine", label: "My preparations" },
] as const;
type Tab = (typeof TABS)[number]["id"];

type LoadState = { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready"; items: PositionSummary[] };

/**
 * Interview prep, a place of its own in the bar: prepare for any pasted job, and find every preparation
 * already made. The two are tabs, so neither is below the other. A preparation belongs to its job, which is
 * kept under My jobs; this page starts one and lists them, and the job's own page shows it.
 */
export function InterviewPrepHub() {
  const session = useSession();
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("new");
  const [form, setForm] = useState<PositionForm>(EMPTY_PREPARE);
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [reloadToken, setReloadToken] = useState(0);
  const tabRefs = useRef<Partial<Record<Tab, HTMLButtonElement | null>>>({});

  // Without an account there are no kept jobs to prepare for: the preview on Find jobs is the place.
  const visitor = session !== null && session.mode === "accounts" && !hasAccount(session);
  const ready = session !== null && !visitor;
  useEffect(() => {
    if (visitor) router.replace("/find-jobs#prepare");
  }, [visitor, router]);

  useEffect(() => {
    if (window.location.hash === "#mine") setTab("mine");
  }, []);

  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    setState((s) => (s.kind === "ready" ? s : { kind: "loading" }));
    api
      .listPositions(controller.signal)
      .then((r) => setState({ kind: "ready", items: r.data.items.filter((p) => p.hasPrep === true) }))
      .catch((e: unknown) => {
        if (!controller.signal.aborted) setState({ kind: "error", message: describeError(e) });
      });
    return () => controller.abort();
  }, [ready, reloadToken]);

  if (!ready) return <AppShell>{null}</AppShell>;

  const choose = (next: Tab, focus = false) => {
    setTab(next);
    window.history.replaceState(null, "", next === "mine" ? "#mine" : window.location.pathname);
    if (focus) tabRefs.current[next]?.focus();
  };
  const onTabKey = (e: KeyboardEvent) => {
    if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    choose(e.key === "Home" ? "new" : e.key === "End" ? "mine" : tab === "new" ? "mine" : "new", true);
  };

  return (
    <AppShell>
      <div className="page-head">
        <div>
          <h1>Interview prep</h1>
          <p className="muted">Get ready for an interview for any job: what the role expects, what to study, and the questions you are likely to be asked.</p>
        </div>
      </div>

      <div className="job-tabs" role="tablist" aria-label="Interview prep" onKeyDown={onTabKey}>
        {TABS.map((t) => (
          <button
            key={t.id}
            ref={(el) => {
              tabRefs.current[t.id] = el;
            }}
            type="button"
            role="tab"
            id={`prep-tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={`prep-panel-${t.id}`}
            tabIndex={tab === t.id ? 0 : -1}
            onClick={() => choose(t.id)}
          >
            {t.label}
            {t.id === "mine" && state.kind === "ready" && <span className="tab-note">{state.items.length}</span>}
          </button>
        ))}
      </div>

      <div className="profile tab-panel" role="tabpanel" id="prep-panel-new" aria-labelledby="prep-tab-new" hidden={tab !== "new"}>
        <PrepareNew form={form} onForm={setForm} />
      </div>

      <div className="profile tab-panel" role="tabpanel" id="prep-panel-mine" aria-labelledby="prep-tab-mine" hidden={tab !== "mine"}>
        <section className="card" aria-labelledby="prep-mine-heading">
          <h2 id="prep-mine-heading">Jobs you have prepared for</h2>
          {state.kind === "loading" && (
            <div role="status" aria-busy="true" aria-label="Loading your preparations">
              <div className="skeleton" />
            </div>
          )}
          {state.kind === "error" && (
            <div className="notice error" role="alert">
              <div>
                <strong>Your preparations could not be loaded.</strong>
                <p>{state.message}</p>
              </div>
              <div className="actions">
                <button type="button" className="btn btn-sm" onClick={() => setReloadToken((n) => n + 1)}>
                  Try again
                </button>
              </div>
            </div>
          )}
          {state.kind === "ready" &&
            (state.items.length === 0 ? (
              <div className="empty">
                <h3>No preparations yet</h3>
                <p className="muted">Paste a job description under New preparation, or choose “Prepare for the interview” on a listing in Find jobs.</p>
                <button type="button" className="btn" onClick={() => choose("new", true)}>
                  New preparation
                </button>
              </div>
            ) : (
              <ul className="resume-list" aria-label="Your preparations">
                {state.items.map((p) => (
                  <li key={p.id} className="resume-row">
                    <div className="info">
                      <Link className="name" href={`/jobs/${p.id}#prepare`}>
                        {p.title}
                      </Link>
                      <div className="meta">
                        {p.clientName && <span>{p.clientName}</span>}
                        <span>Added {dayAndTime(p.createdAt)}</span>
                      </div>
                    </div>
                    <div className="row-actions">
                      <span className="badge">{STAGE_LABELS[stageOf(p)]}</span>
                      <Link className="btn btn-sm" href={`/jobs/${p.id}#prepare`}>
                        Open<span className="sr-only"> the preparation for {p.title}</span>
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            ))}
        </section>
      </div>
    </AppShell>
  );
}
