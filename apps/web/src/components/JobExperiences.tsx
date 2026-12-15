"use client";

import { useId, useState } from "react";
import { describeError } from "@/lib/api";
import { DEFAULT_EXPERIENCE_POINTS, EMPTY_EXPERIENCE, EXPERIENCE_POINTS, MAX_JOB_EXPERIENCES, checkExperience, experienceLabel, type JobExperience } from "@/lib/jobs";

/**
 * Positions the person adds for one job: their own facts (title, employer, dates) and optional notes. They are
 * put into the resume tailored for this job, in date order, and the AI agent suggests points for them from the
 * notes. The resume the tailoring starts from is not changed. Nothing here is generated: the app never invents a job.
 * Used on a job's page (where `save` stores the list with the job) and on the form that adds a job (where the
 * list is kept until the job is created).
 */
export function JobExperiences({
  experiences,
  save: store,
  announce,
  heading = "Experience added for this job",
}: {
  experiences: JobExperience[];
  /** Keeps the new list. Rejects with the reason when it cannot. */
  save: (next: JobExperience[]) => Promise<void>;
  announce: (message: string) => void;
  heading?: string;
}) {
  const added = experiences;
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<JobExperience>(EMPTY_EXPERIENCE);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const id = useId();

  const save = async (next: JobExperience[], done: string) => {
    setBusy(true);
    setProblem(null);
    try {
      await store(next);
      setDraft(EMPTY_EXPERIENCE);
      setOpen(false);
      announce(done);
    } catch (e) {
      setProblem(`Not saved. ${describeError(e)}`);
    } finally {
      setBusy(false);
    }
  };

  const add = () => {
    const invalid = checkExperience(draft);
    if (invalid) {
      setProblem(invalid);
      return;
    }
    void save([...added, { ...draft, end: draft.current ? null : draft.end }], "The experience was added. It will be included when changes are proposed.");
  };

  const set = <K extends keyof JobExperience>(field: K, value: JobExperience[K]) => {
    setDraft((d) => ({ ...d, [field]: value }));
    setProblem(null);
  };

  return (
    <div className="stack">
      <div className="heading-row">
        <h3>{heading}</h3>
        {!open && added.length < MAX_JOB_EXPERIENCES && (
          <button type="button" className="btn btn-sm" onClick={() => setOpen(true)}>
            Add an experience
          </button>
        )}
      </div>
      {added.length === 0 ? (
        !open && <p className="hint">None. If you have a position that is not in your resume and matters for this job, add it here.</p>
      ) : (
        <ul className="plain-list" aria-label={heading}>
          {added.map((e, index) => (
            <li key={e.id ?? index} className="preview-row">
              <span>{experienceLabel(e)}</span>
              <button type="button" className="btn btn-sm" disabled={busy} onClick={() => save(added.filter((_, i) => i !== index), "The experience was removed from this job.")}>
                Remove<span className="sr-only"> {e.title}, {e.employer}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {open && (
        <fieldset className="stack experience-form" disabled={busy}>
          <legend>New experience</legend>
          <p className="hint">
            Enter a real position of yours. It goes into the resume tailored for this job only, placed by its dates; your own resume is not changed.
            The AI agent writes suggested points for it, which you then accept or not.
          </p>
          <div className="field-pair">
            <div className="field">
              <label htmlFor={`${id}-title`}>Job title</label>
              <input id={`${id}-title`} className="input" value={draft.title} maxLength={120} onChange={(e) => set("title", e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor={`${id}-employer`}>Employer</label>
              <input id={`${id}-employer`} className="input" value={draft.employer} maxLength={120} onChange={(e) => set("employer", e.target.value)} />
            </div>
          </div>
          <div className="field-pair">
            <div className="field">
              <label htmlFor={`${id}-client`}>
                Company <span className="optional">(optional)</span>
              </label>
              <input id={`${id}-client`} className="input" value={draft.client ?? ""} maxLength={120} onChange={(e) => set("client", e.target.value || null)} />
            </div>
            <div className="field">
              <label htmlFor={`${id}-location`}>
                Location <span className="optional">(optional)</span>
              </label>
              <input id={`${id}-location`} className="input" value={draft.location ?? ""} maxLength={120} onChange={(e) => set("location", e.target.value || null)} />
            </div>
          </div>
          <div className="field-compact">
            <div className="field">
              <label htmlFor={`${id}-start`}>Started (year and month)</label>
              <input id={`${id}-start`} className="input" type="month" placeholder="2022-03" value={draft.start} onChange={(e) => set("start", e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor={`${id}-end`}>Left (year and month)</label>
              <input id={`${id}-end`} className="input" type="month" placeholder="2024-06" value={draft.end ?? ""} disabled={draft.current} onChange={(e) => set("end", e.target.value || null)} />
            </div>
            <label className="choice">
              <input type="checkbox" checked={draft.current} onChange={(e) => set("current", e.target.checked)} />
              <span>I work here now</span>
            </label>
          </div>
          <div className="field inline">
            <label htmlFor={`${id}-points`}>Points to write for it</label>
            <select
              id={`${id}-points`}
              className="select"
              value={draft.points ?? DEFAULT_EXPERIENCE_POINTS}
              aria-describedby={`${id}-points-hint`}
              onChange={(e) => set("points", Number(e.target.value))}
            >
              {EXPERIENCE_POINTS.map((n) => (
                <option key={n} value={n}>
                  {n} points
                </option>
              ))}
            </select>
            <span id={`${id}-points-hint`} className="hint">
              To keep the resume to its pages, the points that have least to do with the job are taken out of your other positions to make room.
            </span>
          </div>
          <div className="field">
            <label htmlFor={`${id}-notes`}>
              What you did there <span className="optional">(optional)</span>
            </label>
            <textarea id={`${id}-notes`} className="textarea" rows={3} maxLength={1000} value={draft.notes ?? ""} onChange={(e) => set("notes", e.target.value || null)} aria-describedby={`${id}-notes-hint`} />
            <span id={`${id}-notes-hint`} className="hint">
              A few plain lines: what you built or ran, with which tools, and any real figures. The suggested points are written from this and are
              sent to OpenAI with the job description.
            </span>
          </div>
          <div className="actions">
            <button type="button" className="btn btn-primary btn-sm" onClick={add} aria-busy={busy}>
              {busy ? "Saving…" : "Add to this job"}
            </button>
            <button type="button" className="btn btn-sm" onClick={() => { setOpen(false); setProblem(null); }}>
              Cancel
            </button>
          </div>
        </fieldset>
      )}
      {problem && (
        <p className="field-msg error" role="alert">
          <span className="tag">Error:</span> {problem}
        </p>
      )}
    </div>
  );
}
