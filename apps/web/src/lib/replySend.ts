// Sending a job-email reply on the person's click (Sprint 04b, story 2). Pure state logic: the contract is in
// .squadwright/sprints/sprint-04b/build-notes-backend.md ("Send a reply (backend)"). Nothing here sends anything.
import { ApiError } from "./api";
import { oneLine, toIssues } from "./formErrors";

export type Blocker =
  | "gmail_not_connected"
  | "gmail_compose_not_granted"
  | "no_tailored_resume"
  | "no_recipient"
  | "send_unconfirmed"
  | "send_held"
  | "send_in_progress"
  | "already_sent"
  | "sending_off";

export interface ReplySent {
  sentAt: string;
  to: string;
  attachmentName: string;
  /** The person said it was sent (after Gmail did not confirm it), rather than Gmail saying so. */
  confirmedByPerson?: boolean;
}

/** An earlier send of this job email whose result is not known: the person is asked to look in Gmail. */
export interface Unresolved {
  sendId: string;
  state: "unconfirmed";
  at: string;
  to: string | null;
}

/** The person deleted their email data while a send was unconfirmed: nothing to settle, sending is possible again after `until`. */
export interface SendHold {
  state: "cleared_by_deletion";
  until: string;
}

export interface ReplySendPreview {
  to: string | null;
  /** Who wrote the job email (the address only). */
  from?: string | null;
  subject: string;
  body: string;
  attachmentName: string | null;
  warnings: string[];
  canSend: boolean;
  blocker: Blocker | null;
  blockerMessage: string | null;
  /** Reply-To differs from From: "domain" (another domain) is the stronger case. */
  replyToCheck?: null | "address" | "domain";
  /** Opaque; sent back unchanged with the Send. Null when nothing can be sent. */
  previewToken?: string | null;
  unresolved?: Unresolved | null;
  hold?: SendHold | null;
  /** THIS version of the reply only. */
  replySent: ReplySent | null;
  earlierSends?: ReplySent[];
  draftMayRemain?: boolean;
}

export interface ReplySendResult {
  status: "sent" | "sending";
  to: string;
  subject: string;
  attachmentName: string;
  sentAt: string | null;
  clientKey: string;
  draftMayRemain?: boolean;
}

/** A key is 8 to 64 of A-Za-z0-9_-. One per attempt. */
export function newClientKey(): string {
  const c = globalThis.crypto;
  if (c?.randomUUID) return c.randomUUID().replace(/-/g, "");
  return Array.from({ length: 32 }, () => Math.floor(Math.random() * 36).toString(36)).join("");
}

export const SENT_MAIL_URL = "https://mail.google.com/mail/#sent";

/** "Sent from your Gmail at 3:45 PM". */
export function sentLine(iso: string): string {
  const at = new Date(iso);
  return Number.isNaN(at.getTime()) ? "Sent from your Gmail" : `Sent from your Gmail at ${at.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;
}

/** "about 12 minutes", from the Retry-After seconds. */
export function waitText(seconds: number | undefined): string {
  if (seconds === undefined || !Number.isFinite(seconds) || seconds <= 0) return "a little while";
  if (seconds < 90) return "about a minute";
  const minutes = Math.ceil(seconds / 60);
  if (minutes < 60) return `about ${minutes} minutes`;
  const hours = Math.round(minutes / 60);
  return `about ${hours} ${hours === 1 ? "hour" : "hours"}`;
}

export type SendOutcome =
  | { kind: "failed"; message: string } // Gmail refused: text kept; retry with a NEW key, or leave it as a draft
  | { kind: "unconfirmed" } // may have been sent: check Sent in Gmail, never resend
  | { kind: "limit"; wait: string }
  | { kind: "preview_changed" } // the reply, address or resume changed after the preview: nothing was sent; read the preview again
  | { kind: "key_reused" } // a bug in the page (same key, other text): nothing was sent
  | { kind: "sending_off" }
  | { kind: "held" } // the person deleted their email data while a send was unconfirmed: sending is held for a while; nothing to settle
  | { kind: "in_progress" }
  | { kind: "already_sent" }
  | { kind: "blocked"; blocker: Blocker }
  | { kind: "fix"; message: string } // a field to correct
  | { kind: "other"; message: string; definite?: boolean }; // definite: the server refused (4xx), nothing was sent. Otherwise not answered: the same key may be tried again

/**
 * What is wrong with the reply, for the person to fix: only the subject and the message are theirs. Anything else the server names
 * (the send's own key, its preview) is not something they can change, so it is not shown by name.
 */
export function fixMessage(e: { errors: Record<string, string[]>; message: string }): string {
  const mine = toIssues(Object.fromEntries(Object.entries(e.errors).filter(([k]) => k === "subject" || k === "body")), { subject: "Subject", body: "Message" });
  return mine.length > 0 ? oneLine(mine) : "The reply was not sent. Open the preview again, then press Send.";
}

/** What an error from the send call means for the page. */
export function classifySendError(e: unknown, fallback: string): SendOutcome {
  if (!(e instanceof ApiError)) return { kind: "other", message: fallback };
  switch (e.code) {
    case "send_failed":
      return { kind: "failed", message: e.message };
    case "send_unconfirmed":
      return { kind: "unconfirmed" };
    case "preview_changed":
      return { kind: "preview_changed" };
    case "key_reused":
      return { kind: "key_reused" };
    case "sending_off":
      return { kind: "sending_off" };
    case "send_held":
      return { kind: "held" };
    case "send_limit_reached":
      return { kind: "limit", wait: waitText(e.retryAfter) };
    case "send_in_progress":
      return { kind: "in_progress" };
    case "already_sent":
      return { kind: "already_sent" };
    case "gmail_not_connected":
    case "gmail_reconnect":
      return { kind: "blocked", blocker: "gmail_not_connected" };
    case "gmail_compose_not_granted":
    case "no_tailored_resume":
    case "no_recipient":
      return { kind: "blocked", blocker: e.code };
    case "validation_failed":
      return { kind: "fix", message: fixMessage(e) };
    default:
      return { kind: "other", message: e.message || fallback, definite: e.status >= 400 && e.status < 500 };
  }
}

/** One press of Send: the key, and the text and token it was made with. Frozen: a retry of the same attempt sends exactly this. */
export interface Attempt {
  key: string;
  subject: string;
  body: string;
  token: string;
}

/** The attempt for a press: the open one when there is one (its text, token and key), else a new one from what is on the page now. */
export function attemptFor(open: Attempt | null, now: { subject: string; body: string; token: string }, makeKey: () => string = newClientKey): Attempt {
  return open ?? { key: makeKey(), subject: now.subject, body: now.body, token: now.token };
}

/**
 * Whether an attempt is over after this outcome. Over: Gmail refused, nothing was sent (limit, changed preview, off, a field to fix, a
 * block), or it was sent. Open: Gmail did not confirm, a send is running, or the answer never came: the same attempt (same key and text) is
 * all that may be pressed until it is resolved.
 */
export function attemptEnds(outcome: SendOutcome | "sent"): boolean {
  if (outcome === "sent") return true;
  switch (outcome.kind) {
    case "unconfirmed":
    case "in_progress":
      return false;
    case "other":
      return outcome.definite === true;
    default:
      return true;
  }
}

/**
 * Whether an attempt is over after this outcome of a PRESS. After a try whose result is not known, a repeat that is refused in a way that says
 * nothing about the first try (not found, signed out, over the limit) does not end it: the first try is still unknown. A repeat that gets the
 * real answer of the first try (sent, or the same refusal) or a refusal that is about the repeat itself (a changed preview) ends it as usual.
 */
export function attemptEndsAfter(outcome: SendOutcome | "sent", firstTryUnknown: boolean): boolean {
  if (firstTryUnknown && outcome !== "sent" && (outcome.kind === "limit" || outcome.kind === "other")) return false;
  return attemptEnds(outcome);
}

/** A preview that shows nothing is pending for this reply: an attempt whose answer never came can be dropped (no send is running or unresolved). */
export function previewIsClean(p: ReplySendPreview): boolean {
  return !p.unresolved && !p.hold && !p.replySent && p.blocker !== "send_in_progress" && p.blocker !== "send_unconfirmed" && p.blocker !== "send_held" && p.blocker !== "already_sent";
}

/** What the page shows for the preview: Send is offered only when the server says it can, and never without a recipient or a token. */
export function sendMode(p: ReplySendPreview | null, sent: ReplySent | null): "none" | "sent" | "ready" | "blocked" | "off" {
  if (sent) return "sent";
  if (!p) return "none";
  if (p.unresolved || p.hold) return "blocked";
  if (p.blocker === "sending_off") return "off";
  return p.canSend && p.to && p.previewToken ? "ready" : "blocked";
}

/** The two addresses named in the confirm line when Reply-To is not the sender: null when there is nothing to say. */
export function replyToLine(p: Pick<ReplySendPreview, "to" | "from" | "replyToCheck">): string | null {
  if (!p.replyToCheck || !p.to) return null;
  const who = p.from ? ` ${p.from}, who wrote to you` : " the person who wrote to you";
  return p.replyToCheck === "domain"
    ? `This address, ${p.to}, is on a different domain from${who}. Check it carefully.`
    : `This address, ${p.to}, is not${who}. Check it.`;
}

/** What the confirm line says about gaps still in the text. */
export function gapsLine(gaps: readonly string[]): string | null {
  if (gaps.length === 0) return null;
  return `Still to fill in: ${gaps.map((g) => `[${g}]`).join(", ")}. It will be sent as it is.`;
}

/** The reply was written again or its text changed: the confirm line and any finished attempt are void. */
export const sameReply = (a: { subject: string; body: string; version: string | null }, b: { subject: string; body: string; version: string | null }) =>
  a.subject === b.subject && a.body === b.body && a.version === b.version;

/** What differs between the preview the person looked at and the one that replaced it, in plain words (empty when only the token changed). */
export function changedWhat(before: ReplySendPreview | null, after: ReplySendPreview): string[] {
  if (!before) return [];
  const out: string[] = [];
  if (before.to !== after.to) out.push(`the address is now ${after.to ?? "missing"}`);
  if (before.attachmentName !== after.attachmentName) out.push(`the attached resume is now ${after.attachmentName ?? "missing"}`);
  if (before.subject !== after.subject || before.body !== after.body) out.push("the reply was written again");
  return out;
}

/**
 * What a screen reader is told after a press of Send is answered: the same as the visible text, and "not sent" only when that is definite.
 * `open`: the attempt is still open (the result of the first try is not known). `stillUnknown`: a repeat was refused in a way that says
 * nothing about the first try.
 */
export function outcomeAnnouncement(o: SendOutcome, open: boolean, stillUnknown: boolean): string {
  if (stillUnknown) return "The first try is still not known. That press was refused, which does not say whether it was sent. The text stays locked.";
  switch (o.kind) {
    case "unconfirmed":
      return "Gmail did not confirm the reply. It may have been sent. Check Sent in Gmail.";
    case "held":
      return "Sending is held for a while.";
    case "preview_changed":
      return "Something changed. Nothing was sent.";
    case "failed":
    case "fix":
    case "key_reused":
      return "The reply was not sent.";
    case "limit":
      return "You have reached the limit on sending. The reply was not sent.";
    case "sending_off":
      return "Sending is not switched on here. Nothing was sent.";
    case "in_progress":
      return "This reply is already being sent. Wait a moment, then check again.";
    case "already_sent":
      return "This reply was already sent.";
    case "blocked":
      return "The reply was not sent.";
    case "other":
      return open ? "No answer came. It is not known whether the reply was sent." : "The reply was not sent.";
  }
}
