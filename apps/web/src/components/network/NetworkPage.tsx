"use client";

import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { api, describeError } from "@/lib/api";
import { dueLabel, type NetworkOverview, type Outreach, type Reminder, type SavedContact } from "@/lib/network";
import { AppShell } from "../AppShell";
import { ContactsPanel } from "./Contacts";
import { FindRecruiters } from "./FindRecruiters";
import { OutreachCard } from "./Outreach";

const TABS = [
  { id: "contacts", label: "Contacts" },
  { id: "find", label: "Find recruiters" },
  { id: "messages", label: "Messages" },
  { id: "reminders", label: "Reminders" },
] as const;
type Tab = (typeof TABS)[number]["id"];

/**
 * Network (ADR 0051): the recruiters and hiring contacts a job seeker keeps, finds and writes to. Four parts, each a
 * tab of its own; the address says which (#find), and #contact=… opens one contact. Everything is the person's own.
 */
export function NetworkPage() {
  const [tab, setTab] = useState<Tab>("contacts");
  const [overview, setOverview] = useState<NetworkOverview | null>(null);
  const [contacts, setContacts] = useState<SavedContact[] | null>(null);
  const [jobs, setJobs] = useState<{ id: string; title: string; clientName: string | null }[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const refs = useRef<Partial<Record<Tab, HTMLButtonElement | null>>>({});

  const load = useCallback((signal?: AbortSignal) => {
    api.networkOverview(signal).then((r) => setOverview(r.data)).catch(() => undefined);
    return api
      .networkContacts(signal)
      .then((r) => {
        setContacts(r.data.items);
        setSelected((s) => s ?? r.data.items[0]?.id ?? null);
      })
      .catch((e: unknown) => {
        if (!signal?.aborted) setProblem(describeError(e));
      });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const hash = window.location.hash;
    const contact = /^#contact=([0-9a-f-]{36})$/.exec(hash)?.[1];
    if (contact) setSelected(contact);
    const named = TABS.find((t) => `#${t.id}` === hash);
    if (named) setTab(named.id);
    void load(controller.signal);
    api
      .listPositions(controller.signal)
      .then((r) => setJobs(r.data.items.map((p) => ({ id: p.id, title: p.title, clientName: p.clientName }))))
      .catch(() => undefined);
    return () => controller.abort();
  }, [load]);

  const choose = (next: Tab, focus = false) => {
    setTab(next);
    window.history.replaceState(null, "", next === "contacts" ? window.location.pathname : `#${next}`);
    if (focus) refs.current[next]?.focus();
  };
  const onKey = (e: KeyboardEvent) => {
    if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    const at = TABS.findIndex((t) => t.id === tab);
    const to = e.key === "Home" ? 0 : e.key === "End" ? TABS.length - 1 : (at + (e.key === "ArrowRight" ? 1 : TABS.length - 1)) % TABS.length;
    choose(TABS[to]!.id, true);
  };
  const changed = (c: SavedContact) => {
    setContacts((list) => (list ?? []).some((x) => x.id === c.id) ? (list ?? []).map((x) => (x.id === c.id ? c : x)) : [c, ...(list ?? [])]);
    api.networkOverview().then((r) => setOverview(r.data)).catch(() => undefined);
  };

  return (
    <AppShell>
      <div className="page-head">
        <div>
          <h1>Network</h1>
          <p className="muted">
            The recruiters and hiring contacts for your jobs: find them, keep them, and write to them. Messages are written from your own profile; you send them yourself.
          </p>
        </div>
        {overview && (
          <p className="hint net-overview">
            {overview.contacts} {overview.contacts === 1 ? "contact" : "contacts"} · {overview.remindersDue} {overview.remindersDue === 1 ? "reminder" : "reminders"} due
            {overview.aiEnabled && ` · ${overview.aiMessagesLeft} AI-written messages left this month`}
          </p>
        )}
      </div>

      <div className="job-tabs" role="tablist" aria-label="Network" onKeyDown={onKey}>
        {TABS.map((t) => (
          <button key={t.id} ref={(el) => { refs.current[t.id] = el; }} type="button" role="tab" id={`net-tab-${t.id}`} aria-selected={tab === t.id}
            aria-controls={`net-panel-${t.id}`} tabIndex={tab === t.id ? 0 : -1} onClick={() => choose(t.id)}>
            {t.label}
            {t.id === "contacts" && contacts && <span className="tab-note">{contacts.length}</span>}
            {t.id === "reminders" && overview && overview.remindersDue > 0 && <span className="tab-note">{overview.remindersDue}</span>}
          </button>
        ))}
      </div>

      {problem && (
        <div className="notice error" role="alert">
          <div>
            <strong>Your contacts could not be loaded.</strong>
            <p>{problem}</p>
          </div>
        </div>
      )}

      <div className="tab-panel" role="tabpanel" id="net-panel-contacts" aria-labelledby="net-tab-contacts" hidden={tab !== "contacts"}>
        {contacts === null ? (
          !problem && <div role="status" aria-busy="true" aria-label="Loading your contacts"><div className="skeleton" /></div>
        ) : (
          <ContactsPanel contacts={contacts} jobs={jobs} selected={selected} onSelect={setSelected} onChanged={changed}
            onRemoved={(id) => {
              setContacts((list) => (list ?? []).filter((c) => c.id !== id));
              setSelected(null);
            }} />
        )}
      </div>
      <div className="tab-panel" role="tabpanel" id="net-panel-find" aria-labelledby="net-tab-find" hidden={tab !== "find"}>
        <FindRecruiters onSaved={changed} />
      </div>
      <div className="tab-panel" role="tabpanel" id="net-panel-messages" aria-labelledby="net-tab-messages" hidden={tab !== "messages"}>
        {tab === "messages" && <AllMessages contacts={contacts ?? []} onOpen={(id) => { setSelected(id); choose("contacts", true); }} />}
      </div>
      <div className="tab-panel" role="tabpanel" id="net-panel-reminders" aria-labelledby="net-tab-reminders" hidden={tab !== "reminders"}>
        {tab === "reminders" && <Reminders onOpen={(id) => { setSelected(id); choose("contacts", true); }} onChange={() => void load()} />}
      </div>
    </AppShell>
  );
}

/** Every message, newest first: what was sent, to whom, and what came back. */
function AllMessages({ contacts, onOpen }: { contacts: SavedContact[]; onOpen: (contactId: string) => void }) {
  const [items, setItems] = useState<Outreach[] | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    api.outreachMessages(undefined, controller.signal).then((r) => setItems(r.data.items)).catch(() => setItems([]));
    return () => controller.abort();
  }, []);
  if (items === null) return <p className="muted">Loading…</p>;
  if (items.length === 0) return <section className="card"><p className="muted">No messages yet. Open a contact and write one.</p></section>;
  return (
    <section className="card" aria-labelledby="net-all-heading">
      <h2 id="net-all-heading">Messages</h2>
      <div className="net-messages">
        {items.map((m) => (
          <div key={m.id}>
            <button type="button" className="btn btn-sm btn-quiet" onClick={() => onOpen(m.contactId)}>
              To {m.contactName}
            </button>
            <OutreachCard message={m} contact={contacts.find((c) => c.id === m.contactId) ?? null} onChange={(next) => setItems((list) => (list ?? []).map((x) => (x.id === next.id ? next : x)))} />
          </div>
        ))}
      </div>
    </section>
  );
}

function Reminders({ onOpen, onChange }: { onOpen: (contactId: string) => void; onChange: () => void }) {
  const [items, setItems] = useState<Reminder[] | null>(null);
  const load = () => api.reminders(true).then((r) => setItems(r.data.items)).catch(() => setItems([]));
  useEffect(() => {
    void load();
  }, []);
  if (items === null) return <p className="muted">Loading…</p>;
  const open = items.filter((r) => !r.doneAt);
  return (
    <section className="card" aria-labelledby="net-reminders-heading">
      <h2 id="net-reminders-heading">Reminders</h2>
      {open.length === 0 ? (
        <p className="muted">Nothing to do. Set a reminder from a contact.</p>
      ) : (
        <ul className="net-reminders" aria-label="Reminders to do">
          {open.map((r) => {
            const late = new Date(r.dueAt).getTime() < Date.now();
            return (
              <li key={r.id} className={late ? "is-late" : undefined}>
                <label className="choice">
                  <input type="checkbox" onChange={() => void api.completeReminder(r.id, true).then(load).then(onChange)} />
                  <span>
                    {r.note}
                    <span className="sr-only"> ({r.contactName}), done</span>
                  </span>
                </label>
                <button type="button" className="btn btn-sm btn-quiet" onClick={() => onOpen(r.contactId)}>
                  {r.contactName}
                </button>
                <span className={late ? "field-msg error" : "hint"}>{late ? `Was due ${dueLabel(r.dueAt)}` : `Due ${dueLabel(r.dueAt)}`}</span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
