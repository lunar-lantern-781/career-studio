"use client";

import { useId, useRef, useState } from "react";
import { ConfirmDialog } from "../Dialog";
import type { PipelineStage, Stage } from "@/lib/jobs";

const ITEMS: { id: PipelineStage; label: string }[] = [
  { id: "saved", label: "Saved" },
  { id: "tailored", label: "Tailored" },
  { id: "applied", label: "Applied" },
  { id: "interviewing", label: "Interview" },
  { id: "offer", label: "Offer" },
];

/**
 * Where a job stands: Saved, Tailored, Applied, Interview, Offer. It is the only place a status is changed by hand. Tapping a stage moves the
 * job there; Interview asks for the date (it can be left empty: nothing is made up). Tailored cannot be tapped: it follows from having a tailored
 * resume. A job that is not in the list yet (an unsaved listing) shows the track with nothing reached.
 */
export function StageTrack({
  pipeline,
  saved = true,
  busy = false,
  hasDates = false,
  onSet,
}: {
  pipeline: PipelineStage;
  /** False for a listing that is not a job yet: nothing can be set until the person acts on it. */
  saved?: boolean;
  busy?: boolean;
  /** The person has given a date for a stage reached (applied, interview, offer): going back to Saved asks first. */
  hasDates?: boolean;
  onSet: (stage: Stage, on?: string) => void;
}) {
  const [asking, setAsking] = useState(false);
  const [date, setDate] = useState("");
  const [confirmSaved, setConfirmSaved] = useState(false);
  // Why a step that cannot be pressed did nothing, said where a screen reader reads it.
  const [why, setWhy] = useState("");
  const dateId = useId();
  const dateInput = useRef<HTMLInputElement>(null);
  const interviewButton = useRef<HTMLButtonElement | null>(null);
  const at = ITEMS.findIndex((i) => i.id === pipeline);
  return (
    <div className="track-wrap">
      <ol className="track" aria-label="Where this job stands">
        {ITEMS.map((item, i) => {
          const reached = saved && at >= 0 && i < at;
          const now = saved && i === at;
          const derived = item.id === "tailored";
          return (
            <li key={item.id} className={reached ? "done" : now ? "now" : undefined}>
              <button
                type="button"
                aria-current={now ? "step" : undefined}
                ref={item.id === "interviewing" ? interviewButton : undefined}
                aria-disabled={derived || !saved ? true : undefined}
                disabled={busy}
                title={derived ? "This follows from having a tailored resume" : !saved ? "Not in your list yet" : undefined}
                data-testid={`stage-${item.id}`}
                onClick={() => {
                  setWhy("");
                  if (derived) return setWhy("Tailored follows from having a tailored resume: tailor the resume to reach it.");
                  if (!saved) return setWhy("This job is not in your list yet. It is kept as soon as you tailor, reply, apply or save it.");
                  if (now) return;
                  if (item.id === "interviewing") {
                    setAsking(true);
                    // The date box is where the person goes next.
                    requestAnimationFrame(() => dateInput.current?.focus());
                    return;
                  }
                  if (item.id === "saved" && hasDates && at > 0) return setConfirmSaved(true);
                  onSet(item.id as Stage);
                }}
              >
                {item.label}
                {reached && <span className="sr-only"> (reached)</span>}
              </button>
            </li>
          );
        })}
      </ol>
      <p className="sr-only" role="status" data-testid="track-why">
        {why}
      </p>
      {!saved && <p className="track-note">Not in your list yet. It is kept as soon as you tailor, reply, apply or save it.</p>}
      {pipeline === "closed" && <p className="track-note">Not going ahead with this job.</p>}
      {asking && (
        <form
          className="track-ask"
          onSubmit={(e) => {
            e.preventDefault();
            setAsking(false);
            // The day, at the start of the morning in the person's own time: only the date is theirs to give.
            onSet("interviewing", date ? new Date(`${date}T09:00:00`).toISOString() : undefined);
            setDate("");
          }}
        >
          <label htmlFor={dateId}>
            Interview date <span className="optional">(optional)</span>
          </label>
          <input ref={dateInput} id={dateId} className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          <button type="submit" className="btn btn-sm" data-testid="stage-interview-set">
            Set Interview
          </button>
          <button
            type="button"
            className="btn btn-sm btn-quiet"
            onClick={() => {
              setAsking(false);
              requestAnimationFrame(() => interviewButton.current?.focus());
            }}
          >
            Cancel
          </button>
        </form>
      )}
      <ConfirmDialog
        open={confirmSaved}
        title="Move back to Saved?"
        message="This clears the dates you gave for applied, interview and offer. The job and its resume stay."
        confirmLabel="Move back to Saved"
        onConfirm={() => {
          setConfirmSaved(false);
          onSet("saved");
        }}
        onClose={() => setConfirmSaved(false)}
      />
    </div>
  );
}
