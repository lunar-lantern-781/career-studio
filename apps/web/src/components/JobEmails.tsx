"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, api, describeError } from "@/lib/api";
import { relativeDay } from "@/lib/format";
import { GMAIL_DRAFTS_URL, checkedAgo, leadPlace, leadSender, preparingLabel, type JobLead, type MailStatus } from "@/lib/mail";

type Load = { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready"; status: MailStatus; leads: JobLead[] };

/**
 * "From your email", a tab of My jobs (ADR 0039; a page of its own until Sprint 03): the job requirements found in the person's email, to
 * prepare a reply for, add to My jobs or set aside. Where the emails come from and the rules for them are in Settings > Email.
 * Everything shown from an email is other people's text and is shown as plain text.
 */
export function JobEmails({ onNewCount }: { onNewCount?: (count: number) => void }) {
  const router = useRouter();
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [reloadToken, setReloadToken] = useState(0);
  const [said, setSaid] = useState<{ kind: "success" | "warning"; text: string } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  // The lead whose reply is being written: the row shows progress and then the job opens on its Reply view.
  const [going, setGoing] = useState<string | null>(null);
  const [opened, setOpened] = useState<Record<string, string | "loading" | undefined>>({});
  const [showAll, setShowAll] = useState(false);
  const [preparing, setPreparing] = useState<{ done: number; total: number } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([api.getMail(controller.signal), api.listJobLeads(controller.signal)])
      .then(([status, leads]) => setLoad({ kind: "ready", status: status.data, leads: leads.data.items }))
      .catch((e: unknown) => {
        if (!controller.signal.aborted) setLoad({ kind: "error", message: describeError(e) });
      });
    return () => controller.abort();
  }, [reloadToken]);

  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const act = useCallback(async (name: string, work: () => Promise<void>) => {
    setBusy(name);
    setProblem(null);
    setSaid(null);
    try {
      await work();
    } catch (e) {
      setProblem(e instanceof ApiError && e.status === 422 ? (Object.values(e.errors).flat()[0] ?? e.message) : describeError(e));
    } finally {
      setBusy(null);
    }
  }, []);

  const ready = load.kind === "ready" ? load : null;
  const setLead = (lead: JobLead) => setLoad((l) => (l.kind === "ready" ? { ...l, leads: l.leads.map((x) => (x.id === lead.id ? { ...lead, description: undefined } : x)) } : l));

  // One requirement: its job, its tailored resume, its reply, and the draft in Gmail. Slow, so one at a time.
  const prepareOne = async (id: string) => setLead((await api.prepareJobLead(id)).data);

  // The row's main action: wait while the server writes the reply, then open the job on its Reply view (/jobs/{id}#reply).
  const prepareAndOpen = (lead: JobLead) =>
    act(`prepare-${lead.id}`, async () => {
      setGoing(lead.id);
      try {
        const made = (await api.prepareJobLead(lead.id)).data;
        setLead(made);
        if (!made.positionId) throw new Error("The reply was prepared, but the job could not be opened. Find it in My jobs.");
        // The wait can be a minute: if the person has gone elsewhere meanwhile, do not take them away from what they are doing.
        if (!mounted.current || window.location.pathname !== "/jobs" || window.location.hash !== "#email") {
          setGoing(null);
          setSaid({ kind: "success", text: "Your reply is ready. Open the job from its row under From your email." });
          return;
        }
        router.push(`/jobs/${made.positionId}#reply`);
      } catch (e) {
        setGoing(null);
        throw e;
      }
    });

  const check = () =>
    act("check", async () => {
      const r = (await api.checkMail()).data;
      const found = r.found === 0 ? `Checked ${r.checked} new ${r.checked === 1 ? "email" : "emails"}: no job requirements among them.` : `Found ${r.found} new job ${r.found === 1 ? "requirement" : "requirements"}.`;
      const wanted = r.toPrepare ?? [];
      // Show what was found at once; then, for those that name enough top strengths, prepare a reply to each in turn.
      const leads = (await api.listJobLeads()).data.items;
      setLoad((l) => (l.kind === "ready" ? { ...l, leads } : l));
      if (wanted.length === 0) {
        setSaid({ kind: "success", text: found });
        setReloadToken((n) => n + 1);
        return;
      }
      let made = 0;
      let failure: string | null = null;
      for (const id of wanted) {
        setPreparing({ done: made, total: wanted.length });
        try {
          await prepareOne(id);
          made++;
        } catch (e) {
          // One that cannot be prepared (no resume yet, the day's AI used up) stops the rest: they would fail the same way.
          failure = describeError(e);
          break;
        }
      }
      setPreparing(null);
      setSaid({ kind: failure ? "warning" : "success", text: `${found} ${made === 0 ? "No reply was prepared." : `${made === 1 ? "A reply was" : `${made} replies were`} prepared. Nothing was sent.`}${failure ? ` ${failure}` : ""}` });
      setReloadToken((n) => n + 1);
    });

  const open = async (lead: JobLead) => {
    // A second click while the email is still on its way does nothing: it would close it only for the first reply to reopen it.
    if (opened[lead.id] === "loading") return;
    if (opened[lead.id] !== undefined) return setOpened((o) => ({ ...o, [lead.id]: undefined }));
    setOpened((o) => ({ ...o, [lead.id]: "loading" }));
    try {
      const full = (await api.getJobLead(lead.id)).data;
      setOpened((o) => ({ ...o, [lead.id]: full.description ?? "" }));
    } catch (e) {
      setOpened((o) => ({ ...o, [lead.id]: undefined }));
      setProblem(describeError(e));
    }
  };

  const leads = ready?.leads ?? [];
  const fresh = leads.filter((l) => l.status === "new");
  // Added ones stay in view beside their job: only what was set aside is folded away.
  const added = leads.filter((l) => l.status === "added");
  const asideLeads = leads.filter((l) => l.status === "dismissed");
  const gmail = ready?.status.gmail;
  const anySource = ready ? ready.status.forwardAddress !== null || ready.status.gmail.available : false;
  useEffect(() => {
    if (ready) onNewCount?.(fresh.length);
  }, [ready, fresh.length, onNewCount]);

  const quiet = "mail-link";

  // Only the first new lead's main button is filled: one main action on the tab, the rest outline.
  const firstNewId = ready?.leads.find((l) => l.status === "new")?.id ?? null;
  const row = (lead: JobLead) => {
    const place = leadPlace(lead);
    const text = opened[lead.id];
    const waiting = going === lead.id;
    const hasJob = lead.status === "added" && Boolean(lead.positionId);
    const title = <span className="sr-only"> ({lead.title})</span>;
    return (
      <li key={lead.id} className={`card lead is-row is-${lead.status}`}>
        <div className="lead-head">
          <div className="lead-what">
            <h3>{lead.title}</h3>
            {place && <p>{place}</p>}
            <p className="hint">
              From {leadSender(lead)} · received {relativeDay(lead.receivedAt)}
              {lead.terms ? ` · ${lead.terms}` : ""}
            </p>
            {lead.matchedSkills.length > 0 && (
              <p className="hint">
                Names your skills: {lead.matchedSkills.join(", ")}
                {(lead.topStrengthsNamed ?? 0) > 0 ? ` (${lead.topStrengthsNamed} of your top strengths)` : ""}
              </p>
            )}
          </div>
          <span className={`badge${lead.status === "added" ? " accepted" : ""}`}>{lead.status === "new" ? "New" : lead.status === "added" ? "Added" : "Set aside"}</span>
        </div>
        <div className="lead-actions">
          {hasJob ? (
            <Link className="btn btn-sm" href={`/jobs/${lead.positionId}${lead.preparedAt ? "#reply" : "#tailor"}`}>
              Open the job{title}
            </Link>
          ) : lead.status === "new" ? (
            <button type="button" className={`btn btn-sm${lead.id === firstNewId ? " btn-primary" : ""}`} disabled={busy !== null} aria-busy={waiting} onClick={() => void prepareAndOpen(lead)}>
              {waiting ? "Preparing the reply…" : "Prepare reply & open the job"}
              {title}
            </button>
          ) : null}
          {lead.status === "new" && (
            <button type="button" className={quiet} disabled={busy !== null} onClick={() => act(`add-${lead.id}`, async () => setLead((await api.addJobLead(lead.id)).data))}>
              Add to My jobs{title}
            </button>
          )}
          {lead.status === "new" && (
            <button type="button" className={quiet} disabled={busy !== null} onClick={() => act(`dismiss-${lead.id}`, async () => setLead((await api.dismissJobLead(lead.id, true)).data))}>
              Not for me{title}
            </button>
          )}
          {lead.status === "dismissed" && (
            <button type="button" className={quiet} disabled={busy !== null} onClick={() => act(`restore-${lead.id}`, async () => setLead((await api.dismissJobLead(lead.id, false)).data))}>
              Bring back{title}
            </button>
          )}
          {hasJob && (
            <button type="button" className={quiet} disabled={busy !== null} aria-busy={waiting} onClick={() => void prepareAndOpen(lead)}>
              {waiting ? "Preparing the reply…" : lead.preparedAt ? "Prepare the reply again" : "Prepare reply & open the job"}
              {title}
            </button>
          )}
          <button type="button" className="lead-toggle row-main" aria-expanded={text !== undefined} onClick={() => void open(lead)}>
            {text !== undefined ? "Hide the email" : "Show the email"}
            {title}
          </button>
        </div>
        {waiting && (
          <p className="mail-progress" role="status">
            Tailoring your resume, writing the reply and putting a draft in your Gmail. This takes about a minute; the job opens when it is ready. Nothing is sent.
          </p>
        )}
        {lead.preparedAt && (
          <div className={`lead-prepared${lead.hasDraft ? " has-draft" : ""}`} role="group" aria-label={`The reply prepared for ${lead.title}`}>
            <strong>{lead.hasDraft ? "A draft is waiting in your Gmail" : "A reply is prepared"}</strong>
            <p>
              {lead.hasDraft
                ? "It is in the recruiter's conversation, with your resume attached. Nothing has been sent: read it in Gmail and press Send there."
                : "It was not put in Gmail. Read and copy it on the job's Reply tab."}
            </p>
            {(lead.prepNotes ?? []).length > 0 && (
              <>
                <p className="lead-prepared-before">Before you send:</p>
                <ul>
                  {(lead.prepNotes ?? []).map((note) => (
                    <li key={note}>{note}</li>
                  ))}
                </ul>
              </>
            )}
            <div className="lead-actions">
              {lead.hasDraft && (
                <a className="btn btn-sm" href={GMAIL_DRAFTS_URL} target="_blank" rel="noopener noreferrer">
                  Open my Gmail drafts
                </a>
              )}
              {lead.positionId && (
                <Link className="btn btn-sm" href={`/jobs/${lead.positionId}#reply`}>
                  See the reply{title}
                </Link>
              )}
            </div>
          </div>
        )}
        {text === "loading" && <div className="skeleton" role="status" aria-label="Loading the email" />}
        {typeof text === "string" && text !== "loading" && (
          <div className="lead-email" role="group" aria-label={`The email about ${lead.title}`}>
            <p className="hint">Subject: {lead.subject}</p>
            <pre>{text}</pre>
          </div>
        )}
      </li>
    );
  };

  return (
    <div className="mail-tab">
      {ready && (
        <div className="mail-bar">
          {gmail?.connected ? (
            <>
              <p className="hint mail-bar-note">{gmail.checkedAt ? `Checked ${checkedAgo(gmail.checkedAt)}` : "Not checked yet"}</p>
              <button type="button" className="btn btn-sm mail-check" onClick={check} disabled={busy !== null} aria-busy={busy === "check"}>
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M20 11a8 8 0 0 0-14.5-4.5L4 8" />
                  <path d="M4 4v4h4" />
                  <path d="M4 13a8 8 0 0 0 14.5 4.5L20 16" />
                  <path d="M20 20v-4h-4" />
                </svg>
                <span>{busy === "check" ? "Checking…" : "Check email"}</span>
              </button>
            </>
          ) : (
            <p className="hint mail-bar-note">
              {anySource ? (
                <>
                  Gmail is not connected. <Link href="/settings#email">Set it up in Settings, Email</Link>.
                </>
              ) : (
                <>
                  No email is set up here. <Link href="/settings#email">Open Settings, Email</Link>.
                </>
              )}
            </p>
          )}
        </div>
      )}

      {said && (
        <div className={`notice ${said.kind}`} role="status">
          <div>{said.text}</div>
        </div>
      )}
      {problem && (
        <div className="notice warning" role="alert">
          <div>{problem}</div>
        </div>
      )}
      {preparing && (
        <div className="notice" role="status">
          <div>
            <strong>{preparingLabel(preparing.done, preparing.total)}</strong>
            <p>Tailoring your resume, writing the reply and putting a draft in your Gmail. This takes about a minute each. Nothing is sent.</p>
          </div>
        </div>
      )}

      {load.kind === "loading" && (
        <div role="status" aria-busy="true" aria-label="Loading your job emails">
          <div className="skeleton" />
          <div className="skeleton" />
        </div>
      )}
      {load.kind === "error" && (
        <div className="notice error" role="alert">
          <div>
            <strong>Your job emails could not be loaded.</strong>
            <p>{load.message}</p>
          </div>
          <div className="actions">
            <button type="button" className="btn btn-sm" onClick={() => setReloadToken((n) => n + 1)}>
              Try again
            </button>
          </div>
        </div>
      )}

      {ready && (
        <section aria-labelledby="leads-heading" className="lead-section">
          <h2 id="leads-heading" className="sr-only">
            Found in your email
          </h2>
          {leads.length === 0 ? (
            <div className="lead-empty">
              <p className="muted">{anySource ? "Nothing yet. Job requirements appear here as they arrive in your email." : "Nothing yet."}</p>
            </div>
          ) : (
            <>
              {fresh.length === 0 ? <p className="muted">Nothing new.</p> : <ul className="lead-list" aria-label="New job requirements">{fresh.map(row)}</ul>}
              {added.length > 0 && (
                <>
                  <h3 className="mail-sub">Added to My jobs</h3>
                  <ul className="lead-list" aria-label="Job requirements added to My jobs">{added.map(row)}</ul>
                </>
              )}
              {asideLeads.length > 0 && (
                <>
                  <button type="button" className="btn btn-sm" aria-expanded={showAll} onClick={() => setShowAll((s) => !s)}>
                    {showAll ? "Hide" : "Show"} the {asideLeads.length} set aside
                  </button>
                  {showAll && <ul className="lead-list" aria-label="Job requirements set aside">{asideLeads.map(row)}</ul>}
                </>
              )}
            </>
          )}
        </section>
      )}
    </div>
  );
}
