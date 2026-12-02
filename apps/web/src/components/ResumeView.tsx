"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ApiError, api, describeError } from "@/lib/api";
import { relativeDay } from "@/lib/format";
import { entryHeading, resumeStats, shownSections, statsLabel } from "@/lib/resumeView";
import type { Resume } from "@/lib/types";
import { AppShell } from "./AppShell";
import { DownloadControl } from "./DownloadControl";
import { ResumeEditor } from "./ResumeEditor";

type LoadState = { kind: "loading" } | { kind: "missing" } | { kind: "error"; message: string } | { kind: "ready"; resume: Resume; etag: string | null };

/** A resume as it reads, with a button to edit it: contact line, then each section with its entries and bullet points. */
export function ResumeView() {
  const { id } = useParams<{ id: string }>();
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [reloadToken, setReloadToken] = useState(0);
  const [announcement, setAnnouncement] = useState("");
  const [editing, setEditing] = useState(false);
  // Whether the person's own Word file is still used for this resume: editing here ends that.
  const [keepsFormat, setKeepsFormat] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setState({ kind: "loading" });
    api
      .getResume(id, controller.signal)
      .then((r) => setState({ kind: "ready", resume: r.data, etag: r.etag }))
      .catch((e: unknown) => {
        if (controller.signal.aborted) return;
        setState(e instanceof ApiError && e.status === 404 ? { kind: "missing" } : { kind: "error", message: describeError(e) });
      });
    api
      .getSourceFile(id, controller.signal)
      .then((r) => setKeepsFormat(r.data.sourceFile?.kind === "docx" && r.data.sourceFile.current))
      .catch(() => undefined); // the editor still works; it just cannot give the warning
    return () => controller.abort();
  }, [id, reloadToken]);

  // A resume with nothing in it yet (just created) opens straight in the editor: there is nothing to read.
  const openedEmpty = useRef(false);
  useEffect(() => {
    if (state.kind !== "ready" || openedEmpty.current) return;
    openedEmpty.current = true;
    const { content } = state.resume;
    if (state.resume.status !== "archived" && state.etag && !content.contact.fullName?.trim() && shownSections(content).length === 0) setEditing(true);
  }, [state]);

  if (state.kind !== "ready") {
    return (
      <AppShell>
        <p>
          <Link href="/resumes">← All resumes</Link>
        </p>
        {state.kind === "loading" && (
          <div aria-busy="true" aria-label="Loading resume">
            <div className="skeleton" />
          </div>
        )}
        {state.kind === "missing" && (
          <div className="empty">
            <h1>Resume not found</h1>
            <p className="muted">It may have been deleted.</p>
          </div>
        )}
        {state.kind === "error" && (
          <div className="notice error" role="alert">
            <div>
              <strong>This resume could not be loaded.</strong>
              <p>{state.message}</p>
            </div>
            <div className="actions">
              <button type="button" className="btn btn-sm" onClick={() => setReloadToken((n) => n + 1)}>
                Try again
              </button>
            </div>
          </div>
        )}
      </AppShell>
    );
  }

  const { resume, etag } = state;
  const canEdit = resume.status !== "archived" && etag !== null;

  if (editing && etag)
    return (
      <AppShell>
        <div className="page-head">
          <div>
            <h1>Edit resume</h1>
            <p className="muted">{resume.name}</p>
          </div>
        </div>
        <ResumeEditor
          resume={resume}
          etag={etag}
          keepsFormat={keepsFormat}
          onDone={(changed) => {
            setEditing(false);
            if (changed) setReloadToken((n) => n + 1);
          }}
        />
      </AppShell>
    );

  const { contact } = resume.content;
  const sections = shownSections(resume.content);
  const contactLine = [contact.email, contact.phone, contact.location, contact.linkedin, contact.portfolio].filter((v) => v && v.trim());

  return (
    <AppShell>
      <p>
        <Link href="/resumes">← All resumes</Link>
      </p>
      <div className="page-head">
        <div>
          <h1>{resume.name}</h1>
          <p className="muted">
            {statsLabel(resumeStats(resume.content))} · Updated {relativeDay(resume.updatedAt)}
          </p>
        </div>
        {canEdit && (
          <div className="head-actions">
            <button type="button" className="btn btn-primary" onClick={() => setEditing(true)}>
              Edit resume
            </button>
          </div>
        )}
      </div>

      <div className="profile">
        <section className="card" aria-labelledby="download-heading">
          <h2 id="download-heading">Download</h2>
          <p className="muted">
            A one-column file with plain headings and no tables or text boxes, so applicant tracking systems can read it.
            {resume.status === "archived" ? " An archived resume cannot be edited: restore it first." : ""}
          </p>
          <DownloadControl resumeId={resume.id} announce={setAnnouncement} />
        </section>
        <div className="sr-only" role="status">
          {announcement}
        </div>

        <article className="card resume-sheet" aria-label="Resume content">
          {(contact.fullName || contactLine.length > 0) && (
            <header className="resume-contact">
              {contact.fullName && <p className="resume-name">{contact.fullName}</p>}
              {contactLine.length > 0 && <p className="muted">{contactLine.join(" · ")}</p>}
            </header>
          )}

          {sections.length === 0 && <p className="muted">This resume has no content yet.</p>}

          {sections.map((section) => (
            <section key={section.id} aria-labelledby={`sec-${section.id}`} className="resume-section">
              <h2 id={`sec-${section.id}`}>{section.title}</h2>
              {section.entries.map((entry) => {
                const heading = entryHeading(section, entry);
                const text = entry.fields.text ?? entry.fields.description ?? "";
                return (
                  <div key={entry.id} className="resume-entry">
                    {heading.title && <h3>{heading.title}</h3>}
                    {heading.detail && <p className="resume-detail">{heading.detail}</p>}
                    {text && <p className="description-text">{text}</p>}
                    {entry.bullets.length > 0 &&
                      (section.type === "skills" ? (
                        <p>{entry.bullets.map((b) => b.text).join(", ")}</p>
                      ) : (
                        <ul>
                          {entry.bullets.map((b) => (
                            <li key={b.id}>{b.text}</li>
                          ))}
                        </ul>
                      ))}
                  </div>
                );
              })}
            </section>
          ))}
        </article>
      </div>
    </AppShell>
  );
}
