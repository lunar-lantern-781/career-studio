"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ApiError, api, describeError } from "@/lib/api";
import { dayAndTime } from "@/lib/library";
import {
  SENT_MAIL_URL,
  attemptEndsAfter,
  attemptFor,
  changedWhat,
  classifySendError,
  outcomeAnnouncement,
  gapsLine,
  previewIsClean,
  replyToLine,
  sendMode,
  sentLine,
  type Attempt,
  type Blocker,
  type ReplySendPreview,
  type ReplySent,
  type SendOutcome,
} from "@/lib/replySend";
import { Says } from "./Says";

type Phase = "idle" | "confirm" | "sending" | "waiting";

/** What was sent, kept for the page while it is open: the text that was frozen with the attempt, not what the fields say now. */
export interface SentNow extends ReplySent {
  subject: string;
  body: string;
  draftMayRemain?: boolean;
}

const BLOCKS: Partial<Record<Blocker, string>> = {
  gmail_not_connected: "Gmail is not connected, so the reply cannot be sent from here.",
  gmail_compose_not_granted: "Gmail did not give permission to send. Connect it again and allow it.",
  no_tailored_resume: "Make the tailored resume first.",
  no_recipient: "The email has no address to reply to.",
  send_in_progress: "A send of this reply is running. Check again in a moment.",
  already_sent: "This reply was sent. Write a new reply to send another.",
};

const GMAIL_BLOCKS: Blocker[] = ["gmail_not_connected", "gmail_compose_not_granted"];

/** How long after the confirm line opens its Send ignores a press (ms). */
const CONFIRM_GUARD_MS = 500;

/**
 * Send the reply, on the person's click (Sprint 04b, story 2). Preview (the recipient is read-only text; the subject and message
 * are the fields above), then Send, then one confirm line naming the address. Only the confirm press posts. One reply at a time.
 * An attempt freezes its text, token and key; the fields stay locked until it is resolved. A send Gmail did not confirm is settled by the
 * person's own word (looked up in Gmail), never by sending again.
 */
export function ReplySend({
  positionId,
  preview,
  sent,
  earlier,
  subject,
  body,
  version,
  gaps,
  writing,
  onSent,
  onRefresh,
  onPreview,
  onLock,
  onFilled,
  onTailor,
  reading,
  previewProblem,
  announce,
}: {
  positionId: string;
  preview: ReplySendPreview | null;
  sent: SentNow | ReplySent | null;
  earlier: ReplySent[];
  subject: string;
  body: string;
  /** Which version of the reply is on show (it changes when the reply is written again). */
  version: string | null;
  /** Unfilled [gaps] still in the text. */
  gaps: string[];
  /** The reply is being written: nothing can be sent meanwhile. */
  writing: boolean;
  onSent: (s: SentNow) => void;
  /** Asks the page to read the preview again. */
  onRefresh: () => void;
  /** The preview that came back from settling an unconfirmed send. */
  onPreview: (p: ReplySendPreview) => void;
  /** The fields above are locked while an attempt is not yet resolved. */
  onLock: (locked: boolean) => void;
  /** Whether Send (or Tailor) is the filled button on show, so the page draws its own next step plain. */
  onFilled: (filled: boolean) => void;
  /** Opens the Resume tab to tailor. */
  onTailor: () => void;
  /** The preview is being read now: only one read at a time. */
  reading: boolean;
  /** The last read of the preview failed: the preview shown is the last one that was read. */
  previewProblem: boolean;
  announce: (message: string) => void;
}) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [outcome, setOutcome] = useState<SendOutcome | null>(null);
  const [draftNote, setDraftNote] = useState(false);
  const [blocker, setBlocker] = useState<Blocker | null>(null);
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [changed, setChanged] = useState<string[] | null>(null);
  const [resolving, setResolving] = useState<"sent" | "not_sent" | null>(null);
  const [resolveProblem, setResolveProblem] = useState<string | null>(null);
  const [stillUnknown, setStillUnknown] = useState<SendOutcome | null>(null);
  const [cleared, setCleared] = useState(false);
  const attemptRef = useRef<Attempt | null>(null);
  /** The result of the open attempt's first try is not known (no answer, not confirmed, still running). */
  const unknownRef = useRef(false);
  /** The next preview was asked for after an outcome: only such a read may say that nothing is recorded for the try. */
  const readAfterOutcome = useRef(false);
  /** The next preview was asked for by the press itself: it may not say yet that nothing is left to settle. */
  const ownRefresh = useRef(false);
  const sending = useRef(false);
  const lookedAt = useRef<ReplySendPreview | null>(null);
  const questionRef = useRef<HTMLParagraphElement>(null);
  const sendRef = useRef<HTMLButtonElement>(null);
  const sentRef = useRef<HTMLDivElement>(null);
  /** Escape closed the confirm line: focus goes back to Send. */
  const escaped = useRef(false);
  /** This page's own press was answered "sent": focus goes to the sent message. */
  const focusSent = useRef(false);
  /** When the confirm line opened: a press on its Send in the first moments is a double tap meant for the first Send, and is ignored. */
  const confirmOpenedAt = useRef(0);
  const confirmGuarded = () => performance.now() - confirmOpenedAt.current < CONFIRM_GUARD_MS;
  const mode = sendMode(preview, sent);
  const block = blocker ?? preview?.blocker ?? null;
  const unresolved = preview?.unresolved ?? null;

  const setOpen = (a: Attempt | null) => {
    attemptRef.current = a;
    setAttempt(a);
    if (!a) {
      unknownRef.current = false;
      setStillUnknown(null);
    }
  };
  /** Reads the preview again. A read, never a send: the only call that posts to /reply/send is the confirm press. */
  const check = () => {
    if (reading) return;
    readAfterOutcome.current = true;
    onRefresh();
  };

  // A new preview: what the person is looking at now. A "changed" notice names the difference from the one they looked at before.
  useEffect(() => {
    setBlocker(null);
    if (!preview) return;
    if (outcome?.kind === "preview_changed" && changed === null) setChanged(changedWhat(lookedAt.current, preview));
    const asked = readAfterOutcome.current;
    readAfterOutcome.current = false;
    // Another tab settled the unconfirmed send (or the server never kept it): nothing is left to settle here, so the notice, the lock and the
    // missing Send go with it.
    const own = ownRefresh.current;
    ownRefresh.current = false;
    if (!own && outcome?.kind === "unconfirmed" && previewIsClean(preview)) {
      setOutcome(null);
      setOpen(null);
    }
    // The server settled it (sent, or the person said so): the attempt is over.
    if (attemptRef.current && (preview.replySent || preview.blocker === "already_sent")) {
      setOpen(null);
      setPhase((p) => (p === "waiting" ? "idle" : p));
    } else if (attemptRef.current && asked && previewIsClean(preview) && preview.blocker !== "sending_off" && (outcome?.kind === "other" || outcome?.kind === "in_progress" || phase === "waiting")) {
      // A try whose answer never came, or whose send was running, and nothing is recorded for it now: the attempt is over.
      setOpen(null);
      setOutcome(null);
      setPhase("idle");
      setCleared(true);
      announce("No send is recorded for that try. You can send again.");
    }
    lookedAt.current = preview;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preview]);

  // The text or the reply version changed: the confirm line is void, and a finished attempt is forgotten.
  useEffect(() => {
    setPhase((p) => (p === "confirm" ? "idle" : p));
  }, [subject, body, version]);
  const lastVersion = useRef(version);
  useEffect(() => {
    if (lastVersion.current === version) return;
    lastVersion.current = version;
    if (!attemptRef.current) {
      setOutcome(null);
      setChanged(null);
      setDraftNote(false);
    }
  }, [version]);
  useEffect(() => {
    if (writing) setPhase((p) => (p === "confirm" ? "idle" : p));
  }, [writing]);

  // Sending switched off while a try is open: nothing can be done with the text any more, so it is not held (the notice below still says that try is not known).
  const locked = (attempt !== null && mode !== "off") || phase === "sending";
  useEffect(() => {
    onLock(locked);
    return () => onLock(false);
  }, [locked, onLock]);

  const unconfirmedNow = outcome?.kind === "unconfirmed" || unresolved !== null;
  const reconnect = block !== null && GMAIL_BLOCKS.includes(block);
  const canAct = mode === "ready" && !block && !unconfirmedNow;
  const filled = (canAct && !writing) || reconnect || block === "no_tailored_resume";
  useEffect(() => {
    onFilled(mode !== "none" && mode !== "off" && mode !== "sent" && filled);
    return () => onFilled(false);
  }, [mode, filled, onFilled]);

  useEffect(() => {
    // Focus moves to the question ("Send to ...?"), not to the confirm Send: a held or repeated Enter on the first Send would otherwise press the
    // confirm Send too. A screen reader reads the question, and one Tab reaches the button. No scrolling: a page that jumps would move the button.
    if (phase === "confirm") questionRef.current?.focus({ preventScroll: true });
  }, [phase]);

  useEffect(() => {
    if (phase !== "confirm" && escaped.current) {
      escaped.current = false;
      sendRef.current?.focus();
    }
  }, [phase]);
  useEffect(() => {
    if (mode === "sent" && focusSent.current) {
      focusSent.current = false;
      sentRef.current?.focus({ preventScroll: true });
      // The sent line replaced the confirm line, which the page had been scrolled to: the page goes back to the top, where the next step is.
      window.scrollTo({ top: 0 });
      // On a screen where the sent line is still not in view from the top (a long page above it), bring it in.
      const r = sentRef.current?.getBoundingClientRect();
      if (r && (r.bottom > window.innerHeight - 96 || r.top < 0)) sentRef.current?.scrollIntoView({ block: "center" });
    }
  }, [mode, sent]);

  if (mode === "none") return null;
  if (mode === "off") {
    return attempt ? (
      <div className="notice warning" role="status" data-testid="send-off-unknown">
        <div>
          <strong>Sending is not switched on here. It is not known whether the first try was sent.</strong>
          <p>Check Sent in Gmail before anything else.</p>
          <p>
            <a href={SENT_MAIL_URL} target="_blank" rel="noopener noreferrer">
              Open Sent in Gmail<span className="sr-only"> (opens in a new tab)</span>
            </a>
          </p>
        </div>
      </div>
    ) : null;
  }

  const history = earlier.length > 0 && (
    <div className="reply-earlier" data-testid="earlier-sends">
      <p className="hint">Sent for earlier versions of this reply:</p>
      <ul className="plain-list">
        {earlier.map((e) => (
          <li key={`${e.sentAt}${e.to}`}>
            {dayAndTime(e.sentAt)} to {e.to}
            {e.confirmedByPerson ? " (you said it was sent)" : ""}
          </li>
        ))}
      </ul>
    </div>
  );

  if (mode === "sent" && sent) {
    const now = "subject" in sent ? sent : null;
    return (
      <div className="reply-sent" data-testid="reply-sent" ref={sentRef} tabIndex={-1}>
        <p role="status">
          <strong>{sent.confirmedByPerson ? `You said it was sent to ${sent.to}, on ${dayAndTime(sent.sentAt)}` : sentLine(sent.sentAt)}</strong>
          {sent.confirmedByPerson ? "." : ` to ${sent.to}.`}
        </p>
        <p className="hint" data-testid="reply-sent-attachment">
          Attached: {sent.attachmentName}
        </p>
        {now && (
          <>
            <p className="hint">Subject: {now.subject}</p>
            <p className="description-text">{now.body}</p>
          </>
        )}
        {history}
      </div>
    );
  }
  if (!preview) return null;

  const press = async () => {
    if (sending.current || !preview.previewToken || writing) return;
    sending.current = true;
    const wasUnknown = unknownRef.current;
    setCleared(false);
    setStillUnknown(null);
    const a = attemptFor(attemptRef.current, { subject, body, token: preview.previewToken });
    if (!attemptRef.current) lookedAt.current = preview;
    setOpen(a);
    setPhase("sending");
    setOutcome(null);
    setChanged(null);
    announce("Sending the reply…");
    try {
      const r = (await api.sendReply(positionId, { subject: a.subject, body: a.body, clientKey: a.key, previewToken: a.token })).data;
      if (r.status === "sending" || !r.sentAt) {
        unknownRef.current = true;
        setPhase("waiting");
        return;
      }
      setOpen(null);
      setPhase("idle");
      announce(sentLine(r.sentAt));
      focusSent.current = true;
      // The text that was frozen with the attempt is what is shown as sent (the server's stored subject; the frozen body).
      onSent({ sentAt: r.sentAt, to: r.to, attachmentName: r.attachmentName, subject: r.subject, body: a.body, draftMayRemain: r.draftMayRemain });
    } catch (e) {
      const o = classifySendError(e, describeError(e));
      const ends = attemptEndsAfter(o, wasUnknown);
      const still = !ends && wasUnknown && (o.kind === "limit" || o.kind === "other");
      if (ends) setOpen(null);
      else {
        unknownRef.current = true;
        // A refusal that says nothing about the first try (not found, signed out, over the limit): that try is still unknown.
        if (still) setStillUnknown(o);
      }
      if (o.kind === "blocked") setBlocker(o.blocker);
      // Reads after a refusal show the person what the server says now. Only the person's own "Check again" may end a try whose result is unknown.
      if (o.kind === "already_sent" || o.kind === "preview_changed" || o.kind === "unconfirmed" || o.kind === "in_progress" || o.kind === "sending_off" || o.kind === "held") {
        ownRefresh.current = true;
        onRefresh();
      }
      setOutcome(o);
      setPhase("idle");
      announce(outcomeAnnouncement(o, !ends, still));
    } finally {
      sending.current = false;
    }
  };

  const resolve = async (which: "sent" | "not_sent") => {
    if (!unresolved || resolving) return;
    setResolving(which);
    setResolveProblem(null);
    try {
      const next = (await api.resolveReplySend(positionId, { sendId: unresolved.sendId, outcome: which })).data;
      setOpen(null);
      setOutcome(null);
      setPhase((p) => (p === "waiting" ? "idle" : p));
      onPreview(next);
      announce(which === "sent" ? "Recorded as sent." : "Recorded as not sent. You can send again.");
    } catch (e) {
      if (e instanceof ApiError && e.code === "send_in_progress") setResolveProblem("That send is less than 2 minutes old and may still be running. Wait a moment, then answer.");
      else if (e instanceof ApiError && e.code === "nothing_to_resolve") onRefresh();
      else setResolveProblem(describeError(e));
    } finally {
      setResolving(null);
    }
  };

  const leaveAsDraft = (
    <button type="button" className="btn btn-sm" onClick={() => setDraftNote(true)} data-testid="leave-draft">
      Leave it as a draft
    </button>
  );
  const toLine = replyToLine(preview);
  const gapLine = gapsLine(gaps);

  return (
    <div className="reply-send" data-testid="reply-send">
      <p className="reply-to-fixed" data-testid="reply-to-fixed">
        <span className="reply-to-label">To</span> {preview.to ?? "no address found"}
      </p>
      {preview.from && preview.replyToCheck && (
        <p className="hint" data-testid="reply-from">
          The email came from {preview.from}.
        </p>
      )}
      {preview.warnings.map((w) => (
        <div key={w} className={`notice warning${preview.replyToCheck === "domain" ? " reply-to-strong" : ""}`} role="status" data-testid="send-warning">
          <div>
            <Says text={w} />
          </div>
        </div>
      ))}
      {preview.attachmentName && (
        <p className="hint" data-testid="reply-send-attachment">
          Attached: {preview.attachmentName}
        </p>
      )}

      {previewProblem && (
        <div className="notice warning" role="status" data-testid="preview-problem">
          <div>Could not check. Try again.</div>
          <div className="actions">
            <button type="button" className="btn btn-sm" disabled={reading} aria-busy={reading} onClick={check} data-testid="preview-retry">
              Try again
            </button>
          </div>
        </div>
      )}
      {(preview.hold || block === "send_held") && !unresolved && (
        <div className="notice warning" role="status" data-testid="send-held">
          <div>
            {preview.hold
              ? `You can send again after ${dayAndTime(preview.hold.until)}. You deleted what was kept about your email while a send was not confirmed, so sending from here is held until then.`
              : "Sending from here is held for a while, because you deleted what was kept about your email while a send was not confirmed."}
          </div>
        </div>
      )}
      {unresolved && (
        <div className="notice warning" role="alert" data-testid="send-unresolved">
          <div>
            <strong>Check Sent in Gmail.</strong>
            <p>
              A reply{unresolved.to ? ` to ${unresolved.to}` : ""} was sent on {dayAndTime(unresolved.at)}, and Gmail did not confirm it. It is not sent again from here. Was it sent?
            </p>
            <p>
              <a href={SENT_MAIL_URL} target="_blank" rel="noopener noreferrer">
                Open Sent in Gmail<span className="sr-only"> (opens in a new tab)</span>
              </a>
            </p>
            {resolveProblem && (
              <p className="field-msg error" role="alert" data-testid="resolve-problem">
                <span className="tag">Error:</span> {resolveProblem}
              </p>
            )}
          </div>
          <div className="actions">
            <button type="button" className="btn btn-sm" disabled={resolving !== null} aria-busy={resolving === "sent"} onClick={() => void resolve("sent")} data-testid="resolve-sent">
              It was sent
            </button>
            <button type="button" className="btn btn-sm" disabled={resolving !== null} aria-busy={resolving === "not_sent"} onClick={() => void resolve("not_sent")} data-testid="resolve-not-sent">
              It was not sent
            </button>
          </div>
        </div>
      )}
      {!unresolved && block && BLOCKS[block] && block !== "send_unconfirmed" && block !== "send_held" && (
        <div className="notice warning" role="status" data-testid="send-blocked">
          <div>{block === preview.blocker && preview.blockerMessage ? preview.blockerMessage : BLOCKS[block]}</div>
          {block === "send_in_progress" && outcome?.kind !== "in_progress" && phase !== "waiting" && (
            <div className="actions">
              <button type="button" className="btn btn-sm" disabled={reading} aria-busy={reading} onClick={check} data-testid="send-recheck">
                Check again
              </button>
            </div>
          )}
        </div>
      )}
      {outcome?.kind === "failed" && (
        <div className="notice error" role="alert" data-testid="send-failed">
          <div>
            <strong>The reply was not sent.</strong>
            <p>
              <Says text={outcome.message} /> Your text is kept.
            </p>
          </div>
        </div>
      )}
      {outcome?.kind === "unconfirmed" && !unresolved && (
        <div className="notice warning" role="alert" data-testid="send-unconfirmed">
          <div>
            <strong>Gmail did not confirm it.</strong>
            <p>It may have been sent. Check Sent in Gmail before anything else; it is not sent again from here.</p>
            <p>
              <a href={SENT_MAIL_URL} target="_blank" rel="noopener noreferrer">
                Open Sent in Gmail<span className="sr-only"> (opens in a new tab)</span>
              </a>
            </p>
          </div>
        </div>
      )}
      {outcome?.kind === "preview_changed" && (
        <div className="notice warning" role="alert" data-testid="send-preview-changed">
          <div>
            <strong>Something changed after you looked. Nothing was sent.</strong>
            <p>
              {changed && changed.length > 0 ? `Now: ${changed.join("; ")}.` : "The reply, the address or the resume was changed, for example in another tab."} Read it again, then press Send and confirm.
            </p>
          </div>
        </div>
      )}
      {outcome?.kind === "key_reused" && (
        <div className="notice error" role="alert" data-testid="send-key-reused">
          <div>
            <strong>The reply was not sent.</strong>
            <p>This page tried to send different text under the same request. Nothing was sent. Press Send again.</p>
          </div>
        </div>
      )}
      {outcome?.kind === "sending_off" && (
        <div className="notice warning" role="status">
          <div>Sending is not switched on here. Nothing was sent. Leave the reply as a draft, or send it from Gmail.</div>
        </div>
      )}
      {outcome?.kind === "limit" && !stillUnknown && (
        <div className="notice warning" role="alert" data-testid="send-limit">
          <div>You have reached the limit on sending. Try again in {outcome.wait}.</div>
        </div>
      )}
      {outcome?.kind === "in_progress" && (
        <div className="notice warning" role="status" data-testid="send-in-progress">
          <div>This reply is already being sent. Wait a moment, then check again.</div>
          <div className="actions">
            <button type="button" className="btn btn-sm" disabled={reading} aria-busy={reading} onClick={check} data-testid="send-recheck">
              Check again
            </button>
          </div>
        </div>
      )}
      {stillUnknown && attempt && (
        <div className="notice error" role="alert" data-testid="send-still-unknown">
          <div>
            <strong>The first try is still not known.</strong>
            <p>
              That press was refused ({stillUnknown.kind === "limit" ? `you have reached the limit on sending; try again in ${stillUnknown.wait}` : stillUnknown.kind === "other" ? stillUnknown.message : "refused"}), which does not say whether the
              first try was sent. The text stays locked. Check Sent in Gmail, then check again.
            </p>
            <p>
              <a href={SENT_MAIL_URL} target="_blank" rel="noopener noreferrer">
                Open Sent in Gmail<span className="sr-only"> (opens in a new tab)</span>
              </a>
            </p>
          </div>
          <div className="actions">
            <button type="button" className="btn btn-sm" disabled={reading} aria-busy={reading} onClick={check} data-testid="send-recheck">
              Check again
            </button>
          </div>
        </div>
      )}
      {outcome?.kind === "other" && attempt && !stillUnknown && (
        <div className="notice error" role="alert" data-testid="send-no-answer">
          <div>
            <strong>No answer came.</strong>
            <p>
              <Says text={outcome.message} /> The text is locked until this is settled: check again, or press Send again to repeat the same send.
            </p>
          </div>
          <div className="actions">
            <button type="button" className="btn btn-sm" disabled={reading} aria-busy={reading} onClick={check} data-testid="send-recheck">
              Check again
            </button>
          </div>
        </div>
      )}
      {(outcome?.kind === "fix" || (outcome?.kind === "other" && !attempt)) && (
        <div className="notice error" role="alert">
          <div>
            <strong>The reply was not sent.</strong>
            <p>
              <Says text={outcome.message} />
            </p>
          </div>
        </div>
      )}
      {cleared && (
        <p className="hint" role="status" data-testid="send-cleared">
          No send is recorded for that try. You can send again.
        </p>
      )}
      {phase === "waiting" && (
        <div className="notice" role="status" data-testid="send-waiting">
          <div>Still sending. Check again in a moment.</div>
          <div className="actions">
            <button type="button" className="btn btn-sm" disabled={reading} aria-busy={reading} onClick={check} data-testid="send-recheck">
              Check again
            </button>
          </div>
        </div>
      )}

      <div className="reply-send-actions">
        {block === "no_tailored_resume" || block === "no_recipient" ? (
          <>
            <button type="button" className="btn" disabled data-testid="send-reply">
              Send
            </button>
            {block === "no_tailored_resume" && (
              <button type="button" className="btn btn-primary" onClick={onTailor} data-testid="send-tailor">
                Tailor my resume
              </button>
            )}
          </>
        ) : reconnect ? (
          <Link className="btn btn-primary" href="/me/email" data-testid="send-reconnect">
            Reconnect Gmail
          </Link>
        ) : canAct && phase === "sending" ? (
          <button type="button" className="btn btn-primary" disabled aria-busy="true" data-testid="send-sending">
            Sending…
          </button>
        ) : canAct && phase === "waiting" ? null : canAct ? (
          <button
            ref={sendRef}
            type="button"
            className={`btn${phase === "confirm" ? "" : " btn-primary"}`}
            aria-expanded={phase === "confirm"}
            disabled={writing}
            onClick={() => {
              // A second press while the confirm line is open does nothing: only the confirm line sends.
              if (phase === "confirm") return;
              // An open attempt keeps its notice: the try before it is still being settled.
              if (!attemptRef.current) setOutcome(null);
              setCleared(false);
              setDraftNote(false);
              confirmOpenedAt.current = performance.now();
              setPhase("confirm");
            }}
            data-testid="send-reply"
          >
            {outcome?.kind === "failed" ? "Try sending again" : "Send"}
          </button>
        ) : null}
        {phase !== "sending" && !unresolved && leaveAsDraft}
      </div>
      {canAct && phase === "confirm" && !writing && (
        <div
          role="group"
          aria-label="Confirm sending"
          className="reply-confirm"
          data-testid="send-confirm"
          onKeyDown={(e) => {
            // Escape closes the confirm line and puts the focus back on Send. Nothing is sent.
            if (e.key !== "Escape") return;
            e.stopPropagation();
            escaped.current = true;
            setPhase("idle");
          }}
        >
          <p ref={questionRef} tabIndex={-1} data-testid="send-confirm-question">
            <strong>Send to {preview.to}?</strong>
          </p>
          {toLine && (
            <p className={preview.replyToCheck === "domain" ? "field-msg error" : "hint"} data-testid="confirm-reply-to">
              {toLine}
            </p>
          )}
          {gapLine && (
            <p className="field-msg error" data-testid="confirm-gaps">
              {gapLine}
            </p>
          )}
          <div className="reply-confirm-actions">
            <button
              type="button"
              className="btn btn-primary"
              onKeyDown={(e) => {
                // A key held down repeats: only a separate press confirms. The first moments are ignored too (not disabled: the focus stays, nothing is announced).
                if (e.repeat || (confirmGuarded() && (e.key === "Enter" || e.key === " "))) e.preventDefault();
              }}
              onClick={() => {
                if (confirmGuarded()) return;
                void press();
              }}
              data-testid="send-confirm-yes"
            >
              Send
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                escaped.current = true;
                setPhase("idle");
              }}
              data-testid="send-cancel"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
      {draftNote && (
        <p className="hint" role="status" data-testid="draft-note">
          Left as it is. Nothing was sent.
        </p>
      )}
      {history}
    </div>
  );
}
