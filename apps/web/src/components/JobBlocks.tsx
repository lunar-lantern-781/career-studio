"use client";

import Link from "next/link";
import { downloadUrl } from "@/lib/download";
import { changesUsed } from "@/lib/jobPage";
import type { Position, Tailoring } from "@/lib/jobs";
import type { InterviewPrep } from "@/lib/prep";

/**
 * The Resume block of a job's page: the tailored resume to download, preview and edit, and how many of the proposed changes it uses.
 * Everything that changes it (proposing, choosing, adjusting) is in the Tailor tab; this block only leads there.
 * `tailoring` is undefined while it is loading.
 */
export function JobResumeBlock({
  position,
  tailoring,
  onOpenTailor,
  onAdjust,
}: {
  position: Position;
  tailoring: Tailoring | null | undefined;
  onOpenTailor: () => void;
  /** Story 4's hook: opens the Tailor tab at the list of changes that can be put back or taken out. */
  onAdjust: () => void;
}) {
  const base = position.baseResume ?? null;
  const applied = tailoring?.status === "applied" ? tailoring : null;
  const made = applied?.tailoredResume ?? null;
  const { used, total } = applied ? changesUsed(applied) : { used: 0, total: 0 };
  const waiting = tailoring?.status === "proposed" ? tailoring.changes.length : 0;

  return (
    <section className="card job-block-card" aria-labelledby="block-resume-heading" data-testid="block-resume">
      <h2 id="block-resume-heading">Resume</h2>
      {tailoring === undefined && <p className="hint">Loading…</p>}

      {made && (
        <>
          <p className="job-block-line">
            <strong>{made.name}</strong>
          </p>
          <div className="job-block-actions">
            <a className="btn" href={downloadUrl(made.id, "docx")} data-testid="resume-download">
              Download Word<span className="sr-only"> ({made.name})</span>
            </a>
            <button type="button" className="btn" onClick={onOpenTailor} data-testid="resume-preview">
              Preview
            </button>
            <Link className="btn" href={`/resumes/${made.id}/edit`} data-testid="resume-edit">
              Edit in full editor
            </Link>
          </div>
          <p className="job-block-line" data-testid="resume-changes">
            {total === 0 ? "No changes were needed." : `${used} of ${total} ${total === 1 ? "change" : "changes"} used`}
            {total > 0 && (
              <>
                {" "}
                <button type="button" className="btn btn-quiet btn-sm" onClick={onAdjust} data-testid="resume-adjust">
                  Adjust<span aria-hidden="true"> ›</span>
                  <span className="sr-only"> the changes used in this resume</span>
                </button>
              </>
            )}
          </p>
        </>
      )}

      {applied && !made && <p className="muted">The tailored resume was deleted. Open Tailor to make another.</p>}

      {tailoring !== undefined && !applied && (
        <>
          <p className="muted" data-testid="resume-none">
            {waiting > 0
              ? `${waiting} ${waiting === 1 ? "change is" : "changes are"} proposed for ${base ? base.name : "your resume"}. Nothing is made until you choose.`
              : base
                ? `No tailored resume yet. It starts from ${base.name}, which is never changed.`
                : "No tailored resume yet, and no resume to start from."}
          </p>
          <div className="job-block-actions">
            {base || waiting > 0 ? (
              <button type="button" className="btn" onClick={onOpenTailor} data-testid="resume-open-tailor">
                {waiting > 0 ? "Review changes" : "Tailor my resume"}
              </button>
            ) : (
              <Link className="btn" href="/profile">
                Go to your profile
              </Link>
            )}
          </div>
        </>
      )}
    </section>
  );
}

/** The Interview prep block: how much is ready and a way in, or a way to start. The preparation itself is its own tab. `prep` is undefined while loading. */
export function JobPrepBlock({ prep, onOpen }: { prep: InterviewPrep | null | undefined; onOpen: (start: boolean) => void }) {
  return (
    <section className="card job-block-card" aria-labelledby="block-prep-heading" data-testid="block-prep">
      <h2 id="block-prep-heading">Interview prep</h2>
      {prep === undefined && <p className="hint">Loading…</p>}
      {prep && (
        <>
          <p className="job-block-line">
            Ready: {prep.questions.length} {prep.questions.length === 1 ? "question" : "questions"}, {prep.topics.length} {prep.topics.length === 1 ? "topic" : "topics"} to know.
          </p>
          <div className="job-block-actions">
            <button type="button" className="btn" onClick={() => onOpen(false)} data-testid="prep-open">
              Open
            </button>
          </div>
        </>
      )}
      {prep === null && (
        <>
          <p className="muted">Not prepared yet. It is made from this job and your profile, and kept here.</p>
          <div className="job-block-actions">
            <button type="button" className="btn" onClick={() => onOpen(true)} data-testid="prep-prepare">
              Prepare
            </button>
          </div>
        </>
      )}
    </section>
  );
}
