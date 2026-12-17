"use client";

import { useState } from "react";
import { api, describeError } from "@/lib/api";
import { isWebLink, type Position, type Stage } from "@/lib/jobs";
import type { JobAction } from "@/lib/jobPage";
import { StageSelect } from "./StageSelect";

const NEXT_LABEL: Partial<Record<JobAction, string>> = { tailor: "Tailor my resume", review: "Review changes", prep: "Prepare for the interview" };

/**
 * A job's next steps, as one slim row under its title: the one next step as the page's single filled button (tailor, review,
 * apply, or prepare, by where the job stands), the posting if it is not the next step, and where the application stands.
 * Applying happens on the posting's own site; Career Studio never applies for the person, and records that they did only
 * when they say so. The reply, the people and the preparation are blocks of the page itself, not buttons here.
 */
export function JobNextSteps({ position, stage, onStage, next, onNext, announce }: { position: Position; stage: Stage; onStage: (stage: Stage) => void; next: JobAction; onNext: (action: "tailor" | "review" | "prep") => void; announce: (text: string) => void }) {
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
      onStage("applied");
      announce("Recorded as applied.");
    } catch (e) {
      setProblem(`Not recorded. ${describeError(e)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="job-quick" role="group" aria-label="Next steps">
      {(next === "tailor" || next === "review" || next === "prep") && (
        <button type="button" className="btn btn-sm btn-primary" onClick={() => onNext(next)} data-testid="next-step">
          {NEXT_LABEL[next]}
        </button>
      )}
      {link && (
        <a className={`btn btn-sm${next === "apply" ? " btn-primary" : " btn-quiet"}`} href={link} target="_blank" rel="noopener noreferrer" onClick={() => setOpened(true)} data-testid={next === "apply" ? "next-step" : undefined}>
          {where ? `Apply on ${where}` : "Apply"}
          <span className="sr-only"> (opens the posting in a new tab)</span>
        </a>
      )}
      <span className="job-quick-status">
        <StageSelect positionId={position.id} title={position.title} value={stage} onChanged={onStage} showLabel />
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
