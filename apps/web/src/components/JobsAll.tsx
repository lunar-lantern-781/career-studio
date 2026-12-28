"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, describeError } from "@/lib/api";
import { relativeDay } from "@/lib/format";
import { versionsLabel, type PositionSummary } from "@/lib/jobs";
import { dayAndTime } from "@/lib/library";
import { invalidateNeeds } from "@/lib/needs";
import {
  Deferred,
  FILTER_LABELS,
  JOB_FILTERS,
  KIND_LABELS,
  countsWithout,
  kindsPresent,
  putBack,
  withStageChange,
  withoutPending,
  rowHref,
  sourceTag,
  without,
  type JobCounts,
  type JobFilter,
  type JobRow,
  type KindOfJob,
} from "@/lib/jobsList";
import { Avatar } from "./Avatar";
import { StageSelect } from "./StageSelect";
import { usePrepareLead } from "./usePrepareLead";

/** Whether the person has typed anything into a field on the page (the search sheet, the paste form): a page change must not throw it away. */
function typedTextOnPage(): boolean {
  const skip = ["hidden", "checkbox", "radio", "button", "submit", "file", "range", "color"];
  return [...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea")].some((el) => !el.disabled && !skip.includes((el as HTMLInputElement).type) && el.value.trim() !== "");
}

const PAGE_SIZE = 50;
const UNDO_MS = 6000;
const NO_COUNTS: JobCounts = { all: 0, search: 0, email: 0, saved: 0, closed: 0 };

type Load = { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready" };
/** One line under the list: a job that is going (Undo takes it back) or a lead / listing set aside (Undo restores it). */
type Said = { id: string; text: string; undo: () => void; also?: { label: string; run: () => void } };

/**
 * The one Jobs list (Sprint 04b, story 3): jobs, job emails not yet added, and opened search results, from one read.
 * A row opens the job; a job's stage is changed on the row; Delete waits out an Undo window before it is sent (and is sent when the page is left).
 * Nothing here sends mail: "Tailor & draft reply" leaves a draft in Gmail, and Send is on the job's Reply tab.
 */
export function JobsAll({ onSearch, details, note }: { onSearch: () => void; /** How analysis is done (one line, under the filters). */ note?: string; /** What the person's jobs already carry (versions, match), from the positions read; never made up for a row without it. */ details?: ReadonlyMap<string, PositionSummary> }) {
  const router = useRouter();
  const [filter, setFilter] = useState<JobFilter>("all");
  const [kind, setKind] = useState<KindOfJob | null>(null);
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [rows, setRows] = useState<JobRow[]>([]);
  const [counts, setCounts] = useState<JobCounts>(NO_COUNTS);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [more, setMore] = useState<"idle" | "busy" | "error">("idle");
  const [kinds, setKinds] = useState<KindOfJob[]>([]);
  const [said, setSaid] = useState<Said[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const deferred = useRef(new Deferred(UNDO_MS));
  const withResumes = useRef(new Set<string>());
  const rowsRef = useRef<JobRow[]>([]);
  rowsRef.current = rows;
  const countsRef = useRef(counts);
  countsRef.current = counts;
  const totalRef = useRef(total);
  totalRef.current = total;
  const pageRef = useRef(page);
  pageRef.current = page;
  /** Which list the rows belong to: a read that answers after the filter changed is dropped. */
  const generation = useRef(0);
  /** Deletes still inside their Undo window (the server still lists them; the person does not). */
  const pending = useRef(new Map<string, JobRow>());
  /** Rows the server has dropped since the pages in hand were read (a delete that ran, a job set aside): the next page then starts later than it should. */
  const removedOnServer = useRef(0);

  // The reply is ready: open it, unless the person is typing something that leaving would throw away; then "Open the reply" is offered on the row.
  const prepare = usePrepareLead((_leadId, positionId) => {
    if (!typedTextOnPage()) router.push(`/jobs/${positionId}#reply`);
  });

  // The first page, again whenever the filter or kind changes (or after a change that moves rows between filters).
  useEffect(() => {
    const controller = new AbortController();
    generation.current += 1;
    removedOnServer.current = 0;
    api
      .getJobs({ filter, kind, pageSize: PAGE_SIZE }, controller.signal)
      .then((r) => {
        const read = withoutPending({ counts: r.data.counts, total: r.data.total }, [...pending.current.values()], filter, kind);
        setRows(r.data.items.filter((i) => !deferred.current.has(i.key)));
        setCounts(read.counts);
        setTotal(read.total);
        setPage(r.data.page);
        setHasMore(r.data.hasMore);
        setMore("idle");
        if (kind === null) setKinds(kindsPresent(r.data.items));
        setLoad({ kind: "ready" });
      })
      .catch((e: unknown) => {
        if (!controller.signal.aborted) setLoad({ kind: "error", message: describeError(e) });
      });
    return () => controller.abort();
  }, [filter, kind, reloadToken]);

  /** Reads of the list that depend on the pages in hand (Load more, and the re-read after a change) run one after the other: side by side, one would skip a page. */
  const reads = useRef<Promise<unknown>>(Promise.resolve());
  const inOrder = (read: () => Promise<void>) => {
    const run = reads.current.then(read, read);
    reads.current = run.catch(() => undefined);
    return run;
  };

  const loadMore = () => {
    setMore("busy");
    const asked = generation.current; // the list this press belongs to, taken now and not when the read gets its turn
    return inOrder(() => readMore(asked));
  };
  const readMore = async (mine: number) => {
    if (mine !== generation.current) return; // the list was replaced while this waited its turn
    const page = pageRef.current;
    try {
      // When the server has dropped rows since the pages in hand were read, the next page starts later than it should: the last page is read
      // again first, so the rows that slid up into it are not skipped (rows already shown are left out below).
      const slid = removedOnServer.current > 0 ? (await api.getJobs({ filter, kind, page, pageSize: PAGE_SIZE })).data.items : [];
      const r = (await api.getJobs({ filter, kind, page: page + 1, pageSize: PAGE_SIZE })).data;
      if (mine !== generation.current) return; // the filter changed meanwhile: these rows belong to the old list
      removedOnServer.current = 0;
      setRows((all) => {
        const seen = new Set(all.map((o) => o.key));
        const added: JobRow[] = [];
        for (const n of [...slid, ...r.items]) if (!seen.has(n.key) && !deferred.current.has(n.key)) (seen.add(n.key), added.push(n));
        return [...all, ...added];
      });
      pageRef.current = r.page; // the next read in line starts from here, before this component draws again
      setPage(r.page);
      setHasMore(r.hasMore);
      setMore("idle");
    } catch {
      if (mine === generation.current) setMore("error");
    }
  };

  // After a change that can move a row between filters: the pages in hand are read again (all of them, so the list does not fall back to the first 50).
  const refresh = () => {
    const asked = generation.current;
    return inOrder(() => readAgain(asked));
  };
  const readAgain = async (mine: number) => {
    if (mine !== generation.current) return;
    try {
      const items: JobRow[] = [];
      let last = null;
      for (let p = 1; p <= pageRef.current; p++) {
        last = (await api.getJobs({ filter, kind, page: p, pageSize: PAGE_SIZE })).data;
        items.push(...last.items);
      }
      if (mine !== generation.current || !last) return;
      const read = withoutPending({ counts: last.counts, total: last.total }, [...pending.current.values()], filter, kind);
      removedOnServer.current = 0;
      setRows(items.filter((i) => !deferred.current.has(i.key)));
      setCounts(read.counts);
      setTotal(read.total);
      setHasMore(last.hasMore);
    } catch {
      // The row already shows the change; the next read puts anything else right.
    }
  };

  // A delete that is waiting is sent when the page is left (closed, or another page of the app is opened): it is not lost. Switching to another
  // browser tab is not leaving: the Undo window keeps running.
  useEffect(() => {
    const d = deferred.current;
    const leave = () => void d.flush(true);
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("pagehide", leave);
      leave();
    };
  }, []);

  const say = useCallback((s: Said) => setSaid((all) => [...all.filter((x) => x.id !== s.id), s]), []);
  const unsay = useCallback((id: string) => setSaid((all) => all.filter((x) => x.id !== id)), []);

  const remove = (row: JobRow) => {
    const index = rowsRef.current.findIndex((r) => r.key === row.key);
    setRows((all) => without(all, row.key));
    setCounts((c) => countsWithout(c, row));
    setTotal((t) => Math.max(0, t - 1));
    setProblem(null);
    const restore = () => {
      setRows((all) => putBack(all, row, index));
      setCounts((c) => ({ ...c, all: c.all + 1, search: c.search + (row.source === "search" ? 1 : 0), email: c.email + (row.source === "email" ? 1 : 0), saved: c.saved + (row.kind === "position" && row.stage === "saved" ? 1 : 0), closed: c.closed + (row.kind === "position" && row.stage === "closed" ? 1 : 0) }));
      setTotal((t) => t + 1);
      unsay(row.key);
    };
    if (row.kind === "position" && row.positionId) {
      const id = row.positionId;
      const resumes = details?.get(id)?.resumeCount ?? 0;
      const noun = resumes === 1 ? "its resume" : `its ${resumes} resumes`;
      pending.current.set(row.key, row);
      const undo = () => {
        if (deferred.current.undo(row.key)) {
          pending.current.delete(row.key);
          withResumes.current.delete(row.key);
          restore();
        }
      };
      const kept: Said = {
        id: row.key,
        text: `“${row.title}” was deleted.${resumes > 0 ? ` ${resumes === 1 ? "Its resume is" : `Its ${resumes} resumes are`} kept.` : ""}`,
        undo,
        also:
          resumes > 0
            ? {
                label: "Delete the resumes too",
                run: () => {
                  // Once the DELETE has been sent (it is in flight) there is nothing left to change: the button does nothing.
                  if (!deferred.current.has(row.key)) return;
                  withResumes.current.add(row.key);
                  say({ id: row.key, text: `“${row.title}” was deleted with ${noun}.`, undo });
                },
              }
            : undefined,
      };
      say(kept);
      deferred.current.schedule(
        row.key,
        (leaving) => api.deletePosition(id, withResumes.current.delete(row.key), leaving).then(() => undefined),
        (e) => {
          pending.current.delete(row.key);
          unsay(row.key);
          if (e) {
            restore();
            setProblem(`“${row.title}” could not be deleted. ${describeError(e)}`);
          } else {
            removedOnServer.current += 1;
            invalidateNeeds();
          }
        },
      );
      return;
    }
    // A job email or a search result: set aside now (the server keeps it), and Undo brings it back.
    const back = async () => {
      try {
        if (row.kind === "lead" && row.leadId) await api.dismissJobLead(row.leadId, false);
        else if (row.listingId) await api.dismissListing(row.listingId, true);
        restore();
      } catch (e) {
        setProblem(`“${row.title}” could not be brought back. ${describeError(e)}`);
      }
    };
    void (async () => {
      try {
        if (row.kind === "lead" && row.leadId) await api.dismissJobLead(row.leadId, true);
        else if (row.listingId) await api.dismissListing(row.listingId);
        removedOnServer.current += 1;
        say({ id: row.key, text: `“${row.title}” is set aside.`, undo: () => void back() });
        invalidateNeeds();
      } catch (e) {
        restore();
        setProblem(`“${row.title}” could not be set aside. ${describeError(e)}`);
      }
    })();
  };

  // A job email opens as a job: it is added (kept) the moment it is acted on, then its page opens.
  const openLead = async (row: JobRow) => {
    if (!row.leadId || opening) return;
    setOpening(row.key);
    setProblem(null);
    try {
      const added = (await api.addJobLead(row.leadId)).data;
      if (!added.positionId) throw new Error("The job could not be opened.");
      router.push(`/jobs/${added.positionId}`);
    } catch (e) {
      setProblem(describeError(e));
      setOpening(null);
    }
  };

  const chosen = (f: JobFilter) => {
    setLoad({ kind: "loading" });
    setKind(null);
    setFilter(f);
  };

  const rowView = (row: JobRow) => {
    const href = rowHref(row);
    const view = prepare.views[row.leadId ?? ""];
    const running = view?.kind === "running";
    const title = (
      <>
        {row.isNew && (
          <>
            <span className="job-dot" aria-hidden="true" />
            <span className="sr-only">New: </span>
          </>
        )}
        {row.title}
      </>
    );
    const detail = row.positionId ? details?.get(row.positionId) : undefined;
    const when = row.source === "email" ? "Received" : row.kind === "listing" ? "Opened" : "Added";
    return (
      <li key={row.key} className="resume-row is-row job-row" data-testid={`job-row-${row.kind}`} data-new={row.isNew ? "true" : undefined}>
        <Avatar name={row.company ?? row.title} tone={row.source === "email" ? "butter" : row.source === "search" ? "sky" : "plain"} />
        <div className="info">
          {href ? (
            <Link className="name row-main" href={href}>
              {title}
            </Link>
          ) : (
            <button type="button" className="name row-main job-open" onClick={() => void openLead(row)} aria-busy={opening === row.key}>
              {title}
            </button>
          )}
          <div className="meta">
            {row.company && <span>{row.company}</span>}
            {row.location && <span>{row.location}</span>}
            <span className="job-source" data-testid="job-source">{sourceTag(row)}</span>
            <span>{detail ? `Added ${dayAndTime(detail.createdAt)}` : `${when} ${relativeDay(row.at)}`}</span>
            {detail && <span>{versionsLabel(detail, dayAndTime)}</span>}
            {row.kindOfJob && <span data-testid="job-kind">{KIND_LABELS[row.kindOfJob]}</span>}
            {row.hasTailored && <span>Resume tailored</span>}
            {row.hasReply && <span>Reply written</span>}
          </div>
        </div>
        <div className="row-actions">
          {row.kind === "position" && row.positionId && row.stage && (
            <StageSelect
              positionId={row.positionId}
              title={row.title}
              value={row.stage}
              onChanged={(stage) => {
                // The row changes at once (and leaves the list if it no longer belongs to the filter); the pages in hand are then read again
                // quietly, so the counts are the server's. The list does not fall back to its first page.
                invalidateNeeds();
                const next = withStageChange({ rows: rowsRef.current, counts: countsRef.current, total: totalRef.current }, row.key, stage, filter, kind);
                setRows(next.rows);
                setCounts(next.counts);
                setTotal(next.total);
                void refresh();
              }}
            />
          )}
          {detail && (detail.analysis ? <span className="badge score-badge">{detail.analysis.matchScore}% match</span> : <span className="badge">Not analyzed</span>)}
          {row.kind === "lead" && row.leadId && (
            <button type="button" className="btn btn-sm" disabled={running} aria-busy={running} onClick={() => void prepare.start(row.leadId!)} data-testid="tailor-draft">
              {running ? "Working…" : "Tailor & draft reply"}
              <span className="sr-only"> ({row.title})</span>
            </button>
          )}
          <button type="button" className={`btn btn-sm${row.kind === "position" ? " btn-quiet job-delete" : ""}`} disabled={running} onClick={() => remove(row)} data-testid="job-remove">
            {row.kind === "position" ? "Delete" : "Not for me"}
            <span className="sr-only"> {row.title}</span>
          </button>
        </div>
        {view && view.kind !== "idle" && (
          <div className="job-progress" role="status" data-testid="prepare-status">
            {view.kind === "running" && (
              <p>
                <strong>{view.line}.</strong> Tailoring your resume and drafting the reply. This takes about a minute. Nothing is sent.
              </p>
            )}
            {view.kind === "failed" && (
              <p>
                <strong>The reply was not prepared.</strong> {view.message}{" "}
                {view.needsResume ? (
                  <Link href="/me/profile">Add your resume</Link>
                ) : (
                  <button type="button" className="btn btn-sm" onClick={() => void prepare.start(row.leadId!)}>
                    Try again<span className="sr-only"> ({row.title})</span>
                  </button>
                )}
              </p>
            )}
            {view.kind === "done" && view.positionId && (
              <p>
                <strong>The reply is ready.</strong> Nothing is sent.{" "}
                <Link className="btn btn-sm" href={`/jobs/${view.positionId}#reply`} data-testid="open-reply">
                  Open the reply<span className="sr-only"> ({row.title})</span>
                </Link>
              </p>
            )}
            {view.kind === "busy" && (
              <p>
                <strong>Another email is being prepared.</strong> Wait for it to finish, then try again.{" "}
                <button type="button" className="btn btn-sm" onClick={() => void prepare.start(row.leadId!)}>
                  Try again<span className="sr-only"> ({row.title})</span>
                </button>
              </p>
            )}
            {view.kind === "lost" && (
              <p>
                <strong>The preparation was interrupted.</strong> Start it again, or check the job: it may be ready.{" "}
                <button type="button" className="btn btn-sm" onClick={() => void prepare.start(row.leadId!)}>
                  Start again<span className="sr-only"> ({row.title})</span>
                </button>
              </p>
            )}
          </div>
        )}
      </li>
    );
  };

  const allEmpty = load.kind === "ready" && counts.all === 0 && filter === "all" && kind === null;
  return (
    <div className="jobs-all" data-testid="jobs-all">
      {!allEmpty && (
      <div className="job-filters" role="group" aria-label="Show">
        {JOB_FILTERS.map((f) => (
          <button key={f} type="button" className="chip" aria-pressed={filter === f} onClick={() => chosen(f)} data-testid={`filter-${f}`}>
            {FILTER_LABELS[f]} {(load.kind !== "loading" || counts.all > 0) && <span className="job-count">{counts[f]}</span>}
          </button>
        ))}
      </div>
      )}
      {kinds.length > 0 && (
        <div className="job-filters" role="group" aria-label="Kind of job">
          {kinds.map((k) => (
            <button key={k} type="button" className="chip" aria-pressed={kind === k} onClick={() => setKind(kind === k ? null : k)} data-testid={`kind-${k}`}>
              {KIND_LABELS[k]}
            </button>
          ))}
        </div>
      )}

      {note && <p className="hint">{note}</p>}
      <div className="job-said" role="status" aria-live="polite">
        {said.map((s) => (
          <p key={s.id}>
            {s.text}{" "}
            <button type="button" className="btn btn-sm" onClick={s.undo} data-testid="job-undo">
              Undo<span className="sr-only"> delete</span>
            </button>
            {s.also && (
              <>
                {" "}
                <button type="button" className="btn btn-sm" onClick={s.also.run} data-testid="job-delete-resumes">
                  {s.also.label}
                </button>
              </>
            )}
          </p>
        ))}
      </div>
      {problem && (
        <p className="field-msg error" role="alert">
          <span className="tag">Error:</span> {problem}
        </p>
      )}

      {load.kind === "loading" && (
        <div role="status" aria-busy="true" aria-label="Loading your jobs">
          <div className="skeleton" />
        </div>
      )}
      {load.kind === "error" && (
        <div className="notice error" role="alert">
          <div>
            <strong>Your jobs could not be loaded.</strong>
            <p>{load.message}</p>
          </div>
          <div className="actions">
            <button type="button" className="btn btn-sm" onClick={() => setReloadToken((n) => n + 1)}>
              Try again
            </button>
          </div>
        </div>
      )}
      {load.kind === "ready" && allEmpty && (
        <div className="empty" data-testid="jobs-empty">
          <h3>No jobs yet</h3>
          <p className="muted">Search for openings, or paste a job to tailor your resume to it.</p>
          <button type="button" className="btn" onClick={onSearch} data-testid="empty-search">
            Search for jobs
          </button>
        </div>
      )}
      {load.kind === "ready" && !allEmpty && rows.length === 0 && (
        <div className="empty" data-testid="jobs-none">
          <h3>Nothing here</h3>
          <p className="muted">No jobs match this filter.</p>
          <button type="button" className="btn btn-sm" onClick={() => chosen("all")}>
            Show all
          </button>
        </div>
      )}
      {load.kind === "ready" && rows.length > 0 && (
        <>
          <ul className="resume-list" aria-label="Your positions">
            {rows.map(rowView)}
          </ul>
          {hasMore && (
            <div className="job-more">
              <p className="hint" role="status">
                Showing {rows.length} of {total}.
                {more === "error" ? " The next jobs could not be loaded." : ""}
              </p>
              <button type="button" className="btn" disabled={more === "busy"} aria-busy={more === "busy"} onClick={() => void loadMore()} data-testid="load-more">
                {more === "busy" ? "Loading…" : more === "error" ? "Try again" : "Load more"}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
