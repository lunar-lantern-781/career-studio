"use client";

import { useEffect, useRef, useState } from "react";
import { Segmented } from "./Tabs";
import { ApiError, api, describeError } from "@/lib/api";
import { Autosaver, type SaveState } from "@/lib/editor/autosave";
import * as d from "@/lib/editor/document";
import { clearDraft, readDraft, writeDraft, type Draft } from "@/lib/editor/draft";
import type { Doc } from "@/lib/editor/document";
import { canRedo, canUndo, createHistory, record, redo, undo, type History } from "@/lib/editor/history";
import { LIMITS, SECTION_DEFS, formatMonthInput, parseMonthInput, type FieldDef } from "@/lib/editor/sections";
import { entryHeading } from "@/lib/resumeView";
import { dayAndTime } from "@/lib/library";
import type { Contact, Entry, Issue, Resume, SaveResult, Section, SectionType } from "@/lib/types";
import { describeSaveErrors } from "@/lib/editor/saveErrors";
import { fixTitle, oneLine, type FormIssue } from "@/lib/formErrors";
import { ConfirmDialog } from "./Dialog";
import { FormErrorNotice } from "./FormErrorNotice";
import { ResumeSheet } from "./ResumeSheet";
import { ResumeVersions } from "./ResumeVersions";

const CONTACT_FIELDS: { key: keyof Contact; label: string; type?: string }[] = [
  { key: "fullName", label: "Full name" },
  { key: "email", label: "Email", type: "email" },
  { key: "phone", label: "Phone", type: "tel" },
  { key: "location", label: "Location" },
  { key: "linkedin", label: "LinkedIn" },
  { key: "portfolio", label: "Website or portfolio" },
];

/** A month typed as 03/2024 (or Mar 2024, 2024-03). What cannot be read as a month is said so and not stored. */
function MonthField({ id, label, value, disabled, onChange }: { id: string; label: string; value: string | undefined; disabled?: boolean; onChange: (stored: string) => void }) {
  const [text, setText] = useState(formatMonthInput(value));
  const [bad, setBad] = useState(false);
  useEffect(() => {
    setText(formatMonthInput(value));
    setBad(false);
  }, [value]);
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        className="input"
        inputMode="numeric"
        placeholder="MM/YYYY"
        value={disabled ? "" : text}
        disabled={disabled}
        aria-invalid={bad ? true : undefined}
        aria-describedby={bad ? `${id}-error` : undefined}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          const parsed = parseMonthInput(text);
          setBad(parsed === null);
          if (parsed !== null && parsed !== (value ?? "")) onChange(parsed);
        }}
      />
      {bad && (
        <span id={`${id}-error`} className="field-msg error">
          <span className="tag">Error:</span> Enter a month as MM/YYYY, for example 03/2024.
        </span>
      )}
    </div>
  );
}

/**
 * Edits a resume in place: name and contact details, then each section with its entries and points. Sections
 * can be added, taken out, moved and hidden. Every change can be undone and redone (Ctrl or Cmd+Z, with Shift to
 * redo).
 *
 * Changes are saved as they are made, a moment after the typing stops: there is no Save button to forget. When
 * the server cannot be reached they are kept on this device and sent when it is back; a resume changed
 * somewhere else is never overwritten. What was not saved when the page closed is offered back next time.
 * The exception is a resume that keeps the person's own Word file: saving it gives that formatting up, so it is
 * saved only when the person chooses "Save changes".
 */
export function ResumeEditor({
  resume,
  etag: initialEtag,
  keepsFormat,
  onDone,
}: {
  resume: Resume;
  etag: string;
  /** The resume keeps the person's own Word file: saving a change here means downloads use the standard layout. */
  keepsFormat: boolean;
  /** Leaves the editor. `changed` says whether anything was saved, so the page can show the latest. */
  onDone: (changed: boolean) => void;
}) {
  const [saved, setSaved] = useState<Doc>({ name: resume.name, content: resume.content, design: resume.design });
  // Every change is a step that can be undone; typing in one box within a second is one step.
  const [history, setHistory] = useState<History<Doc>>(() => createHistory(saved));
  const doc = history.present;
  const [etag, setEtag] = useState(initialEtag);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [issues, setIssues] = useState<Issue[]>([]);
  const [status, setStatus] = useState("");
  const [everSaved, setEverSaved] = useState(false);
  const [leaving, setLeaving] = useState(false);
  // What stopped the last save, line by line with the box each is about; `attempt` goes up when a Save the person pressed fails.
  const [toFix, setToFix] = useState<FormIssue[]>([]);
  const [attempt, setAttempt] = useState(0);
  const [removing, setRemoving] = useState<{ section: Section; entry: Entry } | null>(null);
  const [removingSection, setRemovingSection] = useState<Section | null>(null);
  const [adding, setAdding] = useState<SectionType | "">("");
  const [versionsOpen, setVersionsOpen] = useState(false);
  // On a narrow window the form and the preview take turns; on a wide one they sit side by side.
  const [pane, setPane] = useState<"edit" | "preview">("edit");
  const root = useRef<HTMLDivElement>(null);
  const focusNext = useRef<string | null>(null);
  const dirty = !d.sameDoc(doc, saved);

  // ---- Saving as you go ----
  const auto = !keepsFormat;
  const storage = typeof window === "undefined" ? undefined : window.localStorage;
  const [saveState, setSaveState] = useState<SaveState>({ status: "saved" });
  const [revisionId, setRevisionId] = useState(resume.revisionId);
  const [recover, setRecover] = useState<Draft | null>(null);
  const [reloading, setReloading] = useState(false);
  const saver = useRef<Autosaver<Doc, SaveResult> | null>(null);
  const leaveWhenSaved = useRef(false);
  const done = useRef(onDone);
  done.current = onDone;
  const nameMissing = doc.name.trim() === "";

  useEffect(() => {
    if (!auto) return;
    const autosaver = new Autosaver<Doc, SaveResult>(initialEtag, {
      delayMs: 1500,
      save: async (snapshot, tag, signal) => {
        // Each try starts clean: a problem that was fixed (or a different failure this time) must not stay listed as "to fix".
        setToFix([]);
        try {
          // Sent tidied; what is in the boxes is left as typed, so nothing jumps under the cursor.
          const r = await api.saveResume(resume.id, d.cleanForSave(snapshot), tag, signal);
          return { etag: r.etag ?? tag, result: r.data };
        } catch (e) {
          if (e instanceof ApiError && e.status === 422) {
            setIssues(e.issues);
            // The bar says which part of the resume, not only that "values" were wrong.
            const lines = describeSaveErrors(snapshot, e.errors, e.issues);
            setToFix(lines);
            throw new Error(oneLine(lines, "Some details need a fix. Look for the fields marked in the form, then try again."));
          }
          throw e;
        }
      },
      onSaved: (result, snapshot) => {
        setSaved(snapshot);
        setToFix([]);
        setIssues(result.issues);
        setRevisionId(result.revisionId);
        setEverSaved(true);
      },
      onState: (state) => {
        setSaveState(state);
        if (state.status === "saved" && leaveWhenSaved.current) done.current(true);
        if (state.status !== "saved" && state.status !== "saving" && state.status !== "dirty") leaveWhenSaved.current = false;
      },
    });
    saver.current = autosaver;
    return () => {
      autosaver.dispose();
      saver.current = null;
    };
    // The editor is mounted for one resume: none of these change while it is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Every change goes to the saver, also one that undoes back to what is saved: an older copy waiting to be sent
  // must not be what ends up on the server. A resume with no name is not sent: the server would refuse it.
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    if (auto && !nameMissing) saver.current?.change(doc);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc]);

  // What is not saved yet is also kept on this device, in case the page closes first.
  useEffect(() => {
    const draft = readDraft(storage, resume.id);
    if (draft && !d.sameDoc(draft.doc, saved)) setRecover(draft);
    else clearDraft(storage, resume.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const checkedForDraft = useRef(false);
  useEffect(() => {
    if (!checkedForDraft.current) {
      checkedForDraft.current = true; // the first run would wipe a copy before it has been offered back
      return;
    }
    if (recover) return;
    if (dirty) writeDraft(storage, resume.id, { doc, baseRevisionId: revisionId, savedAt: new Date().toISOString() });
    else clearDraft(storage, resume.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, saved, recover]);

  /** After a conflict: takes the copy on the server, giving up what was typed here since. */
  const loadLatest = async () => {
    setReloading(true);
    try {
      const r = await api.getResume(resume.id);
      const latest: Doc = { name: r.data.name, content: r.data.content, design: r.data.design };
      setSaved(latest);
      setHistory(createHistory(latest));
      setRevisionId(r.data.revisionId);
      setIssues([]);
      setProblem(null);
      if (r.etag) {
        setEtag(r.etag);
        saver.current?.reset(r.etag);
      }
      clearDraft(storage, resume.id);
      setEverSaved(true);
      setStatus("The latest version is loaded.");
    } catch (e) {
      setProblem(`The latest version could not be loaded. ${describeError(e)}`);
    } finally {
      setReloading(false);
    }
  };

  // A browser reload or closing the tab with unsaved changes asks first.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  // After adding a point or an entry, the cursor goes to it.
  useEffect(() => {
    if (!focusNext.current) return;
    const id = focusNext.current;
    focusNext.current = null;
    root.current?.querySelector<HTMLElement>(`#${CSS.escape(id)}`)?.focus();
  });

  /** `key` names the box being typed in, so a run of keystrokes there is one step to undo. */
  const change = (next: Doc, key: string | null = null) => {
    setHistory((h) => record(h, next, key, Date.now()));
    setStatus("");
  };

  const step = (direction: "undo" | "redo") => {
    if (busy) return;
    if (direction === "undo" ? !canUndo(history) : !canRedo(history)) return;
    setHistory((h) => (direction === "undo" ? undo(h) : redo(h)));
    setProblem(null);
    setStatus(direction === "undo" ? "Undone." : "Redone.");
  };

  const save = async () => {
    if (auto) {
      if (nameMissing) root.current?.querySelector<HTMLElement>("#resume-edit-name")?.focus();
      else saver.current?.flush();
      return;
    }
    if (busy || !dirty) return;
    const clean = d.cleanForSave(doc);
    if (!clean.name) {
      setProblem("Give the resume a name.");
      root.current?.querySelector<HTMLElement>("#resume-edit-name")?.focus();
      return;
    }
    setBusy(true);
    setProblem(null);
    setToFix([]);
    setStatus("Saving…");
    try {
      const r = await api.saveResume(resume.id, clean, etag);
      const next = { ...clean, design: r.data.design };
      setSaved(next);
      // The tidied copy takes the place of what was typed, without becoming a step of its own.
      setHistory((h) => ({ ...h, present: next, lastKey: null }));
      setIssues(r.data.issues);
      setRevisionId(r.data.revisionId);
      if (r.etag) setEtag(r.etag);
      setEverSaved(true);
      setStatus("Saved.");
    } catch (e) {
      setStatus("");
      if (e instanceof ApiError && e.status === 412)
        setProblem("This resume was changed somewhere else since you opened it, so it was not saved. Copy anything you need, leave the editor and open it again.");
      else if (e instanceof ApiError && e.status === 422) {
        setIssues(e.issues);
        const lines = describeSaveErrors(doc, e.errors, e.issues);
        if (lines.length > 0) {
          setToFix(lines);
          setAttempt((n) => n + 1);
        } else setProblem(`Not saved. ${e.message} Look for the fields marked in the form, then save again.`);
      } else setProblem(`Not saved. ${describeError(e)}`);
    } finally {
      setBusy(false);
    }
  };

  const fieldInput = (section: Section, entry: Entry, f: FieldDef) => {
    const id = `${entry.id}-${f.key}`;
    const value = entry.fields[f.key] ?? "";
    const found = issuesAt(section.id, entry.id, f.key);
    const set = (v: string) => change(d.setField(doc, section.id, entry.id, f.key, v), f.kind === "checkbox" || f.kind === "month" ? null : id);
    if (f.kind === "employment") return null;
    if (f.kind === "checkbox")
      return (
        <label key={f.key} className="choice">
          <input type="checkbox" checked={value === "true"} onChange={(e) => set(e.target.checked ? "true" : "")} />
          <span>{f.label}</span>
        </label>
      );
    if (f.kind === "month")
      return <MonthField key={f.key} id={id} label={f.label} value={value} disabled={f.key === "end" && entry.fields.current === "true"} onChange={set} />;
    return (
      <div key={f.key} className={`field${f.wide ? " wide" : ""}`}>
        <label htmlFor={id}>
          {f.label} {f.optional && <span className="optional">(optional)</span>}
        </label>
        {f.kind === "textarea" ? (
          <textarea id={id} className="textarea" rows={4} maxLength={LIMITS.multiline} value={value} onChange={(e) => set(e.target.value)} aria-describedby={found.length > 0 ? `${id}-issues` : undefined} />
        ) : (
          <input
            id={id}
            className="input"
            type={f.kind === "url" ? "url" : "text"}
            maxLength={LIMITS.field}
            placeholder={f.placeholder}
            value={value}
            onChange={(e) => set(e.target.value)}
            aria-invalid={found.some((i) => i.severity === "error") ? true : undefined}
            aria-describedby={found.length > 0 ? `${id}-issues` : undefined}
          />
        )}
        {issueLines(found, `${id}-issues`)}
      </div>
    );
  };

  // ---- Reordering by dragging ----
  // A handle on each point, entry and section can be dragged onto another of the same kind in the same list, which
  // then takes its place. It is for the mouse only: the Move up and Move down buttons do the same from the keyboard
  // and on a touch screen, so the handle is hidden from assistive technology.
  type DragKind = "bullet" | "entry" | "section";
  const dragging = useRef<{ kind: DragKind; scope: string; id: string } | null>(null);
  const [dragOver, setDragOver] = useState<string | null>(null);
  const dragHandle = (kind: DragKind, scope: string, id: string) => (
    <span
      className="drag-handle"
      draggable
      aria-hidden="true"
      title="Drag to reorder"
      data-drag-handle={id}
      onDragStart={(e) => {
        dragging.current = { kind, scope, id };
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", id);
        const item = e.currentTarget.closest<HTMLElement>("[data-drag-item]");
        if (item) e.dataTransfer.setDragImage(item, 12, 12);
      }}
      onDragEnd={() => {
        dragging.current = null;
        setDragOver(null);
      }}
    >
      ⠿
    </span>
  );
  const dropTarget = (kind: DragKind, scope: string, id: string, moveHere: (draggedId: string) => void) => {
    const accepts = () => dragging.current?.kind === kind && dragging.current.scope === scope && dragging.current.id !== id;
    return {
      "data-drag-item": id,
      "data-drag-over": dragOver === id ? true : undefined,
      onDragOver: (e: React.DragEvent) => {
        if (!accepts()) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        if (dragOver !== id) setDragOver(id);
      },
      onDrop: (e: React.DragEvent) => {
        if (!accepts()) return;
        e.preventDefault();
        const from = dragging.current!.id;
        dragging.current = null;
        setDragOver(null);
        moveHere(from);
      },
    };
  };

  /** What the server said about one place, as lines under it. */
  function issueLines(found: Issue[], id: string) {
    if (found.length === 0) return null;
    return (
      <span id={id} className="edit-issues">
        {found.map((i, n) => (
          <span key={n} className={`field-msg ${i.severity === "error" ? "error" : "warning"}`}>
            <span className="tag">{i.severity === "error" ? "Error:" : "Check:"}</span> {i.message}
          </span>
        ))}
      </span>
    );
  }

  const points = (section: Section, entry: Entry, label: string, what: string) => {
    const single = section.type === "skills";
    return (
      <div className="edit-points">
        <h4>{label}</h4>
        {entry.bullets.length === 0 && <p className="hint">None yet.</p>}
        <ol className="edit-point-list" aria-label={`${label} for ${what}`}>
          {entry.bullets.map((b, index) => {
            const name = `${single ? "Skill" : "Point"} ${index + 1} of ${what}`;
            return (
              <li key={b.id} {...dropTarget("bullet", entry.id, b.id, (from) => change(d.moveBullet(doc, section.id, entry.id, from, index)))}>
                {dragHandle("bullet", entry.id, b.id)}
                {single ? (
                  <input id={b.id} className="input" aria-label={name} maxLength={LIMITS.field} value={b.text} onChange={(e) => change(d.setBullet(doc, section.id, entry.id, b.id, e.target.value), b.id)} />
                ) : (
                  <textarea id={b.id} className="textarea" rows={2} aria-label={name} maxLength={LIMITS.bullet} value={b.text} onChange={(e) => change(d.setBullet(doc, section.id, entry.id, b.id, e.target.value), b.id)} />
                )}
                <span className="edit-point-actions">
                  <button type="button" className="btn btn-sm btn-icon" disabled={index === 0} onClick={() => change(d.moveBullet(doc, section.id, entry.id, b.id, index - 1))}>
                    <span aria-hidden="true">↑</span>
                    <span className="sr-only">Move {name} up</span>
                  </button>
                  <button type="button" className="btn btn-sm btn-icon" disabled={index === entry.bullets.length - 1} onClick={() => change(d.moveBullet(doc, section.id, entry.id, b.id, index + 1))}>
                    <span aria-hidden="true">↓</span>
                    <span className="sr-only">Move {name} down</span>
                  </button>
                  <button type="button" className="btn btn-sm btn-icon" onClick={() => change(d.removeBullet(doc, section.id, entry.id, b.id))}>
                    <span aria-hidden="true">✕</span>
                    <span className="sr-only">Remove {name}</span>
                  </button>
                </span>
              </li>
            );
          })}
        </ol>
        {entry.bullets.length < LIMITS.bullets && (
          <div>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                const added = d.addBullet(doc, section.id, entry.id);
                focusNext.current = added.bulletId;
                change(added.doc);
              }}
            >
              Add a {single ? "skill" : "point"}
              <span className="sr-only"> to {what}</span>
            </button>
          </div>
        )}
      </div>
    );
  };

  const unsaved = dirty || (saver.current?.hasUnsaved ?? false);
  const autoStatus = nameMissing
    ? "Give the resume a name: it is not saved without one."
    : saveState.status === "saving"
      ? "Saving…"
      : saveState.status === "offline"
        ? "Could not reach the server. Your changes are kept on this device and will be saved when it is back."
        : saveState.status === "error"
          ? `Not saved. ${saveState.message ?? ""}`
          : saveState.status === "conflict"
            ? "Not saved: this resume was changed somewhere else, in another tab or on another device. Copy what you typed, then reload the page."
            : unsaved
              ? "Unsaved changes…"
              : everSaved
                ? "All changes saved."
                : "";

  /** Leaves once everything typed is on the server; if it cannot be sent, stays and says why. */
  const finish = () => {
    if (!unsaved) return onDone(everSaved);
    if (nameMissing) return root.current?.querySelector<HTMLElement>("#resume-edit-name")?.focus();
    leaveWhenSaved.current = true;
    saver.current?.flush();
  };

  const sections = d.orderedSections(doc);

  // What the server said after the last save is shown at the place it is about: a field, an entry or a section.
  // Anything about a place that is no longer there, or about the resume as a whole, is listed at the end.
  function issuesAt(sectionId: string, entryId: string | null, field: string | null, entryFields?: FieldDef[]) {
    return issues.filter((i) => {
      if (i.sectionId !== sectionId) return false;
      if (entryId === null) return !i.entryId;
      if (i.entryId !== entryId) return false;
      if (field !== null) return i.field === field;
      // At the entry itself: what names no field, or a field that has no box of its own to sit under.
      return !i.field || !(entryFields ?? []).some((f) => f.key === i.field && f.kind !== "employment" && f.kind !== "checkbox" && f.kind !== "month");
    });
  }
  const placed = new Set(sections.flatMap((s) => (SECTION_DEFS[s.type].singleEntry ? [s.id] : [s.id, ...s.entries.map((e) => `${s.id}/${e.id}`)])));
  const elsewhere = issues.filter((i) => !i.sectionId || !placed.has(i.entryId && !SECTION_DEFS[sections.find((s) => s.id === i.sectionId)?.type ?? "custom"].singleEntry ? `${i.sectionId}/${i.entryId}` : i.sectionId));

  const addable = d.addableSectionTypes(doc);
  const preview = d.cleanForSave(doc);

  const addSection = () => {
    if (!adding) return;
    const added = d.addSection(doc, adding);
    focusNext.current = `${added.sectionId}-title`;
    change(added.doc);
    setAdding("");
  };

  // Ctrl or Cmd+S saves, +Z undoes, +Shift+Z or +Y redoes, wherever the cursor is in the editor.
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const key = e.key.toLowerCase();
    if (key === "s") {
      e.preventDefault();
      void save();
    } else if (key === "z") {
      e.preventDefault();
      step(e.shiftKey ? "redo" : "undo");
    } else if (key === "y") {
      e.preventDefault();
      step("redo");
    }
  };

  return (
    <div className="edit-layout" data-pane={pane} ref={root} onKeyDown={onKeyDown}>
      <div className="edit-top">

        <Segmented
          className="edit-panes"
          label="Show"
          options={[
            { id: "edit", label: "Edit" },
            { id: "preview", label: "Preview" },
          ]}
          value={pane}
          onChange={(id) => setPane(id as "edit" | "preview")}
        />
        <button type="button" className="btn btn-sm" onClick={() => setVersionsOpen(true)}>
          Earlier versions
        </button>
      </div>
      <div className="profile edit-form">
      {recover && (
        <div className="notice warning" role="region" aria-label="Unsaved changes found">
          <div>
            <strong>Changes from {dayAndTime(recover.savedAt)} were not saved.</strong>
            <p>
              They were kept on this device when the page closed.
              {recover.baseRevisionId !== revisionId && " The resume has been saved since then, so bringing them back replaces what is here now."}
            </p>
            <div className="actions">
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => {
                  change(recover.doc);
                  setRecover(null);
                  setStatus("Your changes are back.");
                }}
              >
                Bring them back
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  clearDraft(storage, resume.id);
                  setRecover(null);
                }}
              >
                Discard them
              </button>
            </div>
          </div>
        </div>
      )}
      {keepsFormat && (
        <div className="notice warning">
          <div>
            <strong>This resume keeps the formatting of your own Word file.</strong>
            <p>
              Changes saved here cannot be written into that file, so after saving, the Word download uses the standard layout. To keep
              your formatting, edit the Word file instead and upload it again. For that reason this resume is not saved as you type: nothing
              is saved until you choose Save changes.
            </p>
          </div>
        </div>
      )}

      <section className="card" aria-labelledby="edit-contact-heading">
        <h2 id="edit-contact-heading">Name and contact details</h2>
        <div className="field">
          <label htmlFor="resume-edit-name">Name of this resume in your library</label>
          <input id="resume-edit-name" className="input" maxLength={LIMITS.name} value={doc.name} onChange={(e) => change(d.setName(doc, e.target.value), "name")} />
        </div>
        <div className="edit-grid">
          {CONTACT_FIELDS.map((f) => (
            <div key={f.key} className="field">
              <label htmlFor={`contact-${f.key}`}>{f.label}</label>
              <input
                id={`contact-${f.key}`}
                className="input"
                type={f.type ?? "text"}
                maxLength={LIMITS.field}
                autoComplete="off"
                value={doc.content.contact[f.key] ?? ""}
                onChange={(e) => change(d.setContact(doc, f.key, e.target.value), `contact-${f.key}`)}
              />
            </div>
          ))}
        </div>
      </section>

      {sections.map((section, position) => {
        const def = SECTION_DEFS[section.type];
        const headingId = `edit-${section.id}`;
        const sectionName = section.title || def.defaultTitle;
        return (
          <section
            key={section.id}
            className={`card${section.visible ? "" : " edit-hidden"}`}
            aria-labelledby={headingId}
            {...dropTarget("section", "sections", section.id, (from) => change(d.moveSection(doc, from, position)))}
          >
            <div className="edit-section-head">
              {dragHandle("section", "sections", section.id)}
              <h2 id={headingId}>{sectionName}</h2>
              {!section.visible && <span className="badge">Hidden: not in the resume</span>}
              <span className="edit-section-actions">
                <button type="button" className="btn btn-sm" disabled={position === 0} onClick={() => change(d.moveSection(doc, section.id, position - 1))}>
                  Move up<span className="sr-only"> the {sectionName} section</span>
                </button>
                <button type="button" className="btn btn-sm" disabled={position === sections.length - 1} onClick={() => change(d.moveSection(doc, section.id, position + 1))}>
                  Move down<span className="sr-only"> the {sectionName} section</span>
                </button>
                <button type="button" className="btn btn-sm" onClick={() => change(d.setSectionVisible(doc, section.id, !section.visible))}>
                  {section.visible ? "Hide" : "Show"}
                  <span className="sr-only"> the {sectionName} section {section.visible ? "from" : "in"} the resume</span>
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
                  onClick={() => (d.isSectionPopulated(section) ? setRemovingSection(section) : change(d.removeSection(doc, section.id)))}
                >
                  Remove<span className="sr-only"> the {sectionName} section</span>
                </button>
              </span>
            </div>
            <div className="field inline">
              <label htmlFor={`${section.id}-title`}>Heading shown in the resume</label>
              <input id={`${section.id}-title`} className="input" maxLength={LIMITS.title} value={section.title} aria-describedby={issuesAt(section.id, null, null).length > 0 ? `${section.id}-issues` : undefined} onChange={(e) => change(d.setSectionTitle(doc, section.id, e.target.value), `${section.id}-title`)} />
            </div>

            {issueLines(def.singleEntry ? issues.filter((i) => i.sectionId === section.id) : issuesAt(section.id, null, null), `${section.id}-issues`)}

            {def.singleEntry ? (
              <div className="field">
                <label htmlFor={`${section.id}-text`}>Text</label>
                <textarea
                  id={`${section.id}-text`}
                  className="textarea"
                  rows={5}
                  maxLength={LIMITS.multiline}
                  value={section.entries[0]?.fields.text ?? ""}
                  onChange={(e) => change(d.setSingleEntryField(doc, section.id, "text", e.target.value), `${section.id}-text`)}
                />
              </div>
            ) : (
              <>
                {section.entries.map((entry, index) => {
                  const heading = entryHeading(section, entry).title || `New ${def.entryNoun}`;
                  return (
                    <fieldset key={entry.id} className="edit-entry" {...dropTarget("entry", section.id, entry.id, (from) => change(d.moveEntry(doc, section.id, from, index)))}>
                      <legend>{heading}</legend>
                      {issueLines(issuesAt(section.id, entry.id, null, def.fields), `${entry.id}-issues`)}
                      <div className="edit-grid">{def.fields.map((f) => fieldInput(section, entry, f))}</div>
                      {def.bulletsLabel && points(section, entry, def.bulletsLabel, heading)}
                      <div className="edit-entry-actions">
                        {dragHandle("entry", section.id, entry.id)}
                        <button type="button" className="btn btn-sm" disabled={index === 0} onClick={() => change(d.moveEntry(doc, section.id, entry.id, index - 1))}>
                          Move up<span className="sr-only"> {heading}</span>
                        </button>
                        <button type="button" className="btn btn-sm" disabled={index === section.entries.length - 1} onClick={() => change(d.moveEntry(doc, section.id, entry.id, index + 1))}>
                          Move down<span className="sr-only"> {heading}</span>
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-danger"
                          onClick={() => (d.isEntryPopulated(entry) ? setRemoving({ section, entry }) : change(d.removeEntry(doc, section.id, entry.id)))}
                        >
                          Remove this {def.entryNoun}
                          <span className="sr-only"> ({heading})</span>
                        </button>
                      </div>
                    </fieldset>
                  );
                })}
                {section.entries.length < LIMITS.entries && (
                  <div>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => {
                        const added = d.addEntry(doc, section.id);
                        const first = def.fields.find((f) => f.kind !== "employment" && f.kind !== "checkbox");
                        if (first) focusNext.current = `${added.entryId}-${first.key}`;
                        change(added.doc);
                      }}
                    >
                      Add a {def.entryNoun}
                    </button>
                  </div>
                )}
              </>
            )}
          </section>
        );
      })}

      {addable.length > 0 && sections.length < LIMITS.sections && (
        <section className="card" aria-labelledby="edit-add-section-heading">
          <h2 id="edit-add-section-heading">Add a section</h2>
          <div className="edit-add-section">
            <div className="field">
              <label htmlFor="edit-add-section-type">Kind of section</label>
              <select id="edit-add-section-type" className="input" value={adding} onChange={(e) => setAdding(e.target.value as SectionType | "")}>
                <option value="">Choose…</option>
                {addable.map((type) => (
                  <option key={type} value={type}>
                    {SECTION_DEFS[type].defaultTitle}
                  </option>
                ))}
              </select>
            </div>
            <button type="button" className="btn" disabled={!adding} onClick={addSection}>
              Add section
            </button>
          </div>
          <p className="hint">It goes at the end; move it up from there. Its heading can be changed.</p>
        </section>
      )}

      {elsewhere.length > 0 && (
        <div className="notice warning">
          <div>
            <strong>Worth checking</strong>
            <ul className="plain-list">
              {elsewhere.map((i, n) => (
                <li key={n}>{i.message}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
      {problem && (
        <div className="notice error" role="alert">
          <div>{problem}</div>
        </div>
      )}
      {(!auto || saveState.status === "error") && (
        <FormErrorNotice title={fixTitle("This resume is not saved yet.", toFix.length)} issues={toFix} attempt={auto ? 0 : attempt} testId="resume-form-errors" />
      )}

      {auto && saveState.status === "conflict" && (
        <div className="notice error" role="alert">
          <div>
            <strong>This resume was changed somewhere else, so your latest changes were not saved.</strong>
            <p>Nothing has been overwritten. Copy anything you need from this page, then load the latest version to carry on; what you typed here since the last save is given up.</p>
            <div className="actions">
              <button type="button" className="btn btn-sm" disabled={reloading} aria-busy={reloading} onClick={loadLatest}>
                {reloading ? "Loading…" : "Load the latest version"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Stays in view while the form is scrolled. */}
      <div className="edit-bar">
        <span className="save-status" role="status">
          {auto ? [status, autoStatus].filter(Boolean).join(" ") : status || (dirty ? "You have unsaved changes." : "")}
          {auto && (saveState.status === "offline" || saveState.status === "error") && !nameMissing && (
            <>
              {" "}
              <button type="button" className="btn btn-sm" onClick={() => saver.current?.flush()}>
                Try again now
              </button>
            </>
          )}
        </span>
        <span className="apply-buttons">
          <button type="button" className="btn" disabled={busy || !canUndo(history)} onClick={() => step("undo")}>
            Undo
          </button>
          <button type="button" className="btn" disabled={busy || !canRedo(history)} onClick={() => step("redo")}>
            Redo
          </button>
          {auto ? (
            <button type="button" className="btn btn-primary" disabled={saveState.status === "conflict"} onClick={finish}>
              Done
            </button>
          ) : (
            <>
              <button type="button" className="btn" disabled={busy} onClick={() => (dirty ? setLeaving(true) : onDone(everSaved))}>
                {dirty ? "Cancel" : "Done"}
              </button>
              <button type="button" className="btn btn-primary" disabled={busy || !dirty} aria-busy={busy} onClick={save}>
                {busy ? "Saving…" : "Save changes"}
              </button>
            </>
          )}
        </span>
      </div>

      <ConfirmDialog
        open={leaving}
        title="Discard your changes?"
        danger
        confirmLabel="Discard changes"
        message={<p>What you changed since the last save will be lost.</p>}
        onConfirm={() => {
          setLeaving(false);
          clearDraft(storage, resume.id);
          onDone(everSaved);
        }}
        onClose={() => setLeaving(false)}
      />
      <ConfirmDialog
        open={removingSection !== null}
        title="Remove this section?"
        danger
        confirmLabel="Remove section"
        message={
          <p>
            “{removingSection ? removingSection.title || SECTION_DEFS[removingSection.type].defaultTitle : ""}” and everything in it will be taken out of
            the resume. To keep it but leave it out of the resume, hide it instead. It is not final until you save, and Undo brings it back.
          </p>
        }
        onConfirm={() => {
          if (removingSection) change(d.removeSection(doc, removingSection.id));
          setRemovingSection(null);
        }}
        onClose={() => setRemovingSection(null)}
      />
      <ConfirmDialog
        open={removing !== null}
        title={`Remove this ${removing ? SECTION_DEFS[removing.section.type].entryNoun : "entry"}?`}
        danger
        confirmLabel="Remove"
        message={
          <p>
            “{removing ? entryHeading(removing.section, removing.entry).title || "This entry" : ""}” and everything under it will be taken out of the
            resume. It is not final until you save.
          </p>
        }
        onConfirm={() => {
          if (removing) change(d.removeEntry(doc, removing.section.id, removing.entry.id));
          setRemoving(null);
        }}
        onClose={() => setRemoving(null)}
      />
      </div>
      <aside className="edit-preview" aria-label="Preview">
        <p className="hint edit-preview-note">How the resume reads with what is in the form now. Fonts and page breaks are in the download.</p>
        <ResumeSheet content={preview.content} order={d.sectionOrder(preview)} label="Preview of the resume" idPrefix="pre" />
      </aside>
      <ResumeVersions
        resumeId={resume.id}
        currentRevisionId={revisionId}
        open={versionsOpen}
        onClose={() => setVersionsOpen(false)}
        onRestore={(content, design, revisionNo) => {
          change({ name: doc.name, content, design });
          setVersionsOpen(false);
          setStatus(`Version ${revisionNo} is back. Undo takes this back.`);
        }}
      />
    </div>
  );
}
