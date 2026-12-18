"use client";

import { useEffect, useId, useRef, useState } from "react";
import { cleanWording, isEditable, limitFor, nearLimit, wordingProblem } from "@/lib/pointEdit";
import { arrangeChanges, changeTypeLabel, claimsUnstatedSkill, listOf, type ChangeGroup, type Tailoring, type TailoringChange } from "@/lib/jobs";

interface Props {
  tailoring: Tailoring;
  selected: string[];
  /** The new points the person has answered, yes or no. Absent once the resume has been created. */
  answered?: readonly string[];
  /** Ticks or unticks some changes. Absent once the resume has been created: the list is then a record of what was used. */
  onToggle?: (ids: string[], on: boolean) => void;
  /** After the resume is made: the same list, to put a point back or take it out (Adjust). Nothing is waiting for an answer, and the words say so. */
  adjusting?: boolean;
  /** The person's own wording for some changes, kept here until Create (id to text). Editing is offered only while changes are being chosen. */
  edits?: Record<string, string>;
  onEdit?: (id: string, text: string | null) => void;
  /** A reason the server gave for a change's wording, shown on its row. */
  editErrors?: Record<string, string>;
  /** Says "Edited" and the like to a screen reader (the page's own live region). */
  announce?: (message: string) => void;
}

/**
 * One point's wording, in place: an Edit button, a text box with Save and Cancel, and (once edited) "Use the suggestion". Save keeps the text in
 * the page until Create; Esc cancels; focus goes to the box, and back to the button when it closes. Plain buttons: Create is the filled one.
 */
function PointEditor({ change, current, edited, error, onSave, onRevert }: { change: TailoringChange; current: string; edited: boolean; error?: string; onSave: (text: string) => void; onRevert: () => void }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(current);
  const [problem, setProblem] = useState<string | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  const id = useId();
  useEffect(() => {
    if (open) area.current?.focus();
    else if (wasOpen.current) button.current?.focus();
    wasOpen.current = open;
  }, [open]);
  const where = change.where ? ` at ${change.where}` : "";
  const length = cleanWording(draft, change).length;
  const close = () => {
    setOpen(false);
    setProblem(null);
  };
  if (!open)
    return (
      <div className="rv-edit">
        <button ref={button} type="button" className="btn btn-sm btn-quiet" aria-label={`Edit this point${where}`} onClick={() => { setDraft(current); setOpen(true); }} data-testid={`edit-${change.id}`}>
          Edit
        </button>
        {edited && (
          <button type="button" className="btn btn-sm btn-quiet" onClick={onRevert} data-testid={`revert-${change.id}`}>
            Use the suggestion<span className="sr-only">{where}</span>
          </button>
        )}
        {error && (
          <p className="field-msg error" role="alert">
            <span className="tag">Error:</span> {error}
          </p>
        )}
      </div>
    );
  return (
    <form
      className="rv-edit rv-editing"
      onSubmit={(e) => {
        e.preventDefault();
        const found = wordingProblem(draft, change);
        if (found) return setProblem(found);
        onSave(cleanWording(draft, change));
        close();
      }}
    >
      <label htmlFor={id}>Your wording{where}</label>
      <textarea
        id={id}
        ref={area}
        className="textarea"
        rows={change.type === "rewrite_summary" ? 5 : 3}
        value={draft}
        aria-invalid={problem ? true : undefined}
        aria-describedby={problem ? `${id}-help ${id}-error` : `${id}-help`}
        onChange={(e) => {
          setDraft(e.target.value);
          setProblem(null);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            close();
          }
        }}
        data-testid={`edit-text-${change.id}`}
      />
      <p id={`${id}-help`} className="hint">
        {nearLimit(length, change) ? <span data-testid="edit-counter">{length.toLocaleString("en-US")} of {limitFor(change).toLocaleString("en-US")} characters. </span> : null}
        Used in place of the suggestion when the resume is made; the suggestion is kept.
      </p>
      {problem && (
        <p id={`${id}-error`} className="field-msg error" role="alert">
          <span className="tag">Error:</span> {problem}
        </p>
      )}
      <div className="rv-edit-actions">
        <button type="submit" className="btn btn-sm" data-testid={`edit-save-${change.id}`}>
          Save
        </button>
        <button type="button" className="btn btn-sm btn-quiet" onClick={close} data-testid={`edit-cancel-${change.id}`}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/**
 * The proposed changes, arranged so the ones that matter most are seen first:
 * 1. what would add a claim about the person (new points, ticked to begin with; skills outside their profile, unticked until they confirm them);
 * 2. wording changes, grouped by where they apply, each one line that opens to the before and after;
 * 3. skills from their profile; 4. points taken out to keep to the pages.
 */
export function TailoringReview({ tailoring, selected, answered = [], onToggle, adjusting = false, edits = {}, onEdit, editErrors = {}, announce }: Props) {
  const groups = arrangeChanges(tailoring);
  const editable = onToggle !== undefined;
  // Wording can be changed while the changes are being chosen, not after the resume is made.
  const canEdit = editable && !adjusting && onEdit !== undefined;
  const wordsOf = (c: TailoringChange) => edits[c.id] ?? c.after;
  const isEdited = (c: TailoringChange) => (edits[c.id] !== undefined && edits[c.id] !== c.after) || c.edited === true;
  const editedTag = (c: TailoringChange) => (isEdited(c) ? <span className="badge edited" data-testid={`edited-${c.id}`}>Edited</span> : null);
  const editor = (c: TailoringChange) =>
    canEdit && isEditable(c) ? (
      <PointEditor
        change={c}
        current={wordsOf(c)}
        edited={edits[c.id] !== undefined && edits[c.id] !== c.after}
        error={editErrors[c.id]}
        onSave={(text) => {
          // Equal to the suggestion is not an edit. Saving also ticks the change: the person has just worked on it.
          onEdit!(c.id, text === c.after ? null : text);
          // A new point also needs its answer: an edit says yes.
          if (!selected.includes(c.id) || c.type === "add_bullet") onToggle!([c.id], true);
          announce?.(text === c.after ? "Back to the suggestion." : `Edited. Your wording is used for this point${c.where ? ` at ${c.where}` : ""}.`);
        }}
        onRevert={() => {
          onEdit!(c.id, null);
          announce?.("Back to the suggestion.");
        }}
      />
    ) : null;
  const isOn = (c: TailoringChange) => (editable ? selected.includes(c.id) : c.decision === "accepted");
  const count = (changes: TailoringChange[]) => `${changes.filter(isOn).length} of ${changes.length} ${adjusting ? "used" : editable ? "selected" : "used"}`;
  const flat = (list: ChangeGroup[]) => list.flatMap((g) => g.changes);

  const Mark = ({ change, label }: { change: TailoringChange; label: string }) =>
    editable ? (
      <input type="checkbox" aria-label={label} checked={isOn(change)} onChange={(e) => onToggle([change.id], e.target.checked)} />
    ) : (
      <span className={`badge ${change.decision ?? "rejected"}`}>{change.decision === "accepted" ? "Used" : "Not used"}</span>
    );

  const Bulk = ({ changes, what }: { changes: TailoringChange[]; what: string }) =>
    editable && changes.length > 1 ? (
      <span className="rv-bulk">
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => onToggle(changes.map((c) => c.id), true)}>
          Tick all<span className="sr-only"> {what}</span>
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => onToggle(changes.map((c) => c.id), false)}>
          Untick all<span className="sr-only"> {what}</span>
        </button>
      </span>
    ) : null;

  const Chips = ({ changes, label }: { changes: TailoringChange[]; label: string }) => (
    <ul className="rv-chips" aria-label={label}>
      {changes.map((c) => (
        <li key={c.id}>
          {editable ? (
            <label className={`chip-check${isOn(c) ? " on" : ""}`}>
              <input type="checkbox" checked={isOn(c)} onChange={(e) => onToggle([c.id], e.target.checked)} />
              <span>{c.after}</span>
            </label>
          ) : (
            <span className={`chip-check static${isOn(c) ? " on" : ""}`}>
              <span>{c.after}</span>
              <span className="sr-only">{isOn(c) ? " (used)" : " (not used)"}</span>
            </span>
          )}
        </li>
      ))}
    </ul>
  );

  /** A new point: answered with one of two buttons, so that leaving it alone is not mistaken for agreeing to it. */
  const Answer = ({ change, where }: { change: TailoringChange; where: string }) => {
    const done = answered.includes(change.id);
    const yes = done && isOn(change);
    const no = done && !isOn(change);
    return (
      <span className="rv-answer" role="group" aria-label={`Is this true of your work at ${where}? ${change.after}`}>
        <button type="button" className={`btn btn-sm${yes ? " is-yes" : ""}`} aria-pressed={yes} onClick={() => onToggle!([change.id], true)}>
          Yes, add it
        </button>
        <button type="button" className={`btn btn-sm${no ? " is-no" : ""}`} aria-pressed={no} onClick={() => onToggle!([change.id], false)}>
          No, leave it out
        </button>
      </span>
    );
  };
  const newPoints = flat(groups.newPoints);
  const waiting = editable && !adjusting ? newPoints.filter((c) => !answered.includes(c.id)).length : 0;

  const confirmCount = groups.suggestedSkills.length + flat(groups.newPoints).length;
  const wording = flat(groups.wording);
  const removals = flat(groups.removals);

  return (
    <div className="review" role="group" aria-label="Proposed changes">
      {confirmCount > 0 && (
        <section className="rv-section confirm" aria-labelledby="rv-confirm">
          <div className="rv-head">
            <h3 id="rv-confirm" tabIndex={-1}>
              Needs your confirmation
            </h3>
            <span className="rv-count">{count([...groups.suggestedSkills, ...flat(groups.newPoints)])}</span>
            {editable && !adjusting && newPoints.length > 0 && (
              <span className={`rv-waiting${waiting === 0 ? " is-clear" : ""}`} role="status">
                {waiting === 0 ? "All answered" : `${waiting} still to answer`}
              </span>
            )}
          </div>
          <p className="rv-note">
            These points are not in your resume. Only say yes if you can discuss this in an interview.{" "}
            {adjusting
              ? "Untick a point to take it out of the resume, tick one to put it back. A point you changed yourself stays as you wrote it."
              : editable
              ? "Each new point needs your answer, yes or no: only you know whether it is true of your work. The resume cannot be made until all are answered. Skills outside your profile are left out unless you tick them."
              : ""}
          </p>

          {groups.suggestedSkills.length > 0 && (
            <div className="rv-group">
              <div className="rv-subhead">
                <h4>Skills the job asks for that are not in your profile</h4>
                <Bulk changes={groups.suggestedSkills} what="suggested skills" />
              </div>
              <Chips changes={groups.suggestedSkills} label="Suggested skills" />
            </div>
          )}

          {groups.newPoints.map((group) => (
            <div className="rv-group" key={group.where}>
              <div className="rv-subhead">
                <h4>
                  New points for <span className="rv-where">{group.where}</span>
                </h4>
                {editable && group.changes.length > 1 && (
                  <span className="rv-bulk">
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => onToggle!(group.changes.map((c) => c.id), true)}>
                      Yes to all<span className="sr-only"> new points for {group.where}</span>
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => onToggle!(group.changes.map((c) => c.id), false)}>
                      No to all<span className="sr-only"> new points for {group.where}</span>
                    </button>
                  </span>
                )}
              </div>
              <ul className="rv-list" aria-label={`New points for ${group.where}`}>
                {group.changes.map((c) => (
                  <li key={c.id} className={`rv-row${isOn(c) ? " on" : ""}${editable && !answered.includes(c.id) ? " is-waiting" : ""}`}>
                    {!editable && <Mark change={c} label={`Add this point to ${group.where}: ${c.after}`} />}
                    <div className="rv-body">
                      <p className="rv-text">
                        {wordsOf(c)} {editedTag(c)}
                      </p>
                      {claimsUnstatedSkill(c) && (
                        <p className="rv-claim">
                          <span className="rv-tag">confirm</span> This says you used {listOf(c.unstated ?? [])} in this position, which your resume does not
                          say there. {editable ? "Say yes only if that is true." : ""}
                        </p>
                      )}
                      {c.reason && <p className="rv-why">{c.reason}</p>}
                      {editable && <Answer change={c} where={group.where} />}
                      {editor(c)}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      )}

      {wording.length > 0 && (
        <section className="rv-section" aria-labelledby="rv-wording">
          <div className="rv-head">
            <h3 id="rv-wording">Wording changes</h3>
            <span className="rv-count">{count(wording)}</span>
            <Bulk changes={wording} what="wording changes" />
          </div>
          <p className="rv-note">The same facts, reworded or reordered for this job. Open one to compare it with what your resume says now.</p>
          {groups.wording.map((group) => (
            <div className="rv-group" key={group.where}>
              <div className="rv-subhead">
                <h4 className="rv-where">{group.where}</h4>
              </div>
              <ul className="rv-list" aria-label={`Wording changes for ${group.where}`}>
                {group.changes.map((c) => (
                  <li key={c.id} className={`rv-row${isOn(c) ? " on" : ""}`}>
                    <Mark change={c} label={`Use this change: ${changeTypeLabel(c.type)} · ${group.where}`} />
                    <details className="rv-body rv-details">
                      <summary>
                        <span className="rv-kind">{changeTypeLabel(c.type)}</span>
                        <span className="rv-text clamp">{wordsOf(c)}</span> {editedTag(c)}
                      </summary>
                      <dl className="change-diff">
                        <div>
                          <dt>Now</dt>
                          <dd className="description-text">{c.before}</dd>
                        </div>
                        <div>
                          <dt>{isEdited(c) ? "Your wording" : "Proposed"}</dt>
                          <dd className="description-text">{wordsOf(c)}</dd>
                        </div>
                      </dl>
                      {c.reason && <p className="rv-why">Why: {c.reason}</p>}
                      {isEdited(c) && c.suggested && <p className="rv-why">Suggested: {c.suggested}</p>}
                    </details>
                    {editor(c) && <div className="rv-edit-wrap">{editor(c)}</div>}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      )}

      {groups.profileSkills.length > 0 && (
        <section className="rv-section" aria-labelledby="rv-skills">
          <div className="rv-head">
            <h3 id="rv-skills">Skills from your profile</h3>
            <span className="rv-count">{count(groups.profileSkills)}</span>
          </div>
          <p className="rv-note">The job asks for these and your profile lists them, but your resume does not mention them. They are added to your skills.</p>
          <Chips changes={groups.profileSkills} label="Skills from your profile" />
        </section>
      )}

      {removals.length > 0 && (
        <section className="rv-section" aria-labelledby="rv-removals">
          <div className="rv-head">
            <h3 id="rv-removals">Taken out to fit the pages</h3>
            <span className="rv-count">{count(removals)}</span>
            <Bulk changes={removals} what="removals" />
          </div>
          <p className="rv-note">
            The points that have least to do with this job, taken out so the resume keeps to its pages.
            {editable && removals.some((c) => c.forNewPoints) ? " The ones marked “makes room” are only needed for the new points: untick new points and they are unticked with them." : ""}
          </p>
          {groups.removals.map((group) => (
            <div className="rv-group" key={group.where}>
              <div className="rv-subhead">
                <h4 className="rv-where">{group.where}</h4>
              </div>
              <ul className="rv-list" aria-label={`Taken out of ${group.where}`}>
                {group.changes.map((c) => (
                  <li key={c.id} className={`rv-row${isOn(c) ? " on" : ""}`}>
                    <Mark change={c} label={`Take this point out of ${group.where}: ${c.before}`} />
                    <div className="rv-body">
                      <p className={`rv-text${isOn(c) ? " struck" : ""}`}>{c.before}</p>
                      {c.forNewPoints && <span className="rv-tag">makes room</span>}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
