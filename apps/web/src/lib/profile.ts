import type { ResumeContent } from "./types";
import { CHECK_THIS } from "./formErrors";
import { validateLinks } from "./profileRecords";

// Pure profile-editing logic (no React, no network) so it can be unit-tested directly.
// Limits mirror ProfileLimits on the server, which remains the authority.

export type SkillKind = "technology" | "professional" | "knowledge";
export type SkillLevel = "beginner" | "intermediate" | "advanced" | "expert";
export type SkillSource = "manual" | "role" | "linkedin" | "resume" | "related" | "experience" | "project";

export interface ProfileSkillDto {
  id: string;
  name: string;
  kind: SkillKind;
  group: string | null;
  level: SkillLevel;
  years: number | null;
  topStrength: boolean;
  source: SkillSource;
  /** Months of dated jobs and projects that used the skill, overlaps counted once; null when none is dated. */
  usedMonths?: number | null;
  /** Jobs and projects that used it but have no start month. */
  undatedUses?: number;
  usedIn?: { kind: "experience" | "project"; id: string; label: string }[];
}

export interface BaseResume {
  id: string;
  name: string;
  updatedAt: string;
}

export interface ProfileDto {
  baseResume: BaseResume | null;
  fullName: string | null;
  currentTitle: string | null;
  currentClient: string | null;
  targetRole: string | null;
  roleCode: string | null;
  roleTitle: string | null;
  seniority: string | null;
  skills: ProfileSkillDto[];
  updatedAt: string;
  links?: ProfileLinks;
  experience?: ExperienceDto[];
  projects?: ProjectDto[];
  education?: EducationDto[];
  certifications?: CertificationDto[];
  /** The kind of job looked for. Sent on save only when it is changed; left out, it stays as it is. */
  jobType?: "all" | "fulltime" | "contract" | "parttime" | "internship";
}

// ---- The full profile (ADR 0054): records saved one at a time with the profile's ETag ----

export interface ProfileLinks {
  linkedin: string | null;
  github: string | null;
  portfolio: string | null;
  website: string | null;
}

export interface SkillRef {
  id: string;
  name: string;
}

export type RecordSource = "manual" | "resume" | "base-resume";
export type ProjectKind = "freelance" | "personal" | "academic" | "open-source";

/** Months are "YYYY-MM"; null means unknown. */
export interface ExperienceDto {
  id: string;
  employer: string;
  client: string | null;
  title: string;
  location: string | null;
  start: string | null;
  end: string | null;
  current: boolean;
  bullets: string[];
  skills: SkillRef[];
  source: RecordSource;
}

export interface ProjectDto {
  id: string;
  kind: ProjectKind;
  title: string;
  role: string | null;
  description: string | null;
  start: string | null;
  end: string | null;
  current: boolean;
  repositoryUrl: string | null;
  liveUrl: string | null;
  experienceId: string | null;
  skills: SkillRef[];
  source: RecordSource;
  client?: string | null;
}

export interface EducationDto {
  id: string;
  institution: string;
  degree: string | null;
  field: string | null;
  start: string | null;
  graduation: string | null;
  honors: string | null;
  source: RecordSource;
}

export interface CertificationDto {
  id: string;
  name: string;
  issuer: string | null;
  earned: string | null;
  expires: string | null;
  credentialUrl: string | null;
  source: RecordSource;
}

/** What is sent to add or change one record. Skills are sent by name; a new one is added to the profile. */
export interface SaveExperience {
  employer: string;
  client?: string | null;
  title: string;
  location?: string | null;
  start?: string | null;
  end?: string | null;
  current: boolean;
  bullets?: string[];
  skills?: string[];
}

export interface SaveProject {
  kind: ProjectKind;
  title: string;
  role?: string | null;
  client?: string | null;
  description?: string | null;
  start?: string | null;
  end?: string | null;
  current: boolean;
  repositoryUrl?: string | null;
  liveUrl?: string | null;
  experienceId?: string | null;
  skills?: string[];
}

export interface SaveEducation {
  institution: string;
  degree?: string | null;
  field?: string | null;
  start?: string | null;
  graduation?: string | null;
  honors?: string | null;
}

export interface SaveCertification {
  name: string;
  issuer?: string | null;
  earned?: string | null;
  expires?: string | null;
  credentialUrl?: string | null;
}

export type RecordSection = "experience" | "projects" | "education" | "certifications";

/** `changed` means the same record with other details; `same` is already in the profile. */
export interface ProposedItem<T> {
  status: "new" | "same" | "changed";
  existingId: string | null;
  /** Names the item inside one proposal, so a project can say which job it belongs to. */
  key: string;
  item: T;
  experienceKey?: string | null;
}

export interface ImportedRecords {
  /** What could not be read or was left out, in words. */
  notes?: string[];
  links: ProfileLinks | null;
  experience: ProposedItem<SaveExperience>[];
  projects: ProposedItem<SaveProject>[];
  education: ProposedItem<SaveEducation>[];
  certifications: ProposedItem<SaveCertification>[];
}

export interface ApplyItem<T> {
  /** Updates this record instead of adding a new one. */
  replaceId?: string | null;
  key?: string | null;
  item: T;
  experienceKey?: string | null;
  /** For an update (`replaceId`): the fields to change, named as in the save body. Absent: only blanks are filled. */
  fields?: string[] | null;
}

export interface ApplyImport {
  /** `resume` (an upload, the default) or `base-resume`. */
  source?: "resume" | "base-resume";
  links?: Partial<ProfileLinks> | null;
  experience?: ApplyItem<SaveExperience>[];
  projects?: ApplyItem<SaveProject>[];
  education?: ApplyItem<SaveEducation>[];
  certifications?: ApplyItem<SaveCertification>[];
}

export interface RoleMatch {
  code: string;
  title: string;
  matchedTitle: string | null;
  /** Set when the search set aside a level word such as "senior" to find the role. */
  seniority: string | null;
}

export interface RoleSkill {
  name: string;
  kind: SkillKind;
  group: string | null;
  hot: boolean;
  inDemand: boolean;
}

/** A skill that commonly goes with ones the person already has; `because` names those. */
export interface RelatedSkill {
  name: string;
  kind: SkillKind;
  because: string[];
}

export interface RoleSkills {
  code: string;
  title: string;
  source: string;
  skills: RoleSkill[];
}

/** A skill being edited. `key` is stable in the browser; `id` exists once the server has stored the skill. */
export interface SkillDraft {
  key: string;
  id: string | null;
  name: string;
  kind: SkillKind;
  group: string | null;
  level: SkillLevel;
  /** Kept as typed text so a half-typed number is not rewritten under the cursor. */
  years: string;
  topStrength: boolean;
  source: SkillSource;
}

export type LinkDraft = Record<keyof ProfileLinks, string>;
export const EMPTY_LINKS: LinkDraft = { linkedin: "", github: "", portfolio: "", website: "" };

export interface ProfileDraft {
  links: LinkDraft;
  fullName: string;
  currentTitle: string;
  currentClient: string;
  targetRole: string;
  roleCode: string | null;
  roleTitle: string | null;
  seniority: string;
  /** The kind of job looked for ("all" is no preference). Sent on save only once the person has chosen. */
  jobType?: "all" | "fulltime" | "contract" | "parttime" | "internship";
  jobTypeEdited?: boolean;
  skills: SkillDraft[];
}

export const LIMITS = { maxPersonText: 200, maxSkills: 200, maxTopStrengths: 10, maxSkillName: 80, maxTargetRole: 200, maxYears: 60 } as const;

export const LEVELS: { value: SkillLevel; label: string }[] = [
  { value: "beginner", label: "Beginner" },
  { value: "intermediate", label: "Intermediate" },
  { value: "advanced", label: "Advanced" },
  { value: "expert", label: "Expert" },
];

export const SENIORITIES: { value: string; label: string }[] = [
  { value: "entry", label: "Entry level" },
  { value: "mid", label: "Mid level" },
  { value: "senior", label: "Senior" },
  { value: "lead", label: "Lead" },
  { value: "principal", label: "Principal" },
  { value: "executive", label: "Executive" },
];

export const KIND_LABELS: Record<SkillKind, string> = {
  technology: "Tools and technologies",
  professional: "Professional skills",
  knowledge: "Knowledge areas",
};

export const cleanName = (name: string) => name.replace(/\s+/g, " ").trim();
const sameName = (a: string, b: string) => cleanName(a).toLowerCase() === cleanName(b).toLowerCase();

export function fromDto(dto: ProfileDto): ProfileDraft {
  return {
    links: {
      linkedin: dto.links?.linkedin ?? "",
      github: dto.links?.github ?? "",
      portfolio: dto.links?.portfolio ?? "",
      website: dto.links?.website ?? "",
    },
    fullName: dto.fullName ?? "",
    currentTitle: dto.currentTitle ?? "",
    currentClient: dto.currentClient ?? "",
    targetRole: dto.targetRole ?? "",
    roleCode: dto.roleCode,
    roleTitle: dto.roleTitle,
    seniority: dto.seniority ?? "",
    jobType: dto.jobType ?? "all",
    // Top strengths lead the list whenever a saved profile is opened. Rows do not jump while a box is
    // being ticked; the new order appears after saving. (sort is stable, so the rest keep their order.)
    skills: [...dto.skills]
      .sort((a, b) => Number(b.topStrength) - Number(a.topStrength))
      .map((s) => ({
      key: s.id,
      id: s.id,
      name: s.name,
      kind: s.kind,
      group: s.group,
      level: s.level,
      years: s.years === null ? "" : String(s.years),
      topStrength: s.topStrength,
      source: s.source,
    })),
  };
}

export function parseYears(text: string): number | null | "invalid" {
  const t = text.trim();
  if (t === "") return null;
  if (!/^\d{1,3}$/.test(t)) return "invalid";
  const n = Number(t);
  return n <= LIMITS.maxYears ? n : "invalid";
}

/** The request body for PUT /profile. Call only when `validate` reports no errors. */
export function toSaveBody(draft: ProfileDraft) {
  return {
    fullName: cleanName(draft.fullName) || null,
    currentTitle: cleanName(draft.currentTitle) || null,
    currentClient: cleanName(draft.currentClient) || null,
    targetRole: draft.targetRole.trim() || null,
    roleCode: draft.roleCode,
    seniority: draft.seniority || null,
    ...(draft.jobTypeEdited ? { jobType: draft.jobType } : {}),
    // Always sent: an empty link is simply not set.
    links: {
      linkedin: draft.links.linkedin.trim() || null,
      github: draft.links.github.trim() || null,
      portfolio: draft.links.portfolio.trim() || null,
      website: draft.links.website.trim() || null,
    },
    skills: draft.skills.map((s) => {
      const years = parseYears(s.years);
      return {
        id: s.id,
        name: cleanName(s.name),
        kind: s.kind,
        group: s.group,
        level: s.level,
        years: years === "invalid" ? null : years,
        topStrength: s.topStrength,
        source: s.source,
      };
    }),
  };
}

/** Comparable snapshot: two drafts with the same snapshot would save the same thing. */
export const snapshot = (draft: ProfileDraft) => JSON.stringify(toSaveBody(draft)) + "|" + draft.skills.map((s) => s.years.trim()).join(",");

export const hasSkill = (skills: SkillDraft[], name: string) => skills.some((s) => sameName(s.name, name));

export type AddResult = { ok: true; skills: SkillDraft[] } | { ok: false; reason: string };

export function addSkill(
  skills: SkillDraft[],
  input: { name: string; kind?: SkillKind; group?: string | null; source?: SkillSource },
  newKey: () => string,
): AddResult {
  const name = cleanName(input.name);
  if (!name) return { ok: false, reason: "Enter a skill name." };
  if (name.length > LIMITS.maxSkillName) return { ok: false, reason: `Skill name must be ${LIMITS.maxSkillName} characters or fewer.` };
  if (hasSkill(skills, name)) return { ok: false, reason: `“${name}” is already in your skills.` };
  if (skills.length >= LIMITS.maxSkills) return { ok: false, reason: `A profile can hold at most ${LIMITS.maxSkills} skills.` };
  const skill: SkillDraft = {
    key: newKey(),
    id: null,
    name,
    kind: input.kind ?? "technology",
    group: input.group ?? null,
    level: "intermediate",
    years: "",
    topStrength: false,
    source: input.source ?? "manual",
  };
  return { ok: true, skills: [...skills, skill] };
}

export const removeSkill = (skills: SkillDraft[], key: string) => skills.filter((s) => s.key !== key);

export const removeSkillByName = (skills: SkillDraft[], name: string) => skills.filter((s) => !sameName(s.name, name));

export const updateSkill = (skills: SkillDraft[], key: string, patch: Partial<Omit<SkillDraft, "key" | "id">>) =>
  skills.map((s) => (s.key === key ? { ...s, ...patch } : s));

export const topStrengthCount = (skills: SkillDraft[]) => skills.filter((s) => s.topStrength).length;

/** A skill can be marked as a top strength if it already is one or the limit has not been reached. */
export const canMarkTop = (skills: SkillDraft[], key: string) =>
  skills.some((s) => s.key === key && s.topStrength) || topStrengthCount(skills) < LIMITS.maxTopStrengths;

export type PersonField = "fullName" | "currentTitle" | "currentClient";

export const PERSON_FIELDS: { field: PersonField; label: string }[] = [
  { field: "fullName", label: "Name" },
  { field: "currentTitle", label: "Current position" },
  { field: "currentClient", label: "Current company" },
];

export interface DraftErrors {
  fullName?: string;
  currentTitle?: string;
  currentClient?: string;
  targetRole?: string;
  links: Partial<Record<keyof ProfileLinks, string>>;
  /** Keyed by skill key, then field. */
  skills: Record<string, { name?: string; years?: string }>;
  count: number;
}

export function validate(draft: ProfileDraft): DraftErrors {
  const errors: DraftErrors = { skills: {}, links: {}, count: 0 };
  const add = (key: string, field: "name" | "years", message: string) => {
    (errors.skills[key] ??= {})[field] = message;
    errors.count++;
  };

  for (const { field, label } of PERSON_FIELDS) {
    if (cleanName(draft[field]).length > LIMITS.maxPersonText) {
      errors[field] = `${label} must be ${LIMITS.maxPersonText} characters or fewer.`;
      errors.count++;
    }
  }
  if (draft.targetRole.trim().length > LIMITS.maxTargetRole) {
    errors.targetRole = `Target role must be ${LIMITS.maxTargetRole} characters or fewer.`;
    errors.count++;
  }

  for (const [field, message] of Object.entries(validateLinks(draft.links)) as [keyof ProfileLinks, string][]) {
    errors.links[field] = message;
    errors.count++;
  }

  const seen = new Set<string>();
  for (const s of draft.skills) {
    const name = cleanName(s.name);
    if (!name) add(s.key, "name", "Enter a skill name or remove this row.");
    else if (name.length > LIMITS.maxSkillName) add(s.key, "name", `Skill name must be ${LIMITS.maxSkillName} characters or fewer.`);
    else if (seen.has(name.toLowerCase())) add(s.key, "name", `“${name}” is listed more than once.`);
    else seen.add(name.toLowerCase());

    if (parseYears(s.years) === "invalid") add(s.key, "years", `Enter whole years from 0 to ${LIMITS.maxYears}.`);
  }
  return errors;
}

/** Maps server validation paths (e.g. `skills[2].name`) back onto the draft's rows. */
export function applyServerErrors(draft: ProfileDraft, server: Record<string, string[]>): { errors: DraftErrors; other: string[] } {
  const errors: DraftErrors = { skills: {}, links: {}, count: 0 };
  const other: string[] = [];
  for (const [path, messages] of Object.entries(server)) {
    const message = messages[0] ?? CHECK_THIS;
    const match = /^skills\[(\d+)\]\.(name|years)$/.exec(path);
    const skill = match ? draft.skills[Number(match[1])] : undefined;
    if (match && skill) {
      (errors.skills[skill.key] ??= {})[match[2] as "name" | "years"] = message;
      errors.count++;
    } else if (/^links\.(linkedin|github|portfolio|website)$/.test(path)) {
      errors.links[path.slice(6) as keyof ProfileLinks] = message;
      errors.count++;
    } else if (path === "targetRole" || path === "fullName" || path === "currentTitle" || path === "currentClient") {
      errors[path] = message;
      errors.count++;
    } else {
      other.push(message);
    }
  }
  return { errors, other };
}

/** Nothing worth showing as a read-only summary yet. */
export const isEmptyProfile = (draft: ProfileDraft) =>
  draft.skills.length === 0 && [draft.targetRole, draft.fullName, draft.currentTitle, draft.currentClient].every((v) => v.trim() === "");

export const levelLabel = (level: SkillLevel) => LEVELS.find((l) => l.value === level)?.label ?? level;

export const seniorityLabel = (value: string) => SENIORITIES.find((s) => s.value === value)?.label ?? "";

/** "Expert · 10 yrs" — the level, plus years when they are known. */
export function skillMeta(skill: Pick<SkillDraft, "level" | "years">): string {
  const years = parseYears(skill.years);
  const level = levelLabel(skill.level);
  if (years === null || years === "invalid") return level;
  return `${level} · ${years} ${years === 1 ? "yr" : "yrs"}`;
}

/** Why a related skill is suggested, short enough for a chip: "with ASP.NET" or "with ASP.NET +2". */
export const becauseLabel = (because: string[]) =>
  because.length === 0 ? "" : `with ${because[0]}${because.length > 1 ? ` +${because.length - 1}` : ""}`;

/** Skills for the read-only view: top strengths first, then the rest grouped by kind, each in saved order. */
export function groupForView(skills: SkillDraft[]): { title: string; skills: SkillDraft[] }[] {
  const groups = [{ title: "Top strengths", skills: skills.filter((s) => s.topStrength) }];
  for (const kind of ["technology", "professional", "knowledge"] as const)
    groups.push({ title: KIND_LABELS[kind], skills: skills.filter((s) => !s.topStrength && s.kind === kind) });
  return groups.filter((g) => g.skills.length > 0);
}

/** Splits `text` into runs, marking the parts that match a word of `query` (for emphasis in the role dropdown). */
export function highlightParts(text: string, query: string): { text: string; hit: boolean }[] {
  const words = query
    .toLowerCase()
    .split(/\s+/)
    .map((w) => w.replace(/\.$/, ""))
    .filter((w) => w.length >= 2)
    .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (words.length === 0 || text === "") return text === "" ? [] : [{ text, hit: false }];
  const pattern = new RegExp(`(${words.sort((a, b) => b.length - a.length).join("|")})`, "gi");
  // split() with a capturing group puts the matches at the odd positions.
  return text
    .split(pattern)
    .map((part, i) => ({ text: part, hit: i % 2 === 1 }))
    .filter((part) => part.text !== "");
}

// ---- Resume import: what was read from an uploaded resume, and merging the chosen parts into the draft ----

export interface ResumeImport {
  fullName: string | null;
  currentTitle: string | null;
  currentClient: string | null;
  skills: { name: string; kind: SkillKind }[];
  method: "ai" | "basic" | "base-resume";
  warnings: string[];
  /** Proposed jobs, projects, education, certifications and links, marked against the profile. Nothing is stored. */
  records?: ImportedRecords | null;
  /** The whole resume as content ready to save, when the reader could read the work history (AI only). */
  resume: ResumeContent | null;
}

export interface ImportOptions {
  aiEnabled: boolean;
  maxBytes: number;
  accepted: string[];
}

export interface ImportPlan {
  /** One row per detail: what the resume says, what the profile has now, and what choosing it would do. */
  fields: { field: PersonField; label: string; found: string | null; current: string; state: "new" | "replaces" | "same" | "missing" }[];
  newSkills: { name: string; kind: SkillKind }[];
  /** Skills the resume mentions that the profile already has. */
  knownSkills: string[];
  /** How many of the new skills fit before the profile's limit is reached. */
  room: number;
}

export function planImport(draft: ProfileDraft, result: ResumeImport): ImportPlan {
  const fields = PERSON_FIELDS.map(({ field, label }) => {
    const found = result[field] ? cleanName(result[field]) : null;
    const current = cleanName(draft[field]);
    const state = !found ? "missing" : current === "" ? "new" : current.toLowerCase() === found.toLowerCase() ? "same" : "replaces";
    return { field, label, found, current, state } as ImportPlan["fields"][number];
  });

  const newSkills: ImportPlan["newSkills"] = [];
  const knownSkills: string[] = [];
  const seen = new Set<string>();
  for (const s of result.skills) {
    const name = cleanName(s.name);
    const key = name.toLowerCase();
    if (!name || name.length > LIMITS.maxSkillName || seen.has(key)) continue;
    seen.add(key);
    if (hasSkill(draft.skills, name)) knownSkills.push(name);
    else newSkills.push({ name, kind: s.kind });
  }
  return { fields, newSkills, knownSkills, room: Math.max(0, LIMITS.maxSkills - draft.skills.length) };
}

export interface ImportChoice {
  fields: PersonField[];
  /** Names of the new skills to add. */
  skills: string[];
}

/** Everything usable is chosen to begin with; the person unticks what is wrong. */
export const defaultChoice = (plan: ImportPlan): ImportChoice => ({
  fields: plan.fields.filter((f) => f.state === "new" || f.state === "replaces").map((f) => f.field),
  skills: plan.newSkills.slice(0, plan.room).map((s) => s.name),
});

/** Returns a new draft with the chosen details and skills merged in. Nothing is saved by this. */
export function applyImport(
  draft: ProfileDraft,
  plan: ImportPlan,
  choice: ImportChoice,
  newKey: () => string,
): { draft: ProfileDraft; fieldsSet: number; skillsAdded: number } {
  const next: ProfileDraft = { ...draft };
  let fieldsSet = 0;
  for (const f of plan.fields) {
    if (!f.found || !choice.fields.includes(f.field) || f.state === "same") continue;
    next[f.field] = f.found;
    fieldsSet++;
  }

  let skills = draft.skills;
  let skillsAdded = 0;
  const wanted = new Set(choice.skills.map((n) => n.toLowerCase()));
  for (const s of plan.newSkills) {
    if (!wanted.has(s.name.toLowerCase())) continue;
    const result = addSkill(skills, { name: s.name, kind: s.kind, source: "resume" }, newKey);
    if (!result.ok) continue; // already there or the profile is full
    skills = result.skills;
    skillsAdded++;
  }
  next.skills = skills;
  return { draft: next, fieldsSet, skillsAdded };
}

/** Checks a chosen file before uploading it. Returns a message, or null when it can be sent. */
export function checkResumeFile(file: { name: string; size: number }, options: Pick<ImportOptions, "maxBytes" | "accepted">): string | null {
  const name = file.name.toLowerCase();
  if (!options.accepted.some((ext) => name.endsWith(ext))) return "Choose a Word document (.docx) or a PDF.";
  if (file.size === 0) return "That file is empty.";
  if (file.size > options.maxBytes) return `That file is too large. The limit is ${Math.floor(options.maxBytes / (1024 * 1024))} MB.`;
  return null;
}
