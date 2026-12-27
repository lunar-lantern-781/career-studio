"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, api, describeError } from "@/lib/api";
import { downloadUrl } from "@/lib/download";
import { dayAndTime } from "@/lib/library";
import { REPLY_LIMITS, gapsIn, gmailComposeUrl, mailtoUrl, toDetailsBody, type Reply } from "@/lib/reply";
import { GMAIL_DRAFTS_URL, sourceEmailText } from "@/lib/jobPage";
import { relativeDay } from "@/lib/format";
import { invalidateNeeds } from "@/lib/needs";
import type { SourceEmail } from "@/lib/jobs";
import { Says } from "./Says";
import { ReplySend, type SentNow } from "./ReplySend";
import { sendMode, type ReplySendPreview, type ReplySent } from "@/lib/replySend";

type LoadState = { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready" };
const NO_DETAILS = { workAuthorization: "", availability: "", location: "" };

/**
 * A reply to the recruiter for one job. A job that came from an email brings that email with it, so nothing is pasted;
 * for any other job the person pastes the email they received. The app writes an answer from the job, their resume and
 * their standing answers. For a job that came from an email the person can preview it and press Send (Sprint 04b: one reply at
 * a time, after one confirm line); otherwise, or if they prefer, they send it themselves: copied, or opened in Gmail or their mail
 * program. Nothing is sent without their press.
 */
export function JobReply({
  positionId,
  announce,
  primary = false,
  writeSignal = 0,
  onLoaded,
  onSent,
  onFilled,
  onSendMode,
  onTailor,
  active = true,
  tailoredKey = null,
}: {
  positionId: string;
  announce: (message: string) => void;
  /** This is the job's next step: "Write reply" is the one filled button on the page. */
  primary?: boolean;
  /** Raised by one each time the page's next-step button says "Write the reply": writes it now, unless one is already written. */
  writeSignal?: number;
  /** Told once what was found: whether a reply is already written (the job page works out its next step from it). */
  onLoaded?: (hasReply: boolean) => void;
  /** The reply was sent from here: the job is now Applied. */
  onSent?: () => void;
  /** Whether Send (or the one action beside it) is the filled button on show. */
  onFilled?: (filled: boolean) => void;
  /** Where sending stands for this reply, for the next-step card: on, off (sent from Gmail), or already sent from here. */
  onSendMode?: (mode: "on" | "off" | "sent" | "unknown" | null) => void;
  /** Opens the Resume tab to make the tailored resume. */
  onTailor?: () => void;
  /** The Reply tab is on show: the preview is read again each time it opens. */
  active?: boolean;
  /** Changes when the tailored resume changes: the preview (and the resume it attaches) is read again. */
  tailoredKey?: string | null;
}) {
  const [load, setLoad] = useState<LoadState>({ kind: "loading" });
  const [reloadToken, setReloadToken] = useState(0);
  const [details, setDetails] = useState(NO_DETAILS);
  const [savedDetails, setSavedDetails] = useState(NO_DETAILS);
  const [email, setEmail] = useState("");
  const [reply, setReply] = useState<Reply | null>(null);
  const [source, setSource] = useState<SourceEmail | null>(null);
  const onLoadedRef = useRef(onLoaded);
  onLoadedRef.current = onLoaded;
  const onFilledRef = useRef(onFilled);
  onFilledRef.current = onFilled;
  const onSendModeRef = useRef(onSendMode);
  onSendModeRef.current = onSendMode;
  const reportFilled = useCallback((f: boolean) => onFilledRef.current?.(f), []);
  const [to, setTo] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [copied, setCopied] = useState("");
  const [sent, setSent] = useState<SentNow | ReplySent | null>(null);
  const [preview, setPreview] = useState<ReplySendPreview | null>(null);
  const [previewToken, setPreviewToken] = useState(0);
  const [reading, setReading] = useState(false);
  const [previewProblem, setPreviewProblem] = useState(false);
  const [earlier, setEarlier] = useState<ReplySent[]>([]);
  const [draftMayRemain, setDraftMayRemain] = useState(false);
  /** A send is not yet settled: the text is frozen, and the reply cannot be written again. */
  const [locked, setLocked] = useState(false);
  /** The person has changed the subject: the server's suggested subject (which keeps the reply in the thread) no longer replaces it. */
  const subjectEdited = useRef(false);
  const resultRef = useRef<HTMLHeadingElement>(null);
  const focusResult = useRef(false);

  const show = (r: Reply) => {
    setReply(r);
    setTo(r.to ?? "");
    setSubject(r.subject);
    setBody(r.body);
    subjectEdited.current = false;
  };

  useEffect(() => {
    const controller = new AbortController();
    setLoad({ kind: "loading" });
    Promise.all([api.getReply(positionId, controller.signal), api.getReplyDetails(controller.signal)])
      .then(([kept, mine]) => {
        const d = { workAuthorization: mine.data.workAuthorization ?? "", availability: mine.data.availability ?? "", location: mine.data.location ?? "" };
        setDetails(d);
        setSavedDetails(d);
        const from = kept.data.sourceEmail ?? null;
        setSource(from);
        // The email the job came from is what the reply is written from: no pasting.
        setEmail(kept.data.recruiterEmail ?? (from && from.body.trim() ? sourceEmailText(from) : ""));
        setSent(kept.data.replySent ?? null);
        setEarlier(kept.data.earlierSends ?? []);
        setDraftMayRemain(from?.draftMayRemain === true);
        if (kept.data.reply) show(kept.data.reply);
        setLoad({ kind: "ready" });
        onLoadedRef.current?.(kept.data.reply !== null);
      })
      .catch((e: unknown) => {
        if (!controller.signal.aborted) setLoad({ kind: "error", message: describeError(e) });
      });
    return () => controller.abort();
  }, [positionId, reloadToken]);

  // What would be sent, for a job that came from an email once its reply is written. Not available (no email, no reply): nothing changes.
  const replyStamp = reply?.createdAt ?? null;
  const fromEmail = source !== null;
  useEffect(() => {
    if (!fromEmail || !replyStamp) {
      setPreview(null);
      setReading(false);
      setPreviewProblem(false);
      return;
    }
    const controller = new AbortController();
    setReading(true);
    api
      .getReplySendPreview(positionId, controller.signal)
      .then((r) => {
        setReading(false);
        setPreviewProblem(false);
        setPreview(r.data);
        setEarlier(r.data.earlierSends ?? []);
        if (r.data.draftMayRemain) setDraftMayRemain(true);
        if (r.data.replySent) setSent((cur) => (cur && "subject" in cur ? cur : r.data.replySent));
        // The server's subject is the one that keeps the reply in the email's thread: it is the start, unless the person has changed it.
        if (r.data.subject && !subjectEdited.current) setSubject(r.data.subject);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        // The last preview that was read stays on show (an open try must not lose its screen); the page says it could not check.
        setReading(false);
        setPreviewProblem(true);
      });
    return () => controller.abort();
  }, [positionId, fromEmail, replyStamp, previewToken]);

  // The Reply tab opens, or the tailored resume changed: what would be sent is read again (the attachment is the newest tailored resume).
  useEffect(() => {
    if (active) setPreviewToken((n) => n + 1);
  }, [active, tailoredKey]);

  useEffect(() => {
    if (focusResult.current && reply) {
      focusResult.current = false;
      resultRef.current?.focus();
    }
  }, [reply]);

  const write = async () => {
    if (busy) return;
    setProblem(null);
    setCopied("");
    if (email.trim().length > REPLY_LIMITS.recruiterEmail) {
      setEmailError(`The email is too long. Paste at most ${REPLY_LIMITS.recruiterEmail.toLocaleString("en-US")} characters: the part with their questions is enough.`);
      return;
    }
    setEmailError(null);
    setBusy(true);
    announce("Writing the reply…");
    try {
      // The answers typed above are saved first, so the reply uses them and so does the next one.
      if (JSON.stringify(details) !== JSON.stringify(savedDetails)) {
        await api.saveReplyDetails(toDetailsBody(details));
        setSavedDetails(details);
      }
      const r = await api.writeReply(positionId, email.trim());
      focusResult.current = true;
      setSent(null);
      setPreview(null); // the old preview (and its token) belongs to the old reply
      show(r.data);
      onLoadedRef.current?.(true);
      invalidateNeeds(); // a reply to write is one thing less
      announce(r.data.toFill.length > 0 ? `Reply written. ${r.data.toFill.length} to fill in before sending.` : "Reply written.");
    } catch (e) {
      const message = e instanceof ApiError && e.status === 422 ? (Object.values(e.errors).flat()[0] ?? e.message) : describeError(e);
      setProblem(message);
      announce(`The reply could not be written. ${message}`);
    } finally {
      setBusy(false);
    }
  };

  const writeSeen = useRef(0);
  useEffect(() => {
    if (writeSignal === writeSeen.current || load.kind !== "ready") return;
    writeSeen.current = writeSignal;
    if (!reply) void write();
    // Fires when the page asks, once the reply is loaded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [writeSignal, load.kind]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`Subject: ${subject}\n\n${body}`);
      setCopied("Copied. Paste it into your email.");
    } catch {
      setCopied("Could not copy from here. Select the text and copy it yourself.");
    }
  };

  const gaps = gapsIn(`${subject}\n${body}`);
  const detail = (key: keyof typeof NO_DETAILS, label: string, placeholder: string) => (
    <div className="field">
      <label htmlFor={`reply-${key}`}>
        {label} <span className="optional">(optional)</span>
      </label>
      <input
        id={`reply-${key}`}
        className="input"
        maxLength={REPLY_LIMITS.detail}
        placeholder={placeholder}
        autoComplete="off"
        value={details[key]}
        onChange={(e) => setDetails((d) => ({ ...d, [key]: e.target.value }))}
      />
    </div>
  );

  const sendNow = sent ? "sent" : preview ? (sendMode(preview, null) === "off" ? "off" : preview.unresolved || preview.hold ? "unknown" : "on") : null;
  useEffect(() => {
    onSendModeRef.current?.(sendNow);
  }, [sendNow]);

  // Sending is switched off in this copy: no Send at all, and the page is as it was before sending existed (a draft, sent from Gmail).
  const shown = preview && sendMode(preview, null) === "off" ? null : preview;
  const sourced = source !== null && source.body.trim().length > 0;
  const who = source ? source.fromName.trim() || source.fromAddress : "";
  const attached = reply?.resumeId ? { id: reply.resumeId, name: reply.resumeName ?? "your resume" } : null;

  return (
    <section className="card reply-block" aria-labelledby="reply-heading">
      <h2 id="reply-heading">{source ? `Reply to ${who}` : "Reply to the recruiter"}</h2>

      {load.kind === "loading" && <p className="hint">Loading…</p>}
      {load.kind === "error" && (
        <div className="notice error" role="alert">
          <div>
            <strong>The reply could not be loaded.</strong>
            <p>
              <Says text={load.message} />
            </p>
          </div>
          <div className="actions">
            <button type="button" className="btn btn-sm" onClick={() => setReloadToken((n) => n + 1)}>
              Try again
            </button>
          </div>
        </div>
      )}

      {load.kind === "ready" && (
        <>
          {/* A job that came from an email: that email, and where its draft is. Nothing to paste. */}
          {source && sourced && !reply && (
            <details className="reply-source" open={!reply} data-testid="reply-source">
              <summary>
                <span>
                  The email: {source.subject || "no subject"} <span className="muted">· {who}, {relativeDay(source.receivedAt)}</span>
                </span>
              </summary>
              <p className="description-text">{source.body.trim()}</p>
            </details>
          )}
          {source && !sourced && (
            <div className="notice warning" role="status" data-testid="reply-source-gone">
              <div>
                <strong>The email this job came from can no longer be read.</strong>
                <p>You can still write a reply: paste what the recruiter sent below, or leave it empty for a first note of interest.</p>
              </div>
            </div>
          )}
          {draftMayRemain && !source?.hasDraft && (
            <p className="reply-draft" role="status" data-testid="reply-draft-may-remain">
              An older draft may still be in your Gmail. You can discard it there; Career Studio does not delete it.{" "}
              <a href={GMAIL_DRAFTS_URL} target="_blank" rel="noopener noreferrer">
                Open Gmail drafts<span className="sr-only"> (opens in a new tab)</span>
              </a>
            </p>
          )}
          {source?.hasDraft && !sent && (
            <p className="reply-draft" role="status" data-testid="reply-draft">
              <strong>A draft is waiting in your Gmail.</strong>{" "}
              <a href={GMAIL_DRAFTS_URL} target="_blank" rel="noopener noreferrer">
                Open Gmail draft<span className="sr-only"> (opens in a new tab)</span>
              </a>
            </p>
          )}
          {attached && (
            <p className="reply-attached" data-testid="reply-attached">
              {source?.hasDraft ? "Resume attached" : "Resume to attach"}: {attached.name}.{" "}
              <a href={downloadUrl(attached.id, "docx")} data-testid="reply-download" aria-label={`Download resume (${attached.name}, Word)`}>
                Download resume
              </a>
            </p>
          )}

          {reply && (
            <>
              {previewProblem && preview === null && !sent && (
                <div className="notice warning" role="status" data-testid="preview-problem">
                  <div>Could not check. Try again.</div>
                  <div className="actions">
                    <button type="button" className="btn btn-sm" disabled={reading} aria-busy={reading} onClick={() => setPreviewToken((n) => n + 1)} data-testid="preview-retry">
                      Try again
                    </button>
                  </div>
                </div>
              )}
              <ReplySend
                positionId={positionId}
                preview={preview}
                sent={sent}
                earlier={earlier}
                subject={subject}
                body={body}
                version={reply.createdAt}
                gaps={gaps}
                writing={busy}
                onPreview={(p) => {
                  setPreview(p);
                  setEarlier(p.earlierSends ?? []);
                  setSent(p.replySent ?? null);
                  if (p.replySent) {
                    invalidateNeeds();
                    onSent?.();
                  }
                }}
                onLock={setLocked}
                onSent={(s) => {
                  setSent(s);
                  if (s.draftMayRemain) setDraftMayRemain(true);
                  invalidateNeeds();
                  onSent?.();
                }}
                onRefresh={() => setPreviewToken((n) => n + 1)}
                onFilled={reportFilled}
                onTailor={() => onTailor?.()}
                reading={reading}
                previewProblem={previewProblem && preview !== null}
                announce={announce}
              />
              {!sent && (
              <div className="reply-actions">
                <button type="button" className="btn" onClick={copy}>
                  Copy reply
                </button>
                <a className="btn" href={gmailComposeUrl(to, subject, body)} target="_blank" rel="noopener noreferrer">
                  Open in Gmail<span className="sr-only"> (opens in a new tab)</span>
                </a>
                <a className="btn" href={mailtoUrl(to, subject, body)}>
                  Open in mail app
                </a>
                <span className="save-status" role="status">
                  {copied}
                </span>
              </div>
              )}
            </>
          )}
          {!source && !reply && (
            <p className="muted">
              Paste the email you received and the app writes your answer from this job, your resume and your details. You send it
              yourself: nothing is sent from here.
            </p>
          )}

          {(!source || !sourced) && (
            <div className="field">
              <label htmlFor="reply-email">
                The recruiter&apos;s email <span className="optional">(optional)</span>
              </label>
              <textarea
                id="reply-email"
                className="textarea"
                rows={reply ? 3 : 6}
                value={email}
                aria-invalid={emailError ? true : undefined}
                aria-describedby={emailError ? "reply-email-error" : "reply-email-hint"}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setEmailError(null);
                }}
              />
              {!emailError && (
                <span id="reply-email-hint" className="hint">
                  Include the From and Subject lines if you can: the reply then goes to the right address. Left empty, a first note of interest is
                  written. With the AI agent, this email, the job and facts about your work are sent to OpenAI; your name and contact details are not.
                </span>
              )}
              {emailError && (
                <span id="reply-email-error" className="field-msg error">
                  <span className="tag">Error:</span> {emailError}
                </span>
              )}
            </div>
          )}
          {emailError && sourced && (
            <p className="field-msg error" role="alert">
              <span className="tag">Error:</span> {emailError}
            </p>
          )}

          {reply && source && sourced && (
            <details className="reply-source" open={!reply} data-testid="reply-source">
              <summary>
                <span>
                  The email: {source.subject || "no subject"} <span className="muted">· {who}, {relativeDay(source.receivedAt)}</span>
                </span>
              </summary>
              <p className="description-text">{source.body.trim()}</p>
            </details>
          )}
          <details className="reply-details-box">
            <summary>Your details for replies</summary>
            <fieldset className="reply-details">
              <p className="hint">Kept in your profile, where you can also change them. Your work authorization is stated in every reply; the others when a recruiter asks. Anything left empty is never made up.</p>
              <div className="reply-details-grid">
                {detail("workAuthorization", "Work authorization", "For example: US citizen")}
                {detail("availability", "Availability or notice", "For example: two weeks' notice")}
                {detail("location", "Location and relocation", "For example: Chicago; open to remote")}
              </div>
            </fieldset>
          </details>

          {problem && (
            <div className="notice error" role="alert">
              <div>
                <strong>The reply could not be written.</strong>
                <p>
                  <Says text={problem} />
                </p>
              </div>
            </div>
          )}

          <div>
            <button type="button" className={`btn${!reply && primary ? " btn-primary" : ""}`} onClick={write} disabled={busy || locked} aria-busy={busy} data-testid="write-reply">
              {busy ? "Writing…" : reply ? "Write it again" : "Write reply"}
            </button>
          </div>

          {reply && (
            <div className="reply-result">
              <h3 ref={resultRef} tabIndex={-1}>
                Your reply
              </h3>
              <p className="hint">
                {reply.method === "ai" ? `Written by the AI agent${reply.model ? ` (${reply.model})` : ""}` : "A general note written on this computer"} ·{" "}
                {dayAndTime(reply.createdAt)}.{sent ? "" : " Read it and change anything before sending."}
              </p>

              {!sent && (
              <>
              {locked && (
                <p className="hint" role="status" data-testid="fields-locked">
                  The text is locked until this send is settled.
                </p>
              )}
              {!shown?.to && (
                <div className="field">
                  <label htmlFor="reply-to">To</label>
                  <input id="reply-to" className="input" type="email" autoComplete="off" value={to} onChange={(e) => setTo(e.target.value)} aria-describedby="reply-to-hint" />
                  <span id="reply-to-hint" className="hint">
                    {reply.to ? (source ? "Taken from the email. Check it." : "Taken from the email you pasted. Check it.") : "Not found in the email: enter the recruiter's address, or add it in your mail program."}
                  </span>
                </div>
              )}
              <div className="field">
                <label htmlFor="reply-subject">Subject</label>
                <input id="reply-subject" className="input" maxLength={REPLY_LIMITS.subject} value={subject} disabled={locked} onChange={(e) => (subjectEdited.current = true, setSubject(e.target.value))} />
              </div>
              <div className="field">
                <label htmlFor="reply-body">Message</label>
                <textarea id="reply-body" className="textarea" rows={6} maxLength={REPLY_LIMITS.body} value={body} disabled={locked} onChange={(e) => setBody(e.target.value)} />
              </div>
              </>
              )}


              {reply.warnings.length > 0 && (
                <div className="notice warning">
                  <div>
                    {reply.warnings.map((w) => (
                      <p key={w}>
                        <Says text={w} />
                      </p>
                    ))}
                  </div>
                </div>
              )}
              {gaps.length > 0 && !sent && (
                <div className="notice warning" role="status" data-testid="before-you-send">
                  <div>
                    <strong>Before you send</strong>
                    <p>The reply has {gaps.length === 1 ? "a gap" : "gaps"} in square brackets that only you can answer:</p>
                    <ul className="plain-list" aria-label="To fill in">
                      {gaps.map((g) => (
                        <li key={g}>[{g}]</li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}

              {!attached && <p className="hint">There is no resume for this job yet to attach.</p>}
              {attached && !source?.hasDraft && (
                <p className="hint">Gmail opens with the message filled in; you press Send there. It cannot attach your resume from here: download it above and attach it.</p>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
