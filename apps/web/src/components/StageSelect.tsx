"use client";

import { useEffect, useId, useState } from "react";
import { api, describeError } from "@/lib/api";
import { STAGES, STAGE_LABELS, type Stage } from "@/lib/jobs";

/**
 * Where an application stands, changed by the person. It is their own record: nothing is sent to an employer.
 * The choice shows at once and is put back if the server does not take it.
 */
export function StageSelect({ positionId, title, value, onChanged, showLabel = false }: { positionId: string; title: string; value: Stage; onChanged?: (stage: Stage) => void; showLabel?: boolean }) {
  const id = useId();
  const [stage, setStage] = useState<Stage>(value);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => setStage(value), [value]);

  const change = async (next: Stage) => {
    const before = stage;
    setStage(next);
    setBusy(true);
    setProblem(null);
    try {
      await api.setStage(positionId, next);
      onChanged?.(next);
    } catch (e) {
      setStage(before);
      setProblem(`The status was not saved. ${describeError(e)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <span className="stage-pick">
      <span className="stage-pick-row">
        <label htmlFor={id} className={showLabel ? "stage-pick-label" : "sr-only"}>
          {showLabel ? "Status" : `Status of ${title}`}
        </label>
        <select id={id} className={`input stage-select is-${stage}`} value={stage} disabled={busy} aria-busy={busy} onChange={(e) => void change(e.target.value as Stage)}>
          {STAGES.map((s) => (
            <option key={s} value={s}>
              {STAGE_LABELS[s]}
            </option>
          ))}
        </select>
      </span>
      {problem && (
        <span className="field-error" role="alert">
          {problem}
        </span>
      )}
    </span>
  );
}
