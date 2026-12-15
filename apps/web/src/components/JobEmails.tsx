"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, api, describeError } from "@/lib/api";
import { relativeDay } from "@/lib/format";
import { GMAIL_DRAFTS_URL, browserTimeZone, gmailReturnMessage, hourLabel, isGoogleConsentUrl, isGoogleMailLink, leadPlace, leadSender, preparingLabel, type JobLead, type MailStatus } from "@/lib/mail";
import { AppShell } from "./AppShell";
import { ConfirmDialog } from "./Dialog";
import { Tabs } from "./Tabs";

type Load = { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready"; status: MailStatus; leads: JobLead[] };

const HOURS = Array.from({ length: 24 }, (_, h) => h);

/**
 * Job requirements found in the person's email (ADR 0039): what was found, where the emails come from (a
 * private address to forward to, or a Gmail inbox they connect), and a morning email that lists what is new.
 * Everything shown from an email is other people's text and is shown as plain text.
 */
const PARTS = [
  { id: "found", label: "Found in your email" },
  { id: "connect", label: "Connect" },
  { id: "auto", label: "Automatic" },
  { id: "kept", label: "What is kept" },
] as const;
type Part = (typeof PARTS)[number]["id"];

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
  const [auto, setAuto] = useState<{ on: boolean; minTopStrengths: number } | null>(null);
  const [preparing, setPreparing] = useState<{ done: number; total: number } | null>(null);
  const [asking, setAsking] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  // The page's parts, one at a time, so that nothing is below the rest and missed.
  const [part, setPart] = useState<Part>("found");
  const partRefs = useRef<Partial<Record<Part, HTMLButtonElement | null>>>({});
  const choosePart = (next: Part, focus = false) => {
    setPart(next);
    window.history.replaceState(null, "", next === "found" ? window.location.pathname + window.location.search : `#${next}`);
    if (focus) partRefs.current[next]?.focus();
  };
  useEffect(() => {
    const named = PARTS.find((p) => `#${p.id}` === window.location.hash);
    if (named) setPart(named.id);
  }, []);
  const panel = (id: Part) => ({ role: "tabpanel" as const, id: `mail-panel-${id}`, "aria-labelledby": `mail-tab-${id}`, hidden: part !== id, className: "tab-panel" });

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
        setAuto((a) => a ?? status.data.auto ?? { on: false, minTopStrengths: 1 });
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

  // The "Also check Promotions" switch: shown at once, put back with the reason if it was not saved.
  const [promoSaving, setPromoSaving] = useState(false);
  const [promoError, setPromoError] = useState<string | null>(null);
  const togglePromotions = async (on: boolean) => {
    if (promoSaving || load.kind !== "ready") return;
    const before = load.status;
    setPromoSaving(true);
    setPromoError(null);
    setLoad((l) => (l.kind === "ready" ? { ...l, status: { ...l.status, gmail: { ...l.status.gmail, includePromotions: on } } } : l));
    try {
      const saved = (await api.setGmailPromotions(on)).data;
      setLoad((l) => (l.kind === "ready" ? { ...l, status: saved } : l));
      setSaid({ kind: "success", text: on ? "Saved. Your next check also reads the Promotions tab." : "Saved. Your next check reads only your main inbox." });
    } catch (e) {
      setLoad((l) => (l.kind === "ready" ? { ...l, status: before } : l));
      setPromoError(`The setting was not saved, so Promotions stays ${on ? "off" : "on"}. ${describeError(e)}`);
    } finally {
      setPromoSaving(false);
    }
  };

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

  // One requirement: its job, its tailored resume, its reply, and the draft in Gmail. Slow, so one at a time.
  const prepareOne = async (id: string) => setLead((await api.prepareJobLead(id)).data);

  const prepare = (lead: JobLead) =>
    act(`prepare-${lead.id}`, async () => {
      await prepareOne(lead.id);
      setSaid({ kind: "success", text: `A reply is prepared for ${lead.title}. Nothing was sent.` });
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
          {lead.status !== "dismissed" && (
            <button type="button" className="btn btn-sm" disabled={busy !== null} aria-busy={busy === `prepare-${lead.id}`} onClick={() => prepare(lead)}>
              {busy === `prepare-${lead.id}` ? "Preparing…" : lead.preparedAt ? "Prepare the reply again" : "Prepare a reply"}
              <span className="sr-only"> ({lead.title})</span>
            </button>
          )}
          <button type="button" className="lead-toggle row-main" aria-expanded={text !== undefined} onClick={() => void open(lead)}>
            {text !== undefined ? "Hide the email" : "Show the email"}
            <span className="sr-only"> ({lead.title})</span>
          </button>
        </div>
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
                <a className="btn btn-primary btn-sm" href={GMAIL_DRAFTS_URL} target="_blank" rel="noopener noreferrer">
                  Open my Gmail drafts
                </a>
              )}
              {lead.positionId && (
                <Link className="btn btn-sm" href={`/jobs/${lead.positionId}#reply`}>
                  See the reply<span className="sr-only"> ({lead.title})</span>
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
    <AppShell>
      <div className="page-head">
        <div>
          <h1>Job emails</h1>
          <p className="muted">Job requirements that recruiters email you, found for you and ready to add to My jobs. Only emails that are job requirements are kept; everything else is read once and dropped.</p>
        </div>
        {/* Up here so it is always at hand, whichever part of the page is open. */}
        {ready?.status.gmail.connected && (
          <div className="head-actions">
            <button type="button" className="btn btn-primary" onClick={check} disabled={busy !== null} aria-busy={busy === "check"}>
              {busy === "check" ? "Checking…" : "Check my email now"}
            </button>
            <div className="mail-promo">
              <label className="check">
                <input type="checkbox" role="switch" checked={ready.status.gmail.includePromotions === true} disabled={promoSaving} aria-describedby="promo-hint" onChange={(e) => void togglePromotions(e.target.checked)} /> Also check Promotions
              </label>
              <span id="promo-hint" className="hint">
                Job alerts and some recruiters land there. Social is never read.
              </span>
              {promoError && (
                <span className="field-error" role="alert">
                  {promoError}
                </span>
              )}
            </div>
          </div>
        )}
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
        <>
          <Tabs
            label="Parts of job emails"
            tabs={PARTS.map((p) => ({ id: p.id, label: p.label, note: p.id === "found" && fresh.length > 0 ? `${fresh.length} new` : undefined }))}
            value={part}
            onChange={(id) => choosePart(id as Part)}
            tabRef={(id, el) => {
              partRefs.current[id as Part] = el;
            }}
            tabPrefix="mail-tab"
            panelPrefix="mail-panel"
          />

          <div {...panel("found")}>
          <section aria-labelledby="leads-heading" className="lead-section">
            <h2 id="leads-heading">Found in your email</h2>
            {leads.length === 0 ? (
              <div className="lead-empty">
                <p className="muted">{anySource ? "Nothing yet. Forward emails or connect Gmail, and job requirements appear here as they arrive." : "Nothing yet."}</p>
                {anySource && (
                  <button type="button" className="btn btn-sm" onClick={() => choosePart("connect", true)}>
                    Set it up
                  </button>
                )}
              </div>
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
          </div>

          <div {...panel("connect")}>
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
                  <p className="hint">
                    {ready.status.gmail.checkedAt ? `Last checked ${relativeDay(ready.status.gmail.checkedAt)}.` : "Not checked yet."} Career Studio reads your inbox{ready.status.gmail.canDraft ? " and leaves drafts" : ""}. It never sends, changes or deletes anything.
                  </p>
                  {!ready.status.gmail.canDraft && !ready.status.gmail.problem && (
                    <div className="notice">
                      <div>
                        <strong>Drafts are not allowed yet.</strong>
                        <p>Connect again and allow drafts, so a prepared reply can wait in your Gmail for you to send.</p>
                      </div>
                      <div className="actions">
                        <button type="button" className="btn btn-sm" onClick={connect} disabled={busy !== null}>
                          Connect again to allow drafts
                        </button>
                      </div>
                    </div>
                  )}
                  {ready.status.gmail.problem && (
                    <div className="notice warning">
                      <div>{ready.status.gmail.problem}</div>
                    </div>
                  )}
                  <div className="lead-actions">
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
                    <li>Career Studio reads your inbox and can leave a reply as a draft. It never sends, changes or deletes anything: you send from Gmail yourself.</li>
                    <li>Google's own wording for the drafts permission is "manage drafts and send emails". There is no narrower one. Career Studio has no way to send built into it.</li>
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
          </div>

          <div {...panel("auto")}>
          <div className="mail-sources">
          <section className="card" aria-labelledby="auto-heading">
            <h2 id="auto-heading">Prepare replies automatically</h2>
            {auto && (
              <form
                className="mail-digest"
                onSubmit={(e) => {
                  e.preventDefault();
                  void act("auto", async () => {
                    setStatus((await api.setMailAutoPrepare(auto)).data);
                    setSaid({ kind: "success", text: auto.on ? `Saved. When you check your email, a reply is prepared for each new requirement that names at least ${auto.minTopStrengths} of your top strengths.` : "Saved. Replies are prepared only when you ask." });
                  });
                }}
              >
                <p className="muted">
                  When you check your email, a new requirement that names enough of your top strengths is added to My jobs, your resume is tailored to it, a reply is written, and the reply is left in your Gmail as a draft with the resume attached. You read it and send it yourself: Career Studio never sends.
                </p>
                <label className="check">
                  <input type="checkbox" checked={auto.on} onChange={(e) => setAuto({ ...auto, on: e.target.checked })} /> Prepare a reply automatically
                </label>
                <div className="field mail-auto-min">
                  <label htmlFor="auto-min">When it names at least</label>
                  <select id="auto-min" className="input" value={auto.minTopStrengths} onChange={(e) => setAuto({ ...auto, minTopStrengths: Number(e.target.value) })}>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <option key={n} value={n}>
                        {n} of my top strengths
                      </option>
                    ))}
                  </select>
                  <span className="hint">
                    Top strengths are the skills you starred on <Link href="/profile">your profile</Link>. Each reply uses about three of your daily AI runs; at most five are prepared per check.
                  </span>
                </div>
                <ul className="mail-facts">
                  <li>Your resume is only reworded, reordered and trimmed. Anything that would say something new about you is left out and waits for your answer on the job's Tailor tab.</li>
                  <li>Gaps the reply needs from you (your rate, your availability) are marked in [square brackets] and listed beside the requirement.</li>
                </ul>
                <div>
                  <button type="submit" className="btn btn-primary" disabled={busy !== null} aria-busy={busy === "auto"}>
                    Save
                  </button>
                </div>
              </form>
            )}
          </section>

          <section className="card" aria-labelledby="digest-heading">
            <h2 id="digest-heading">Morning email</h2>
            {!ready.status.canEmail ? (
              <p className="muted">The morning email is not switched on for this copy of Career Studio yet. Until it is, use "Check my email now" at the top of this page: what is found is listed under Found in your email.</p>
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

          </div>
          </div>

          <div {...panel("kept")}>
          <section className="card" aria-labelledby="mail-privacy-heading">
            <h2 id="mail-privacy-heading">What is kept, and deleting it</h2>
            <ul className="mail-facts">
              <li>Kept: emails recognised as job requirements (who sent them, the subject and the text), until you delete them.</li>
              <li>Not kept: every other email. It is read once to decide, and dropped.</li>
              <li>{ready.status.readByAi ? "The AI reads an email's subject, the sender's name and its text to decide. It is not sent the sender's address, or anything from your profile." : "Emails are read by built-in rules on this copy; nothing is sent to an AI."}</li>
              <li>A Gmail connection is stored encrypted and is never shown or sent to your browser.</li>
              <li>Nothing is ever sent from your mailbox. A prepared reply is a draft in your own Gmail until you send it.</li>
            </ul>
            <div>
              <button type="button" className="btn btn-danger" onClick={() => setAsking(true)}>
                Delete everything kept about my email
              </button>
            </div>
          </section>
          </div>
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
            setAuto(null);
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
