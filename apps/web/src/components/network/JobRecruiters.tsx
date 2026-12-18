"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api, describeError } from "@/lib/api";
import type { JobRecruiters as Data, Outreach, SavedContact } from "@/lib/network";
import { AddContact } from "./Contacts";
import { EmailCard, PublishedCard, SearchLinks } from "./FindRecruiters";
import { Composer, OutreachCard } from "./Outreach";

/**
 * Who to talk to about one of the person's jobs (ADR 0051), side by side: the people named on the job itself (its
 * posting, or the recruiter who emailed about it) and others at the employer, with LinkedIn searches to open. The
 * ones saved for this job can be written to here, about this job.
 */
export function JobRecruiters({ positionId, title, company, compact = false }: { positionId: string; title: string; company: string | null; compact?: boolean }) {
  const [data, setData] = useState<Data | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [writing, setWriting] = useState<string | null>(null);
  const [written, setWritten] = useState<Outreach | null>(null);
  // In the job page's People block the contacts come first and the search for more is opened on request.
  const [finding, setFinding] = useState(false);

  const load = useCallback((signal?: AbortSignal) =>
    api.jobRecruiters(positionId, signal).then((r) => setData(r.data)).catch((e: unknown) => {
      if (!signal?.aborted) setProblem(describeError(e));
    }), [positionId]);
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  if (problem) return (
    <div className="notice warning" role="alert">
      <div>
        <p>{problem}</p>
      </div>
    </div>
  );
  if (!data) return <div role="status" aria-busy="true" aria-label="Looking for recruiters"><div className="skeleton" /></div>;

  const saved = (c: SavedContact) => {
    void load();
    setWriting(c.id);
    setWritten(null);
  };
  const named = data.confirmed.length + data.fromEmail.length;
  const contact = data.saved.find((c) => c.id === writing) ?? null;
  const search = !compact || finding;

  return (
    <div className="stack">
      {compact && <h2 className="job-block-title">People</h2>}
      {compact && (
        <div className="job-block-actions" role="group" aria-label="People for this job">
          <button type="button" className="btn btn-sm" aria-expanded={finding} aria-controls="job-people-search" onClick={() => setFinding((f) => !f)} data-testid="people-find">
            Find recruiters
          </button>
          <button type="button" className="btn btn-sm" aria-expanded={adding} onClick={() => setAdding((a) => !a)} data-testid="people-add">
            Add someone
          </button>
        </div>
      )}
      <div className="net-split net-even" id="job-people-search" hidden={!search}>
        <section className="card" aria-labelledby="job-named-heading">
          <h2 id="job-named-heading">Named on this job</h2>
          {named === 0 ? (
            <p className="muted">No one is named on this job’s posting, and no recruiter has emailed you about it. Look among the others at {company ?? "the employer"}, or on LinkedIn.</p>
          ) : (
            <ul className="net-found-list" aria-label="Named on this job">
              {data.confirmed.map((c) => <PublishedCard key={c.id} contact={c} positionId={positionId} onSaved={saved} />)}
              {data.fromEmail.map((c) => <EmailCard key={c.leadId} contact={c} onSaved={saved} />)}
            </ul>
          )}
        </section>
        <section className="card" aria-labelledby="job-others-heading">
          <h2 id="job-others-heading">Others at {company ?? "the employer"}</h2>
          {data.atCompany.length === 0 ? (
            <p className="muted">No one else at {company ?? "the employer"} has been named on its postings yet.</p>
          ) : (
            <ul className="net-found-list" aria-label={`Others at ${company ?? "the employer"}`}>
              {data.atCompany.map((c) => <PublishedCard key={c.id} contact={c} positionId={positionId} onSaved={saved} />)}
            </ul>
          )}
          <SearchLinks links={data.search} />
          {!compact && (
            <div>
              <button type="button" className="btn btn-sm" aria-expanded={adding} onClick={() => setAdding((a) => !a)}>
                Add someone you found
              </button>
            </div>
          )}
        </section>
      </div>

      {adding && (
        <AddContact company={company} onCancel={() => setAdding(false)}
          onAdded={(c) => {
            setAdding(false);
            void api.linkContactJob(c.id, positionId, true).then(() => saved(c));
          }} />
      )}

      <section className="card" aria-labelledby="job-saved-heading">
        <h2 id="job-saved-heading">Your contacts for this job</h2>
        {data.saved.length === 0 ? (
          <p className="muted">Save someone above to write to them about this job and keep track of it.</p>
        ) : (
          <ul className="net-found-list" aria-label="Your contacts for this job">
            {data.saved.map((c) => (
              <li key={c.id} className="net-found is-row">
                <div>
                  <strong>{c.name}</strong>
                  <span className="muted"> · {[c.title, c.company].filter(Boolean).join(", ")}</span>
                  <p className="hint">
                    {c.messages} {c.messages === 1 ? "message" : "messages"} · <Link className="row-main" href={`/me/people#contact=${c.id}`}>Open in Network</Link>
                  </p>
                </div>
                <button type="button" className="btn btn-sm" aria-expanded={writing === c.id} onClick={() => { setWriting(writing === c.id ? null : c.id); setWritten(null); }}>
                  Write to {c.name}
                </button>
              </li>
            ))}
          </ul>
        )}
        {contact && (
          <div className="stack">
            <Composer contact={contact} jobs={[{ id: positionId, title, clientName: company }]} positionId={positionId} onWritten={(m) => { setWritten(m); void load(); }} />
            {written && <OutreachCard message={written} contact={contact} onChange={setWritten} />}
          </div>
        )}
      </section>
    </div>
  );
}
