// The one Jobs list (Sprint 04b, story 3): types from GET /jobs, the filters, and the small pure pieces the list needs.
// Contract: .squadwright/sprints/sprint-04b/build-notes-backend.md ("Jobs list and email one-action (backend)").
import type { Stage } from "./jobs";

export const JOB_FILTERS = ["all", "search", "email", "saved", "closed"] as const;
export type JobFilter = (typeof JOB_FILTERS)[number];
export const FILTER_LABELS: Record<JobFilter, string> = { all: "All", search: "Search", email: "Email", saved: "Saved", closed: "Closed" };

export type KindOfJob = "direct" | "vendor" | "government";
export const KIND_LABELS: Record<KindOfJob, string> = { direct: "Direct employer", vendor: "Vendor", government: "Government" };

export interface JobRow {
  key: string;
  kind: "position" | "lead" | "listing";
  positionId: string | null;
  leadId: string | null;
  listingId: string | null;
  title: string;
  company: string | null;
  location: string | null;
  source: "search" | "email" | "pasted";
  sourceLabel: string | null;
  stage: Stage | null;
  pipeline: string | null;
  isNew: boolean;
  dismissed: boolean;
  kindOfJob: KindOfJob | null;
  at: string;
  hasTailored: boolean;
  hasReply: boolean;
}

export interface JobCounts {
  all: number;
  search: number;
  email: number;
  saved: number;
  closed: number;
}

export interface JobList {
  items: JobRow[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
  counts: JobCounts;
}

/** Where a row opens: a job's page, or (for a lead / listing) the first step that makes it openable. */
export function rowHref(row: JobRow): string | null {
  if (row.positionId) return `/jobs/${row.positionId}`;
  if (row.kind === "listing" && row.listingId) return `/jobs/search/${encodeURIComponent(row.listingId)}`;
  return null;
}

/** The tag that says where a row came from. Never invented: a missing label falls back to the plain source. */
export function sourceTag(row: Pick<JobRow, "source" | "sourceLabel">): string {
  if (row.source === "pasted") return "Pasted";
  if (row.source === "email") return row.sourceLabel?.trim() ? `Email · ${row.sourceLabel.trim()}` : "Email";
  return row.sourceLabel?.trim() ? `Search · ${row.sourceLabel.trim()}` : "Search";
}

/** The kinds that appear on this list (a chip is offered only for a kind some row has; none is made up). */
export function kindsPresent(rows: readonly Pick<JobRow, "kindOfJob">[]): KindOfJob[] {
  const seen = new Set<KindOfJob>();
  for (const r of rows) if (r.kindOfJob) seen.add(r.kindOfJob);
  return (Object.keys(KIND_LABELS) as KindOfJob[]).filter((k) => seen.has(k));
}

export const without = (rows: readonly JobRow[], key: string): JobRow[] => rows.filter((r) => r.key !== key);

/** Puts a row back where it was (by position in the list), for Undo. */
export function putBack(rows: readonly JobRow[], row: JobRow, index: number): JobRow[] {
  if (rows.some((r) => r.key === row.key)) return [...rows];
  const next = [...rows];
  next.splice(Math.min(Math.max(index, 0), next.length), 0, row);
  return next;
}

/** Counts shown on the filters after one row leaves (before the next read of the list). */
export function countsWithout(counts: JobCounts, row: Pick<JobRow, "source" | "stage" | "kind">): JobCounts {
  const c = { ...counts, all: Math.max(0, counts.all - 1) };
  if (row.source === "search") c.search = Math.max(0, c.search - 1);
  if (row.source === "email") c.email = Math.max(0, c.email - 1);
  if (row.kind === "position" && row.stage === "saved") c.saved = Math.max(0, c.saved - 1);
  if (row.kind === "position" && row.stage === "closed") c.closed = Math.max(0, c.closed - 1);
  return c;
}

/** Whether a row belongs on the list for this filter and kind of job (the server's own rule, for rows already in hand). */
export function matchesFilter(row: Pick<JobRow, "source" | "stage" | "kind" | "kindOfJob">, filter: JobFilter, kind: KindOfJob | null): boolean {
  if (kind && row.kindOfJob !== kind) return false;
  switch (filter) {
    case "all":
      return true;
    case "search":
    case "email":
      return row.source === filter;
    case "saved":
    case "closed":
      return row.kind === "position" && row.stage === filter;
  }
}

/** A read of the list taken while deletes are still waiting out their Undo: the server still counts them, the person no longer sees them. */
export function withoutPending<T extends { counts: JobCounts; total: number }>(read: T, pending: readonly JobRow[], filter: JobFilter, kind: KindOfJob | null): T {
  let counts = read.counts;
  let total = read.total;
  for (const row of pending) {
    counts = countsWithout(counts, row);
    if (matchesFilter(row, filter, kind)) total = Math.max(0, total - 1);
  }
  return { ...read, counts, total };
}

/**
 * A job's stage changed on its row: the row, the Saved / Closed counts and (when the row no longer belongs to the filter) the list
 * are updated in place, so the pages already loaded stay loaded.
 */
export function withStageChange<T extends { rows: JobRow[]; counts: JobCounts; total: number }>(state: T, key: string, stage: Stage, filter: JobFilter, kind: KindOfJob | null): T {
  const old = state.rows.find((r) => r.key === key);
  if (!old || old.stage === stage) return state;
  const next: JobRow = { ...old, stage, pipeline: stage };
  const counts = { ...state.counts };
  if (old.stage === "saved") counts.saved = Math.max(0, counts.saved - 1);
  if (old.stage === "closed") counts.closed = Math.max(0, counts.closed - 1);
  if (stage === "saved") counts.saved += 1;
  if (stage === "closed") counts.closed += 1;
  const stays = matchesFilter(next, filter, kind);
  return { ...state, counts, rows: stays ? state.rows.map((r) => (r.key === key ? next : r)) : without(state.rows, key), total: stays ? state.total : Math.max(0, state.total - 1) };
}

/**
 * Work that waits out an Undo window and then runs once. `undo` cancels it; `flush` runs everything waiting now
 * (the page is being left, so a delete is not silently lost). Timers are injected so tests need no clock.
 */
export class Deferred {
  private waiting = new Map<string, { timer: unknown; run: (leaving: boolean) => Promise<void> }>();
  constructor(
    private readonly windowMs = 6000,
    private readonly setTimer: (fn: () => void, ms: number) => unknown = (fn, ms) => setTimeout(fn, ms),
    private readonly clearTimer: (t: unknown) => void = (t) => clearTimeout(t as ReturnType<typeof setTimeout>),
  ) {}
  schedule(key: string, run: (leaving: boolean) => Promise<void>, onDone?: (error: unknown) => void): void {
    this.cancel(key);
    const fire = (leaving: boolean) => {
      this.waiting.delete(key);
      return run(leaving).then(
        () => onDone?.(null),
        (e: unknown) => onDone?.(e),
      );
    };
    this.waiting.set(key, { timer: this.setTimer(() => void fire(false), this.windowMs), run: fire });
  }
  has(key: string): boolean {
    return this.waiting.has(key);
  }
  get size(): number {
    return this.waiting.size;
  }
  /** Takes it back before it ran. False when it already ran (or was never waiting). */
  undo(key: string): boolean {
    return this.cancel(key);
  }
  private cancel(key: string): boolean {
    const w = this.waiting.get(key);
    if (!w) return false;
    this.clearTimer(w.timer);
    this.waiting.delete(key);
    return true;
  }
  /** Runs everything that is still waiting, now. `leaving` tells the work to use a request that survives the page. */
  async flush(leaving = true): Promise<void> {
    const all = [...this.waiting.entries()];
    for (const [, w] of all) this.clearTimer(w.timer);
    this.waiting.clear();
    await Promise.all(all.map(([, w]) => w.run(leaving)));
  }
}

// ---- Tailor & draft reply (one action for a job email) ----

export type PrepareState = "idle" | "running" | "done" | "failed";
export interface PrepareStatus {
  state: PrepareState;
  step: "job" | "match" | "tailoring" | "reply" | "draft" | null;
  stepNumber: number;
  steps: 5;
  positionId: string | null;
  errorCode: string | null;
  message: string | null;
  startedAt: string | null;
  finishedAt: string | null;
}

export const PREPARE_POLL_MS = 2000;

/** "Step 3 of 5". Never beyond the steps there are, never below the first. */
export function stepLine(s: Pick<PrepareStatus, "stepNumber" | "steps">): string {
  const n = Math.min(Math.max(s.stepNumber || 1, 1), s.steps);
  return `Step ${n} of ${s.steps}`;
}

export type PrepareView =
  | { kind: "idle" }
  | { kind: "running"; line: string; positionId: string | null }
  | { kind: "done"; positionId: string | null }
  | { kind: "failed"; message: string; needsResume: boolean }
  | { kind: "busy" } // another email is being prepared (409 prepare_busy)
  | { kind: "lost" }; // the status was lost (a restart): look in the job, or start again

export function viewOf(s: PrepareStatus): PrepareView {
  if (s.state === "running") return { kind: "running", line: stepLine(s), positionId: s.positionId };
  if (s.state === "done") return { kind: "done", positionId: s.positionId };
  if (s.state === "failed") return { kind: "failed", message: s.message ?? "The reply could not be prepared.", needsResume: s.errorCode === "base_resume_missing" };
  return { kind: "idle" };
}

/** What a poll answer means for the page: `idle` after it was running means the run was lost (the server restarted). */
export function afterPoll(seenRunning: boolean, s: PrepareStatus): PrepareView {
  if (s.state === "idle" && seenRunning) return { kind: "lost" };
  return viewOf(s);
}

/** After this many failed polls in a row the status is treated as lost. */
export const POLL_FAILURES_LIMIT = 3;
