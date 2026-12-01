import type { SectionType } from "../types";

export type FieldKind = "text" | "month" | "textarea" | "url" | "checkbox" | "employment";

export interface FieldDef {
  key: string;
  label: string;
  kind: FieldKind;
  optional?: boolean;
  /** Occupies the full row of the entry grid. */
  wide?: boolean;
  placeholder?: string;
}

export interface SectionDef {
  type: SectionType;
  defaultTitle: string;
  entryNoun: string;
  fields: FieldDef[];
  /** Label for the bullet list, or null when the type has no bullets. */
  bulletsLabel: string | null;
  singleEntry?: boolean;
  /** Only one section of this type may exist. */
  singleInstance: boolean;
}

/** Client mirror of the server's section catalogue (CareerStudio.Domain/Resumes/SectionTypes.cs). */
export const SECTION_DEFS: Record<SectionType, SectionDef> = {
  summary: {
    type: "summary",
    defaultTitle: "Summary",
    entryNoun: "summary",
    fields: [{ key: "text", label: "Summary", kind: "textarea", wide: true }],
    bulletsLabel: null,
    singleEntry: true,
    singleInstance: true,
  },
  experience: {
    type: "experience",
    defaultTitle: "Experience",
    entryNoun: "role",
    fields: [
      { key: "title", label: "Job title", kind: "text" },
      { key: "employer", label: "Employer", kind: "text" },
      { key: "client", label: "Client", kind: "text", optional: true },
      { key: "location", label: "Location", kind: "text", optional: true },
      { key: "start", label: "Start", kind: "month" },
      { key: "end", label: "End", kind: "month" },
      { key: "current", label: "Current role", kind: "checkbox" },
    ],
    bulletsLabel: "Responsibilities",
    singleInstance: true,
  },
  education: {
    type: "education",
    defaultTitle: "Education",
    entryNoun: "education entry",
    fields: [
      { key: "institution", label: "Institution", kind: "text" },
      { key: "degree", label: "Degree", kind: "text" },
      { key: "field", label: "Field of study", kind: "text", optional: true },
      { key: "graduation", label: "Graduation", kind: "month", optional: true },
      { key: "honors", label: "Honors", kind: "text", optional: true },
    ],
    bulletsLabel: null,
    singleInstance: true,
  },
  skills: {
    type: "skills",
    defaultTitle: "Skills",
    entryNoun: "skill group",
    fields: [{ key: "name", label: "Group name", kind: "text", placeholder: "e.g. Languages" }],
    bulletsLabel: "Skills",
    singleInstance: true,
  },
  projects: {
    type: "projects",
    defaultTitle: "Projects",
    entryNoun: "project",
    fields: [
      { key: "name", label: "Project name", kind: "text" },
      { key: "employmentEntryId", label: "Associated role", kind: "employment", optional: true },
      { key: "start", label: "Start", kind: "month", optional: true },
      { key: "end", label: "End", kind: "month", optional: true },
      { key: "technologies", label: "Technologies", kind: "text", optional: true, wide: true },
      { key: "description", label: "Description", kind: "textarea", optional: true, wide: true },
    ],
    bulletsLabel: "Highlights",
    singleInstance: true,
  },
  certifications: {
    type: "certifications",
    defaultTitle: "Certifications",
    entryNoun: "certification",
    fields: [
      { key: "name", label: "Certification", kind: "text" },
      { key: "issuer", label: "Issuer", kind: "text", optional: true },
      { key: "earned", label: "Earned", kind: "month", optional: true },
      { key: "expires", label: "Expires", kind: "month", optional: true },
      { key: "status", label: "Status", kind: "text", optional: true, placeholder: "e.g. Active" },
      { key: "credentialUrl", label: "Credential URL", kind: "url", optional: true },
    ],
    bulletsLabel: null,
    singleInstance: true,
  },
  custom: {
    type: "custom",
    defaultTitle: "Custom section",
    entryNoun: "entry",
    fields: [{ key: "text", label: "Text", kind: "textarea", optional: true, wide: true }],
    bulletsLabel: "Bullets",
    singleInstance: false,
  },
};

/** Server-side caps (ContentLimits) mirrored as input maxlengths so saves are not rejected. */
export const LIMITS = {
  field: 300,
  multiline: 4000,
  bullet: 1000,
  title: 100,
  name: 200,
  sections: 30,
  entries: 60,
  bullets: 40,
} as const;

/** Accepts "3/2024", "03/2024", "03-2024", "2024-03" or "Mar 2024" → "2024-03"; null when not a month. */
export function parseMonthInput(text: string): string | null {
  const t = text.trim();
  if (!t) return "";
  let year: number | undefined;
  let month: number | undefined;

  let m = /^(\d{1,2})\s*[/.-]\s*(\d{4})$/.exec(t);
  if (m) [month, year] = [Number(m[1]), Number(m[2])];
  if (!m && (m = /^(\d{4})\s*[/.-]\s*(\d{1,2})$/.exec(t))) [year, month] = [Number(m[1]), Number(m[2])];
  if (!m && (m = /^([A-Za-z]{3,9})\.?\s+(\d{4})$/.exec(t))) {
    const index = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].indexOf(
      m[1]!.slice(0, 3).toLowerCase(),
    );
    if (index >= 0) [month, year] = [index + 1, Number(m[2])];
  }

  if (year === undefined || month === undefined) return null;
  if (month < 1 || month > 12 || year < 1900 || year > 2100) return null;
  return `${year}-${String(month).padStart(2, "0")}`;
}

/** "2024-03" → "03/2024" for the editor input. */
export function formatMonthInput(stored: string | undefined): string {
  const m = /^(\d{4})-(\d{2})$/.exec(stored ?? "");
  return m ? `${m[2]}/${m[1]}` : "";
}
