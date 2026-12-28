import type { PipelineStage, SourceEmail, Tailoring } from "./jobs";

/**
 * The parts of a job's page (Sprint 04, story 2): five tabs, the same for every job, and on a wide screen a side column beside them.
 * Job (the posting and how it matches), Resume (set-up folded, the proposed changes, the tailored resume), Reply (a Note for a job that did
 * not come from an email), People, Prep. Which one opens first follows where the job stands.
 */
export const TAB_IDS = ["job", "resume", "reply", "people", "prep"] as const;
/** "similar" is a sixth part on a phone only (Sprint 05, story 4): the list of jobs like this one. On a wide screen it is a card in the side column. */
export type TabId = (typeof TAB_IDS)[number] | "similar";

/** What the tab for a job is called; the reply of a job that did not come from an email is a note. */
export const tabLabel = (id: TabId, fromEmail: boolean): string => (id === "job" ? "Job" : id === "resume" ? "Resume" : id === "reply" ? (fromEmail ? "Reply" : "Note") : id === "people" ? "People" : id === "similar" ? "Similar" : "Prep");

/** The tab a page address names (`/jobs/{id}#reply`). Older names still work: Tailor is Resume, Recruiters is People, Interview prep is Prep. */
export function partFromHash(hash: string): TabId | null {
  switch (hash.replace(/^#/, "")) {
    case "job":
    case "match":
    case "description":
    case "overview":
      return "job";
    case "resume":
    case "tailor":
      return "resume";
    case "reply":
    case "note":
    case "email":
      return "reply";
    case "people":
    case "recruiters":
      return "people";
    case "prep":
    case "prepare":
      return "prep";
    case "similar":
      return "similar";
    default:
      return null;
  }
}

/** Which tab opens first for a job, from where it stands (N§3). */
export function defaultTab(pipeline: PipelineStage, fromEmail: boolean, proposalWaiting: boolean): TabId {
  if (proposalWaiting && (pipeline === "saved" || pipeline === "tailored")) return "resume";
  switch (pipeline) {
    case "saved":
      return fromEmail ? "reply" : "job";
    case "tailored":
      return fromEmail ? "reply" : "resume";
    case "applied":
      return "people";
    case "interviewing":
      return "prep";
    case "offer":
      return "reply";
    default:
      return "job";
  }
}

/** The stage as the track shows it: a saved job with a tailored resume is "tailored" (nothing is stored for that). */
export function pipelineOf(stage: string, tailoredResume: boolean): PipelineStage {
  if (stage === "saved") return tailoredResume ? "tailored" : "saved";
  return stage === "applied" || stage === "interviewing" || stage === "offer" || stage === "closed" ? stage : "saved";
}

export interface CardAction {
  /** What the page does for it; a link has `href`. */
  id: "tailor" | "review" | "write-reply" | "prepare-email" | "apply" | "draft" | "prep" | "practise" | "follow-up" | "download" | "applied-elsewhere" | "reopen";
  label: string;
  href?: string;
  /** Opens another site in a new tab. */
  external?: boolean;
}
export interface NextCard {
  /** One line on why this is next. */
  why: string;
  /** The only filled button of the page; none for a closed job. */
  primary: CardAction | null;
  quiet: CardAction[];
}

/** Days after applying when a follow-up is due. */
export const FOLLOW_UP_DAYS = 7;

/**
 * The next-step card: one filled button for each stage and nothing else filled on the page. Everything outward is a link to their site or a
 * Gmail draft; nothing is sent and nothing is applied for the person.
 */
export function nextCard(i: {
  pipeline: PipelineStage;
  fromEmail: boolean;
  /** undefined while it is still being loaded. */
  hasReply: boolean | undefined;
  hasDraft: boolean;
  applyUrl: string | null;
  /** Where the posting is, in words ("northwind.example", "LinkedIn"). */
  site: string | null;
  proposalWaiting: boolean;
  tailoredResumeId: string | null;
  hasPrep: boolean | undefined;
  /** When the person said they applied. */
  appliedAt: string | null;
  /** The reply of an email job: sending is on (Send is on the Reply tab), off (it is sent from Gmail), or it was sent from here. */
  send?: "on" | "off" | "sent" | "unknown" | null;
  now: Date;
}): NextCard {
  const download: CardAction[] = i.tailoredResumeId ? [{ id: "download", label: "Download resume", href: `/api/v1/resumes/${i.tailoredResumeId}/download?format=docx` }] : [];
  const prep: CardAction = i.hasPrep ? { id: "practise", label: "Open your interview prep" } : { id: "prep", label: "Start interview prep" };
  switch (i.pipeline) {
    case "closed":
      return { why: "You are not going ahead with this job.", primary: null, quiet: [{ id: "reopen", label: "Undo" }] };
    case "offer":
      return { why: "You have an offer. Write your answer: it is a draft for you to send.", primary: { id: "write-reply", label: "Write a reply" }, quiet: download };
    case "interviewing":
      return { why: i.hasPrep ? "Go over what they are likely to ask." : "Prepare for what they are likely to ask.", primary: i.hasPrep ? { id: "practise", label: "Practise the next question" } : { id: "prep", label: "Start interview prep" }, quiet: download };
    case "applied": {
      const since = i.appliedAt ? new Date(i.appliedAt).getTime() : NaN;
      const due = !Number.isNaN(since) && i.now.getTime() - since >= FOLLOW_UP_DAYS * 86_400_000;
      return due
        ? { why: `It is ${FOLLOW_UP_DAYS} days or more since this was marked as applied: a short follow-up is the usual next step.`, primary: { id: "follow-up", label: "Write a follow-up" }, quiet: [prep, ...download] }
        : { why: i.send === "sent" ? "Reply sent from your Gmail. Use the wait to get ready for the interview." : "You said you applied. Use the wait to get ready for the interview.", primary: prep, quiet: download };
    }
    case "tailored": {
      const applied: CardAction = { id: "applied-elsewhere", label: "I applied another way" };
      if (i.fromEmail && i.send === "sent") return { why: "Reply sent from your Gmail. Use the wait to get ready for the interview.", primary: prep, quiet: download };
      // A send whose outcome is not known (unconfirmed or held): no draft to open and nothing to send, or a second email may go.
      if (i.fromEmail && i.send === "unknown") return { why: "We do not know if your reply was sent. Check Sent in Gmail.", primary: null, quiet: download };
      if (i.fromEmail && i.hasDraft)
        return { why: i.send === "on" ? "Your reply is ready, with your resume. Send it from the Reply tab, or open the draft in Gmail." : "Your reply is ready as a draft in your Gmail, with your resume. You send it from Gmail.", primary: { id: "draft", label: "Open the draft in Gmail", href: GMAIL_DRAFTS_URL, external: true }, quiet: [...download, applied] };
      if (i.applyUrl)
        return { why: `Your resume for this job is ready. Their form opens in a new tab on ${i.site ?? "their site"}; nothing is applied for you.`, primary: { id: "apply", label: `Apply on ${i.site ?? "their site"}`, href: i.applyUrl, external: true }, quiet: [...download, applied] };
      return { why: "Your resume for this job is ready. Apply where the job was posted; nothing is applied for you.", primary: prep, quiet: [...download, applied] };
    }
    default: {
      if (i.fromEmail && i.hasReply === false) return { why: "The recruiter's email is here. One step tailors your resume and drafts the reply; nothing is sent until you press Send.", primary: { id: "prepare-email", label: "Tailor & draft reply" }, quiet: [] };
      if (i.proposalWaiting) return { why: "Changes are proposed. Each is shown before anything is made.", primary: { id: "review", label: "Review changes" }, quiet: [] };
      return { why: "You choose each change before anything is made. Nothing is sent or applied.", primary: { id: "tailor", label: "Tailor my resume" }, quiet: [] };
    }
  }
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

/** Where Gmail keeps drafts. The app leaves a draft there; it sends only a reply the person previews and presses Send on. */
export const GMAIL_DRAFTS_URL = "https://mail.google.com/mail/u/0/#drafts";
