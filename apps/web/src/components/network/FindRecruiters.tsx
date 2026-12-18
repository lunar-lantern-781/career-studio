"use client";

import { useState, type FormEvent } from "react";
import { api, describeError } from "@/lib/api";
import { relativeDay } from "@/lib/format";
import { contactName, kindLabel, type EmailContact, type NetworkSearch, type PublishedContact, type SavedContact, type SearchLink } from "@/lib/network";

/** A published contact: who, where it was published, when it was found and last seen, and saving it. */
export function PublishedCard({ contact, positionId, onSaved }: { contact: PublishedContact; positionId?: string | null; onSaved: (c: SavedContact) => void }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const name = contactName(contact);
  return (
    <li className="net-found">
      <div>
        <strong>{name}</strong>
        <span className="muted"> · {[contact.title, contact.company].filter(Boolean).join(", ")}</span>
        <p className="hint">
          {kindLabel(contact.kind)}
          {contact.specialization && ` · ${contact.specialization}`}
          {contact.location && ` · ${contact.location}`}
          {contact.openJobs > 0 && ` · named on ${contact.openJobs} open ${contact.openJobs === 1 ? "job" : "jobs"}`}
        </p>
        <p className="hint">
          Published on{" "}
          <a href={contact.sourceUrl} target="_blank" rel="noopener noreferrer nofollow">
            the job posting<span className="sr-only"> for {name} (opens in a new tab)</span>
          </a>{" "}
          · found {relativeDay(contact.firstSeenAt)} · still there {relativeDay(contact.lastVerifiedAt)}
          {contact.email && (
            <>
              {" "}
              · <a href={`mailto:${contact.email}`}>{contact.email}</a>
            </>
          )}
        </p>
      </div>
      {contact.savedId ? (
        <span className="badge">Saved</span>
      ) : (
        <button type="button" className="btn btn-sm" disabled={busy}
          onClick={() => {
            setBusy(true);
            setProblem(null);
            void api.saveContact({ contactId: contact.id, positionId }).then((r) => onSaved(r.data)).catch((e: unknown) => setProblem(describeError(e))).finally(() => setBusy(false));
          }}>
          Save<span className="sr-only"> {name}</span>
        </button>
      )}
      {problem && (
        <p className="field-error" role="alert">
          {problem}
        </p>
      )}
    </li>
  );
}

/** A recruiter who emailed the person about a job: their own data. */
export function EmailCard({ contact, onSaved }: { contact: EmailContact; onSaved: (c: SavedContact) => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <li className="net-found">
      <div>
        <strong>{contact.name}</strong>
        <span className="muted"> · {contact.email}</span>
        <p className="hint">
          Emailed you about {contact.jobTitle}
          {contact.company && ` at ${contact.company}`} · {relativeDay(contact.receivedAt)}
        </p>
      </div>
      {contact.savedId ? (
        <span className="badge">Saved</span>
      ) : (
        <button type="button" className="btn btn-sm" disabled={busy} onClick={() => {
          setBusy(true);
          void api.saveContact({ leadId: contact.leadId }).then((r) => onSaved(r.data)).finally(() => setBusy(false));
        }}>
          Save<span className="sr-only"> {contact.name}</span>
        </button>
      )}
    </li>
  );
}

export function SearchLinks({ links }: { links: SearchLink[] }) {
  return (
    <div className="net-search-links">
      <p className="hint">Career Studio does not read LinkedIn. These open a search there for you; add anyone you find under Your contacts.</p>
      <ul>
        {links.map((l) => (
          <li key={l.url}>
            <a href={l.url} target="_blank" rel="noopener noreferrer">
              {l.label}
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Finding recruiters: the ones employers published on their postings, by company, role, industry, what they recruit
 * for and place; the ones who emailed the person; and LinkedIn searches to open. Searching costs nothing.
 */
export function FindRecruiters({ onSaved }: { onSaved: (c: SavedContact) => void }) {
  const [query, setQuery] = useState({ company: "", role: "", industry: "", specialization: "", location: "" });
  const [result, setResult] = useState<NetworkSearch | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const search = async (e?: FormEvent) => {
    e?.preventDefault();
    setBusy(true);
    setProblem(null);
    try {
      setResult((await api.searchRecruiters(query)).data);
    } catch (err) {
      setProblem(describeError(err));
    } finally {
      setBusy(false);
    }
  };
  const saved = (c: SavedContact) => {
    onSaved(c);
    void search();
  };
  const input = (name: keyof typeof query, label: string, placeholder: string) => (
    <div className="field">
      <label htmlFor={`find-${name}`}>{label}</label>
      <input id={`find-${name}`} className="input" value={query[name]} maxLength={80} placeholder={placeholder} autoComplete="off" onChange={(e) => setQuery({ ...query, [name]: e.target.value })} />
    </div>
  );
  return (
    <div className="net-split net-find" data-searched={result ? "true" : undefined}>
      <section className="card" aria-labelledby="net-find-heading">
        <h2 id="net-find-heading">Find recruiters</h2>
        <form className="stack" onSubmit={(e) => void search(e)}>
          {input("company", "Company", "Contoso")}
          {input("role", "Role they hire for", "Backend Engineer")}
          <div className="field">
            <label htmlFor="find-industry">Industry</label>
            <select id="find-industry" className="input" value={query.industry} onChange={(e) => setQuery({ ...query, industry: e.target.value })}>
              <option value="">Any</option>
              {(result?.industries ?? []).map((i) => (
                <option key={i} value={i}>
                  {i}
                </option>
              ))}
            </select>
          </div>
          {input("specialization", "Recruits for", "Engineering")}
          {input("location", "Location", "Austin")}
          <div>
            <button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy}>
              Search
            </button>
          </div>
        </form>
        {result && <SearchLinks links={result.search} />}
      </section>

      <div className="stack">
        {problem && (
          <div className="notice warning" role="alert">
            <div>
              <p>{problem}</p>
            </div>
          </div>
        )}
        {!result && !problem && (
          <section className="card">
            <p className="muted">
              Search the recruiters and hiring managers that employers named on their own job postings. Only people an employer published are shown, with where and when.
            </p>
          </section>
        )}
        {result && (
          <>
            <section className="card" aria-labelledby="net-results-heading">
              <h2 id="net-results-heading">
                Named by employers <span className="muted">({result.total.toLocaleString("en-US")})</span>
              </h2>
              {/* On a phone the results come first and the search folds below them: this is the way back to it. */}
              <a className="net-change" href="#net-find-heading">
                Change the search
              </a>
              {result.contacts.length === 0 ? (
                <p className="muted">None found. Try fewer words, or open a LinkedIn search.</p>
              ) : (
                <ul className="net-found-list" aria-label="Recruiters named by employers">
                  {result.contacts.map((c) => (
                    <PublishedCard key={c.id} contact={c} onSaved={saved} />
                  ))}
                </ul>
              )}
            </section>
            {result.fromEmail.length > 0 && (
              <section className="card" aria-labelledby="net-email-heading">
                <h2 id="net-email-heading">Recruiters who emailed you</h2>
                <ul className="net-found-list" aria-label="Recruiters who emailed you">
                  {result.fromEmail.map((c) => (
                    <EmailCard key={c.leadId} contact={c} onSaved={saved} />
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}
