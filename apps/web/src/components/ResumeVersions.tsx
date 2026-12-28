"use client";

import { useEffect, useRef, useState } from "react";
import { api, describeError } from "@/lib/api";
import { dayAndTime } from "@/lib/library";
import type { ResumeContent, ResumeDesign, RevisionContent, RevisionSummary } from "@/lib/types";
import { Dialog } from "./Dialog";
import { ResumeSheet } from "./ResumeSheet";

/**
 * The earlier versions of a resume: every save that changed it, newest first. One can be looked at as it read,
 * and brought back. Bringing one back puts its content into the editor as an ordinary change: it can be undone,
 * and the versions since are kept.
 */
export function ResumeVersions({
  resumeId,
  currentRevisionId,
  open,
  onClose,
  onRestore,
}: {
  resumeId: string;
  currentRevisionId: string;
  open: boolean;
  onClose: () => void;
  onRestore: (content: ResumeContent, design: ResumeDesign, revisionNo: number) => void;
}) {
  const [versions, setVersions] = useState<RevisionSummary[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [shown, setShown] = useState<RevisionContent | null>(null);
  const [loading, setLoading] = useState<string | null>(null);
  const shownRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setVersions(null);
    setShown(null);
    setProblem(null);
    api
      .listRevisions(resumeId, controller.signal)
      .then((r) => setVersions(r.data.items))
      .catch((e: unknown) => {
        if (!controller.signal.aborted) setProblem(describeError(e));
      });
    return () => controller.abort();
  }, [open, resumeId]);

  useEffect(() => {
    if (shown) shownRef.current?.focus();
  }, [shown]);

  const look = async (version: RevisionSummary) => {
    setLoading(version.id);
    setProblem(null);
    try {
      setShown((await api.getRevision(resumeId, version.id)).data);
    } catch (e) {
      setProblem(describeError(e));
    } finally {
      setLoading(null);
    }
  };

  return (
    <Dialog open={open} title="Earlier versions" onClose={onClose} size="wide">
      <div className="dialog-body versions">
        {problem && (
          <div className="notice error" role="alert">
            <div>{problem}</div>
          </div>
        )}
        {!versions && !problem && <p className="muted is-loading">Loading…</p>}
        {versions && (
          <div className="versions-layout">
            <div>
              <p className="hint">Each time a change to this resume was saved, newest first.</p>
              <ol className="versions-list" aria-label="Versions">
                {versions.map((v) => (
                  <li key={v.id}>
                    <button type="button" className="btn btn-sm" aria-pressed={shown?.id === v.id} disabled={loading !== null} onClick={() => void look(v)}>
                      {loading === v.id ? "Opening…" : `Version ${v.revisionNo}`}
                    </button>
                    <span className="hint">
                      {dayAndTime(v.createdAt)}
                      {v.id === currentRevisionId ? " · the latest saved" : ""}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
            <div className="versions-shown">
              {!shown && <p className="muted">Choose a version to see the resume as it was.</p>}
              {shown && (
                <>
                  <div className="versions-shown-head">
                    <h3 ref={shownRef} tabIndex={-1}>
                      Version {shown.revisionNo}, {dayAndTime(shown.createdAt)}
                    </h3>
                    <button type="button" className="btn btn-primary btn-sm" disabled={shown.id === currentRevisionId} onClick={() => onRestore(shown.content, shown.design, shown.revisionNo)}>
                      Bring this version back
                    </button>
                  </div>
                  {shown.id === currentRevisionId && <p className="hint">This is the latest saved version.</p>}
                  <ResumeSheet content={shown.content} order={shown.design.sectionOrder} label={`Version ${shown.revisionNo}`} idPrefix="ver" />
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </Dialog>
  );
}
