import { api } from "./api";
import { relativeDay } from "./format";
import { stageOf, type PositionSummary } from "./jobs";
import type { Reminder } from "./network";
import { useEffect, useState } from "react";

/** One thing waiting for the person. Only things the app really knows: an interview-stage job, a reminder that is due, a saved job with no tailored resume. */
export type Need = { key: string; title: string; href: string; badge: string; detail: string; tag?: { text: string; tone: "mint" | "butter" }; action: string; tone: "peach" | "butter" | "mint" | "sky" };

const endOfToday = () => {
  const d = new Date();
  d.setHours(23, 59, 59, 999);
  return d;
};

/** The end of the person's own day: what Today asks the server to count "due today" against. */
export const endOfDay = endOfToday;

/** `emailJobs`: the ids of the jobs made from an email (a lead that was added), to find the ones whose reply is still to be written. */
export function needsFrom(jobs: PositionSummary[], reminders: Reminder[], emailJobs: ReadonlySet<string> = new Set()): Need[] {
  const out: Need[] = [];
  // Soonest first: what is nearest an employer (interviews), then what is dated (reminders), then saved jobs waiting for a resume.
  for (const p of jobs.filter((j) => stageOf(j) === "interviewing")) {
    out.push({
      key: `i-${p.id}`,
      title: `Interviewing: ${p.title}${p.clientName ? `, ${p.clientName}` : ""}`,
      href: `/jobs/${p.id}#prepare`,
      badge: p.clientName ?? p.title,
      detail: "At the interview stage.",
      tag: p.hasPrep ? { text: "Prep ready", tone: "mint" } : { text: "Prep not started", tone: "butter" },
      action: p.hasPrep ? "Open your prep" : "Prepare for it",
      tone: "peach",
    });
  }
  const limit = endOfToday().getTime();
  for (const r of reminders.filter((x) => !x.doneAt && new Date(x.dueAt).getTime() <= limit).sort((a, b) => a.dueAt.localeCompare(b.dueAt))) {
    const overdue = new Date(r.dueAt).getTime() < new Date().setHours(0, 0, 0, 0);
    out.push({
      key: `r-${r.id}`,
      title: `Follow up with ${r.contactName}`,
      href: `/me/people#contact=${r.contactId}`,
      badge: r.contactName,
      detail: r.note || "A reminder you set.",
      tag: { text: overdue ? `Due ${relativeDay(r.dueAt)}` : "Due today", tone: "butter" },
      action: "Write the follow-up",
      tone: "butter",
    });
  }
  // A job made from an email, with its resume made, whose reply has not been written (the same definition the server counts).
  for (const p of jobs.filter((j) => emailJobs.has(j.id) && !j.hasReply && (j.tailoredCount ?? 0) > 0 && (stageOf(j) === "saved" || stageOf(j) === "applied"))) {
    out.push({
      key: `p-${p.id}`,
      title: `Reply to the recruiter: ${p.title}${p.clientName ? `, ${p.clientName}` : ""}`,
      href: `/jobs/${p.id}#reply`,
      badge: p.clientName ?? p.title,
      detail: "Your resume is made; the reply is not written yet.",
      action: "Write the reply",
      tone: "sky",
    });
  }
  for (const p of jobs.filter((j) => stageOf(j) === "saved" && (j.tailoredCount ?? 0) === 0)) {
    out.push({
      key: `t-${p.id}`,
      title: `${p.title}${p.clientName ? `, ${p.clientName}` : ""}`,
      href: `/jobs/${p.id}#tailor`,
      badge: p.clientName ?? p.title,
      detail: `Saved ${relativeDay(p.createdAt)}, no tailored resume yet.`,
      action: "Tailor my resume",
      tone: "butter",
    });
  }
  return out;
}


// ---- The count on the Today place of the bar: how many things need the person (not the new jobs) ----
let cached: { at: number; count: number } | null = null;
const listeners = new Set<() => void>();

/** Today's page tells the bar its own count, so the two always agree. */
export function reportNeedsCount(count: number) {
  cached = { at: Date.now(), count };
  listeners.forEach((l) => l());
}

/** Something changed that the count depends on (a stage, a tailored resume, a reply, a dismissed listing): forget it, so the bar asks again at once. */
export function invalidateNeeds() {
  cached = null;
  listeners.forEach((l) => l());
}

/** How many things need the person, for the bar: asked for at most once a minute, and told by Today as soon as it knows. */
export function useNeedsCount(enabled: boolean): number | null {
  const [count, setCount] = useState<number | null>(cached ? cached.count : null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const listener = () => {
      setCount(cached ? cached.count : null);
      setTick((n) => n + 1);
    };
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);
  useEffect(() => {
    if (!enabled) return;
    if (cached && Date.now() - cached.at < 60_000) return setCount(cached.count);
    const controller = new AbortController();
    // The server's own count, so the bar and the page agree (Today reports the same number).
    api
      .today(endOfToday(), controller.signal)
      .then((t) => reportNeedsCount(t.data.needsYou.total))
      .catch(() => undefined); // no count is better than a wrong one
    return () => controller.abort();
  }, [enabled, tick]);
  return enabled ? count : null;
}
