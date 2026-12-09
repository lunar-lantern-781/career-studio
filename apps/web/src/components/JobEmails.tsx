"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ApiError, api, describeError } from "@/lib/api";
import { relativeDay } from "@/lib/format";
import { browserTimeZone, gmailReturnMessage, hourLabel, isGoogleConsentUrl, isGoogleMailLink, leadPlace, leadSender, type JobLead, type MailStatus } from "@/lib/mail";
import { AppShell } from "./AppShell";
import { ConfirmDialog } from "./Dialog";

type Load = { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready"; status: MailStatus; leads: JobLead[] };

const HOURS = Array.from({ length: 24 }, (_, h) => h);

/**
 * Job requirements found in the person's email (ADR 0039): what was found, where the emails come from (a
 * private address to forward to, or a Gmail inbox they connect), and a morning email that lists what is new.
 * Everything shown from an email is other people's text and is shown as plain text.
 */
export function JobEmails() {
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [reloadToken, setReloadToken] = useState(0);
  const [said, setSaid] = useState<{ kind: "success" | "warning"; text: string } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [opened, setOpened] = useState<Record<string, string | "loading" | undefined>>({});
  const [showAll, setShowAll] = useState(false);
  const [copied, setCopied] = useState(false);
  const [digest, setDigest] = useState<{ on: boolean; hour: number; timeZone: string } | null>(null);
  const [asking, setAsking] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Google sends the person back with a word in the address: say how it went, then take the word out of the address.
  useEffect(() => {
    const word = new URLSearchParams(window.location.search).get("gmail");
    const message = gmailReturnMessage(word);
    if (message) setSaid(message);
    if (word !== null) window.history.replaceState(null, "", window.location.pathname);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([api.getMail(controller.signal), api.listJobLeads(controller.signal)])
      .then(([status, leads]) => {
        setLoad({ kind: "ready", status: status.data, leads: leads.data.items });
        // The first time, the time zone offered is the person's own.
        setDigest((d) => d ?? { ...status.data.digest, timeZone: status.data.digest.on || status.data.digest.timeZone !== "UTC" ? status.data.digest.timeZone : browserTimeZone() });
      })
      .catch((e: unknown) => {
        if (!controller.signal.aborted) setLoad({ kind: "error", message: describeError(e) });
      });
    return () => controller.abort();
  }, [reloadToken]);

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
  const setStatus = (status: MailStatus) => setLoad((l) => (l.kind === "ready" ? { ...l, status } : l));

  const connect = () =>
    act("connect", async () => {
      const { url } = (await api.getGmailConnectUrl()).data;
      // Only ever to Google's own sign-in page.
      if (!isGoogleConsentUrl(url)) return setProblem("The address to connect Gmail was not one of Google's, so it was not opened.");
      window.location.assign(url);
    });

  const check = () =>
    act("check", async () => {
      const r = (await api.checkMail()).data;
      setSaid({ kind: "success", text: r.found === 0 ? `Checked ${r.checked} new ${r.checked === 1 ? "email" : "emails"}: no job requirements among them.` : `Found ${r.found} new job ${r.found === 1 ? "requirement" : "requirements"}.` });
      setReloadToken((n) => n + 1);
    });

  const open = async (lead: JobLead) => {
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

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setProblem("The address could not be copied. Select it and copy it yourself.");
    }
  };

  const leads = ready?.leads ?? [];
  const fresh = leads.filter((l) => l.status === "new");
  const rest = leads.filter((l) => l.status !== "new");
  const anySource = ready ? ready.status.forwardAddress !== null || ready.status.gmail.available : false;

  const row = (lead: JobLead) => {
    const place = leadPlace(lead);
    const text = opened[lead.id];
    return (
      <li key={lead.id} className={`card lead is-${lead.status}`}>
        <div className="lead-head">
          <div className="lead-what">
            <h3>{lead.title}</h3>
            {place && <p>{place}</p>}
            <p className="hint">
              From {leadSender(lead)} · received {relativeDay(lead.receivedAt)}
              {lead.terms ? ` · ${lead.terms}` : ""}
            </p>
            {lead.matchedSkills.length > 0 && <p className="hint">Names your skills: {lead.matchedSkills.join(", ")}</p>}
          </div>
          <span className={`badge${lead.status === "added" ? " accepted" : ""}`}>{lead.status === "new" ? "New" : lead.status === "added" ? "In My jobs" : "Set aside"}</span>
        </div>
        <div className="lead-actions">
          {lead.status === "added" && lead.positionId ? (
            <Link className="btn btn-primary btn-sm" href={`/jobs/${lead.positionId}#tailor`}>
              Open the job<span className="sr-only"> ({lead.title})</span>
            </Link>
          ) : (
            <button type="button" className="btn btn-primary btn-sm" disabled={busy !== null} aria-busy={busy === `add-${lead.id}`} onClick={() => act(`add-${lead.id}`, async () => setLead((await api.addJobLead(lead.id)).data))}>
              Add to My jobs<span className="sr-only"> ({lead.title})</span>
            </button>
          )}
          {lead.status === "new" && (
            <button type="button" className="btn btn-sm" disabled={busy !== null} onClick={() => act(`dismiss-${lead.id}`, async () => setLead((await api.dismissJobLead(lead.id, true)).data))}>
              Not for me<span className="sr-only"> ({lead.title})</span>
            </button>
          )}
          {lead.status === "dismissed" && (
            <button type="button" className="btn btn-sm" disabled={busy !== null} onClick={() => act(`restore-${lead.id}`, async () => setLead((await api.dismissJobLead(lead.id, false)).data))}>
              Bring back<span className="sr-only"> ({lead.title})</span>
            </button>
          )}
          <button type="button" className="btn btn-sm" aria-expanded={text !== undefined} onClick={() => void open(lead)}>
            {text !== undefined ? "Hide the email" : "Show the email"}
            <span className="sr-only"> ({lead.title})</span>
          </button>
        </div>
        {text === "loading" && <div className="skeleton" aria-label="Loading the email" />}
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
    <AppShell>
      <div className="page-head">
        <div>
          <h1>Job emails</h1>
          <p className="muted">Job requirements that recruiters email you, found for you and ready to add to My jobs. Only emails that are job requirements are kept; everything else is read once and dropped.</p>
        </div>
      </div>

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

      {load.kind === "loading" && (
        <div aria-busy="true" aria-label="Loading your job emails">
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
        <>
          <section aria-labelledby="leads-heading" className="lead-section">
            <h2 id="leads-heading">Found in your email</h2>
            {leads.length === 0 ? (
              <p className="muted">{anySource ? "Nothing yet. Set up one of the two ways below and job requirements appear here as they arrive." : "Nothing yet."}</p>
            ) : (
              <>
                {fresh.length === 0 ? <p className="muted">Nothing new. What you have already dealt with is below.</p> : <ul className="lead-list" aria-label="New job requirements">{fresh.map(row)}</ul>}
                {rest.length > 0 && (
                  <>
                    <button type="button" className="btn btn-sm" aria-expanded={showAll} onClick={() => setShowAll((s) => !s)}>
                      {showAll ? "Hide" : "Show"} the {rest.length} already dealt with
                    </button>
                    {showAll && <ul className="lead-list" aria-label="Job requirements already dealt with">{rest.map(row)}</ul>}
                  </>
                )}
              </>
            )}
          </section>

          <div className="mail-sources">
            <section className="card" aria-labelledby="forward-heading">
              <h2 id="forward-heading">Forward emails to Career Studio</h2>
              {ready.status.forwardAddress ? (
                <>
                  <p className="muted">Your private address. Career Studio sees only what you forward to it, and never the rest of your mailbox.</p>
                  <div className="mail-address">
                    <code>{ready.status.forwardAddress}</code>
                    <button type="button" className="btn btn-sm" onClick={() => void copy(ready.status.forwardAddress!)}>
                      {copied ? "Copied" : "Copy the address"}
                    </button>
                  </div>
                  <span className="sr-only" role="status">
                    {copied ? "The address was copied." : ""}
                  </span>
                  <ol className="mail-steps">
                    <li>In Gmail, open Settings, then "Forwarding and POP/IMAP", and add this address as a forwarding address.</li>
                    <li>
                      Gmail sends a confirmation to this address. It appears here within a minute.
                      {ready.status.forwardConfirm && (
                        <span className="mail-confirm">
                          <strong>Gmail's confirmation has arrived.</strong>
                          {ready.status.forwardConfirm.code && (
                            <span>
                              Code: <code>{ready.status.forwardConfirm.code}</code>
                            </span>
                          )}
                          {isGoogleMailLink(ready.status.forwardConfirm.link) && (
                            <a href={ready.status.forwardConfirm.link} target="_blank" rel="noopener noreferrer">
                              Open Google's confirmation page
                            </a>
                          )}
                        </span>
                      )}
                    </li>
                    <li>Create a Gmail filter for emails from recruiters (for example, words such as "requirement" or "position") and choose "Forward it to" this address.</li>
                  </ol>
                  <p className="hint">You can also forward a single email to this address by hand at any time.</p>
                </>
              ) : (
                <p className="muted">Receiving forwarded email is not set up on this copy of Career Studio yet. Connecting Gmail works without it.</p>
              )}
            </section>

            <section className="card" aria-labelledby="gmail-heading">
              <h2 id="gmail-heading">Connect Gmail</h2>
              {!ready.status.gmail.available ? (
                <p className="muted">Connecting Gmail is not set up on this copy of Career Studio yet. Forwarding works without it.</p>
              ) : ready.status.gmail.connected ? (
                <>
                  <p>
                    Connected{ready.status.gmail.address ? (
                      <>
                        {" "}
                        to <strong>{ready.status.gmail.address}</strong>
                      </>
                    ) : null}
                    .
                  </p>
                  <p className="hint">{ready.status.gmail.checkedAt ? `Last checked ${relativeDay(ready.status.gmail.checkedAt)}.` : "Not checked yet."} Read-only: nothing can be sent, changed or deleted.</p>
                  {ready.status.gmail.problem && (
                    <div className="notice warning">
                      <div>{ready.status.gmail.problem}</div>
                    </div>
                  )}
                  <div className="lead-actions">
                    <button type="button" className="btn btn-primary btn-sm" onClick={check} disabled={busy !== null} aria-busy={busy === "check"}>
                      {busy === "check" ? "Checking…" : "Check my email now"}
                    </button>
                    {ready.status.gmail.problem && (
                      <button type="button" className="btn btn-sm" onClick={connect} disabled={busy !== null}>
                        Connect again
                      </button>
                    )}
                    <button type="button" className="btn btn-sm" disabled={busy !== null} onClick={() => act("disconnect", async () => setStatus((await api.disconnectGmail()).data))}>
                      Disconnect
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <p className="muted">Let Career Studio look in your inbox for job requirements. You allow it on Google's own page, and can take it back at any time.</p>
                  <ul className="mail-facts">
                    <li>Read-only: nothing can be sent, changed or deleted.</li>
                    <li>Promotions and social mail are left out. Up to 25 new emails are looked at each time.</li>
                    <li>An email that is not a job requirement is not kept.</li>
                    <li>Google shows a warning that this app is not verified, and may ask you to connect again after a week. That is expected for now.</li>
                  </ul>
                  <button type="button" className="btn btn-primary" onClick={connect} disabled={busy !== null} aria-busy={busy === "connect"}>
                    Connect Gmail
                  </button>
                </>
              )}
            </section>
          </div>

          <section className="card" aria-labelledby="digest-heading">
            <h2 id="digest-heading">Morning email</h2>
            {!ready.status.canEmail ? (
              <p className="muted">The morning email is not switched on for this copy of Career Studio yet. Until it is, use "Check my email now" above: what is found is listed on this page.</p>
            ) : (
              digest && (
                <form
                  className="mail-digest"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void act("digest", async () => {
                      setStatus((await api.setMailDigest(digest)).data);
                      setSaid({ kind: "success", text: digest.on ? `Saved. You will get an email after ${hourLabel(digest.hour)} on mornings when something new was found.` : "Saved. The morning email is off." });
                    });
                  }}
                >
                  <p className="muted">One email on mornings when new job requirements were found. No email when there is nothing new.</p>
                  <label className="check">
                    <input type="checkbox" checked={digest.on} onChange={(e) => setDigest({ ...digest, on: e.target.checked })} /> Send me the morning email
                  </label>
                  <div className="mail-digest-when">
                    <div className="field">
                      <label htmlFor="digest-hour">Not before</label>
                      <select id="digest-hour" className="input" value={digest.hour} onChange={(e) => setDigest({ ...digest, hour: Number(e.target.value) })}>
                        {HOURS.map((h) => (
                          <option key={h} value={h}>
                            {hourLabel(h)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="field">
                      <label htmlFor="digest-zone">Time zone</label>
                      <input id="digest-zone" className="input" value={digest.timeZone} maxLength={64} autoComplete="off" spellCheck={false} onChange={(e) => setDigest({ ...digest, timeZone: e.target.value })} aria-describedby="digest-zone-hint" />
                      <span id="digest-zone-hint" className="hint">
                        As a region and city, such as America/Chicago. Yours is {browserTimeZone()}.
                      </span>
                    </div>
                  </div>
                  <div>
                    <button type="submit" className="btn btn-primary" disabled={busy !== null} aria-busy={busy === "digest"}>
                      Save
                    </button>
                  </div>
                </form>
              )
            )}
          </section>

          <section className="card" aria-labelledby="mail-privacy-heading">
            <h2 id="mail-privacy-heading">What is kept, and deleting it</h2>
            <ul className="mail-facts">
              <li>Kept: emails recognised as job requirements (who sent them, the subject and the text), until you delete them.</li>
              <li>Not kept: every other email. It is read once to decide, and dropped.</li>
              <li>{ready.status.readByAi ? "The AI reads an email's subject, the sender's name and its text to decide. It is not sent the sender's address, or anything from your profile." : "Emails are read by built-in rules on this copy; nothing is sent to an AI."}</li>
              <li>A Gmail connection is stored encrypted and is never shown or sent to your browser.</li>
            </ul>
            <div>
              <button type="button" className="btn btn-danger" onClick={() => setAsking(true)}>
                Delete everything kept about my email
              </button>
            </div>
          </section>
        </>
      )}

      <ConfirmDialog
        open={asking}
        title="Delete everything kept about your email?"
        danger
        confirmLabel="Delete it all"
        busy={deleteBusy}
        error={deleteError}
        message={
          <>
            <p>Every job requirement found in your email is deleted, Gmail is disconnected, and the morning email is switched off.</p>
            <p>Your forwarding address is replaced, so the old one stops working. Jobs you already added to My jobs stay.</p>
          </>
        }
        onConfirm={async () => {
          setDeleteBusy(true);
          setDeleteError(null);
          try {
            await api.deleteMail();
            setAsking(false);
            setDigest(null);
            setOpened({});
            setSaid({ kind: "success", text: "Everything kept about your email was deleted." });
            setReloadToken((n) => n + 1);
          } catch (e) {
            setDeleteError(describeError(e));
          } finally {
            setDeleteBusy(false);
          }
        }}
        onClose={() => setAsking(false)}
      />
    </AppShell>
  );
}
