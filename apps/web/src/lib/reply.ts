import type { SourceEmail } from "./jobs";
/** The person's standing answers for recruiters, kept in their profile. An empty one is left out of replies. */
export interface ReplyDetails {
  workAuthorization: string | null;
  availability: string | null;
  location: string | null;
}

export interface Reply {
  subject: string;
  body: string;
  /** The recruiter's address found in their email, if one was. */
  to: string | null;
  /** Gaps left in square brackets for the person to fill in. */
  toFill: string[];
  warnings: string[];
  method: "ai" | "basic";
  model: string | null;
  createdAt: string;
  /** The resume to attach: the latest one tailored for the job, or the one it is tailored from. */
  resumeId: string | null;
  resumeName: string | null;
}

export interface PositionReply {
  recruiterEmail: string | null;
  reply: Reply | null;
  /** The email the job came from, so the Reply tab needs no pasting; absent for a job that did not come from email. */
  sourceEmail?: SourceEmail | null;
  /** When the person said they sent this reply; null until they do. */
  sentAt?: string | null;
  /** Sent from the app on the person's click; null until then. */
  replySent?: import("./replySend").ReplySent | null;
  /** Sent for earlier versions of the reply, newest first. */
  earlierSends?: import("./replySend").ReplySent[];
}

export const REPLY_LIMITS = { detail: 200, recruiterEmail: 8000, subject: 200, body: 4000 } as const;

/** Gaps still in the text, such as "[your expected rate]", in the order they appear and each once. */
export function gapsIn(text: string): string[] {
  const found = [...text.matchAll(/\[([^[\]\n]{3,80})\]/g)].map((m) => m[1]!.trim());
  return [...new Set(found)];
}

const looksLikeAddress = (to: string) => /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(to.trim());

/** Gmail's compose window with the reply filled in. Nothing is sent: the person reviews and presses Send there. */
export function gmailComposeUrl(to: string, subject: string, body: string): string {
  const q = new URLSearchParams({ view: "cm", fs: "1" });
  if (looksLikeAddress(to)) q.set("to", to.trim());
  q.set("su", subject);
  q.set("body", body);
  return `https://mail.google.com/mail/?${q.toString()}`;
}

/** The same for whatever mail program the computer opens mail links with. */
export function mailtoUrl(to: string, subject: string, body: string): string {
  const address = looksLikeAddress(to) ? encodeURIComponent(to.trim()) : "";
  return `mailto:${address}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/** What the details form sends: trimmed text, with an empty answer as none. */
export const toDetailsBody = (d: { workAuthorization: string; availability: string; location: string }): ReplyDetails => ({
  workAuthorization: d.workAuthorization.trim() || null,
  availability: d.availability.trim() || null,
  location: d.location.trim() || null,
});
