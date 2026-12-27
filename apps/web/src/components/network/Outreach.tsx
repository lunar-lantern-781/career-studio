"use client";

import { useEffect, useRef, useState } from "react";
import { api, describeError } from "@/lib/api";
import { dayAndTime } from "@/lib/library";
import { OUTREACH, outreachLabel, type Outreach, type OutreachKind, type SavedContact } from "@/lib/network";

/**
 * Writing a message to a saved contact (ADR 0051): which kind, about which of the person's jobs. The message is
 * written from their own profile and resume and shown for them to copy and send themselves: Career Studio sends nothing.
 */
export function Composer({ contact, jobs, positionId, onWritten }: {
  contact: SavedContact;
  jobs: { id: string; title: string; clientName: string | null }[];
  positionId?: string | null;
  onWritten: (message: Outreach) => void;
}) {
  const [kind, setKind] = useState<OutreachKind>("message");
  const [job, setJob] = useState<string>(positionId ?? contact.jobs[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const id = `compose-${contact.id}`;

  const write = async () => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try {
      onWritten((await api.writeOutreach(contact.id, kind, job || null)).data);
    } catch (e) {
      setProblem(describeError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="net-compose" role="group" aria-labelledby={`${id}-heading`}>
      <h3 id={`${id}-heading`}>Write a message to {contact.name}</h3>
      <div className="net-compose-fields">
        <div className="field">
          <label htmlFor={`${id}-kind`}>Message</label>
          <select id={`${id}-kind`} className="input" value={kind} onChange={(e) => setKind(e.target.value as OutreachKind)} aria-describedby={`${id}-hint`}>
            {OUTREACH.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor={`${id}-job`}>About</label>
          <select id={`${id}-job`} className="input" value={job} onChange={(e) => setJob(e.target.value)}>
            <option value="">No particular job</option>
            {jobs.map((j) => (
              <option key={j.id} value={j.id}>
                {j.title}
                {j.clientName ? ` at ${j.clientName}` : ""}
              </option>
            ))}
          </select>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => void write()} disabled={busy} aria-busy={busy}>
          {busy ? "Writing…" : "Write it"}
        </button>
      </div>
      <p id={`${id}-hint`} className="hint">
        {OUTREACH.find((o) => o.id === kind)?.hint} Written from your own profile and resume only. You send it yourself; nothing is sent from here.
      </p>
      {problem && (
        <p className="field-error" role="alert">
          {problem}
        </p>
      )}
    </div>
  );
}

/** One message: to copy, to put in Gmail as a draft, and to mark as sent or answered. */
export function OutreachCard({ message, contact, onChange, onDelete, sticky = false, fresh = false }: {
  message: Outreach;
  /** The actions stay at the foot of the screen while the message is in view (the chosen contact's newest one). */
  sticky?: boolean;
  /** Just written: it is brought into view. */
  fresh?: boolean;
  contact: Pick<SavedContact, "email" | "profileUrl" | "linkedInSearch"> | null;
  onChange: (message: Outreach) => void;
  onDelete?: (id: string) => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [said, setSaid] = useState("");
  const [note, setNote] = useState(message.responseNote ?? "");
  const card = useRef<HTMLElement>(null);
  useEffect(() => {
    if (fresh) card.current?.scrollIntoView({ block: "nearest" });
  }, [fresh]);
  const email = message.kind !== "connection";
  const full = message.subject ? `Subject: ${message.subject}\n\n${message.body}` : message.body;

  const run = async (what: string, action: () => Promise<{ data: Outreach }>, done: string) => {
    if (busy) return;
    setBusy(what);
    setProblem(null);
    try {
      onChange((await action()).data);
      setSaid(done);
    } catch (e) {
      setProblem(describeError(e));
    } finally {
      setBusy(null);
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message.kind === "connection" ? message.body : full);
      setSaid("Copied.");
    } catch {
      setProblem("It could not be copied: select the text and copy it instead.");
    }
  };
  const mailto = contact?.email ? `mailto:${encodeURIComponent(contact.email)}?subject=${encodeURIComponent(message.subject ?? "")}&body=${encodeURIComponent(message.body)}` : null;

  return (
    <article ref={card} className="net-message" aria-labelledby={`msg-${message.id}`}>
      <header>
        <h4 id={`msg-${message.id}`}>
          {outreachLabel(message.kind)}
          {message.positionTitle && <span className="muted"> · {message.positionTitle}</span>}
        </h4>
        <span className="hint">
          {dayAndTime(message.createdAt)}
          {message.method !== "ai" && " · written plainly"}
          {message.sentAt && ` · sent ${dayAndTime(message.sentAt)}`}
          {message.responseAt && ` · answered ${dayAndTime(message.responseAt)}`}
        </span>
      </header>
      {message.subject && <p className="net-subject">Subject: {message.subject}</p>}
      <pre className="net-body">{message.body}</pre>
      {message.kind === "connection" && <p className="hint">{message.body.length} of 300 characters.</p>}
      {message.toFill.length > 0 && (
        <div className="notice" role="note">
          <div>
            <strong>Fill in before sending</strong>
            <p>{message.toFill.join("; ")}</p>
          </div>
        </div>
      )}
      {message.warnings.map((w) => (
        <div key={w} className="notice warning" role="note">
          <div>
            <p>{w}</p>
          </div>
        </div>
      ))}
      <div className={`net-actions${sticky ? " is-sticky" : ""}`}>
        <button type="button" className="btn btn-sm" onClick={() => void copy()}>
          Copy
        </button>
        {message.kind === "connection" && contact && (
          <a className="btn btn-sm" href={contact.profileUrl ?? contact.linkedInSearch} target="_blank" rel="noopener noreferrer">
            {contact.profileUrl ? "Open their profile" : "Find them on LinkedIn"}
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        )}
        {email && mailto && (
          <a className="btn btn-sm" href={mailto}>
            Open in your email
          </a>
        )}
        {email && contact?.email && !message.inGmail && (
          <button type="button" className="btn btn-sm" disabled={busy !== null} aria-busy={busy === "draft"} onClick={() => void run("draft", () => api.draftOutreach(message.id), "It is in your Gmail drafts. Nothing was sent.")}>
            Put in Gmail as a draft
          </button>
        )}
        {message.inGmail && <span className="badge">In your Gmail drafts</span>}
        <button type="button" className="btn btn-sm" disabled={busy !== null} aria-pressed={message.sentAt !== null}
          onClick={() => void run("sent", () => api.updateOutreach(message.id, { sent: message.sentAt === null }), message.sentAt === null ? "Marked as sent." : "No longer marked as sent.")}>
          {message.sentAt ? "Sent ✓" : "I sent it"}
        </button>
        {onDelete && (
          <button type="button" className="btn btn-sm btn-quiet" onClick={() => onDelete(message.id)}>
            Delete<span className="sr-only"> this {outreachLabel(message.kind).toLowerCase()}</span>
          </button>
        )}
      </div>
      {message.sentAt && (
        <div className="net-reply">
          <label htmlFor={`reply-${message.id}`}>What they answered</label>
          <div className="net-reply-row">
            <input id={`reply-${message.id}`} className="input" value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} placeholder="For example: call on Friday" />
            <button type="button" className="btn btn-sm" disabled={busy !== null}
              onClick={() => void run("reply", () => api.updateOutreach(message.id, { responded: true, responseNote: note }), "Their answer is kept.")}>
              {message.responseAt ? "Save" : "They answered"}
            </button>
          </div>
        </div>
      )}
      <p className="sr-only" role="status">
        {said}
      </p>
      {said && <p className="hint" aria-hidden="true">{said}</p>}
      {problem && (
        <p className="field-error" role="alert">
          {problem}
        </p>
      )}
    </article>
  );
}
