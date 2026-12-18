"use client";

import { useEffect, useId, useState } from "react";
import { api, describeError } from "@/lib/api";
import { DEFAULT_FORMAT, DOWNLOAD_FORMATS, downloadResume, fetchSourceFile, formatName, layoutNote, type DownloadFormat, type SourceFile } from "@/lib/download";
import { PreviewToggle } from "./DocumentPreview";

/** The Word-or-PDF question. Word is selected to begin with. */
export function FormatChoice({ value, onChange, disabled, legend = "File format" }: { value: DownloadFormat; onChange: (format: DownloadFormat) => void; disabled?: boolean; legend?: string }) {
  const name = useId();
  return (
    <fieldset className="plain format-choice" disabled={disabled}>
      <legend>{legend}</legend>
      <div className="format-options">
        {DOWNLOAD_FORMATS.map((f) => (
          <label key={f.value} className="format-option">
            <input type="radio" name={name} value={f.value} checked={value === f.value} onChange={() => onChange(f.value)} />
            <span>
              {f.label} <span className="muted">· {f.hint}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/**
 * Choose a format and download one resume. Failures are shown next to the button and announced.
 * `before` runs first (saving what was typed, say) and the download goes ahead only if it answers true.
 * `revision` changes when the resume was saved, so that what is said about its own file is asked for again.
 */
/** `plain`: drawn as an ordinary button, for a page whose one filled button is elsewhere (the job page's next step). */
export function DownloadControl({ resumeId, announce, before, revision = 0, plain = false }: { resumeId: string; announce?: (message: string) => void; before?: () => Promise<boolean>; revision?: number; plain?: boolean }) {
  const [format, setFormat] = useState<DownloadFormat>(DEFAULT_FORMAT);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [source, setSource] = useState<SourceFile | null>(null);

  // Whether the Word download will be the person's own file. Not knowing is harmless: the note is just not shown.
  useEffect(() => {
    const controller = new AbortController();
    setSource(null);
    api
      .getSourceFile(resumeId, controller.signal)
      .then((r) => setSource(r.data.sourceFile))
      .catch(() => undefined);
    return () => controller.abort();
  }, [resumeId, revision]);

  const download = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      if (before && !(await before())) return;
      const name = await downloadResume(resumeId, format);
      announce?.(`Downloaded ${name}.`);
    } catch (e) {
      setError(describeError(e));
      announce?.(`The file could not be downloaded. ${describeError(e)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="download-control">
      <FormatChoice value={format} onChange={setFormat} disabled={busy} legend="Download as" />
      {layoutNote(source) && <p className="hint">{layoutNote(source)}</p>}
      <button type="button" className={plain ? "btn" : "btn btn-primary"} onClick={download} disabled={busy} aria-busy={busy}>
        {busy ? "Preparing…" : `Download ${formatName(format)}`}
      </button>
      {error && (
        <p className="field-msg error" role="alert">
          <span className="tag">Error:</span> The file could not be downloaded. {error}
        </p>
      )}
      {/* Their own file (or the tailored copy of it) can be looked at before downloading. */}
      {source?.current && (
        <PreviewToggle
          load={() => fetchSourceFile(resumeId)}
          kind={source.kind}
          label={`Preview of the ${source.kind === "pdf" ? "PDF" : "Word"} file`}
          buttonLabel={`Preview the ${source.kind === "pdf" ? "PDF" : "Word"} file`}
        />
      )}
    </div>
  );
}
