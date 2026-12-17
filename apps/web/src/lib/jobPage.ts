import type { SourceEmail, Stage, Tailoring } from "./jobs";

/**
 * The parts of a job's page (Sprint 03, story 3). Four blocks hold the work on the job: the resume, the reply, the people and the
 * interview preparation. The deep views (Match, the full Tailor review, the preparation itself, the job description, the email)
 * are tabs. A wide screen shows the blocks side by side under one "Overview" tab; a phone shows each block as a tab of its own.
 */
export const BLOCK_IDS = ["resume", "reply", "people"] as const;
export type BlockId = (typeof BLOCK_IDS)[number];
export type DeepId = "match" | "tailor" | "prepare" | "description" | "email";
export type PartId = BlockId | DeepId;

export const isBlock = (id: string): id is BlockId => (BLOCK_IDS as readonly string[]).includes(id);

/** The tab a page address names (`/jobs/{id}#reply`). Older names still work: Recruiters is now People. */
export function partFromHash(hash: string): PartId | null {
  const name = hash.replace(/^#/, "");
  if (name === "recruiters") return "people";
  if (name === "overview") return "resume";
  return ["resume", "reply", "people", "match", "tailor", "prepare", "description", "email"].includes(name) ? (name as PartId) : null;
}

/** What the person is most likely to do next on this job; the one filled button on the page. `reply` is drawn inside the Reply block. */
export type JobAction = "tailor" | "review" | "apply" | "prep" | "reply" | "none";

export function nextAction(i: {
  stage: Stage;
  /** undefined while it is still being loaded. */
  tailoring: Tailoring | null | undefined;
  hasApplyLink: boolean;
  fromEmail: boolean;
  /** undefined while it is still being loaded. */
  hasReply: boolean | undefined;
  hasPrep: boolean | undefined;
}): JobAction {
  if (i.tailoring === undefined) return "none";
  if (i.fromEmail && i.hasReply === false) return "reply";
  if (i.stage === "closed" || i.stage === "offer") return "none";
  if (i.tailoring?.status !== "applied") return i.tailoring?.status === "proposed" && i.tailoring.changes.length > 0 ? "review" : "tailor";
  if (i.stage === "saved" && i.hasApplyLink) return "apply";
  return i.hasPrep === false ? "prep" : "none";
}

/** "2 of 3 changes used": how many of the proposed changes went into the tailored resume. */
export function changesUsed(t: Tailoring): { used: number; total: number } {
  return { used: t.changes.filter((c) => c.decision === "accepted").length, total: t.changes.length };
}

/** The line under the title of a job that came from an email: "Came from email (Dana Lee, today)". */
export function cameFromEmail(email: Pick<SourceEmail, "fromName" | "fromAddress">, when: string): string {
  const who = email.fromName.trim() || email.fromAddress;
  return `Came from email (${[who, when].filter(Boolean).join(", ")})`;
}

/** What the reply is written from for a job that came from an email: the sender, the subject and the text, as the paste box would hold them. */
export function sourceEmailText(e: SourceEmail): string {
  const from = e.fromName.trim() ? `${e.fromName.trim()} <${e.replyTo || e.fromAddress}>` : e.replyTo || e.fromAddress;
  return `From: ${from}\nSubject: ${e.subject}\n\n${e.body.trim()}`;
}

/** Where Gmail keeps drafts. The app only ever leaves a draft there; it never sends. */
export const GMAIL_DRAFTS_URL = "https://mail.google.com/mail/u/0/#drafts";
