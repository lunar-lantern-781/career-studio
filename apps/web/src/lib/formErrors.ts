/**
 * Turns a server's field errors into lines a person can act on: "Field label: what is wrong and how to fix it".
 * One place, so that no screen shows a message with no field, shows only the first of several, or shows an internal name.
 */

import { ApiError, describeError } from "./api";

export interface FormIssue {
  /** The id of the box this is about, or null when there is no box to go to. */
  id: string | null;
  label: string;
  message: string;
  /** Opens the tab or section that holds the box, when it is not on screen. */
  reveal?: () => void;
}

/** A label per field key. `null` marks a key the person cannot fix (it is never shown). */
export type FieldLabels = Record<string, string | null> | ((key: string) => string | null | undefined);

/** Names the server uses for things the person never sees. */
const INTERNAL = /^(clientKey|previewToken|sendId|idempotencyKey|if-?match|etag|traceId|id|revisionId)$/i;

/** What is said when the only problems are ones the person cannot fix. */
export const NOTHING_TO_FIX = "Career Studio could not save that just now. Try again in a minute. If it keeps happening, copy what you typed, then reload the page.";

/** The text for a field the server gave no wording for. */
export const CHECK_THIS = "Check this and try again.";

/** Words for fields that several screens share, used when a screen gives none of its own. */
const COMMON: Record<string, string> = {
  subject: "Subject",
  body: "Message",
  topic: "Topic",
  description: "Job description",
  password: "Password",
  currentPassword: "Current password",
  newPassword: "New password",
  email: "Email address",
  file: "File",
  title: "Job title",
  clientName: "Company",
  name: "Name",
  question: "Question",
  query: "Search words",
};

const lastPart = (key: string) => key.replace(/\[\d+\]/g, "").split(".").filter(Boolean).pop() ?? key;

/** "clientName" is "Client name": a last resort, for a key nobody wrote a label for. */
export function humanize(key: string): string {
  const spaced = lastPart(key).replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").trim().toLowerCase();
  return spaced ? spaced[0]!.toUpperCase() + spaced.slice(1) : "This field";
}

/** One line per field with a message. Keys that are internal are dropped; a field with no wording says what to do. */
export function toIssues(
  errors: Record<string, string[]>,
  labels: FieldLabels = {},
  ids: (key: string) => string | null = () => null,
  reveal?: (key: string) => (() => void) | undefined,
): FormIssue[] {
  const out: FormIssue[] = [];
  for (const [key, messages] of Object.entries(errors)) {
    const given = typeof labels === "function" ? labels(key) : labels[key];
    if (given === null || (given === undefined && INTERNAL.test(lastPart(key)))) continue;
    const message = messages.map((m) => m.trim()).filter(Boolean).join(" ") || CHECK_THIS;
    out.push({ id: ids(key), label: given ?? COMMON[lastPart(key)] ?? humanize(key), message, reveal: reveal?.(key) });
  }
  return out;
}

export const issueText = (i: FormIssue): string => `${i.label}: ${i.message}`;

/** "This job is not saved yet. 2 things to fix:" */
export function fixTitle(whatIsNotSaved: string, count: number): string {
  return `${whatIsNotSaved} ${count === 1 ? "1 thing to fix:" : `${count} things to fix:`}`;
}

/** One line for a place that has room for one: the first problem, and how many more. */
export function oneLine(issues: FormIssue[], fallback = NOTHING_TO_FIX): string {
  const first = issues[0];
  if (!first) return fallback;
  const more = issues.length - 1;
  return more > 0 ? `${issueText(first)} And ${more} more to fix.` : issueText(first);
}

/**
 * The message of an error that a form shows as one line: the first field error with its label, else the error's own words.
 * `e` is any thrown value; only an error with field errors is described field by field.
 */
export function describeFields(e: { message: string; errors?: Record<string, string[]> }, labels: FieldLabels = {}): string {
  const issues = toIssues(e.errors ?? {}, labels);
  if (issues.length > 0) return oneLine(issues);
  return Object.keys(e.errors ?? {}).length > 0 ? NOTHING_TO_FIX : e.message;
}

/** "experience[1].employer" is "Experience 2, employer": the item the server refused, in the words of the list the person ticked. */
export const importLabel = (key: string): string | undefined => {
  const m = /^(\w+)\[(\d+)\](?:\.(\w+))?/.exec(key);
  if (!m) return undefined;
  const group = m[1] === "certifications" ? "Certification" : m[1]![0]!.toUpperCase() + m[1]!.slice(1);
  const field = m[3] ? `, ${m[3].replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase()}` : "";
  return `${group} ${Number(m[2]) + 1}${field}`;
};

/** The line a screen shows for any thrown value: field errors named one by one, anything else in its own words. */
export function problemOf(e: unknown, labels: FieldLabels = {}): string {
  if (e instanceof ApiError && e.status === 422) return describeFields(e, labels);
  return describeError(e);
}

/** Moves focus to a box, opening the tab or closed section that holds it first. */
export function focusField(id: string | null, reveal?: () => void): void {
  reveal?.();
  if (!id || typeof document === "undefined") return;
  const go = () => {
    const el = document.getElementById(id);
    if (!el) return;
    for (let d = el.closest("details"); d; d = d.parentElement?.closest("details") ?? null) d.open = true;
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: "center" });
  };
  go();
  // The tab or section may need a moment to draw.
  window.setTimeout(go, 40);
}
