// Positions (jobs being considered) and their analysis. Pure helpers; mirrors docs/contracts/api-v1.md.

export interface AnalysisSummary {
  matchScore: number;
  method: "ai" | "basic";
  createdAt: string;
}

export interface PositionSummary {
  id: string;
  title: string;
  clientName: string | null;
  createdAt: string;
  analysis: AnalysisSummary | null;
}

export interface Requirement {
  skill: string;
  importance: "must" | "nice";
  status: "have" | "missing";
  profileSkill: string | null;
  evidence: string;
}

export interface JobAnalysis {
  id: string;
  matchScore: number;
  summary: string;
  requirements: Requirement[];
  strengthsToLead: string[];
  keywords: string[];
  method: "ai" | "basic";
  model: string | null;
  createdAt: string;
  warnings: string[];
}

export interface ClientBrief {
  summary: string;
  sources: { title: string; url: string }[];
  model: string | null;
  createdAt: string;
}

export interface Position {
  id: string;
  title: string;
  clientName: string | null;
  description: string;
  createdAt: string;
  analysis: JobAnalysis | null;
  clientBrief: ClientBrief | null;
  /** Words the person asked the tailored resume to cover. */
  keywords: string[];
  /** The person's notes on what to emphasise. */
  notes: string | null;
}

/** Only ordinary web links are ever rendered as links, whatever the server sent. */
export const isWebLink = (url: string) => /^https?:\/\//i.test(url);

export const POSITION_LIMITS = {
  maxTitle: 200,
  maxClient: 200,
  minDescription: 50,
  maxDescription: 20_000,
  maxKeywords: 25,
  maxKeyword: 60,
  maxNotes: 1_000,
} as const;

export interface PositionForm {
  title: string;
  clientName: string;
  description: string;
  /** Typed as one line or several, separated by commas or line breaks. */
  keywords: string;
  notes: string;
}

/** Splits what was typed into separate keywords: trimmed, blanks dropped, repeats (in any letter case) dropped. */
export function parseKeywords(text: string): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of text.split(/[,;\n]/)) {
    const keyword = part.trim().replace(/\s+/g, " ");
    if (keyword && !seen.has(keyword.toLowerCase())) {
      seen.add(keyword.toLowerCase());
      result.push(keyword);
    }
  }
  return result;
}

export type PositionErrors = Partial<Record<keyof PositionForm, string>>;

export function validatePosition(form: PositionForm): PositionErrors {
  const errors: PositionErrors = {};
  const title = form.title.trim();
  const description = form.description.trim();
  if (!title) errors.title = "Enter the job title.";
  else if (title.length > POSITION_LIMITS.maxTitle) errors.title = `Job title must be ${POSITION_LIMITS.maxTitle} characters or fewer.`;
  if (form.clientName.trim().length > POSITION_LIMITS.maxClient)
    errors.clientName = `Client name must be ${POSITION_LIMITS.maxClient} characters or fewer.`;
  if (description.length < POSITION_LIMITS.minDescription) errors.description = "Paste the job description (at least a few sentences).";
  else if (description.length > POSITION_LIMITS.maxDescription)
    errors.description = `The job description must be ${POSITION_LIMITS.maxDescription.toLocaleString("en-US")} characters or fewer.`;
  const keywords = parseKeywords(form.keywords);
  if (keywords.length > POSITION_LIMITS.maxKeywords) errors.keywords = `Give at most ${POSITION_LIMITS.maxKeywords} keywords.`;
  else if (keywords.some((k) => k.length > POSITION_LIMITS.maxKeyword))
    errors.keywords = `Each keyword must be ${POSITION_LIMITS.maxKeyword} characters or fewer.`;
  if (form.notes.trim().length > POSITION_LIMITS.maxNotes)
    errors.notes = `Notes must be ${POSITION_LIMITS.maxNotes.toLocaleString("en-US")} characters or fewer.`;
  return errors;
}

export const toCreateBody = (form: PositionForm) => ({
  title: form.title.trim(),
  clientName: form.clientName.trim() || null,
  description: form.description.trim(),
  keywords: parseKeywords(form.keywords),
  notes: form.notes.trim() || null,
});

/** Server field errors (keyed like the request body) onto the form's fields; anything else is returned as general messages. */
export function mapPositionErrors(server: Record<string, string[]>): { errors: PositionErrors; other: string[] } {
  const errors: PositionErrors = {};
  const other: string[] = [];
  for (const [path, messages] of Object.entries(server)) {
    const message = messages[0] ?? "Invalid value.";
    if (path === "title" || path === "clientName" || path === "description" || path === "keywords" || path === "notes") errors[path] = message;
    else other.push(message);
  }
  return { errors, other };
}

/** Requirements split for display: what the profile covers and what it does not, required ones first in each. */
export function splitRequirements(requirements: Requirement[]): { have: Requirement[]; missing: Requirement[] } {
  const order = (list: Requirement[]) => [...list].sort((a, b) => Number(a.importance === "nice") - Number(b.importance === "nice"));
  return {
    have: order(requirements.filter((r) => r.status === "have")),
    missing: order(requirements.filter((r) => r.status === "missing")),
  };
}

export const importanceLabel = (importance: Requirement["importance"]) => (importance === "must" ? "Required" : "Nice to have");

/** A plain-words reading of the score; the number is always shown next to it. */
export function matchLabel(score: number, requirementCount: number): string {
  if (requirementCount === 0) return "Nothing to compare";
  if (score >= 80) return "Strong match";
  if (score >= 55) return "Partial match";
  return "Weak match";
}

export const methodLabel = (analysis: Pick<JobAnalysis, "method" | "model">) =>
  analysis.method === "ai" ? `Analysed by the AI agent${analysis.model ? ` (${analysis.model})` : ""}` : "Basic analysis (named skills only)";

// ---- Tailoring: proposed changes to the base resume for a position ----

export type ChangeType = "rewrite_bullet" | "rewrite_summary" | "reorder_skills" | "add_skill" | "add_bullet";

export interface KeywordTerm {
  term: string;
  /** covered: already in the resume. added: covered by the changes. missing: not covered. */
  status: "covered" | "added" | "missing";
  /** For a missing term: whether the profile lists it. */
  inProfile: boolean;
}

/** How many of the job's keywords the resume covers, before and with the changes. Worked out by the application. */
export interface KeywordMatch {
  before: number;
  after: number;
  terms: KeywordTerm[];
}

export interface TailoringChange {
  id: string;
  type: ChangeType;
  where: string;
  before: string;
  after: string;
  reason: string;
  decision: "accepted" | "rejected" | null;
}

export interface Tailoring {
  id: string;
  status: "proposed" | "applied";
  method: "ai" | "basic";
  model: string | null;
  createdAt: string;
  changes: TailoringChange[];
  /** Proposals the application refused because they added a figure or skill that is not in the resume. */
  droppedCount: number;
  tailoredResume: { id: string; name: string } | null;
  warnings: string[];
  keywordMatch?: KeywordMatch | null;
  /** Once applied: true if the Word file keeps the uploaded file's formatting, false if it could not, null if nothing was uploaded. */
  originalFormat?: boolean | null;
}

export const changeTypeLabel = (type: ChangeType) =>
  type === "rewrite_bullet"
    ? "Reworded bullet point"
    : type === "rewrite_summary"
      ? "Reworded summary"
      : type === "add_skill"
        ? "Added skill from your profile"
        : type === "add_bullet"
          ? "New bullet point"
        : "Reordered skills";

/** The keyword terms grouped for display, and the sentence that sums the match up. */
export function keywordSummary(match: KeywordMatch, applied: boolean) {
  const covered = match.terms.filter((t) => t.status === "covered").map((t) => t.term);
  const added = match.terms.filter((t) => t.status === "added").map((t) => t.term);
  const missing = match.terms.filter((t) => t.status === "missing");
  const headline =
    match.terms.length === 0
      ? "No keywords were found to check."
      : match.after === match.before
        ? `Keyword match: ${match.after}% (${covered.length + added.length} of ${match.terms.length}).`
        : `Keyword match: ${match.before}% now, ${match.after}% ${applied ? "in the tailored resume" : "with all of these changes"} (${covered.length + added.length} of ${match.terms.length}).`;
  return {
    headline,
    covered,
    added,
    /** Missing, but the profile lists it: an unticked or declined "add skill" change. */
    declined: missing.filter((t) => t.inProfile).map((t) => t.term),
    /** Missing and not in the profile: cannot be added truthfully. */
    notYours: missing.filter((t) => !t.inProfile).map((t) => t.term),
    complete: match.terms.length > 0 && missing.length === 0,
  };
}

export const droppedLabel = (count: number) =>
  count === 0
    ? ""
    : `${count} ${count === 1 ? "proposal was" : "proposals were"} left out because ${count === 1 ? "it" : "they"} added a figure or skill that is not in your resume, or could not be matched to it.`;

/** A change that puts something new in the resume, rather than rewording or reordering what is there. */
export const isAddition = (type: ChangeType) => type === "add_skill" || type === "add_bullet";

/** How many new bullet points are among the changes: suggestions the person has to confirm are true. */
export const newPointCount = (tailoring: Tailoring) => tailoring.changes.filter((c) => c.type === "add_bullet").length;

/** Every change is ticked to begin with; the person unticks what they do not want. */
export const initialSelection = (tailoring: Tailoring) => tailoring.changes.map((c) => c.id);

export const toggleSelection = (selected: string[], id: string, on: boolean) => (on ? [...selected.filter((s) => s !== id), id] : selected.filter((s) => s !== id));
