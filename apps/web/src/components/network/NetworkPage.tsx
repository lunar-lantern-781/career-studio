"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, describeError } from "@/lib/api";
import { dueLabel, type NetworkOverview, type Outreach, type Reminder, type SavedContact } from "@/lib/network";
import { AppShell } from "../AppShell";
import { Tabs } from "../Tabs";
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
  // Parts of the page that did not load while the rest did: said out loud, with a way to ask again.
  const [partial, setPartial] = useState<{ totals: boolean; jobs: boolean }>({ totals: false, jobs: false });
  const refs = useRef<Partial<Record<Tab, HTMLButtonElement | null>>>({});

  const load = useCallback((signal?: AbortSignal) => {
    api
      .networkOverview(signal)
      .then((r) => {
        setOverview(r.data);
        setPartial((p) => ({ ...p, totals: false }));
      })
      .catch(() => {
        if (!signal?.aborted) setPartial((p) => ({ ...p, totals: true }));
      });
    api
      .listPositions(signal)
      .then((r) => {
        setJobs(r.data.items.map((p) => ({ id: p.id, title: p.title, clientName: p.clientName })));
        setPartial((p) => ({ ...p, jobs: false }));
      })
      .catch(() => {
        if (!signal?.aborted) setPartial((p) => ({ ...p, jobs: true }));
      });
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
    return () => controller.abort();
  }, [load]);

  const choose = (next: Tab, focus = false) => {
    setTab(next);
    window.history.replaceState(null, "", next === "contacts" ? window.location.pathname : `#${next}`);
    if (focus) refs.current[next]?.focus();
  };
  const changed = (c: SavedContact) => {
    // A contact that is new (saved from Find recruiters) is the one the Contacts tab opens on.
    if (!(contacts ?? []).some((x) => x.id === c.id)) setSelected(c.id);
    setContacts((list) => (list ?? []).some((x) => x.id === c.id) ? (list ?? []).map((x) => (x.id === c.id ? c : x)) : [c, ...(list ?? [])]);
    api.networkOverview().then((r) => setOverview(r.data)).catch(() => undefined);
  };

  return (
    <AppShell>
      <div className="page-head">
        <div>
          <h1>People</h1>
          <p className="muted">
            Recruiters and contacts you keep. You send every message yourself.
          </p>
        </div>
        {overview && (
          <p className="hint net-overview">
            {overview.contacts} {overview.contacts === 1 ? "contact" : "contacts"} · {overview.remindersDue} {overview.remindersDue === 1 ? "reminder" : "reminders"} due
            {overview.aiEnabled && ` · ${overview.aiMessagesLeft} AI-written messages left this month`}
          </p>
        )}
      </div>

      <Tabs
        label="People"
        tabs={TABS.map((t) => ({
          id: t.id,
          label: t.label,
          note: t.id === "contacts" ? (contacts ? contacts.length : undefined) : t.id === "reminders" && overview && overview.remindersDue > 0 ? overview.remindersDue : undefined,
        }))}
        value={tab}
        onChange={(id) => choose(id as Tab)}
        tabRef={(id, el) => {
          refs.current[id as Tab] = el;
        }}
        wrap
        tabPrefix="net-tab"
        panelPrefix="net-panel"
      />

      {problem && (
        <div className="notice error" role="alert">
          <div>
            <strong>Your contacts could not be loaded.</strong>
            <p>{problem}</p>
          </div>
        </div>
      )}
      {(partial.totals || partial.jobs) && (
        <div className="notice warning" role="status" data-testid="network-partial">
          <div>
            <strong>{partial.totals && partial.jobs ? "The totals and your jobs could not be loaded." : partial.totals ? "The totals above could not be loaded." : "Your jobs could not be loaded."}</strong>
            <p>
              {partial.jobs
                ? "Your contacts are safe, but you cannot link a contact to a job until your jobs load. Choose Try again."
                : "Your contacts are safe. Choose Try again to show the totals."}
            </p>
          </div>
          <div className="actions">
            <button type="button" className="btn btn-sm" onClick={() => void load()}>
              Try again
            </button>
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
  if (items === null) return <p className="muted is-loading">Loading…</p>;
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
  if (items === null) return <p className="muted is-loading">Loading…</p>;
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
              <li key={r.id} className={`is-row${late ? " is-late" : ""}`}>
                <label className="choice">
                  <input type="checkbox" onChange={() => void api.completeReminder(r.id, true).then(load).then(onChange)} />
                  <span>
                    {r.note}
                    <span className="sr-only"> ({r.contactName}), done</span>
                  </span>
                </label>
                <button type="button" className="btn btn-sm btn-quiet row-main" onClick={() => onOpen(r.contactId)}>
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
