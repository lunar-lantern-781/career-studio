import type {
  ApplyImport,
  CertificationDto,
  EducationDto,
  ExperienceDto,
  ImportedRecords,
  ProfileDraft,
  ProfileDto,
  ProfileLinks,
  ProfileSkillDto,
  ProjectDto,
  ProjectKind,
  RecordSection,
  SaveCertification,
  SaveEducation,
  SaveExperience,
  SaveProject,
} from "./profile";
import { CHECK_THIS } from "./formErrors";
import { cleanName } from "./profile";

// Pure logic for the profile's jobs, projects, education and certifications (ADR 0054): no React, no network.
// Limits and wording mirror ProfileRecordLimits on the server, which stays the authority.

export const RECORD_LIMITS = { line: 200, honors: 300, description: 4000, bullet: 1000, bullets: 40, skills: 40, url: 400, skillName: 80 } as const;

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;
export const MONTH_OPTIONS = MONTH_NAMES.map((name, i) => ({ value: String(i + 1).padStart(2, "0"), label: name }));

export const PROJECT_KINDS: { value: ProjectKind; label: string }[] = [
  { value: "freelance", label: "Freelance" },
  { value: "personal", label: "Personal" },
  { value: "academic", label: "Academic" },
  { value: "open-source", label: "Open source" },
];
export const projectKindLabel = (kind: ProjectKind) => PROJECT_KINDS.find((k) => k.value === kind)?.label ?? kind;

/** "YYYY-MM" for the month of `now`. Callers pass a clock so tests never depend on today's date. */
export const currentMonth = (now: Date = new Date()) => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

// ---- Months ----

export function monthLabel(value: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})$/.exec(value ?? "");
  if (!m) return "";
  const name = MONTH_NAMES[Number(m[2]) - 1];
  return name ? `${name} ${m[1]}` : "";
}

export function rangeLabel(start: string | null, end: string | null, current: boolean): string {
  const from = monthLabel(start);
  const to = current ? "Present" : monthLabel(end);
  if (from && to) return `${from} – ${to}`;
  if (from) return `From ${from}`;
  if (to) return `Until ${to}`;
  return current ? "Present" : "";
}

export interface MonthParts {
  month: string;
  year: string;
}
export const EMPTY_MONTH: MonthParts = { month: "", year: "" };

export function splitMonth(value: string | null | undefined): MonthParts {
  const m = /^(\d{4})-(\d{2})$/.exec(value ?? "");
  return m ? { month: m[2]!, year: m[1]! } : { ...EMPTY_MONTH };
}

/** The "YYYY-MM" text for what was typed, null for nothing, or an error in words. */
export function joinMonth(parts: MonthParts, label: string): { value: string | null; error?: string } {
  const year = parts.year.trim();
  if (!parts.month && !year) return { value: null };
  if (!/^\d{4}$/.test(year)) return { value: null, error: `${label}: enter a four-digit year.` };
  if (!parts.month) return { value: null, error: `${label}: choose a month.` };
  return { value: `${year}-${parts.month}` };
}

// ---- Order: newest first ----

interface Dated {
  start: string | null;
  end: string | null;
  current: boolean;
}
/** Ongoing work first, then by the end month, then the start month; undated last. Stable for ties. */
export function newestFirst<T extends Dated>(items: readonly T[]): T[] {
  const keyOf = (d: Dated) => `${d.current ? "9999-99" : (d.end ?? d.start ?? "0000-00")}|${d.start ?? "0000-00"}`;
  return items
    .map((item, i) => ({ item, i }))
    .sort((a, b) => (keyOf(a.item) < keyOf(b.item) ? 1 : keyOf(a.item) > keyOf(b.item) ? -1 : a.i - b.i))
    .map((x) => x.item);
}

/** Newest graduation or earned date first, undated last. */
export function newestByDate<T>(items: readonly T[], dateOf: (item: T) => string | null): T[] {
  return items
    .map((item, i) => ({ item, i, d: dateOf(item) ?? "" }))
    .sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : a.i - b.i))
    .map((x) => x.item);
}

// ---- Web addresses (mirrors WebAddresses.Normalize on the server) ----

/** An error in words, or null when the address is acceptable (or empty). */
export function webAddressError(value: string, label: string, onlyHost?: string): string | null {
  let text = value.trim();
  if (!text) return null;
  const bad = `${label} must be a web address starting with http:// or https://${onlyHost ? ` on ${onlyHost}.` : "."}`;
  if (text.length > RECORD_LIMITS.url) return `${label} must be ${RECORD_LIMITS.url} characters or fewer.`;
  if (!text.includes("://") && text.includes(".") && !text.includes(" ") && !text.includes(":")) text = `https://${text}`;
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return bad;
  }
  if ((url.protocol !== "https:" && url.protocol !== "http:") || !url.hostname.includes(".") || url.username || url.password) return bad;
  const host = url.hostname.toLowerCase();
  if (onlyHost && host !== onlyHost && !host.endsWith(`.${onlyHost}`)) return bad;
  return null;
}

export const LINK_FIELDS: { field: keyof ProfileLinks; label: string; host?: string; placeholder: string }[] = [
  { field: "linkedin", label: "LinkedIn", host: "linkedin.com", placeholder: "linkedin.com/in/your-name" },
  { field: "github", label: "GitHub", host: "github.com", placeholder: "github.com/your-name" },
  { field: "portfolio", label: "Portfolio", placeholder: "your-portfolio.com" },
  { field: "website", label: "Website", placeholder: "your-site.com" },
];

export function validateLinks(links: Record<keyof ProfileLinks, string>): Partial<Record<keyof ProfileLinks, string>> {
  const errors: Partial<Record<keyof ProfileLinks, string>> = {};
  for (const l of LINK_FIELDS) {
    const error = webAddressError(links[l.field], `${l.label} link`, l.host);
    if (error) errors[l.field] = error;
  }
  return errors;
}

// ---- Form drafts ----

export type FieldErrors = Record<string, string>;

const line = (value: string, label: string, errors: FieldErrors, field: string, required = false, max: number = RECORD_LIMITS.line) => {
  const clean = cleanName(value);
  if (!clean) {
    if (required) errors[field] = `Enter the ${label.toLowerCase()}.`;
    return;
  }
  if (clean.length > max) errors[field] = `${label} must be ${max} characters or fewer.`;
};

function range(startP: MonthParts, endP: MonthParts, current: boolean, today: string, errors: FieldErrors, endField = "end", startField = "start") {
  const start = joinMonth(startP, "Start");
  const end = current ? { value: null as string | null } : joinMonth(endP, "End");
  if (start.error) errors[startField] = start.error;
  if (end.error) errors[endField] = end.error;
  if (start.value && end.value && end.value < start.value) errors[endField] = "The end cannot be before the start.";
  if (start.value && start.value > today) errors[startField] = "The start cannot be in the future.";
  if (end.value && end.value > today) errors[endField] = "The end cannot be in the future. Choose the ongoing option for work that continues.";
  return { start: start.value, end: end.value };
}

const urlLine = (value: string, label: string, errors: FieldErrors, field: string, host?: string) => {
  const error = webAddressError(value, label, host);
  if (error) errors[field] = error;
};

const trimmed = (v: string) => cleanName(v) || null;

/** Skill names as typed: trimmed, without blanks and repeats (case-insensitive), in the order given. */
export function uniqueNames(names: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const n of names) {
    const name = cleanName(n);
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    out.push(name);
  }
  return out;
}

function skillErrors(skills: string[], errors: FieldErrors) {
  if (skills.length > RECORD_LIMITS.skills) errors.skills = `Name at most ${RECORD_LIMITS.skills} skills.`;
  else if (skills.some((s) => cleanName(s).length > RECORD_LIMITS.skillName)) errors.skills = `A skill name must be ${RECORD_LIMITS.skillName} characters or fewer.`;
}

export const bulletLines = (text: string) => text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

// -- Experience

export interface ExperienceForm {
  employer: string;
  client: string;
  title: string;
  location: string;
  start: MonthParts;
  end: MonthParts;
  current: boolean;
  bullets: string;
  skills: string[];
}
export const blankExperience = (): ExperienceForm => ({ employer: "", client: "", title: "", location: "", start: { ...EMPTY_MONTH }, end: { ...EMPTY_MONTH }, current: false, bullets: "", skills: [] });
export const experienceForm = (e: ExperienceDto): ExperienceForm => ({
  employer: e.employer, client: e.client ?? "", title: e.title, location: e.location ?? "", start: splitMonth(e.start), end: splitMonth(e.end),
  current: e.current, bullets: e.bullets.join("\n"), skills: e.skills.map((s) => s.name),
});
export const EXPERIENCE_FIELD_ORDER = ["employer", "title", "start", "end", "client", "location", "bullets", "skills"];

export function validateExperience(f: ExperienceForm, today: string): FieldErrors {
  const errors: FieldErrors = {};
  line(f.employer, "Employer", errors, "employer", true);
  line(f.title, "Title", errors, "title", true);
  line(f.client, "Client", errors, "client");
  line(f.location, "Location", errors, "location");
  range(f.start, f.end, f.current, today, errors);
  const points = bulletLines(f.bullets);
  if (points.length > RECORD_LIMITS.bullets) errors.bullets = `Add at most ${RECORD_LIMITS.bullets} points.`;
  else if (points.some((p) => p.length > RECORD_LIMITS.bullet)) errors.bullets = `Each point must be ${RECORD_LIMITS.bullet} characters or fewer.`;
  skillErrors(f.skills, errors);
  return errors;
}

export function toSaveExperience(f: ExperienceForm): SaveExperience {
  return {
    employer: cleanName(f.employer), client: trimmed(f.client), title: cleanName(f.title), location: trimmed(f.location),
    start: joinMonth(f.start, "Start").value, end: f.current ? null : joinMonth(f.end, "End").value, current: f.current,
    bullets: bulletLines(f.bullets), skills: uniqueNames(f.skills),
  };
}

// -- Projects

export interface ProjectForm {
  kind: ProjectKind | "";
  title: string;
  role: string;
  client: string;
  description: string;
  start: MonthParts;
  end: MonthParts;
  current: boolean;
  repositoryUrl: string;
  liveUrl: string;
  experienceId: string;
  skills: string[];
}
export const blankProject = (): ProjectForm => ({ kind: "personal", title: "", role: "", client: "", description: "", start: { ...EMPTY_MONTH }, end: { ...EMPTY_MONTH }, current: false, repositoryUrl: "", liveUrl: "", experienceId: "", skills: [] });
export const projectForm = (p: ProjectDto): ProjectForm => ({
  kind: p.kind, title: p.title, role: p.role ?? "", client: p.client ?? "", description: p.description ?? "", start: splitMonth(p.start), end: splitMonth(p.end),
  current: p.current, repositoryUrl: p.repositoryUrl ?? "", liveUrl: p.liveUrl ?? "", experienceId: p.experienceId ?? "", skills: p.skills.map((s) => s.name),
});
export const PROJECT_FIELD_ORDER = ["title", "kind", "repositoryUrl", "start", "end", "client", "liveUrl", "role", "experienceId", "description", "skills"];

export function validateProject(f: ProjectForm, today: string): FieldErrors {
  const errors: FieldErrors = {};
  line(f.title, "Name", errors, "title", true);
  if (!f.kind) errors.kind = "Choose the type of project.";
  line(f.role, "Role", errors, "role");
  line(f.client, "Client", errors, "client");
  if (f.description.trim().length > RECORD_LIMITS.description) errors.description = `Description must be ${RECORD_LIMITS.description} characters or fewer.`;
  urlLine(f.repositoryUrl, "Repository link", errors, "repositoryUrl");
  urlLine(f.liveUrl, "Live link", errors, "liveUrl");
  range(f.start, f.end, f.current, today, errors);
  skillErrors(f.skills, errors);
  return errors;
}

export function toSaveProject(f: ProjectForm): SaveProject {
  return {
    kind: (f.kind || "personal") as ProjectKind, title: cleanName(f.title), role: trimmed(f.role), client: trimmed(f.client),
    description: f.description.trim() || null, start: joinMonth(f.start, "Start").value, end: f.current ? null : joinMonth(f.end, "End").value,
    current: f.current, repositoryUrl: f.repositoryUrl.trim() || null, liveUrl: f.liveUrl.trim() || null, experienceId: f.experienceId || null,
    skills: uniqueNames(f.skills),
  };
}

// -- Education

export interface EducationForm {
  institution: string;
  degree: string;
  field: string;
  start: MonthParts;
  graduation: MonthParts;
  honors: string;
}
export const blankEducation = (): EducationForm => ({ institution: "", degree: "", field: "", start: { ...EMPTY_MONTH }, graduation: { ...EMPTY_MONTH }, honors: "" });
export const educationForm = (e: EducationDto): EducationForm => ({
  institution: e.institution, degree: e.degree ?? "", field: e.field ?? "", start: splitMonth(e.start), graduation: splitMonth(e.graduation), honors: e.honors ?? "",
});
export const EDUCATION_FIELD_ORDER = ["institution", "degree", "field", "graduation", "start", "honors"];

export function validateEducation(f: EducationForm): FieldErrors {
  const errors: FieldErrors = {};
  line(f.institution, "Institution", errors, "institution", true);
  line(f.degree, "Degree", errors, "degree");
  line(f.field, "Field of study", errors, "field");
  line(f.honors, "Honors", errors, "honors", false, RECORD_LIMITS.honors);
  const start = joinMonth(f.start, "Start");
  const grad = joinMonth(f.graduation, "Graduation");
  if (start.error) errors.start = start.error;
  if (grad.error) errors.graduation = grad.error;
  if (start.value && grad.value && grad.value < start.value) errors.graduation = "Graduation cannot be before the start.";
  return errors;
}

export function toSaveEducation(f: EducationForm): SaveEducation {
  return {
    institution: cleanName(f.institution), degree: trimmed(f.degree), field: trimmed(f.field), start: joinMonth(f.start, "Start").value,
    graduation: joinMonth(f.graduation, "Graduation").value, honors: trimmed(f.honors),
  };
}

// -- Certifications

export interface CertificationForm {
  name: string;
  issuer: string;
  earned: MonthParts;
  expires: MonthParts;
  credentialUrl: string;
}
export const blankCertification = (): CertificationForm => ({ name: "", issuer: "", earned: { ...EMPTY_MONTH }, expires: { ...EMPTY_MONTH }, credentialUrl: "" });
export const certificationForm = (c: CertificationDto): CertificationForm => ({
  name: c.name, issuer: c.issuer ?? "", earned: splitMonth(c.earned), expires: splitMonth(c.expires), credentialUrl: c.credentialUrl ?? "",
});
export const CERTIFICATION_FIELD_ORDER = ["name", "issuer", "earned", "expires", "credentialUrl"];

export function validateCertification(f: CertificationForm): FieldErrors {
  const errors: FieldErrors = {};
  line(f.name, "Name", errors, "name", true);
  line(f.issuer, "Issuer", errors, "issuer");
  const earned = joinMonth(f.earned, "Earned");
  const expires = joinMonth(f.expires, "Expires");
  if (earned.error) errors.earned = earned.error;
  if (expires.error) errors.expires = expires.error;
  if (earned.value && expires.value && expires.value < earned.value) errors.expires = "Expiry cannot be before the date earned.";
  urlLine(f.credentialUrl, "Credential link", errors, "credentialUrl");
  return errors;
}

export function toSaveCertification(f: CertificationForm): SaveCertification {
  return {
    name: cleanName(f.name), issuer: trimmed(f.issuer), earned: joinMonth(f.earned, "Earned").value, expires: joinMonth(f.expires, "Expires").value,
    credentialUrl: f.credentialUrl.trim() || null,
  };
}

/** A certification whose expiry month is before this month. Shown in words, not colour alone. */
export const isExpired = (c: Pick<CertificationDto, "expires">, today: string) => !!c.expires && c.expires < today;

/** The first field (in on-screen order) that has a message. */
export const firstProblem = (errors: FieldErrors, order: readonly string[]) => order.find((f) => errors[f]) ?? Object.keys(errors)[0] ?? null;

/** Server paths such as `bullets[2]` or `skills[0]` land on the field that holds them; `links.github` stays as it is. */
export function mapServerErrors(server: Record<string, string[]>): { fields: FieldErrors; other: string[] } {
  const fields: FieldErrors = {};
  for (const [path, messages] of Object.entries(server)) {
    const field = path.replace(/\[\d+\]$/, "");
    fields[field] ??= messages[0] ?? CHECK_THIS;
  }
  return { fields, other: [] };
}

// ---- Skills and where they were used ----

const lower = (s: string) => cleanName(s).toLowerCase();

/** Skills that only this job or project named, and that were not typed by hand: the server removes them with it. */
export function skillsOnlyNamedBy(skills: readonly ProfileSkillDto[], recordId: string): ProfileSkillDto[] {
  return skills.filter((s) => (s.source === "experience" || s.source === "project") && (s.usedIn?.length ?? 0) === 1 && s.usedIn![0]!.id === recordId);
}

/** Skills present before a change and gone after it (compared by id). */
export function removedSkills(before: readonly ProfileSkillDto[], after: readonly ProfileSkillDto[]): ProfileSkillDto[] {
  const kept = new Set(after.map((s) => s.id));
  return before.filter((s) => !kept.has(s.id));
}

/** Under a year in months; up to five years with one decimal ("1.9 yrs", so 23 months never reads as 1); then whole years. */
export function formatMonths(months: number): string {
  if (months < 12) return `${months} ${months === 1 ? "month" : "months"}`;
  const years = months / 12;
  const text = years < 5 ? String(Math.round(years * 10) / 10) : String(Math.round(years));
  return `${text} ${text === "1" ? "yr" : "yrs"}`;
}

export interface SkillYears {
  /** "6 yrs from your jobs (you said 8)", "8 yrs as you entered", or "Years not set". */
  text: string;
  /** Dated evidence exists. */
  dated: boolean;
  /** Used in at least one job or project. */
  tied: boolean;
}

/** Dated evidence first, the typed figure beside it (owner decision 2026-12-15). */
export function skillYears(s: Pick<ProfileSkillDto, "usedMonths" | "years" | "usedIn" | "undatedUses">): SkillYears {
  const uses = s.usedIn ?? [];
  const tied = uses.length > 0;
  const months = s.usedMonths ?? 0;
  if (months > 0) {
    const kinds = new Set(uses.map((u) => u.kind));
    const from = kinds.size === 2 ? "your jobs and projects" : kinds.has("project") ? "your projects" : "your jobs";
    const typed = s.years;
    const datedYears = Math.round(months / 12);
    const beside = typed !== null && typed !== undefined && typed !== datedYears ? ` (you said ${typed})` : "";
    return { text: `${formatMonths(months)} from ${from}${beside}`, dated: true, tied };
  }
  if (s.years !== null && s.years !== undefined) return { text: `${s.years} ${s.years === 1 ? "yr" : "yrs"} as you entered`, dated: false, tied };
  return { text: "Years not set", dated: false, tied };
}

/** The first `shown` uses by name and how many more there are. */
export function usedInPreview(uses: readonly { label: string }[], shown = 2) {
  return { first: uses.slice(0, shown).map((u) => u.label), more: Math.max(0, uses.length - shown) };
}

const PLAIN_FIELDS = ["fullName", "currentTitle", "currentClient", "targetRole", "roleCode", "roleTitle", "seniority"] as const;

/**
 * Keeps what the person has typed in the form and follows the server for the rest: which skills exist (new ones added, pruned ones gone), and
 * every other field (links the import added, for one) unless the person changed that field here. `before` is the saved profile the form was
 * started from; a field counts as edited when the form differs from it.
 */
export function mergeRecordChange(draft: ProfileDraft, server: ProfileDraft, before?: ProfileDraft): ProfileDraft {
  const serverIds = new Set(server.skills.map((s) => s.id));
  const serverNames = new Set(server.skills.map((s) => lower(s.name)));
  const kept = draft.skills.filter((s) => (s.id !== null ? serverIds.has(s.id) : !serverNames.has(lower(s.name))));
  const keptIds = new Set(kept.map((s) => s.id).filter(Boolean));
  const keptNames = new Set(kept.map((s) => lower(s.name)));
  const added = server.skills.filter((s) => !keptIds.has(s.id) && !keptNames.has(lower(s.name)));
  const merged: ProfileDraft = { ...draft, skills: [...kept, ...added] };
  if (!before) return merged;
  const out = merged as unknown as Record<string, unknown>;
  for (const f of PLAIN_FIELDS) if (draft[f] === before[f]) out[f] = server[f];
  merged.links = { ...draft.links };
  for (const f of Object.keys(draft.links) as (keyof ProfileLinks)[]) if (draft.links[f] === before.links[f]) merged.links[f] = server.links[f];
  return merged;
}

// ---- Fill from my resume: the review ----

export type ReviewSection = "experience" | "projects" | "education" | "certifications" | "links";
export const REVIEW_SECTIONS: { id: ReviewSection; label: string }[] = [
  { id: "experience", label: "Jobs" },
  { id: "projects", label: "Projects" },
  { id: "education", label: "Education" },
  { id: "certifications", label: "Certifications" },
  { id: "links", label: "Links" },
];

export interface ReviewRow {
  /** Unique across the whole review: `${section}:${key}`. */
  id: string;
  section: ReviewSection;
  status: "new" | "same" | "changed";
  title: string;
  detail: string;
  note: string;
  /** For a changed item: what would change, field by field. */
  diffs: FieldDiff[];
}

export interface FieldDiff {
  /** The name sent to the server in `fields`, as in the save body. */
  field: string;
  label: string;
  from: string;
  to: string;
}

/** What the review compares against: the profile as it is now. */
export interface ReviewBase {
  links?: ProfileLinks;
  experience?: ExperienceDto[];
  projects?: ProjectDto[];
  education?: EducationDto[];
  certifications?: CertificationDto[];
}

const DIFF_FIELDS: Record<"experience" | "projects" | "education" | "certifications", { field: string; label: string; kind?: "month" | "list" | "bool" | "kind" }[]> = {
  experience: [
    { field: "employer", label: "Employer" }, { field: "title", label: "Job title" }, { field: "client", label: "Client" }, { field: "location", label: "Location" },
    { field: "start", label: "Start", kind: "month" }, { field: "end", label: "End", kind: "month" }, { field: "current", label: "Work here now", kind: "bool" },
    { field: "bullets", label: "What you did", kind: "list" },
  ], // skills are never overwritten by an import (they are only added), so they are not offered as a field to replace
  projects: [
    { field: "title", label: "Name" }, { field: "kind", label: "Type", kind: "kind" }, { field: "role", label: "Role" }, { field: "client", label: "Client" },
    { field: "description", label: "Description" }, { field: "start", label: "Start", kind: "month" }, { field: "end", label: "End", kind: "month" },
    { field: "current", label: "Ongoing", kind: "bool" }, { field: "repositoryUrl", label: "Repository link" }, { field: "liveUrl", label: "Live link" },
  ],
  education: [
    { field: "institution", label: "Institution" }, { field: "degree", label: "Degree" }, { field: "field", label: "Field of study" },
    { field: "start", label: "Start", kind: "month" }, { field: "graduation", label: "Graduation", kind: "month" }, { field: "honors", label: "Honors" },
  ],
  certifications: [
    { field: "name", label: "Name" }, { field: "issuer", label: "Issuer" }, { field: "earned", label: "Earned", kind: "month" },
    { field: "expires", label: "Expires", kind: "month" }, { field: "credentialUrl", label: "Credential link" },
  ],
};

const shownValue = (value: unknown, kind: string | undefined): string => {
  if (value === null || value === undefined || value === "") return "";
  if (kind === "month") return monthLabel(String(value)) || String(value);
  if (kind === "bool") return value ? "Yes" : "";
  if (kind === "kind") return projectKindLabel(value as ProjectKind);
  if (kind === "list") return (value as unknown[]).map((v) => (typeof v === "string" ? v : (v as { name: string }).name)).join("; ");
  return String(value);
};

/** The fields where the resume's version differs from the profile's record. Empty text and "not set" count as the same. */
export function diffRecord(section: "experience" | "projects" | "education" | "certifications", existing: object, item: object): FieldDiff[] {
  const out: FieldDiff[] = [];
  for (const d of DIFF_FIELDS[section]) {
    let from = shownValue((existing as Record<string, unknown>)[d.field], d.kind);
    let to = shownValue((item as Record<string, unknown>)[d.field], d.kind);
    if (d.kind === "list") {
      const norm = (x: string) => x.split("; ").map((v) => v.trim().toLowerCase()).filter(Boolean).sort().join(";");
      if (d.field === "skills" ? norm(from) === norm(to) : from === to) continue;
    } else if (from.toLowerCase() === to.toLowerCase()) continue;
    if (d.field === "bullets") { from = from.split("; ").join("\n"); to = to.split("; ").join("\n"); }
    // Where the resume says nothing, ticking could only blank the profile's value: the row is left out.
    if (!to) continue;
    out.push({ field: d.field, label: d.label, from: from || "Not set", to });
  }
  return out;
}

/** Key of one field's tick for a changed item. */
export const fieldKey = (rowId: string, field: string) => `${rowId}#${field}`;

const joinText = (parts: (string | null | undefined)[]) => parts.filter((p) => p && p.trim()).join(" · ");

/** One row per proposed item, with the words to show for it. Links are rows too, compared with the profile's own. */
export function reviewRows(records: ImportedRecords, current: ReviewBase | undefined): ReviewRow[] {
  const rows: ReviewRow[] = [];
  const found = <T extends { id: string }>(list: T[] | undefined, id: string | null) => (id ? list?.find((x) => x.id === id) : undefined);
  const diffsOf = (section: "experience" | "projects" | "education" | "certifications", list: { id: string }[] | undefined, p: { status: string; existingId: string | null; item: object }) => {
    if (p.status !== "changed") return [];
    const existing = found(list, p.existingId);
    return existing ? diffRecord(section, existing, p.item) : [];
  };
  for (const p of records.experience)
    rows.push({ id: `experience:${p.key}`, section: "experience", status: p.status, title: `${p.item.title} at ${p.item.employer}`, detail: joinText([rangeLabel(p.item.start ?? null, p.item.end ?? null, p.item.current), p.item.client ? `Client: ${p.item.client}` : null]), note: skillNote(p.item.skills), diffs: diffsOf("experience", current?.experience, p) });
  for (const p of records.projects)
    rows.push({ id: `projects:${p.key}`, section: "projects", status: p.status, title: p.item.title, detail: joinText([projectKindLabel(p.item.kind), rangeLabel(p.item.start ?? null, p.item.end ?? null, p.item.current), p.item.client ? `Client: ${p.item.client}` : null]), note: skillNote(p.item.skills), diffs: diffsOf("projects", current?.projects, p) });
  for (const p of records.education)
    rows.push({ id: `education:${p.key}`, section: "education", status: p.status, title: joinText([p.item.degree, p.item.field]) || p.item.institution, detail: joinText([p.item.degree || p.item.field ? p.item.institution : null, monthLabel(p.item.graduation)]), note: "", diffs: diffsOf("education", current?.education, p) });
  for (const p of records.certifications)
    rows.push({ id: `certifications:${p.key}`, section: "certifications", status: p.status, title: p.item.name, detail: joinText([p.item.issuer, monthLabel(p.item.earned)]), note: "", diffs: diffsOf("certifications", current?.certifications, p) });
  if (records.links)
    for (const l of LINK_FIELDS) {
      const value = records.links[l.field];
      if (!value) continue;
      const have = current?.links?.[l.field] ?? null;
      const same = !!have && have.replace(/\/+$/, "").toLowerCase() === value.replace(/\/+$/, "").toLowerCase();
      rows.push({ id: `links:${l.field}`, section: "links", status: same ? "same" : have ? "changed" : "new", title: l.label, detail: value, note: have && !same ? `Replaces ${have}` : "", diffs: [] });
    }
  return rows;
}

const skillNote = (skills: readonly string[] | undefined) => (skills && skills.length > 0 ? `Skills: ${skills.slice(0, 4).join(", ")}${skills.length > 4 ? ` +${skills.length - 4} more` : ""}` : "");

/**
 * New items are ticked to begin with. For a changed item, a field is ticked only where the profile's value is empty (filling a blank
 * cannot lose anything); a field that would replace something is left for the person to tick.
 */
export function defaultChecked(rows: readonly ReviewRow[]): Set<string> {
  const out = new Set<string>();
  for (const r of rows) {
    if (r.status === "new") out.add(r.id);
    else if (r.status === "changed") for (const d of r.diffs) if (d.from === "Not set") out.add(fieldKey(r.id, d.field));
  }
  return out;
}

/** The field names of a changed row that are ticked. A changed row with no field list (links, or nothing visible to compare) is ticked as a whole. */
export const tickedFields = (row: ReviewRow, checked: ReadonlySet<string>) => row.diffs.filter((d) => checked.has(fieldKey(row.id, d.field))).map((d) => d.field);

export function rowTicked(row: ReviewRow, checked: ReadonlySet<string>): boolean {
  // Nothing the resume says would change an entry: there is nothing to apply.
  if (row.status === "changed" && row.section !== "links" && row.diffs.length === 0) return false;
  if (row.status === "changed" && row.diffs.length > 0) return tickedFields(row, checked).length > 0;
  return checked.has(row.id);
}

/** The request that adds only the ticked items. It never deletes: a changed item updates its own record, and only the ticked fields when it lists them. */
export function buildApply(records: ImportedRecords, checked: ReadonlySet<string>, source: "resume" | "base-resume", base?: ReviewBase): ApplyImport {
  const rows = new Map(reviewRows(records, base).map((r) => [r.id, r]));
  const pick = <T extends { key: string; status: string; existingId: string | null; item: unknown; experienceKey?: string | null }>(section: ReviewSection, items: T[]) =>
    items.flatMap((p) => {
      const row = rows.get(`${section}:${p.key}`);
      if (!row || p.status === "same" || !rowTicked(row, checked)) return [];
      const entry: { replaceId: string | null; key: string; item: unknown; experienceKey: string | null; fields?: string[] } = {
        replaceId: p.status === "changed" ? p.existingId : null, key: p.key, item: p.item, experienceKey: p.experienceKey ?? null,
      };
      // Absent `fields` means the server fills blanks only; a changed item always names what the person ticked.
      if (p.status === "changed" && row.diffs.length > 0) entry.fields = tickedFields(row, checked);
      return [entry];
    });
  const links: Partial<ProfileLinks> = {};
  if (records.links) for (const l of LINK_FIELDS) if (records.links[l.field] && checked.has(`links:${l.field}`)) links[l.field] = records.links[l.field];
  return {
    source,
    links: Object.keys(links).length > 0 ? links : null,
    experience: pick("experience", records.experience) as ApplyImport["experience"],
    projects: pick("projects", records.projects) as ApplyImport["projects"],
    education: pick("education", records.education) as ApplyImport["education"],
    certifications: pick("certifications", records.certifications) as ApplyImport["certifications"],
  };
}

/** How many items an apply request would add or change. */
export const applyCount = (a: ApplyImport) =>
  (a.experience?.length ?? 0) + (a.projects?.length ?? 0) + (a.education?.length ?? 0) + (a.certifications?.length ?? 0) + (a.links ? Object.keys(a.links).length : 0);

/** The base resume is newer than anything saved in the profile. */
export const baseResumeIsNewer = (profile: Pick<ProfileDto, "baseResume" | "updatedAt">) =>
  !!profile.baseResume && profile.baseResume.updatedAt > profile.updatedAt;

export const hasNoRecords = (p: Pick<ProfileDto, "experience" | "projects" | "education" | "certifications">) =>
  (p.experience?.length ?? 0) + (p.projects?.length ?? 0) + (p.education?.length ?? 0) + (p.certifications?.length ?? 0) === 0;

export const SECTION_NOUN: Record<RecordSection, string> = { experience: "job", projects: "project", education: "education entry", certifications: "certification" };

/** The address to put in an `href`: only a saved web address (http or https), never anything else. Null means show it as plain text. */
export function safeHref(saved: string | null | undefined): string | null {
  if (!saved) return null;
  try {
    const url = new URL(saved);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
}
