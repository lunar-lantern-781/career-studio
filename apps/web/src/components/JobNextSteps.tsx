"use client";

import { useState } from "react";
import { api, describeError } from "@/lib/api";
import { isWebLink, stageOf, type Position, type Stage } from "@/lib/jobs";
import { StageSelect } from "./StageSelect";

/**
 * A job's next steps, as one slim row of small controls under its title: apply at the posting, reply to the
 * recruiter, and where the application stands. Applying happens on the posting's own site; Career Studio never
 * applies for the person, and records that they did only when they say so.
 */
export function JobNextSteps({ position, onReply, onRecruiters, announce }: { position: Position; onReply: () => void; onRecruiters?: () => void; announce: (text: string) => void }) {
  const [stage, setStage] = useState<Stage>(stageOf(position));
  const [opened, setOpened] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const link = position.applyUrl && isWebLink(position.applyUrl) ? position.applyUrl : null;
  const where = position.source?.trim() || null;

  const recordApplied = async () => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try {
      await api.setStage(position.id, "applied");
      setStage("applied");
      announce("Recorded as applied.");
    } catch (e) {
      setProblem(`Not recorded. ${describeError(e)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="job-quick" role="group" aria-label="Next steps">
      {link && (
        <a className="btn btn-sm btn-primary" href={link} target="_blank" rel="noopener noreferrer" onClick={() => setOpened(true)}>
          {where ? `Apply on ${where}` : "Apply"}
          <span className="sr-only"> (opens the posting in a new tab)</span>
        </a>
      )}
      <button type="button" className="btn btn-sm" onClick={onReply}>
        Reply to the recruiter
      </button>
      {onRecruiters && (
        <button type="button" className="btn btn-sm" onClick={onRecruiters}>
          Find recruiters
        </button>
      )}
      <span className="job-quick-status">
        <StageSelect positionId={position.id} title={position.title} value={stage} onChanged={setStage} showLabel />
      </span>
      {stage === "saved" && opened && (
        <span className="job-quick-ask" role="status">
          Applied?
          <button type="button" className="btn btn-sm" disabled={busy} aria-busy={busy} onClick={() => void recordApplied()}>
            Yes, I applied
          </button>
        </span>
      )}
      {problem && (
        <span className="field-error" role="alert">
          {problem}
        </span>
      )}
    </div>
  );
}
