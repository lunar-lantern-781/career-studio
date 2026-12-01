"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { ApiError, api, describeError } from "@/lib/api";
import { pages, relativeDay } from "@/lib/format";
import type { Paged, ResumeSummary } from "@/lib/types";
import { AppShell } from "./AppShell";
import { CreateResumeDialog } from "./CreateResumeDialog";
import { ConfirmDialog, Dialog } from "./Dialog";
import { downloadUrl } from "@/lib/download";
import { Menu, type MenuItem } from "./Menu";

type View = "active" | "archived";
type Sort = "updated" | "name";
const PAGE_SIZE = 20;

type LoadState =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; data: Paged<ResumeSummary> };

/** Screen A — resume library. */
export function ResumeLibrary({ createOpen }: { createOpen: boolean }) {
  const router = useRouter();
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<Sort>("updated");
  const [view, setView] = useState<View>("active");
  const [page, setPage] = useState(1);
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [reloadToken, setReloadToken] = useState(0);
  const [toast, setToast] = useState<{ text: string; error?: boolean } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<ResumeSummary | null>(null);
  const [deleting, setDeleting] = useState<ResumeSummary | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Debounce typing so each keystroke is not a request.
  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    const controller = new AbortController();
    setState((s) => (s.kind === "ready" ? s : { kind: "loading" }));
    api
      .listResumes({ search, sort, status: view, page, pageSize: PAGE_SIZE }, controller.signal)
      .then((r) => setState({ kind: "ready", data: r.data }))
      .catch((e: unknown) => {
        if (!controller.signal.aborted) setState({ kind: "error", message: describeError(e) });
      });
    return () => controller.abort();
  }, [search, sort, view, page, reloadToken]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(t);
  }, [toast]);

  const reload = useCallback(() => setReloadToken((n) => n + 1), []);

  const run = async (resume: ResumeSummary, action: () => Promise<unknown>, done: string) => {
    setBusyId(resume.id);
    try {
      await action();
      setToast({ text: done });
      reload();
    } catch (e) {
      setToast({ text: describeError(e), error: true });
    } finally {
      setBusyId(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await api.deleteResume(deleting.id);
      setToast({ text: `“${deleting.name}” was permanently deleted.` });
      setDeleting(null);
      reload();
    } catch (e) {
      setDeleteError(describeError(e));
    } finally {
      setDeleteBusy(false);
    }
  };

  const data = state.kind === "ready" ? state.data : null;
  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const filtered = search.length > 0;

  return (
    <AppShell>
      <div className="page-head">
        <h1>My resumes</h1>
        <Link className="btn btn-primary" href="/resumes/new">
          + New resume
        </Link>
      </div>

      <div className="toolbar">
        <div className="field grow">
          <label htmlFor="search">Search resumes</label>
          <input
            id="search"
            type="search"
            className="input"
            placeholder="Name or target role"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="sort">Sort</label>
          <select
            id="sort"
            className="select"
            value={sort}
            onChange={(e) => {
              setSort(e.target.value as Sort);
              setPage(1);
            }}
          >
            <option value="updated">Last edited</option>
            <option value="name">Name</option>
          </select>
        </div>
        <div className="tabs" role="group" aria-label="Show">
          {(["active", "archived"] as const).map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => {
                setView(v);
                setPage(1);
                setState({ kind: "loading" });
              }}
            >
              {v === "active" ? "Active" : "Archived"}
            </button>
          ))}
        </div>
      </div>

      <section aria-label={view === "active" ? "Resumes" : "Archived resumes"} aria-busy={state.kind === "loading"}>
        {state.kind === "loading" && (
          <div role="status">
            <span className="sr-only">Loading resumes…</span>
            <div className="resume-list" aria-hidden="true">
              <div className="skeleton" />
              <div className="skeleton" />
              <div className="skeleton" />
            </div>
          </div>
        )}

        {state.kind === "error" && (
          <div className="notice error" role="alert">
            <div>
              <strong>Your resumes could not be loaded.</strong>
              <p>{state.message}</p>
            </div>
            <div className="actions">
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setState({ kind: "loading" });
                  reload();
                }}
              >
                Retry
              </button>
            </div>
          </div>
        )}

        {data && data.total === 0 && (
          <div className="empty">
            {filtered ? (
              <>
                <h2>No resumes match “{search}”</h2>
                <button type="button" className="btn" onClick={() => setSearchInput("")}>
                  Clear search
                </button>
              </>
            ) : view === "archived" ? (
              <>
                <h2>No archived resumes</h2>
                <p className="muted">Archived resumes are kept here until you restore or delete them.</p>
              </>
            ) : (
              <>
                <h2>Create your first resume</h2>
                <p className="muted">Start from a blank, ATS-friendly template and export to DOCX or PDF.</p>
                <Link className="btn btn-primary" href="/resumes/new">
                  + New resume
                </Link>
              </>
            )}
          </div>
        )}

        {data && data.total > 0 && (
          <>
            <ul className="resume-list">
              {data.items.map((r) => (
                <ResumeRow
                  key={r.id}
                  resume={r}
                  busy={busyId === r.id}
                  onDuplicate={() => run(r, () => api.duplicateResume(r.id), `Created “${r.name} (copy)”.`)}
                  onArchive={() => run(r, () => api.archiveResume(r.id), `“${r.name}” was archived. Find it under Archived.`)}
                  onRestore={() => run(r, () => api.restoreResume(r.id), `“${r.name}” was restored.`)}
                  onRename={() => setRenaming(r)}
                  onDelete={() => {
                    setDeleteError(null);
                    setDeleting(r);
                  }}
                />
              ))}
            </ul>
            <div className="pager">
              <span className="muted">
                {data.total === 1 ? "1 resume" : `${data.total} resumes`}
                {totalPages > 1 ? ` · Page ${data.page} of ${totalPages}` : ""}
              </span>
              {totalPages > 1 && (
                <span className="row-actions">
                  <button type="button" className="btn btn-sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                    Previous
                  </button>
                  <button type="button" className="btn btn-sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
                    Next
                  </button>
                </span>
              )}
            </div>
          </>
        )}
      </section>

      <div className="toast-region" role="status" aria-live="polite">
        {toast && <div className={`toast${toast.error ? " notice error" : ""}`}>{toast.text}</div>}
      </div>

      <CreateResumeDialog open={createOpen} onClose={() => router.push("/resumes")} />

      <RenameDialog
        resume={renaming}
        onClose={() => setRenaming(null)}
        onRenamed={(name) => {
          setRenaming(null);
          setToast({ text: `Renamed to “${name}”.` });
          reload();
        }}
        onStale={() => {
          setRenaming(null);
          setToast({ text: "That resume changed elsewhere. The list has been refreshed — try again.", error: true });
          reload();
        }}
      />

      <ConfirmDialog
        open={deleting !== null}
        title="Delete permanently?"
        danger
        busy={deleteBusy}
        error={deleteError}
        confirmLabel="Delete permanently"
        message={
          <p>
            “{deleting?.name}”, all of its saved versions and its exported files will be deleted. This cannot be undone.
          </p>
        }
        onConfirm={confirmDelete}
        onClose={() => setDeleting(null)}
      />
    </AppShell>
  );
}

interface RowProps {
  resume: ResumeSummary;
  busy: boolean;
  onDuplicate: () => void;
  onArchive: () => void;
  onRestore: () => void;
  onRename: () => void;
  onDelete: () => void;
}

function ResumeRow({ resume: r, busy, onDuplicate, onArchive, onRestore, onRename, onDelete }: RowProps) {
  const archived = r.status === "archived";
  const exportInfo = r.latestExport;

  const more: MenuItem[] = [{ label: "Rename", onSelect: onRename }];
  if (!archived) more.push({ label: "Archive", onSelect: onArchive });
  more.push({ label: "Download Word (.docx)", href: downloadUrl(r.id, "docx") }, { label: "Download PDF", href: downloadUrl(r.id, "pdf") });
  for (const a of exportInfo?.artifacts ?? []) {
    more.push({
      label: `Download latest ${a.format.toUpperCase()}${exportInfo && exportInfo.revisionNo !== r.revisionNo ? " (earlier version)" : ""}`,
      href: api.artifactUrl(a.id),
    });
  }
  if (archived) more.push({ label: "Delete permanently…", onSelect: onDelete, danger: true });

  return (
    <li className="resume-row" aria-busy={busy}>
      <div className="info">
        {archived ? (
          <span className="name">{r.name}</span>
        ) : (
          <Link className="name" href={`/resumes/${r.id}/edit`}>
            {r.name}
          </Link>
        )}
        <div className="meta">
          <span className="badge">{archived ? "Archived" : "Draft"}</span>
          {r.targetRole && <span>{r.targetRole}</span>}
          {exportInfo?.pageCount ? <span>{pages(exportInfo.pageCount)}</span> : null}
          <span>Updated {relativeDay(r.updatedAt)}</span>
        </div>
      </div>
      <div className="row-actions">
        {archived ? (
          <button type="button" className="btn btn-sm" onClick={onRestore} disabled={busy}>
            Restore<span className="sr-only"> {r.name}</span>
          </button>
        ) : (
          <>
            <Link className="btn btn-sm" href={`/resumes/${r.id}/edit`}>
              Edit<span className="sr-only"> {r.name}</span>
            </Link>
            <button type="button" className="btn btn-sm" onClick={onDuplicate} disabled={busy}>
              Duplicate<span className="sr-only"> {r.name}</span>
            </button>
          </>
        )}
        <Menu label={`More actions for ${r.name}`} items={more}>
          More
        </Menu>
      </div>
    </li>
  );
}

interface RenameProps {
  resume: ResumeSummary | null;
  onClose: () => void;
  onRenamed: (name: string) => void;
  onStale: () => void;
}

function RenameDialog({ resume, onClose, onRenamed, onStale }: RenameProps) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!resume) return;
    setName(resume.name);
    setError(null);
    setBusy(false);
    queueMicrotask(() => inputRef.current?.select());
  }, [resume]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!resume || busy) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Enter a name for this resume.");
      inputRef.current?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.patchResume(resume.id, { name: trimmed }, `"${resume.etag}"`);
      onRenamed(trimmed);
    } catch (err) {
      if (err instanceof ApiError && err.status === 412) return onStale();
      setError(err instanceof ApiError && err.errors.name?.[0] ? err.errors.name[0] : describeError(err));
      setBusy(false);
    }
  };

  return (
    <Dialog open={resume !== null} title="Rename resume" onClose={onClose} dismissible={!busy}>
      <form onSubmit={submit} noValidate>
        <div className="dialog-body">
          <div className="field">
            <label htmlFor="rename-name">Resume name</label>
            <input
              id="rename-name"
              ref={inputRef}
              className="input"
              value={name}
              maxLength={200}
              onChange={(e) => setName(e.target.value)}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "rename-error" : undefined}
              autoComplete="off"
            />
            {error && (
              <p id="rename-error" className="field-msg error" role="alert">
                <span className="tag">Error:</span> {error}
              </p>
            )}
          </div>
        </div>
        <div className="dialog-foot">
          <button type="button" className="btn" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? "Saving…" : "Rename"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
