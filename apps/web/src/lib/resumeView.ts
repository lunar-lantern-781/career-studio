// Read-only presentation helpers for resume content (no React).
import { displayMonth } from "./format";
import type { Entry, ResumeContent, Section } from "./types";

export interface ResumeStats {
  positions: number;
  bullets: number;
}

/** How much work history a resume holds: positions, and bullet points under them. */
export function resumeStats(content: ResumeContent): ResumeStats {
  const jobs = content.sections.filter((s) => s.type === "experience").flatMap((s) => s.entries);
  return { positions: jobs.length, bullets: jobs.reduce((n, e) => n + e.bullets.length, 0) };
}

export const statsLabel = (s: ResumeStats) =>
  `${s.positions} ${s.positions === 1 ? "position" : "positions"}, ${s.bullets} bullet ${s.bullets === 1 ? "point" : "points"}`;

/** "Mar 2022 – Present", "Jun 2016 – Feb 2022", "Until Feb 2022", or "" when nothing is known. */
export function dateRange(fields: Record<string, string>): string {
  const start = displayMonth(fields.start ?? "");
  const end = fields.current === "true" ? "Present" : displayMonth(fields.end ?? "");
  if (start && end) return `${start} – ${end}`;
  if (start) return `From ${start}`;
  if (end) return end === "Present" ? "Present" : `Until ${end}`;
  return "";
}

const join = (parts: (string | undefined)[], separator: string) => parts.filter((p) => p && p.trim()).join(separator);

/** The heading and the smaller line under it for one entry, by section type. */
export function entryHeading(section: Pick<Section, "type">, entry: Entry): { title: string; detail: string } {
  const f = entry.fields;
  switch (section.type) {
    case "experience":
      return {
        title: join([f.title, f.employer], " · "),
        detail: join([f.client ? `Client: ${f.client}` : "", f.location, dateRange(f)], " · "),
      };
    case "education":
      return {
        title: join([join([f.degree, f.field], ", "), f.institution], " · "),
        detail: join([displayMonth(f.graduation ?? ""), f.honors], " · "),
      };
    case "certifications":
      return { title: f.name ?? "", detail: join([f.issuer, displayMonth(f.earned ?? "")], " · ") };
    case "projects":
      return { title: f.name ?? "", detail: join([f.technologies, dateRange(f)], " · ") };
    case "skills":
      return { title: f.name ?? "", detail: "" };
    default:
      return { title: "", detail: "" };
  }
}

/** Sections worth showing: visible ones that contain something. */
export const shownSections = (content: ResumeContent) =>
  content.sections.filter((s) => s.visible && s.entries.some((e) => e.bullets.length > 0 || Object.values(e.fields).some((v) => v && v.trim())));
