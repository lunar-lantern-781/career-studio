"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Segmented } from "./Tabs";
import { ApiError, api, describeError } from "@/lib/api";
import * as d from "@/lib/editor/document";
import type { Doc } from "@/lib/editor/document";
import { LIMITS } from "@/lib/editor/sections";
import { newId } from "@/lib/format";
import { entryHeading } from "@/lib/resumeView";
import type { Bullet, Entry, Section } from "@/lib/types";
import { DownloadControl } from "./DownloadControl";
import { ResumeSheet } from "./ResumeSheet";
import { Says } from "./Says";
import { oneLine, toIssues } from "@/lib/formErrors";

type Load = { kind: "loading" } | { kind: "error"; message: string; gone: boolean } | { kind: "ready" };

/** The parts of a resume that are changed most often after tailoring, and so are offered beside the preview. */
const QUICK_TYPES = new Set<Section["type"]>(["summary", "skills", "experience", "projects"]);

/** A group of skills as one line of text. What is typed is kept as typed; the skills are read from it. */
function SkillsBox({ id, label, bullets, onBullets }: { id: string; label: string; bullets: Bullet[]; onBullets: (next: Bullet[]) => void }) {
  const [text, setText] = useState(() => bullets.map((b) => b.text).join(", "));
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <textarea
        id={id}
        className="textarea"
        rows={3}
        value={text}
        aria-describedby={`${id}-hint`}
        onChange={(e) => {
          setText(e.target.value);
          const names = [...new Set(e.target.value.split(/[,\n]/).map((s) => s.trim()).filter(Boolean))].slice(0, LIMITS.bullets);
          // A skill that is still there keeps its identity, so only what was really changed counts as a change.
          onBullets(names.map((name) => bullets.find((b) => b.text === name) ?? { id: newId("b"), text: name.slice(0, LIMITS.bullet) }));
        }}
      />
      <span id={`${id}-hint`} className="hint">
        Separate skills with commas.
      </span>
    </div>
  );
}

/**
 * The tailored resume, shown before anything is downloaded (ADR 0046): the resume as it reads on one side, and
 * on the other the few things people change at this point (the summary, the skills, the points under each
 * position and project) with a way to add a point. The preview follows what is typed. Nothing is saved until
 * "Save changes" or a download, because saving a change gives up the formatting of an uploaded Word file.
 */
export function TailoredPreview({ resumeId, announce }: { resumeId: string; announce: (message: string) => void }) {
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [reloadToken, setReloadToken] = useState(0);
  const [doc, setDoc] = useState<Doc | null>(null);
  const [saved, setSaved] = useState<Doc | null>(null);
  const [etag, setEtag] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [keepsFormat, setKeepsFormat] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // On a narrow screen the two take turns; the resume itself comes first, since it is what was asked for.
  const [pane, setPane] = useState<"preview" | "edit">("preview");
  const root = useRef<HTMLDivElement>(null);
  const focusNext = useRef<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoad({ kind: "loading" });
    api
      .getResume(resumeId, controller.signal)
      .then((r) => {
        const first: Doc = { name: r.data.name, content: r.data.content, design: r.data.design };
        setDoc(first);
        setSaved(first);
        setEtag(r.etag);
        setLoad({ kind: "ready" });
      })
      .catch((e: unknown) => {
        if (!controller.signal.aborted) setLoad({ kind: "error", message: describeError(e), gone: e instanceof ApiError && e.status === 404 });
      });
    api
      .getSourceFile(resumeId, controller.signal)
      .then((r) => setKeepsFormat(r.data.sourceFile?.kind === "docx" && r.data.sourceFile.current))
      .catch(() => undefined); // the panel still works; it just cannot give the warning
    return () => controller.abort();
  }, [resumeId, reloadToken]);

  const dirty = doc !== null && saved !== null && !d.sameDoc(doc, saved);

  // Leaving with changes typed but not saved asks first.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  useEffect(() => {
    if (!focusNext.current) return;
    root.current?.querySelector<HTMLElement>(`#${CSS.escape(focusNext.current)}`)?.focus();
    focusNext.current = null;
  });

  /** Saves what was typed, if anything was. True when the resume on the server is what the preview shows. */
  const save = async (): Promise<boolean> => {
    if (!doc || !dirty) return true;
    if (busy) return false;
    if (!etag) {
      setProblem("This resume could not be saved from here. Open the full editor to change it.");
      return false;
    }
    setBusy(true);
    setProblem(null);
    try {
      const clean = d.cleanForSave(doc);
      const r = await api.saveResume(resumeId, clean, etag);
      const next = { ...clean, design: r.data.design };
      setDoc(next);
      setSaved(next);
      if (r.etag) setEtag(r.etag);
      setKeepsFormat(false);
      setRevision((n) => n + 1);
      announce("Your changes to the tailored resume were saved.");
      return true;
    } catch (e) {
      const message =
        e instanceof ApiError && e.status === 412
          ? "This resume was changed somewhere else since it was opened here, so your changes were not saved. Copy anything you need and reload the page."
          : e instanceof ApiError && e.status === 422
            ? oneLine([...toIssues(e.errors), ...e.issues.filter((i) => i.severity === "error").map((i) => ({ id: null, label: "This resume", message: i.message }))], describeError(e))
            : describeError(e);
      setProblem(message);
      announce(`Your changes could not be saved. ${message}`);
      return false;
    } finally {
      setBusy(false);
    }
  };

  // The download is offered whatever happens to the preview: a resume that cannot be shown can still be fetched.
  if (load.kind !== "ready" || !doc)
    return (
      <div className="tp" ref={root}>
        <div className="tp-download">
          <DownloadControl resumeId={resumeId} announce={announce} plain />
        </div>
        {load.kind === "loading" ? (
          <p className="hint is-loading">Loading the preview…</p>
        ) : (
          <div className="notice warning" role="status">
            <div>
              <strong>The preview could not be shown.</strong>
              <p>
                <Says text={load.kind === "error" ? load.message : "The resume could not be read."} />{load.kind === "error" && load.gone ? null : " You can still download the resume above."}
              </p>
            </div>
            <div className="actions">
              <button type="button" className="btn btn-sm" onClick={() => setReloadToken((n) => n + 1)}>
                Try again
              </button>
            </div>
          </div>
        )}
      </div>
    );

  const sections = d.orderedSections(doc).filter((s) => s.visible && QUICK_TYPES.has(s.type) && s.entries.length > 0);
  const firstWithPoints = sections.find((s) => s.type === "experience" || s.type === "projects");

  const points = (section: Section, entry: Entry, open: boolean) => {
    const heading = entryHeading(section, entry);
    const title = heading.title || section.title;
    return (
      <details key={entry.id} className="tp-group" open={open || undefined}>
        <summary>
          <span className="tp-group-title">{title}</span>
          {heading.detail && <span className="hint">{heading.detail}</span>}
          <span className="tab-note">{entry.bullets.length}</span>
        </summary>
        <ul className="tp-points" aria-label={`Points under ${title}`}>
          {entry.bullets.map((b, i) => (
            <li key={b.id}>
              <textarea
                id={`tp-${b.id}`}
                className="textarea"
                rows={2}
                maxLength={LIMITS.bullet}
                value={b.text}
                aria-label={`Point ${i + 1} under ${title}`}
                onChange={(e) => setDoc(d.setBullet(doc, section.id, entry.id, b.id, e.target.value))}
              />
              <button type="button" className="btn btn-sm" onClick={() => setDoc(d.removeBullet(doc, section.id, entry.id, b.id))}>
                Remove<span className="sr-only"> point {i + 1} under {title}</span>
              </button>
            </li>
          ))}
        </ul>
        <button
          type="button"
          className="btn btn-sm"
          disabled={entry.bullets.length >= LIMITS.bullets}
          onClick={() => {
            const added = d.addBullet(doc, section.id, entry.id);
            focusNext.current = `tp-${added.bulletId}`;
            setDoc(added.doc);
          }}
        >
          Add a point<span className="sr-only"> under {title}</span>
        </button>
      </details>
    );
  };

  return (
    <div className="tp" ref={root}>
      {/* The main action first: Download (it saves any change first) is in view on a phone as soon as the resume is made. */}
      <div className="tp-download">
        <DownloadControl resumeId={resumeId} announce={announce} before={save} revision={revision} plain />
      </div>
      <div className="tp-bar">
        <div>
          <h3 id="tp-heading">Check it before you download</h3>
          <p className="hint" role="status">
            {busy ? "Saving…" : dirty ? "You have changes that are not saved yet. Downloading saves them first." : "This is the resume as it will be downloaded."}
          </p>
        </div>
        <div className="tp-actions">
          <button type="button" className="btn" onClick={() => void save()} disabled={!dirty || busy} aria-busy={busy}>
            Save changes
          </button>
          <Link className="btn" href={`/me/resumes/${resumeId}/edit`}>
            Open the full editor
          </Link>
        </div>
      </div>

      {keepsFormat && (
        <div className="notice warning">
          <div>
            <strong>This resume keeps the formatting of your own Word file.</strong>
            <p>
              A change saved here cannot be written into that file, so after saving, the Word download uses the standard layout. To see the file exactly as it will
              download now, use “Preview the Word file” below.
            </p>
          </div>
        </div>
      )}
      {problem && (
        <div className="notice error" role="alert">
          <div>
            <strong>Your changes were not saved.</strong>
            <p>
              <Says text={problem} />
            </p>
          </div>
        </div>
      )}



      <Segmented
        className="tp-panes"
        label="Show"
        options={[
          { id: "preview", label: "Preview" },
          { id: "edit", label: "Change something" },
        ]}
        value={pane}
        onChange={(id) => setPane(id as "preview" | "edit")}
      />

      <div className="tp-layout" data-pane={pane}>
        <section className="tp-edit" aria-label="Change something">
          <p className="hint">The preview follows what you type. Open a part to change it.</p>
          {sections.map((section) => {
            if (section.type === "summary") {
              const entry = section.entries[0];
              if (!entry) return null;
              return (
                <details key={section.id} className="tp-group" open>
                  <summary>
                    <span className="tp-group-title">{section.title}</span>
                  </summary>
                  <div className="field">
                    <label htmlFor={`tp-summary-${section.id}`} className="sr-only">
                      {section.title}
                    </label>
                    <textarea
                      id={`tp-summary-${section.id}`}
                      className="textarea"
                      rows={5}
                      maxLength={LIMITS.multiline}
                      value={entry.fields.text ?? ""}
                      onChange={(e) => setDoc(d.setField(doc, section.id, entry.id, "text", e.target.value))}
                    />
                  </div>
                </details>
              );
            }
            if (section.type === "skills")
              return (
                <details key={section.id} className="tp-group">
                  <summary>
                    <span className="tp-group-title">{section.title}</span>
                    <span className="tab-note">{section.entries.reduce((n, e) => n + e.bullets.length, 0)}</span>
                  </summary>
                  {section.entries.map((entry) => (
                    <SkillsBox
                      key={entry.id}
                      id={`tp-skills-${entry.id}`}
                      label={entry.fields.name?.trim() || section.title}
                      bullets={entry.bullets}
                      onBullets={(next) =>
                        setDoc((current) =>
                          current
                            ? { ...current, content: { ...current.content, sections: current.content.sections.map((s) => (s.id !== section.id ? s : { ...s, entries: s.entries.map((x) => (x.id !== entry.id ? x : { ...x, bullets: next })) })) } }
                            : current,
                        )
                      }
                    />
                  ))}
                </details>
              );
            return (
              <div key={section.id} className="tp-section">
                <h4>{section.title}</h4>
                {section.entries.map((entry, i) => points(section, entry, section === firstWithPoints && i === 0))}
              </div>
            );
          })}
          <p className="hint">
            For anything else (contact details, dates, education, a new position), <Link href={`/me/resumes/${resumeId}/edit`}>open the full editor</Link>.
          </p>
        </section>
        <div className="tp-sheet" role="region" aria-label="Preview of the tailored resume" tabIndex={0}>
          <ResumeSheet content={doc.content} order={d.sectionOrder(doc)} label="The tailored resume" idPrefix="tp-sec" />
        </div>
      </div>
    </div>
  );
}
