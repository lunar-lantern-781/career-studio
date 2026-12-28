"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ApiError, api, describeError } from "@/lib/api";
import { relativeDay } from "@/lib/format";
import {
  CONTACT_KINDS,
  CONTACT_STAGES,
  EMPTY_CONTACT,
  SOURCE_WORDS,
  STAGE_WORDS,
  contactProblems,
  dueLabel,
  kindLabel,
  type ContactForm,
  type ContactStage,
  type Outreach,
  type SavedContact,
} from "@/lib/network";
import { Avatar, type AvatarTone } from "../Avatar";
import { Composer, OutreachCard } from "./Outreach";
import { FormErrorNotice } from "../FormErrorNotice";
import { CHECK_THIS, fixTitle, problemOf, type FormIssue } from "@/lib/formErrors";

/** The pastel a contact takes from where it stands: sky saved, butter waiting for a reply, peach in conversation, mint a meeting, plain closed. */
const CONTACT_TONE: Record<ContactStage, AvatarTone> = { saved: "sky", contacted: "butter", replied: "peach", meeting: "mint", closed: "plain" };

type Job = { id: string; title: string; clientName: string | null };

/** The person's own contacts: the list beside the one chosen, so neither is below the other. */
export function ContactsPanel({ contacts, jobs, selected, onSelect, onChanged, onRemoved }: {
  contacts: SavedContact[];
  jobs: Job[];
  selected: string | null;
  onSelect: (id: string | null) => void;
  onChanged: (contact: SavedContact) => void;
  onRemoved: (id: string) => void;
}) {
  // The form has eight fields: it opens when it is asked for, also while the list is empty.
  const [adding, setAdding] = useState(false);
  const addButton = useRef<HTMLButtonElement>(null);
  const chosen = contacts.find((c) => c.id === selected) ?? null;
  // Choosing a contact (or one being chosen for the person, as after saving a recruiter) puts the Add form away.
  useEffect(() => {
    if (selected) setAdding(false);
  }, [selected]);

  return (
    <div className="net-split" data-chosen={chosen && !adding ? "true" : undefined}>
      <section className="card net-list" aria-labelledby="net-list-heading">
        <div className="net-list-head">
          <h2 id="net-list-heading">Your contacts</h2>
          <button ref={addButton} type="button" className="btn btn-sm" aria-expanded={adding} onClick={() => setAdding((a) => !a)}>
            Add someone
          </button>
        </div>
        {contacts.length === 0 ? (
          <p className="muted">No one yet. Save a recruiter from Find recruiters or from one of your jobs, or add someone you know.</p>
        ) : (
          <ul aria-label="Your contacts">
            {contacts.map((c) => (
              <li key={c.id}>
                <button type="button" className="net-row" aria-current={c.id === selected ? "true" : undefined} onClick={() => {
                    // Also when this contact is already the chosen one: pressing it always shows it.
                    setAdding(false);
                    onSelect(c.id);
                  }}>
                  <Avatar name={c.name} tone={CONTACT_TONE[c.stage]} round />
                  <strong>{c.name}</strong>
                  <span className="muted">{[c.title, c.company].filter(Boolean).join(" · ") || kindLabel(c.kind)}</span>
                  <span className={`badge net-stage is-${c.stage}`}>{STAGE_WORDS[c.stage]}</span>
                  {c.nextReminder && <span className="hint">Reminder {dueLabel(c.nextReminder.dueAt)}</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="net-detail">
        {adding ? (
          <AddContact
            onAdded={(c) => {
              onChanged(c);
              onSelect(c.id);
              setAdding(false);
            }}
            onCancel={() => {
              setAdding(false);
              addButton.current?.focus(); // the Cancel button is gone: the focus goes back to where the form was opened
            }}
          />
        ) : chosen ? (
          <ContactDetail key={chosen.id} contact={chosen} jobs={jobs} onChanged={onChanged} onRemoved={onRemoved} />
        ) : (
          <section className="card">
            <p className="muted">
              {contacts.length === 0 ? "What you have sent someone, and the next message to them, will be here." : "Choose someone from the list to see what you have sent them and write the next message."}
            </p>
          </section>
        )}
      </div>
    </div>
  );
}

const CONTACT_LABELS: Record<string, string> = { name: "Name", title: "Title", company: "Company", email: "Email", profileUrl: "Profile address", location: "Location", specialization: "Recruits for" };

export function AddContact({ onAdded, onCancel, company }: { onAdded: (c: SavedContact) => void; onCancel?: () => void; company?: string | null }) {
  const [form, setForm] = useState<ContactForm>({ ...EMPTY_CONTACT, company: company ?? "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const toFix: FormIssue[] = Object.entries(CONTACT_LABELS).flatMap(([k, label]) => (errors[k] ? [{ id: `add-${k}`, label, message: errors[k]! }] : []));
  const set = (field: keyof ContactForm, value: string) => {
    setForm((f) => ({ ...f, [field]: value }));
    setErrors((e) => ({ ...e, [field]: "" }));
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const local = contactProblems(form);
    setErrors(local as Record<string, string>);
    if (Object.keys(local).length > 0) {
      setAttempt((n) => n + 1);
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      onAdded((await api.addContact(form)).data);
    } catch (err) {
      if (err instanceof ApiError && err.status === 422) {
        const mine = Object.entries(err.errors).filter(([k]) => k in CONTACT_LABELS);
        setErrors(Object.fromEntries(mine.map(([k, v]) => [k, v[0] ?? CHECK_THIS])));
        if (mine.length > 0) setAttempt((n) => n + 1);
        else setProblem(problemOf(err));
      } else setProblem(describeError(err));
    } finally {
      setBusy(false);
    }
  };
  const field = (name: keyof ContactForm, label: string, extra: { type?: string; optional?: boolean; placeholder?: string; max?: number } = {}) => (
    <div className="field">
      <label htmlFor={`add-${name}`}>
        {label} {extra.optional !== false && name !== "name" && <span className="optional">(optional)</span>}
      </label>
      <input id={`add-${name}`} className="input" type={extra.type ?? "text"} value={form[name]} maxLength={extra.max ?? 120} placeholder={extra.placeholder} autoComplete="off"
        onChange={(e) => set(name, e.target.value)} aria-invalid={errors[name] ? true : undefined} aria-describedby={errors[name] ? `add-${name}-error` : undefined} />
      {errors[name] && (
        <span id={`add-${name}-error`} className="field-msg error">
          <span className="tag">Error:</span> {errors[name]}
        </span>
      )}
    </div>
  );
  return (
    <section className="card net-add" aria-labelledby="net-add-heading">
      <h2 id="net-add-heading">Add someone</h2>
      <p className="hint">Someone you found yourself, for example on LinkedIn. Only what you type is kept: nothing is looked up.</p>
      <form className="stack" onSubmit={(e) => void submit(e)} noValidate>
        <FormErrorNotice title={fixTitle("This person is not added yet.", toFix.length)} issues={toFix} attempt={attempt} testId="contact-form-errors" />
        <div className="field-row two">
          {field("name", "Name", { optional: false })}
          {field("title", "Title", { placeholder: "Technical Recruiter" })}
          {field("company", "Company")}
          <div className="field">
            <label htmlFor="add-kind">They are</label>
            <select id="add-kind" className="input" value={form.kind} onChange={(e) => set("kind", e.target.value)}>
              {CONTACT_KINDS.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.label}
                </option>
              ))}
            </select>
          </div>
          {field("email", "Email", { type: "email", max: 254 })}
          {field("profileUrl", "Profile address", { placeholder: "https://www.linkedin.com/in/…", max: 500 })}
          {field("location", "Location")}
          {field("specialization", "Recruits for", { placeholder: "Software engineers" })}
        </div>
        {problem && (
          <p className="field-error" role="alert">
            {problem}
          </p>
        )}
        <div className="form-end">
          {onCancel && (
            <button type="button" className="btn" onClick={onCancel}>
              Cancel
            </button>
          )}
          <button type="submit" className="btn btn-primary" disabled={busy}>
            Add
          </button>
        </div>
      </form>
    </section>
  );
}


/** One contact: who they are and where they came from, where it stands, their jobs, reminders and messages. */
function ContactDetail({ contact, jobs, onChanged, onRemoved }: { contact: SavedContact; jobs: Job[]; onChanged: (c: SavedContact) => void; onRemoved: (id: string) => void }) {
  const [messages, setMessages] = useState<Outreach[] | null>(null);
  const [notes, setNotes] = useState(contact.notes ?? "");
  const [problem, setProblem] = useState<string | null>(null);
  const [said, setSaid] = useState("");
  const [linkJob, setLinkJob] = useState("");
  const [due, setDue] = useState(() => new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10));
  const [reminder, setReminder] = useState("Follow up");
  // Only the last message is shown (the pane stays short); the earlier ones are one press away, and all of them are under Messages.
  const [showEarlier, setShowEarlier] = useState(false);
  const [freshId, setFreshId] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    api
      .outreachMessages(contact.id, controller.signal)
      .then((r) => setMessages(r.data.items))
      .catch(() => setMessages([]));
    return () => controller.abort();
  }, [contact.id]);

  const act = async (what: () => Promise<{ data: SavedContact }>, done: string) => {
    setProblem(null);
    try {
      onChanged((await what()).data);
      setSaid(done);
    } catch (e) {
      setProblem(describeError(e));
    }
  };
  const refresh = () => api.networkContacts().then((r) => r.data.items.find((c) => c.id === contact.id) && onChanged(r.data.items.find((c) => c.id === contact.id)!));

  return (
    <section className="card net-contact" aria-labelledby="net-contact-heading">
      <div className="net-contact-head">
        <div className="net-who">
          <Avatar name={contact.name} tone={CONTACT_TONE[contact.stage]} round large />
          <h2 id="net-contact-heading">{contact.name}</h2>
          <p className="muted">{[contact.title, contact.company, contact.location].filter(Boolean).join(" · ")}</p>
          <p className="hint">
            {kindLabel(contact.kind)} · {contact.source === "manual" ? "added by you" : `from ${SOURCE_WORDS[contact.source] ?? contact.source}`}
            {contact.sourceUrl && (
              <>
                {" "}
                (
                <a href={contact.sourceUrl} target="_blank" rel="noopener noreferrer nofollow">
                  where it was published<span className="sr-only"> (opens in a new tab)</span>
                </a>
                )
              </>
            )}{" "}
            · saved {relativeDay(contact.createdAt)}
          </p>
        </div>
        <div className="field">
          <label htmlFor="net-stage">Where it stands</label>
          <select id="net-stage" className="input" value={contact.stage} onChange={(e) => void act(() => api.updateContact(contact.id, { stage: e.target.value }), "Saved.")}>
            {CONTACT_STAGES.map((s) => (
              <option key={s} value={s}>
                {STAGE_WORDS[s as ContactStage]}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="net-links">
        {contact.email && <a href={`mailto:${contact.email}`}>{contact.email}</a>}
        {contact.phone && <span>{contact.phone}</span>}
        {contact.profileUrl ? (
          <a href={contact.profileUrl} target="_blank" rel="noopener noreferrer nofollow">
            Their profile<span className="sr-only"> (opens in a new tab)</span>
          </a>
        ) : (
          <a href={contact.linkedInSearch} target="_blank" rel="noopener noreferrer">
            Find them on LinkedIn<span className="sr-only"> (opens in a new tab)</span>
          </a>
        )}
      </div>

      <div className="net-two">
        <div className="stack">
          <div className="field">
            <label htmlFor="net-notes">Notes</label>
            <textarea id="net-notes" className="textarea" rows={3} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} />
            <div>
              <button type="button" className="btn btn-sm" disabled={notes === (contact.notes ?? "")} onClick={() => void act(() => api.updateContact(contact.id, { notes }), "Notes saved.")}>
                Save notes
              </button>
            </div>
          </div>
          <div role="group" aria-labelledby="net-jobs-heading">
            <h3 id="net-jobs-heading">Jobs</h3>
            {contact.jobs.length === 0 ? (
              <p className="muted">Not tied to any of your jobs.</p>
            ) : (
              <ul className="net-jobs">
                {contact.jobs.map((j) => (
                  <li key={j.id}>
                    <Link href={`/jobs/${j.id}`}>{j.title}</Link>
                    {j.clientName && <span className="muted"> · {j.clientName}</span>}
                    <button type="button" className="btn btn-sm btn-quiet" onClick={() => void act(() => api.linkContactJob(contact.id, j.id, false), "No longer tied to the job.")}>
                      Untie<span className="sr-only"> from {j.title}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {jobs.some((j) => !contact.jobs.some((c) => c.id === j.id)) && (
              <div className="net-inline">
                <label htmlFor="net-link-job" className="sr-only">
                  Tie to one of your jobs
                </label>
                <select id="net-link-job" className="input" value={linkJob} onChange={(e) => setLinkJob(e.target.value)}>
                  <option value="">Tie to one of your jobs…</option>
                  {jobs.filter((j) => !contact.jobs.some((c) => c.id === j.id)).map((j) => (
                    <option key={j.id} value={j.id}>
                      {j.title}
                      {j.clientName ? ` at ${j.clientName}` : ""}
                    </option>
                  ))}
                </select>
                <button type="button" className="btn btn-sm" disabled={!linkJob} onClick={() => void act(() => api.linkContactJob(contact.id, linkJob, true), "Tied to the job.").then(() => setLinkJob(""))}>
                  Tie
                </button>
              </div>
            )}
          </div>
          <div role="group" aria-labelledby="net-reminder-heading">
            <h3 id="net-reminder-heading">Reminder</h3>
            {contact.nextReminder ? (
              <p>
                {contact.nextReminder.note}: {dueLabel(contact.nextReminder.dueAt)}{" "}
                <button type="button" className="btn btn-sm" onClick={() => void api.completeReminder(contact.nextReminder!.id, true).then(refresh).then(() => setSaid("Reminder done."))}>
                  Done
                </button>
              </p>
            ) : (
              <div className="net-inline">
                <label htmlFor="net-due" className="sr-only">
                  When
                </label>
                <input id="net-due" className="input" type="date" value={due} onChange={(e) => setDue(e.target.value)} />
                <label htmlFor="net-what" className="sr-only">
                  What to do
                </label>
                <input id="net-what" className="input" value={reminder} maxLength={300} onChange={(e) => setReminder(e.target.value)} />
                <button type="button" className="btn btn-sm" disabled={!due || !reminder.trim()}
                  onClick={() => void api.addReminder(contact.id, new Date(`${due}T09:00:00`).toISOString(), reminder).then(refresh).then(() => setSaid("Reminder set.")).catch((e: unknown) => setProblem(describeError(e)))}>
                  Remind me
                </button>
              </div>
            )}
          </div>
          <div>
            <button type="button" className="btn btn-sm btn-danger" onClick={() => void api.deleteContact(contact.id).then(() => onRemoved(contact.id)).catch((e: unknown) => setProblem(describeError(e)))}>
              Delete {contact.name}
            </button>
          </div>
        </div>

        <div className="stack">
          <Composer contact={contact} jobs={jobs} onWritten={(m) => {
            setMessages((list) => [m, ...(list ?? [])]);
            setFreshId(m.id);
            void refresh();
          }} />
          <div role="group" aria-labelledby="net-history-heading">
            <h3 id="net-history-heading">Messages</h3>
            {messages === null ? (
              <p className="muted is-loading">Loading…</p>
            ) : messages.length === 0 ? (
              <p className="muted">None yet.</p>
            ) : (
              <>
                {(showEarlier ? messages : messages.slice(0, 1)).map((m, i) => (
                  <OutreachCard key={m.id} message={m} contact={contact} sticky={i === 0} fresh={m.id === freshId}
                    onChange={(next) => {
                      setMessages((list) => (list ?? []).map((x) => (x.id === next.id ? next : x)));
                      void refresh();
                    }}
                    onDelete={(id) => void api.deleteOutreach(id).then(() => setMessages((list) => (list ?? []).filter((x) => x.id !== id)))} />
                ))}
                {messages.length > 1 && (
                  <button type="button" className="btn btn-sm btn-quiet" aria-expanded={showEarlier} onClick={() => setShowEarlier((v) => !v)}>
                    {showEarlier ? "Show only the last message" : `Show ${messages.length - 1} earlier ${messages.length === 2 ? "message" : "messages"}`}
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </div>
      <p className="sr-only" role="status">
        {said}
      </p>
      {problem && (
        <p className="field-error" role="alert">
          {problem}
        </p>
      )}
    </section>
  );
}
