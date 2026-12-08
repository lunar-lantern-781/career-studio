import type { ResumeSummary } from "./types";

/** What a resume has to do with a job, as the server reports it. */
export interface ResumeLink {
  resumeId: string;
  positionId: string;
  title: string;
  clientName: string | null;
  /** `tailored`: created by tailoring for the job. `source`: uploaded to be tailored from, for that job only. */
  kind: "tailored" | "source";
  at: string;
}

export interface ResumeLinks {
  baseResumeId: string | null;
  links: ResumeLink[];
}

export interface JobResume {
  resume: ResumeSummary;
  kind: ResumeLink["kind"];
  /** 1 for the first resume tailored for the job, 2 for the next; null when the job has only one, or for an uploaded one. */
  version: number | null;
  at: string;
}

export interface JobGroup {
  positionId: string;
  title: string;
  clientName: string | null;
  resumes: JobResume[];
}

export interface Library {
  base: ResumeSummary | null;
  jobs: JobGroup[];
  others: ResumeSummary[];
}

/**
 * Arranges resumes the way they are looked for: the base resume on its own, then each job with the resumes made
 * for it (newest first, numbered when there are several), then everything else in the order it was given.
 * A link to a resume that is not in the list (archived, or on another page) is ignored.
 */
export function arrangeLibrary(resumes: readonly ResumeSummary[], links: ResumeLinks): Library {
  const byId = new Map(resumes.map((r) => [r.id, r]));
  const used = new Set<string>();
  const base = links.baseResumeId ? (byId.get(links.baseResumeId) ?? null) : null;
  if (base) used.add(base.id);

  const groups = new Map<string, JobGroup>();
  for (const link of links.links) {
    const resume = byId.get(link.resumeId);
    if (!resume || used.has(resume.id)) continue;
    used.add(resume.id);
    let group = groups.get(link.positionId);
    if (!group) groups.set(link.positionId, (group = { positionId: link.positionId, title: link.title, clientName: link.clientName, resumes: [] }));
    group.resumes.push({ resume, kind: link.kind, version: null, at: link.at });
  }

  const time = (iso: string) => new Date(iso).getTime() || 0;
  const jobs = [...groups.values()];
  for (const g of jobs) {
    g.resumes.sort((a, b) => time(b.at) - time(a.at));
    const tailored = g.resumes.filter((r) => r.kind === "tailored");
    if (tailored.length > 1) tailored.forEach((r, i) => (r.version = tailored.length - i));
  }
  jobs.sort((a, b) => time(b.resumes[0]!.at) - time(a.resumes[0]!.at));

  return { base, jobs, others: resumes.filter((r) => !used.has(r.id)) };
}

/** A short label for a resume in a flat list (search results, sorted by name): what it is, if it is anything special. */
export function resumeRole(resumeId: string, links: ResumeLinks): string | null {
  if (links.baseResumeId === resumeId) return "Base resume";
  const link = links.links.find((l) => l.resumeId === resumeId);
  if (!link) return null;
  const job = link.clientName ? `${link.title} · ${link.clientName}` : link.title;
  return link.kind === "tailored" ? `Tailored for ${job}` : `Uploaded for ${job}`;
}

/** "Dec 1, 3:42 PM": the day and the time, for telling apart resumes made on the same day. */
export function dayAndTime(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: date.getFullYear() === now.getFullYear() ? undefined : "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}
