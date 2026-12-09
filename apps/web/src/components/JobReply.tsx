"use client";

import { useEffect, useRef, useState } from "react";
import { ApiError, api, describeError } from "@/lib/api";
import { downloadUrl } from "@/lib/download";
import { dayAndTime } from "@/lib/library";
import { REPLY_LIMITS, gapsIn, gmailComposeUrl, mailtoUrl, toDetailsBody, type Reply } from "@/lib/reply";
import { Says } from "./Says";

type LoadState = { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready" };
const NO_DETAILS = { workAuthorization: "", availability: "", location: "" };

/**
 * A reply to the recruiter for one job. The person pastes the email they received, the app writes an answer from
 * the job, their resume and their standing answers, and they send it themselves: copied, or opened in Gmail or
 * their mail program. Nothing is sent from here.
 */
export function JobReply({ positionId, announce }: { positionId: string; announce: (message: string) => void }) {
  const [load, setLoad] = useState<LoadState>({ kind: "loading" });
  const [reloadToken, setReloadToken] = useState(0);
  const [details, setDetails] = useState(NO_DETAILS);
  const [savedDetails, setSavedDetails] = useState(NO_DETAILS);
  const [email, setEmail] = useState("");
  const [reply, setReply] = useState<Reply | null>(null);
  const [to, setTo] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [copied, setCopied] = useState("");
  const resultRef = useRef<HTMLHeadingElement>(null);
  const focusResult = useRef(false);

  const show = (r: Reply) => {
    setReply(r);
    setTo(r.to ?? "");
    setSubject(r.subject);
    setBody(r.body);
  };

  useEffect(() => {
    const controller = new AbortController();
    setLoad({ kind: "loading" });
    Promise.all([api.getReply(positionId, controller.signal), api.getReplyDetails(controller.signal)])
      .then(([kept, mine]) => {
        const d = { workAuthorization: mine.data.workAuthorization ?? "", availability: mine.data.availability ?? "", location: mine.data.location ?? "" };
        setDetails(d);
        setSavedDetails(d);
        setEmail(kept.data.recruiterEmail ?? "");
        if (kept.data.reply) show(kept.data.reply);
        setLoad({ kind: "ready" });
      })
      .catch((e: unknown) => {
        if (!controller.signal.aborted) setLoad({ kind: "error", message: describeError(e) });
      });
    return () => controller.abort();
  }, [positionId, reloadToken]);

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
      show(r.data);
      announce(r.data.toFill.length > 0 ? `Reply written. ${r.data.toFill.length} to fill in before sending.` : "Reply written.");
    } catch (e) {
      const message = e instanceof ApiError && e.status === 422 ? (Object.values(e.errors).flat()[0] ?? e.message) : describeError(e);
      setProblem(message);
      announce(`The reply could not be written. ${message}`);
    } finally {
      setBusy(false);
    }
  };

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

  return (
    <section className="card" aria-labelledby="reply-heading">
      <h2 id="reply-heading">Reply to the recruiter</h2>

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
          <p className="muted">
            Paste the email you received and the app writes your answer from this job, your resume and your details below. You send it
            yourself: nothing is sent from here.
          </p>

          <div className="field">
            <label htmlFor="reply-email">
              The recruiter&apos;s email <span className="optional">(optional)</span>
            </label>
            <textarea
              id="reply-email"
              className="textarea"
              rows={6}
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
                Include the From and Subject lines if you can: the reply then goes to the right address and answers the right subject. Left
                empty, a first note of interest is written. With the AI agent, this email, the job and facts about your work are sent to
                OpenAI; your name and contact details are not.
              </span>
            )}
            {emailError && (
              <span id="reply-email-error" className="field-msg error">
                <span className="tag">Error:</span> {emailError}
              </span>
            )}
          </div>

          <fieldset className="reply-details">
            <legend>Your details for replies</legend>
            <p className="hint">Kept in your profile, where you can also change them. Your work authorization is stated in every reply; the others when a recruiter asks. Anything left empty is never made up.</p>
            <div className="reply-details-grid">
              {detail("workAuthorization", "Work authorization", "For example: US citizen")}
              {detail("availability", "Availability or notice", "For example: two weeks' notice")}
              {detail("location", "Location and relocation", "For example: Chicago; open to remote")}
            </div>
          </fieldset>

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
            <button type="button" className={`btn${reply ? "" : " btn-primary"}`} onClick={write} disabled={busy} aria-busy={busy}>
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
                {dayAndTime(reply.createdAt)}. Read it and change anything before sending.
              </p>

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
              {gaps.length > 0 && (
                <div className="notice warning" role="status">
                  <div>
                    <strong>Fill in before sending</strong>
                    <p>The reply has {gaps.length === 1 ? "a gap" : "gaps"} in square brackets that only you can answer:</p>
                    <ul className="plain-list" aria-label="To fill in">
                      {gaps.map((g) => (
                        <li key={g}>[{g}]</li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}

              <div className="field">
                <label htmlFor="reply-to">To</label>
                <input id="reply-to" className="input" type="email" autoComplete="off" value={to} onChange={(e) => setTo(e.target.value)} aria-describedby="reply-to-hint" />
                <span id="reply-to-hint" className="hint">
                  {reply.to ? "Taken from the email you pasted. Check it." : "Not found in the email: enter the recruiter's address, or add it in your mail program."}
                </span>
              </div>
              <div className="field">
                <label htmlFor="reply-subject">Subject</label>
                <input id="reply-subject" className="input" maxLength={REPLY_LIMITS.subject} value={subject} onChange={(e) => setSubject(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="reply-body">Message</label>
                <textarea id="reply-body" className="textarea" rows={14} maxLength={REPLY_LIMITS.body} value={body} onChange={(e) => setBody(e.target.value)} />
              </div>

              <div className="reply-actions">
                <a className="btn btn-primary" href={gmailComposeUrl(to, subject, body)} target="_blank" rel="noopener noreferrer">
                  Open in Gmail<span className="sr-only"> (opens in a new tab)</span>
                </a>
                <button type="button" className="btn" onClick={copy}>
                  Copy reply
                </button>
                <a className="btn" href={mailtoUrl(to, subject, body)}>
                  Open in mail app
                </a>
                <span className="save-status" role="status">
                  {copied}
                </span>
              </div>
              <p className="hint">
                Gmail opens with the message filled in; you press Send there.{" "}
                {reply.resumeId ? (
                  <>
                    It cannot attach your resume from here: download{" "}
                    <a href={downloadUrl(reply.resumeId, "docx")}>{reply.resumeName ?? "your resume"} (Word)</a> and attach it in Gmail.
                  </>
                ) : (
                  "There is no resume for this job yet to attach."
                )}
              </p>
            </div>
          )}
        </>
      )}
    </section>
  );
}
