"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ApiError, api, describeError } from "@/lib/api";
import { relativeDay } from "@/lib/format";
import { browserTimeZone, gmailReturnMessage, hourLabel, isGoogleConsentUrl, isGoogleMailLink, type MailStatus } from "@/lib/mail";
import { ConfirmDialog } from "./Dialog";
import { Tabs } from "./Tabs";

type Load = { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready"; status: MailStatus };

const HOURS = Array.from({ length: 24 }, (_, h) => h);

/**
 * Settings > Email (ADR 0039, moved here from the Job emails page in Sprint 03): where the emails come from (Gmail the person
 * connects, or a private address to forward to), the rules for preparing replies and the morning email, what is kept, and
 * deleting it. The found requirements themselves are in My jobs, under "From your email".
 */
export function MailSettings() {
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [reloadToken, setReloadToken] = useState(0);
  const [said, setSaid] = useState<{ kind: "success" | "warning"; text: string } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  // Two parts, one at a time: Connect (Gmail, forwarding, what is kept) and Automatic (prepared replies and the morning email, one Save).
  const [sub, setSub] = useState<"connect" | "auto">("connect");
  const [digest, setDigest] = useState<{ on: boolean; hour: number; timeZone: string } | null>(null);
  const [auto, setAuto] = useState<{ on: boolean; minTopStrengths: number } | null>(null);
  const [asking, setAsking] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Google sends the person back with a word in the address: say how it went, then take the word out of the address.
  useEffect(() => {
    const word = new URLSearchParams(window.location.search).get("gmail");
    const message = gmailReturnMessage(word);
    if (message) setSaid(message);
    if (word !== null) window.history.replaceState(null, "", window.location.pathname.endsWith("/email") ? window.location.pathname : `${window.location.pathname}#email`);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    api
      .getMail(controller.signal)
      .then((status) => {
        setLoad({ kind: "ready", status: status.data });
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
  const setStatus = (status: MailStatus) => setLoad((l) => (l.kind === "ready" ? { ...l, status } : l));

  const connect = () =>
    act("connect", async () => {
      const { url } = (await api.getGmailConnectUrl()).data;
      // Only ever to Google's own sign-in page.
      if (!isGoogleConsentUrl(url)) return setProblem("The address to connect Gmail was not one of Google's, so it was not opened.");
      window.location.assign(url);
    });

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setProblem("The address could not be copied. Select it and copy it yourself.");
    }
  };

  return (
    <div className="mail-settings">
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
        <div role="status" aria-busy="true" aria-label="Loading your email settings">
          <div className="skeleton" />
          <div className="skeleton" />
        </div>
      )}
      {load.kind === "error" && (
        <div className="notice error" role="alert">
          <div>
            <strong>Your email settings could not be loaded.</strong>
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
            label="Email settings"
            tabs={[
              { id: "connect", label: "Connect" },
              { id: "auto", label: "Automatic" },
            ]}
            value={sub}
            onChange={(id) => setSub(id as "connect" | "auto")}
            tabPrefix="mail-tab"
            panelPrefix="mail-panel"
          />
          <div className="mail-connect" role="tabpanel" id="mail-panel-connect" aria-labelledby="mail-tab-connect" hidden={sub !== "connect"}>
          <p className="muted mail-settings-intro">
            Job requirements that recruiters email you are found for you and listed in <Link href="/jobs#email">My jobs, From your email</Link>. Only emails that are job requirements are kept; everything else is read once and dropped.
          </p>
          <div className="mail-sources">
            <div className="mail-col">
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
                    <button type="button" className="btn btn-primary" onClick={connect} disabled={busy !== null} aria-busy={busy === "connect"}>
                      Connect Gmail
                    </button>
                    <ul className="mail-facts">
                      <li>Career Studio reads your inbox and can leave a reply as a draft. It never sends, changes or deletes anything: you send from Gmail yourself.</li>
                      <li>Google's own wording for the drafts permission is "manage drafts and send emails". There is no narrower one. Career Studio has no way to send built into it.</li>
                      <li>Promotions and social mail are left out unless you switch Promotions on after connecting. Up to 25 new emails are looked at each time.</li>
                      <li>An email that is not a job requirement is not kept.</li>
                      <li>Google shows a warning that this app is not verified, and may ask you to connect again after a week. That is expected for now.</li>
                    </ul>
                  </>
                )}
              </section>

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
            </div>

          </div>
          <section className="card" aria-labelledby="mail-privacy-heading">
            <h2 id="mail-privacy-heading">What is kept, and deleting it</h2>
            <ul className="mail-facts">
              <li>Kept: emails recognized as job requirements (who sent them, the subject and the text), until you delete them.</li>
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
          <div role="tabpanel" id="mail-panel-auto" aria-labelledby="mail-tab-auto" hidden={sub !== "auto"}>
            {sub === "auto" && (
              <form
                className="mail-auto-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  void act("auto", async () => {
                    const parts: string[] = [];
                    if (auto) {
                      setStatus((await api.setMailAutoPrepare(auto)).data);
                      parts.push(auto.on ? `Saved. When you check your email, a reply is prepared for each new requirement that names at least ${auto.minTopStrengths} of your top strengths.` : "Saved. Replies are prepared only when you ask.");
                    }
                    if (digest && ready.status.canEmail) {
                      setStatus((await api.setMailDigest(digest)).data);
                      parts.push(digest.on ? `Saved. You will get an email after ${hourLabel(digest.hour)} on mornings when something new was found.` : "Saved. The morning email is off.");
                    }
                    setSaid({ kind: "success", text: parts.join(" ") });
                  });
                }}
              >
                <div className="mail-save-row">
                  <p className="muted">Replies and the morning email are saved together.</p>
                  <button type="submit" className="btn btn-primary" disabled={busy !== null} aria-busy={busy === "auto"}>
                    Save
                  </button>
                </div>
                <div className="mail-sources">
                  <section className="card" aria-labelledby="auto-heading">
                    <h2 id="auto-heading">Prepare replies automatically</h2>
                    {auto && (
                      <div className="mail-digest">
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
                          Top strengths are the skills you starred on <Link href="/me/profile">your profile</Link>. Each reply uses about three of your daily AI runs; at most five are prepared per check.
                        </span>
                      </div>
                      <ul className="mail-facts">
                        <li>Your resume is only reworded, reordered and trimmed. Anything that would say something new about you is left out and waits for your answer on the job's Tailor tab.</li>
                        <li>Gaps the reply needs from you (your rate, your availability) are marked in [square brackets] and listed beside the requirement.</li>
                      </ul>
                      </div>
                    )}
                  </section>

                  <section className="card" aria-labelledby="digest-heading">
                    <h2 id="digest-heading">Morning email</h2>
                    {!ready.status.canEmail ? (
                      <p className="muted">The morning email is not switched on for this copy of Career Studio yet. Until it is, use "Check email" in My jobs, under From your email: what is found is listed there.</p>
                    ) : (
                      digest && (
                        <div className="mail-digest">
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
                        </div>
                      )
                    )}
                  </section>
                </div>
              </form>
            )}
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
    </div>
  );
}
