"use client";

import { useEffect, useRef, useState } from "react";
import { ApiError, api, describeError } from "@/lib/api";
import * as d from "@/lib/editor/document";
import type { Doc } from "@/lib/editor/document";
import { LIMITS, SECTION_DEFS, formatMonthInput, parseMonthInput, type FieldDef } from "@/lib/editor/sections";
import { entryHeading } from "@/lib/resumeView";
import type { Contact, Entry, Issue, Resume, Section } from "@/lib/types";
import { ConfirmDialog } from "./Dialog";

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
 * Edits a resume in place: name and contact details, then each section with its entries and points.
 * Nothing is saved until "Save changes"; leaving with unsaved changes asks first.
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
  const [doc, setDoc] = useState<Doc>(saved);
  const [etag, setEtag] = useState(initialEtag);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [issues, setIssues] = useState<Issue[]>([]);
  const [status, setStatus] = useState("");
  const [everSaved, setEverSaved] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [removing, setRemoving] = useState<{ section: Section; entry: Entry } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const focusNext = useRef<string | null>(null);
  const dirty = !d.sameDoc(doc, saved);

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

  const change = (next: Doc) => {
    setDoc(next);
    setStatus("");
  };

  const save = async () => {
    if (busy || !dirty) return;
    const clean = d.cleanForSave(doc);
    if (!clean.name) {
      setProblem("Give the resume a name.");
      root.current?.querySelector<HTMLElement>("#resume-edit-name")?.focus();
      return;
    }
    setBusy(true);
    setProblem(null);
    setStatus("Saving…");
    try {
      const r = await api.saveResume(resume.id, clean, etag);
      const next = { ...clean, design: r.data.design };
      setSaved(next);
      setDoc(next);
      setIssues(r.data.issues);
      if (r.etag) setEtag(r.etag);
      setEverSaved(true);
      setStatus("Saved.");
    } catch (e) {
      setStatus("");
      if (e instanceof ApiError && e.status === 412)
        setProblem("This resume was changed somewhere else since you opened it, so it was not saved. Copy anything you need, leave the editor and open it again.");
      else if (e instanceof ApiError && e.status === 422) {
        setIssues(e.issues);
        const details = [...Object.values(e.errors).flat(), ...e.issues.filter((i) => i.severity === "error").map((i) => i.message)];
        setProblem(details.length > 0 ? `Not saved. ${details.join(" ")}` : `Not saved. ${e.message}`);
      } else setProblem(`Not saved. ${describeError(e)}`);
    } finally {
      setBusy(false);
    }
  };

  const fieldInput = (section: Section, entry: Entry, f: FieldDef) => {
    const id = `${entry.id}-${f.key}`;
    const value = entry.fields[f.key] ?? "";
    const set = (v: string) => change(d.setField(doc, section.id, entry.id, f.key, v));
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
          <textarea id={id} className="textarea" rows={4} maxLength={LIMITS.multiline} value={value} onChange={(e) => set(e.target.value)} />
        ) : (
          <input id={id} className="input" type={f.kind === "url" ? "url" : "text"} maxLength={LIMITS.field} placeholder={f.placeholder} value={value} onChange={(e) => set(e.target.value)} />
        )}
      </div>
    );
  };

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
              <li key={b.id}>
                {single ? (
                  <input id={b.id} className="input" aria-label={name} maxLength={LIMITS.field} value={b.text} onChange={(e) => change(d.setBullet(doc, section.id, entry.id, b.id, e.target.value))} />
                ) : (
                  <textarea id={b.id} className="textarea" rows={2} aria-label={name} maxLength={LIMITS.bullet} value={b.text} onChange={(e) => change(d.setBullet(doc, section.id, entry.id, b.id, e.target.value))} />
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

  const sections = d.orderedSections(doc);

  return (
    <div className="profile" ref={root}>
      {keepsFormat && (
        <div className="notice warning">
          <div>
            <strong>This resume keeps the formatting of your own Word file.</strong>
            <p>
              Changes saved here cannot be written into that file, so after saving, the Word download uses the standard layout. To keep
              your formatting, edit the Word file instead and upload it again.
            </p>
          </div>
        </div>
      )}

      <section className="card" aria-labelledby="edit-contact-heading">
        <h2 id="edit-contact-heading">Name and contact details</h2>
        <div className="field">
          <label htmlFor="resume-edit-name">Name of this resume in your library</label>
          <input id="resume-edit-name" className="input" maxLength={LIMITS.name} value={doc.name} onChange={(e) => change(d.setName(doc, e.target.value))} />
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
                onChange={(e) => change(d.setContact(doc, f.key, e.target.value))}
              />
            </div>
          ))}
        </div>
      </section>

      {sections.map((section) => {
        const def = SECTION_DEFS[section.type];
        const headingId = `edit-${section.id}`;
        return (
          <section key={section.id} className="card" aria-labelledby={headingId}>
            <h2 id={headingId}>{section.title || def.defaultTitle}</h2>
            <div className="field inline">
              <label htmlFor={`${section.id}-title`}>Heading shown in the resume</label>
              <input id={`${section.id}-title`} className="input" maxLength={LIMITS.title} value={section.title} onChange={(e) => change(d.setSectionTitle(doc, section.id, e.target.value))} />
            </div>

            {def.singleEntry ? (
              <div className="field">
                <label htmlFor={`${section.id}-text`}>Text</label>
                <textarea
                  id={`${section.id}-text`}
                  className="textarea"
                  rows={5}
                  maxLength={LIMITS.multiline}
                  value={section.entries[0]?.fields.text ?? ""}
                  onChange={(e) => change(d.setSingleEntryField(doc, section.id, "text", e.target.value))}
                />
              </div>
            ) : (
              <>
                {section.entries.map((entry, index) => {
                  const heading = entryHeading(section, entry).title || `New ${def.entryNoun}`;
                  return (
                    <fieldset key={entry.id} className="edit-entry">
                      <legend>{heading}</legend>
                      <div className="edit-grid">{def.fields.map((f) => fieldInput(section, entry, f))}</div>
                      {def.bulletsLabel && points(section, entry, def.bulletsLabel, heading)}
                      <div className="edit-entry-actions">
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

      {issues.length > 0 && (
        <div className="notice warning">
          <div>
            <strong>Worth checking</strong>
            <ul className="plain-list">
              {issues.map((i, n) => (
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

      {/* Stays in view while the form is scrolled. */}
      <div className="edit-bar">
        <span className="save-status" role="status">
          {status || (dirty ? "You have unsaved changes." : "")}
        </span>
        <span className="apply-buttons">
          <button type="button" className="btn" disabled={busy} onClick={() => (dirty ? setLeaving(true) : onDone(everSaved))}>
            {dirty ? "Cancel" : "Done"}
          </button>
          <button type="button" className="btn btn-primary" disabled={busy || !dirty} aria-busy={busy} onClick={save}>
            {busy ? "Saving…" : "Save changes"}
          </button>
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
          onDone(everSaved);
        }}
        onClose={() => setLeaving(false)}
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
  );
}
