"use client";

import { useEffect, useRef, useState } from "react";
import { Dialog } from "./Dialog";
import { describeError } from "@/lib/api";
import { isSafePreviewLink, type FileKind } from "@/lib/download";

type State = { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready" };

/**
 * Shows a Word or PDF file on the page, so its owner can check what is in it before downloading or saving
 * anything. The file is drawn in the browser; it is not sent anywhere to be converted.
 * A Word file is drawn by the docx-preview library (loaded only when a preview is opened). Links inside it are
 * switched off unless they are ordinary web or mail links, and none of them navigate this page.
 */
export function DocumentPreview({ load, kind, label }: { load: () => Promise<Blob>; kind: FileKind; label: string }) {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const holder = useRef<HTMLDivElement>(null);
  const loadRef = useRef(load);
  loadRef.current = load;

  useEffect(() => {
    let cancelled = false;
    let url: string | null = null;
    setState({ kind: "loading" });
    setPdfUrl(null);
    (async () => {
      try {
        const blob = await loadRef.current();
        if (cancelled) return;
        if (kind === "pdf") {
          url = URL.createObjectURL(new Blob([blob], { type: "application/pdf" }));
          setPdfUrl(url);
        } else {
          const { renderAsync } = await import("docx-preview");
          if (cancelled || !holder.current) return;
          holder.current.replaceChildren();
          // A Word file can carry a piece of HTML inside it ("altChunk"). The library would put that in a frame of
          // this page's own origin, where a script in it would act as the signed-in person: it is never rendered.
          await renderAsync(blob, holder.current, undefined, { className: "docx", inWrapper: true, breakPages: true, renderComments: false, renderAltChunks: false });
          // Belt and braces: nothing a file brings may be a frame, an embedded object or a script.
          for (const risky of holder.current.querySelectorAll("iframe, object, embed, script")) risky.remove();
          for (const link of holder.current.querySelectorAll("a")) {
            if (isSafePreviewLink(link.getAttribute("href"))) {
              link.setAttribute("target", "_blank");
              link.setAttribute("rel", "noopener noreferrer");
            } else link.removeAttribute("href");
          }
        }
        if (!cancelled) setState({ kind: "ready" });
      } catch (e) {
        if (!cancelled) setState({ kind: "error", message: e instanceof Error && e.name !== "Error" ? describeError(e) : "This file could not be shown." });
      }
    })();
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [kind]);

  return (
    <div className="doc-preview" aria-busy={state.kind === "loading"}>
      {state.kind === "loading" && <p className="hint">Opening the file…</p>}
      {state.kind === "error" && (
        <p className="field-msg error" role="alert">
          <span className="tag">Error:</span> {state.message}
        </p>
      )}
      {kind === "pdf" && pdfUrl && <iframe className="doc-frame" src={pdfUrl} title={label} />}
      {kind === "docx" && <div ref={holder} className="doc-page" tabIndex={0} aria-label={`${label}, contents`} role="document" />}
    </div>
  );
}

/**
 * A button that opens the preview in a window over the page, the way Quick Look does on a Mac.
 * Escape, the Close button or a click outside closes it, and focus goes back to the button.
 */
export function PreviewToggle({ load, kind, label, buttonLabel = "Preview file" }: { load: () => Promise<Blob>; kind: FileKind; label: string; buttonLabel?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn btn-sm" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {buttonLabel}
      </button>
      <Dialog open={open} title={label} onClose={() => setOpen(false)} size="wide">
        <DocumentPreview load={load} kind={kind} label={label} />
      </Dialog>
    </>
  );
}
