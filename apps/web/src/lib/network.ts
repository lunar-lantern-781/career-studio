/** Recruiters and networking (ADR 0051): the shapes the server answers with, and the words for them. */

export type ContactKind = "job_contact" | "company_recruiter" | "hiring_manager" | "agency";
export type OutreachKind = "connection" | "message" | "referral" | "follow_up";

export const CONTACT_KINDS: { id: ContactKind; label: string }[] = [
  { id: "job_contact", label: "Named on the job" },
  { id: "company_recruiter", label: "Recruiter at the company" },
  { id: "hiring_manager", label: "Hiring manager" },
  { id: "agency", label: "Staffing agency recruiter" },
];
export const kindLabel = (kind: string) => CONTACT_KINDS.find((k) => k.id === kind)?.label ?? kind;

export const CONTACT_STAGES = ["saved", "contacted", "replied", "meeting", "closed"] as const;
export type ContactStage = (typeof CONTACT_STAGES)[number];
export const STAGE_WORDS: Record<ContactStage, string> = { saved: "Saved", contacted: "Contacted", replied: "Replied", meeting: "Meeting", closed: "Closed" };

export const OUTREACH: { id: OutreachKind; label: string; hint: string }[] = [
  { id: "connection", label: "LinkedIn connection note", hint: "Up to 300 characters, to send with a connection request." },
  { id: "message", label: "Message to the recruiter", hint: "A first message about the job, on LinkedIn or by email." },
  { id: "referral", label: "Referral request", hint: "Asking someone who works there to refer you." },
  { id: "follow_up", label: "Follow-up email", hint: "After applying, or when a message went unanswered." },
];
export const outreachLabel = (kind: string) => OUTREACH.find((o) => o.id === kind)?.label ?? kind;

export const SOURCE_WORDS: Record<string, string> = { posting: "the job posting", email: "an email you received", manual: "added by you" };

export interface PublishedContact {
  id: string;
  name: string | null;
  title: string | null;
  company: string;
  kind: ContactKind;
  email: string | null;
  phone: string | null;
  profileUrl: string | null;
  location: string | null;
  industry: string | null;
  specialization: string | null;
  source: string;
  sourceUrl: string;
  firstSeenAt: string;
  lastVerifiedAt: string;
  openJobs: number;
  savedId: string | null;
}

export interface EmailContact {
  leadId: string;
  name: string;
  email: string;
  company: string | null;
  jobTitle: string;
  receivedAt: string;
  positionId: string | null;
  savedId: string | null;
}

export interface SearchLink {
  label: string;
  url: string;
}

export interface Reminder {
  id: string;
  contactId: string;
  contactName: string;
  dueAt: string;
  note: string;
  doneAt: string | null;
}

export interface SavedContact {
  id: string;
  name: string;
  title: string | null;
  company: string | null;
  kind: ContactKind;
  email: string | null;
  phone: string | null;
  profileUrl: string | null;
  location: string | null;
  specialization: string | null;
  source: string;
  sourceUrl: string | null;
  notes: string | null;
  stage: ContactStage;
  createdAt: string;
  updatedAt: string;
  lastContactedAt: string | null;
  jobs: { id: string; title: string; clientName: string | null; stage: string }[];
  nextReminder: Reminder | null;
  messages: number;
  linkedInSearch: string;
}

export interface Outreach {
  id: string;
  contactId: string;
  contactName: string;
  positionId: string | null;
  positionTitle: string | null;
  kind: OutreachKind;
  subject: string | null;
  body: string;
  method: string;
  model: string | null;
  warnings: string[];
  toFill: string[];
  createdAt: string;
  sentAt: string | null;
  responseAt: string | null;
  responseNote: string | null;
  inGmail: boolean;
  to: string | null;
}

export interface JobRecruiters {
  confirmed: PublishedContact[];
  fromEmail: EmailContact[];
  atCompany: PublishedContact[];
  saved: SavedContact[];
  search: SearchLink[];
  company: string | null;
}

export interface NetworkSearch {
  contacts: PublishedContact[];
  total: number;
  fromEmail: EmailContact[];
  search: SearchLink[];
  industries: string[];
}

export interface NetworkOverview {
  contacts: number;
  remindersDue: number;
  messagesThisMonth: number;
  aiMessagesLeft: number;
  /** AI-written messages an account may have in a month. */
  aiMessagesLimit?: number;
  aiEnabled: boolean;
}

export interface ContactForm {
  name: string;
  title: string;
  company: string;
  kind: ContactKind;
  email: string;
  phone: string;
  profileUrl: string;
  location: string;
  specialization: string;
  notes: string;
}

export const EMPTY_CONTACT: ContactForm = { name: "", title: "", company: "", kind: "company_recruiter", email: "", phone: "", profileUrl: "", location: "", specialization: "", notes: "" };

/** What the person typed, checked as the server checks it (it has the final say). */
export function contactProblems(form: Pick<ContactForm, "name" | "email" | "profileUrl">): Partial<Record<"name" | "email" | "profileUrl", string>> {
  const problems: Partial<Record<"name" | "email" | "profileUrl", string>> = {};
  if (!form.name.trim()) problems.name = "Give the person's name.";
  if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(form.email.trim())) problems.email = "Enter an email address like name@example.com.";
  if (form.profileUrl.trim() && !/^https:\/\/[^\s]+$/i.test(form.profileUrl.trim())) problems.profileUrl = "Enter the profile's full address, starting with https://.";
  return problems;
}

/** The name to show for a published contact: a team mailbox has none of its own. */
export const contactName = (c: Pick<PublishedContact, "name" | "email" | "kind" | "company">) =>
  c.name ?? (c.kind === "company_recruiter" ? `${c.company} recruiting team` : c.email ?? c.company);

/** When a reminder is due, either way from today: "today", "tomorrow", "in 3 days", "2 days ago", or the date. */
export function dueLabel(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOf(date) - startOf(now)) / 86_400_000);
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  if (days === -1) return "yesterday";
  if (days > 1 && days < 14) return `in ${days} days`;
  if (days < -1 && days > -14) return `${-days} days ago`;
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: date.getFullYear() === now.getFullYear() ? undefined : "numeric" });
}
