"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ApiError, api, describeError } from "@/lib/api";
import { fetchSourceFile, fileKindOf, sourceFileStatus, type SourceFile } from "@/lib/download";
import { PreviewToggle } from "./DocumentPreview";

type LoadState = { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready"; file: SourceFile | null };

/**
 * The person's own Word file kept with their base resume, so tailored copies keep its formatting.
 * Shows whether one is kept and lets them attach, replace or remove it.
 */
export function OriginalFormat({ resumeId, announce }: { resumeId: string; announce: (message: string) => void }) {
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [reloadToken, setReloadToken] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = useId();

  useEffect(() => {
    const controller = new AbortController();
    setState({ kind: "loading" });
    api
      .getSourceFile(resumeId, controller.signal)
      .then((r) => setState({ kind: "ready", file: r.data.sourceFile }))
      .catch((e: unknown) => {
        if (!controller.signal.aborted) setState({ kind: "error", message: describeError(e) });
      });
    return () => controller.abort();
  }, [resumeId, reloadToken]);

  const attach = async (file: File | undefined) => {
    if (!file || busy) return;
    setError(null);
    setNote(null);
    if (!fileKindOf(file.name)) {
      setError("Choose a Word (.docx) or PDF file.");
      return;
    }
    setBusy(true);
    try {
      const r = await api.attachSourceFile(resumeId, file);
      const kept = r.data.sourceFile;
      setState({ kind: "ready", file: kept });
      const partial = kept.found != null && kept.total != null && kept.found < kept.total;
      const message =
        kept.kind === "pdf"
          ? `${kept.fileName} is kept. A PDF cannot be edited, so tailored copies will use the standard layout.`
          : partial
            ? `${kept.fileName} is kept, but only ${kept.found} of ${kept.total} parts of your base resume were found in it. A tailored copy keeps your formatting only when every change can be placed in the file.`
            : `${kept.fileName} is kept. Tailored copies will keep its formatting.`;
      setNote(message);
      announce(message);
    } catch (e) {
      // A refused file comes back as a field error; its message says why, the general one does not.
      const reason = (e instanceof ApiError && Object.values(e.errors)[0]?.[0]) || describeError(e);
      setError(reason);
      announce(`The file was not kept. ${reason}`);
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const remove = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      await api.removeSourceFile(resumeId);
      setState({ kind: "ready", file: null });
      announce("The file was removed. Tailored copies will use the standard layout.");
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  };

  if (state.kind === "loading") return <p className="hint">Checking for your original file…</p>;
  if (state.kind === "error")
    return (
      <p className="hint">
        Could not check for your original file. {state.message}{" "}
        <button type="button" className="btn btn-sm" onClick={() => setReloadToken((n) => n + 1)}>
          Try again
        </button>
      </p>
    );

  const status = sourceFileStatus(state.file);
  return (
    <div className="original-format" role="group" aria-label="Formatting of tailored resumes">
      <p>
        <strong>{status.title}</strong> <span className="muted">{status.detail}</span>
      </p>
      <div className="actions">
        <button type="button" className="btn btn-sm" onClick={() => inputRef.current?.click()} disabled={busy} aria-busy={busy}>
          {busy ? "Working…" : state.file ? "Upload another file" : "Attach my resume file"}
        </button>
        {/* Opened by the button above; hidden so there is one control to find, not two. */}
        <input
          ref={inputRef}
          id={inputId}
          hidden
          aria-label="File of your base resume"
          type="file"
          accept=".docx,.pdf"
          disabled={busy}
          onChange={(e) => attach(e.target.files?.[0])}
        />
        {state.file && (
          <button type="button" className="btn btn-sm" onClick={remove} disabled={busy}>
            Remove file
          </button>
        )}
        {state.file && (
          <PreviewToggle
            key={`${state.file.fileName}-${state.file.createdAt}`}
            load={() => fetchSourceFile(resumeId)}
            kind={state.file.kind}
            label={`Preview of ${state.file.fileName}`}
          />
        )}
      </div>
      {note && <p className="hint">{note}</p>}
      {error && (
        <p className="field-msg error" role="alert">
          <span className="tag">Error:</span> {error}
        </p>
      )}
    </div>
  );
}
