// Job requirements found in email (ADR 0039). Pure helpers; mirrors docs/contracts/api-v1.md.
import { relativeDay } from "./format";

export interface MailStatus {
  /** The private address to forward job emails to; null when this copy cannot receive mail. */
  forwardAddress: string | null;
  /** What Gmail sent to confirm the forwarding address, if it has. */
  forwardConfirm: { code: string | null; link: string | null; at: string } | null;
  gmail: { available: boolean; connected: boolean; address: string | null; checkedAt: string | null; problem: string | null; /** A reply can be left in the mailbox as a draft. */ canDraft?: boolean; /** A check also reads Gmail's Promotions tab. Off by default. */ includePromotions?: boolean };
  /** Whether replies are prepared without being asked, and for how many top strengths named. */
  auto?: { on: boolean; minTopStrengths: number };
  digest: { on: boolean; hour: number; timeZone: string };
  /** This copy can send email, so a morning email is possible. */
  canEmail: boolean;
  newCount: number;
  /** Emails are read by the AI; otherwise by the built-in rules. */
  readByAi: boolean;
}

export interface JobLead {
  id: string;
  source: "forward" | "gmail";
  fromName: string;
  fromAddress: string;
  subject: string;
  receivedAt: string;
  title: string;
  company: string | null;
  location: string | null;
  terms: string | null;
  status: "new" | "added" | "dismissed";
  positionId: string | null;
  method: "ai" | "rules";
  matchedSkills: string[];
  /** The email's text; only when one requirement is asked for. */
  description?: string | null;
  /** How many of the person's top strengths it names. */
  topStrengthsNamed?: number;
  /** When a reply was prepared for it. */
  preparedAt?: string | null;
  /** That reply is a draft in the person's Gmail, waiting for them to send it. */
  hasDraft?: boolean;
  /** What to look at before sending. */
  prepNotes?: string[];
}

/** Where a person's drafts are in Gmail. Fixed: nothing from an email goes into this address. */
export const GMAIL_DRAFTS_URL = "https://mail.google.com/mail/#drafts";

/** "Preparing a reply 2 of 3…" */
export const preparingLabel = (done: number, total: number): string => (total <= 1 ? "Preparing a reply…" : `Preparing a reply ${Math.min(done + 1, total)} of ${total}…`);

/** "8:00 AM" for hour 8. */
export function hourLabel(hour: number): string {
  const h = ((hour % 24) + 24) % 24;
  return `${h % 12 === 0 ? 12 : h % 12}:00 ${h < 12 ? "AM" : "PM"}`;
}

/** What to say when Google sends the person back, by the word in the address. Null for anything else. */
export function gmailReturnMessage(word: string | null): { kind: "success" | "warning"; text: string } | null {
  switch (word) {
    case "connected":
      return { kind: "success", text: "Gmail is connected. Press \"Check my email now\" to look for job requirements." };
    case "declined":
      return { kind: "warning", text: "Gmail was not connected: access was not allowed on Google's page." };
    case "expired":
      return { kind: "warning", text: "Gmail was not connected: the request took too long or was not started here. Try again." };
    case "failed":
      return { kind: "warning", text: "Gmail was not connected: Google did not complete it. Try again in a moment." };
    default:
      return null;
  }
}

/** Only a link to Google's own mail site is ever offered to be opened. */
export function isGoogleMailLink(link: string | null | undefined): link is string {
  if (!link) return false;
  try {
    const url = new URL(link);
    return url.protocol === "https:" && (url.hostname === "mail.google.com" || url.hostname === "mail-settings.google.com");
  } catch {
    return false;
  }
}

/** Only Google's own sign-in site is ever navigated to for connecting Gmail. */
export function isGoogleConsentUrl(link: string | null | undefined): link is string {
  if (!link) return false;
  try {
    const url = new URL(link);
    return url.protocol === "https:" && url.hostname === "accounts.google.com";
  } catch {
    return false;
  }
}

/** The person's own time zone as the browser knows it, or UTC. */
export function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

/** "Contoso Bank · Austin, TX" from whichever of the two are known. */
export const leadPlace = (lead: Pick<JobLead, "company" | "location">): string => [lead.company, lead.location].filter((v) => v && v.trim().length > 0).join(" · ");

/** Who sent it: their name when there is one, otherwise their address. */
export const leadSender = (lead: Pick<JobLead, "fromName" | "fromAddress">): string => lead.fromName.trim() || lead.fromAddress;

/** "just now", "12 min ago", "2 h ago", then the day ("yesterday", "3 days ago"): how long since the last check. */
export function checkedAgo(iso: string, now: Date = new Date()): string {
  const minutes = Math.floor((now.getTime() - new Date(iso).getTime()) / 60_000);
  if (Number.isNaN(minutes)) return "";
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} h ago`;
  return relativeDay(iso, now);
}
